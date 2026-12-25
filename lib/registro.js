const fs = require('fs');
const path = require('path');

const DB_DIR = path.join(__dirname, '..', 'database');
const USERS_FILE = path.join(DB_DIR, 'users.json');
const SALDO_INICIAL_USDT = 50;

function asegurarBaseDatos() {
    if (!fs.existsSync(DB_DIR)) {
        fs.mkdirSync(DB_DIR, { recursive: true });
    }
    if (!fs.existsSync(USERS_FILE)) {
        fs.writeFileSync(USERS_FILE, JSON.stringify({}, null, 2), 'utf8');
    }
}

function leerUsuarios() {
    asegurarBaseDatos();
    try {
        const raw = fs.readFileSync(USERS_FILE, 'utf8');
        const parsed = JSON.parse(raw || '{}');
        return parsed && typeof parsed === 'object' ? parsed : {};
    } catch (_) {
        return {};
    }
}

function guardarUsuarios(data) {
    asegurarBaseDatos();
    const tmpFile = `${USERS_FILE}.tmp`;
    fs.writeFileSync(tmpFile, JSON.stringify(data, null, 2), 'utf8');
    fs.renameSync(tmpFile, USERS_FILE);
}

function limpiarDigitos(jid = '') {
    return String(jid || '').split('@')[0].split(':')[0].replace(/\D/g, '');
}

async function resolverIdUsuario(senderJid, conn = null) {
    let target = String(senderJid || '');

    if (target.endsWith('@lid') && conn) {
        try {
            if (conn.signalRepository?.lidMapping?.getPNForLID) {
                const pn = await conn.signalRepository.lidMapping.getPNForLID(target);
                if (pn) target = pn;
            } else if (conn.store?.contacts?.[target]) {
                const contact = conn.store.contacts[target];
                target = contact.phoneNumber || contact.jid || target;
            }
        } catch (_) {}
    }

    return limpiarDigitos(target);
}

async function estaRegistrado(senderJid, conn = null) {
    const id = await resolverIdUsuario(senderJid, conn);
    if (!id) return false;
    const users = leerUsuarios();
    return Boolean(users[id]?.registered);
}

async function obtenerUsuario(senderJid, conn = null) {
    const id = await resolverIdUsuario(senderJid, conn);
    if (!id) return null;
    const users = leerUsuarios();
    return users[id] || null;
}

async function registrarUsuario(senderJid, { name, age = null }, conn = null) {
    const id = await resolverIdUsuario(senderJid, conn);
    if (!id) return null;

    const users = leerUsuarios();
    const prev = users[id] || {};
    const isNewRegistration = !prev.registered;
    const serial = prev.serial || `DB-${id.slice(-4)}-${Date.now().toString(36).toUpperCase().slice(-4)}`;

    users[id] = {
        id,
        name: String(name || '').trim(),
        age: age !== null && age !== undefined && !Number.isNaN(Number(age)) ? Number(age) : null,
        registered: true,
        serial,
        registeredAt: prev.registeredAt || new Date().toISOString(),
        points: Number(prev.points) || 0,
        level: Number(prev.level) || 1,
        coins: isNewRegistration
            ? (Number.isFinite(Number(prev.coins)) && Number(prev.coins) > 0 ? Number(prev.coins) : SALDO_INICIAL_USDT)
            : (Number(prev.coins) || 0),
        bank: Number(prev.bank) || 0,
        lastWork: Number(prev.lastWork) || 0,
        lastDaily: Number(prev.lastDaily) || 0
    };

    guardarUsuarios(users);
    return users[id];
}

async function eliminarRegistro(senderJid, conn = null) {
    const id = await resolverIdUsuario(senderJid, conn);
    if (!id) return false;
    const users = leerUsuarios();
    if (!users[id]) return false;
    delete users[id];
    guardarUsuarios(users);
    return true;
}

async function sumarPuntos(senderJid, cantidad = 0, conn = null) {
    const id = await resolverIdUsuario(senderJid, conn);
    if (!id) return null;
    const users = leerUsuarios();
    if (!users[id]) return null;
    users[id].points = Math.max(0, (Number(users[id].points) || 0) + Number(cantidad));
    users[id].level = Math.floor(users[id].points / 100) + 1;
    guardarUsuarios(users);
    return users[id];
}

async function obtenerSaldo(senderJid, conn = null) {
    const id = await resolverIdUsuario(senderJid, conn);
    if (!id) return null;
    const users = leerUsuarios();
    const u = users[id];
    if (!u) return null;
    return {
        coins: Number(u.coins) || 0,
        bank: Number(u.bank) || 0,
        lastWork: Number(u.lastWork) || 0,
        lastDaily: Number(u.lastDaily) || 0
    };
}

async function ajustarSaldo(senderJid, deltaCoins = 0, deltaBank = 0, conn = null) {
    const id = await resolverIdUsuario(senderJid, conn);
    if (!id) return null;
    const users = leerUsuarios();
    const u = users[id];
    if (!u) return null;

    const actualCoins = Number(u.coins) || 0;
    const actualBank = Number(u.bank) || 0;
    const nuevoCoins = Number((actualCoins + Number(deltaCoins)).toFixed(2));
    const nuevoBank = Number((actualBank + Number(deltaBank)).toFixed(2));

    if (nuevoCoins < 0 || nuevoBank < 0) return { error: 'INSUFFICIENT_FUNDS' };

    u.coins = nuevoCoins;
    u.bank = nuevoBank;
    guardarUsuarios(users);
    return u;
}

async function transferirCoins(fromJid, toJid, monto, conn = null) {
    const cantidad = Math.floor(Number(monto));
    if (!Number.isFinite(cantidad) || cantidad <= 0) return { error: 'INVALID_AMOUNT' };

    const fromId = await resolverIdUsuario(fromJid, conn);
    const toId = await resolverIdUsuario(toJid, conn);
    if (!fromId || !toId) return { error: 'INVALID_USER' };
    if (fromId === toId) return { error: 'SAME_USER' };

    const users = leerUsuarios();
    if (!users[fromId]?.registered) return { error: 'SENDER_NOT_REGISTERED' };
    if (!users[toId]?.registered) return { error: 'TARGET_NOT_REGISTERED' };

    const fromCoins = Number(users[fromId].coins) || 0;
    if (fromCoins < cantidad) return { error: 'INSUFFICIENT_FUNDS' };

    users[fromId].coins = Number((fromCoins - cantidad).toFixed(2));
    users[toId].coins = Number(((Number(users[toId].coins) || 0) + cantidad).toFixed(2));
    guardarUsuarios(users);

    return { ok: true, amount: cantidad, from: users[fromId], to: users[toId] };
}

async function setCooldown(senderJid, campo, timestamp, conn = null) {
    const id = await resolverIdUsuario(senderJid, conn);
    if (!id) return null;
    const users = leerUsuarios();
    if (!users[id]) return null;
    users[id][campo] = Number(timestamp) || 0;
    guardarUsuarios(users);
    return users[id];
}

module.exports = {
    SALDO_INICIAL_USDT,
    estaRegistrado,
    obtenerUsuario,
    registrarUsuario,
    eliminarRegistro,
    sumarPuntos,
    leerUsuarios,
    obtenerSaldo,
    ajustarSaldo,
    transferirCoins,
    setCooldown
};
