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
    command: ['grupo', 'group'],
    help: ['grupo abrir', 'grupo cerrar'],
    tags: ['admin'],

    async run(sock, senderNumber, m, args, extra) {
        const jid = m?.chat || m?.key?.remoteJid;
        if (!jid || !jid.endsWith('@g.us')) {
            return sock.sendMessage(jid, { text: '⚠️ Este comando solo funciona en grupos.' }, { quoted: m });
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
                        text: '❌ Solo los *admins* del grupo, el *número vinculado al bot* o los *owners* pueden abrir o cerrar el grupo.'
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

            const action = String(args?.[0] || '').toLowerCase();

            if (['cerrar', 'close', 'off', 'bloquear'].includes(action)) {
                await sock.groupSettingUpdate(jid, 'announcement');
                await sock.sendMessage(
                    jid,
                    { text: '🔒 Grupo *cerrado*: solo los administradores pueden enviar mensajes.' },
                    { quoted: m }
                );
            } else if (['abrir', 'open', 'on', 'desbloquear'].includes(action)) {
                await sock.groupSettingUpdate(jid, 'not_announcement');
                await sock.sendMessage(
                    jid,
                    { text: '🔓 Grupo *abierto*: todos los participantes pueden enviar mensajes.' },
                    { quoted: m }
                );
            } else {
                await sock.sendMessage(
                    jid,
                    { text: '⚙️ Usa *.grupo abrir* para abrir el grupo o *.grupo cerrar* para cerrarlo.' },
                    { quoted: m }
                );
            }
        } catch (err) {
            console.error('[GRUPO ERROR]:', err);
            await sock.sendMessage(
                jid,
                { text: `❌ No se pudo cambiar el estado del grupo: ${err?.message || 'error desconocido'}` },
                { quoted: m }
            );
        }
    }
};
