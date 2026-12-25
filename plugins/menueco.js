const { BOT_SIGNATURE } = require('../config/botSignature');

module.exports = {
    command: ['economia', 'eco', 'menueco', 'ecohhelp', 'menuusdt'],
    help: ['economia', 'eco'],
    tags: ['economia'],

    async run(sock, senderNumber, m) {
        const jid = m?.chat || m?.key?.remoteJid;
        if (!jid) return;

        const p = '.';
        const quoteOpt = m?.key ? { quoted: m } : {};

        const texto = [
            '*╭━━❍  𝕯𐊅ℜ𝖐-𝕭𝖔𝖙⍉ꤲ  ❍━━╮*',
            '*┃ ╭━━━━━━━━━━━━━━╮*',
            '*┃ │ 🪙 𝐄𝐂𝐎𝐍𝐎𝐌𝐈́𝐀 𝐔𝐒𝐃𝐓 │*',
            '*┃ ╰━━━━━━━━━━━━━━╯*',
            '*╰━━━╼ 𝕮ᐃ⃟𝖗𝖑𝖔𝖘-⃫⍉𝕱𝕮ꤲ ╾━━━╯*',
            '',
            '*╭────────────────────╮*',
            '💰 *BILLETERA Y MOVIMIENTOS*',
            `• 💳 Saldo \`${p}saldo\``,
            `   ↳ Alias \`${p}bal\` · \`${p}cartera\``,
            `• 🏦 Bóveda \`${p}dep <monto>\``,
            `   ↳ 🏧 Retirar \`${p}ret <monto>\``,
            `• 💸 Transferir \`${p}pay <monto>\``,
            '',
            '✨ *COLECCIÓN Y DROPS*',
            `• 🎁 Drop: \`${p}reclamar\` · \`${p}dropestado\``,
            `• 🎒 Mochila: \`${p}inventario\``,
            `   ↳ Alias \`${p}inv\``,
            `• 🏷️ Vender: \`${p}venderobj <#|todo>\``,
            `• 🤝 Dar: \`${p}darobj <#|nombre> @user\``,
            '',
            '🛠️ *GANAR USDT*',
            `• 🗓️ Diario \`${p}daily\``,
            '   ↳ 25 USDT (24 h)',
            `• 💼 Trabajar \`${p}work\``,
            '   ↳ 5–18 USDT (15 min)',
            `• ⛏️ Minar \`${p}minar\``,
            '   ↳ 8–40 USDT, riesgo (30 min)',
            `• 🎲 Apostar \`${p}apostar <monto>\``,
            '   ↳ 5–500 USDT (1 min)',
            `• 🥷 Robar \`${p}robar\``,
            '   ↳ Riesgo de cárcel (2 min)',
            `   ↳ 🔓 Fianza \`${p}fianza\``,
            `• 💀 Matar \`${p}matar @usuario\``,
            '   ↳ Botín · cárcel 5m · muerte 60s',
            `   ↳ 💸 \`${p}soborno\` (100) · ✨ \`${p}revivir\` (35)`,
            `• 🔎 Buscar \`${p}buscar\``,
            '   ↳ 3–20 USDT, fallo 15% (10 min)',
            `• 🎯 Cazar \`${p}cazar\``,
            '   ↳ 5–65 USDT, riesgo (12 min)',
            `• 🎣 Pescar \`${p}pescar\``,
            '   ↳ 0–55 USDT (20 min)',
            `• 🛒 Bachaquear \`${p}bachaquear\``,
            `   ↳ Alias \`${p}bachaqueo\` · 12–62 USDT`,
            `• 📄 Contrato \`${p}contrato\``,
            '   ↳ 15–45 USDT + bono (35 min)',
            `• 🕶️ Crimen \`${p}crimen\``,
            '   ↳ 15–50 USDT, multa cartera (45 min)',
            `• 🧠 Trivia \`${p}trivia\``,
            `   ↳ 💬 Responder \`${p}responder <txt>\``,
            `• 📈 Invertir \`${p}invertir <10-300>\``,
            '   ↳ +50% o pérdida (2 min)',
            `• 🤲 Limosna \`${p}limosna\``,
            '   ↳ 4–10 USDT si cartera < 10 (3 min)',
            `• 🧰 Cofre \`${p}cofre\``,
            '   ↳ 100 USDT (7 días)',
            '',
            '💲 *TARIFAS*',
            `• 📋 Ver cobros \`${p}tarifas\``,
            `   ↳ Alias \`${p}precios\` · \`${p}costos\``,
            '   ↳ ⏱️ Aviso de cobro cada 5 min por user',
            '*╰────────────────────╯*',
            '',
            '> _Protege tu saldo en la bóveda antes de que te roben._',
            BOT_SIGNATURE
        ].join('\n');

        await sock.sendMessage(jid, { text: texto }, quoteOpt);
    }
};
