const fs = require('fs');
const path = require('path');
const { exec } = require('child_process');
const util = require('util');
const execAsync = util.promisify(exec);

const PINTEREST_REGEX = /^(https?:\/\/)?([a-z0-9-]+\.)?(pinterest\.[a-z.]+|pin\.it)\/.+/i;
const BOT_SIGNATURE = '> ༒𝕯𐊅ℜ𝖐-𝕭𝖔𝖙⍉ꤲ';
const MAX_MEDIA_BYTES = 25 * 1024 * 1024; // 25 MB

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

function cleanupFiles(files = []) {
    for (const file of files) {
        try {
            if (file && fs.existsSync(file)) {
                fs.unlinkSync(file);
            }
        } catch (_) {}
    }
}

async function resolvePinterestLinkMedia(url) {
    const headers = {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36'
    };

    try {
        const safeUrl = url.replace(/"/g, '\\"');
        const { stdout } = await execAsync(`yt-dlp --dump-single-json --no-warnings "${safeUrl}"`, {
            maxBuffer: 1024 * 1024 * 10,
            timeout: 45000
        });
        const info = JSON.parse(stdout);
        const mediaUrl = info?.url || (Array.isArray(info?.formats) ? info.formats.slice(-1)[0]?.url : '');
        if (mediaUrl) {
            return {
                type: 'video',
                mediaUrl,
                title: (info.title || 'Pin de Pinterest').trim()
            };
        }
    } catch (_) {}

    const pageRes = await fetch(url, { headers, redirect: 'follow', signal: AbortSignal.timeout(20000) });
    const html = await pageRes.text();

    const mp4Match = html.match(/https?:\/\/v1\.pinimg\.com\/videos\/[^\s"']+\.mp4/i);
    if (mp4Match) {
        return {
            type: 'video',
            mediaUrl: mp4Match[0].replace(/\\u002F/g, '/'),
            title: 'Video de Pinterest'
        };
    }

    const ogImageMatch =
        html.match(/<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)["']/i) ||
        html.match(/<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:image["']/i);

    const imgMatch =
        (ogImageMatch && ogImageMatch[1]) ||
        (html.match(/https?:\/\/i\.pinimg\.com\/(?:originals|736x|564x)\/[^\s"']+\.(?:jpg|jpeg|png|webp)/i) || [])[0];

    if (!imgMatch) {
        throw new Error('No se pudo extraer contenido de ese enlace de Pinterest.');
    }

    return {
        type: 'image',
        mediaUrl: imgMatch.replace(/&amp;/g, '&').replace(/\\u002F/g, '/'),
        title: 'Imagen de Pinterest'
    };
}

module.exports = {
    command: ['pin', 'pinterest'],
    help: ['pin <enlace de Pinterest>'],
    tags: ['downloader'],

    async run(sock, senderNumber, m, args, extra) {
        const jid = m.chat || m.key.remoteJid;
        const argText = Array.isArray(args) ? args.join(' ').trim() : '';
        const quotedText = extractQuotedText(m, extra);
        const combinedText = `${argText} ${quotedText}`.trim();

        const urlMatch = combinedText.match(/(https?:\/\/[^\s]+)/i);
        const url = urlMatch ? urlMatch[1].replace(/[>*)\]]+$/, '') : '';

        if (!url || !PINTEREST_REGEX.test(url)) {
            return await sock.sendMessage(jid, {
                text: `╭─❲ 𝕯𐊅ℜ𝖐-𝕭𝖔𝖙⍉ꤲ ❭─▰\n` +
                      `│ 📌 *Pinterest Downloader*\n` +
                      `│ • Envía *.pin <enlace>*\n` +
                      `│ • O responde a un enlace con *.pin*\n` +
                      `╰─────────────────▰\n` +
                      `${BOT_SIGNATURE}`
            }, { quoted: m });
        }

        const tmpDir = path.join(process.cwd(), 'tmp');
        if (!fs.existsSync(tmpDir)) {
            fs.mkdirSync(tmpDir, { recursive: true });
        }

        const baseName = `pin_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
        const rawVideoPath = path.join(tmpDir, `${baseName}_raw.mp4`);
        const finalVideoPath = path.join(tmpDir, `${baseName}.mp4`);
        const imgPath = path.join(tmpDir, `${baseName}.jpg`);
        const tempFiles = [rawVideoPath, finalVideoPath, imgPath];

        try {
            await sock.sendMessage(jid, {
                text: `*_⏳ Descargando contenido de Pinterest..._*`
            }, { quoted: m });

            const media = await resolvePinterestLinkMedia(url);

            if (media.type === 'video') {
                const videoRes = await fetch(media.mediaUrl, {
                    headers: {
                        'User-Agent': 'Mozilla/5.0',
                        'Referer': 'https://www.pinterest.com/'
                    },
                    signal: AbortSignal.timeout(45000)
                });
                if (!videoRes.ok) {
                    throw new Error(`Error descargando video (HTTP ${videoRes.status}).`);
                }

                const videoBuffer = Buffer.from(await videoRes.arrayBuffer());
                if (!videoBuffer.length || videoBuffer.length > MAX_MEDIA_BYTES) {
                    throw new Error('Video vacío o demasiado grande.');
                }
                fs.writeFileSync(rawVideoPath, videoBuffer);

                let fileToSend = rawVideoPath;
                try {
                    const ffmpegCmd = `ffmpeg -y -i "${rawVideoPath}" -c:v libx264 -preset veryfast -crf 24 -c:a aac -b:a 128k -movflags +faststart "${finalVideoPath}"`;
                    await execAsync(ffmpegCmd, { maxBuffer: 1024 * 1024 * 15, timeout: 60000 });
                    if (fs.existsSync(finalVideoPath) && fs.statSync(finalVideoPath).size > 0) {
                        fileToSend = finalVideoPath;
                    }
                } catch (_) {
                    cleanupFiles([finalVideoPath]);
                }

                await sock.sendMessage(jid, {
                    video: { url: fileToSend },
                    mimetype: 'video/mp4',
                    caption: `╭─❲ 𝕯𐊅ℜ𝖐-𝕭𝖔𝖙⍉ꤲ ❭─▰\n│ 📌 *Fuente:* Pinterest\n│ 🎬 *Tipo:* Video\n│ 🔗 *Enlace:* ${url}\n╰─────────────────▰\n${BOT_SIGNATURE}`
                }, { quoted: m });
            } else {
                const imgRes = await fetch(media.mediaUrl, {
                    headers: {
                        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
                        'Referer': 'https://www.pinterest.com/'
                    },
                    signal: AbortSignal.timeout(30000)
                });
                if (!imgRes.ok) {
                    throw new Error(`Error descargando imagen (HTTP ${imgRes.status}).`);
                }

                const imgBuffer = Buffer.from(await imgRes.arrayBuffer());
                if (!imgBuffer.length || imgBuffer.length > MAX_MEDIA_BYTES) {
                    throw new Error('Imagen vacía o demasiado grande.');
                }
                fs.writeFileSync(imgPath, imgBuffer);

                await sock.sendMessage(jid, {
                    image: { url: imgPath },
                    caption: `╭─❲ 𝕯𐊅ℜ𝖐-𝕭𝖔𝖙⍉ꤲ ❭─▰\n│ 📌 *Fuente:* Pinterest\n│ 🖼️ *Tipo:* Imagen\n│ 🔗 *Enlace:* ${url}\n╰─────────────────▰\n${BOT_SIGNATURE}`
                }, { quoted: m });
            }

            cleanupFiles(tempFiles);
        } catch (e) {
            console.error('❌ Error en plugin pin:', e);
            cleanupFiles(tempFiles);

            await sock.sendMessage(jid, {
                text: `*[❗] No se pudo descargar el enlace de Pinterest.*\n${BOT_SIGNATURE}`
            }, { quoted: m });
        }
    }
};
