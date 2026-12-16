/********************************************
*                DARK-BOT-OFC                *
********************************************/
const fs = require('fs');
const path = require('path');
const { isOwner } = require('../owners');

module.exports = {
    name: 'menufun',
    description: 'Muestra el menú de entretenimiento y funciones multimedia',
    help: ['menufun', 'fun'],
    run: async (sock, sender, m, args) => {
        const prefix = '.';
        let userJid = m.sender || sender;
        let soyYo = isOwner(userJid, sock);
        let username = soyYo ? 'DARK-BOT' : (sender || 'Usuario');

        // Leer el estado actual del chat desde la base de datos
        let chatId = m.chat;
        if (!global.db.chats) global.db.chats = {};
        if (!global.db.chats[chatId]) global.db.chats[chatId] = { autosticker: false, audios: true, simi: false };
        let chat = global.db.chats[chatId];

        // Definir los indicadores visuales según el estado
        let simiStatus = chat.simi ? '🟢 ACTIVO' : '🔴 DESACTIVADO';
        let audiosStatus = chat.audios ? '🟢 ACTIVO' : '🔴 DESACTIVADO';
        let stickerStatus = chat.autosticker ? '🟢 ACTIVO' : '🔴 DESACTIVADO';

        let funMenuText = `
*╭──[  ༒𝕯𐊅ℜ𝖐-𝕭𝖔𝖙⍉ꤲ   ]──╮*
    🎢\`MENU DE DIVERSIÓN\`🎮
*│   👤 User:* ${username}   *│
*╰────────────────────╯*
*╭───────────────────╮*
🤖 *CHATS*
• Simi: \`${prefix}enable / disable simi\`
   ↳ Estado: *${simiStatus}*

🔊 *MULTIMEDIA*
• Audios: \`${prefix}enable / disable audios\`
   ↳ Estado: *${audiosStatus}*

✨ *STICKERS*
• Auto: \`${prefix}enable / disable autosticker\`
   ↳ Estado: *${stickerStatus}*
   
• Audio stickers \`${prefix}sa\`
   ↳ Audio personalizado \`${prefix}sa+\`
• personalizado: \`${prefix}s + texto\`
• Atajo: Envía foto con \`${prefix}s\`

 
↙️ *DESCARGAR APLICACIONES*
 • busca una aplicación\`.apkdl\`
 • Google play\`.gplay\`
 
💥 *TOP*
• \`.top <texto>\`
   
🤡 *MEMES RAMDON*
• \`.meme\`

🗒️ *FRACES*
• \`.frase = random\`
• \`.frase rap\`
• \`.frase motivacion\`
• \`.frase reflexion\`
• \`.frase calle\`
• \`.frase sarcasmo\`
• \`.frase gaming\`
• \`.frase desamor\`

   
🎆 *EFECTOS*
• \`.gay/marico🏳️‍🌈\`
• \`.wasted☠️\`
• \`.preso⛓️‍💥\`
• \`.simp🧐\`
• \`.horny🫦\`

🔧 *HERRAMIENTAS*
• extraer audio \`.ptt\`

🎵 *DESCARGAR MULTIMEDIA*
• YouTube \`.play <canción>\`
• Spotify  \`.sp <canción>\`
• Tiktok   \`.tt <link>\`
• Instagram \`.ig <link>\`
• facebook  \`.fb <link>\`
• pinterest \`.pin <link>\`
• Img Anime \`.anime\`
• Fondos  \`.fondo = ramdon\`

🤖 *IA*
• Pide a la IA \`${prefix}bot + texto\`

⚙️ *CONFIGURACIÓN*
• Usa \`${prefix}enable [función]\` para activar.
*╰────────────────────╯*
`.trim();

        let imagePath = path.join(__dirname, '../galería/funmenu.jpg');

        if (fs.existsSync(imagePath)) {
            await sock.sendMessage(chatId, { 
                image: fs.readFileSync(imagePath), 
                caption: funMenuText, 
                quoted: m 
            });
        } else {
            await sock.sendMessage(chatId, { text: funMenuText }, { quoted: m });
        }
    }
};
