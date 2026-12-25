const { BOT_SIGNATURE } = require('../config/botSignature');
const {
    estaRegistrado,
    obtenerUsuario,
    obtenerSaldo,
    ajustarSaldo,
    transferirCoins,
    setCooldown
} = require('../lib/registro');

const WORK_CD = 15 * 60 * 1000;        // 15 min
const MINE_CD = 30 * 60 * 1000;        // 30 min
const DAILY_CD = 24 * 60 * 60 * 1000; // 24 h
const BET_CD = 60 * 1000;              // 1 min
const ROB_CD = 60 * 60 * 1000;         // 1 h

function formatTime(ms) {
    const totalSec = Math.max(1, Math.ceil(ms / 1000));
    const h = Math.floor(totalSec / 3600);
    const m = Math.floor((totalSec % 3600) / 60);
    const s = totalSec % 60;
    if (h > 0) return `${h}h ${m}m`;
    if (m > 0) return `${m}m ${s}s`;
    return `${s}s`;
}

function formatUSDT(value) {
    const num = Number(value) || 0;
    return `${num.toFixed(2)} USDT`;
}

function randInt(min, max) {
    return Math.floor(Math.random() * (max - min + 1)) + min;
}

function extraerMenciones(m, extra = {}) {
    const ctx =
        m?.message?.extendedTextMessage?.contextInfo ||
        m?.message?.imageMessage?.contextInfo ||
        m?.message?.videoMessage?.contextInfo ||
        {};
    const lista = [
        ...(Array.isArray(extra?.mentionedJid) ? extra.mentionedJid : []),
        ...(Array.isArray(m?.mentionedJid) ? m.mentionedJid : []),
        ...(Array.isArray(ctx?.mentionedJid) ? ctx.mentionedJid : [])
    ];
    return [...new Set(lista.filter(Boolean))];
}

function extraerQuotedSender(m) {
    const ctx =
        m?.message?.extendedTextMessage?.contextInfo ||
        m?.message?.imageMessage?.contextInfo ||
        m?.message?.videoMessage?.contextInfo ||
        {};
    return (
        m?.quoted?.sender ||
        m?.quoted?.participant ||
        ctx?.participant ||
        ''
    );
}

function extraerMonto(args = []) {
    for (const raw of args) {
        if (!raw || String(raw).startsWith('@')) continue;
        const limpio = String(raw).replace(',', '.').trim();
        const num = Number(limpio);
        if (Number.isFinite(num) && num > 0) return num;
    }
    return NaN;
}

module.exports = {
    command: [
        'saldo', 'bal', 'cartera', 'usdt',
        'work', 'trabajar',
        'daily', 'diario',
        'minar', 'mine',
        'apostar', 'bet',
        'robar', 'rob',
        'dep', 'ret', 'pay',
        'addusdt', 'removeusdt'
    ],
    help: [
        'saldo',
        'work',
        'daily',
        'minar',
        'apostar <monto>',
        'robar @usuario',
        'dep <monto>',
        'ret <monto>',
        'pay <monto>',
        'addusdt <monto>',
        'removeusdt <monto>'
    ],
    tags: ['economia'],

    async run(sock, senderNumber, m, args = [], extra = {}) {
        const jid = m?.chat || m?.key?.remoteJid;
        if (!jid) return;

        const userJid = m?.sender || m?.key?.participant || senderNumber;
        const rawText = String(
            m?.text ||
            m?.body ||
            m?.message?.conversation ||
            m?.message?.extendedTextMessage?.text ||
            ''
        ).trim();
        const cmdMatch = rawText.match(/^[./#!~-]?([a-z0-9]+)/i);
        const cmd = String(extra?.commandName || (cmdMatch ? cmdMatch[1] : 'saldo')).toLowerCase();

        const mencionados = extraerMenciones(m, extra);
        const quotedSender = extraerQuotedSender(m);
        const mentionedJid = mencionados[0] || '';
        const isLinkedBotOrOwner = Boolean(extra?.isOwner || m?.key?.fromMe || m?.fromMe);
        const quoteOpt = m?.key ? { quoted: m } : {};

        // .addusdt / .removeusdt (solo owner o número vinculado)
        if (cmd === 'addusdt' || cmd === 'removeusdt') {
            if (!isLinkedBotOrOwner) {
                return await sock.sendMessage(jid, {
                    text: `*[❗] Este comando solo puede ser usado por el propietario o el número vinculado del bot.*\n${BOT_SIGNATURE}`
                }, quoteOpt);
            }

            const targetJid = mentionedJid || quotedSender;
            const monto = extraerMonto(args);
            if (!targetJid || !Number.isFinite(monto) || monto <= 0) {
                return await sock.sendMessage(jid, {
                    text: `*[❗] Responde o menciona a un usuario y usa:* .${cmd} <monto>\n${BOT_SIGNATURE}`,
                    mentions: mencionados
                }, quoteOpt);
            }

            const targetUser = await obtenerUsuario(targetJid, sock);
            if (!targetUser?.registered) {
                return await sock.sendMessage(jid, {
                    text: `*[❗] Ese usuario no está registrado en el bot.*\n${BOT_SIGNATURE}`,
                    mentions: [targetJid]
                }, quoteOpt);
            }

            const delta = cmd === 'addusdt' ? monto : -monto;
            const res = await ajustarSaldo(targetJid, delta, 0, sock);
            if (!res || res?.error === 'INSUFFICIENT_FUNDS') {
                return await sock.sendMessage(jid, {
                    text: `*[❗] El usuario solo tiene ${formatUSDT(targetUser.coins)} disponibles.*\n${BOT_SIGNATURE}`,
                    mentions: [targetJid]
                }, quoteOpt);
            }

            const accion = cmd === 'addusdt' ? 'Agregaste' : 'Retiraste';
            return await sock.sendMessage(jid, {
                text:
                    `╭─❲ 𝕯𐊅ℜ𝖐-𝕭𝖔𝖙⍉ꤲ ❭─▰\n` +
                    `│ ${cmd === 'addusdt' ? '✅' : '🔻'} *AJUSTE DE SALDO*\n` +
                    `│ ${accion} *${formatUSDT(monto)}* a *${targetUser.name}*\n` +
                    `│ 💵 *Nuevo disponible:* ${formatUSDT(res.coins)}\n` +
                    `╰─────────────────▰\n` +
                    `${BOT_SIGNATURE}`,
                mentions: [targetJid]
            }, quoteOpt);
        }

        // .saldo / .bal / .cartera / .usdt
        if (['saldo', 'bal', 'cartera', 'usdt'].includes(cmd)) {
            const requestedOther = Boolean(mentionedJid || quotedSender);
            if (requestedOther && !isLinkedBotOrOwner) {
                return await sock.sendMessage(jid, {
                    text: `*[❗] Solo el propietario o el número vinculado pueden ver el saldo de otros.*\n${BOT_SIGNATURE}`
                }, quoteOpt);
            }

            const targetJid = isLinkedBotOrOwner ? (mentionedJid || quotedSender || userJid) : userJid;
            const user = await obtenerUsuario(targetJid, sock);
            if (!user?.registered) {
                return await sock.sendMessage(jid, {
                    text: `*[❗] Usuario no registrado. Usa .reg Nombre.Edad*\n${BOT_SIGNATURE}`
                }, quoteOpt);
            }

            const bal = await obtenerSaldo(targetJid, sock);
            const total = (bal?.coins || 0) + (bal?.bank || 0);
            const texto =
                `╭─❲ 𝕯𐊅ℜ𝖐-𝕭𝖔𝖙⍉ꤲ ❭─▰\n` +
                `│ 💰 *BILLETERA USDT*\n` +
                `│ 👤 *Usuario:* ${user.name}\n` +
                `│ 💵 *Disponible:* ${formatUSDT(bal.coins)}\n` +
                `│ 🏦 *Bóveda:* ${formatUSDT(bal.bank)}\n` +
                `│ 📊 *Total:* ${formatUSDT(total)}\n` +
                `╰─────────────────▰\n` +
                `${BOT_SIGNATURE}`;
            return await sock.sendMessage(jid, { text: texto }, quoteOpt);
        }

        if (!(await estaRegistrado(userJid, sock)) && !extra?.isOwner) {
            return await sock.sendMessage(jid, {
                text: `*[❗] Regístrate primero con .reg Nombre.Edad*\n${BOT_SIGNATURE}`
            }, quoteOpt);
        }

        const now = Date.now();
        const userFull = await obtenerUsuario(userJid, sock);

        // .work / .trabajar (seguro, 15 min)
        if (cmd === 'work' || cmd === 'trabajar') {
            const rest = (Number(userFull?.lastWork) || 0) + WORK_CD - now;
            if (rest > 0) {
                return await sock.sendMessage(jid, {
                    text: `⏳ Espera *${formatTime(rest)}* para volver a trabajar.\n${BOT_SIGNATURE}`
                }, quoteOpt);
            }

            const trabajos = [
                'reparaste una placa SMD en el taller',
                'hiciste un flete rápido en moto',
                'limpiaste el caché del servidor',
                'armaste un paquete para entrega',
                'actualizaste un script en Termux',
                'cambiaste un filtro de aceite'
            ];
            const pago = randInt(5, 18);
            await ajustarSaldo(userJid, pago, 0, sock);
            await setCooldown(userJid, 'lastWork', now, sock);

            return await sock.sendMessage(jid, {
                text: `🛠️ ${trabajos[randInt(0, trabajos.length - 1)]} y ganaste *+${formatUSDT(pago)}*.\n${BOT_SIGNATURE}`
            }, quoteOpt);
        }

        // .daily / .diario (seguro, 24 h)
        if (cmd === 'daily' || cmd === 'diario') {
            const rest = (Number(userFull?.lastDaily) || 0) + DAILY_CD - now;
            if (rest > 0) {
                return await sock.sendMessage(jid, {
                    text: `⏳ Ya reclamaste tu diario. Vuelve en *${formatTime(rest)}*.\n${BOT_SIGNATURE}`
                }, quoteOpt);
            }

            const bono = 25;
            await ajustarSaldo(userJid, bono, 0, sock);
            await setCooldown(userJid, 'lastDaily', now, sock);

            return await sock.sendMessage(jid, {
                text: `🎁 Recompensa diaria reclamada: *+${formatUSDT(bono)}*.\n${BOT_SIGNATURE}`
            }, quoteOpt);
        }

        // .minar / .mine (riesgo bajo, 30 min)
        if (cmd === 'minar' || cmd === 'mine') {
            const rest = (Number(userFull?.lastMine) || 0) + MINE_CD - now;
            if (rest > 0) {
                return await sock.sendMessage(jid, {
                    text: `⏳ Estás recuperando energía. Vuelve a minar en *${formatTime(rest)}*.\n${BOT_SIGNATURE}`
                }, quoteOpt);
            }

            await setCooldown(userJid, 'lastMine', now, sock);
            const suerte = Math.random();

            if (suerte < 0.25) {
                const perdida = Math.min(Number(userFull?.coins) || 0, 5);
                if (perdida > 0) await ajustarSaldo(userJid, -perdida, 0, sock);
                return await sock.sendMessage(jid, {
                    text: perdida > 0
                        ? `⛏️ Se te rompió el pico y no sacaste nada. Perdiste *-${formatUSDT(perdida)}* en reparaciones.\n${BOT_SIGNATURE}`
                        : `⛏️ Se te rompió el pico y no sacaste nada esta vez.\n${BOT_SIGNATURE}`
                }, quoteOpt);
            }

            const ganancia = suerte > 0.9 ? randInt(25, 40) : randInt(8, 22);
            await ajustarSaldo(userJid, ganancia, 0, sock);
            const etiqueta = suerte > 0.9 ? '💎 ¡Bloque raro encontrado!' : '⛏️ Minaste un lote de bloques';

            return await sock.sendMessage(jid, {
                text: `${etiqueta} y ganaste *+${formatUSDT(ganancia)}*.\n${BOT_SIGNATURE}`
            }, quoteOpt);
        }

        // .apostar / .bet <monto> (1 min)
        if (cmd === 'apostar' || cmd === 'bet') {
            const rest = (Number(userFull?.lastBet) || 0) + BET_CD - now;
            if (rest > 0) {
                return await sock.sendMessage(jid, {
                    text: `⏳ Espera *${formatTime(rest)}* para volver a apostar.\n${BOT_SIGNATURE}`
                }, quoteOpt);
            }

            const monto = extraerMonto(args);
            if (!Number.isFinite(monto) || monto < 5 || monto > 500) {
                return await sock.sendMessage(jid, {
                    text: `*[❗] Uso:* .apostar <monto> *(mínimo 5 USDT, máximo 500 USDT)*\n${BOT_SIGNATURE}`
                }, quoteOpt);
            }

            const disponible = Number(userFull?.coins) || 0;
            if (disponible < monto) {
                return await sock.sendMessage(jid, {
                    text: `*[❗] No tienes suficientes USDT disponibles (${formatUSDT(disponible)}).*\n${BOT_SIGNATURE}`
                }, quoteOpt);
            }

            await setCooldown(userJid, 'lastBet', now, sock);
            const gano = Math.random() < 0.48;

            if (gano) {
                await ajustarSaldo(userJid, monto, 0, sock);
                return await sock.sendMessage(jid, {
                    text: `🎰 ¡Ganaste la apuesta! *+${formatUSDT(monto)}*\n💵 Disponible: *${formatUSDT(disponible + monto)}*\n${BOT_SIGNATURE}`
                }, quoteOpt);
            } else {
                await ajustarSaldo(userJid, -monto, 0, sock);
                return await sock.sendMessage(jid, {
                    text: `🎲 Perdiste la apuesta. *-${formatUSDT(monto)}*\n💵 Disponible: *${formatUSDT(disponible - monto)}*\n${BOT_SIGNATURE}`
                }, quoteOpt);
            }
        }

        // .robar / .rob (respondiendo o mencionando, 1 h)
        if (cmd === 'robar' || cmd === 'rob') {
            const rest = (Number(userFull?.lastRob) || 0) + ROB_CD - now;
            if (rest > 0) {
                return await sock.sendMessage(jid, {
                    text: `⏳ Espera *${formatTime(rest)}* para intentar otro robo.\n${BOT_SIGNATURE}`
                }, quoteOpt);
            }

            const targetJid = mentionedJid || quotedSender;
            if (!targetJid) {
                return await sock.sendMessage(jid, {
                    text: `*[❗] Responde o menciona a un usuario registrado para intentar robarle.*\n${BOT_SIGNATURE}`
                }, quoteOpt);
            }

            const targetUser = await obtenerUsuario(targetJid, sock);
            if (!targetUser?.registered) {
                return await sock.sendMessage(jid, {
                    text: `*[❗] Ese usuario no está registrado.*\n${BOT_SIGNATURE}`
                }, quoteOpt);
            }
            if (targetUser.id === userFull?.id) {
                return await sock.sendMessage(jid, {
                    text: `*[❗] No puedes robarte a ti mismo.*\n${BOT_SIGNATURE}`
                }, quoteOpt);
            }

            const victimCoins = Number(targetUser.coins) || 0;
            if (victimCoins < 10) {
                return await sock.sendMessage(jid, {
                    text: `*[❗] ${targetUser.name} no tiene suficientes USDT fuera de la bóveda (mín. 10 USDT).*\n${BOT_SIGNATURE}`
                }, quoteOpt);
            }

            await setCooldown(userJid, 'lastRob', now, sock);
            const exito = Math.random() < 0.40;

            if (exito) {
                const maxRobo = Math.min(40, Math.floor(victimCoins * 0.30));
                const botin = Math.max(5, randInt(5, Math.max(5, maxRobo)));
                await transferirCoins(targetJid, userJid, botin, sock);
                return await sock.sendMessage(jid, {
                    text: `🕵️ ¡Robo exitoso! Le quitaste *${formatUSDT(botin)}* a *${targetUser.name}*.\n${BOT_SIGNATURE}`,
                    mentions: [targetJid]
                }, quoteOpt);
            } else {
                const multa = Math.min(Number(userFull?.coins) || 0, randInt(5, 15));
                if (multa > 0) await ajustarSaldo(userJid, -multa, 0, sock);
                return await sock.sendMessage(jid, {
                    text: multa > 0
                        ? `🚨 ¡Te atraparon intentando robar a *${targetUser.name}*! Pagaste una multa de *-${formatUSDT(multa)}*.\n${BOT_SIGNATURE}`
                        : `🚨 ¡Te atraparon intentando robar a *${targetUser.name}*, pero no tenías USDT para la multa!\n${BOT_SIGNATURE}`,
                    mentions: [targetJid]
                }, quoteOpt);
            }
        }

        // .dep <monto>
        if (cmd === 'dep') {
            const monto = extraerMonto(args);
            if (!Number.isFinite(monto) || monto <= 0) {
                return await sock.sendMessage(jid, {
                    text: `*[❗] Uso:* .dep <monto>\n${BOT_SIGNATURE}`
                }, quoteOpt);
            }
            const res = await ajustarSaldo(userJid, -monto, monto, sock);
            if (!res || res?.error === 'INSUFFICIENT_FUNDS') {
                return await sock.sendMessage(jid, {
                    text: `*[❗] No tienes suficientes USDT disponibles.*\n${BOT_SIGNATURE}`
                }, quoteOpt);
            }
            return await sock.sendMessage(jid, {
                text: `🏦 Depositaste *${formatUSDT(monto)}* en la bóveda.\n${BOT_SIGNATURE}`
            }, quoteOpt);
        }

        // .ret <monto>
        if (cmd === 'ret') {
            const monto = extraerMonto(args);
            if (!Number.isFinite(monto) || monto <= 0) {
                return await sock.sendMessage(jid, {
                    text: `*[❗] Uso:* .ret <monto>\n${BOT_SIGNATURE}`
                }, quoteOpt);
            }
            const res = await ajustarSaldo(userJid, monto, -monto, sock);
            if (!res || res?.error === 'INSUFFICIENT_FUNDS') {
                return await sock.sendMessage(jid, {
                    text: `*[❗] No tienes suficientes USDT en la bóveda.*\n${BOT_SIGNATURE}`
                }, quoteOpt);
            }
            return await sock.sendMessage(jid, {
                text: `💵 Retiraste *${formatUSDT(monto)}* a tu billetera.\n${BOT_SIGNATURE}`
            }, quoteOpt);
        }

        // .pay <monto> (respondiendo o mencionando)
        if (cmd === 'pay') {
            const targetJid = mentionedJid || quotedSender;
            const monto = extraerMonto(args);
            if (!targetJid || !Number.isFinite(monto) || monto <= 0) {
                return await sock.sendMessage(jid, {
                    text: `*[❗] Responde o menciona a un usuario y usa:* .pay <monto>\n${BOT_SIGNATURE}`,
                    mentions: mencionados
                }, quoteOpt);
            }

            const res = await transferirCoins(userJid, targetJid, monto, sock);
            if (res?.error === 'INSUFFICIENT_FUNDS') {
                return await sock.sendMessage(jid, {
                    text: `*[❗] Saldo insuficiente en USDT para transferir.*\n${BOT_SIGNATURE}`
                }, quoteOpt);
            }
            if (res?.error === 'TARGET_NOT_REGISTERED') {
                return await sock.sendMessage(jid, {
                    text: `*[❗] El destinatario no está registrado.*\n${BOT_SIGNATURE}`
                }, quoteOpt);
            }
            if (res?.error === 'SAME_USER') {
                return await sock.sendMessage(jid, {
                    text: `*[❗] No puedes transferirte USDT a ti mismo.*\n${BOT_SIGNATURE}`
                }, quoteOpt);
            }

            return await sock.sendMessage(jid, {
                text: `💸 Transferiste *${formatUSDT(monto)}* a *${res.to.name}*.\n${BOT_SIGNATURE}`,
                mentions: [targetJid]
            }, quoteOpt);
        }
    }
};
