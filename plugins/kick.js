const { owners, isOwner } = require('../owners');

const MAIN_OWNER_NUMBER = (owners?.[0]?.[0] || '584123261234').replace(/[^0-9]/g, '');
const BOT_SIGNATURE = '༒𝕯𐊅ℜ𝖐-𝕭𝖔𝖙⍉ꤲ';

function formatSignature(sig = BOT_SIGNATURE) {
    return `\n> _${sig}_`;
}

function toDigits(val = '') {
    return String(val).split('@')[0].split(':')[0].replace(/[^0-9]/g, '');
}

function isBotLinked(senderDigits, sock) {
    if (!senderDigits) return false;
    const botId = toDigits(sock?.user?.id);
    const botLid = toDigits(sock?.user?.lid);
    return Boolean((botId && senderDigits === botId) || (botLid && senderDigits === botLid));
}

function isOwnerUserTarget(digits, jid, sock) {
    return Boolean(
        (digits && digits === MAIN_OWNER_NUMBER) ||
        (jid && isOwner(jid, sock)) ||
        (digits && isOwner(`${digits}@s.whatsapp.net`, sock))
    );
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

function resolveParticipantJid(entry, fallbackDigits, fallbackRaw) {
    // Prioriza el id o lid exacto que devuelve groupMetadata
    if (entry?.id) return entry.id;
    if (entry?.lid) return entry.lid;
    if (typeof fallbackRaw === 'string' && fallbackRaw.includes('@')) return fallbackRaw;
    return `${fallbackDigits}@s.whatsapp.net`;
}

function extractContextInfo(m) {
    const msg = m?.message || {};
    return (
        msg.extendedTextMessage?.contextInfo ||
        msg.imageMessage?.contextInfo ||
        msg.videoMessage?.contextInfo ||
        msg.documentMessage?.contextInfo ||
        msg.audioMessage?.contextInfo ||
        msg.stickerMessage?.contextInfo ||
        {}
    );
}

function getUsedCommand(m, args = []) {
    const body =
        m?.message?.conversation ||
        m?.message?.extendedTextMessage?.text ||
        m?.message?.imageMessage?.caption ||
        m?.message?.videoMessage?.caption ||
        '';
    const firstToken = body.trim().split(/\s+/)[0]?.toLowerCase() || '';
    const cleanedToken = firstToken.replace(/^[.!#/$%^&*+-]+/, '');
    if (cleanedToken === 'kickall') return 'kickall';
    if ((args?.[0] || '').toLowerCase() === 'kickall') return 'kickall';
    return cleanedToken || 'kick';
}

function chunkArray(arr, size = 5) {
    const chunks = [];
    for (let i = 0; i < arr.length; i += size) {
        chunks.push(arr.slice(i, i + size));
    }
    return chunks;
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function removeParticipantsSafely(sock, jid, targets) {
    const removed = [];
    const failed = [];

    const batches = chunkArray(targets, 5);
    for (let i = 0; i < batches.length; i++) {
        const batch = batches[i];
        try {
            await sock.groupParticipantsUpdate(
                jid,
                batch.map((u) => u.jid),
                'remove'
            );
            removed.push(...batch);
        } catch (batchErr) {
            // Si falla el lote (p.ej. internal-server-error), intenta uno por uno
            for (const user of batch) {
                try {
                    await sleep(400);
                    await sock.groupParticipantsUpdate(jid, [user.jid], 'remove');
                    removed.push(user);
                } catch (singleErr) {
                    failed.push({
                        ...user,
                        error: singleErr?.message || batchErr?.message || 'error desconocido'
                    });
                }
            }
        }
        if (i < batches.length - 1) await sleep(900);
    }

    return { removed, failed };
}

module.exports = {
    command: ['kick', 'ban', 'expulsar', 'kickall'],
    help: ['kick @usuario1 @usuario2', 'kick (respondiendo mensaje)', 'kickall'],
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
            const isSenderOwner = Boolean(extra?.isOwner) || isOwnerUserTarget(senderDigits, rawSender, sock);

            if (!isGroupAdmin && !isBotLinkedNumber && !isSenderOwner) {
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

            const usedCmd = getUsedCommand(m, args);
            const isKickAll = usedCmd === 'kickall';

            if (isKickAll && !isSenderOwner && !isBotLinkedNumber) {
                return sock.sendMessage(
                    jid,
                    { text: '🛡️ El comando *kickall* solo está disponible para los *owners* del bot.' },
                    { quoted: m }
                );
            }

            const toKick = [];
            const skipped = [];
            const seenDigits = new Set();

            if (isKickAll) {
                for (const p of participants) {
                    const targetDigits = toDigits(p?.id || p?.lid || p?.jid);
                    if (!targetDigits || seenDigits.has(targetDigits)) continue;
                    seenDigits.add(targetDigits);

                    const targetJid = resolveParticipantJid(p, targetDigits);

                    if (isOwnerUserTarget(targetDigits, targetJid, sock)) {
                        skipped.push({ digits: targetDigits, jid: targetJid, reason: 'owner intocable' });
                        continue;
                    }

                    if (isBotLinked(targetDigits, sock)) {
                        skipped.push({ digits: targetDigits, jid: targetJid, reason: 'bot' });
                        continue;
                    }

                    if (p?.admin === 'superadmin') {
                        skipped.push({ digits: targetDigits, jid: targetJid, reason: 'creador del grupo' });
                        continue;
                    }

                    toKick.push({ digits: targetDigits, jid: targetJid });
                }
            } else {
                const ctxInfo = extractContextInfo(m);
                const mentioned = Array.isArray(ctxInfo.mentionedJid) ? ctxInfo.mentionedJid : [];
                const quotedSender = ctxInfo.participant ? [ctxInfo.participant] : [];
                const argTargets = (args || [])
                    .map(toDigits)
                    .filter((d) => d.length >= 7)
                    .map((d) => `${d}@s.whatsapp.net`);

                const rawCandidates = [...mentioned, ...quotedSender, ...argTargets];

                if (!rawCandidates.length) {
                    return sock.sendMessage(
                        jid,
                        {
                            text: '⚠️ Menciona a uno o más usuarios, responde a un mensaje, indica un número o usa *kickall*.'
                        },
                        { quoted: m }
                    );
                }

                for (const candidate of rawCandidates) {
                    const entry = matchParticipant(participants, candidate);
                    const targetDigits = toDigits(entry?.id || entry?.lid || candidate);
                    if (!targetDigits || seenDigits.has(targetDigits)) continue;
                    seenDigits.add(targetDigits);

                    const targetJid = resolveParticipantJid(entry, targetDigits, candidate);

                    if (isOwnerUserTarget(targetDigits, targetJid, sock)) {
                        skipped.push({ digits: targetDigits, jid: targetJid, reason: 'owner intocable' });
                        continue;
                    }

                    if (isBotLinked(targetDigits, sock)) {
                        skipped.push({ digits: targetDigits, jid: targetJid, reason: 'bot' });
                        continue;
                    }

                    if (entry?.admin === 'superadmin') {
                        skipped.push({ digits: targetDigits, jid: targetJid, reason: 'creador del grupo' });
                        continue;
                    }

                    toKick.push({ digits: targetDigits, jid: targetJid });
                }
            }

            if (!toKick.length) {
                const reasonsText = skipped
                    .map((s) => `@${s.digits} (${s.reason})`)
                    .join(', ');
                return sock.sendMessage(
                    jid,
                    {
                        text: `⚠️ No hay usuarios expulsables${reasonsText ? ` — protegidos/omitidos: ${reasonsText}` : '.'}`,
                        mentions: skipped.map((s) => s.jid)
                    },
                    { quoted: m }
                );
            }

            const { removed, failed } = await removeParticipantsSafely(sock, jid, toKick);

            if (!removed.length && failed.length) {
                return sock.sendMessage(
                    jid,
                    {
                        text:
                            `❌ WhatsApp devolvió un error al expulsar (${failed[0].error}). ` +
                            `Verifica que el bot sea admin actual y que la sesión/Baileys esté al día.` +
                            formatSignature()
                    },
                    { quoted: m }
                );
            }

            let responseText = '';
            if (isKickAll) {
                responseText = `🧹 *Kickall completado:* se expulsaron *${removed.length}* miembros del grupo.`;
            } else if (removed.length === 1) {
                responseText = `✅ Usuario @${removed[0].digits} expulsado del grupo.`;
            } else {
                responseText =
                    `✅ Se expulsaron *${removed.length}* usuarios:\n` +
                    removed.map((u) => `• @${u.digits}`).join('\n');
            }

            if (failed.length) {
                responseText +=
                    `\n\n❌ *No se pudieron expulsar:* ` +
                    failed.map((f) => `@${f.digits} (${f.error})`).join(', ');
            }

            if (skipped.length) {
                responseText +=
                    `\n\n🛡️ *Protegidos / omitidos:* ` +
                    skipped.map((s) => `@${s.digits} (${s.reason})`).join(', ');
            }

            responseText += formatSignature();

            const allMentions = [
                ...removed.map((u) => u.jid),
                ...failed.map((f) => f.jid),
                ...skipped.map((s) => s.jid)
            ];

            await sock.sendMessage(
                jid,
                { text: responseText, mentions: allMentions },
                { quoted: m }
            );
        } catch (err) {
            console.error('[KICK ERROR]:', err);
            await sock.sendMessage(
                jid,
                { text: `❌ No se pudo completar la expulsión: ${err?.message || 'error desconocido'}` },
                { quoted: m }
            );
        }
    }
};
