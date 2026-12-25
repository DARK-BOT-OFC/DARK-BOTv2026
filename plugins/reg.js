const fs = require('fs');
const path = require('path');
const { BOT_SIGNATURE } = require('../config/botSignature');
const {
    estaRegistrado,
    obtenerUsuario,
    obtenerSaldo,
    registrarUsuario,
    eliminarRegistro
} = require('../lib/registro');

function formatUSDT(value) {
    const num = Number(value) || 0;
    return `${num.toFixed(2)} USDT`;
}

module.exports = {
    command: ['reg', 'registrar', 'registro', 'perfil', 'me', 'unreg'],
    help: ['reg nombre.edad', 'perfil', 'unreg'],
    tags: ['registro'],

    async run(sock, senderNumber, m, args, extra = {}) {
        const jid = m.chat || m.key?.remoteJid;
        const userJid = m.sender || m.key?.participant || senderNumber;
        const rawText = String(
            m?.text ||
            m?.body ||
            m?.message?.conversation ||
            m?.message?.extendedTextMessage?.text ||
            ''
        ).trim();

        const cmdMatch = rawText.match(/^[./#!~-]?([a-z0-9]+)/i);
        const usedCmd = String(extra?.commandName || (cmdMatch ? cmdMatch[1] : 'reg')).toLowerCase();

        // Consultar perfil (.perfil / .me)
        if (usedCmd === 'perfil' || usedCmd === 'me') {
            const quotedSender =
                m?.quoted?.sender ||
                m?.quoted?.participant ||
                m?.message?.extendedTextMessage?.contextInfo?.participant ||
                m?.message?.imageMessage?.contextInfo?.participant ||
                m?.message?.videoMessage?.contextInfo?.participant ||
                '';

            const mentionedJid = Array.isArray(m?.mentionedJid) && m.mentionedJid[0] ? m.mentionedJid[0] : '';
            const requestedOther = Boolean(quotedSender || mentionedJid);
            const isLinkedBotOrOwner = Boolean(extra?.isOwner || m?.key?.fromMe || m?.fromMe);

            if (requestedOther && !isLinkedBotOrOwner) {
                return await sock.sendMessage(jid, {
                    text: `*[❗] Solo el propietario o el número vinculado del bot pueden ver el perfil de otros usuarios.*\n${BOT_SIGNATURE}`
                }, { quoted: m });
            }

            const targetJid = isLinkedBotOrOwner
                ? (quotedSender || mentionedJid || userJid)
                : userJid;

            const user = await obtenerUsuario(targetJid, sock);
            if (!user) {
                const msgSinRegistro = requestedOther
                    ? `*[❗] Ese usuario aún no está registrado en el bot.*\n${BOT_SIGNATURE}`
                    : `*[❗] Aún no estás registrado.*\nUsa: *.reg Nombre.Edad* (ej. *.reg Carlos.22*)\n${BOT_SIGNATURE}`;
                return await sock.sendMessage(jid, { text: msgSinRegistro }, { quoted: m });
            }

            const bal = await obtenerSaldo(targetJid, sock);
            const coins = Number(bal?.coins ?? user.coins) || 0;
            const bank = Number(bal?.bank ?? user.bank) || 0;
            const total = coins + bank;

            const ficha =
                `╭─❲ 𝕯𐊅ℜ𝖐-𝕭𝖔𝖙⍉ꤲ ❭─▰\n` +
                `│ 👤 *Usuario:* ${user.name}\n` +
                `│ 🎂 *Edad:* ${user.age || 'N/A'}\n` +
                `│ 🆔 *Serial:* ${user.serial}\n` +
                `│ 💵 *Disponible:* ${formatUSDT(coins)}\n` +
                `│ 🏦 *Bóveda:* ${formatUSDT(bank)}\n` +
                `│ 📊 *Balance:* ${formatUSDT(total)}\n` +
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
                text: `*[❗] Ya estás registrado como "${existing?.name || 'Usuario'}" (ID: ${existing?.serial || 'N/A'}).*\nUsa *.perfil* para ver tu ficha.\n${BOT_SIGNATURE}`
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

        const lastDot = input.lastIndexOf('.');
        const name = (lastDot !== -1 ? input.slice(0, lastDot) : input).trim();
        const ageRaw = lastDot !== -1 ? input.slice(lastDot + 1).trim() : '';

        if (!name || name.length < 2 || name.length > 25) {
            return await sock.sendMessage(jid, {
                text: `*[❗] El nombre debe tener entre 2 y 25 caracteres.*\n${BOT_SIGNATURE}`
            }, { quoted: m });
        }

        let age = null;
        if (ageRaw) {
            if (!/^\d+$/.test(ageRaw)) {
                return await sock.sendMessage(jid, {
                    text: `*[❗] Ingresa una edad válida (entre 10 y 99 años).*\nEjemplo: *.reg ${name}.20*\n${BOT_SIGNATURE}`
                }, { quoted: m });
            }
            age = parseInt(ageRaw, 10);
            if (isNaN(age) || age < 10 || age > 99) {
                return await sock.sendMessage(jid, {
                    text: `*[❗] Ingresa una edad válida (entre 10 y 99 años).*\nEjemplo: *.reg ${name}.20*\n${BOT_SIGNATURE}`
                }, { quoted: m });
            }
        }

        const nuevo = await registrarUsuario(userJid, { name, age }, sock);
        if (!nuevo) {
            return await sock.sendMessage(jid, {
                text: `*[❗] No se pudo completar el registro (ID de usuario no resuelto).*\n${BOT_SIGNATURE}`
            }, { quoted: m });
        }

        const textoExito =
            `╭─❲ 𝕯𐊅ℜ𝖐-𝕭𝖔𝖙⍉ꤲ ❭─▰\n` +
            `│ ✅ *REGISTRO COMPLETADO*\n` +
            `│ 👤 *Nombre:* ${nuevo.name}\n` +
            `│ 🎂 *Edad:* ${nuevo.age || 'N/A'}\n` +
            `│ 🆔 *Serial:* ${nuevo.serial}\n` +
            `│ 💵 *Balance inicial:* ${formatUSDT(nuevo.coins ?? 50)}\n` +
            `╰─────────────────▰\n` +
            `*_Ya puedes usar todos los comandos del bot._*\n` +
            `${BOT_SIGNATURE}`;

        const imgPath = path.join(__dirname, '..', 'galeria', 'onregistro.jpg');
        if (fs.existsSync(imgPath)) {
            try {
                const imgBuffer = fs.readFileSync(imgPath);
                return await sock.sendMessage(
                    jid,
                    { image: imgBuffer, caption: textoExito },
                    { quoted: m }
                );
            } catch (err) {
                console.error('[REGISTRO IMG] Error enviando galeria/onregistro.jpg:', err.message);
            }
        }

        await sock.sendMessage(jid, { text: textoExito }, { quoted: m });
    }
};
