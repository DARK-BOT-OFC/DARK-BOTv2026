const fs = require('fs');
const path = require('path');
const { exec } = require('child_process');
const util = require('util');
const execAsync = util.promisify(exec);

const TIKTOK_REGEX = /^(https?:\/\/)?(www\.|vm\.|vt\.|m\.)?tiktok\.com\/.+/i;
const BOT_SIGNATURE = '_༒𝕯𐊅ℜ𝖐-𝕭𝖔𝖙⍉ꤲ_';

function extractQuotedText(m, extra) {
    const candidates = [
        m?.quoted?.text,
        m?.quoted?.body,
        m?.quoted?.caption,
        m?.quoted?.message?.conversation,
        m?.quoted?.message?.extendedTextMessage?.text,
        m?.quoted?.message?.videoMessage?.caption,
        m?.quoted?.message?.imageMessage?.caption,
        m?.msg?.contextInfo?.quotedMessage?.conversation,
        m?.msg?.contextInfo?.quotedMessage?.extendedTextMessage?.text,
        m?.msg?.contextInfo?.quotedMessage?.videoMessage?.caption,
        m?.message?.extendedTextMessage?.contextInfo?.quotedMessage?.conversation,
        m?.message?.extendedTextMessage?.contextInfo?.quotedMessage?.extendedTextMessage?.text,
        extra?.quoted?.text,
        extra?.quoted?.message?.conversation,
        extra?.quoted?.message?.extendedTextMessage?.text
    ];

    for (const val of candidates) {
        if (typeof val === 'string' && val.trim().length > 0) {
            return val.trim();
        }
    }
    return '';
}

async function resolveNoWatermarkUrl(url) {
    const headers = {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
        'Accept': 'application/json, text/plain, */*'
    };

    // 1. Intento principal con TikWM
    try {
        const endpoint = `https://www.tikwm.com/api/?url=${encodeURIComponent(url)}&hd=1`;
        const res = await fetch(endpoint, { headers, signal: AbortSignal.timeout(20000) });
        if (res.ok) {
            const json = await res.json();
            const data = json && json.data;
            const rawVideo = data && (data.hdplay || data.play);
            if (json && json.code === 0 && rawVideo) {
                const videoUrl = rawVideo.startsWith('http')
                    ? rawVideo
                    : `https://www.tikwm.com${rawVideo}`;
                return {
                    videoUrl,
                    title: (data.title || 'Video de TikTok').trim(),
                    author: data.author?.nickname || data.author?.unique_id || 'Desconocido'
                };
            }
        }
    } catch (_) {
        // Continúa al siguiente método
    }

    // 2. Fallback con Lovetik
    const fbRes = await fetch('https://lovetik.com/api/ajax/search', {
        method: 'POST',
        headers: {
            ...headers,
            'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8'
        },
        body: new URLSearchParams({ query: url }).toString(),
        signal: AbortSignal.timeout(20000)
    });

    if (fbRes.ok) {
        const fbData = await fbRes.json();
        if (fbData && Array.isArray(fbData.links)) {
            const cleanLink = fbData.links.find(
                (item) =>
                    item &&
                    typeof item.a === 'string' &&
                    item.a.startsWith('http') &&
                    !String(item.t || '').toLowerCase().includes('watermark') &&
                    !String(item.t || '').toLowerCase().includes('mp3')
            );
            if (cleanLink) {
                return {
                    videoUrl: cleanLink.a,
                    title: (fbData.desc || 'Video de TikTok').trim(),
                    author: fbData.author || 'Desconocido'
                };
            }
        }
    }

    throw new Error('No se pudo obtener el enlace de video.');
}

module.exports = {
    command: ['tiktok', 'tt', 'ttdl'],
    help: ['tiktok <url>'],
    tags: ['downloader'],

    async run(sock, senderNumber, m, args, extra) {
        const jid = m.chat || m.key.remoteJid;

        const argText = Array.isArray(args) ? args.join(' ').trim() : '';
        const quotedText = extractQuotedText(m, extra);
        const combinedText = `${argText} ${quotedText}`.trim();

        const urlMatch = combinedText.match(/(https?:\/\/[^\s]+)/i);
        const url = urlMatch ? urlMatch[1].replace(/[>*)\]]+$/, '') : '';

        if (!url || !TIKTOK_REGEX.test(url)) {
            return await sock.sendMessage(jid, {
                text: `╭─❲ 𝕯𐊅ℜ𝖐-𝕭𝖔𝖙⍉ꤲ ❭─▰\n` +
                      `│ ⚠️ *Aviso de uso*\n` +
                      `│ Envía un enlace válido de TikTok\n` +
                      `│ o responde al enlace con *.tt*\n` +
                      `│\n` +
                      `│ 📌 *Ejemplo:*\n` +
                      `│ \`.tt https://vm.tiktok.com/XXXX/\`\n` +
                      `╰─────────────────▰\n` +
                      `${BOT_SIGNATURE}`
            }, { quoted: m });
        }

        const tmpDir = path.join(process.cwd(), 'tmp');
        if (!fs.existsSync(tmpDir)) {
            fs.mkdirSync(tmpDir, { recursive: true });
        }

        const baseName = `tt_${Date.now()}`;
        const rawPath = path.join(tmpDir, `${baseName}_raw.mp4`);
        const finalPath = path.join(tmpDir, `${baseName}.mp4`);

        try {
            await sock.sendMessage(jid, {
                text: `*_⏳ Descargando video de TikTok espera un momento..._*`
            }, { quoted: m });

            const info = await resolveNoWatermarkUrl(url);

            const videoRes = await fetch(info.videoUrl, {
                headers: {
                    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'
                },
                signal: AbortSignal.timeout(45000)
            });

            if (!videoRes.ok) {
                throw new Error(`Error al descargar el stream de video (HTTP ${videoRes.status}).`);
            }

            const buffer = Buffer.from(await videoRes.arrayBuffer());
            fs.writeFileSync(rawPath, buffer);

            // Normaliza con ffmpeg para máxima compatibilidad en WhatsApp
            const ffmpegCmd = `ffmpeg -y -i "${rawPath}" -c:v libx264 -preset veryfast -crf 24 -c:a aac -b:a 128k -movflags +faststart "${finalPath}"`;
            await execAsync(ffmpegCmd, { maxBuffer: 1024 * 1024 * 15 });

            const fileToSend = fs.existsSync(finalPath) ? finalPath : rawPath;

            const caption = `╭─❲ 𝕯𐊅ℜ𝖐-𝕭𝖔𝖙⍉ꤲ ❭─▰\n` +
                            `│ 🎬 *Plataforma:* TikTok\n` +
                            `│ 👤 *Autor:* ${info.author}\n` +
                            `│ 🔗 *Enlace:* ${url}\n` +
                            `╰─────────────────▰\n` +
                            `${BOT_SIGNATURE}`;

            await sock.sendMessage(jid, {
                video: { url: fileToSend },
                mimetype: 'video/mp4',
                caption
            }, { quoted: m });

            for (const f of [rawPath, finalPath]) {
                try {
                    if (fs.existsSync(f)) fs.unlinkSync(f);
                } catch (_) {}
            }
        } catch (e) {
            console.error('❌ Error en plugin tiktok:', e);

            for (const f of [rawPath, finalPath]) {
                try {
                    if (fs.existsSync(f)) fs.unlinkSync(f);
                } catch (_) {}
            }

            await sock.sendMessage(jid, {
                text: `*[❗] No se pudo descargar el video de TikTok. Verifica que el enlace sea público o intenta con otro video.*\n${BOT_SIGNATURE}`
            }, { quoted: m });
        }
    }
};
