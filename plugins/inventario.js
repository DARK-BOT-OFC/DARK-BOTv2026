const fs = require('fs');
const path = require('path');
const { BOT_SIGNATURE } = require('../config/botSignature');
const { estaRegistrado, ajustarSaldo } = require('../lib/registro');

const DB_DIR = path.join(__dirname, '..', 'database');
const INV_FILE = path.join(DB_DIR, 'inventarios.json');

function cargarJson(file, fallback) {
    try {
        if (!fs.existsSync(file)) return fallback;
        const data = JSON.parse(fs.readFileSync(file, 'utf8'));
        return data && typeof data === 'object' ? data : fallback;
    } catch {
        return fallback;
    }
}

function guardarJson(file, obj) {
    try {
        if (!fs.existsSync(DB_DIR)) fs.mkdirSync(DB_DIR, { recursive: true });
        const tmp = `${file}.tmp`;
        fs.writeFileSync(tmp, JSON.stringify(obj, null, 2), 'utf8');
        fs.renameSync(tmp, file);
    } catch (e) {
        console.error('[INV DB]', e.message);
    }
}

function extraerNumero(jid = '') {
    return String(jid).split('@')[0].split(':')[0].replace(/[^0-9]/g, '');
}

function resolverObjetivo(m, args = []) {
    const candidatos = [
        ...(Array.isArray(m?.mentionedJid) ? m.mentionedJid : []),
        m?.quoted?.sender,
        m?.quoted?.participant,
        ...(Array.isArray(m?.msg?.contextInfo?.mentionedJid) ? m.msg.contextInfo.mentionedJid : []),
        m?.msg?.contextInfo?.participant,
        ...(Array.isArray(m?.message?.extendedTextMessage?.contextInfo?.mentionedJid)
            ? m.message.extendedTextMessage.contextInfo.mentionedJid
            : []),
        m?.message?.extendedTextMessage?.contextInfo?.participant
    ].filter(Boolean);

    if (candidatos.length > 0) {
        return candidatos[0];
    }

    const texto = `${m?.text || ''} ${(args || []).join(' ')}`;
    const matchNum = texto.match(/@(\d{7,15})/);
    if (matchNum) {
        return `${matchNum[1]}@s.whatsapp.net`;
    }

    return '';
}

async function normalizarJidGrupo(sock, chatJid, jid) {
    if (!jid || !chatJid || !chatJid.endsWith('@g.us')) return jid;
    if (!jid.endsWith('@lid')) return jid;
    try {
        const meta = await sock.groupMetadata(chatJid);
        const num = extraerNumero(jid);
        const found = (meta?.participants || []).find(
            (p) =>
                p.lid === jid ||
                p.id === jid ||
                (num && (extraerNumero(p.lid) === num || extraerNumero(p.id) === num))
        );
        if (found?.id) return found.id;
    } catch {}
    return jid;
}

function buscarIndiceObjeto(items, query) {
    const q = String(query || '').trim().toLowerCase();
    if (!q) return -1;
    const numIdx = Number(q);
    if (Number.isInteger(numIdx) && numIdx >= 1 && numIdx <= items.length) {
        return numIdx - 1;
    }
    return items.findIndex((it) => String(it.nombre || '').toLowerCase().includes(q));
}

module.exports = {
    command: ['inventario', 'inv', 'mochila', 'venderobj', 'darobj', 'regalarobj', 'transferirobj'],
    help: ['inventario', 'venderobj', 'darobj'],
    tags: ['economia', 'coleccion'],

    async run(sock, senderNumber, m, args, extra = {}) {
        const chatJid = m?.chat || m?.key?.remoteJid;
        const rawUserJid = m?.sender || m?.key?.participant || senderNumber;
        if (!chatJid || !rawUserJid) return;

        const userJid = await normalizarJidGrupo(sock, chatJid, rawUserJid);
        const quoteOpt = m?.key ? { quoted: m } : {};
        const cmd = String(extra?.commandName || '').toLowerCase();

        if (!(await estaRegistrado(userJid, sock))) {
            return await sock.sendMessage(chatJid, {
                text: `*[❗] Regístrate primero con *.reg Nombre.Edad* para usar tu inventario.*\n${BOT_SIGNATURE}`
            }, quoteOpt);
        }

        const key = extraerNumero(userJid) || userJid;
        const invData = cargarJson(INV_FILE, {});
        const items = Array.isArray(invData[key]) ? invData[key] : [];

        // Transferir objeto a otro usuario
        if (cmd === 'darobj' || cmd === 'regalarobj' || cmd === 'transferirobj') {
            if (items.length === 0) {
                return await sock.sendMessage(chatJid, {
                    text: `🎒 Tu inventario está vacío.\n${BOT_SIGNATURE}`
                }, quoteOpt);
            }

            let objetivo = resolverObjetivo(m, args);
            objetivo = await normalizarJidGrupo(sock, chatJid, objetivo);

            if (!objetivo || extraerNumero(objetivo) === extraerNumero(userJid)) {
                return await sock.sendMessage(chatJid, {
                    text: `*[❗] Uso:* *.darobj <#|nombre> @usuario* (o responde a su mensaje con *.darobj <#|nombre>*)\n${BOT_SIGNATURE}`
                }, quoteOpt);
            }

            if (!(await estaRegistrado(objetivo, sock))) {
                return await sock.sendMessage(chatJid, {
                    text: `*[❗] Ese usuario no está registrado.*\n${BOT_SIGNATURE}`
                }, quoteOpt);
            }

            // Limpia menciones @numero de los argumentos para buscar el objeto
            const queryObj = (args || [])
                .filter((a) => !String(a).startsWith('@'))
                .join(' ')
                .trim();

            if (!queryObj) {
                return await sock.sendMessage(chatJid, {
                    text: `*[❗] Indica el número o nombre del objeto.* Ej: *.darobj 1 @usuario*\n${BOT_SIGNATURE}`
                }, quoteOpt);
            }

            const idx = buscarIndiceObjeto(items, queryObj);
            if (idx === -1) {
                return await sock.sendMessage(chatJid, {
                    text: `*[❗] No encontré ese objeto en tu inventario.*\n${BOT_SIGNATURE}`
                }, quoteOpt);
            }

            const [transferido] = items.splice(idx, 1);
            invData[key] = items;

            const destKey = extraerNumero(objetivo) || objetivo;
            invData[destKey] = Array.isArray(invData[destKey]) ? invData[destKey] : [];
            invData[destKey].push({
                ...transferido,
                recibidoDe: key,
                transferidoEn: Date.now()
            });

            guardarJson(INV_FILE, invData);

            return await sock.sendMessage(chatJid, {
                text:
                    `🤝 *TRANSFERENCIA EXITOSA*\n` +
                    `• De: @${key}\n` +
                    `• Para: @${destKey}\n` +
                    `• Objeto: ${transferido.emoji || '📦'} *${transferido.nombre}* (${transferido.rareza})\n` +
                    `• Valor estimado: *${Number(transferido.valor || 0)} USDT*\n${BOT_SIGNATURE}`,
                mentions: [userJid, objetivo]
            }, quoteOpt);
        }

        // Vender objeto(s)
        if (cmd === 'venderobj') {
            const query = (args || []).join(' ').trim().toLowerCase();
            if (!query) {
                return await sock.sendMessage(chatJid, {
                    text: `*[❗] Uso:* *.venderobj <número o nombre>* (ej. *.venderobj 1* o *.venderobj todo*)\n${BOT_SIGNATURE}`
                }, quoteOpt);
            }
            if (items.length === 0) {
                return await sock.sendMessage(chatJid, {
                    text: `🎒 Tu inventario está vacío.\n${BOT_SIGNATURE}`
                }, quoteOpt);
            }

            if (query === 'todo' || query === 'all') {
                const total = items.reduce((acc, it) => acc + (Number(it.valor) || 0), 0);
                const cant = items.length;
                invData[key] = [];
                guardarJson(INV_FILE, invData);
                const res = await ajustarSaldo(userJid, total, 0, sock);
                return await sock.sendMessage(chatJid, {
                    text:
                        `💰 *VENTA MASIVA*\n` +
                        `• Objetos vendidos: *${cant}*\n` +
                        `• Ganancia: *+${total.toFixed(2)} USDT*\n` +
                        `• Cartera: *${Number(res?.coins ?? 0).toFixed(2)} USDT*\n${BOT_SIGNATURE}`
                }, quoteOpt);
            }

            const idx = buscarIndiceObjeto(items, query);
            if (idx === -1) {
                return await sock.sendMessage(chatJid, {
                    text: `*[❗] No encontré ese objeto en tu inventario.*\n${BOT_SIGNATURE}`
                }, quoteOpt);
            }

            const [vendido] = items.splice(idx, 1);
            invData[key] = items;
            guardarJson(INV_FILE, invData);

            const valor = Number(vendido.valor) || 0;
            const res = await ajustarSaldo(userJid, valor, 0, sock);
            return await sock.sendMessage(chatJid, {
                text:
                    `🏷️ *OBJETO VENDIDO*\n` +
                    `• Objeto: ${vendido.emoji || '📦'} *${vendido.nombre}*\n` +
                    `• Pago: *+${valor.toFixed(2)} USDT*\n` +
                    `• Cartera: *${Number(res?.coins ?? 0).toFixed(2)} USDT*\n${BOT_SIGNATURE}`
            }, quoteOpt);
        }

        // Mostrar inventario
        if (items.length === 0) {
            return await sock.sendMessage(chatJid, {
                text: `🎒 *INVENTARIO VACÍO*\nAún no tienes objetos de colección. Estate atento a los drops del grupo con *.reclamar*.\n${BOT_SIGNATURE}`
            }, quoteOpt);
        }

        const totalValor = items.reduce((acc, it) => acc + (Number(it.valor) || 0), 0);
        const lineas = items.slice(0, 25).map((it, i) =>
            `${i + 1}. ${it.emoji || '📦'} *${it.nombre}* · _${it.rareza}_ — *${Number(it.valor || 0)} USDT*`
        );

        const texto = [
            '╭─❲ 🎒 *INVENTARIO DE VALOR* ❳─▰',
            `│ 👤 Usuario: @${key}`,
            `│ 📦 Objetos: *${items.length}*`,
            `│ 💎 Valor total: *${totalValor.toFixed(2)} USDT*`,
            '├─────────────────────────',
            ...lineas.map((l) => `│ ${l}`),
            items.length > 25 ? `│ _...y ${items.length - 25} más_` : null,
            '╰─────────────────────────▰',
            `> Vende con *.venderobj <#|nombre|todo>*`,
            `> Transfiere con *.darobj <#|nombre> @usuario*`,
            BOT_SIGNATURE
        ].filter(Boolean).join('\n');

        return await sock.sendMessage(chatJid, { text: texto, mentions: [userJid] }, quoteOpt);
    }
};
