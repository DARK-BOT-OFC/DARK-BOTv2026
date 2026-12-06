const { BOT_SIGNATURE } = require('../config/botSignature');
const {
    estaRegistrado,
    obtenerUsuario,
    registrarUsuario,
    eliminarRegistro
} = require('../lib/registro');

module.exports = {
    command: ['reg', 'registrar', 'registro', 'perfil', 'me', 'unreg'],
    help: ['reg nombre.edad', 'perfil', 'unreg'],
    tags: ['registro'],

    async run(sock, senderNumber, m, args) {
        const jid = m.chat || m.key.remoteJid;
        const userJid = m.sender || m.key.participant || senderNumber;
        const rawText = String(
            m?.text ||
            m?.body ||
            m?.message?.conversation ||
            m?.message?.extendedTextMessage?.text ||
            ''
        ).trim();

        const cmdMatch = rawText.match(/^[./#!~-]?([a-z0-9]+)/i);
        const usedCmd = cmdMatch ? cmdMatch[1].toLowerCase() : 'reg';

        // Consultar perfil (.perfil / .me)
        if (usedCmd === 'perfil' || usedCmd === 'me') {
            const user = await obtenerUsuario(userJid, sock);
            if (!user) {
                return await sock.sendMessage(jid, {
                    text: `*[❗] Aún no estás registrado.*\nUsa: *.reg Nombre.Edad* (ej. *.reg Carlos.22*)\n${BOT_SIGNATURE}`
                }, { quoted: m });
            }

            const ficha =
                `╭─❲ 𝕯𐊅ℜ𝖐-𝕭𝖔𝖙⍉ꤲ ❭─▰\n` +
                `│ 👤 *Usuario:* ${user.name}\n` +
                `│ 🎂 *Edad:* ${user.age || 'N/A'}\n` +
                `│ 🆔 *Serial:* ${user.serial}\n` +
                `│ ⭐ *Puntos:* ${user.points || 0}\n` +
                `│ 🏅 *Nivel:* ${user.level || 1}\n` +
                `╰─────────────────▰\n` +
                `${BOT_SIGNATURE}`;

            return await sock.sendMessage(jid, { text: ficha }, { quoted: m });
        }

        // Eliminar registro (.unreg)
        if (usedCmd === 'unreg') {
            const existe = await estaRegistrado(userJid, sock);
            if (!existe) {
                return await sock.sendMessage(jid, {
                    text: `*[❗] No tienes un registro activo.*\n${BOT_SIGNATURE}`
                }, { quoted: m });
            }

            await eliminarRegistro(userJid, sock);
            return await sock.sendMessage(jid, {
                text: `*_✅ Tu registro ha sido eliminado correctamente._*\n${BOT_SIGNATURE}`
            }, { quoted: m });
        }

        // Registrar usuario (.reg)
        if (await estaRegistrado(userJid, sock)) {
            const existing = await obtenerUsuario(userJid, sock);
            return await sock.sendMessage(jid, {
                text: `*[❗] Ya estás registrado como "${existing.name}" (ID: ${existing.serial}).*\nUsa *.perfil* para ver tu ficha.\n${BOT_SIGNATURE}`
            }, { quoted: m });
        }

        const input = Array.isArray(args) ? args.join(' ').trim() : '';
        if (!input) {
            return await sock.sendMessage(jid, {
                text:
                    `*[❗] Formato incorrecto.*\n` +
                    `Escribe tu nombre y edad separados por un punto:\n` +
                    `📌 Ejemplo: *.reg Carlos.22*\n` +
                    `${BOT_SIGNATURE}`
            }, { quoted: m });
        }

        const parts = input.split('.');
        const name = (parts[0] || '').trim();
        const ageRaw = (parts[1] || '').trim();

        if (!name || name.length < 2 || name.length > 25) {
            return await sock.sendMessage(jid, {
                text: `*[❗] El nombre debe tener entre 2 y 25 caracteres.*\n${BOT_SIGNATURE}`
            }, { quoted: m });
        }

        let age = null;
        if (ageRaw) {
            age = parseInt(ageRaw, 10);
            if (isNaN(age) || age < 10 || age > 99) {
                return await sock.sendMessage(jid, {
                    text: `*[❗] Ingresa una edad válida (entre 10 y 99 años).*\nEjemplo: *.reg ${name}.20*\n${BOT_SIGNATURE}`
                }, { quoted: m });
            }
        }

        const nuevo = await registrarUsuario(userJid, { name, age }, sock);

        const textoExito =
            `╭─❲ 𝕯𐊅ℜ𝖐-𝕭𝖔𝖙⍉ꤲ ❭─▰\n` +
            `│ ✅ *REGISTRO COMPLETADO*\n` +
            `│ 👤 *Nombre:* ${nuevo.name}\n` +
            `│ 🎂 *Edad:* ${nuevo.age || 'N/A'}\n` +
            `│ 🆔 *Serial:* ${nuevo.serial}\n` +
            `╰─────────────────▰\n` +
            `*_Ya puedes usar todos los comandos del bot._*\n` +
            `${BOT_SIGNATURE}`;

        await sock.sendMessage(jid, { text: textoExito }, { quoted: m });
    }
};
