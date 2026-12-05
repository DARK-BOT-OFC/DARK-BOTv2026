const fs = require('fs');
const path = require('path');
const { isOwner } = require('../owners.js');
const { smsg } = require('../simple.js');

const PREFIX = '.';
const activeSessions = new Map(); // ownerJid -> { groupJid, groupSubject, bridgeText }
let boundSock = null;
let emitPatched = false;
let commandIndex = new Map();
const processedIds = new Set();
const mirroredOutgoingIds = new Set();

function normalizeJid(jid = '') {
    if (!jid) return '';
    const [userPart, serverPart] = jid.split('@');
    const cleanUser = (userPart || '').split(':')[0];
    return serverPart ? `${cleanUser}@${serverPart}` : `${cleanUser}@s.whatsapp.net`;
}

function markSetId(set, id, maxSize = 600) {
    if (!id) return;
    set.add(id);
    if (set.size > maxSize) {
        const first = set.values().next().value;
        set.delete(first);
    }
}

function collectCommandNames(mod, fileName) {
    const names = new Set();
    if (!mod) return names;

    const addEntry = (val) => {
        if (!val) return;
        if (val instanceof RegExp) {
            names.add(val);
        } else if (typeof val === 'string') {
            val.split(/[,|\s]+/).forEach((part) => {
                const clean = part.trim().toLowerCase().replace(/^\.+/, '');
                if (clean) names.add(clean);
            });
        } else if (Array.isArray(val)) {
            val.forEach(addEntry);
        }
    };

    addEntry(mod.command);
    addEntry(mod.alias);
    addEntry(mod.aliases);
    addEntry(mod.help);
    if (typeof mod.name === 'string') addEntry(mod.name);

    const baseName = path.basename(fileName, '.js').toLowerCase().replace(/[-_]/g, '');
    if (baseName) names.add(baseName);

    return names;
}

function rebuildCommandIndex() {
    const map = new Map();
    const pluginsDir = __dirname;
    if (!fs.existsSync(pluginsDir)) return map;

    const files = fs.readdirSync(pluginsDir).filter((f) => f.endsWith('.js') && f !== path.basename(__filename));
    for (const file of files) {
        try {
            const fullPath = path.join(pluginsDir, file);
            delete require.cache[require.resolve(fullPath)];
            const mod = require(fullPath);
            if (!mod) continue;

            const hasRunner =
                typeof mod.run === 'function' ||
                typeof mod.execute === 'function' ||
                typeof mod === 'function';
            if (!hasRunner) continue;

            const entries = collectCommandNames(mod, file);
            for (const entry of entries) {
                if (entry instanceof RegExp) {
                    map.set(entry.toString(), { regex: entry, mod });
                } else {
                    map.set(entry, { mod });
                }
            }
        } catch (err) {
            console.error(`[REMOTE-CONTROL] Error indexando ${file}:`, err.message);
        }
    }
    return map;
}

function findPluginForCommand(cmdName) {
    if (!commandIndex.size) {
        commandIndex = rebuildCommandIndex();
    }
    const clean = (cmdName || '').toLowerCase().replace(/^\.+/, '');
    if (!clean) return null;

    if (commandIndex.has(clean)) {
        return commandIndex.get(clean).mod;
    }

    for (const [, item] of commandIndex.entries()) {
        if (item.regex && item.regex.test(clean)) {
            return item.mod;
        }
    }
    return null;
}

function ensureGroupChatDb(groupJid) {
    global.db = global.db || { chats: {}, users: {} };
    global.db.chats = global.db.chats || {};
    if (!global.db.chats[groupJid]) {
        global.db.chats[groupJid] = { autosticker: false, audios: true, simi: false };
    }
    return global.db.chats[groupJid];
}

function getSessionsForGroup(groupJid) {
    const normGroup = normalizeJid(groupJid);
    const list = [];
    for (const [ownerJid, sess] of activeSessions.entries()) {
        if (normalizeJid(sess.groupJid) === normGroup) {
            list.push({ ownerJid, ...sess });
        }
    }
    return list;
}

function createMirroredGroupSock(sock, targetGroupJid, ownerPrivateJid, capturedOutputs) {
    const mirrorToPrivate = async (content) => {
        try {
            if (!content || typeof content !== 'object') return;
            const copy = { ...content };
            delete copy.mentions;
            const sent = await sock.sendMessage(ownerPrivateJid, copy);
            if (sent?.key?.id) markSetId(mirroredOutgoingIds, sent.key.id);
        } catch (e) {
            console.error('[REMOTE MIRROR ERROR]:', e.message);
        }
    };

    return new Proxy(sock, {
        get(target, prop) {
            if (prop === 'sendMessage') {
                return async (jid, content, options = {}) => {
                    const normTarget = normalizeJid(jid);
                    const destJid =
                        !normTarget || normTarget === normalizeJid(ownerPrivateJid)
                            ? targetGroupJid
                            : jid;

                    const cleanOpts = { ...options };
                    if (
                        cleanOpts.quoted &&
                        normalizeJid(cleanOpts.quoted.chat || cleanOpts.quoted.key?.remoteJid) ===
                            normalizeJid(ownerPrivateJid)
                    ) {
                        delete cleanOpts.quoted;
                    }

                    const res = await target.sendMessage(destJid, content, cleanOpts);
                    if (res?.key?.id) markSetId(mirroredOutgoingIds, res.key.id);
                    capturedOutputs.push({ content, options: cleanOpts });
                    await mirrorToPrivate(content);
                    return res;
                };
            }

            if (prop === 'sendPresenceUpdate') {
                return async (type, jid) => {
                    const destJid =
                        !jid || normalizeJid(jid) === normalizeJid(ownerPrivateJid)
                            ? targetGroupJid
                            : jid;
                    return target.sendPresenceUpdate(type, destJid);
                };
            }

            if (prop === 'groupMetadata') {
                return async (jid) => target.groupMetadata(jid || targetGroupJid);
            }

            const val = Reflect.get(target, prop, target);
            return typeof val === 'function' ? val.bind(target) : val;
        }
    });
}

async function dispatchRemoteCommand(sock, session, rawCmdText, privateMsg, ownerNumber) {
    const trimmed = rawCmdText.trim();
    if (!trimmed.startsWith(PREFIX)) return false;

    const parts = trimmed.slice(PREFIX.length).trim().split(/ +/);
    const cmdName = (parts.shift() || '').toLowerCase();
    if (!cmdName) return false;

    const targetMod = findPluginForCommand(cmdName);
    if (!targetMod) return false;

    const targetGroupJid = session.groupJid;
    ensureGroupChatDb(targetGroupJid);

    const botJid = normalizeJid(sock.user?.id || '');
    const ownerPrivateJid = normalizeJid(privateMsg.chat || privateMsg.sender);
    const capturedOutputs = [];

    const fakeKey = {
        remoteJid: targetGroupJid,
        fromMe: false,
        id: `REM_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        participant: botJid || undefined
    };

    const rawProto = {
        key: fakeKey,
        message: { conversation: trimmed },
        pushName: sock.user?.name || 'Bot'
    };

    const mirroredSock = createMirroredGroupSock(sock, targetGroupJid, ownerPrivateJid, capturedOutputs);

    const fakeM = smsg(mirroredSock, rawProto) || {
        key: fakeKey,
        id: fakeKey.id,
        chat: targetGroupJid,
        from: targetGroupJid,
        isGroup: true,
        sender: botJid,
        fromMe: false,
        text: trimmed,
        body: trimmed,
        msg: rawProto.message
    };

    fakeM.chat = targetGroupJid;
    fakeM.from = targetGroupJid;
    fakeM.isGroup = true;
    fakeM.sender = botJid;
    fakeM.text = trimmed;
    fakeM.body = trimmed;

    if (privateMsg.quoted) {
        fakeM.quoted = privateMsg.quoted;
    }

    fakeM.reply = async (content, chatId = targetGroupJid, quoted = null, opts = {}) => {
        const dest = chatId && typeof chatId === 'string' && chatId.includes('@') ? chatId : targetGroupJid;
        if (typeof content === 'object' && content !== null) {
            return mirroredSock.sendMessage(dest, content, { quoted, ...opts });
        }
        return mirroredSock.sendMessage(dest, { text: String(content) }, { quoted, ...opts });
    };

    const extra = {
        isOwner: true,
        commandName: cmdName,
        command: cmdName,
        usedPrefix: PREFIX,
        args: parts,
        text: parts.join(' '),
        conn: mirroredSock,
        sock: mirroredSock,
        remoteSession: true,
        targetGroupJid,
        groupSubject: session.groupSubject
    };

    if (typeof targetMod.run === 'function') {
        await targetMod.run(mirroredSock, ownerNumber, fakeM, parts, extra);
    } else if (typeof targetMod.execute === 'function') {
        await targetMod.execute(mirroredSock, fakeM, { ...extra, m: fakeM });
    } else if (typeof targetMod === 'function') {
        await targetMod(fakeM, { ...extra, m: fakeM, fullText: trimmed });
    }

    return { executed: true, count: capturedOutputs.length };
}

function isControlCommand(text) {
    if (!text.startsWith(PREFIX)) return false;
    const firstWord = text.slice(PREFIX.length).trim().split(/ +/)[0]?.toLowerCase() || '';
    return ['gexit', 'gdisconnect', 'gstatus', 'gconnect', 'guse', 'listgrupos', 'gc'].includes(firstWord);
}

async function mirrorGroupMessageToOwners(sock, rawMsg) {
    if (!rawMsg?.message) return;
    const msgId = rawMsg.key?.id;
    if (msgId && (msgId.startsWith('REM_') || mirroredOutgoingIds.has(msgId))) return;

    const remoteJid = normalizeJid(rawMsg.key?.remoteJid || '');
    if (!remoteJid.endsWith('@g.us')) return;

    const watchers = getSessionsForGroup(remoteJid);
    if (!watchers.length) return;

    const m = smsg(sock, rawMsg);
    if (!m) return;

    const senderJid = normalizeJid(m.sender || rawMsg.key?.participant || '');
    const senderNum = senderJid ? `+${senderJid.replace(/[^0-9]/g, '')}` : 'Desconocido';
    const senderName = rawMsg.pushName || m.pushName || senderNum;
    const msgContent = rawMsg.message;

    const mediaTypes = ['imageMessage', 'videoMessage', 'audioMessage', 'stickerMessage', 'documentMessage'];
    const detectedMedia = mediaTypes.find((t) => Boolean(msgContent[t]));
    const captionOrText = (
        m.text ||
        m.caption ||
        msgContent.conversation ||
        msgContent.extendedTextMessage?.text ||
        msgContent.imageMessage?.caption ||
        msgContent.videoMessage?.caption ||
        ''
    ).trim();

    for (const w of watchers) {
        const ownerPrivateJid = w.ownerJid;
        if (normalizeJid(senderJid) === normalizeJid(ownerPrivateJid)) continue;

        const header = `👥 *[${w.groupSubject}]* — *${senderName}* (${senderNum})`;

        try {
            if (detectedMedia && typeof m.download === 'function') {
                const buffer = await m.download();
                if (buffer) {
                    let payload = null;
                    if (detectedMedia === 'imageMessage') {
                        payload = { image: buffer, caption: `${header}${captionOrText ? `\n💬 ${captionOrText}` : ''}` };
                    } else if (detectedMedia === 'videoMessage') {
                        payload = { video: buffer, caption: `${header}${captionOrText ? `\n💬 ${captionOrText}` : ''}` };
                    } else if (detectedMedia === 'audioMessage') {
                        const isPtt = Boolean(msgContent.audioMessage?.ptt);
                        const mime = msgContent.audioMessage?.mimetype || 'audio/ogg; codecs=opus';
                        await sock.sendMessage(ownerPrivateJid, { text: `${header}\n🎙️ _Nota de voz / audio_` });
                        payload = { audio: buffer, mimetype: mime, ptt: isPtt };
                    } else if (detectedMedia === 'stickerMessage') {
                        await sock.sendMessage(ownerPrivateJid, { text: `${header}\n🏷️ _Sticker_` });
                        payload = { sticker: buffer };
                    } else if (detectedMedia === 'documentMessage') {
                        const fileName = msgContent.documentMessage?.fileName || 'archivo';
                        const mime = msgContent.documentMessage?.mimetype || 'application/octet-stream';
                        payload = {
                            document: buffer,
                            fileName,
                            mimetype: mime,
                            caption: `${header}${captionOrText ? `\n💬 ${captionOrText}` : ''}`
                        };
                    }

                    if (payload) {
                        const sent = await sock.sendMessage(ownerPrivateJid, payload);
                        if (sent?.key?.id) markSetId(mirroredOutgoingIds, sent.key.id);
                        continue;
                    }
                }
            }

            if (captionOrText) {
                const sent = await sock.sendMessage(ownerPrivateJid, {
                    text: `${header}\n💬 ${captionOrText}`
                });
                if (sent?.key?.id) markSetId(mirroredOutgoingIds, sent.key.id);
            } else {
                const sent = await sock.sendMessage(ownerPrivateJid, {
                    text: `${header}\n📎 _Actividad / mensaje sin texto en el grupo_`
                });
                if (sent?.key?.id) markSetId(mirroredOutgoingIds, sent.key.id);
            }
        } catch (err) {
            console.error('[GROUP MIRROR MSG ERROR]:', err.message);
        }
    }
}

async function mirrorGroupParticipantsUpdate(sock, update) {
    if (!update?.id) return;
    const watchers = getSessionsForGroup(update.id);
    if (!watchers.length) return;

    const actionMap = {
        add: '➕ Ingresó',
        remove: '➖ Salió / fue expulsado',
        promote: '⬆️ Ascendido a admin',
        demote: '⬇️ Degradado de admin'
    };

    const label = actionMap[update.action] || `🔄 ${update.action || 'Movimiento'}`;
    const users = (update.participants || [])
        .map((u) => `+${normalizeJid(u).replace(/[^0-9]/g, '')}`)
        .join(', ');

    for (const w of watchers) {
        try {
            const sent = await sock.sendMessage(w.ownerJid, {
                text: `👥 *[${w.groupSubject}]*\n${label}: ${users || 'Participante'}`
            });
            if (sent?.key?.id) markSetId(mirroredOutgoingIds, sent.key.id);
        } catch (err) {
            console.error('[GROUP MIRROR PARTICIPANTS ERROR]:', err.message);
        }
    }
}

async function mirrorGroupMetadataUpdate(sock, updates) {
    const list = Array.isArray(updates) ? updates : [updates];
    for (const up of list) {
        if (!up?.id) continue;
        const watchers = getSessionsForGroup(up.id);
        if (!watchers.length) continue;

        const details = [];
        if (up.subject) details.push(`📌 Nuevo nombre: *${up.subject}*`);
        if (up.desc !== undefined) details.push(`📝 Descripción actualizada`);
        if (up.announce !== undefined) details.push(up.announce ? '🔒 Grupo cerrado (solo admins)' : '🔓 Grupo abierto');
        if (up.restrict !== undefined) details.push(up.restrict ? '🛡️ Edición restringida a admins' : '✏️ Edición abierta');

        const bodyText = details.length ? details.join('\n') : '⚙️ Configuración del grupo actualizada';

        for (const w of watchers) {
            try {
                const sent = await sock.sendMessage(w.ownerJid, {
                    text: `👥 *[${w.groupSubject}]*\n${bodyText}`
                });
                if (sent?.key?.id) markSetId(mirroredOutgoingIds, sent.key.id);
            } catch (err) {
                console.error('[GROUP MIRROR META ERROR]:', err.message);
            }
        }
    }
}

async function interceptPrivateSession(sock, rawMsg) {
    if (!rawMsg?.message || rawMsg.key?.fromMe) return false;
    const msgId = rawMsg.key?.id;
    if (msgId && (msgId.startsWith('REM_') || mirroredOutgoingIds.has(msgId) || processedIds.has(msgId))) {
        return false;
    }

    const m = smsg(sock, rawMsg);
    if (!m || !m.chat || !m.sender) return false;

    if (m.isGroup || m.chat.endsWith('@g.us')) return false;
    if (!isOwner(m.sender, sock)) return false;

    const ownerJid = normalizeJid(m.sender);
    const session = activeSessions.get(ownerJid);
    if (!session) return false;

    const text = (m.text || m.caption || '').trim();
    if (!text) return false;

    if (isControlCommand(text)) return false;

    markSetId(processedIds, msgId);
    const ownerNumber = ownerJid.replace(/[^0-9]/g, '');

    if (text.startsWith(PREFIX)) {
        const result = await dispatchRemoteCommand(sock, session, text, m, ownerNumber);
        if (!result) {
            await sock.sendMessage(m.chat, {
                text: `🕵️ *Remoto (${session.groupSubject}):* el comando \`${text}\` no coincide con un plugin.`
            });
        }
        return true;
    }

    if (session.bridgeText) {
        ensureGroupChatDb(session.groupJid);
        const sent = await sock.sendMessage(session.groupJid, { text });
        if (sent?.key?.id) markSetId(mirroredOutgoingIds, sent.key.id);
        await sock.sendMessage(m.chat, {
            text: `🕵️ *Enviado al grupo:* ${session.groupSubject}\n💬 ${text}`
        });
        return true;
    }

    return false;
}

module.exports = {
    name: 'remote-control',
    command: ['listgrupos', 'gc', 'gconnect', 'guse', 'gexit', 'gdisconnect', 'gstatus', 'gsay', 'ghidetag', 'gexec'],
    rowner: true,

    onLoad(sock) {
        commandIndex = rebuildCommandIndex();
        if (boundSock === sock) return;
        boundSock = sock;

        sock.ev.on('group-participants.update', async (update) => {
            await mirrorGroupParticipantsUpdate(sock, update);
        });

        sock.ev.on('groups.update', async (updates) => {
            await mirrorGroupMetadataUpdate(sock, updates);
        });

        if (!emitPatched && typeof sock?.ev?.emit === 'function') {
            emitPatched = true;
            const originalEmit = sock.ev.emit.bind(sock.ev);

            sock.ev.emit = async function (event, payload, ...rest) {
                if (event === 'messages.upsert' && payload?.type === 'notify' && Array.isArray(payload.messages)) {
                    const remainingMessages = [];
                    for (const msg of payload.messages) {
                        const blocked = await interceptPrivateSession(sock, msg);
                        if (!blocked) {
                            remainingMessages.push(msg);
                            await mirrorGroupMessageToOwners(sock, msg);
                        }
                    }
                    if (!remainingMessages.length) {
                        return false;
                    }
                    return originalEmit(event, { ...payload, messages: remainingMessages }, ...rest);
                }
                return originalEmit(event, payload, ...rest);
            };
        }
    },

    async run(sock, senderNumber, m, args, { isOwner: flagOwner, commandName }) {
        const ownerFlag = flagOwner || isOwner(m.sender, sock);
        if (!ownerFlag) {
            return m.reply('⚠️ *¡Acceso denegado!* Solo para el propietario.');
        }

        if (m.isGroup || m.chat.endsWith('@g.us')) {
            return m.reply('⚠️ Usa este comando únicamente en tu chat privado.');
        }

        const ownerJid = normalizeJid(m.sender);
        const allGroupsObj = await sock.groupFetchAllParticipating();
        const groups = Object.values(allGroupsObj || {});

        if (commandName === 'listgrupos' || commandName === 'gc') {
            if (!groups.length) return m.reply('❌ No estoy en ningún grupo actualmente.');

            let out = `📋 *GRUPOS DISPONIBLES (${groups.length})*\n\n`;
            groups.forEach((g, idx) => {
                out += `*${idx + 1}.* ${g.subject}\n`;
                out += `   👥 Miembros: ${g.participants?.length || 0} | \`${g.id}\`\n\n`;
            });
            out += `🔗 Conectar: \`${PREFIX}gconnect <número>\`\n`;
            out += `🛑 Desconectar: \`${PREFIX}gexit\``;
            return m.reply(out);
        }

        if (commandName === 'gconnect' || commandName === 'guse') {
            const idx = parseInt(args[0], 10) - 1;
            if (isNaN(idx) || !groups[idx]) {
                return m.reply(`⚠️ Número inválido. Usa \`${PREFIX}listgrupos\` para ver la lista.`);
            }

            const target = groups[idx];
            ensureGroupChatDb(target.id);
            activeSessions.set(ownerJid, {
                groupJid: target.id,
                groupSubject: target.subject,
                bridgeText: true
            });
            commandIndex = rebuildCommandIndex();

            return m.reply(
                `🕵️ *Sesión remota activa*\n` +
                `📌 Grupo: *${target.subject}*\n` +
                `• Todo el movimiento del grupo se reflejará aquí en tiempo real.\n` +
                `• Todo comando se ejecuta en el grupo con la configuración del grupo.\n` +
                `• Usa \`${PREFIX}gexit\` para cerrar la sesión.`
            );
        }

        if (commandName === 'gexit' || commandName === 'gdisconnect') {
            if (!activeSessions.has(ownerJid)) {
                return m.reply('ℹ️ No tienes ninguna sesión remota activa.');
            }
            const prev = activeSessions.get(ownerJid);
            activeSessions.delete(ownerJid);
            return m.reply(`🔌 Sesión cerrada con *${prev.groupSubject}*. Tu privado vuelve a la normalidad.`);
        }

        if (commandName === 'gstatus') {
            const sess = activeSessions.get(ownerJid);
            if (!sess) return m.reply('🔌 Sin sesión remota activa.');
            return m.reply(`🕵️ Conectado a *${sess.groupSubject}* (\`${sess.groupJid}\`).`);
        }

        let targetGroup = null;
        let payloadArgs = args;
        const active = activeSessions.get(ownerJid);

        if (active) {
            targetGroup = groups.find((g) => g.id === active.groupJid) || {
                id: active.groupJid,
                subject: active.groupSubject,
                participants: []
            };
        } else {
            const idx = parseInt(args[0], 10) - 1;
            if (isNaN(idx) || !groups[idx]) {
                return m.reply(`⚠️ Conéctate con \`${PREFIX}gconnect <número>\` o pasa el número del grupo.`);
            }
            targetGroup = groups[idx];
            payloadArgs = args.slice(1);
        }

        const payloadText = payloadArgs.join(' ').trim();
        const targetJid = targetGroup.id;

        if (commandName === 'gsay') {
            if (!payloadText) return m.reply('⚠️ Escribe el mensaje a enviar.');
            const sent = await sock.sendMessage(targetJid, { text: payloadText });
            if (sent?.key?.id) markSetId(mirroredOutgoingIds, sent.key.id);
            return m.reply(`✅ Enviado a *${targetGroup.subject}*.`);
        }

        if (commandName === 'ghidetag') {
            if (!payloadText) return m.reply('⚠️ Escribe el texto para el hidetag.');
            const meta = targetGroup.participants?.length ? targetGroup : await sock.groupMetadata(targetJid);
            const mentions = (meta.participants || []).map((p) => p.id);
            const sent = await sock.sendMessage(targetJid, { text: payloadText, mentions });
            if (sent?.key?.id) markSetId(mirroredOutgoingIds, sent.key.id);
            return m.reply(`📢 Hidetag enviado a *${targetGroup.subject}*.`);
        }

        if (commandName === 'gexec') {
            if (!payloadText) return m.reply(`⚠️ Indica el comando. Ej: \`${PREFIX}gexec ${PREFIX}panel\``);
            const fakeSession = { groupJid: targetJid, groupSubject: targetGroup.subject, bridgeText: true };
            const ok = await dispatchRemoteCommand(sock, fakeSession, payloadText, m, senderNumber);
            if (!ok) {
                return m.reply(`❌ No encontré el comando \`${payloadText}\` entre los plugins.`);
            }
            return;
        }
    }
};