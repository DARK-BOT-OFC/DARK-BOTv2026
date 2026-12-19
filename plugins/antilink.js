const MAX_WARNINGS = 3;

let BOT_SIGNATURE = '';
try {
    ({ BOT_SIGNATURE = '' } = require('../config/botSignature'));
} catch (e) {
    console.warn('[ANTILINK] No se pudo cargar ../config/botSignature:', e.message);
}

function withSignature(text) {
    const sig = String(BOT_SIGNATURE || '').trim();
    return sig ? `${text}\n\n${sig}` : text;
}

// Expresión amplia para URLs, invitaciones, canales, redes sociales y dominios
const linkRegex = new RegExp(
    [
        // Protocolos o www con cualquier dominio
        '(?:https?:\\/\\/|www\\.)[\\w\\-]+(?:\\.[\\w\\-]+)+(?:[\\/#?][^\\s]*)?',
        // WhatsApp (grupos, canales, enlaces directos, comunidades)
        '(?:chat\\.)?whatsapp\\.com\\/(?:invite\\/|channel\\/)?[0-9A-Za-z_-]{6,}',
        '(?:wa\\.me|api\\.whatsapp\\.com)\\/[0-9A-Za-z_+\\-?=&]+',
        // Telegram (usuarios, canales, grupos, enlaces de invitación / joinchat)
        '(?:t\\.me|telegram\\.me|telegram\\.dog|tx\\.me)\\/(?:joinchat\\/|\\+)?[0-9A-Za-z_\\-\\/]+',
        // Discord (invitaciones, servidores, canales, webhooks)
        '(?:discord\\.gg|discord\\.com\\/invite|discordapp\\.com\\/invite|discord\\.com\\/channels|ptb\\.discord\\.com\\/invite|canary\\.discord\\.com\\/invite)\\/[0-9A-Za-z\\-_\\/]+',
        // Redes sociales, streaming, mensajería y plataformas
        '(?:youtu\\.be|youtube\\.com|m\\.youtube\\.com)\\/(?:watch|shorts|live|channel|c|user|@)?[0-9A-Za-z_\\-?=&\\/]*',
        '(?:vm\\.|vt\\.|www\\.|m\\.)?tiktok\\.com\\/[0-9A-Za-z_@.\\-\\/?=&]+',
        '(?:www\\.)?instagram\\.com\\/(?:p|reel|reels|tv|stories|channel)?\\/?[0-9A-Za-z_.-\\/]*',
        '(?:www\\.|m\\.|web\\.)?(?:facebook\\.com|fb\\.watch|fb\\.gg)\\/[0-9A-Za-z_.-\\/?=&]+',
        '(?:www\\.|mobile\\.)?(?:twitter\\.com|x\\.com)\\/[0-9A-Za-z_\\-\\/]+',
        '(?:www\\.|m\\.)?(?:twitch\\.tv|kick\\.com|trovo\\.live)\\/[0-9A-Za-z_\\-\\/]+',
        '(?:www\\.|old\\.|v\\.)?reddit\\.com\\/(?:r|u|user|s)\\/[0-9A-Za-z_\\-\\/]+',
        '(?:www\\.)?(?:threads\\.net|snapchat\\.com|t\\.snapchat\\.com|kwai\\.com|pinterest\\.com|pin\\.it|linkedin\\.com|bsky\\.app|mastodon\\.social|vk\\.com|ok\\.ru|line\\.me|signal\\.group|matrix\\.to)\\/[0-9A-Za-z_@.\\-\\/?=&]+',
        // Dominios sueltos comunes sin http/www
        '\\b[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?\\.(?:com|net|org|edu|gov|mil|co|es|ve|me|io|info|biz|cc|xyz|tv|gg|to|ly|gl|be|app|dev|site|online|store|shop|pro|link|click|live|news|ar|mx|cl|pe|br|us|uk)\\b'
    ].join('|'),
    'i'
);

const OWNER_NUMBERS = new Set(['584123261234']);
const OWNER_LIDS = new Set(['28510563336305']);

function extractDigits(jid = '') {
    return String(jid).split('@')[0].split(':')[0].replace(/[^0-9]/g, '');
}

function extractText(msg = {}) {
    return (
        msg.conversation ||
        msg.extendedTextMessage?.text ||
        msg.imageMessage?.caption ||
        msg.videoMessage?.caption ||
        msg.documentWithCaptionMessage?.message?.documentMessage?.caption ||
        msg.ephemeralMessage?.message?.conversation ||
        msg.ephemeralMessage?.message?.extendedTextMessage?.text ||
        msg.viewOnceMessage?.message?.imageMessage?.caption ||
        msg.viewOnceMessage?.message?.videoMessage?.caption ||
        msg.viewOnceMessageV2?.message?.imageMessage?.caption ||
        msg.viewOnceMessageV2?.message?.videoMessage?.caption ||
        ''
    );
}

module.exports = {
    command: [],
    help: ['antilink (automático - 3 advertencias)'],
    tags: ['group'],

    onLoad(sock) {
        if (!sock || typeof sock.ev?.on !== 'function') return;

        sock.ev.on('messages.upsert', async ({ messages, type }) => {
            try {
                if (type !== 'notify') return;
                const m = messages?.[0];
                if (!m || !m.message || m.key?.fromMe) return;

                const jid = m.key?.remoteJid;
                if (!jid || !jid.endsWith('@g.us')) return;

                const chatDb = global.db?.chats?.[jid];
                if (!chatDb?.antilink) return;

                const text = extractText(m.message);
                if (!text || !linkRegex.test(text)) return;

                const senderJid = m.key.participant || m.participant || '';
                const altJid = m.key.participantAlt || '';
                const senderDigits = extractDigits(senderJid);
                const altDigits = extractDigits(altJid);

                const groupMetadata = await sock.groupMetadata(jid).catch(() => null);
                if (!groupMetadata) return;

                const participants = groupMetadata.participants || [];
                const adminIds = new Set();
                for (const p of participants) {
                    if (!p.admin) continue;
                    if (p.id) adminIds.add(extractDigits(p.id));
                    if (p.jid) adminIds.add(extractDigits(p.jid));
                    if (p.lid) adminIds.add(extractDigits(p.lid));
                }

                // Ignorar administradores
                if (
                    (senderDigits && adminIds.has(senderDigits)) ||
                    (altDigits && adminIds.has(altDigits))
                ) {
                    return;
                }

                // Ignorar dueños configurados
                if (
                    OWNER_NUMBERS.has(senderDigits) ||
                    OWNER_NUMBERS.has(altDigits) ||
                    OWNER_LIDS.has(senderDigits) ||
                    OWNER_LIDS.has(altDigits)
                ) {
                    return;
                }

                // Ignorar al propio bot
                const botDigits = extractDigits(sock.user?.id || '');
                const botLidDigits = extractDigits(sock.user?.lid || '');
                if (
                    (botDigits && (senderDigits === botDigits || altDigits === botDigits)) ||
                    (botLidDigits && (senderDigits === botLidDigits || altDigits === botLidDigits))
                ) {
                    return;
                }

                const mentionJid = senderJid || altJid || jid;
                const displayTag = senderDigits || altDigits || 'usuario';
                const warnKey = altDigits || senderDigits || mentionJid;

                if (!chatDb.antilinkWarns || typeof chatDb.antilinkWarns !== 'object') {
                    chatDb.antilinkWarns = {};
                }
                const currentWarns = (Number(chatDb.antilinkWarns[warnKey]) || 0) + 1;
                chatDb.antilinkWarns[warnKey] = currentWarns;

                // 1. Eliminar siempre el mensaje con el enlace
                try {
                    await sock.sendMessage(jid, { delete: m.key });
                } catch (e) {
                    console.error('[ANTILINK] Error al borrar mensaje:', e);
                }

                const remaining = Math.max(0, MAX_WARNINGS - currentWarns);
                const groupDesc = groupMetadata?.desc ? groupMetadata.desc.trim() : 'Sin descripción establecida.';

                // 2. Advertencia (1/3 y 2/3) con BOT_SIGNATURE al final
                if (currentWarns < MAX_WARNINGS) {
                    const avisoTexto = withSignature(
`╭━━━━━━━━━━━━━━━━━━━━╮
┃  ⚠️ *ADVERTENCIA ANTI-LINK* ⚠️
╰━━━━━━━━━━━━━━━━━━━━╯

👤 *Usuario:* @${displayTag}
🚫 *Motivo:* Envío de enlaces prohibidos (WhatsApp, Telegram, Discord, redes o URLs).
📊 *Advertencia:* ${currentWarns}/${MAX_WARNINGS}
⏳ *Oportunidades restantes:* ${remaining}

📌 _A la 3.ª advertencia serás expulsado del grupo._`
                    );

                    await sock.sendMessage(jid, {
                        text: avisoTexto,
                        mentions: [mentionJid]
                    });
                    return;
                }

                // 3. Expulsión (3/3) con BOT_SIGNATURE al final
                delete chatDb.antilinkWarns[warnKey];

                const alertaTexto = withSignature(
`╭━━━━━━━━━━━━━━━━━━━━╮
┃  🚫 *¡ANTI-LINK ACTIVADO!* 🚫
╰━━━━━━━━━━━━━━━━━━━━╯

👤 *Usuario:* @${displayTag}
⚠️ *Motivo:* Acumuló ${MAX_WARNINGS}/${MAX_WARNINGS} advertencias por enlaces prohibidos.

📜 *REGLAS DEL GRUPO:*
${groupDesc}

💀 *Estado:* Expulsado del grupo.

📌 _Las normas se respetan._`
                );

                await sock.sendMessage(jid, {
                    text: alertaTexto,
                    mentions: [mentionJid]
                });

                try {
                    await sock.groupParticipantsUpdate(jid, [mentionJid], 'remove');
                } catch (e) {
                    console.error('[ANTILINK] Error al expulsar usuario:', e);
                }
            } catch (err) {
                console.error('[ANTILINK PLUGIN ERROR]:', err);
            }
        });
    }
};
