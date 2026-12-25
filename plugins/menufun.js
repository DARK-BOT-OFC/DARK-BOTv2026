/********************************************
*                DARK-BOT-OFC                *
********************************************/
const fs = require('fs');
const path = require('path');
const { isOwner } = require('../owners');
const { obtenerPrecio, PRECIOS_USDT } = require('../lib/precios');

function tarifaLabel(cmd) {
    const key = String(cmd || '').trim().toLowerCase().replace(/^[./#!~-]+/, '');
    const tieneEntrada = Boolean(PRECIOS_USDT && Object.prototype.hasOwnProperty.call(PRECIOS_USDT, key));
    const precio = Number(obtenerPrecio(key)) || 0;
    if (!tieneEntrada || precio <= 0) return '*Gratis*';
    return `*${precio.toFixed(2)} USDT*`;
}

module.exports = {
    name: 'menufun',
    description: 'Muestra el menú de entretenimiento y funciones multimedia',
    help: ['menufun', 'fun'],
    command: ['menufun', 'fun'],
    run: async (sock, sender, m, args) => {
        const prefix = '.';
        const userJid = m?.sender || sender || m?.key?.participant || '';

        let soyYo = false;
        try {
            soyYo = Boolean(await isOwner(userJid, sock));
        } catch (_) {
            soyYo = false;
        }

        const username = soyYo ? 'DARK-BOT' : (m?.pushName || sender || 'Usuario');

        // Leer el estado actual del chat desde la base de datos
        const chatId = m?.chat || m?.key?.remoteJid;
        if (!chatId) return;

        if (!global.db) global.db = {};
        if (!global.db.chats) global.db.chats = {};
        if (!global.db.chats[chatId]) {
            global.db.chats[chatId] = { autosticker: false, audios: true, simi: false };
        }
        const chat = global.db.chats[chatId];

        // Definir los indicadores visuales según el estado
        const simiStatus = chat.simi ? '🟢 ACTIVO' : '🔴 DESACTIVADO';
        const audiosStatus = chat.audios ? '🟢 ACTIVO' : '🔴 DESACTIVADO';
        const stickerStatus = chat.autosticker ? '🟢 ACTIVO' : '🔴 DESACTIVADO';

        const funMenuText = [
            '*╭━━❍  ༒𝕯𐊅ℜ𝖐-𝕭𝖔𝖙⍉ꤲ  ❍━━╮*',
            '*┃ ╭───────────────────╮*',
            '*┃ │ 🎢 MENU DE DIVERSIÓN 🎮 │*',
            '*┃ ╰───────────────────╯*',
            `*╰━━━╼ 👤 User: ${username} ╾━━━╯*`,
            '',
            '*╭────────────────────╮*',
            '🪙 *ECONOMÍA Y TARIFAS*',
            `• Menú económico \`${prefix}economia\``,
            `   ↳ Tarifas \`${prefix}tarifas\``,
            '',
            '🤖 *CHATS*',
            `• Simi \`${prefix}enable / disable simi\``,
            `   ↳ Estado: *${simiStatus}*`,
            `   ↳ $: ${tarifaLabel('simi')}`,
            '',
            '🔊 *MULTIMEDIA*',
            `• Audios \`${prefix}enable / disable audios\``,
            `   ↳ Estado: *${audiosStatus}*`,
            `   ↳ $: ${tarifaLabel('enableaudios')}`,
            '',
            '✨ *STICKERS*',
            `• Auto \`${prefix}enable / disable autosticker\``,
            `   ↳ Estado: *${stickerStatus}*`,
            `   ↳ $: ${tarifaLabel('enableautosticker')}`,
            `• Audio stickers \`${prefix}sa\``,
            `   ↳ $: ${tarifaLabel('sa')}`,
            `• Audio personalizado \`${prefix}sa+\``,
            `   ↳ $: ${tarifaLabel('sa+')}`,
            `• Personalizado \`${prefix}s + texto\``,
            `   ↳ $: ${tarifaLabel('s')}`,
            `• Atajo: Envía foto con \`${prefix}s\``,
            `   ↳ $: ${tarifaLabel('sticker')}`,
            '',
            '↙️ *DESCARGAR APLICACIONES*',
            '• Busca una aplicación `.apkdl`',
            `   ↳ $: ${tarifaLabel('apkdl')}`,
            '• Google play `.gplay`',
            `   ↳ $: ${tarifaLabel('gplay')}`,
            '',
            '💥 *TOP*',
            '• `.top <texto>`',
            `   ↳ $: ${tarifaLabel('top')}`,
            '',
            '🤡 *MEMES RAMDON*',
            '• `.meme`',
            `   ↳ $: ${tarifaLabel('meme')}`,
            '',
            '🗒️ *FRACES*',
            '• `.frase = random`',
            '• `.frase rap`',
            '• `.frase motivacion`',
            '• `.frase reflexion`',
            '• `.frase calle`',
            '• `.frase sarcasmo`',
            '• `.frase gaming`',
            '• `.frase desamor`',
            '',
            '🎆 *EFECTOS*',
            '• `.gay/marico🏳️‍🌈`',
            '• `.wasted☠️`',
            '• `.preso⛓️‍💥`',
            '• `.simp🧐`',
            '• `.horny🫦`',
            '',
            '🔧 *HERRAMIENTAS*',
            '• Extraer audio `.ptt`',
            `   ↳ $: ${tarifaLabel('ptt')}`,
            '',
            '🎵 *DESCARGAR MULTIMEDIA*',
            '• YouTube `.play <canción>`',
            `   ↳ $: ${tarifaLabel('play')}`,
            '• Spotify `.sp <canción>`',
            `   ↳ $: ${tarifaLabel('sp')}`,
            '• Tiktok `.tt <link>`',
            `   ↳ Busqueda \`${prefix}ttb <texto>\``,
            `   ↳ $: ${tarifaLabel('tt')}`,
            '• Instagram `.ig <link>`',
            `   ↳ $: ${tarifaLabel('ig')}`,
            '• Facebook `.fb <link>`',
            `   ↳ $: ${tarifaLabel('fb')}`,
            '• Pinterest `.pin <link>`',
            `   ↳ $: ${tarifaLabel('pin')}`,
            '• Img Anime `.anime`',
            `   ↳ $: ${tarifaLabel('anime')}`,
            '• Fondos `.fondo = ramdon`',
            `   ↳ $: ${tarifaLabel('fondo')}`,
            '',
            '🤖 *IA*',
            `• Pide a la IA \`${prefix}bot + texto\``,
            `   ↳ $: ${tarifaLabel('bot')}`,
            '',
            '⚙️ *CONFIGURACIÓN*',
            `• Usa \`${prefix}enable [función]\` para activar.`,
            '*╰────────────────────╯*'
        ].join('\n');

        const imageCandidates = [
            path.join(__dirname, '../galería/funmenu.jpg'),
            path.join(__dirname, '../galeria/funmenu.jpg')
        ];
        const imagePath = imageCandidates.find((pPath) => {
            try {
                return fs.existsSync(pPath);
            } catch (_) {
                return false;
            }
        });

        const quoteOpt = m?.key ? { quoted: m } : {};

        try {
            if (imagePath) {
                await sock.sendMessage(
                    chatId,
                    {
                        image: fs.readFileSync(imagePath),
                        caption: funMenuText
                    },
                    quoteOpt
                );
            } else {
                await sock.sendMessage(chatId, { text: funMenuText }, quoteOpt);
            }
        } catch (err) {
            console.error('[menufun] error enviando menú:', err);
            await sock.sendMessage(chatId, { text: funMenuText }).catch(() => {});
        }
    }
};
