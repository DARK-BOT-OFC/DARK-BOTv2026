const { downloadContentFromMessage } = require('@whiskeysockets/baileys');
const { BOT_SIGNATURE } = require('../config/botSignature');

const AUTO_TO_PRIVATE = true; // true = llega al privado de los owners | false = reenvía en el mismo chat

const UI = {
    noPermiso:
        '╭─「 🔒 *ACCESO DENEGADO* 」\n' +
        '│ ✘ Este comando es exclusivo\n' +
        '│   para *Admins* u *Owners*.\n' +
        '╰────────────────────',

    sinCita:
        '╭─「 ⚠️ *FALTA MENSAJE CITADO* 」\n' +
        '│ Responde a una *foto*, *video*\n' +
        '│ o *nota de voz* de ver una sola vez\n' +
        '│ usando *.antiver*\n' +
        '╰────────────────────',

    noViewOnce:
        '╭─「 ❌ *NO ES VIEW-ONCE* 」\n' +
        '│ El mensaje al que respondiste\n' +
        '│ no tiene contenido oculto.\n' +
        '╰────────────────────',

    errorDescarga:
        '╭─「 💥 *ERROR DE EXTRACCIÓN* 」\n' +
        '│ No se pudo recuperar el archivo.\n' +
        '│ Puede que haya expirado.\n' +
        '╰────────────────────',
};

const normalizeNum = (jid = '') =>
    String(jid).split('@')[0].split(':')[0].replace(/[^0-9]/g, '');

function getOwnersList() {
    const candidates = [];

    try {
        const ownersMod = require('../owners.js');
        if (Array.isArray(ownersMod)) candidates.push(...ownersMod);
        else if (Array.isArray(ownersMod?.owners)) candidates.push(...ownersMod.owners);
        else if (Array.isArray(ownersMod?.default)) candidates.push(...ownersMod.default);
    } catch (_) {}

    if (Array.isArray(global.owner)) {
        candidates.push(...global.owner);
    }

    const nums = candidates
        .map((item) => {
            if (Array.isArray(item)) return normalizeNum(item[0]);
            if (typeof item === 'object' && item !== null) {
                return normalizeNum(item.jid || item.number || item.num || item.id || '');
            }
            return normalizeNum(item);
        })
        .filter(Boolean);

    return [...new Set(nums)].map((num) => ({
        num,
        jid: `${num}@s.whatsapp.net`,
    }));
}

async function checkIsAdmin(sock, m, senderJid) {
    if (!m.isGroup) return false;
    const senderNum = normalizeNum(senderJid);
    const meta = await sock.groupMetadata(m.chat).catch(() => null);
    const participants = meta?.participants || [];
    return participants.some((p) => {
        const isAdmin = p.admin === 'admin' || p.admin === 'superadmin';
        if (!isAdmin) return false;
        const pNum = normalizeNum(p.id || p.jid || '');
        return p.id === senderJid || p.jid === senderJid || (senderNum && pNum && senderNum === pNum);
    });
}

function unwrapViewOnce(messageObj) {
    if (!messageObj) return null;

    const voContainer =
        messageObj.viewOnceMessageV2?.message ||
        messageObj.viewOnceMessageV2Extension?.message ||
        messageObj.viewOnceMessage?.message ||
        null;

    if (!voContainer) return null;

    if (voContainer.imageMessage) {
        return { type: 'image', node: voContainer.imageMessage };
    }
    if (voContainer.videoMessage) {
        return { type: 'video', node: voContainer.videoMessage };
    }
    if (voContainer.audioMessage) {
        return { type: 'audio', node: voContainer.audioMessage };
    }

    return null;
}

async function downloadViewOnceBuffer(extracted) {
    const stream = await downloadContentFromMessage(extracted.node, extracted.type);
    const chunks = [];
    for await (const chunk of stream) {
        chunks.push(chunk);
    }
    return Buffer.concat(chunks);
}

async function sendExtractedMedia(sock, targetJid, senderJid, extracted, buffer, tag = '') {
    const senderNum = normalizeNum(senderJid);
    const originalCaption = extracted.node.caption ? `\n│ *Texto:* ${extracted.node.caption}` : '';
    const sig = BOT_SIGNATURE ? `\n${BOT_SIGNATURE}` : '';
    const caption =
        `╭─「 🔓 *ANTIVER*${tag ? ` (${tag})` : ''} 」\n` +
        `│ *De:* @${senderNum}${originalCaption}\n` +
        `╰────────────────────${sig}`;

    if (extracted.type === 'image') {
        await sock.sendMessage(targetJid, {
            image: buffer,
            caption,
            mentions: senderJid ? [senderJid] : [],
        });
    } else if (extracted.type === 'video') {
        await sock.sendMessage(targetJid, {
            video: buffer,
            caption,
            mentions: senderJid ? [senderJid] : [],
        });
    } else if (extracted.type === 'audio') {
        await sock.sendMessage(targetJid, {
            audio: buffer,
            mimetype: extracted.node.mimetype || 'audio/ogg; codecs=opus',
            ptt: Boolean(extracted.node.ptt),
        });
    }
}

async function listener(sock, m, chat) {
    const chatData = chat || global.db?.chats?.[m.chat] || {};
    if (m.fromMe || m.key?.fromMe || chatData.antiver !== true) return;

    const rawMsg = m.message || m.msg;
    const extracted = unwrapViewOnce(rawMsg);
    if (!extracted) return;

    try {
        const buffer = await downloadViewOnceBuffer(extracted);
        const senderJid = m.sender || m.key?.participant || m.chat;
        const origin = m.isGroup ? 'Auto Grupo' : 'Auto Privado';
        const owners = getOwnersList();

        if (AUTO_TO_PRIVATE && owners.length > 0) {
            for (const owner of owners) {
                await sendExtractedMedia(sock, owner.jid, senderJid, extracted, buffer, origin);
            }
        } else {
            await sendExtractedMedia(sock, m.chat, senderJid, extracted, buffer, origin);
        }
    } catch (err) {
        console.error('[ANTIVER LISTENER ERROR]:', err);
    }
}

let handler = async (m, { conn, isOwner }) => {
    const senderJid = m.sender || m.key?.participant || m.chat;
    const isAdmin = await checkIsAdmin(conn, m, senderJid);

    if (!isAdmin && !isOwner) {
        return await conn.sendMessage(m.chat, { text: UI.noPermiso }, { quoted: m });
    }

    const rawMsg = m.message || m.msg;
    const contextInfo = rawMsg?.extendedTextMessage?.contextInfo;
    const quotedMsg = contextInfo?.quotedMessage;

    if (!quotedMsg) {
        return await conn.sendMessage(m.chat, { text: UI.sinCita }, { quoted: m });
    }

    const manualExtracted = unwrapViewOnce(quotedMsg);
    if (!manualExtracted) {
        return await conn.sendMessage(m.chat, { text: UI.noViewOnce }, { quoted: m });
    }

    try {
        const buffer = await downloadViewOnceBuffer(manualExtracted);
        const originalSender = contextInfo.participant || senderJid;
        await sendExtractedMedia(conn, m.chat, originalSender, manualExtracted, buffer, 'Manual');
    } catch (err) {
        console.error('[ANTIVER MANUAL ERROR]:', err);
        await conn.sendMessage(m.chat, { text: UI.errorDescarga }, { quoted: m });
    }
};

handler.help = ['antiver'];
handler.tags = ['group', 'tools'];
handler.command = ['antiver'];
handler.listener = listener;

module.exports = handler;
