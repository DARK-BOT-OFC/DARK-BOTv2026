function normalizarJid(jid = '') {
    return String(jid || '')
        .replace(/:\d+@/, '@')
        .trim()
        .toLowerCase();
}

function extraerDigitos(jid = '') {
    return String(jid || '')
        .split('@')[0]
        .split(':')[0]
        .replace(/[^0-9]/g, '');
}

function revisarSiBotEsAdmin(groupMeta, sock) {
    const participantes = Array.isArray(groupMeta?.participants) ? groupMeta.participants : [];
    const botJidLimpio = normalizarJid(sock?.user?.id || '');
    const botLidLimpio = normalizarJid(sock?.user?.lid || '');
    const botNumero = extraerDigitos(sock?.user?.id || '');
    const botLidNumero = extraerDigitos(sock?.user?.lid || '');

    for (const p of participantes) {
        const pId = normalizarJid(p?.id || '');
        const pJid = normalizarJid(p?.jid || '');
        const pLid = normalizarJid(p?.lid || '');
        const pNum = extraerDigitos(p?.id || p?.jid || '');
        const pLidNum = extraerDigitos(p?.lid || '');

        const coincide =
            (botJidLimpio && (pId === botJidLimpio || pJid === botJidLimpio)) ||
            (botLidLimpio && (pId === botLidLimpio || pLid === botLidLimpio)) ||
            (botNumero && pNum && pNum === botNumero) ||
            (botLidNumero && pLidNum && pLidNum === botLidNumero);

        if (coincide) {
            return Boolean(p?.admin === 'admin' || p?.admin === 'superadmin');
        }
    }

    return false;
}

async function obtenerLinkSeguro(sock, groupId) {
    try {
        const code = await sock.groupInviteCode(groupId);
        return code ? `https://chat.whatsapp.com/${code}` : '_No disponible_';
    } catch {
        return '_Sin permisos de admin_';
    }
}

module.exports = {
    command: ['grupos', 'listagrupos', 'invitargrupo', 'linkgrupo'],
    help: ['grupos', 'linkgrupo'],
    tags: ['owner'],
    rowner: true,

    async run(sock, senderNumber, m, args, extra) {
        const jid = m.chat || m.key.remoteJid;
        const userIsOwner = Boolean(extra?.isOwner);

        if (!userIsOwner) {
            return m.reply('⚠️ *¡Acceso denegado!* Este comando es solo para el owner.');
        }

        const subCmd = (args?.[0] || '').toLowerCase();
        const esGrupoActual = String(jid || '').endsWith('@g.us');
        const pedirLista = !esGrupoActual || ['lista', 'list', 'todos', 'all'].includes(subCmd);

        try {
            if (esGrupoActual && !pedirLista) {
                let meta = null;
                try {
                    meta = await sock.groupMetadata(jid);
                } catch {
                    meta = null;
                }

                const esAdmin = revisarSiBotEsAdmin(meta, sock);
                const nombreGrupo = meta?.subject || 'Grupo sin nombre';

                if (!esAdmin) {
                    return sock.sendMessage(
                        jid,
                        {
                            text:
                                `🌑 *DARK-BOT // GRUPO ACTUAL*\n` +
                                `════════════════════\n` +
                                `*#1*\n` +
                                `🛡️ *Admin:* ❌ *NO*\n` +
                                `▸ *Nombre:* ${nombreGrupo}\n` +
                                `▸ *Enlace:* _No disponible (el bot no es admin)_`
                        },
                        { quoted: m }
                    );
                }

                const inviteCode = await sock.groupInviteCode(jid);
                const link = `https://chat.whatsapp.com/${inviteCode}`;

                return sock.sendMessage(
                    jid,
                    {
                        text:
                            `🌑 *DARK-BOT // GRUPO ACTUAL*\n` +
                            `════════════════════\n` +
                            `*#1*\n` +
                            `🛡️ *Admin:* ✅ *SÍ*\n` +
                            `▸ *Nombre:* ${nombreGrupo}\n` +
                            `▸ *Enlace:* ${link}`
                    },
                    { quoted: m }
                );
            }

            const participating = await sock.groupFetchAllParticipating();
            const grupos = Object.values(participating || {});

            if (!grupos.length) {
                return sock.sendMessage(
                    jid,
                    { text: '🌑 *DARK-BOT:* El bot no está en ningún grupo actualmente.' },
                    { quoted: m }
                );
            }

            const totalAdmins = grupos.filter((g) => revisarSiBotEsAdmin(g, sock)).length;
            const bloques = [];
            let indice = 1;

            for (const g of grupos) {
                const esAdmin = revisarSiBotEsAdmin(g, sock);
                const nombre = g.subject || g.id;
                const linkTexto = esAdmin
                    ? await obtenerLinkSeguro(sock, g.id)
                    : '_No disponible (el bot no es admin)_';

                bloques.push(
                    `*#${indice}*\n` +
                    `🛡️ *Admin:* ${esAdmin ? '✅ *SÍ*' : '❌ *NO*'}\n` +
                    `▸ *Nombre:* ${nombre}\n` +
                    `▸ *Link:* ${linkTexto}`
                );
                indice += 1;
            }

            const salida =
                `🌑 *DARK-BOT // GRUPOS ACTIVOS*\n` +
                `════════════════════\n` +
                `📊 *Total:* ${grupos.length}  |  ✅ *Admin:* ${totalAdmins}  |  ❌ *Sin admin:* ${grupos.length - totalAdmins}\n` +
                `────────────────────\n\n` +
                `${bloques.join('\n\n────────────────────\n\n')}`;

            await sock.sendMessage(jid, { text: salida }, { quoted: m });
        } catch (err) {
            console.error('[ERROR PLUGIN GRUPOS OWNER]:', err);
            await sock.sendMessage(
                jid,
                { text: '❌ *DARK-BOT:* Error al consultar los grupos o generar los enlaces de invitación.' },
                { quoted: m }
            );
        }
    }
};
