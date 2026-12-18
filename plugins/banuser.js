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
        console.error('[BANUSER] Error guardando bans.json:', e.message);
    }
}

function resolverUsuario(m, args) {
    const mentioned = m.mentionedJid || m.msg?.contextInfo?.mentionedJid || [];
    if (mentioned.length > 0) return mentioned[0];

    const quotedSender = m.quoted?.sender || m.msg?.contextInfo?.participant;
    if (quotedSender) return quotedSender;

    const raw = (args[0] || '').replace(/[^0-9]/g, '');
    if (raw.length >= 7) return `${raw}@s.whatsapp.net`;

    return null;
}

module.exports = {
    name: 'banuser',
    command: ['banuser', 'unbanuser', 'desbanuser'],
    help: ['banuser @usuario', 'unbanuser @usuario'],
    rowner: true,
    run: async (sock, sender, m, args, { commandName }) => {
        const target = resolverUsuario(m, args);
        if (!target) {
            return await m.reply(
                withSig('⚠️ Responde a un mensaje, menciona a alguien o indica el número.\nEj: *.banuser @usuario*')
            );
        }

        const targetNum = target.split('@')[0].replace(/[^0-9]/g, '');
        global.db = global.db || { chats: {}, users: {} };
        global.db.users = global.db.users || {};
        global.db.users[target] = global.db.users[target] || {};

        const disk = leerBans();
        disk.users = disk.users || {};

        const isUnban = ['unbanuser', 'desbanuser'].includes(commandName);

        if (isUnban) {
            global.db.users[target].banned = false;
            delete disk.users[target];
            delete disk.users[targetNum];
            guardarBans(disk);

            return await sock.sendMessage(
                m.chat,
                {
                    text: withSig(`✅ *Usuario desbaneado:* @${targetNum}`),
                    mentions: [target]
                },
                { quoted: m }
            );
        }

        global.db.users[target].banned = true;
        disk.users[target] = true;
        disk.users[targetNum] = true;
        guardarBans(disk);

        await sock.sendMessage(
            m.chat,
            {
                text: withSig(`🚫 *Usuario baneado:* @${targetNum}\nNo podrá usar el bot.`),
                mentions: [target]
            },
            { quoted: m }
        );
    }
};
