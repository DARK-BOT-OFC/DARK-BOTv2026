const fs = require('fs');
const path = require('path');
const { BOT_SIGNATURE } = require('../config/botSignature');
const { estaRegistrado, obtenerSaldo, ajustarSaldo } = require('../lib/registro');

const DB_DIR = path.join(__dirname, '..', 'database');
const JAIL_FILE = path.join(DB_DIR, 'jail_state.json');
const CD_FILE = path.join(DB_DIR, 'robar_cooldowns.json');
const REJAS_IMG = path.join(__dirname, '..', 'galeria', 'rejas.png');

const JAIL_MS = 2 * 60 * 1000;        // 2 minutos
const BAIL_COST = 50;                 // 50 USDT
const ROBAR_CD_MS = 10 * 60 * 1000;   // 10 minutos
const PROB_EXITO = 0.45;              // 45% éxito
const PROB_ESCAPAR = 0.30;            // 30% de los fallos escapan; 70% van presos

const avisoSpam = global._darkJailAviso || (global._darkJailAviso = new Map());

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
        console.error('[ROBAR DB]', e.message);
    }
}

function fmtTiempo(ms) {
    const s = Math.max(1, Math.ceil(ms / 1000));
    const m = Math.floor(s / 60);
    const r = s % 60;
    if (m > 0) return `${m}m ${r}s`;
    return `${r}s`;
}

function limpiarCarcel(state) {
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
    if (limpiarCarcel(state)) guardarJson(JAIL_FILE, state);
    const info = state[userJid];
    if (!info || info.until <= Date.now()) return null;
    return info;
}

function arrestarUsuario(userJid, chatJid) {
    const state = cargarJson(JAIL_FILE, {});
    limpiarCarcel(state);
    const until = Date.now() + JAIL_MS;
    state[userJid] = { until, chat: chatJid, since: Date.now() };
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
                create: { width: size, height: size, channels: 4, background: { r: 24, g: 24, b: 28, alpha: 1 } }
            });

        const bars = [];
        const barWidth = 18;
        const gap = 46;
        for (let x = 22; x < size; x += gap) {
            bars.push(`<rect x="${x}" y="0" width="${barWidth}" height="${size}" fill="#111111" fill-opacity="0.92"/>`);
            bars.push(`<rect x="${x + barWidth - 4}" y="0" width="4" height="${size}" fill="#555555" fill-opacity="0.45"/>`);
        }
        const svg = Buffer.from(
            `<svg width="${size}" height="${size}" xmlns="http://www.w3.org/2000/svg">` +
            `${bars.join('')}` +
            `<rect x="0" y="${size - 64}" width="${size}" height="64" fill="#000000" fill-opacity="0.72"/>` +
            `<text x="50%" y="${size - 24}" font-family="sans-serif" font-size="28" font-weight="bold" fill="#ff3b30" text-anchor="middle">ARRESTADO</text>` +
            `</svg>`
        );

        return await base.composite([{ input: svg, top: 0, left: 0 }]).png().toBuffer();
    } catch {
        if (fs.existsSync(REJAS_IMG)) return fs.readFileSync(REJAS_IMG);
        return null;
    }
}

async function enviarAvisoArresto(sock, chatJid, userJid, until, quotedMsg = null, esNuevo = false) {
    const rest = Math.max(0, until - Date.now());
    const tag = `@${userJid.split('@')[0]}`;
    const caption = esNuevo
        ? `🚨 *¡TE ARRESTARON!*\n` +
          `• Preso: ${tag}\n` +
          `• Condena: *${fmtTiempo(rest)}*\n` +
          `• Fianza: *${BAIL_COST} USDT* (*.fianza*)\n` +
          `• Mientras estés preso se borrarán tus mensajes.\n${BOT_SIGNATURE}`
        : `🔒 ${tag} estás *ARRESTADO*.\n` +
          `• Tiempo restante: *${fmtTiempo(rest)}*\n` +
          `• Sal ya con *.fianza* (*${BAIL_COST} USDT*).\n${BOT_SIGNATURE}`;

    const opt = quotedMsg?.key ? { quoted: quotedMsg } : {};
    const img = esNuevo ? await construirFotoEntreRejas(sock, userJid) : null;

    if (img) {
        return await sock.sendMessage(chatJid, { image: img, caption, mentions: [userJid] }, opt);
    }
    return await sock.sendMessage(chatJid, { text: caption, mentions: [userJid] }, opt);
}

async function borrarYRecordar(sock, m, arresto) {
    const chatJid = m.chat || m.key?.remoteJid;
    const userJid = m.sender || m.key?.participant;
    if (!chatJid || !userJid) return;

    if (m.key) {
        try {
            await sock.sendMessage(chatJid, { delete: m.key });
        } catch (e) {
            console.error('[ROBAR DEL MSG]', e.message);
        }
    }

    const keyAviso = `${chatJid}:${userJid}`;
    const ultimo = avisoSpam.get(keyAviso) || 0;
    if (Date.now() - ultimo > 6000) {
        avisoSpam.set(keyAviso, Date.now());
        await enviarAvisoArresto(sock, chatJid, userJid, arresto.until, null, false);
    }
}

module.exports = {
    command: ['robar', 'steal', 'fianza', 'bail'],
    help: ['robar', 'fianza'],
    tags: ['economia'],

    // Listener pasivo: borra mensajes normales mientras esté arrestado
    async listener(sock, m) {
        if (m?.key?.fromMe) return;
        const userJid = m?.sender || m?.key?.participant;
        if (!userJid) return;

        const arresto = obtenerArresto(userJid);
        if (!arresto) return;

        await borrarYRecordar(sock, m, arresto);
    },

    async run(sock, senderNumber, m, args, extra = {}) {
        const chatJid = m?.chat || m?.key?.remoteJid;
        const userJid = m?.sender || m?.key?.participant || senderNumber;
        if (!chatJid || !userJid) return;

        const quoteOpt = m?.key ? { quoted: m } : {};
        const cmd = String(extra?.commandName || args?.[0] || '').toLowerCase();
        const isFianza = cmd === 'fianza' || cmd === 'bail';

        const arresto = obtenerArresto(userJid);

        if (isFianza) {
            if (arresto) {
                try {
                    if (m?.key) await sock.sendMessage(chatJid, { delete: m.key });
                } catch {}
            } else {
                return await sock.sendMessage(chatJid, {
                    text: `✅ No estás arrestado.\n${BOT_SIGNATURE}`
                }, quoteOpt);
            }

            if (!(await estaRegistrado(userJid, sock))) {
                return await sock.sendMessage(chatJid, {
                    text: `*[❗] Regístrate primero con *.reg Nombre.Edad* para usar la economía.*\n${BOT_SIGNATURE}`
                }, quoteOpt);
            }

            const bal = await obtenerSaldo(userJid, sock);
            const cartera = Number(bal?.coins) || 0;
            if (cartera < BAIL_COST) {
                return await sock.sendMessage(chatJid, {
                    text: `*[❗] Necesitas *${BAIL_COST}.00 USDT* en cartera para pagar la fianza (tienes *${cartera.toFixed(2)}*).*\n${BOT_SIGNATURE}`
                }, quoteOpt);
            }

            await ajustarSaldo(userJid, -BAIL_COST, 0, sock);
            liberarUsuario(userJid);
            return await sock.sendMessage(chatJid, {
                text: `🔓 Pagaste *${BAIL_COST}.00 USDT* de fianza y saliste de prisión.\n${BOT_SIGNATURE}`
            }, quoteOpt);
        }

        // Cualquier otro comando estando arrestado -> borrar y recordar tiempo
        if (arresto) {
            await borrarYRecordar(sock, m, arresto);
            return;
        }

        if (!(await estaRegistrado(userJid, sock))) {
            return await sock.sendMessage(chatJid, {
                text: `*[❗] Regístrate primero con *.reg Nombre.Edad* para usar la economía.*\n${BOT_SIGNATURE}`
            }, quoteOpt);
        }

        const objetivo =
            (Array.isArray(m?.mentionedJid) && m.mentionedJid[0]) ||
            m?.quoted?.sender ||
            m?.quoted?.participant ||
            '';

        if (!objetivo || objetivo === userJid) {
            return await sock.sendMessage(chatJid, {
                text: `*[❗] Menciona o responde a un usuario con *.robar @usuario*.*\n${BOT_SIGNATURE}`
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
        if (ahora - prevCd < ROBAR_CD_MS) {
            return await sock.sendMessage(chatJid, {
                text: `⏳ Espera *${fmtTiempo(ROBAR_CD_MS - (ahora - prevCd))}* para volver a intentar robar.\n${BOT_SIGNATURE}`
            }, quoteOpt);
        }

        const balVictima = await obtenerSaldo(objetivo, sock);
        const saldoVictima = Number(balVictima?.coins) || 0;
        if (saldoVictima < 10) {
            return await sock.sendMessage(chatJid, {
                text: `*[❗] @${objetivo.split('@')[0]} tiene muy poco saldo para robar.*\n${BOT_SIGNATURE}`,
                mentions: [objetivo]
            }, quoteOpt);
        }

        cds[userJid] = ahora;
        guardarJson(CD_FILE, cds);

        if (Math.random() < PROB_EXITO) {
            const maxRobable = Math.max(5, Math.min(60, Math.floor(saldoVictima * 0.35)));
            const botin = Math.floor(Math.random() * (maxRobable - 4)) + 5;
            await ajustarSaldo(objetivo, -botin, 0, sock);
            const res = await ajustarSaldo(userJid, botin, 0, sock);

            return await sock.sendMessage(chatJid, {
                text:
                    `🕵️ *ROBO EXITOSO*\n` +
                    `• Víctima: @${objetivo.split('@')[0]}\n` +
                    `• Botín: *+${botin.toFixed(2)} USDT*\n` +
                    `• Cartera: *${Number(res?.coins ?? 0).toFixed(2)} USDT*\n${BOT_SIGNATURE}`,
                mentions: [objetivo]
            }, quoteOpt);
        }

        if (Math.random() < PROB_ESCAPAR) {
            return await sock.sendMessage(chatJid, {
                text:
                    `💨 *¡TE DESCUBRIERON PERO ESCAPASTE!*\n` +
                    `• Saliste libre sin cargos.\n${BOT_SIGNATURE}`
            }, quoteOpt);
        }

        const until = arrestarUsuario(userJid, chatJid);
        return await enviarAvisoArresto(sock, chatJid, userJid, until, m, true);
    }
};
