const fs = require('fs');
const path = require('path');
const { BOT_SIGNATURE } = require('../config/botSignature');
const {
    PRECIOS_USDT,
    actualizarPrecio,
    eliminarPrecio
} = require('../lib/precios');

function normalizarComando(raw = '') {
    return String(raw || '')
        .trim()
        .toLowerCase()
        .replace(/^[./#!~-]+/, '')
        .split(/\s+/)[0];
}

function buscarAliasDePlugin(targetCmd) {
    const pluginsDir = path.join(__dirname);
    const encontrados = new Set([targetCmd]);

    if (!fs.existsSync(pluginsDir)) {
        return Array.from(encontrados);
    }

    const files = fs.readdirSync(pluginsDir).filter((f) => f.endsWith('.js'));
    for (const file of files) {
        const filePath = path.join(pluginsDir, file);
        try {
            const raw = fs.readFileSync(filePath, 'utf8');
            const match = raw.match(/command\s*:\s*\[([^\]]+)\]/i);
            if (!match) continue;

            const cmds = match[1]
                .split(',')
                .map((s) => s.trim().replace(/^['"`]|['"`]$/g, '').toLowerCase())
                .filter(Boolean);

            if (cmds.includes(targetCmd)) {
                for (const c of cmds) encontrados.add(c);
                break;
            }
        } catch (_) {}
    }

    return Array.from(encontrados);
}

module.exports = {
    command: [
        'tarifas', 'precios', 'costos', 'shopusdt',
        'settarifa', 'addcobro', 'quitacobro', 'listacobro'
    ],
    help: [
        'tarifas',
        'addcobro <comando> <monto>',
        'quitacobro <comando>',
        'settarifa <comando> <monto>',
        'listacobro'
    ],
    tags: ['economia'],

    async run(sock, senderNumber, m, args, extra = {}) {
        const jid = m.chat || m.key?.remoteJid;
        const cmd = String(extra?.commandName || 'tarifas').toLowerCase();
        const isLinkedBotOrOwner = Boolean(extra?.isOwner || m?.key?.fromMe || m?.fromMe);

        // .addcobro <comando> <monto> / .settarifa <comando> <monto>
        if (cmd === 'addcobro' || cmd === 'settarifa') {
            if (!isLinkedBotOrOwner) {
                return await sock.sendMessage(
                    jid,
                    {
                        text: `*[❗] Solo el propietario o el número vinculado pueden gestionar cobros.*\n${BOT_SIGNATURE}`
                    },
                    { quoted: m }
                );
            }

            const targetCmd = normalizarComando(args?.[0]);
            const montoRaw = args?.[1];
            const monto = Number(montoRaw);

            if (!targetCmd || montoRaw === undefined || !Number.isFinite(monto) || monto < 0) {
                return await sock.sendMessage(
                    jid,
                    {
                        text:
                            `*[❗] Uso correcto:*\n` +
                            `• *.addcobro <comando> <monto>* (ej. *.addcobro tiktok 1.5*)\n` +
                            `• *.settarifa <comando> <monto>* (con *0* lo deja gratis)\n` +
                            `${BOT_SIGNATURE}`
                    },
                    { quoted: m }
                );
            }

            if (cmd === 'addcobro' && monto === 0) {
                return await sock.sendMessage(
                    jid,
                    {
                        text: `*[❗] Para agregar a cobro usa un monto mayor a 0. Para quitar cobro usa .quitacobro ${targetCmd}*\n${BOT_SIGNATURE}`
                    },
                    { quoted: m }
                );
            }

            const targets = buscarAliasDePlugin(targetCmd);
            const aplicados = [];

            for (const key of targets) {
                const res = actualizarPrecio(key, monto);
                if (res.ok) aplicados.push(res);
            }

            if (!aplicados.length) {
                return await sock.sendMessage(
                    jid,
                    { text: `*[❗] No se pudo guardar el cobro.*\n${BOT_SIGNATURE}` },
                    { quoted: m }
                );
            }

            const resumen = aplicados
                .map((r) => (r.precio === 0 ? `• .${r.command}: GRATIS` : `• .${r.command}: ${r.precio.toFixed(2)} USDT`))
                .join('\n');

            return await sock.sendMessage(
                jid,
                {
                    text:
                        `╭─❲ 𝕯𐊅ℜ𝖐-𝕭𝖔𝖙⍉ꤲ ❭─▰\n` +
                        `│ ✅ *COBRO ACTUALIZADO*\n` +
                        `${resumen}\n` +
                        `│ 💾 Guardado en *database/precios.json*\n` +
                        `╰─────────────────▰\n` +
                        `${BOT_SIGNATURE}`
                },
                { quoted: m }
            );
        }

        // .quitacobro <comando>
        if (cmd === 'quitacobro') {
            if (!isLinkedBotOrOwner) {
                return await sock.sendMessage(
                    jid,
                    {
                        text: `*[❗] Solo el propietario o el número vinculado pueden quitar cobros.*\n${BOT_SIGNATURE}`
                    },
                    { quoted: m }
                );
            }

            const targetCmd = normalizarComando(args?.[0]);
            if (!targetCmd) {
                return await sock.sendMessage(
                    jid,
                    { text: `*[❗] Uso:* .quitacobro <comando>\n${BOT_SIGNATURE}` },
                    { quoted: m }
                );
            }

            const targets = buscarAliasDePlugin(targetCmd);
            let removedCount = 0;

            for (const key of targets) {
                const res = eliminarPrecio(key);
                if (res.existed) removedCount++;
            }

            return await sock.sendMessage(
                jid,
                {
                    text: removedCount > 0
                        ? `🗑️ Se quitó el cobro de *${targets.map((t) => '.' + t).join(', ')}*. Ahora son gratis.\n${BOT_SIGNATURE}`
                        : `ℹ️ *${targetCmd}* no tenía cobro configurado.\n${BOT_SIGNATURE}`
                },
                { quoted: m }
            );
        }

        // .listacobro (vista rápida con claves exactas para admin)
        if (cmd === 'listacobro') {
            if (!isLinkedBotOrOwner) {
                return await sock.sendMessage(
                    jid,
                    { text: `*[❗] Solo el propietario o el número vinculado pueden ver esta lista.*\n${BOT_SIGNATURE}` },
                    { quoted: m }
                );
            }

            const keys = Object.keys(PRECIOS_USDT || {}).sort();
            const body = keys.length
                ? keys.map((k) => `• ${k}: ${Number(PRECIOS_USDT[k] || 0).toFixed(2)} USDT`).join('\n')
                : 'Sin comandos con cobro.';

            return await sock.sendMessage(
                jid,
                {
                    text: `📋 *CONFIGURACIÓN ACTUAL*\n${body}\n\n${BOT_SIGNATURE}`
                },
                { quoted: m }
            );
        }

        // .tarifas / .precios / .costos / .shopusdt
        const entries = Object.entries(PRECIOS_USDT || {})
            .map(([name, cost]) => [String(name).toLowerCase(), Number(cost) || 0])
            .filter(([, cost]) => cost > 0)
            .sort((a, b) => a[1] - b[1] || a[0].localeCompare(b[0]));

        if (!entries.length) {
            return await sock.sendMessage(
                jid,
                {
                    text:
                        `╭─❲ 𝕯𐊅ℜ𝖐-𝕭𝖔𝖙⍉ꤲ ❭─▰\n` +
                        `│ 💲 *TARIFAS USDT*\n` +
                        `│ Todos los comandos están gratis por ahora.\n` +
                        `╰─────────────────▰\n` +
                        `${BOT_SIGNATURE}`
                },
                { quoted: m }
            );
        }

        const lineas = entries.map(
            ([name, cost]) => `│ • *.${name}* — *${cost.toFixed(2)} USDT*`
        );

        const texto =
            `╭─❲ 𝕯𐊅ℜ𝖐-𝕭𝖔𝖙⍉ꤲ ❭─▰\n` +
            `│ 💲 *TARIFAS DE COMANDOS*\n` +
            `${lineas.join('\n')}\n` +
            `│\n` +
            `│ 💡 *Owner:* Sin cobro\n` +
            `│ 🪙 *Ganar saldo:* .work / .daily\n` +
            `╰─────────────────▰\n` +
            `${BOT_SIGNATURE}`;

        await sock.sendMessage(jid, { text: texto }, { quoted: m });
    }
};
