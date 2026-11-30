const { owners, isOwner } = require('../owners');

const MAIN_OWNER_NUMBER = (owners?.[0]?.[0] || '584123261234').replace(/[^0-9]/g, '');

function toDigits(val = '') {
    return String(val).split('@')[0].split(':')[0].replace(/[^0-9]/g, '');
}

function isBotLinked(senderDigits, sock) {
    if (!senderDigits) return false;
    const botId = toDigits(sock?.user?.id);
    const botLid = toDigits(sock?.user?.lid);
    return Boolean((botId && senderDigits === botId) || (botLid && senderDigits === botLid));
}

function matchParticipant(participants, rawId) {
    const digits = toDigits(rawId);
    if (!digits) return null;
    return (
        participants.find((p) => {
            const candidates = [p?.id, p?.lid, p?.phoneNumber, p?.jid].filter(Boolean).map(toDigits);
            return candidates.includes(digits);
        }) || null
    );
}

module.exports = {
    command: ['kick', 'ban', 'expulsar'],
    help: ['kick @usuario'],
    tags: ['admin'],

    async run(sock, senderNumber, m, args, extra) {
        const jid = m?.chat || m?.key?.remoteJid;
        if (!jid || !jid.endsWith('@g.us')) {
            return sock.sendMessage(
                jid,
                { text: '⚠️ Este comando solo funciona en grupos.' },
                { quoted: m }
            );
        }

        try {
            const metadata = await sock.groupMetadata(jid);
            const participants = metadata?.participants || [];

            const rawSender = senderNumber || m?.sender || m?.key?.participant || '';
            const senderDigits = toDigits(rawSender);

            const senderEntry = matchParticipant(participants, senderDigits);
            const botEntry =
                matchParticipant(participants, toDigits(sock?.user?.id)) ||
                matchParticipant(participants, toDigits(sock?.user?.lid));

            const isGroupAdmin = Boolean(
                senderEntry && (senderEntry.admin === 'admin' || senderEntry.admin === 'superadmin')
            );
            const isBotLinkedNumber = isBotLinked(senderDigits, sock);
            const isOwnerUser = Boolean(extra?.isOwner) || isOwner(rawSender, sock);

            if (!isGroupAdmin && !isBotLinkedNumber && !isOwnerUser) {
                return sock.sendMessage(
                    jid,
                    {
                        text: '❌ Solo los *admins* del grupo, el *número vinculado al bot* o los *owners* pueden expulsar usuarios.'
                    },
                    { quoted: m }
                );
            }

            const isBotAdmin = Boolean(
                botEntry && (botEntry.admin === 'admin' || botEntry.admin === 'superadmin')
            );
            if (!isBotAdmin) {
                return sock.sendMessage(
                    jid,
                    { text: '⚠️ El bot debe ser *admin* del grupo para poder aplicar este comando.' },
                    { quoted: m }
                );
            }

            const ctxInfo =
                m?.message?.extendedTextMessage?.contextInfo ||
                m?.message?.imageMessage?.contextInfo ||
                m?.message?.videoMessage?.contextInfo ||
                {};

            const mentioned = ctxInfo.mentionedJid || [];
            const quotedSender = ctxInfo.participant;
            const argDigits = (args || []).map(toDigits).find(Boolean);
            const targetRaw = mentioned[0] || quotedSender || (argDigits ? `${argDigits}@s.whatsapp.net` : null);

            if (!targetRaw) {
                return sock.sendMessage(
                    jid,
                    { text: '⚠️ Menciona, responde o indica el número del usuario que deseas expulsar.' },
                    { quoted: m }
                );
            }

            const targetEntry = matchParticipant(participants, targetRaw);
            const targetDigits = toDigits(targetEntry?.id || targetEntry?.lid || targetRaw);
            const targetJid = targetEntry?.id || `${targetDigits}@s.whatsapp.net`;

            if (!targetDigits) {
                return sock.sendMessage(
                    jid,
                    { text: '⚠️ No pude identificar al usuario objetivo en el grupo.' },
                    { quoted: m }
                );
            }

            if (targetDigits === MAIN_OWNER_NUMBER || isOwner(targetJid, sock)) {
                return sock.sendMessage(
                    jid,
                    { text: '🛡️ No puedo expulsar a un *owner* del bot.' },
                    { quoted: m }
                );
            }

            if (isBotLinked(targetDigits, sock)) {
                return sock.sendMessage(
                    jid,
                    { text: '🤖 No puedo expulsarme a mí mismo con este comando.' },
                    { quoted: m }
                );
            }

            await sock.groupParticipantsUpdate(jid, [targetJid], 'remove');
            await sock.sendMessage(
                jid,
                { text: `✅ Usuario @${targetDigits} expulsado del grupo.`, mentions: [targetJid] },
                { quoted: m }
            );
        } catch (err) {
            console.error('[KICK ERROR]:', err);
            await sock.sendMessage(
                jid,
                { text: `❌ No se pudo expulsar al usuario: ${err?.message || 'error desconocido'}` },
                { quoted: m }
            );
        }
    }
};
