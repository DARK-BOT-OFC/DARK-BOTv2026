/********************************************
*                DARK-BOT-OFC                *
********************************************/
const fs = require('fs');
const path = require('path');
const { isOwner } = require('../owners');

function toDigits(val = '') {
    return String(val).split('@')[0].split(':')[0].replace(/[^0-9]/g, '');
}

function isBotLinked(senderDigits, sock) {
    if (!senderDigits) return false;
    const botId = toDigits(sock?.user?.id);
    const botLid = toDigits(sock?.user?.lid);
    return Boolean((botId && senderDigits === botId) || (botLid && senderDigits === botLid));
}

function getConfigStatus(chatId) {
    try {
        const chat = global.db?.chats?.[chatId] || {};
        return {
            bienvenida: Boolean(chat.welcome),
            antilink: Boolean(chat.antilink),
            antiver: Boolean(chat.antiver),
            antiafk: Boolean(chat.antiafk)
        };
    } catch (_) {
        return { bienvenida: false, antilink: false, antiver: false, antiafk: false };
    }
}

function formatEstado(isActive) {
    return isActive ? '🟢 *ACTIVADO*' : '🔴 *DESACTIVADO*';
}

async function getGroupPhotoBuffer(sock, chatId) {
    try {
        const ppUrl = await sock
            .profilePictureUrl(chatId, 'image')
            .catch(() => sock.profilePictureUrl(chatId, 'preview').catch(() => null));

        if (ppUrl) {
            const res = await fetch(ppUrl);
            if (res.ok) {
                const arrayBuf = await res.arrayBuffer();
                const buf = Buffer.from(arrayBuf);
                if (buf.length > 0) return buf;
            }
        }
    } catch (_) {}

    const fallbackPath = path.join(process.cwd(), 'menu2.jpg');
    if (fs.existsSync(fallbackPath)) {
        return fs.readFileSync(fallbackPath);
    }

    return null;
}

module.exports = {
    name: 'grupomenu',
    description: 'Menú de administración y seguridad para grupos',
    help: ['menugrupo', 'grupomenu'],
    command: ['menugrupo', 'grupomenu'],

    run: async (sock, sender, m, args, extra) => {
        const chatId = m?.chat || (typeof m === 'string' ? m : m?.key?.remoteJid);
        if (!chatId || !chatId.endsWith('@g.us')) {
            return sock.sendMessage(
                chatId,
                { text: '⚠️ Este menú solo funciona dentro de grupos.' },
                { quoted: m }
            );
        }

        try {
            const metadata = await sock.groupMetadata(chatId);
            const participants = metadata?.participants || [];

            const userJid = m?.sender || sender || m?.key?.participant || '';
            const senderDigits = toDigits(userJid);

            const senderEntry = participants.find((p) => {
                const ids = [p?.id, p?.lid, p?.phoneNumber, p?.jid].filter(Boolean).map(toDigits);
                return ids.includes(senderDigits);
            });

            const isGroupAdmin = Boolean(
                senderEntry && (senderEntry.admin === 'admin' || senderEntry.admin === 'superadmin')
            );
            const isBotLinkedNumber = isBotLinked(senderDigits, sock);
            const isUserOwner = Boolean(extra?.isOwner) || isOwner(userJid, sock);

            if (!isGroupAdmin && !isBotLinkedNumber && !isUserOwner) {
                return sock.sendMessage(
                    chatId,
                    {
                        text: '❌ *¡Acceso denegado!* Este menú solo puede ser usado por *admins del grupo*, *el usuario vinculado al bot* o *el owner*.'
                    },
                    { quoted: m }
                );
            }

            const prefix = '.';
            const status = getConfigStatus(chatId);
            const chatState = metadata?.announce ? '🔒 Cerrado' : '🔓 Abierto';

            const invokedBy = m?.pushName || senderDigits || 'Admin';
            const rolText = isUserOwner
                ? 'Owner'
                : isBotLinkedNumber
                  ? 'Usuario del Bot'
                  : 'Admin de Grupo';

            const groupMenuText = `
*╭━━❍  𝕯𐊅ℜ𝖐-𝕭𝖔𝖙⍉ꤲ  ❍━━╮*
*┃ ╭━━━━━━━━━━━━━━━━╮*
*┃ ┃ ╭┈────────────╮*
*┃ ┃ │❍𝐆𝐄𝐒𝐓𝐈𝐎́𝐍 𝐃𝐄 𝐆𝐑𝐔𝐏𝐎❍*
*┃ ┃ ╰┈────────────╯*
*┃ ┃ ╰━━━━━━━━━━━━━━━━╯*
*┣▢ 🛡️ 𝐇𝐎𝐋𝐀, ${String(invokedBy).toUpperCase()}*•
*┃╭━━━━━━━━━━━━━━━━╾•*
*┃┃ ⋄ GRUPO: ${metadata?.subject || 'Sin nombre'}*
*┃┃ ⋄ CHAT: ${chatState}*
*┃┃ ⋄ TU ROL: ${rolText}*
*┃╰━━━━━━━━━━━━━━━━╾•*
*╰━━━╼ 𝕮ᐃ⃟𝖗𝖑𝖔𝖘-⃫⍉𝕱𝕮ꤲ ╾━━━╯*

⚙️ *SEGURIDAD Y AUTOMATIZACIÓN*
• *Bienvenida:* ${prefix}enable/disable bienvenida
  ↳ *Estado:* ${formatEstado(status.bienvenida)}
• *Antilink:* ${prefix}enable/disable antilink
  ↳ *Estado:* ${formatEstado(status.antilink)}
• *Antiver:* ${prefix}on/off antiver
  ↳ *Estado:* ${formatEstado(status.antiver)}
• *Anti-AFK:* ${prefix}on/off antiafk
  ↳ *Estado:* ${formatEstado(status.antiafk)}

🛠️ *MODERACIÓN Y CONTROL*
• 👑 *${prefix}promote @usuario* ➔ Dar admin
• 📉 *${prefix}demote @usuario* ➔ Quitar admin
• 🔓 *${prefix}grupo abrir* ➔ Abrir grupo
• 🔒 *${prefix}grupo cerrar* ➔ Cerrar grupo
• 👢 *${prefix}kick @usuario* ➔ Expulsar usuario

📋 *INFORMACIÓN Y UTILIDADES*
• 👻 *${prefix}afk* ➔ Lista de inactivos / fantasmas
• ℹ️ *${prefix}infogrupo* ➔ Info del grupo
• 🔗 *${prefix}link* ➔ Enlace del grupo
• 🔓 *${prefix}antiver* ➔ Ver mensaje único citado

> _Comandos exclusivos para administradores, usuario del bot y owners._
`.trim();

            const groupImageBuffer = await getGroupPhotoBuffer(sock, chatId);
            const quoteOpt = m?.key ? { quoted: m } : {};

            if (groupImageBuffer) {
                await sock.sendMessage(
                    chatId,
                    { image: groupImageBuffer, caption: groupMenuText },
                    quoteOpt
                );
            } else {
                await sock.sendMessage(chatId, { text: groupMenuText }, quoteOpt);
            }
        } catch (err) {
            console.error('[GRUPOMENU ERROR]:', err);
            await sock.sendMessage(
                chatId,
                { text: `❌ No se pudo cargar el menú de grupo: ${err?.message || 'error desconocido'}` },
                { quoted: m }
            );
        }
    }
};
