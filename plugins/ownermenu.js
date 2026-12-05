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
            isOwner(userJid, sock) ||
            isBotLinked(senderDigits, sock);

        if (!isUserOwner) {
            return sock.sendMessage(
                chatId,
                {
                    text: '⚠️ *¡Acceso denegado!* Este panel es de uso exclusivo para el propietario de *DARK-BOTv2026*.\n\n💡 _Si eres admin de este grupo, usa *.grupomenu* para ver las opciones de grupo._'
                },
                { quoted: m }
            );
        }

        const prefix = '.';
        const isSelf = Boolean(global.opts && global.opts.self);
        const estadoModoTexto = isSelf ? '🔒 Privado (Solo Owner)' : '🌐 Público';
        const publicIcon = !isSelf ? '🟢' : '🔴';
        const privateIcon = isSelf ? '🟢' : '🔴';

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
*┃┃ ⋄ ESTADO GLOBAL: ${estadoModoTexto}*
*┃┃ ⋄ ROL: Owner (Acceso Absoluto)*
*┃╰━━━━━━━━━━━━━━━━╾•*
*╰━━━╼ 𝕮ᐃ⃟𝖗𝖑𝖔𝖘-⃫⍉𝕱𝕮ꤲ ╾━━━╯*
*╭────────────────────╮*
👑 *Comandos de Propietario / Control:*
• ${publicIcon} \`${prefix}public\` ➔ Cambiar a Público
• ${privateIcon} \`${prefix}private\` ➔ Cambiar a Privado
• ⚙️ \`${prefix}modo\` ➔ Estado general
• 🔄 \`${prefix}restart\` ➔ Reiniciar bot
• 🎮\`${prefix}listgrupos\` ➔ Remoto

📌 *Configuración de grupos:*
• 🛡️ \`${prefix}grupomenu\` ➔ Panel de grupos
• 🔗 \`${prefix}grupos\` ➔ grupos del bot 
*╰────────────────────╯*
> _Utiliza estas herramientas con precaución para administrar el núcleo de DARK-BOTv2026._
`.trim();

        const imagePath = path.join(__dirname, '../galería/darkbot3.jpg');
        const quoteOpt = m?.key ? { quoted: m } : {};

        if (fs.existsSync(imagePath)) {
            await sock.sendMessage(
                chatId,
                {
                    image: fs.readFileSync(imagePath),
                    caption: ownerMenuText
                },
                quoteOpt
            );
        } else {
            await sock.sendMessage(chatId, { text: ownerMenuText }, quoteOpt);
        }
    }
};
