const fs = require('fs');
const path = require('path');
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

async function fetchImageBuffer(url) {
    if (!url) return null;
    try {
        const res = await fetch(url);
        if (!res.ok) return null;
        const arrayBuf = await res.arrayBuffer();
        return Buffer.from(arrayBuf);
    } catch (_) {
        return null;
    }
}

module.exports = {
    command: ['infogrupo', 'groupinfo', 'infogroup', 'link', 'linkgrupo'],
    help: ['infogrupo', 'link'],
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

        const usedCmd = String(extra?.commandName || '').toLowerCase();
        const onlyLink = ['link', 'linkgrupo'].includes(usedCmd);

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
                        text: '❌ Solo los *admins* del grupo, el *número vinculado al bot* o los *owners* pueden usar este comando.'
                    },
                    { quoted: m }
                );
            }

            const isBotAdmin = Boolean(
                botEntry && (botEntry.admin === 'admin' || botEntry.admin === 'superadmin')
            );

            let inviteLink = '⚠️ _El bot debe ser admin para obtener el enlace._';
            if (isBotAdmin) {
                try {
                    const code = await sock.groupInviteCode(jid);
                    inviteLink = `https://chat.whatsapp.com/${code}`;
                } catch (_) {
                    inviteLink = '⚠️ _No se pudo generar el enlace._';
                }
            }

            if (onlyLink) {
                if (!isBotAdmin) {
                    return sock.sendMessage(
                        jid,
                        { text: '⚠️ El bot debe ser *admin* del grupo para poder obtener el enlace.' },
                        { quoted: m }
                    );
                }
                return sock.sendMessage(
                    jid,
                    { text: `🔗 *Enlace del grupo:*\n${inviteLink}` },
                    { quoted: m }
                );
            }

            const adminsList = participants.filter(
                (p) => p.admin === 'admin' || p.admin === 'superadmin'
            );
            const ownerEntry =
                matchParticipant(participants, metadata?.owner) ||
                participants.find((p) => p.admin === 'superadmin');

            const creatorDigits = toDigits(ownerEntry?.id || ownerEntry?.lid || metadata?.owner || '');
            const creatorMention = creatorDigits ? `@${creatorDigits}` : 'No disponible';

            const creationDate = metadata?.creation
                ? new Date(metadata.creation * 1000).toLocaleDateString('es-VE', {
                      day: '2-digit',
                      month: '2-digit',
                      year: 'numeric'
                  })
                : 'Desconocida';

            const chatDb = global.db?.chats?.[jid] || {};
            const bienvenidaState = chatDb.welcome ? '🟢 Activada' : '🔴 Desactivada';
            const antilinkState = chatDb.antilink ? '🟢 Activado' : '🔴 Desactivado';
            const antiverState = chatDb.antiver ? '🟢 Activado' : '🔴 Desactivado';
            const antiafkState = chatDb.antiafk ? '🟢 Activado' : '🔴 Desactivado';
            const chatState = metadata?.announce ? '🔒 Cerrado (Solo admins)' : '🔓 Abierto';
            const desc = metadata?.desc ? metadata.desc.trim() : '_Sin descripción_';

            const mentions = [];
            if (ownerEntry?.id || creatorDigits) {
                mentions.push(ownerEntry?.id || `${creatorDigits}@s.whatsapp.net`);
            }

            const infoText = [
                '🖤 *INFORMACIÓN DEL GRUPO*',
                '━━━━━━━━━━━━━━━━━━━━',
                `🏷️ *Nombre:* ${metadata?.subject || 'Sin nombre'}`,
                `👑 *Creador:* ${creatorMention}`,
                `📅 *Creado:* ${creationDate}`,
                `👥 *Participantes:* ${participants.length}`,
                `🛡️ *Administradores:* ${adminsList.length}`,
                `💬 *Chat:* ${chatState}`,
                '',
                '*CONFIGURACIÓN DEL BOT*',
                `• *Bienvenida:* ${bienvenidaState}`,
                `• *Antilink:* ${antilinkState}`,
                `• *Antiver:* ${antiverState}`,
                `• *Anti-AFK* ${antiafkState}`,
                '',
                `🔗 *Enlace:*\n${inviteLink}`,
                '',
                `📝 *Descripción:*\n${desc}`,
                '━━━━━━━━━━━━━━━━━━━━'
            ].join('\n');

            // Obtiene la foto actual del grupo (en alta calidad o miniatura) y la descarga en Buffer
            let groupImageBuffer = null;
            try {
                const ppUrl = await sock.profilePictureUrl(jid, 'image').catch(() =>
                    sock.profilePictureUrl(jid, 'preview').catch(() => null)
                );
                groupImageBuffer = await fetchImageBuffer(ppUrl);
            } catch (_) {}

            // Si el grupo no tiene foto o no se pudo descargar, usa menu2.jpg de respaldo
            if (!groupImageBuffer) {
                const fallbackPath = path.join(process.cwd(), 'Menu2.jpg');
                if (fs.existsSync(fallbackPath)) {
                    groupImageBuffer = fs.readFileSync(fallbackPath);
                }
            }

            if (groupImageBuffer) {
                await sock.sendMessage(
                    jid,
                    { image: groupImageBuffer, caption: infoText, mentions },
                    { quoted: m }
                );
            } else {
                await sock.sendMessage(
                    jid,
                    { text: infoText, mentions },
                    { quoted: m }
                );
            }
        } catch (err) {
            console.error('[INFOGRUPO ERROR]:', err);
            await sock.sendMessage(
                jid,
                { text: `❌ No se pudo obtener la información del grupo: ${err?.message || 'error desconocido'}` },
                { quoted: m }
            );
        }
    }
};
