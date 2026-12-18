const fs = require('fs');
const path = require('path');

const BANS_PATH = path.join(__dirname, '../database/bans.json');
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

function leerBans() {
    try {
        if (fs.existsSync(BANS_PATH)) {
            return JSON.parse(fs.readFileSync(BANS_PATH, 'utf-8'));
        }
    } catch {}
    return { chats: {}, users: {} };
}

function guardarBans(data) {
    try {
        const dir = path.dirname(BANS_PATH);
        if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
        fs.writeFileSync(BANS_PATH, JSON.stringify(data, null, 2));
    } catch (e) {
        console.error('[BANCHAT] Error guardando bans.json:', e.message);
    }
}

module.exports = {
    name: 'banchat',
    command: ['banchat', 'unbanchat', 'desbanchat'],
    help: ['banchat', 'unbanchat'],
    rowner: true,
    run: async (sock, sender, m, args, { commandName }) => {
        global.db = global.db || { chats: {}, users: {} };
        global.db.chats = global.db.chats || {};
        global.db.chats[m.chat] = global.db.chats[m.chat] || {};

        const disk = leerBans();
        disk.chats = disk.chats || {};

        const sub = (args[0] || '').toLowerCase();
        const isUnban = ['unbanchat', 'desbanchat'].includes(commandName) || ['off', 'false', '0'].includes(sub);

        if (isUnban) {
            global.db.chats[m.chat].isBanned = false;
            delete disk.chats[m.chat];
            guardarBans(disk);

            return await m.reply(
                withSig('✅ *Chat desbaneado*\nEl bot volverá a responder en este chat.')
            );
        }

        global.db.chats[m.chat].isBanned = true;
        disk.chats[m.chat] = true;
        guardarBans(disk);

        await m.reply(
            withSig(
                '🔇 *Chat baneado*\n' +
                'El bot ignorará comandos y listeners aquí.\n' +
                'Usa *.unbanchat* para reactivarlo.'
            )
        );
    }
};
