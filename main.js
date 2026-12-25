const { default: makeWASocket, useMultiFileAuthState, DisconnectReason, fetchLatestBaileysVersion } = require('@whiskeysockets/baileys');
const { Boom } = require('@hapi/boom');
const readline = require('readline');
const fs = require('fs');
const path = require('path');
const pino = require('pino');
const PhoneNumber = require('awesome-phonenumber');
const handler = require('./handler');
const { isOwner } = require('./owners.js');
const { detectNationAndRegion } = require('./lib/regiones');

const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
const question = (text) => new Promise((resolve) => rl.question(text, resolve));

const BOT_LABEL = 'DARK-BOT🤖';
const LID_CACHE_FILE = path.join(__dirname, 'sesion_bot', 'lid_pn_cache.json');

// Mapas en memoria
const fakeIpByUser = new Map();
const pushNameCache = new Map();
const lidToPnMap = new Map();

function loadLidCache() {
    try {
        if (!fs.existsSync(LID_CACHE_FILE)) return;
        const raw = JSON.parse(fs.readFileSync(LID_CACHE_FILE, 'utf8'));
        for (const [lid, pn] of Object.entries(raw || {})) {
            if (lid && pn) lidToPnMap.set(normalizeId(lid), normalizeDigits(pn));
        }
    } catch {}
}

function saveLidCache() {
    try {
        fs.mkdirSync(path.dirname(LID_CACHE_FILE), { recursive: true });
        const obj = Object.fromEntries(lidToPnMap.entries());
        fs.writeFileSync(LID_CACHE_FILE, JSON.stringify(obj, null, 2));
    } catch {}
}

function normalizeId(raw) {
    if (!raw) return '';
    return String(raw).split(':')[0].trim().toLowerCase();
}

function normalizeDigits(raw) {
    if (!raw) return '';
    const part = String(raw).split('@')[0].split(':')[0];
    return part.replace(/[^0-9]/g, '');
}

function rememberLidPnMapping(lid, pnOrJid) {
    const cleanLid = normalizeId(lid);
    const digits = normalizeDigits(pnOrJid);
    if (!cleanLid || !digits) return;
    // Evitar guardar un LID como si fuera PN
    if (digits.length >= 15 && String(pnOrJid).includes('@lid')) return;
    const prev = lidToPnMap.get(cleanLid);
    if (prev !== digits) {
        lidToPnMap.set(cleanLid, digits);
        saveLidCache();
    }
}

loadLidCache();

function getFakeIpForUser(userKey) {
    if (fakeIpByUser.has(userKey)) {
        return fakeIpByUser.get(userKey);
    }

    let ip;
    do {
        const oct1 = Math.floor(Math.random() * 223) + 1;
        const oct2 = Math.floor(Math.random() * 256);
        const oct3 = Math.floor(Math.random() * 256);
        const oct4 = Math.floor(Math.random() * 254) + 1;
        ip = `${oct1}.${oct2}.${oct3}.${oct4}`;
    } while (Array.from(fakeIpByUser.values()).includes(ip));

    fakeIpByUser.set(userKey, ip);
    return ip;
}

function isLidOrChannelJid(rawJid) {
    if (!rawJid) return false;
    return rawJid.endsWith('@lid') || rawJid.endsWith('@newsletter') || rawJid.endsWith('@broadcast');
}

function formatInternationalNumber(rawJid) {
    if (!rawJid) return 'Desconocido';
    const digits = normalizeDigits(rawJid);
    if (!digits) return isLidOrChannelJid(rawJid) ? 'LID: Desconocido' : 'Desconocido';

    if (isLidOrChannelJid(rawJid)) {
        return `LID:${digits}`;
    }

    if (digits.length < 7 || digits.length > 15) {
        return digits;
    }

    try {
        const intl = PhoneNumber('+' + digits).getNumber('international');
        return intl || ('+' + digits);
    } catch {
        return '+' + digits;
    }
}

function indexGroupParticipants(groupMeta) {
    if (!groupMeta?.participants?.length) return;
    for (const p of groupMeta.participants) {
        const candidates = [p.id, p.jid, p.lid, p.pn].filter(Boolean);
        const phoneDigits =
            normalizeDigits(p.phoneNumber) ||
            candidates
                .map((c) => (!String(c).endsWith('@lid') ? normalizeDigits(c) : ''))
                .find((d) => d && d.length >= 7 && d.length <= 15);

        if (!phoneDigits) continue;
        for (const c of candidates) {
            if (String(c).endsWith('@lid')) {
                rememberLidPnMapping(c, phoneDigits);
            }
        }
    }
}

async function resolveRealSenderJid(sock, rawJid, groupMeta = null) {
    if (!rawJid) return rawJid;
    if (groupMeta) indexGroupParticipants(groupMeta);

    const cleanTarget = normalizeId(rawJid);
    const digitsTarget = normalizeDigits(rawJid);

    if (!rawJid.endsWith('@lid')) {
        return rawJid;
    }

    // 1. Caché local (memoria / disco)
    const cachedDigits = lidToPnMap.get(cleanTarget) || lidToPnMap.get(digitsTarget);
    if (cachedDigits) {
        return `${cachedDigits}@s.whatsapp.net`;
    }

    // 2. Mapeo interno de Signal / Baileys
    try {
        const mapping = sock.signalRepository?.lidMapping;
        if (mapping?.getPNForLID) {
            const pn = await mapping.getPNForLID(rawJid);
            if (pn) {
                const pnDigits = normalizeDigits(pn);
                if (pnDigits && !String(pn).endsWith('@lid')) {
                    rememberLidPnMapping(rawJid, pnDigits);
                    return `${pnDigits}@s.whatsapp.net`;
                }
            }
        }
    } catch {}

    // 3. Metadatos del grupo
    if (groupMeta?.participants?.length) {
        const found = groupMeta.participants.find((p) => {
            const pId = normalizeId(p.id);
            const pLid = normalizeId(p.lid);
            const pJid = normalizeId(p.jid);
            return (
                pId === cleanTarget ||
                pLid === cleanTarget ||
                pJid === cleanTarget ||
                normalizeDigits(p.id) === digitsTarget ||
                normalizeDigits(p.lid) === digitsTarget
            );
        });
        if (found) {
            const realCandidate =
                (found.jid && !found.jid.endsWith('@lid') && found.jid) ||
                (found.pn && !found.pn.endsWith('@lid') && found.pn) ||
                (found.phoneNumber && `${normalizeDigits(found.phoneNumber)}@s.whatsapp.net`) ||
                (found.id && !found.id.endsWith('@lid') && found.id);
            if (realCandidate) {
                rememberLidPnMapping(rawJid, realCandidate);
                return realCandidate;
            }
        }
    }

    // 4. Store de contactos si existe
    const contacts = sock.store?.contacts || {};
    for (const [key, contact] of Object.entries(contacts)) {
        const cLid = normalizeId(contact?.lid);
        if (normalizeId(key) === cleanTarget || cLid === cleanTarget) {
            const cand = contact?.jid || contact?.id || key;
            if (cand && !String(cand).endsWith('@lid')) {
                rememberLidPnMapping(rawJid, cand);
                return cand;
            }
        }
    }

    return rawJid;
}

function formatTimeNow() {
    return new Date().toLocaleTimeString('es-VE', {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        hour12: false
    });
}

function unwrapMessage(msg) {
    let current = msg;
    const wrappers = [
        'ephemeralMessage',
        'viewOnceMessage',
        'viewOnceMessageV2',
        'viewOnceMessageV2Extension',
        'documentWithCaptionMessage',
        'editedMessage',
        'associatedChildMessage'
    ];

    let guard = 0;
    while (current && guard < 6) {
        guard += 1;
        let unwrapped = false;
        for (const key of wrappers) {
            if (current[key]?.message) {
                current = current[key].message;
                unwrapped = true;
                break;
            }
        }
        if (!unwrapped) break;
    }
    return current || {};
}

function replaceMentionsWithPhones(text) {
    if (!text) return text;
    return text.replace(/@(\d{7,20})/g, (match, idDigits) => {
        const mapped = lidToPnMap.get(`${idDigits}@lid`) || lidToPnMap.get(idDigits);
        if (mapped) return `@+${mapped}`;
        return match;
    });
}

function getMessageDescription(m) {
    const rawMsg = m.message || {};
    const msg = unwrapMessage(rawMsg);
    const keys = Object.keys(msg).filter((k) => k !== 'messageContextInfo' && k !== 'senderKeyDistributionMessage');
    const msgType = keys[0] || Object.keys(msg)[0] || '';

    if (msg.reactionMessage) {
        const emoji = msg.reactionMessage.text || '❌ (sin emoji)';
        return `[${emoji}]`;
    }

    if (msg.pollCreationMessage || msg.pollCreationMessageV2 || msg.pollCreationMessageV3) {
        const poll = msg.pollCreationMessage || msg.pollCreationMessageV2 || msg.pollCreationMessageV3;
        return `[📊 ENCUESTA: ${poll.name || 'Sin título'}]`;
    }

    const rawText =
        msg.conversation ||
        msg.extendedTextMessage?.text ||
        msg.protocolMessage?.editedMessage?.conversation ||
        msg.protocolMessage?.editedMessage?.extendedTextMessage?.text ||
        '';

    if (rawText) {
        const text = replaceMentionsWithPhones(rawText);
        const quoted = msg.extendedTextMessage?.contextInfo?.quotedMessage;
        if (quoted) {
            const quotedUnwrapped = unwrapMessage(quoted);
            const quotedText =
                quotedUnwrapped.conversation ||
                quotedUnwrapped.extendedTextMessage?.text ||
                quotedUnwrapped.imageMessage?.caption ||
                (quotedUnwrapped.imageMessage ? 'Imagen' : '') ||
                (quotedUnwrapped.videoMessage ? 'Video' : '') ||
                (quotedUnwrapped.audioMessage ? 'Audio' : '') ||
                '';
            if (quotedText) {
                return `${text} (↩️ respondiendo a: "${replaceMentionsWithPhones(quotedText).slice(0, 45)}")`;
            }
        }
        return text;
    }

    if (msg.imageMessage) {
        const cap = msg.imageMessage.caption ? ` — "${replaceMentionsWithPhones(msg.imageMessage.caption)}"` : '';
        return `[📷 IMAGEN${cap}]`;
    }
    if (msg.videoMessage) {
        const cap = msg.videoMessage.caption ? ` — "${replaceMentionsWithPhones(msg.videoMessage.caption)}"` : '';
        const mode = msg.videoMessage.gifPlayback ? 'GIF' : 'VIDEO';
        return `[🎥 ${mode}${cap}]`;
    }
    if (msg.stickerMessage) {
        const anim = msg.stickerMessage.isAnimated ? ' ANIMADO' : '';
        return `[📦 STICKER${anim}]`;
    }
    if (msg.audioMessage || msg.pttMessage) {
        const audio = msg.audioMessage || msg.pttMessage;
        const isVoice = Boolean(audio?.ptt || msg.pttMessage);
        const sec = audio?.seconds ? ` (${audio.seconds}s)` : '';
        return isVoice ? `[🎤 NOTA DE VOZ${sec}]` : `[🎵 AUDIO${sec}]`;
    }
    if (msg.documentMessage) {
        const name = msg.documentMessage.fileName || 'archivo';
        const cap = msg.documentMessage.caption ? ` — "${replaceMentionsWithPhones(msg.documentMessage.caption)}"` : '';
        return `[📄 DOCUMENTO: ${name}${cap}]`;
    }
    if (msg.contactMessage) {
        return `[👤 CONTACTO: ${msg.contactMessage.displayName || 'Sin nombre'}]`;
    }
    if (msg.contactsArrayMessage) {
        const count = msg.contactsArrayMessage.contacts?.length || 0;
        return `[👥 CONTACTOS (${count})]`;
    }
    if (msg.locationMessage) {
        return `[📍 UBICACIÓN: ${msg.locationMessage.name || `${msg.locationMessage.degreesLatitude}, ${msg.locationMessage.degreesLongitude}`}]`;
    }
    if (msg.liveLocationMessage) {
        return '[📍 UBICACIÓN EN TIEMPO REAL]';
    }
    if (msg.protocolMessage?.type === 0) {
        return '[🗑️ MENSAJE ELIMINADO]';
    }

    return msgType ? `[TIPO: ${msgType}]` : '[SIN CONTENIDO]';
}

function resolveSenderName(sock, m, isFromMe, senderJid, remoteJid, userKey, senderNumber) {
    if (isFromMe) {
        return BOT_LABEL;
    }

    const directName = (m.pushName || '').trim();
    if (directName) {
        pushNameCache.set(userKey, directName);
        pushNameCache.set(senderJid, directName);
        pushNameCache.set(remoteJid, directName);
        return directName;
    }

    const candidates = [
        pushNameCache.get(senderJid),
        pushNameCache.get(remoteJid),
        pushNameCache.get(userKey)
    ].filter(Boolean);
    if (candidates.length > 0) return candidates[0];

    const storeContacts = sock.store?.contacts || {};
    const storeContact =
        storeContacts[senderJid] ||
        storeContacts[remoteJid] ||
        storeContacts[userKey];
    const storeName = (storeContact?.name || storeContact?.notify || storeContact?.verifiedName || '').trim();
    if (storeName) return storeName;

    const chatsStore = sock.store?.chats || {};
    const chatEntry = chatsStore[remoteJid] || chatsStore[senderJid];
    const chatName = (chatEntry?.name || chatEntry?.subject || '').trim();
    if (chatName) return chatName;

    if (isLidOrChannelJid(senderJid) || isLidOrChannelJid(remoteJid)) {
        return 'Sin nombre (LID/Canal)';
    }

    return senderNumber && senderNumber !== 'Desconocido' ? `Sin nombre (${senderNumber})` : 'Sin Nombre';
}

function validarNumeroVinculacion(rawInput) {
    const texto = String(rawInput ?? '').trim();

    if (!texto) {
        return { valido: false, motivo: 'No escribiste ningún número.' };
    }

    if (/[^0-9]/.test(texto)) {
        return {
            valido: false,
            motivo: 'Ingresaste letras, espacios o caracteres no permitidos (solo se aceptan dígitos del 0 al 9, sin + ni guiones).'
        };
    }

    if (texto.length < 10) {
        return {
            valido: false,
            motivo: `El número es muy corto (${texto.length} dígitos). Debe tener al menos 10 dígitos con código de país.`
        };
    }

    if (texto.length > 15) {
        return {
            valido: false,
            motivo: `Tiene caracteres/dígitos de más (${texto.length} dígitos). El máximo permitido es 15.`
        };
    }

    try {
        const pn = PhoneNumber('+' + texto);
        if (typeof pn.isValid === 'function' && !pn.isValid()) {
            return {
                valido: false,
                motivo: 'El número no corresponde a un formato telefónico válido (revisa el código de país y el número).'
            };
        }
    } catch {}

    return { valido: true, numero: texto };
}

async function startBot() {
    const { state, saveCreds } = await useMultiFileAuthState('sesion_bot');
    const { version } = await fetchLatestBaileysVersion();

    const sock = makeWASocket({
        version,
        logger: pino({ level: 'silent' }),
        auth: state,
        printQRInTerminal: false
    });

    if (!sock.authState.creds.registered) {
        console.log('\n[DARK-BOTv2026] Dispositivo no vinculado.');
        const maxIntentos = 3;
        let intentos = 0;
        let phoneNumber = null;

        while (intentos < maxIntentos) {
            const rawPhone = await question('Introduce tu número de WhatsApp (ej: 58412xxxxxxx): ');
            const validacion = validarNumeroVinculacion(rawPhone);

            if (validacion.valido) {
                phoneNumber = validacion.numero;
                break;
            }

            intentos += 1;
            const restantes = maxIntentos - intentos;
            console.log(`\n❌ [DARK-BOTv2026] Número inválido: ${validacion.motivo}`);

            if (restantes > 0) {
                console.log(`⚠️ Intento ${intentos} de ${maxIntentos}. Te ${restantes === 1 ? 'queda 1 oportunidad' : `quedan ${restantes} oportunidades`} para ingresar un número compatible.\n`);
            } else {
                console.log(`🛑 [DARK-BOTv2026] Alcanzaste el límite de ${maxIntentos} intentos con números inválidos. Reinicia el bot para intentar de nuevo.\n`);
                rl.close();
                process.exit(1);
            }
        }

        let formattedPairingNumber = '+' + phoneNumber;
        try {
            formattedPairingNumber = PhoneNumber('+' + phoneNumber).getNumber('international') || ('+' + phoneNumber);
        } catch {
            formattedPairingNumber = '+' + phoneNumber;
        }

        console.log(`\n[DARK-BOTv2026] Generando código para ${formattedPairingNumber}...`);
        setTimeout(async () => {
            try {
                const code = await sock.requestPairingCode(phoneNumber);
                console.log(`\n========================================`);
                console.log(` 🔑 CÓDIGO DE EMPAREJAMIENTO: ${code}`);
                console.log(`========================================\n`);
                console.log('Ingresa este código en WhatsApp > Dispositivos vinculados.');
            } catch (err) {
                console.error('[DARK-BOTv2026] Error al generar código:', err);
            }
        }, 3000);
    }

    sock.ev.on('creds.update', saveCreds);

    sock.ev.on('contacts.upsert', (contacts) => {
        for (const c of contacts || []) {
            const name = (c.notify || c.name || c.verifiedName || '').trim();
            if (c.id && name) {
                pushNameCache.set(c.id, name);
                pushNameCache.set(formatInternationalNumber(c.id), name);
            }
            if (c.lid && (c.id || c.phoneNumber)) {
                rememberLidPnMapping(c.lid, c.phoneNumber || c.id);
            }
        }
    });

    sock.ev.on('chats.upsert', (chats) => {
        for (const chat of chats || []) {
            const name = (chat.name || chat.subject || '').trim();
            if (chat.id && name) {
                pushNameCache.set(chat.id, name);
            }
        }
    });

    sock.ev.on('group-participants.update', async (ev) => {
        try {
            if (!ev?.id) return;
            const meta = await sock.groupMetadata(ev.id);
            indexGroupParticipants(meta);
        } catch {}
    });

    sock.ev.on('connection.update', (update) => {
        const { connection, lastDisconnect } = update;

        if (connection === 'open') {
            console.log('\n========================================');
            console.log('  🚀 DARK-BOTv2026 CONECTADO Y ACTIVO  ');
            console.log('  OPERATOR: Carlos-ofc                  ');
            console.log('========================================\n');
        } else if (connection === 'close') {
            const reason = new Boom(lastDisconnect?.error)?.output?.statusCode;
            console.log(`⚠️ [DARK-BOTv2026] Conexión cerrada (Código: ${reason}). Reconectando...`);

            if (reason === DisconnectReason.loggedOut) {
                console.log('❌ Sesión cerrada permanentemente. Borra "sesion_bot" y reinicia.');
                rl.close();
                process.exit(0);
            } else {
                startBot();
            }
        }
    });

    sock.ev.on('messages.upsert', async (chatUpdate) => {
        try {
            const m = chatUpdate.messages[0];
            if (!m) return;

            const remoteJid = m.key.remoteJid;
            const participant = m.key.participant;
            const isFromMe = Boolean(m.key.fromMe);
            const isGroup = remoteJid.endsWith('@g.us');

            let groupName = 'N/A';
            let groupMeta = null;
            if (isGroup) {
                try {
                    groupMeta = await sock.groupMetadata(remoteJid);
                    groupName = groupMeta?.subject || remoteJid;
                    indexGroupParticipants(groupMeta);
                } catch {
                    groupName = remoteJid;
                }
            }

            let senderJid = isGroup ? (participant || remoteJid) : remoteJid;
            if (isFromMe && sock.user?.id) {
                senderJid = sock.user.id;
            }
            senderJid = await resolveRealSenderJid(sock, senderJid, groupMeta);

            const senderNumber = isFromMe ? BOT_LABEL : formatInternationalNumber(senderJid);
            const nationInfo = detectNationAndRegion(senderJid);
            const ubicacionTexto = nationInfo.isLid
                ? `${nationInfo.flag} ${nationInfo.country} (${nationInfo.region})`
                : `${nationInfo.flag} ${nationInfo.country} — ${nationInfo.region}${nationInfo.prefix ? ` [${nationInfo.prefix}]` : ''}`;

            const userKey = isFromMe
                ? BOT_LABEL
                : (senderNumber && senderNumber !== 'Desconocido' ? senderNumber : senderJid);

            const senderName = resolveSenderName(sock, m, isFromMe, senderJid, remoteJid, userKey, senderNumber);
            const fakeIp = getFakeIpForUser(userKey);
            const horaMensaje = formatTimeNow();
            const tipoChat = isGroup ? 'GRUPO' : 'CHAT PRIVADO';
            const iconoTipo = isGroup ? '👥' : '💬';
            const contenidoMensaje = getMessageDescription(m);

            console.log('╭──────────────────────────────────────────');
            console.log(`│ 🕒 HORA          : ${horaMensaje}`);
            console.log(`│ ${iconoTipo} TIPO DE CHAT  : ${tipoChat}`);
            if (isGroup) {
                console.log(`│ 🏷️  GRUPO         : ${groupName}`);
            }
            console.log(`│ 👤 USUARIO       : ${senderName} (${senderNumber})`);
            console.log(`│ 🌍 NACIÓN/REGIÓN : ${ubicacionTexto}`);
            console.log(`│ 🌐 IP RASTREADA  : ${fakeIp}`);
            console.log(`│ 📄 MENSAJE       : ${contenidoMensaje}`);
            console.log('╰──────────────────────────────────────────');

            await handler(sock, chatUpdate);
        } catch (error) {
            console.error('[DARK-BOTv2026] Error en el handler de mensajes:', error);
        }
    });
}

module.exports = startBot;
