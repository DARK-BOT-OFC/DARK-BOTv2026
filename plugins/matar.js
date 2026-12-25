const fs = require('fs');
const path = require('path');
const { BOT_SIGNATURE } = require('../config/botSignature');
const { estaRegistrado, obtenerSaldo, ajustarSaldo } = require('../lib/registro');

const DB_DIR = path.join(__dirname, '..', 'database');
const JAIL_FILE = path.join(DB_DIR, 'jail_state.json');
const DEAD_FILE = path.join(DB_DIR, 'dead_state.json');
const CD_FILE = path.join(DB_DIR, 'matar_cooldowns.json');
const REJAS_IMG = path.join(__dirname, '..', 'galeria', 'rejas.png');

const JAIL_MS = 5 * 60 * 1000;         // 5 minutos de cárcel
const DEAD_MS = 60 * 1000;             // 1 minuto muerto (mensajes eliminados)
const BAIL_COST = 100;                 // 100 USDT fianza/soborno por homicidio
const REVIVE_COST = 35;                // 35 USDT para revivir antes del minuto
const MATAR_CD_MS = 15 * 60 * 1000;    // 15 minutos entre intentos

const ESCENARIOS_EXITO = [
    'Lo emboscaste en un callejón sin salida y no dejó rastro.',
    'Le saboteaste los frenos de la moto y recogiste la cartera.',
    'Golpe limpio desde la azotea. Nadie escuchó nada.',
    'Lo citaste en un punto ciego del mapa y cobraste el contrato.'
];

const avisoSpam = global._darkJailAviso || (global._darkJailAviso = new Map());
const avisoMuerteSpam = global._darkDeadAviso || (global._darkDeadAviso = new Map());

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
        console.error('[MATAR DB]', e.message);
    }
}

function randInt(min, max) {
    return Math.floor(Math.random() * (max - min + 1)) + min;
}

function fmtTiempo(ms) {
    const s = Math.max(1, Math.ceil(ms / 1000));
    const m = Math.floor(s / 60);
    const r = s % 60;
    if (m > 0) return `${m}m ${r}s`;
    return `${r}s`;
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

function limpiarExpirados(state) {
    const ahora = Date.now();
    let changed = false;
    for (const [jid, info] of Object.entries(state)) {
        if (!info || (info.until || 0) <= ahora) {
            delete state[jid];
            changed = true;
        }
    }
    return changed;
}

function obtenerArresto(userJid) {
    const state = cargarJson(JAIL_FILE, {});
    if (limpiarExpirados(state)) guardarJson(JAIL_FILE, state);
    const info = state[userJid];
    if (!info || info.until <= Date.now()) return null;
    return info;
}

function arrestarUsuario(userJid, chatJid, motivo = 'Intento de homicidio') {
    const state = cargarJson(JAIL_FILE, {});
    limpiarExpirados(state);
    const until = Date.now() + JAIL_MS;
    state[userJid] = { until, chat: chatJid, since: Date.now(), motivo, fianza: BAIL_COST };
    guardarJson(JAIL_FILE, state);
    return until;
}

function liberarUsuario(userJid) {
    const state = cargarJson(JAIL_FILE, {});
    if (state[userJid]) {
        delete state[userJid];
        guardarJson(JAIL_FILE, state);
    }
}

function obtenerMuerte(userJid) {
    const state = cargarJson(DEAD_FILE, {});
    if (limpiarExpirados(state)) guardarJson(DEAD_FILE, state);
    const info = state[userJid];
    if (!info || info.until <= Date.now()) return null;
    return info;
}

function marcarMuerto(userJid, chatJid, asesinoJid) {
    const state = cargarJson(DEAD_FILE, {});
    limpiarExpirados(state);
    const until = Date.now() + DEAD_MS;
    const entry = { until, chat: chatJid, asesino: asesinoJid, since: Date.now() };
    state[userJid] = entry;
    const num = extraerNumero(userJid);
    if (num) state[`${num}@s.whatsapp.net`] = entry;
    guardarJson(DEAD_FILE, state);
    return until;
}

function revivirUsuario(userJid) {
    const state = cargarJson(DEAD_FILE, {});
    let changed = false;
    if (state[userJid]) {
        delete state[userJid];
        changed = true;
    }
    const num = extraerNumero(userJid);
    for (const key of Object.keys(state)) {
        if (num && extraerNumero(key) === num) {
            delete state[key];
            changed = true;
        }
    }
    if (changed) guardarJson(DEAD_FILE, state);
}

async function construirFotoEntreRejas(sock, userJid) {
    let avatarBuf = null;
    try {
        const url = await sock.profilePictureUrl(userJid, 'image');
        if (url) {
            const res = await fetch(url);
            if (res.ok) avatarBuf = Buffer.from(await res.arrayBuffer());
        }
    } catch {
        avatarBuf = null;
    }

    try {
        const sharp = require('sharp');
        const size = 512;
        const base = avatarBuf
            ? sharp(avatarBuf).resize(size, size, { fit: 'cover' })
            : sharp({
                create: { width: size, height: size, channels: 4, background: { r: 20, g: 16, b: 18, alpha: 1 } }
            });

        const bars = [];
        const barWidth = 18;
        const gap = 46;
        for (let x = 22; x < size; x += gap) {
            bars.push(`<rect x="${x}" y="0" width="${barWidth}" height="${size}" fill="#111111" fill-opacity="0.93"/>`);
            bars.push(`<rect x="${x + barWidth - 4}" y="0" width="4" height="${size}" fill="#555555" fill-opacity="0.45"/>`);
        }
        const svg = Buffer.from(
            `<svg width="${size}" height="${size}" xmlns="http://www.w3.org/2000/svg">` +
            `${bars.join('')}` +
            `<rect x="0" y="${size - 68}" width="${size}" height="68" fill="#000000" fill-opacity="0.78"/>` +
            `<text x="50%" y="${size - 26}" font-family="sans-serif" font-size="26" font-weight="bold" fill="#ff3b30" text-anchor="middle">ARRESTADO · 5 MIN</text>` +
            `</svg>`
        );

        return await base.composite([{ input: svg, top: 0, left: 0 }]).png().toBuffer();
    } catch {
        if (fs.existsSync(REJAS_IMG)) return fs.readFileSync(REJAS_IMG);
        return null;
    }
}

async function enviarAvisoArresto(sock, chatJid, userJid, until, multa = 0, quotedMsg = null, esNuevo = false) {
    const rest = Math.max(0, until - Date.now());
    const tag = `@${extraerNumero(userJid)}`;
    const caption = esNuevo
        ? `🚨 *¡ARRESTADO POR HOMICIDIO!*\n` +
          `• Preso: ${tag}\n` +
          `• Condena: *${fmtTiempo(rest)}*\n` +
          `• Multa aplicada: *-${multa.toFixed(2)} USDT*\n` +
          `• Fianza: *${BAIL_COST} USDT* (*.fianza* o *.soborno*)\n` +
          `• Mientras estés preso se eliminarán todos tus mensajes.\n${BOT_SIGNATURE}`
        : `🔒 ${tag} estás *ARRESTADO*.\n` +
          `• Tiempo restante: *${fmtTiempo(rest)}*\n` +
          `• Sal antes con *.soborno* o *.fianza* (*${BAIL_COST} USDT*).\n${BOT_SIGNATURE}`;

    const opt = quotedMsg?.key ? { quoted: quotedMsg } : {};
    const img = esNuevo ? await construirFotoEntreRejas(sock, userJid) : null;

    if (img) {
        return await sock.sendMessage(chatJid, { image: img, caption, mentions: [userJid] }, opt);
    }
    return await sock.sendMessage(chatJid, { text: caption, mentions: [userJid] }, opt);
}

async function borrarYRecordarCarcel(sock, m, arresto) {
    const chatJid = m.chat || m.key?.remoteJid;
    const userJid = m.sender || m.key?.participant;
    if (!chatJid || !userJid) return;

    if (m.key) {
        try {
            await sock.sendMessage(chatJid, { delete: m.key });
        } catch (e) {
            console.error('[MATAR DEL MSG]', e.message);
        }
    }

    const keyAviso = `${chatJid}:${userJid}`;
    const ultimo = avisoSpam.get(keyAviso) || 0;
    if (Date.now() - ultimo > 6000) {
        avisoSpam.set(keyAviso, Date.now());
        await enviarAvisoArresto(sock, chatJid, userJid, arresto.until, 0, null, false);
    }
}

async function borrarYRecordarMuerte(sock, m, muerte) {
    const chatJid = m.chat || m.key?.remoteJid;
    const userJid = m.sender || m.key?.participant;
    if (!chatJid || !userJid) return;

    if (m.key) {
        try {
            await sock.sendMessage(chatJid, { delete: m.key });
        } catch (e) {
            console.error('[MATAR DEL DEAD MSG]', e.message);
        }
    }

    const keyAviso = `${chatJid}:${userJid}`;
    const ultimo = avisoMuerteSpam.get(keyAviso) || 0;
    if (Date.now() - ultimo > 6000) {
        avisoMuerteSpam.set(keyAviso, Date.now());
        const rest = Math.max(0, muerte.until - Date.now());
        const tag = `@${extraerNumero(userJid)}`;
        await sock.sendMessage(chatJid, {
            text:
                `💀 ${tag} estás *ELIMINADO* (mensajes borrados).\n` +
                `• Tiempo para revivir: *${fmtTiempo(rest)}*\n` +
                `• Revive ya con *.revivir* (*${REVIVE_COST} USDT*).\n${BOT_SIGNATURE}`,
            mentions: [userJid]
        });
    }
}

module.exports = {
    command: ['matar', 'kill', 'asesinar', 'soborno', 'revivir', 'respawn'],
    help: ['matar', 'soborno', 'revivir'],
    tags: ['economia'],

    async listener(sock, m) {
        if (m?.key?.fromMe) return;
        const userJid = m?.sender || m?.key?.participant;
        if (!userJid) return;

        const arresto = obtenerArresto(userJid);
        if (arresto) {
            await borrarYRecordarCarcel(sock, m, arresto);
            return;
        }

        const muerte = obtenerMuerte(userJid);
        if (muerte) {
            await borrarYRecordarMuerte(sock, m, muerte);
        }
    },

    async run(sock, senderNumber, m, args, extra = {}) {
        const chatJid = m?.chat || m?.key?.remoteJid;
        const rawUserJid = m?.sender || m?.key?.participant || senderNumber;
        if (!chatJid || !rawUserJid) return;

        const userJid = await normalizarJidGrupo(sock, chatJid, rawUserJid);
        const quoteOpt = m?.key ? { quoted: m } : {};
        const cmd = String(extra?.commandName || '').toLowerCase();
        const arresto = obtenerArresto(userJid) || obtenerArresto(rawUserJid);
        const muerte = obtenerMuerte(userJid) || obtenerMuerte(rawUserJid);

        if (cmd === 'soborno') {
            if (!arresto) {
                return await sock.sendMessage(chatJid, {
                    text: `✅ No estás arrestado.\n${BOT_SIGNATURE}`
                }, quoteOpt);
            }
            const costo = Number(arresto.fianza) || BAIL_COST;
            const bal = await obtenerSaldo(userJid, sock);
            const cartera = Number(bal?.coins) || 0;
            if (cartera < costo) {
                return await sock.sendMessage(chatJid, {
                    text: `*[❗] Necesitas *${costo}.00 USDT* en cartera para el soborno (tienes *${cartera.toFixed(2)}*).*\n${BOT_SIGNATURE}`
                }, quoteOpt);
            }
            await ajustarSaldo(userJid, -costo, 0, sock);
            liberarUsuario(userJid);
            liberarUsuario(rawUserJid);
            return await sock.sendMessage(chatJid, {
                text: `💸 Pagaste *${costo}.00 USDT* y saliste libre bajo la mesa.\n${BOT_SIGNATURE}`
            }, quoteOpt);
        }

        if (cmd === 'revivir' || cmd === 'respawn') {
            if (!muerte) {
                return await sock.sendMessage(chatJid, {
                    text: `✅ No estás muerto.\n${BOT_SIGNATURE}`
                }, quoteOpt);
            }
            const bal = await obtenerSaldo(userJid, sock);
            const cartera = Number(bal?.coins) || 0;
            if (cartera < REVIVE_COST) {
                return await sock.sendMessage(chatJid, {
                    text: `*[❗] Necesitas *${REVIVE_COST}.00 USDT* en cartera para revivir (tienes *${cartera.toFixed(2)}*).*\n${BOT_SIGNATURE}`
                }, quoteOpt);
            }
            await ajustarSaldo(userJid, -REVIVE_COST, 0, sock);
            revivirUsuario(userJid);
            revivirUsuario(rawUserJid);
            return await sock.sendMessage(chatJid, {
                text: `✨ Pagaste *${REVIVE_COST}.00 USDT* y reviviste. Ya puedes hablar de nuevo.\n${BOT_SIGNATURE}`
            }, quoteOpt);
        }

        if (arresto) {
            await borrarYRecordarCarcel(sock, m, arresto);
            return;
        }

        if (muerte) {
            await borrarYRecordarMuerte(sock, m, muerte);
            return;
        }

        if (!(await estaRegistrado(userJid, sock))) {
            return await sock.sendMessage(chatJid, {
                text: `*[❗] Regístrate primero con *.reg Nombre.Edad* para usar la economía.*\n${BOT_SIGNATURE}`
            }, quoteOpt);
        }

        let objetivo = resolverObjetivo(m, args);
        objetivo = await normalizarJidGrupo(sock, chatJid, objetivo);

        if (!objetivo || extraerNumero(objetivo) === extraerNumero(userJid)) {
            return await sock.sendMessage(chatJid, {
                text: `*[❗] Menciona o responde a un usuario con *.matar @usuario*.*\n${BOT_SIGNATURE}`
            }, quoteOpt);
        }

        if (!(await estaRegistrado(objetivo, sock))) {
            return await sock.sendMessage(chatJid, {
                text: `*[❗] Ese usuario no está registrado.*\n${BOT_SIGNATURE}`
            }, quoteOpt);
        }

        const cds = cargarJson(CD_FILE, {});
        const ahora = Date.now();
        const prevCd = Number(cds[userJid]) || 0;
        if (ahora - prevCd < MATAR_CD_MS) {
            return await sock.sendMessage(chatJid, {
                text: `⏳ Espera *${fmtTiempo(MATAR_CD_MS - (ahora - prevCd))}* para volver a intentar un golpe.\n${BOT_SIGNATURE}`
            }, quoteOpt);
        }

        const balAtacante = await obtenerSaldo(userJid, sock);
        const carteraAtacante = Number(balAtacante?.coins) || 0;
        const balVictima = await obtenerSaldo(objetivo, sock);
        const carteraVictima = Number(balVictima?.coins) || 0;

        cds[userJid] = ahora;
        guardarJson(CD_FILE, cds);

        const tagAtacante = `@${extraerNumero(userJid)}`;
        const tagVictima = `@${extraerNumero(objetivo)}`;
        const roll = Math.random();

        // Caso 1: Golpe limpio (35%) -> elimina víctima 1 min
        if (roll < 0.35) {
            const pct = 0.2 + Math.random() * 0.2;
            const botin = Math.min(carteraVictima, Math.max(0, Math.min(120, Math.floor(carteraVictima * pct))));
            if (botin > 0) {
                await ajustarSaldo(objetivo, -botin, 0, sock);
                await ajustarSaldo(userJid, botin, 0, sock);
            }
            const deadUntil = marcarMuerto(objetivo, chatJid, userJid);
            const historia = ESCENARIOS_EXITO[randInt(0, ESCENARIOS_EXITO.length - 1)];
            return await sock.sendMessage(chatJid, {
                text:
                    `💀 *¡OBJETIVO ELIMINADO!*\n` +
                    `• ${historia}\n` +
                    `• Atacante: ${tagAtacante}\n` +
                    `• Víctima: ${tagVictima}\n` +
                    `• Botín saqueado: *+${botin.toFixed(2)} USDT*\n` +
                    `• Silencio/borrado: *${fmtTiempo(deadUntil - Date.now())}* (o *.revivir* por *${REVIVE_COST} USDT*)\n${BOT_SIGNATURE}`,
                mentions: [userJid, objetivo]
            }, quoteOpt);
        }

        // Caso 2: Escapas con testigos (20%) -> elimina víctima 1 min
        if (roll < 0.55) {
            const botin = Math.min(carteraVictima, randInt(10, 25));
            const multa = Math.min(carteraAtacante + botin, randInt(5, 15));
            if (botin > 0) await ajustarSaldo(objetivo, -botin, 0, sock);
            const neto = botin - multa;
            if (neto !== 0) await ajustarSaldo(userJid, neto, 0, sock);
            const deadUntil = marcarMuerto(objetivo, chatJid, userJid);

            return await sock.sendMessage(chatJid, {
                text:
                    `🏃 *¡LO DEJASTE HERIDO Y ESCAPASTE!*\n` +
                    `• Botín: *+${botin.toFixed(2)} USDT*\n` +
                    `• Gastos de fuga: *-${multa.toFixed(2)} USDT*\n` +
                    `• Neto: *${neto >= 0 ? `+${neto.toFixed(2)}` : neto.toFixed(2)} USDT*\n` +
                    `• ${tagVictima} eliminado por *${fmtTiempo(deadUntil - Date.now())}* (*.revivir* *${REVIVE_COST} USDT*)\n${BOT_SIGNATURE}`,
                mentions: [userJid, objetivo]
            }, quoteOpt);
        }

        // Caso 3: La víctima te devolvió el tiro (15%)
        if (roll < 0.70) {
            const pago = Math.min(carteraAtacante, randInt(15, 35));
            if (pago > 0) {
                await ajustarSaldo(userJid, -pago, 0, sock);
                await ajustarSaldo(objetivo, pago, 0, sock);
            }
            return await sock.sendMessage(chatJid, {
                text:
                    `🔫 *¡TE DEVOLVIERON EL TIRO!*\n` +
                    `• ${tagVictima} fue más rápido y te mandó al hospital.\n` +
                    `• Perdiste: *-${pago.toFixed(2)} USDT* (se los llevó la víctima)\n${BOT_SIGNATURE}`,
                mentions: [userJid, objetivo]
            }, quoteOpt);
        }

        // Caso 4: Arrestado 5 min + multa + foto entre rejas (30%)
        const multa = Math.min(carteraAtacante, randInt(20, 60));
        if (multa > 0) {
            await ajustarSaldo(userJid, -multa, 0, sock);
        }
        const until = arrestarUsuario(userJid, chatJid);
        return await enviarAvisoArresto(sock, chatJid, userJid, until, multa, m, true);
    }
};
