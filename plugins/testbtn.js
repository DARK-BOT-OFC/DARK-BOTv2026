const { BOT_SIGNATURE } = require('../config/botSignature');

async function run(sock, senderNumber, m, args, extra = {}) {
  const url = 'https://youtu.be/N8NcQzMQN_U';
  const query = args.length ? args.join(' ') : 'José Feliciano - Feliz Navidad';

  const bodyText = [
    '🧪 *PRUEBA DE BOTONES — DARK-BOTv2026*',
    `• *Creador:* Carlos-ofc`,
    `• *Usuario:* ${senderNumber}`,
    `• *Consulta:* ${query}`,
    `• *Enlace:* ${url}`,
    '',
    BOT_SIGNATURE || '༒𝕯𐊅ℜ𝖐-𝕭𝖔𝖙⍉ꤲ'
  ].join('\n');

  const interactivePayload = {
    viewOnceMessage: {
      message: {
        messageContextInfo: {
          deviceListMetadata: {},
          deviceListMetadataVersion: 2
        },
        interactiveMessage: {
          body: { text: bodyText },
          footer: { text: '584123261234' },
          nativeFlowMessage: {
            buttons: [
              {
                name: 'quick_reply',
                buttonParamsJson: JSON.stringify({
                  display_text: '🎵 Audio ⚡',
                  id: `.playaudio ${url}`
                })
              },
              {
                name: 'quick_reply',
                buttonParamsJson: JSON.stringify({
                  display_text: '🎬 Video MP4',
                  id: `.playvideo ${url}`
                })
              },
              {
                name: 'cta_url',
                buttonParamsJson: JSON.stringify({
                  display_text: '▶️ Abrir en YouTube',
                  url,
                  merchant_url: url
                })
              },
              {
                name: 'cta_copy',
                buttonParamsJson: JSON.stringify({
                  display_text: '📋 Copiar enlace',
                  copy_code: url
                })
              }
            ]
          }
        }
      }
    }
  };

  try {
    await sock.relayMessage(m.chat, interactivePayload, { messageId: m.key?.id });
  } catch (err) {
    console.error('[TESTBTN] Fallback texto:', err?.message || err);
    await sock.sendMessage(
      m.chat,
      {
        text: `${bodyText}\n\n1. .playaudio ${url}\n2. .playvideo ${url}`
      },
      { quoted: m }
    );
  }
}

module.exports = {
  name: 'testbtn',
  command: ['testbtn', 'btnprueba'],
  run
};
