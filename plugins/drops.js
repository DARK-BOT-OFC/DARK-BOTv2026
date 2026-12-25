const fs = require('fs');
const path = require('path');
const { BOT_SIGNATURE } = require('../config/botSignature');
const { estaRegistrado } = require('../lib/registro');

const DB_DIR = path.join(__dirname, '..', 'database');
const INV_FILE = path.join(DB_DIR, 'inventarios.json');
const DROPS_FILE = path.join(DB_DIR, 'drops_state.json');

const MENSAJES_PARA_DROP = 18;           // Mensajes en el grupo para intentar un drop
const COOLDOWN_DROP_MS = 25 * 60 * 1000; // Mínimo 25 min entre drops por grupo
const VENTANA_RECLAMO_MS = 15 * 1000;     // 5 segundos para reclamar
const MAX_RECLAMOS = 5;                  // Máximo 5 personas por drop
const PROB_DROP = 0.35;                  // 35% de probabilidad al cumplir mensajes

const CATALOGO_OBJETOS = [
    // RARO
    { id: 'rel-01', nombre: 'Lingote de Titanio Grabado', emoji: '🧱', rareza: 'RARO', valor: 85, peso: 18 },
    { id: 'rel-02', nombre: 'Códice Cifrado v2026', emoji: '📜', rareza: 'RARO', valor: 95, peso: 16 },
    { id: 'rel-03', nombre: 'Llave Maestra del Búnker', emoji: '🗝️', rareza: 'RARO', valor: 105, peso: 15 },
    { id: 'rel-04', nombre: 'Brújula de Navegante Antiguo', emoji: '🧭', rareza: 'RARO', valor: 110, peso: 14 },
    { id: 'rel-05', nombre: 'Anillo de Sello Real', emoji: '💍', rareza: 'RARO', valor: 120, peso: 13 },
    { id: 'rel-21', nombre: 'Perla Negra del Pacífico', emoji: '🦪', rareza: 'RARO', valor: 90, peso: 16 },
    { id: 'rel-22', nombre: 'Dardo de Cobre Ceremonial', emoji: '🏹', rareza: 'RARO', valor: 100, peso: 15 },
    { id: 'rel-23', nombre: 'Faro de Señal Submarina', emoji: '🏮', rareza: 'RARO', valor: 115, peso: 13 },
    { id: 'rel-24', nombre: 'Sello de Cera Imperial', emoji: '🕯️', rareza: 'RARO', valor: 125, peso: 12 },
    { id: 'rel-41', nombre: 'Ámbar con Fósil Prehistórico', emoji: '🟨', rareza: 'RARO', valor: 92, peso: 15 },
    { id: 'rel-42', nombre: 'Cinta Magnética de Archivo', emoji: '📼', rareza: 'RARO', valor: 102, peso: 14 },
    { id: 'rel-43', nombre: 'Linterna de Carburo Antiguo', emoji: '🔦', rareza: 'RARO', valor: 112, peso: 13 },
    { id: 'rel-44', nombre: 'Pluma de Tinta Ferrogálica', emoji: '✒️', rareza: 'RARO', valor: 122, peso: 12 },

    // ÉPICO
    { id: 'rel-06', nombre: 'Núcleo Cuántico Dark', emoji: '🔮', rareza: 'ÉPICO', valor: 150, peso: 10 },
    { id: 'rel-07', nombre: 'Reloj de Bolsillo Imperial', emoji: '🕰️', rareza: 'ÉPICO', valor: 175, peso: 9 },
    { id: 'rel-08', nombre: 'Cáliz de Plata Maldito', emoji: '🏆', rareza: 'ÉPICO', valor: 190, peso: 8 },
    { id: 'rel-09', nombre: 'Amuleto del Fénix', emoji: '🧿', rareza: 'ÉPICO', valor: 210, peso: 7 },
    { id: 'rel-10', nombre: 'Espada de Damasco', emoji: '🗡️', rareza: 'ÉPICO', valor: 225, peso: 7 },
    { id: 'rel-25', nombre: 'Esfera de Plasma Dark', emoji: '🟣', rareza: 'ÉPICO', valor: 165, peso: 10 },
    { id: 'rel-26', nombre: 'Brújula Estelar de Bronce', emoji: '🧭', rareza: 'ÉPICO', valor: 185, peso: 9 },
    { id: 'rel-27', nombre: 'Cinturón de Munición Dorada', emoji: '🎗️', rareza: 'ÉPICO', valor: 205, peso: 8 },
    { id: 'rel-28', nombre: 'Daga de Cristal Lunar', emoji: '🔪', rareza: 'ÉPICO', valor: 230, peso: 7 },
    { id: 'rel-29', nombre: 'Batería de Fusión Portátil', emoji: '🔋', rareza: 'ÉPICO', valor: 245, peso: 6 },
    { id: 'rel-45', nombre: 'Cristal de Cuarzo Ahumado', emoji: '🪨', rareza: 'ÉPICO', valor: 160, peso: 10 },
    { id: 'rel-46', nombre: 'Balanza de Alquimista', emoji: '⚖️', rareza: 'ÉPICO', valor: 182, peso: 9 },
    { id: 'rel-47', nombre: 'Imán de Neodimio Industrial', emoji: '🧲', rareza: 'ÉPICO', valor: 200, peso: 8 },
    { id: 'rel-48', nombre: 'Medalla del Comandante', emoji: '🏅', rareza: 'ÉPICO', valor: 220, peso: 7 },
    { id: 'rel-49', nombre: 'Vial de Elixir Dorado', emoji: '🧪', rareza: 'ÉPICO', valor: 240, peso: 6 },

    // LEGENDARIO
    { id: 'rel-11', nombre: 'Moneda de Oro de El Dorado', emoji: '🪙', rareza: 'LEGENDARIO', valor: 260, peso: 5 },
    { id: 'rel-12', nombre: 'Estatua de Jade Imperial', emoji: '🗿', rareza: 'LEGENDARIO', valor: 290, peso: 4 },
    { id: 'rel-13', nombre: 'Cofre de Zafiros Hundido', emoji: '🧰', rareza: 'LEGENDARIO', valor: 315, peso: 4 },
    { id: 'rel-14', nombre: 'Cetro de los Reyes Caídos', emoji: '🪄', rareza: 'LEGENDARIO', valor: 340, peso: 3 },
    { id: 'rel-30', nombre: 'Tridente de las Profundidades', emoji: '🔱', rareza: 'LEGENDARIO', valor: 280, peso: 5 },
    { id: 'rel-31', nombre: 'Escudo de Aegis Oxidado', emoji: '🛡️', rareza: 'LEGENDARIO', valor: 310, peso: 4 },
    { id: 'rel-32', nombre: 'Lingote de Platino Puro', emoji: '🪙', rareza: 'LEGENDARIO', valor: 335, peso: 4 },
    { id: 'rel-33', nombre: 'Telescopio del Observatorio', emoji: '🔭', rareza: 'LEGENDARIO', valor: 355, peso: 3 },
    { id: 'rel-50', nombre: 'Trofeo del Campeón Olvidado', emoji: '🥇', rareza: 'LEGENDARIO', valor: 275, peso: 5 },
    { id: 'rel-51', nombre: 'Bomba de Cromo Sellada', emoji: '💣', rareza: 'LEGENDARIO', valor: 305, peso: 4 },
    { id: 'rel-52', nombre: 'Engranaje Maestro de Relojería', emoji: '⚙️', rareza: 'LEGENDARIO', valor: 330, peso: 4 },
    { id: 'rel-53', nombre: 'Corazón de Cobre Puro', emoji: '🧡', rareza: 'LEGENDARIO', valor: 365, peso: 3 },

    // MÍTICO
    { id: 'rel-15', nombre: 'Diamante Sangre Negra', emoji: '💎', rareza: 'MÍTICO', valor: 380, peso: 3 },
    { id: 'rel-16', nombre: 'Corona de Obsidiana', emoji: '👑', rareza: 'MÍTICO', valor: 420, peso: 2 },
    { id: 'rel-17', nombre: 'Huevo de Dragón Cristalizado', emoji: '🥚', rareza: 'MÍTICO', valor: 480, peso: 2 },
    { id: 'rel-18', nombre: 'Máscara de Oro Solar', emoji: '🎭', rareza: 'MÍTICO', valor: 520, peso: 1.5 },
    { id: 'rel-34', nombre: 'Rubí del Corazón Carmesí', emoji: '❤️‍🔥', rareza: 'MÍTICO', valor: 410, peso: 2.5 },
    { id: 'rel-35', nombre: 'Esmeralda del Abismo', emoji: '💚', rareza: 'MÍTICO', valor: 460, peso: 2 },
    { id: 'rel-36', nombre: 'Fénix de Ceniza Dorada', emoji: '🔥', rareza: 'MÍTICO', valor: 510, peso: 1.5 },
    { id: 'rel-37', nombre: 'Gema del Eclipse Total', emoji: '🌑', rareza: 'MÍTICO', valor: 560, peso: 1.2 },
    { id: 'rel-54', nombre: 'Prisma de Luz Solar', emoji: '💠', rareza: 'MÍTICO', valor: 415, peso: 2.5 },
    { id: 'rel-55', nombre: 'Orbe de Vacío', emoji: '⚫', rareza: 'MÍTICO', valor: 470, peso: 2 },
    { id: 'rel-56', nombre: 'Llama Eterna del Templo', emoji: '🕯️', rareza: 'MÍTICO', valor: 515, peso: 1.5 },
    { id: 'rel-57', nombre: 'Sello de Sangre Real', emoji: '🩸', rareza: 'MÍTICO', valor: 575, peso: 1.2 },

    // RELIQUIA
    { id: 'rel-19', nombre: 'Fragmento de Estrella Caída', emoji: '☄️', rareza: 'RELIQUIA', valor: 750, peso: 1 },
    { id: 'rel-20', nombre: 'Grial de la Eternidad', emoji: '🏺', rareza: 'RELIQUIA', valor: 1000, peso: 0.5 },
    { id: 'rel-38', nombre: 'Reloj de Arena del Tiempo', emoji: '⏳', rareza: 'RELIQUIA', valor: 720, peso: 1 },
    { id: 'rel-39', nombre: 'Satélite Perdido v0', emoji: '🛰️', rareza: 'RELIQUIA', valor: 880, peso: 0.7 },
    { id: 'rel-40', nombre: 'Corazón de la Galaxia', emoji: '🌌', rareza: 'RELIQUIA', valor: 1250, peso: 0.4 },
    { id: 'rel-58', nombre: 'Cometa Atrapado en Ámbar', emoji: '🌠', rareza: 'RELIQUIA', valor: 790, peso: 0.9 },
    { id: 'rel-59', nombre: 'Núcleo de Nebulosa', emoji: '🪐', rareza: 'RELIQUIA', valor: 960, peso: 0.6 },
    { id: 'rel-60', nombre: 'Singularity Core v2026', emoji: '🌀', rareza: 'RELIQUIA', valor: 1400, peso: 0.3 }
];

const dropsActivos = global._darkDropsActivos || (global._darkDropsActivos = new Map());

function cargarJson(file, fallback) {
    try {
        if (!fs.existsSync(file)) return fallback;
        const data = JSON.parse(fs.readFileSync(file, 'utf8'));
        return data && typeof data === 'object' ? data : fallback;
    } catch {
        return fallback;
    }
}

function guardarJson(file, obj) {
    try {
        if (!fs.existsSync(DB_DIR)) fs.mkdirSync(DB_DIR, { recursive: true });
        const tmp = `${file}.tmp`;
        fs.writeFileSync(tmp, JSON.stringify(obj, null, 2), 'utf8');
        fs.renameSync(tmp, file);
    } catch (e) {
        console.error('[DROPS DB]', e.message);
    }
}

function extraerNumero(jid = '') {
    return String(jid).split('@')[0].split(':')[0].replace(/[^0-9]/g, '');
}

async function normalizarJidGrupo(sock, chatJid, jid) {
    if (!jid || !chatJid || !chatJid.endsWith('@g.us')) return jid;
    if (!jid.endsWith('@lid')) return jid;
    try {
        const meta = await sock.groupMetadata(chatJid);
        const num = extraerNumero(jid);
        const found = (meta?.participants || []).find(
            (p) =>
                p.lid === jid ||
                p.id === jid ||
                (num && (extraerNumero(p.lid) === num || extraerNumero(p.id) === num))
        );
        if (found?.id) return found.id;
    } catch {}
    return jid;
}

function pickObjetoPeso() {
    const total = CATALOGO_OBJETOS.reduce((acc, it) => acc + it.peso, 0);
    let r = Math.random() * total;
    for (const it of CATALOGO_OBJETOS) {
        r -= it.peso;
        if (r <= 0) return it;
    }
    return CATALOGO_OBJETOS[CATALOGO_OBJETOS.length - 1];
}

function fmtTiempo(ms) {
    const s = Math.max(1, Math.ceil(ms / 1000));
    const m = Math.floor(s / 60);
    const r = s % 60;
    return m > 0 ? `${m}m ${r}s` : `${r}s`;
}

function agregarAlInventario(userJid, item) {
    const inv = cargarJson(INV_FILE, {});
    const key = extraerNumero(userJid) || userJid;
    inv[key] = Array.isArray(inv[key]) ? inv[key] : [];
    inv[key].push({
        uid: `${item.id}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
        id: item.id,
        nombre: item.nombre,
        emoji: item.emoji,
        rareza: item.rareza,
        valor: item.valor,
        obtenidoEn: Date.now()
    });
    guardarJson(INV_FILE, inv);
}

function obtenerDropVigente(chatJid) {
    const actual = dropsActivos.get(chatJid);
    if (!actual) return null;
    if (Date.now() >= actual.expira || actual.reclamadores.size >= actual.maxReclamos) {
        dropsActivos.delete(chatJid);
        return null;
    }
    return actual;
}

async function lanzarDropEnGrupo(sock, chatJid, estadoDrops) {
    const item = pickObjetoPeso();
    const expira = Date.now() + VENTANA_RECLAMO_MS;
    const dropObj = {
        item,
        expira,
        maxReclamos: MAX_RECLAMOS,
        reclamadores: new Set()
    };
    dropsActivos.set(chatJid, dropObj);

    estadoDrops[chatJid] = {
        ...(estadoDrops[chatJid] || {}),
        lastDropAt: Date.now(),
        msgCount: 0
    };
    guardarJson(DROPS_FILE, estadoDrops);

    const texto = [
        '╭─❲ ✨ *DROP DE COLECCIÓN* ✨ ❳─▰',
        `│ ${item.emoji} *${item.nombre}*`,
        `│ 🏷️ Rareza: *${item.rareza}*`,
        `│ 💎 Valor estimado: *${item.valor} USDT*`,
        `│ ⏳ Tiempo: *${Math.ceil(VENTANA_RECLAMO_MS / 1000)} segundos*`,
        `│ 👥 Cupo: *${MAX_RECLAMOS} personas*`,
        '│',
        '│ ¡Escribe *.reclamar* antes de que expire!',
        '╰─────────────────────────▰',
        BOT_SIGNATURE
    ].join('\n');

    await sock.sendMessage(chatJid, { text: texto }).catch((e) => {
        console.error('[DROPS SEND]', e.message);
    });

    setTimeout(() => {
        const vigente = dropsActivos.get(chatJid);
        if (vigente === dropObj && Date.now() >= vigente.expira) {
            dropsActivos.delete(chatJid);
        }
    }, VENTANA_RECLAMO_MS + 250).unref?.();
}

module.exports = {
    CATALOGO_OBJETOS,
    command: ['reclamar', 'claimdrop', 'dropestado'],
    help: ['reclamar', 'dropestado'],
    tags: ['economia', 'coleccion'],

    async listener(sock, m) {
        const chatJid = m?.chat || m?.key?.remoteJid;
        if (!chatJid || !chatJid.endsWith('@g.us')) return;
        if (m?.key?.fromMe) return;

        if (obtenerDropVigente(chatJid)) return;

        const estadoDrops = cargarJson(DROPS_FILE, {});
        const entry = estadoDrops[chatJid] || { msgCount: 0, lastDropAt: 0 };
        entry.msgCount = (Number(entry.msgCount) || 0) + 1;

        const ahora = Date.now();
        const cdOk = ahora - (Number(entry.lastDropAt) || 0) >= COOLDOWN_DROP_MS;

        if (entry.msgCount >= MENSAJES_PARA_DROP && cdOk && Math.random() < PROB_DROP) {
            await lanzarDropEnGrupo(sock, chatJid, estadoDrops);
            return;
        }

        estadoDrops[chatJid] = entry;
        guardarJson(DROPS_FILE, estadoDrops);
    },

    async run(sock, senderNumber, m, args, extra = {}) {
        const chatJid = m?.chat || m?.key?.remoteJid;
        const rawUserJid = m?.sender || m?.key?.participant || senderNumber;
        if (!chatJid || !rawUserJid) return;

        const userJid = await normalizarJidGrupo(sock, chatJid, rawUserJid);
        const quoteOpt = m?.key ? { quoted: m } : {};
        const cmd = String(extra?.commandName || '').toLowerCase();

        if (cmd === 'dropestado') {
            const actual = obtenerDropVigente(chatJid);
            if (!actual) {
                return await sock.sendMessage(chatJid, {
                    text: `📭 No hay ningún drop activo en este chat ahora mismo.\n${BOT_SIGNATURE}`
                }, quoteOpt);
            }
            const rest = actual.expira - Date.now();
            return await sock.sendMessage(chatJid, {
                text:
                    `✨ Drop activo: ${actual.item.emoji} *${actual.item.nombre}* (*${actual.item.rareza}*)\n` +
                    `• Cupo: *${actual.reclamadores.size}/${actual.maxReclamos}*\n` +
                    `• Tiempo restante: *${fmtTiempo(rest)}*\n${BOT_SIGNATURE}`
            }, quoteOpt);
        }

        if (!(await estaRegistrado(userJid, sock))) {
            return await sock.sendMessage(chatJid, {
                text: `*[❗] Regístrate primero con *.reg Nombre.Edad* para reclamar objetos.*\n${BOT_SIGNATURE}`
            }, quoteOpt);
        }

        const actual = obtenerDropVigente(chatJid);
        if (!actual) {
            return await sock.sendMessage(chatJid, {
                text: `*[❗] El drop expiró o ya se agotaron los *${MAX_RECLAMOS}* cupos.*\n${BOT_SIGNATURE}`
            }, quoteOpt);
        }

        const userKey = extraerNumero(userJid) || userJid;
        if (actual.reclamadores.has(userKey)) {
            return await sock.sendMessage(chatJid, {
                text: `*[❗] Ya reclamaste este drop.* (${actual.reclamadores.size}/${actual.maxReclamos})\n${BOT_SIGNATURE}`
            }, quoteOpt);
        }

        actual.reclamadores.add(userKey);
        const cupoUsado = actual.reclamadores.size;
        const cupoRestante = Math.max(0, actual.maxReclamos - cupoUsado);

        agregarAlInventario(userJid, actual.item);

        if (cupoUsado >= actual.maxReclamos) {
            dropsActivos.delete(chatJid);
        }

        const tag = `@${userKey}`;
        return await sock.sendMessage(chatJid, {
            text:
                `🎉 *¡OBJETO RECLAMADO!* (${cupoUsado}/${actual.maxReclamos})\n` +
                `• Dueño: ${tag}\n` +
                `• Objeto: ${actual.item.emoji} *${actual.item.nombre}* (${actual.item.rareza})\n` +
                `• Valor: *${actual.item.valor} USDT*\n` +
                `• Cupos restantes: *${cupoRestante}*\n${BOT_SIGNATURE}`,
            mentions: [userJid]
        }, quoteOpt);
    }
};
