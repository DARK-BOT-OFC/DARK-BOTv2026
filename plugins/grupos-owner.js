const PhoneNumber = require('awesome-phonenumber');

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

function formatearTelefono(digits) {
    const clean = extraerDigitos(digits);
    if (!clean) return null;
    if (clean.length >= 7 && clean.length <= 15) {
        try {
            const intl = PhoneNumber('+' + clean).getNumber('international');
            return intl || ('+' + clean);
        } catch {
            return '+' + clean;
        }
    }
    return '+' + clean;
}

async function resolverTelefonoParticipante(p, participantes, sock) {
    const candidatosDirectos = [p?.jid, p?.phoneNumber, p?.id].filter(Boolean);
    const jidTel = candidatosDirectos.find((c) => !String(c).endsWith('@lid') && !String(c).endsWith('@g.us'));

    if (jidTel) {
        const form = formatearTelefono(jidTel);
        if (form) return { valor: form, esReal: true };
    }

    const lidDigits = extraerDigitos(p?.lid || (String(p?.id || '').endsWith('@lid') ? p?.id : ''));

    // Buscar si algún otro participante comparte el mismo LID pero trae número/JID telefónico
    if (lidDigits && Array.isArray(participantes)) {
        for (const otro of participantes) {
            const otroLid = extraerDigitos(otro?.lid || (String(otro?.id || '').endsWith('@lid') ? otro?.id : ''));
            if (otroLid && otroLid === lidDigits) {
                const otroTelCandidato = [otro?.jid, otro?.phoneNumber, otro?.id].find(
                    (c) => c && !String(c).endsWith('@lid') && !String(c).endsWith('@g.us')
                );
                if (otroTelCandidato) {
                    const form = formatearTelefono(otroTelCandidato);
                    if (form) return { valor: form, esReal: true };
                }
            }
        }
    }

    // Consultar mapeo interno de LID si Baileys lo expone
    if (lidDigits && sock?.signalRepository?.lidMapping) {
        try {
            const lidJid = `${lidDigits}@lid`;
            const mapped =
                (typeof sock.signalRepository.lidMapping.getPNForLID === 'function' &&
                    (await sock.signalRepository.lidMapping.getPNForLID(lidJid))) ||
                (typeof sock.signalRepository.lidMapping.getPhoneNumber === 'function' &&
                    (await sock.signalRepository.lidMapping.getPhoneNumber(lidJid)));
            if (mapped) {
                const form = formatearTelefono(mapped);
                if (form) return { valor: form, esReal: true };
            }
        } catch {}
    }

    return {
        valor: lidDigits ? `ID oculto (${lidDigits})` : 'No disponible',
        esReal: false
    };
}

async function obtenerAdminsGrupo(groupMeta, sock) {
    const participantes = Array.isArray(groupMeta?.participants) ? groupMeta.participants : [];
    const admins = [];
    const vistos = new Set();

    for (const p of participantes) {
        if (p?.admin === 'admin' || p?.admin === 'superadmin') {
            const info = await resolverTelefonoParticipante(p, participantes, sock);
            const claveUnica = `${info.esReal ? extraerDigitos(info.valor) : info.valor}`;
            if (!vistos.has(claveUnica)) {
                vistos.add(claveUnica);
                const rol = p?.admin === 'superadmin' ? ' — _Creador_' : '';
                admins.push(`   • ${info.valor}${rol}`);
            }
        }
    }

    return admins;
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
                const admins = await obtenerAdminsGrupo(meta, sock);
                const adminsBloque = admins.length ? `\n${admins.join('\n')}` : ' _No detectado_';

                if (!esAdmin) {
                    return sock.sendMessage(
                        jid,
                        {
                            text:
                                `🌑 *DARK-BOT // GRUPO ACTUAL*\n` +
                                `════════════════════\n\n` +
                                `*#1*\n` +
                                `🛡️ *Admin:* ❌ *NO*\n\n` +
                                `📌 *Nombre:* ${nombreGrupo}\n` +
                                `👑 *Admins:*${adminsBloque}\n` +
                                `🔗 *Link:* _No disponible (el bot no es admin)_`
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
                            `════════════════════\n\n` +
                            `*#1*\n` +
                            `🛡️ *Admin:* ✅ *SÍ*\n\n` +
                            `📌 *Nombre:* ${nombreGrupo}\n` +
                            `👑 *Admins:*${adminsBloque}\n` +
                            `🔗 *Link:* ${link}`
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
                const admins = await obtenerAdminsGrupo(g, sock);
                const adminsBloque = admins.length ? `\n${admins.join('\n')}` : ' _No detectado_';
                const linkTexto = esAdmin
                    ? await obtenerLinkSeguro(sock, g.id)
                    : '_No disponible (el bot no es admin)_';

                bloques.push(
                    `*#${indice}*\n` +
                    `🛡️ *Admin:* ${esAdmin ? '✅ *SÍ*' : '❌ *NO*'}\n\n` +
                    `📌 *Nombre:* ${nombre}\n` +
                    `👑 *Admins:*${adminsBloque}\n` +
                    `🔗 *Link:* ${linkTexto}`
                );
                indice += 1;
            }

            const salida =
                `🌑 *DARK-BOT // GRUPOS ACTIVOS*\n` +
                `════════════════════\n` +
                `📊 *Total:* ${grupos.length}  |  ✅ *Admin:* ${totalAdmins}  |  ❌ *Sin admin:* ${grupos.length - totalAdmins}\n\n` +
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
