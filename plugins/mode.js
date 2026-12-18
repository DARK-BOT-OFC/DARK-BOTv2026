const fs = require('fs');
const path = require('path');

const MODO_PATH = path.join(__dirname, '../database/modo.json');
const SIGNATURE_PATH = path.join(__dirname, '../config/botSignature.js');

function getSignature() {
    try {
        delete require.cache[require.resolve(SIGNATURE_PATH)];
        const { BOT_SIGNATURE } = require(SIGNATURE_PATH);
        return typeof BOT_SIGNATURE === 'string' ? BOT_SIGNATURE.trim() : '';
    } catch {
        return '';
    }
}

function withSig(text) {
    const sig = getSignature();
    if (!sig) return text;
    if (text.trimEnd().endsWith(sig)) return text.trimEnd();
    return `${text.trimEnd()}\n\n${sig}`;
}

function cargarModo() {
    if (!global.opts) global.opts = {};
    try {
        if (fs.existsSync(MODO_PATH)) {
            const data = JSON.parse(fs.readFileSync(MODO_PATH, 'utf-8'));
            global.opts.modo = data.modo || 'public';
            global.opts.self = data.modo === 'private';
        } else {
            global.opts.modo = global.opts.modo || 'public';
            global.opts.self = global.opts.modo === 'private';
        }
    } catch {
        global.opts.modo = 'public';
        global.opts.self = false;
    }
}

function guardarModo(modo) {
    try {
        const dir = path.dirname(MODO_PATH);
        if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
        fs.writeFileSync(MODO_PATH, JSON.stringify({ modo }, null, 2));
    } catch (e) {
        console.error('[MODO] Error guardando estado:', e);
    }
}

cargarModo();

module.exports = {
    name: 'modo',
    command: ['modo', 'public', 'publico', 'private', 'privado', 'self', 'adminmode'],
    help: ['modo <public|admins|private>', 'public', 'private'],
    rowner: true,
    run: async (sock, sender, m, args, { commandName }) => {
        if (!global.opts) global.opts = { modo: 'public', self: false };

        const sub = (args[0] || commandName || '').toLowerCase();

        if (['public', 'publico', 'público'].includes(sub)) {
            global.opts.modo = 'public';
            global.opts.self = false;
            guardarModo('public');
            await m.reply(withSig('🌐 *¡Bot en Modo Público!*\nCualquier usuario puede usar el bot.'));
        } else if (['admins', 'admin', 'adminmode', 'grupo'].includes(sub)) {
            global.opts.modo = 'admins';
            global.opts.self = false;
            guardarModo('admins');
            await m.reply(withSig('🛡️ *¡Bot en Modo Admins!*\nSolo el *Owner* y los *Administradores del grupo* pueden usar el bot.'));
        } else if (['private', 'privado', 'self'].includes(sub)) {
            global.opts.modo = 'private';
            global.opts.self = true;
            guardarModo('private');
            await m.reply(withSig('🔒 *¡Bot en Modo Privado!*\nSolo el *Owner* puede interactuar con el bot.'));
        } else {
            const actual = global.opts.modo || (global.opts.self ? 'private' : 'public');
            const textoActual =
                actual === 'private'
                    ? '🔒 Privado (Solo Owner)'
                    : actual === 'admins'
                        ? '🛡️ Admins (Owner y Admins del grupo)'
                        : '🌐 Público (Todos)';

            await m.reply(
                withSig(
                    `ℹ️ *Estado actual:* ${textoActual}\n\n` +
                    `*Opciones:*\n` +
                    `• \`.modo public\` — Todos pueden usarlo\n` +
                    `• \`.modo admins\` — Solo Owner y Admins del grupo\n` +
                    `• \`.modo private\` — Solo Owner`
                )
            );
        }
    }
};
