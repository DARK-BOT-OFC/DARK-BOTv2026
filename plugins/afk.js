const fs = require('fs');

const DB_PATH = './database/afk_grupos.json';
const DOCE_HORAS = 12 * 60 * 60 * 1000; // 12 horas
const DOS_HORAS = 2 * 60 * 60 * 1000;   // 2 horas extra de gracia
const INTERVALO_REVISION = 5 * 60 * 1000; // Cada 5 minutos
const OWNER_NUM = '584123261234';

if (!fs.existsSync('./database')) fs.mkdirSync('./database', { recursive: true });
if (!fs.existsSync(DB_PATH)) {
    fs.writeFileSync(DB_PATH, JSON.stringify({ usuarios: {} }, null, 2));
}

const normalizeNum = (jid = '') =>
    String(jid).split('@')[0].split(':')[0].replace(/[^0-9]/g, '');

const esChatGrupo = (m, chatId) =>
    Boolean(m?.isGroup) || (typeof chatId === 'string' && chatId.endsWith('@g.us'));

const cargarDB = () => {
    try {
        const raw = JSON.parse(fs.readFileSync(DB_PATH, 'utf-8'));
        return { usuarios: raw.usuarios || {} };
    } catch {
        return { usuarios: {} };
    }
};

const guardarDB = (data) => {
    fs.writeFileSync(DB_PATH, JSON.stringify(data, null, 2));
};

const estaAntiAfkActivo = (groupId) => {
    return Boolean(global.db?.chats?.[groupId]?.antiafk);
};

const formatearTiempo = (ms) => {
    const totalMin = Math.floor(ms / 60000);
    const horas = Math.floor(totalMin / 60);
    const minutos = totalMin % 60;
    if (horas > 0) return `${horas}h ${minutos}m`;
    return `${minutos}m`;
};

const enviarMensajeConBotones = async (conn, chatId, texto, mentions, quoted, groupId, prefix = '.') => {
    const payloadBotones = {
        text: texto,
        footer: 'DARK-BOTv2026 • Control Anti-AFK',
        mentions,
        buttons: [
            { buttonId: `${prefix}on antiafk`, buttonText: { displayText: '✅ Activar Anti-AFK' }, type: 1 },
            { buttonId: `${prefix}off antiafk`, buttonText: { displayText: '⛔ Desactivar Anti-AFK' }, type: 1 }
        ],
        headerType: 1
    };

    try {
        return await conn.sendMessage(chatId, payloadBotones, { quoted });
    } catch {
        const estadoTxt = estaAntiAfkActivo(groupId) ? 'ACTIVO' : 'INACTIVO';
        return await conn.sendMessage(
            chatId,
            {
                text: `${texto}\n\n⚙️ *Estado actual:* ${estadoTxt}\nUsa *${prefix}on antiafk* o *${prefix}off antiafk*`,
                mentions
            },
            { quoted }
        );
    }
};

let monitorIniciado = false;

const iniciarMonitorAFK = (conn) => {
    if (monitorIniciado || !conn) return;
    monitorIniciado = true;

    setInterval(async () => {
        const chatsDb = global.db?.chats || {};
        const db = cargarDB();
        const ahora = Date.now();
        let huboCambios = false;

        for (const groupId of Object.keys(chatsDb)) {
            if (!chatsDb[groupId]?.antiafk) continue;
            if (!db.usuarios[groupId]) continue;

            let groupMeta;
            try {
                groupMeta = await conn.groupMetadata(groupId);
            } catch {
                continue;
            }

            const participants = groupMeta.participants || [];
            const botNum = normalizeNum(conn.user?.id || conn.user?.jid || '');
            const botEsAdmin = participants.some((p) => {
                const esRolAdmin = p.admin === 'admin' || p.admin === 'superadmin';
                if (!esRolAdmin) return false;
                const pNum = normalizeNum(p.id || p.jid || '');
                return botNum && pNum && botNum === pNum;
            });

            const avisar = [];
            const expulsar = [];

            for (const userNum of Object.keys(db.usuarios[groupId])) {
                const registro = db.usuarios[groupId][userNum];
                const miembro = participants.find((p) => {
                    const pNum = normalizeNum(p.id || p.jid || '');
                    return pNum && pNum === userNum;
                });

                if (!miembro) {
                    delete db.usuarios[groupId][userNum];
                    huboCambios = true;
                    continue;
                }

                const esAdmin = miembro.admin === 'admin' || miembro.admin === 'superadmin';
                const esOwner = userNum === OWNER_NUM;
                if (esAdmin || esOwner) continue;

                const inactivoMs = ahora - registro.lastSeen;

                // 12h aviso + 2h de gracia = expulsión
                if (
                    registro.advertido &&
                    registro.avisoTimestamp &&
                    (ahora - registro.avisoTimestamp >= DOS_HORAS)
                ) {
                    if (botEsAdmin) {
                        expulsar.push(miembro.id || miembro.jid);
                        delete db.usuarios[groupId][userNum];
                        huboCambios = true;
                    }
                } else if (!registro.advertido && inactivoMs >= DOCE_HORAS) {
                    registro.advertido = true;
                    registro.avisoTimestamp = ahora;
                    avisar.push(miembro.id || miembro.jid);
                    huboCambios = true;
                }
            }

            if (avisar.length > 0) {
                const mencionesAvisar = avisar.filter(Boolean);
                const mencionesTexto = mencionesAvisar.map((u) => `@${normalizeNum(u)}`).join('\n');
                await conn.sendMessage(groupId, {
                    text:
                        `⚠️ *RECORDATORIO DE INACTIVIDAD (12h)* ⚠️\n\n` +
                        `${mencionesTexto}\n\n` +
                        `⏳ Tienen *2 horas* para hablar o serán eliminados por fantasmas.\n\n` +
                        `> ༒𝕯𐊅ℜ𝖐-𝕭𝖔𝖙⍉ꤲ`,
                    mentions: mencionesAvisar
                });
            }

            if (expulsar.length > 0 && botEsAdmin) {
                const mencionesExp = expulsar.filter(Boolean);
                const mencionesTexto = mencionesExp.map((u) => `@${normalizeNum(u)}`).join(', ');
                await conn.sendMessage(groupId, {
                    text:
                        `👻 *LIMPIEZA DE FANTASMAS* 👻\n\n` +
                        `Tiempo agotado (12h + 2h) para: ${mencionesTexto}. Eliminando...`,
                    mentions: mencionesExp
                });
                try {
                    await conn.groupParticipantsUpdate(groupId, mencionesExp, 'remove');
                } catch (e) {
                    console.error('[AFK] Error al expulsar:', e);
                }
            }
        }

        if (huboCambios) guardarDB(db);
    }, INTERVALO_REVISION);
};

const registrarActividadAFK = (m) => {
    const groupId = m?.chat;
    if (!esChatGrupo(m, groupId) || m?.key?.fromMe || !m?.sender) return;

    const db = cargarDB();
    const userNum = normalizeNum(m.sender);
    if (!userNum) return;

    if (!db.usuarios[groupId]) db.usuarios[groupId] = {};
    db.usuarios[groupId][userNum] = {
        lastSeen: Date.now(),
        advertido: false,
        avisoTimestamp: null
    };
    guardarDB(db);
};

let handler = async (m, { conn, usedPrefix, isAdmin, isOwner, groupMetadata }) => {
    const groupId = m.chat;
    if (!esChatGrupo(m, groupId)) {
        return conn.sendMessage(
            m.chat,
            { text: '❌ Este comando solo funciona en grupos.' },
            { quoted: m }
        );
    }
    if (!isAdmin && !isOwner) {
        return conn.sendMessage(
            m.chat,
            { text: '⚠️ Solo los administradores pueden ver la lista de fantasmas.' },
            { quoted: m }
        );
    }

    const db = cargarDB();
    const ahora = Date.now();
    const meta = groupMetadata || (await conn.groupMetadata(groupId).catch(() => null));
    const participantes = meta?.participants || [];
    const usersGroup = db.usuarios[groupId] || {};
    const activo = estaAntiAfkActivo(groupId);
    const botNum = normalizeNum(conn.user?.id || conn.user?.jid || '');

    const lista = participantes
        .filter((p) => normalizeNum(p.id || p.jid || '') !== botNum)
        .map((p) => {
            const pNum = normalizeNum(p.id || p.jid || '');
            const reg = usersGroup[pNum];
            return {
                id: p.id || p.jid,
                num: pNum,
                inactivoMs: reg ? (ahora - reg.lastSeen) : null,
                advertido: reg?.advertido || false,
                esAdmin: p.admin === 'admin' || p.admin === 'superadmin'
            };
        })
        .sort((a, b) => {
            if (a.inactivoMs === null && b.inactivoMs !== null) return -1;
            if (a.inactivoMs !== null && b.inactivoMs === null) return 1;
            return (b.inactivoMs || 0) - (a.inactivoMs || 0);
        });

    const mentions = lista.map((x) => x.id).filter(Boolean);
    let texto =
        `👻 *LISTA AFK / FANTASMAS* 👻\n` +
        `📌 *Grupo:* ${meta?.subject || groupId}\n` +
        `⚙️ *Anti-AFK:* ${activo ? '🟢 ACTIVO' : '🔴 DESACTIVADO'}\n` +
        `────────────────────\n`;

    for (const item of lista) {
        const adminTag = item.esAdmin ? ' 👑' : '';
        let estado = 'Sin mensajes registrados';

        if (item.inactivoMs !== null) {
            const horas = item.inactivoMs / (60 * 60 * 1000);
            estado = horas >= 12
                ? `⚠️ *${formatearTiempo(item.inactivoMs)}* ${item.advertido ? '(Advertido)' : ''}`
                : formatearTiempo(item.inactivoMs);
        }
        texto += `• @${item.num}${adminTag} — ${estado}\n`;
    }

    texto += `\n> ༒𝕯𐊅ℜ𝖐-𝕭𝖔𝖙⍉ꤲ`;

    await enviarMensajeConBotones(conn, m.chat, texto, mentions, m, groupId, usedPrefix || '.');
};

handler.help = ['afk', 'fantasmas', 'inactivos'];
handler.tags = ['admin'];
handler.command = /^(afk|fantasmas|inactivos)$/i;
handler.group = true;
handler.admin = true;

handler.onLoad = (conn) => {
    iniciarMonitorAFK(conn);
};

handler.listener = async (_conn, m) => {
    registrarActividadAFK(m);
};

handler.iniciarMonitorAFK = iniciarMonitorAFK;
handler.registrarActividadAFK = registrarActividadAFK;

module.exports = handler;
module.exports.iniciarMonitorAFK = iniciarMonitorAFK;
module.exports.registrarActividadAFK = registrarActividadAFK;
module.exports.estaAntiAfkActivo = estaAntiAfkActivo;
