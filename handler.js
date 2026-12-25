const { isOwner } = require('./owners.js');
const { estaRegistrado } = require('./lib/registro');
const { cobrarComando } = require('./lib/precios');
const { BOT_SIGNATURE } = require('./config/botSignature');
const fs = require('fs');
const path = require('path');
const { smsg } = require('./simple.js');

// 1. CARGAR LA BASE DE DATOS INDEPENDIENTE AL INICIO
require('./database');

// Configuraciones globales iniciales
global.opts = global.opts || { modo: 'public', self: false };
global.owner = global.owner || [];
global.db = global.db || { chats: {}, users: {} };

const COMANDOS_SIN_REGISTRO = ['reg', 'registrar', 'registro'];
const COMANDOS_DESBAN = ['unbanchat', 'desbanchat', 'unbanuser', 'desbanuser'];
const AVISO_COBRO_CD = 5 * 60 * 1000; // 5 minutos
const ultimoAvisoCobro = global._ultimoAvisoCobro || (global._ultimoAvisoCobro = new Map());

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

        // Verificar chats y usuarios baneados
        let diskBans = { chats: {}, users: {} };
        try {
            const bansFile = path.join(__dirname, 'database', 'bans.json');
            if (fs.existsSync(bansFile)) {
                diskBans = JSON.parse(fs.readFileSync(bansFile, 'utf-8'));
            }
        } catch {}

        const chatBanned = Boolean(global.db?.chats?.[m.chat]?.isBanned || diskBans.chats?.[m.chat]);
        const userBanned = Boolean(
            global.db?.users?.[m.sender]?.banned ||
            diskBans.users?.[m.sender] ||
            diskBans.users?.[senderNumber]
        );

        const previewCmd = isPrefixedCommand
            ? previewText.slice(prefix.length).trim().split(/ +/)[0].toLowerCase()
            : '';
        const esComandoDesban = COMANDOS_DESBAN.includes(previewCmd);

        if (!userIsOwner && (chatBanned || userBanned) && !esComandoDesban) {
            return;
        }

        // Determinar modo actual ('public', 'admins', 'private')
        const modoActual = global.opts?.modo || (global.opts?.self ? 'private' : 'public');

        // Bloquear listeners y comandos según el modo activo
        if (modoActual !== 'public' && !userIsOwner) {
            let permitirAdmin = false;

            if (modoActual === 'admins' && m.chat.endsWith('@g.us')) {
                try {
                    const meta = await sock.groupMetadata(m.chat);
                    const participant = meta.participants.find(
                        (p) =>
                            p.id === m.sender ||
                            p.jid === m.sender ||
                            (p.id && p.id.split('@')[0] === senderNumber)
                    );
                    permitirAdmin = participant?.admin === 'admin' || participant?.admin === 'superadmin';
                } catch {
                    permitirAdmin = false;
                }
            }

            if (!permitirAdmin) {
                if (isPrefixedCommand) {
                    const aviso =
                        modoActual === 'admins'
                            ? '🛡️ *Bot en Modo Admins*\nSolo el propietario y los administradores del grupo pueden usar comandos.'
                            : '🔒 *Bot en Modo Privado*\nSolo el propietario puede usar el bot en este momento.';
                    await m.reply(`${aviso}\n\n${BOT_SIGNATURE}`);
                }
                return;
            }
        }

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
                    {
                        text:
                            '*                      ¯\\_(ツ)_/¯ 𝐸𝑠𝑡𝑎 𝑓𝑢𝑛𝑐𝑖ó𝑛 𝑛𝑜 𝑠𝑒 𝑝𝑢𝑒𝑑𝑒 𝑢𝑠𝑎𝑟 𝑎𝑞𝑢í,\n𝑠𝑜𝑙𝑜 𝑒𝑠𝑡á 𝑑𝑖𝑠𝑝𝑜𝑛𝑖𝑏𝑙𝑒 𝑒𝑛 𝑔𝑟𝑢𝑝𝑜𝑠.*\n\n' +
                            `${BOT_SIGNATURE}`
                    },
                    { quoted: m }
                );
                return;
            }
            await m.reply(
                `ಠ_ಠ 𝐷𝐴𝑅𝐾-𝐵𝑂𝑇 𝑛𝑜 𝑟𝑒𝑐𝑜𝑛𝑜𝑐𝑒 𝑒𝑙 𝑐𝑜𝑚𝑎𝑛𝑑𝑜 .${commandName},\n𝑝𝑎𝑟𝑎 𝑣𝑒𝑟 𝑙𝑜𝑠 𝑐𝑜𝑚𝑎𝑛𝑑𝑜𝑠 𝑢𝑠𝑎:\n> .𝑚𝑒𝑛𝑢\n\n${BOT_SIGNATURE}`
            );
            return;
        }

        if (command.rowner && !userIsOwner) {
            await m.reply(
                `⚠️ (●_●) 𝑁𝑜 𝑡𝑖𝑒𝑛𝑒𝑠 𝑝𝑒𝑟𝑚𝑖𝑠𝑜 𝑝𝑎𝑟𝑎 𝑒𝑠𝑡𝑒 𝑐𝑜𝑚𝑎𝑛𝑑𝑜,\n𝑠𝑜𝑙𝑜 𝑒𝑙 𝑝𝑟𝑜𝑝𝑖𝑒𝑡𝑎𝑟𝑖𝑜 𝑝𝑢𝑒𝑑𝑒 𝑢𝑠𝑎𝑟𝑙𝑜.\n\n${BOT_SIGNATURE}`
            );
            return;
        }

        const esComandoLibre = COMANDOS_SIN_REGISTRO.includes(commandName);
        if (!esComandoLibre && !userIsOwner && !(await estaRegistrado(m.sender, sock))) {
            const captionRegistro =
                `╭─❲ 𝕯𐊅ℜ𝖐-𝕭𝖔𝖙⍉ꤲ ❭─▰\n` +
                `│ 🔒 *REGISTRO REQUERIDO*\n` +
                `│ Aún no estás registrado para usar\n` +
                `│ los comandos del bot.\n` +
                `│\n` +
                `│ 📌 *Formato exacto:*\n` +
                `│ *.reg TuNombre.TuEdad*\n` +
                `│ *(Usa un punto y sin espacios)*\n` +
                `│\n` +
                `│ ✅ *Ejemplo:* .reg Carlos.22\n` +
                `│ ❌ *Incorrecto:* .reg Carlos 22\n` +
                `╰─────────────────▰\n` +
                `${BOT_SIGNATURE}`;

            const imgPath = path.join(__dirname, 'galeria', 'offregistro.jpg');

            if (fs.existsSync(imgPath)) {
                try {
                    const imgBuffer = fs.readFileSync(imgPath);
                    return await sock.sendMessage(
                        m.chat,
                        {
                            image: imgBuffer,
                            caption: captionRegistro
                        },
                        { quoted: m }
                    );
                } catch (err) {
                    console.error('[REGISTRO IMG] Error enviando galeria/offregistro.jpg:', err.message);
                }
            }

            return await sock.sendMessage(
                m.chat,
                { text: captionRegistro },
                { quoted: m }
            );
        }

        const cobro = await cobrarComando(m.sender, commandName, sock, {
            isOwner: userIsOwner,
            formatSignature: BOT_SIGNATURE
        });

        if (!cobro.ok) {
            if (cobro.mensaje) {
                return await sock.sendMessage(m.chat, { text: cobro.mensaje }, { quoted: m });
            }
            return await m.reply(`*[❗] No se pudo procesar el cobro de *.${commandName}*.${BOT_SIGNATURE}`);
        }

        const ahora = Date.now();
        const prevAviso = ultimoAvisoCobro.get(m.sender) || 0;
        if (cobro.cobrado > 0 && cobro.recibo && ahora - prevAviso >= AVISO_COBRO_CD) {
            ultimoAvisoCobro.set(m.sender, ahora);
            await sock.sendMessage(m.chat, { text: cobro.recibo }, { quoted: m }).catch((err) => {
                console.error('[COBRO RECIBO] Error enviando recibo:', err.message);
            });
        }

        let groupMetadata = null;
        let isAdmin = false;
        let isBotAdmin = false;
        if (m.chat && m.chat.endsWith('@g.us')) {
            try {
                groupMetadata = await sock.groupMetadata(m.chat);
                const botNum = (sock.user?.id || sock.user?.jid || '').split('@')[0].split(':')[0].replace(/[^0-9]/g, '');
                const participants = groupMetadata?.participants || [];
                isAdmin = participants.some((p) => {
                    const rol = p.admin === 'admin' || p.admin === 'superadmin';
                    const pNum = (p.id || p.jid || '').split('@')[0].split(':')[0].replace(/[^0-9]/g, '');
                    return rol && (p.id === m.sender || p.jid === m.sender || (senderNumber && pNum === senderNumber));
                });
                isBotAdmin = participants.some((p) => {
                    const rol = p.admin === 'admin' || p.admin === 'superadmin';
                    const pNum = (p.id || p.jid || '').split('@')[0].split(':')[0].replace(/[^0-9]/g, '');
                    return rol && botNum && pNum === botNum;
                });
            } catch {}
        }

        if (typeof command.run === 'function') {
            await command.run(sock, senderNumber, m, args, {
                isOwner: userIsOwner,
                commandName,
                conn: sock,
                isAdmin,
                isBotAdmin,
                groupMetadata
            });
        } else if (typeof command === 'function') {
            await command(m, {
                conn: sock,
                usedPrefix: prefix,
                command: commandName,
                args,
                isOwner: userIsOwner,
                isAdmin,
                isBotAdmin,
                groupMetadata
            });
        }
    } catch (error) {
        console.error('[ERROR] Error general en handler:', error);
    }
};

module.exports = handler;
