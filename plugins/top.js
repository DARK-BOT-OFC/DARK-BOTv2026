const sigModule = require('../config/botSignature');
const BOT_SIGNATURE =
    (typeof sigModule === 'string' && sigModule) ||
    sigModule?.BOT_SIGNATURE ||
    sigModule?.default ||
    '> ༒𝕯𐊅ℜ𝖐-𝕭𝖔𝖙⍉ꤲ';

const TEMAS_SUGERIDOS = [
    'facha',
    'infieles',
    'viciosos',
    'tóxicos',
    'dormilones',
    'celosos',
    'chismosos',
    'pro players'
];

function limpiarJid(jid = '') {
    return String(jid).split('@')[0].split(':')[0].replace(/\D/g, '');
}

function mezclarArray(arr) {
    const copia = [...arr];
    for (let i = copia.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [copia[i], copia[j]] = [copia[j], copia[i]];
    }
    return copia;
}

module.exports = {
    command: ['top', 'top5'],
    help: ['top <tema>'],
    tags: ['fun'],

    async run(sock, senderNumber, m, args, extra) {
        const jid = m.chat || m.key.remoteJid;

        if (!jid || !jid.endsWith('@g.us')) {
            return await sock.sendMessage(jid, {
                text: `*[❗] Este comando solo funciona dentro de grupos.*\n${BOT_SIGNATURE}`
            }, { quoted: m });
        }

        const tema = Array.isArray(args) ? args.join(' ').trim() : '';

        if (!tema) {
            const ejemplos = TEMAS_SUGERIDOS.slice(0, 4)
                .map((t) => `│ • \`.top ${t}\``)
                .join('\n');

            return await sock.sendMessage(jid, {
                text: `╭─❲ 𝕯𐊅ℜ𝖐-𝕭𝖔𝖙⍉ꤲ ❭─▰\n` +
                      `│ 🏆 *Ranking Top 5*\n` +
                      `│ Escribe un tema para armar el top\n` +
                      `│ aleatorio del grupo.\n` +
                      `│\n` +
                      `│ 📌 *Ejemplos:*\n` +
                      `${ejemplos}\n` +
                      `╰─────────────────▰\n` +
                      `${BOT_SIGNATURE}`
            }, { quoted: m });
        }

        try {
            const metadata = await sock.groupMetadata(jid);
            const participants = Array.isArray(metadata?.participants) ? metadata.participants : [];

            const botNum = limpiarJid(sock?.user?.id || '');
            let candidatos = participants
                .map((p) => p?.id)
                .filter((id) => typeof id === 'string' && id.length > 0);

            // Excluir al bot de la lista si hay suficientes miembros
            const sinBot = candidatos.filter((id) => limpiarJid(id) !== botNum);
            if (sinBot.length >= 2) {
                candidatos = sinBot;
            }

            if (candidatos.length === 0) {
                throw new Error('No se encontraron participantes en el grupo.');
            }

            const elegidos = mezclarArray(candidatos).slice(0, 5);
            const medallas = ['🥇', '🥈', '🥉', '4️⃣', '5️⃣'];

            const filas = elegidos.map((userJid, idx) => {
                const num = limpiarJid(userJid);
                const medalla = medallas[idx] || '🏅';
                return `│ ${medalla} @${num}`;
            });

            const tituloTema = tema.charAt(0).toUpperCase() + tema.slice(1);

            const texto = `╭─❲ 𝕯𐊅ℜ𝖐-𝕭𝖔𝖙⍉ꤲ ❭─▰\n` +
                          `│ 🏆 *TOP 5: ${tituloTema}*\n` +
                          `│\n` +
                          `${filas.join('\n')}\n` +
                          `╰─────────────────▰\n` +
                          `${BOT_SIGNATURE}`;

            await sock.sendMessage(jid, {
                text: texto,
                mentions: elegidos
            }, { quoted: m });
        } catch (e) {
            console.error('❌ Error en plugin top:', e);
            await sock.sendMessage(jid, {
                text: `*[❗] No se pudo generar el top en este grupo.*\n${BOT_SIGNATURE}`
            }, { quoted: m });
        }
    }
};
