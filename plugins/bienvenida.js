module.exports = {
    command: [],
    help: ['bienvenida (automático)'],
    tags: ['group'],

    onLoad(sock) {
        if (!sock || typeof sock.ev?.on !== 'function') return;

        // Evita duplicar el listener si onLoad se ejecuta varias veces en el mismo socket
        if (sock._bienvenidaLoaded) return;
        sock._bienvenidaLoaded = true;

        sock.ev.on('group-participants.update', async (anu) => {
            try {
                const jid = anu.id;
                if (!jid || !jid.endsWith('@g.us')) return;

                // Verificar si la base de datos y la bienvenida están activadas
                if (!global.db?.chats?.[jid]?.welcome) return;

                const groupMetadata = await sock.groupMetadata(jid).catch(() => null);
                const groupName = groupMetadata?.subject || 'este grupo';
                const totalMiembros = groupMetadata?.participants?.length || 'varios';
                const groupDesc = groupMetadata?.desc ? groupMetadata.desc.trim() : 'Sin descripción establecida.';

                const defaultAvatar = 'https://i.ibb.co/3Fh9V6p/avatar-default.png';

                for (let participant of anu.participants) {
                    const rawJid = typeof participant === 'string'
                        ? participant
                        : (participant.id || participant.jid || participant.lid || '');
                    if (!rawJid) continue;

                    // Resolver el JID telefónico real si WhatsApp envía un @lid
                    let realJid = rawJid;
                    if (rawJid.endsWith('@lid')) {
                        const match = (groupMetadata?.participants || []).find(
                            p => p.lid === rawJid || p.id === rawJid || p.jid === rawJid
                        );
                        if (match?.id && match.id.endsWith('@s.whatsapp.net')) {
                            realJid = match.id;
                        } else if (match?.jid && match.jid.endsWith('@s.whatsapp.net')) {
                            realJid = match.jid;
                        } else if (typeof sock.getJidFromLid === 'function') {
                            const resolved = await sock.getJidFromLid(rawJid).catch(() => null);
                            if (resolved && resolved.endsWith('@s.whatsapp.net')) {
                                realJid = resolved;
                            }
                        }
                    }

                    // Extraer solo los números limpios del número real
                    const cleanNumber = realJid.split('@')[0].split(':')[0].replace(/[^0-9]/g, '');

                    let ppUrl;
                    try {
                        ppUrl = await sock.profilePictureUrl(realJid, 'image');
                    } catch (e) {
                        ppUrl = defaultAvatar;
                    }

                    // 🟢 ENTRADA AL GRUPO ('add')
                    if (anu.action === 'add') {
                        const textoBienvenida =
`╭━━━━━━━━━━━━━━━━━━━━╮
┃  ⚡ *¡BIENVENIDO/A!* ⚡
╰━━━━━━━━━━━━━━━━━━━━╯

👋 ¡Hola @${cleanNumber}! Recibes una bienvenida de parte de *DARK-BOT* y de todo *${groupName}*.

🤖 *¿CÓMO ACTIVAR EL BOT?*
Escribe *\`.menu\`* para ver todos los comandos y funciones disponibles.

📜 *REGLAS / DESCRIPCIÓN DE ${groupName.toUpperCase()}:*
${groupDesc}

👥 *Miembros actuales:* ${totalMiembros}
✨ _Disfruta tu estadía y respeta las normas._

> ༒𝕯𐊅ℜ𝖐-𝕭𝖔𝖙⍉ꤲ`;

                        try {
                            await sock.sendMessage(jid, {
                                image: { url: ppUrl },
                                caption: textoBienvenida,
                                mentions: [realJid]
                            });
                        } catch (e) {
                            await sock.sendMessage(jid, {
                                text: textoBienvenida,
                                mentions: [realJid]
                            });
                        }
                    }

                    // 🔴 SALIDA O EXPULSIÓN ('remove')
                    if (anu.action === 'remove') {
                        const textoDespedida =
`╭━━━━━━━━━━━━━━━━━━━━╮
┃   👋 *¡HASTA PRONTO!* 🥀
╰━━━━━━━━━━━━━━━━━━━━╯

@${cleanNumber} ha salido de *${groupName}*.

📉 Ahora quedamos *${totalMiembros}* miembros en el grupo.
✨ _¡Éxitos en tu camino!_

> ༒𝕯𐊅ℜ𝖐-𝕭𝖔𝖙⍉ꤲ`;

                        try {
                            await sock.sendMessage(jid, {
                                image: { url: ppUrl },
                                caption: textoDespedida,
                                mentions: [realJid]
                            });
                        } catch (e) {
                            await sock.sendMessage(jid, {
                                text: textoDespedida,
                                mentions: [realJid]
                            });
                        }
                    }
                }
            } catch (err) {
                console.error('[WELCOME PLUGIN ERROR]:', err);
            }
        });
    }
};
