/********************************************
*                DARK-BOT-OFC                *
********************************************/
const fs = require('fs');
const path = require('path');
const { isOwner } = require('../owners');

const SIGNATURE_PATH = path.join(__dirname, '../config/botSignature.js');
const BANS_PATH = path.join(__dirname, '../database/bans.json');

function getSignature() {
    try {
        delete require.cache[require.resolve(SIGNATURE_PATH)];
        const { BOT_SIGNATURE } = require(SIGNATURE_PATH);
        return typeof BOT_SIGNATURE === 'string' ? BOT_SIGNATURE.trim() : '';
    } catch {
        return '';
    }
}

function withSig(text) {
    const sig = getSignature();
    if (!sig) return text;
    if (text.trimEnd().endsWith(sig)) return text.trimEnd();
    return `${text.trimEnd()}\n\n${sig}`;
}

function isChatBanned(chatId) {
    if (!chatId) return false;
    if (global.db?.chats?.[chatId]?.isBanned) return true;
    try {
        if (fs.existsSync(BANS_PATH)) {
            const disk = JSON.parse(fs.readFileSync(BANS_PATH, 'utf-8'));
            return Boolean(disk?.chats?.[chatId]);
        }
    } catch {}
    return false;
}

function toDigits(val = '') {
    return String(val).split('@')[0].split(':')[0].replace(/[^0-9]/g, '');
}

function isBotLinked(senderDigits, sock) {
    if (!senderDigits) return false;
    const botId = toDigits(sock?.user?.id);
    const botLid = toDigits(sock?.user?.lid);
    return Boolean((botId && senderDigits === botId) || (botLid && senderDigits === botLid));
}

module.exports = {
    name: 'ownermenu',
    description: 'Panel de control exclusivo para el propietario del bot',
    help: ['ownermenu', 'panel', 'menuowner'],
    command: ['ownermenu', 'panel', 'menuowner'],

    run: async (sock, sender, m, args, extra) => {
        const userJid = m?.sender || sender || m?.key?.participant || m?.key?.remoteJid || '';
        const chatId = m?.chat || (typeof m === 'string' ? m : m?.key?.remoteJid);
        if (!chatId) return;

        const senderDigits = toDigits(userJid);
        const isUserOwner =
            Boolean(extra?.isOwner) ||
            (await isOwner(userJid, sock)) ||
            isBotLinked(senderDigits, sock);

        if (!isUserOwner) {
            return sock.sendMessage(
                chatId,
                {
                    text: withSig(
                        '⚠️ *¡Acceso denegado!* Este panel es de uso exclusivo para el propietario de *DARK-BOTv2026*.\n\n💡 _Si eres admin de este grupo, usa *.grupomenu* para ver las opciones de grupo._'
                    )
                },
                { quoted: m }
            );
        }

        const prefix = '.';
        const modoActual = global.opts?.modo || (global.opts?.self ? 'private' : 'public');
        const isPrivate = modoActual === 'private';
        const isAdminsMode = modoActual === 'admins';
        const isPublic = !isPrivate && !isAdminsMode;

        const estadoModoTexto = isPrivate
            ? '🔒 Privado (Solo Owner)'
            : isAdminsMode
                ? '🛡️ Admins (Owner y Admins)'
                : '🌐 Público';

        const publicIcon = isPublic ? '🟢' : '🔴';
        const adminsIcon = isAdminsMode ? '🟢' : '🔴';
        const privateIcon = isPrivate ? '🟢' : '🔴';

        const chatBanned = isChatBanned(chatId);
        const banChatIcon = chatBanned ? '🟢' : '🔴';
        const banChatEstado = chatBanned ? 'Activado (Baneado)' : 'Desactivado';

        const invokedBy = m?.pushName || (senderDigits || 'Owner');

        const ownerMenuText = `
*╭━━❍  𝕯𐊅ℜ𝖐-𝕭𝖔𝖙⍉ꤲ  ❍━━╮*
*┃ ╭━━━━━━━━━━━━━━━━╮*
*┃ ┃ ╭┈────────────╮*
*┃ ┃ │❍𝐏𝐀𝐍𝐄𝐋 𝐃𝐄 𝐂𝐎𝐍𝐓𝐑𝐎𝐋❍*
*┃ ┃ ╰┈────────────╯*
*┃ ┃ ╰━━━━━━━━━━━━━━━━╯*
*┣▢ 👑 𝐁𝐈𝐄𝐍𝐕𝐄𝐍𝐈𝐃𝐎, ${String(invokedBy).toUpperCase()}*•
*┃╭━━━━━━━━━━━━━━━━╾•*
*┃┃  ❍ ⚡ PANEL DEL OWNER ❍*
*┃┣━━━━━━━━━━━━━━━━╾•*
*┃┃ ⋄ MODO: ${estadoModoTexto}*
*┃┃ ⋄ BANCHAT: ${banChatIcon} ${banChatEstado}*
*┃┃ ⋄ ROL: Owner (Acceso Absoluto)*
*┃╰━━━━━━━━━━━━━━━━╾•*
*╰━━━╼ 𝕮ᐃ⃟𝖗𝖑𝖔𝖘-⃫⍉𝕱𝕮ꤲ ╾━━━╯*
*╭────────────────────╮*
👑 *Comandos de Propietario / Control:*
• ${publicIcon} \`${prefix}public\` ➔ Cambiar a Público
• ${adminsIcon} \`${prefix}modo admins\` ➔ Solo Owner y Admins
• ${privateIcon} \`${prefix}private\` ➔ Cambiar a Privado
• ${banChatIcon} \`${prefix}banchat\` / \`${prefix}unbanchat\` ➔ Banear/desbanear chat
• 🚫 \`${prefix}banuser\` / \`${prefix}unbanuser\` ➔ Banear/desbanear usuario
• ⚙️ \`${prefix}modo\` ➔ Estado general
• 🔄 \`${prefix}restart\` ➔ Reiniciar bot
• 🎮 \`${prefix}listgrupos\` ➔ Remoto

💰 *Economía y Tarifas (USDT):*
• ➕ \`${prefix}addusdt <monto>\` ➔ Sumar USDT (responde/menciona)
• ➖ \`${prefix}removeusdt <monto>\` ➔ Restar USDT (responde/menciona)
• 💲 \`${prefix}addcobro <cmd> <monto>\` ➔ Cobrar cmd y alias
• 🛠️ \`${prefix}settarifa <cmd> <monto>\` ➔ Editar tarifa (0 = gratis)
• 🗑️ \`${prefix}quitacobro <cmd>\` ➔ Quitar cobro
• 📋 \`${prefix}listacobro\` ➔ Ver claves en precios.json

📌 *Configuración de grupos:*
• 🛡️ \`${prefix}grupomenu\` ➔ Panel de grupos
• 🔗 \`${prefix}grupos\` ➔ Grupos del bot
*╰────────────────────╯*
> _Utiliza estas herramientas con precaución para administrar el núcleo de DARK-BOTv2026._
`.trim();

        const finalCaption = withSig(ownerMenuText);

        const imageCandidates = [
            path.join(__dirname, '../galeria/funmenu.jpg'),
            path.join(__dirname, '../galería/funmenu.jpg')
        ];
        const imagePath = imageCandidates.find((p) => fs.existsSync(p));
        const quoteOpt = m?.key ? { quoted: m } : {};

        if (imagePath) {
            await sock.sendMessage(
                chatId,
                {
                    image: fs.readFileSync(imagePath),
                    caption: finalCaption
                },
                quoteOpt
            );
        } else {
            await sock.sendMessage(chatId, { text: finalCaption }, quoteOpt);
        }
    }
};
