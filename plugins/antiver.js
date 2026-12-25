const { downloadContentFromMessage } = require('@whiskeysockets/baileys');
const { BOT_SIGNATURE } = require('../config/botSignature');

const AUTO_TO_PRIVATE = true; // true = llega al privado de los owners | false = reenvía en el mismo chat
const MAX_CACHE_ITEMS = 5000;
const CACHE_TTL_MS = 24 * 60 * 60 * 1000;
const viewOnceCache = new Map();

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

    sinRutaMedia:
        '╭─「 ⚠️ *SIN RUTA DE ARCHIVO* 」\n' +
        '│ WhatsApp no envió *url* ni *directPath*\n' +
        '│ en este mensaje citado (suele pasar\n' +
        '│ en mensajes antiguos o ya abiertos).\n' +
        '│ Prueba con uno recién enviado.\n' +
        '╰────────────────────',

    errorDescarga:
        '╭─「 💥 *ERROR DE EXTRACCIÓN* 」\n' +
        '│ No se pudo descargar el medio.\n' +
        '│ Revisa los logs en consola.\n' +
        '╰────────────────────',
};

const normalizeNum = (jid = '') =>
    String(jid).split('@')[0].split(':')[0].replace(/[^0-9]/g, '');

function pruneCache(now = Date.now()) {
    for (const [key, entry] of viewOnceCache.entries()) {
        if (!entry || now - entry.savedAt > CACHE_TTL_MS) {
            viewOnceCache.delete(key);
        }
    }

    while (viewOnceCache.size > MAX_CACHE_ITEMS) {
        const oldestKey = viewOnceCache.keys().next().value;
        if (oldestKey === undefined) break;
        viewOnceCache.delete(oldestKey);
    }
}

function hasMediaRef(node) {
    if (!node || typeof node !== 'object') return false;
    return Boolean(node.url || node.directPath || node.mediaKey);
}

function saveToCache(msgId, extracted, senderJid) {
    if (!msgId || !extracted?.node) return;
    if (!hasMediaRef(extracted.node)) return;

    const now = Date.now();
    pruneCache(now);

    const key = String(msgId);
    if (viewOnceCache.has(key)) {
        viewOnceCache.delete(key);
    }

    viewOnceCache.set(key, {
        type: extracted.type,
        node: extracted.node,
        senderJid: senderJid || '',
        savedAt: now,
    });
}

function getFromCache(msgId) {
    if (!msgId) return null;
    const key = String(msgId);
    const entry = viewOnceCache.get(key);
    if (!entry) return null;

    if (Date.now() - entry.savedAt > CACHE_TTL_MS) {
        viewOnceCache.delete(key);
        return null;
    }

    viewOnceCache.delete(key);
    viewOnceCache.set(key, entry);
    return entry;
}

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
        const pNum = normalizeNum(p.id || p.jid || p.lid || '');
        return (
            p.id === senderJid ||
            p.jid === senderJid ||
            p.lid === senderJid ||
            (senderNum && pNum && senderNum === pNum)
        );
    });
}

/**
 * Busca recursivamente cualquier medio viewOnce o con referencia de archivo
 * dentro de estructuras anidadas de Baileys.
 */
function findMediaDeep(obj, isInsideViewOnceWrapper = false, visited = new Set()) {
    if (!obj || typeof obj !== 'object' || visited.has(obj)) return null;
    visited.add(obj);

    const mediaMap = [
        { key: 'imageMessage', type: 'image' },
        { key: 'videoMessage', type: 'video' },
        { key: 'audioMessage', type: 'audio' },
        { key: 'documentMessage', type: 'document' },
    ];

    for (const { key, type } of mediaMap) {
        const node = obj[key];
        if (node && typeof node === 'object') {
            const markedViewOnce = Boolean(
                isInsideViewOnceWrapper ||
                node.viewOnce === true ||
                node.isViewOnce === true
            );
            if (markedViewOnce || hasMediaRef(node)) {
                return {
                    type,
                    node,
                    isViewOnce: markedViewOnce,
                };
            }
        }
    }

    const wrapperKeys = [
        'viewOnceMessageV2',
        'viewOnceMessageV2Extension',
        'viewOnceMessage',
        'ephemeralMessage',
        'documentWithCaptionMessage',
        'editedMessage',
        'associatedChildMessage',
        'message',
    ];

    for (const wKey of wrapperKeys) {
        if (obj[wKey] && typeof obj[wKey] === 'object') {
            const nextIsVO = isInsideViewOnceWrapper || wKey.toLowerCase().includes('viewonce');
            const found = findMediaDeep(obj[wKey], nextIsVO, visited);
            if (found) return found;
        }
    }

    for (const val of Object.values(obj)) {
        if (val && typeof val === 'object') {
            const found = findMediaDeep(val, isInsideViewOnceWrapper, visited);
            if (found) return found;
        }
    }

    return null;
}

function unwrapViewOnce(messageObj, allowNonFlaggedMedia = false) {
    if (!messageObj) return null;
    const found = findMediaDeep(messageObj, false);
    if (!found) return null;
    if (found.isViewOnce || allowNonFlaggedMedia) {
        return { type: found.type, node: found.node };
    }
    return null;
}

function hydrateExtractedFromCache(extracted, stanzaId, m) {
    if (!extracted) return null;

    const cached = getFromCache(stanzaId) || getFromCache(m?.quoted?.id);
    if (!cached) return extracted;

    const mergedNode = {
        ...cached.node,
        ...extracted.node,
        url: extracted.node.url || cached.node.url,
        directPath: extracted.node.directPath || cached.node.directPath,
        mediaKey: extracted.node.mediaKey || cached.node.mediaKey,
        fileEncSha256: extracted.node.fileEncSha256 || cached.node.fileEncSha256,
        fileSha256: extracted.node.fileSha256 || cached.node.fileSha256,
        mimetype: extracted.node.mimetype || cached.node.mimetype,
        caption: extracted.node.caption || cached.node.caption,
        fileName: extracted.node.fileName || cached.node.fileName,
        ptt: extracted.node.ptt ?? cached.node.ptt,
    };

    return {
        type: extracted.type || cached.type,
        node: mergedNode,
    };
}

async function streamToBuffer(stream) {
    if (Buffer.isBuffer(stream)) return stream;
    const chunks = [];
    for await (const chunk of stream) {
        chunks.push(chunk);
    }
    return Buffer.concat(chunks);
}

async function downloadViewOnceBuffer(extracted, m = null) {
    const hasDirectMediaRef = hasMediaRef(extracted?.node);

    if (m?.quoted && typeof m.quoted.download === 'function') {
        try {
            const quotedBuf = await m.quoted.download();
            if (quotedBuf && quotedBuf.length > 0) {
                return Buffer.isBuffer(quotedBuf) ? quotedBuf : await streamToBuffer(quotedBuf);
            }
        } catch (quotedErr) {
            console.warn(
                '[ANTIVER] m.quoted.download() falló, probando downloadContentFromMessage:',
                quotedErr?.message || quotedErr
            );
        }
    }

    if (!hasDirectMediaRef) {
        console.warn('[ANTIVER] Sin url, directPath ni mediaKey en node:', {
            type: extracted?.type,
            keys: extracted?.node ? Object.keys(extracted.node) : [],
        });
        const err = new Error('No valid media URL, directPath or mediaKey present in message');
        err.code = 'MISSING_MEDIA_REF';
        throw err;
    }

    const stream = await downloadContentFromMessage(extracted.node, extracted.type);
    return await streamToBuffer(stream);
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
    } else if (extracted.type === 'document') {
        await sock.sendMessage(targetJid, {
            document: buffer,
            mimetype: extracted.node.mimetype || 'application/octet-stream',
            fileName: extracted.node.fileName || 'archivo_viewonce',
            caption,
            mentions: senderJid ? [senderJid] : [],
        });
    }
}

function getChatRecord(m, chat) {
    if (chat && typeof chat === 'object') return chat;
    const chatId = m?.chat;
    if (!chatId) return {};

    return (
        global.db?.data?.chats?.[chatId] ||
        global.db?.chats?.[chatId] ||
        {}
    );
}

function isAntiverEnabled(m, chat) {
    const chatDb = getChatRecord(m, chat);
    const val = chatDb.antiver ?? chatDb.antiViewOnce;
    return val === true || val === 1 || val === 'on';
}

function isOwnAntiverOutput(m) {
    const text =
        m?.message?.extendedTextMessage?.text ||
        m?.message?.conversation ||
        m?.message?.imageMessage?.caption ||
        m?.message?.videoMessage?.caption ||
        '';
    return text.includes('🔓 *ANTIVER*');
}

async function listener(sock, m, chat) {
    if (!m || isOwnAntiverOutput(m)) return;

    const rawMsg = m.message || m.msg;
    const extracted = unwrapViewOnce(rawMsg, false);
    const senderJid = m.sender || m.key?.participant || m.chat;
    const msgId = m.key?.id || m.id;

    if (extracted && msgId) {
        saveToCache(msgId, extracted, senderJid);
    }

    if (!isAntiverEnabled(m, chat)) return;
    if (!extracted) return;

    try {
        const buffer = await downloadViewOnceBuffer(extracted, m);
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
        console.error('[ANTIVER LISTENER ERROR]:', err?.message || err, err?.stack || '');
    }
}

function getQuotedInfo(m) {
    const rawMsg = m.message || m.msg;

    const contextInfo =
        findContextInfoDeep(rawMsg) ||
        m.quoted?.fakeObj?.message?.extendedTextMessage?.contextInfo ||
        null;

    const quotedMsg =
        contextInfo?.quotedMessage ||
        m.quoted?.message ||
        m.quoted?.fakeObj?.message ||
        null;

    const stanzaId =
        contextInfo?.stanzaId ||
        m.quoted?.key?.id ||
        m.quoted?.id ||
        null;

    const originalSender =
        contextInfo?.participant ||
        m.quoted?.sender ||
        m.quoted?.key?.participant ||
        null;

    return { quotedMsg, stanzaId, originalSender };
}

function findContextInfoDeep(obj, visited = new Set()) {
    if (!obj || typeof obj !== 'object' || visited.has(obj)) return null;
    visited.add(obj);

    if (obj.contextInfo && typeof obj.contextInfo === 'object') {
        if (obj.contextInfo.quotedMessage || obj.contextInfo.stanzaId) {
            return obj.contextInfo;
        }
    }

    for (const val of Object.values(obj)) {
        if (val && typeof val === 'object') {
            const found = findContextInfoDeep(val, visited);
            if (found) return found;
        }
    }

    return null;
}

let handler = async (m, { conn, isOwner }) => {
    const senderJid = m.sender || m.key?.participant || m.chat;
    const isAdmin = await checkIsAdmin(conn, m, senderJid);

    if (!isAdmin && !isOwner) {
        return await conn.sendMessage(m.chat, { text: UI.noPermiso }, { quoted: m });
    }

    const { quotedMsg, stanzaId, originalSender } = getQuotedInfo(m);

    if (!quotedMsg) {
        return await conn.sendMessage(m.chat, { text: UI.sinCita }, { quoted: m });
    }

    let rawExtracted = unwrapViewOnce(quotedMsg, true);
    if (!rawExtracted && m.quoted) {
        rawExtracted = unwrapViewOnce(m.quoted, true);
    }

    if (!rawExtracted) {
        return await conn.sendMessage(m.chat, { text: UI.noViewOnce }, { quoted: m });
    }

    const manualExtracted = hydrateExtractedFromCache(rawExtracted, stanzaId, m);
    const cachedEntry = getFromCache(stanzaId) || getFromCache(m?.quoted?.id);

    try {
        const buffer = await downloadViewOnceBuffer(manualExtracted, m);
        await sendExtractedMedia(
            conn,
            m.chat,
            originalSender || cachedEntry?.senderJid || senderJid,
            manualExtracted,
            buffer,
            'Manual'
        );
    } catch (err) {
        console.error('[ANTIVER MANUAL ERROR]:', err?.message || err, err?.stack || '');
        if (err?.code === 'MISSING_MEDIA_REF') {
            return await conn.sendMessage(m.chat, { text: UI.sinRutaMedia }, { quoted: m });
        }
        await conn.sendMessage(m.chat, { text: UI.errorDescarga }, { quoted: m });
    }
};

handler.help = ['antiver'];
handler.tags = ['group', 'tools'];
handler.command = ['antiver'];
handler.listener = listener;

module.exports = handler;
