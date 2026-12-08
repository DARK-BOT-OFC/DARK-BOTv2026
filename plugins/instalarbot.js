const sigModule = require('../config/botSignature');
const BOT_SIGNATURE =
    (typeof sigModule === 'string' && sigModule) ||
    sigModule?.BOT_SIGNATURE ||
    sigModule?.default ||
    '> ༒𝕯𐊅ℜ𝖐-𝕭𝖔𝖙⍉ꤲ';

// Cambia esta URL por la imagen que quieras usar (ej. raw.githubusercontent.com/... o tu portada)
const IMAGE_URL = 'https://raw.githubusercontent.com/DARK-BOT-OFC/DARK-BOTv2026/main/Menu2.jpg';

module.exports = {
    command: ['instalarbot', 'instalar'],
    help: ['instalarbot'],
    tags: ['info'],

    async run(sock, senderNumber, m, args, extra) {
        const jid = m.chat || m.key.remoteJid;
        const conn = extra?.conn || sock;

        const guia =
            `╭─❲ 𝕯𐊅ℜ𝖐-𝕭𝖔𝖙⍉ꤲ ❭─▰\n` +
            `│ 🛠️ *Instalación DARK-BOTv2026*\n` +
            `│\n` +
            `│ • \`cd\`\n` +
            `│ • \`termux-setup-storage\`\n` +
            `│ • \`apt update\`\n` +
            `│ • \`pkg upgrade\`\n` +
            `│ • \`pkg install git -y\`\n` +
            `│ • \`pkg install nodejs-lts -y\`\n` +
            `│ • \`pkg install ffmpeg -y\`\n` +
            `│ • \`pkg install imagemagick -y\`\n` +
            `│ • \`pkg install python -y\`\n` +
            `│ • \`pkg install make -y\`\n` +
            `│ • \`pkg install clang -y\`\n` +
            `│ • \`git clone https://github.com/DARK-BOT-OFC/DARK-BOTv2026.git\`\n` +
            `│ • \`cd DARK-BOTv2026\`\n` +
            `│ • \`npm install\`\n` +
            `│ • \`node index\`\n` +
            `│\n` +
            `│ 🔗 *Git:* https://github.com/DARK-BOT-OFC/DARK-BOTv2026.git\n` +
            `╰─────────────────▰\n` +
            `${BOT_SIGNATURE}`;

        try {
            await conn.sendMessage(jid, {
                image: { url: IMAGE_URL },
                caption: guia
            }, { quoted: m });
        } catch (e) {
            console.error('❌ Error enviando imagen en instalarbot, enviando texto:', e);
            await conn.sendMessage(jid, { text: guia }, { quoted: m });
        }
    }
};
