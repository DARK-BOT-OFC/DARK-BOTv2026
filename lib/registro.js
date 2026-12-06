const fs = require('fs');
const path = require('path');

const DB_DIR = path.join(process.cwd(), 'database');
const USERS_FILE = path.join(DB_DIR, 'users.json');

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
        return JSON.parse(raw || '{}');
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
    const users = leerUsuarios();
    const serial = `DB-${id.slice(-4)}-${Date.now().toString(36).toUpperCase().slice(-4)}`;

    users[id] = {
        id,
        name: String(name).trim(),
        age: age ? Number(age) : null,
        registered: true,
        serial,
        registeredAt: new Date().toISOString(),
        points: 0,
        level: 1
    };

    guardarUsuarios(users);
    return users[id];
}

async function eliminarRegistro(senderJid, conn = null) {
    const id = await resolverIdUsuario(senderJid, conn);
    const users = leerUsuarios();
    if (!users[id]) return false;
    delete users[id];
    guardarUsuarios(users);
    return true;
}

async function sumarPuntos(senderJid, cantidad = 0, conn = null) {
    const id = await resolverIdUsuario(senderJid, conn);
    const users = leerUsuarios();
    if (!users[id]) return null;
    users[id].points = Math.max(0, (Number(users[id].points) || 0) + Number(cantidad));
    users[id].level = Math.floor(users[id].points / 100) + 1;
    guardarUsuarios(users);
    return users[id];
}

module.exports = {
    estaRegistrado,
    obtenerUsuario,
    registrarUsuario,
    eliminarRegistro,
    sumarPuntos,
    leerUsuarios
};
