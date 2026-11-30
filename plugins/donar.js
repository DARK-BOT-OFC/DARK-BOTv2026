const fs = require('fs');
const path = require('path');

const OWNER_NUMBER = '584123261234';
const BINANCE_UID = '219359849';

// Completa tus datos reales de PayPal y Zinli aquí
const DONATION_METHODS = [
    '💳*PayPal:*[cb7158115@gmail.com]',
    '⚡ *Zinli:* [cb7158115@gmail.com]',
    `🟡 *Binance Pay (UID):* ${BINANCE_UID}`
];

module.exports = {
    command: ['donar', 'apoyar', 'donate'],
    help: ['donar'],
    tags: ['info'],

    async run(sock, senderNumber, m, args, extra) {
        const jid = m?.chat || m?.key?.remoteJid;
        if (!jid) return;

        const cleanSender = String(
            senderNumber || m?.sender || m?.key?.participant || m?.key?.remoteJid || ''
        )
            .replace(/[^0-9]/g, '');

        const isOwnerUser = Boolean(extra?.isOwner) || cleanSender === OWNER_NUMBER;
        const rol = isOwnerUser ? 'owner' : 'usuario';

        const caption = [
            '🖤 *DARK-BOTv2026 — APOYA EL PROYECTO*',
            '━━━━━━━━━━━━━━━━━━━━',
            'Tu aporte ayuda a mantener el bot activo y sumar nuevas funciones.',
            '',
            '*MÉTODOS DE DONACIÓN*',
            ...DONATION_METHODS,
            '',
            '*CONTACTO Y ESTADO*',
            `👑 *Owner:* +${OWNER_NUMBER}`,
            `🙋 *Tu rol:* ${rol}`,
            '━━━━━━━━━━━━━━━━━━━━',
            '_Envía tu captura al owner si realizas un aporte._'
        ].join('\n');

        const imagePath = path.join(process.cwd(), 'Menu2.jpg');
        const quoteOpt = m?.key ? { quoted: m } : {};

        if (fs.existsSync(imagePath)) {
            await sock.sendMessage(
                jid,
                {
                    image: fs.readFileSync(imagePath),
                    caption
                },
                quoteOpt
            );
        } else {
            await sock.sendMessage(jid, { text: caption }, quoteOpt);
        }
    }
};
