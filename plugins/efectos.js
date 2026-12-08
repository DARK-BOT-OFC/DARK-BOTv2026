const fs = require('fs');
const sigModule = require('../config/botSignature');
const BOT_SIGNATURE =
    (typeof sigModule === 'string' && sigModule) ||
    sigModule?.BOT_SIGNATURE ||
    sigModule?.default ||
    '> ༒𝕯𐊅ℜ𝖐-𝕭𝖔𝖙⍉ꤲ';

const EFECTOS = {
    wasted: {
        endpoint: 'https://some-random-api.com/canvas/overlay/wasted?avatar=',
        titulo: '*💀 𝚆𝙰𝚂𝚃𝙴𝙳 💀*',
        audio: './media/wasted.mp3' // Opcional: solo se envía si existe el archivo
    },
    jail: {
        endpoint: 'https://some-random-api.com/canvas/overlay/jail?avatar=',
        titulo: '*🚔 𝙿𝙰’ 𝙻𝙰 𝙲𝙰́𝚁𝙲𝙴𝙻 🚔*',
        audio: './media/jail.mp3'
    },
    preso: {
        endpoint: 'https://some-random-api.com/canvas/overlay/jail?avatar=',
        titulo: '*🚔 𝙿𝙰’ 𝙻𝙰 𝙲𝙰́𝚁𝙲𝙴𝙻 🚔*',
        audio: './media/jail.mp3'
    },
    simp: {
        endpoint: 'https://some-random-api.com/canvas/simpcard?avatar=',
        titulo: '*💳 𝙲𝙰𝚁𝙽𝙴𝚃 𝙾𝙵𝙸𝙲𝙸𝙰𝙻 𝙳𝙴 𝚂𝙸𝙼𝙿 💳*',
        audio: './media/simp.mp3'
    },
    horny: {
        endpoint: 'https://some-random-api.com/canvas/horny?avatar=',
        titulo: '*🔞 𝙻𝙸𝙲𝙴𝙽𝙲𝙸𝙰 𝙷𝙾𝚁𝙽𝚈 🔞*',
        audio: './media/horny.mp3'
    }
};

let handler = async (m, { conn, command }) => {
    const cmd = String(command || '').toLowerCase();
    const config = EFECTOS[cmd];
    if (!config) return;

    // Detecta objetivo: mensaje citado -> primer mencionado -> quien envía
    const who = m.quoted
        ? m.quoted.sender
        : (m.mentionedJid && m.mentionedJid[0] ? m.mentionedJid[0] : m.sender);

    const avatar = await conn.profilePictureUrl(who, 'image')
        .catch(() => 'https://telegra.ph/file/24fa902ead26340f3df2c.png');

    const url = `${config.endpoint}${encodeURIComponent(avatar)}`;
    const num = String(who).split('@')[0];

    await conn.sendMessage(m.chat, {
        image: { url },
        caption: `${config.titulo}\n👤 *@${num}*\n\n${BOT_SIGNATURE}`,
        mentions: [who]
    }, { quoted: m });

    // Si tienes el audio en ./media/, lo envía automático; si no existe, no da error
    if (config.audio && fs.existsSync(config.audio)) {
        await conn.sendMessage(m.chat, {
            audio: fs.readFileSync(config.audio),
            mimetype: 'audio/mpeg',
            ptt: false
        }, { quoted: m });
    }
};

handler.command = ['wasted', 'jail', 'preso', 'simp', 'horny'];
handler.tags = ['juegos'];
handler.help = ['wasted', 'jail', 'simp', 'horny'];

module.exports = handler;
