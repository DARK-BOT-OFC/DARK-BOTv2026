const { default: makeWASocket, useMultiFileAuthState, DisconnectReason, fetchLatestBaileysVersion } = require('@whiskeysockets/baileys');
const { Boom } = require('@hapi/boom');
const readline = require('readline');
const pino = require('pino');
const PhoneNumber = require('awesome-phonenumber');
const handler = require('./handler');
const { isOwner } = require('./owners.js');
const { detectNationAndRegion } = require('./lib/regiones');

const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
const question = (text) => new Promise((resolve) => rl.question(text, resolve));

const BOT_LABEL = 'DARK-BOT🤖';

// Mapa en memoria para asignar una IP falsa distinta a cada persona
const fakeIpByUser = new Map();
// Caché en memoria de nombres por JID/número para chats privados
const pushNameCache = new Map();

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

function extractDigits(rawJid) {
    if (!rawJid) return '';
    let cleanPart = String(rawJid).split('@')[0];
    if (cleanPart.includes(':')) {
        cleanPart = cleanPart.split(':')[0];
    }
    return cleanPart.replace(/[^0-9]/g, '');
}

function isLidOrChannelJid(rawJid) {
    if (!rawJid) return false;
    return rawJid.endsWith('@lid') || rawJid.endsWith('@newsletter') || rawJid.endsWith('@broadcast');
}

function formatInternationalNumber(rawJid) {
    if (!rawJid) return 'Desconocido';
    const digits = extractDigits(rawJid);
    if (!digits) return isLidOrChannelJid(rawJid) ? 'ID: Desconocido' : 'Desconocido';

    if (isLidOrChannelJid(rawJid)) {
        return `ID:${digits}`;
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

async function resolveRealSenderJid(sock, rawJid, groupMeta = null) {
    if (!rawJid) return rawJid;
    if (!rawJid.endsWith('@lid')) return rawJid;

    try {
        if (sock.signalRepository?.lidMapping?.getPNForLID) {
            const pn = await sock.signalRepository.lidMapping.getPNForLID(rawJid);
            if (pn) return pn;
        }
    } catch {}

    if (groupMeta?.participants?.length) {
        const cleanTarget = rawJid.split(':')[0];
        const found = groupMeta.participants.find((p) => {
            const pId = p.id ? p.id.split(':')[0] : '';
            const pLid = p.lid ? p.lid.split(':')[0] : '';
            return pId === cleanTarget || pLid === cleanTarget;
        });
        if (found?.jid && !found.jid.endsWith('@lid')) return found.jid;
        if (found?.phoneNumber) {
            const num = String(found.phoneNumber).replace(/[^0-9]/g, '');
            if (num) return `${num}@s.whatsapp.net`;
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

// Desenvuelve contenedores comunes de Baileys (efímeros, viewOnce, editados, etc.)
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

function getMessageDescription(m) {
    const rawMsg = m.message || {};
    const msg = unwrapMessage(rawMsg);
    const keys = Object.keys(msg).filter((k) => k !== 'messageContextInfo' && k !== 'senderKeyDistributionMessage');
    const msgType = keys[0] || Object.keys(msg)[0] || '';

    // Reacciones
    if (msg.reactionMessage) {
        const emoji = msg.reactionMessage.text || '❌ (sin emoji)';
        return `[👍 REACCIÓN: ${emoji}]`;
    }

    // Encuestas
    if (msg.pollCreationMessage || msg.pollCreationMessageV2 || msg.pollCreationMessageV3) {
        const poll = msg.pollCreationMessage || msg.pollCreationMessageV2 || msg.pollCreationMessageV3;
        return `[📊 ENCUESTA: ${poll.name || 'Sin título'}]`;
    }

    // Texto plano, extendido o editado
    const text =
        msg.conversation ||
        msg.extendedTextMessage?.text ||
        msg.protocolMessage?.editedMessage?.conversation ||
        msg.protocolMessage?.editedMessage?.extendedTextMessage?.text ||
        '';

    if (text) {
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
                return `${text} (↩️ respondiendo a: "${quotedText.slice(0, 45)}")`;
            }
        }
        return text;
    }

    // Multimedia con o sin caption
    if (msg.imageMessage) {
        const cap = msg.imageMessage.caption ? ` — "${msg.imageMessage.caption}"` : '';
        return `[📷 IMAGEN${cap}]`;
    }
    if (msg.videoMessage) {
        const cap = msg.videoMessage.caption ? ` — "${msg.videoMessage.caption}"` : '';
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
        const cap = msg.documentMessage.caption ? ` — "${msg.documentMessage.caption}"` : '';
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
        return 'Sin nombre (ID/Canal)';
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
    } catch {
        // Si awesome-phonenumber falla internamente, validamos con longitud y dígitos ya comprobados
    }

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

    // Captura nombres desde eventos de contactos y chats para reforzar chats privados
    sock.ev.on('contacts.upsert', (contacts) => {
        for (const c of contacts || []) {
            const name = (c.notify || c.name || c.verifiedName || '').trim();
            if (c.id && name) {
                pushNameCache.set(c.id, name);
                pushNameCache.set(formatInternationalNumber(c.id), name);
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

    // --- MANEJADOR DE MENSAJES ENTRANTES ---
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
