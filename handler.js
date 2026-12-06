const { isOwner } = require('./owners.js');
const { estaRegistrado } = require('./lib/registro');
const { BOT_SIGNATURE } = require('./config/botSignature');
const fs = require('fs');
const path = require('path');
const { smsg } = require('./simple.js');

// 1. CARGAR LA BASE DE DATOS INDEPENDIENTE AL INICIO
require('./database');

// Configuraciones globales iniciales
global.opts = global.opts || { self: false }; // false = Público, true = Privado (Solo Owner)
global.owner = global.owner || [];
global.db = global.db || { chats: {}, users: {} };

const COMANDOS_SIN_REGISTRO = ['reg', 'registrar', 'registro', 'menu', 'help', 'ping'];

const commands = new Map();
const passiveListeners = [];
const loadedPlugins = [];
const pluginsPath = path.join(__dirname, 'plugins');

// Cargar plugins de la carpeta de forma robusta
if (fs.existsSync(pluginsPath)) {
    const pluginFiles = fs.readdirSync(pluginsPath).filter((file) => file.endsWith('.js'));

    for (const file of pluginFiles) {
        const filePath = path.join(pluginsPath, file);
        try {
            delete require.cache[require.resolve(filePath)];
            const plugin = require(filePath);
            if (!plugin) continue;

            loadedPlugins.push(plugin);

            if (typeof plugin.listener === 'function') {
                passiveListeners.push(plugin);
            }

            const cmdNames = plugin.command || plugin.help || (plugin.name ? [plugin.name] : []);
            const cmds = Array.isArray(cmdNames) ? cmdNames : [cmdNames];

            for (const c of cmds) {
                if (c instanceof RegExp) {
                    commands.set(c.toString(), plugin);
                } else if (typeof c === 'string' && c.trim()) {
                    const cleanCmd = c.trim().toLowerCase();
                    commands.set(cleanCmd, plugin);
                    console.log(`[PLUGIN LOADER] Cargado: .${cleanCmd}`);
                }
            }
        } catch (err) {
            console.error(`[PLUGIN LOADER] Error al cargar ${file}:`, err);
        }
    }
}

// Inicializar onLoad de los plugins una vez que el socket esté activo
const initPluginsOnLoad = (sockInstance) => {
    for (const plugin of loadedPlugins) {
        if (typeof plugin.onLoad === 'function') {
            try {
                plugin.onLoad(sockInstance);
            } catch (e) {
                console.error('[ONLOAD ERROR]:', e);
            }
        }
    }
};

const handler = async (sock, chatUpdate) => {
    try {
        if (!global._pluginsLoaded) {
            global._pluginsLoaded = true;
            initPluginsOnLoad(sock);
        }

        const { messages, type } = chatUpdate || {};
        if (type !== 'notify' || !Array.isArray(messages) || !messages[0]) return;

        const msg = messages[0];
        if (!msg.message) return;

        const m = smsg(sock, msg);
        if (!m || !m.chat || !m.sender) return;

        const senderNumber = m.sender.replace(/[^0-9]/g, '');
        const userIsOwner = await isOwner(m.sender, sock);
        const prefix = '.';

        const previewText = (
            m.text ||
            m.caption ||
            msg.message?.conversation ||
            msg.message?.extendedTextMessage?.text ||
            msg.message?.imageMessage?.caption ||
            msg.message?.videoMessage?.caption ||
            ''
        ).trim();

        const isPrefixedCommand = previewText.startsWith(prefix) && previewText.length > prefix.length;

        // Permitir mensajes fromMe si es owner o si el usuario vinculado escribe un comando con prefijo
        if (msg.key?.fromMe && !userIsOwner && !isPrefixedCommand) return;

        // Respetar modo privado (self = true) antes de procesar audios o listeners
        if (global.opts?.self && !userIsOwner && !isPrefixedCommand) return;

        global.db.chats = global.db.chats || {};
        if (!global.db.chats[m.chat]) {
            global.db.chats[m.chat] = { autosticker: false, audios: true, simi: false };
        }

        global.db.users = global.db.users || {};
        if (!global.db.users[m.sender]) {
            global.db.users[m.sender] = {};
        }

        const chat = global.db.chats[m.chat];
        if (chat.audios === undefined) chat.audios = true;
        if (chat.simi === undefined) chat.simi = false;

        const textMessage = m.text || m.caption || '';

        // ==========================================
        // EJECUTAR LISTENERS PASIVOS (AUDIOS, SIMI, AUTOSTICKER, ETC.)
        // ==========================================
        if (!textMessage.startsWith(prefix) && !m.fromMe && !msg.key?.fromMe) {
            for (const plugin of passiveListeners) {
                try {
                    await plugin.listener(sock, m, chat, userIsOwner);
                } catch (e) {
                    console.error('[LISTENER ERROR]:', e);
                }
            }
        }

        if (!textMessage.startsWith(prefix) || textMessage.trim() === '.') return;

        const args = textMessage.slice(prefix.length).trim().split(/ +/);
        const commandName = (args.shift() || '').toLowerCase();
        if (!commandName) return;

        let command = commands.get(commandName);

        if (!command) {
            for (const [, val] of commands.entries()) {
                if (val.command instanceof RegExp && val.command.test(commandName)) {
                    command = val;
                    break;
                }
            }
        }

        if (!command) {
            if (['enable', 'disable', 'enableautosticker', 'disableautosticker'].includes(commandName)) {
                await sock.sendMessage(
                    m.chat,
                    { text: '*[❗] Esta función y sus comandos de configuración solo se pueden utilizar dentro de los grupos.*' },
                    { quoted: m }
                );
                return;
            }
            await m.reply('❌ Comando no reconocido. Usa `.menu` para ver los plugins disponibles.');
            return;
        }

        if (command.rowner && !userIsOwner) {
            await m.reply('⚠️ *¡Acceso denegado!* Este comando es de uso exclusivo para el propietario del bot.');
            return;
        }

        const esComandoLibre = COMANDOS_SIN_REGISTRO.includes(commandName);
        if (!esComandoLibre && !userIsOwner && !(await estaRegistrado(m.sender, sock))) {
            return await sock.sendMessage(
                m.chat,
                {
                    text:
                        `╭─❲ 𝕯𐊅ℜ𝖐-𝕭𝖔𝖙⍉ꤲ ❭─▰\n` +
                        `│ 🔒 *ACCESO RESTRINGIDO*\n` +
                        `│ Debes registrarte para usar\n` +
                        `│ los comandos del bot.\n` +
                        `│\n` +
                        `│ 📌 *Usa:* .reg Nombre.Edad\n` +
                        `│ 📝 *Ej:* .reg Carlos.22\n` +
                        `╰─────────────────▰\n` +
                        `${BOT_SIGNATURE}`
                },
                { quoted: m }
            );
        }

        if (typeof command.run === 'function') {
            await command.run(sock, senderNumber, m, args, { isOwner: userIsOwner, commandName, conn: sock });
        } else if (typeof command === 'function') {
            await command(m, { conn: sock, usedPrefix: prefix, command: commandName, args, isOwner: userIsOwner });
        }
    } catch (error) {
        console.error('[ERROR] Error general en handler:', error);
    }
};

module.exports = handler;
