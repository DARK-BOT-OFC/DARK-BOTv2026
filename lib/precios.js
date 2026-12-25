const fs = require('fs');
const path = require('path');
const { obtenerSaldo, ajustarSaldo } = require('./registro');

const DB_DIR = path.join(__dirname, '..', 'database');
const PRECIOS_FILE = path.join(DB_DIR, 'precios.json');

const PRECIOS_BASE = {
    s: 1,
    sa: 1,
    'sa+': 1,
    sticker: 1,

    '1': 1.5,
    '2': 1.5,
    '3': 1.5,
    ttb: 1.5,

    play: 2.5,
    'play.1': 2.5,
    'play.2': 2.5,
    play1: 2.5,
    play2: 2.5,
    sp: 2.5,
    sp1: 2.5,
    sp2: 2.5,
    spotify: 2.5,

    facebook: 3,
    fb: 3,
    fbdl: 3,
    gemini: 3,
    ia: 3,
    ig: 3,
    igdl: 3,
    instagram: 3,
    pin: 3,
    pinterest: 3,
    tiktok: 3,
    tt: 3,
    ttdl: 3,

    anime: 5,
    animerandom: 5,
    fondo: 5,
    fondohd: 5,
    randanime: 5,
    randwallpaper: 5,
    waifu: 5,
    wallpaper: 5,
    wp: 5,

    apkdl: 10,
    gplay: 10,

    enableaudios: 20,
    enableauotosticker: 20,
    enableautosticker: 20,
    enablesimi: 20,
    
    simi: 25,
    bot: 25,
    'dark-bot': 25,
    darkbot: 25
};

function normalizarClave(commandName = '') {
    return String(commandName || '')
        .trim()
        .toLowerCase()
        .replace(/^[./#!~-]+/, '')
        .split(/\s+/)[0];
}

function asegurarArchivoPrecios() {
    if (!fs.existsSync(DB_DIR)) {
        fs.mkdirSync(DB_DIR, { recursive: true });
    }
    if (!fs.existsSync(PRECIOS_FILE)) {
        fs.writeFileSync(PRECIOS_FILE, JSON.stringify({ ...PRECIOS_BASE }, null, 2), 'utf8');
    }
}

function cargarPrecios() {
    asegurarArchivoPrecios();
    const mapa = { ...PRECIOS_BASE };

    try {
        const raw = fs.readFileSync(PRECIOS_FILE, 'utf8');
        const parsed = JSON.parse(raw || '{}');
        if (parsed && typeof parsed === 'object') {
            for (const [k, v] of Object.entries(parsed)) {
                const key = normalizarClave(k);
                const num = Number(v);
                if (key && Number.isFinite(num) && num >= 0) {
                    mapa[key] = Number(num.toFixed(2));
                }
            }
        }
    } catch (_) {
        // Si el JSON está corrupto, cae limpio a PRECIOS_BASE
    }

    return mapa;
}

function guardarPrecios(obj) {
    asegurarArchivoPrecios();
    const limpio = {};
    for (const [k, v] of Object.entries(obj || {})) {
        const key = normalizarClave(k);
        const num = Number(v);
        if (key && Number.isFinite(num) && num >= 0) {
            limpio[key] = Number(num.toFixed(2));
        }
    }
    const tmpFile = `${PRECIOS_FILE}.tmp`;
    fs.writeFileSync(tmpFile, JSON.stringify(limpio, null, 2), 'utf8');
    fs.renameSync(tmpFile, PRECIOS_FILE);
    return limpio;
}

// Objeto vivo en memoria (sincronizado con PRECIOS_BASE + database/precios.json)
const PRECIOS_USDT = cargarPrecios();

function obtenerPrecio(commandName = '') {
    const key = normalizarClave(commandName);
    if (!key) return 0;
    const valor = PRECIOS_USDT[key];
    return Number.isFinite(Number(valor)) && Number(valor) > 0 ? Number(valor) : 0;
}

function actualizarPrecio(commandName = '', monto = 0) {
    const key = normalizarClave(commandName);
    const valor = Number(monto);

    if (!key || !Number.isFinite(valor) || valor < 0) {
        return { ok: false, error: 'INVALID_INPUT' };
    }

    const limpio = Number(valor.toFixed(2));
    PRECIOS_USDT[key] = limpio; // 0 queda guardado como 0 (gratis explícito)
    guardarPrecios(PRECIOS_USDT);
    return { ok: true, command: key, precio: limpio };
}

function eliminarPrecio(commandName = '') {
    const key = normalizarClave(commandName);
    if (!key) return { ok: false, error: 'INVALID_INPUT' };

    const existia = Object.prototype.hasOwnProperty.call(PRECIOS_USDT, key);
    delete PRECIOS_USDT[key];

    const disco = guardarPrecios(PRECIOS_USDT);
    if (Object.prototype.hasOwnProperty.call(PRECIOS_BASE, key)) {
        PRECIOS_USDT[key] = PRECIOS_BASE[key];
        guardarPrecios(PRECIOS_USDT);
    }

    return { ok: true, command: key, existed: existia, precios: disco };
}

function formatReciboCobro(commandName, costo, restante, formatSignature = '') {
    const cmd = normalizarClave(commandName);
    const firma = formatSignature ? `\n${formatSignature}` : '';
    return (
        `💸 *COBRO DE COMANDO*\n` +
        `• Comando: *.${cmd}*\n` +
        `• Gastado: *-${Number(costo).toFixed(2)} USDT*\n` +
        `• Saldo restante: *${Number(restante).toFixed(2)} USDT*${firma}`
    );
}

async function cobrarComando(senderJid, commandName, sock = null, { isOwner = false, formatSignature = '' } = {}) {
    const costo = obtenerPrecio(commandName);
    if (costo <= 0 || isOwner) {
        return { ok: true, cobrado: 0, skipped: true };
    }

    const bal = await obtenerSaldo(senderJid, sock);
    const disponible = Number(bal?.coins) || 0;

    if (disponible < costo) {
        const firma = formatSignature ? `\n${formatSignature}` : '';
        return {
            ok: false,
            error: 'INSUFFICIENT_FUNDS',
            costo,
            disponible,
            mensaje:
                `*[❗] Saldo insuficiente*\n` +
                `El comando *.${normalizarClave(commandName)}* cuesta *${costo.toFixed(2)} USDT*\n` +
                `Tu saldo disponible: *${disponible.toFixed(2)} USDT*\n\n` +
                `Usa *.work* o *.daily* para ganar más o usa .eco.${firma}`
        };
    }

    const res = await ajustarSaldo(senderJid, -costo, 0, sock);
    if (!res || res.error) {
        return {
            ok: false,
            error: res?.error || 'CHARGE_FAILED',
            costo,
            disponible
        };
    }

    const restante = Number(res.coins) || 0;

    return {
        ok: true,
        cobrado: costo,
        restante,
        recibo: formatReciboCobro(commandName, costo, restante, formatSignature)
    };
}

async function reembolsarComando(senderJid, commandName, sock = null) {
    const costo = obtenerPrecio(commandName);
    if (costo <= 0) return { ok: true, reembolsado: 0 };
    const res = await ajustarSaldo(senderJid, costo, 0, sock);
    if (!res || res.error) return { ok: false, error: res?.error || 'REFUND_FAILED' };
    return { ok: true, reembolsado: costo, restante: Number(res.coins) || 0 };
}

module.exports = {
    PRECIOS_BASE,
    PRECIOS_USDT,
    obtenerPrecio,
    actualizarPrecio,
    eliminarPrecio,
    formatReciboCobro,
    cobrarComando,
    reembolsarComando
};
