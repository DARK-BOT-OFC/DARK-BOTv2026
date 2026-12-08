const fs = require('fs');
const path = require('path');
const { exec } = require('child_process');
const util = require('util');
const execAsync = util.promisify(exec);

const sigModule = require('../config/botSignature');
const BOT_SIGNATURE =
    (typeof sigModule === 'string' && sigModule) ||
    sigModule?.BOT_SIGNATURE ||
    sigModule?.default ||
    '> ༒𝕯𐊅ℜ𝖐-𝕭𝖔𝖙⍉ꤲ';

const FACEBOOK_REGEX = /https?:\/\/(?:www\.|m\.|web\.|fb\.watch\/)?(?:facebook\.com|fb\.watch)\/[^\s)>\]"']+/i;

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
        m?.msg?.contextInfo?.quotedMessage?.imageMessage?.caption,
        m?.message?.extendedTextMessage?.contextInfo?.quotedMessage?.conversation,
        m?.message?.extendedTextMessage?.contextInfo?.quotedMessage?.extendedTextMessage?.text,
        m?.message?.extendedTextMessage?.contextInfo?.quotedMessage?.videoMessage?.caption,
        m?.message?.extendedTextMessage?.contextInfo?.quotedMessage?.imageMessage?.caption,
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

function formatDuration(seconds) {
    if (!seconds || Number.isNaN(Number(seconds))) return 'N/A';
    const totalSec = Math.floor(Number(seconds));
    const min = Math.floor(totalSec / 60);
    const sec = totalSec % 60;
    return `${min}:${String(sec).padStart(2, '0')}`;
}

async function inspeccionarFacebook(url) {
    const safeUrl = String(url).replace(/"/g, '\\"');
    const cmd = `yt-dlp --dump-single-json --no-warnings "${safeUrl}"`;
    const { stdout } = await execAsync(cmd, { maxBuffer: 1024 * 1024 * 15 });
    return JSON.parse(stdout || '{}');
}

function extraerImagenesFacebook(data) {
    const urls = [];
    const entries = Array.isArray(data?.entries) && data.entries.length ? data.entries : [data];

    for (const entry of entries) {
        if (!entry || typeof entry !== 'object') continue;

        const hasVideoFormat =
            Array.isArray(entry.formats) &&
            entry.formats.some((f) => f && f.vcodec && f.vcodec !== 'none');

        if (!hasVideoFormat) {
            const thumbs = Array.isArray(entry.thumbnails) ? entry.thumbnails.filter((t) => t && t.url) : [];
            const bestThumb = thumbs.length ? thumbs[thumbs.length - 1].url : '';
            const candidates = [entry.url, bestThumb, entry.thumbnail].filter(
                (u) => typeof u === 'string' && /^https?:\/\//i.test(u)
            );
            for (const candidate of candidates) {
                if (!urls.includes(candidate)) {
                    urls.push(candidate);
                }
            }
        }
    }

    return urls;
}

module.exports = {
    command: ['fb', 'facebook', 'fbdl'],
    help: ['fb <enlace de facebook> (o responde al mensaje con el link)'],
    tags: ['downloader'],

    async run(sock, senderNumber, m, args, extra) {
        const jid = m.chat || m.key.remoteJid;

        const argText = Array.isArray(args) ? args.join(' ').trim() : '';
        const quotedText = extractQuotedText(m, extra);
        const combinedText = `${argText} ${quotedText} ${m?.text || ''}`.trim();

        const urlMatch = combinedText.match(FACEBOOK_REGEX);
        const url = urlMatch ? urlMatch[0].replace(/[>*)\]]+$/, '') : '';

        if (!url) {
            return await sock.sendMessage(jid, {
                text: `╭─❲ 𝕯𐊅ℜ𝖐-𝕭𝖔𝖙⍉ꤲ ❭─▰\n` +
                      `│ 📘 *Descargador Facebook*\n` +
                      `│ Envía el enlace de un video o foto\n` +
                      `│ público, o *responde* al mensaje\n` +
                      `│ que contiene el link con *.fb*\n` +
                      `│\n` +
                      `│ 📌 *Ejemplo:*\n` +
                      `│ \`.fb https://fb.watch/xxxxxx/\`\n` +
                      `╰─────────────────▰\n` +
                      `${BOT_SIGNATURE}`
            }, { quoted: m });
        }

        const tmpDir = path.join(process.cwd(), 'tmp');
        if (!fs.existsSync(tmpDir)) {
            fs.mkdirSync(tmpDir, { recursive: true });
        }

        const baseName = `fb_${Date.now()}`;
        const archivosCreados = [];

        try {
            await sock.sendMessage(jid, {
                text: `*_⏳ Procesando contenido de Facebook..._*`
            }, { quoted: m });

            let data = null;
            try {
                data = await inspeccionarFacebook(url);
            } catch (_) {
                data = null;
            }

            const title = data?.title || data?.fulltitle || 'Contenido de Facebook';
            const uploader = data?.uploader || data?.channel || 'Facebook';
            const duration = formatDuration(data?.duration);

            const hasVideoFormat =
                Array.isArray(data?.formats) &&
                data.formats.some((f) => f && f.vcodec && f.vcodec !== 'none');

            const imageUrls = extraerImagenesFacebook(data);

            // Si no hay formato de video pero sí hay imagen(es), descargar y enviar como foto
            if (!hasVideoFormat && imageUrls.length > 0) {
                let sentImages = 0;

                for (let i = 0; i < imageUrls.length; i++) {
                    const imgPath = path.join(tmpDir, `${baseName}_${i + 1}.jpg`);
                    archivosCreados.push(imgPath);

                    try {
                        const res = await fetch(imageUrls[i], { signal: AbortSignal.timeout(15000) });
                        if (!res.ok) continue;

                        const buf = Buffer.from(await res.arrayBuffer());
                        if (buf.length < 300) continue;
                        fs.writeFileSync(imgPath, buf);

                        const caption = imageUrls.length > 1
                            ? `╭─❲ 𝕯𐊅ℜ𝖐-𝕭𝖔𝖙⍉ꤲ ❭─▰\n` +
                              `│ 📘 *Imagen ${i + 1}/${imageUrls.length}*\n` +
                              (uploader && uploader !== 'Facebook' ? `│ 👤 *Autor:* ${uploader}\n` : '') +
                              `╰─────────────────▰\n` +
                              `${BOT_SIGNATURE}`
                            : `╭─❲ 𝕯𐊅ℜ𝖐-𝕭𝖔𝖙⍉ꤲ ❭─▰\n` +
                              `│ 📘 *Título:* ${title}\n` +
                              (uploader && uploader !== 'Facebook' ? `│ 👤 *Autor:* ${uploader}\n` : '') +
                              `╰─────────────────▰\n` +
                              `${BOT_SIGNATURE}`;

                        await sock.sendMessage(jid, {
                            image: { url: imgPath },
                            caption
                        }, { quoted: m });

                        sentImages++;
                    } catch (_) {
                        // Continúa con la siguiente imagen candidata
                    }
                }

                if (sentImages > 0) {
                    return;
                }
            }

            // Descarga y re-codificación de video con yt-dlp + ffmpeg
            const rawVideoPath = path.join(tmpDir, `${baseName}_raw.mp4`);
            const finalVideoPath = path.join(tmpDir, `${baseName}.mp4`);
            archivosCreados.push(rawVideoPath, finalVideoPath);

            const safeUrl = String(url).replace(/"/g, '\\"');
            const cmd = `yt-dlp --no-warnings -f "bv*[ext=mp4]+ba[ext=m4a]/b[ext=mp4]/b" --merge-output-format mp4 -o "${rawVideoPath}" "${safeUrl}" && ffmpeg -y -i "${rawVideoPath}" -c:v libx264 -preset veryfast -crf 24 -c:a aac -b:a 128k -movflags +faststart "${finalVideoPath}"`;

            await execAsync(cmd, { maxBuffer: 1024 * 1024 * 15 });

            if (fs.existsSync(rawVideoPath)) {
                try { fs.unlinkSync(rawVideoPath); } catch (_) {}
            }

            let fileToSend = '';
            if (fs.existsSync(finalVideoPath)) {
                fileToSend = finalVideoPath;
            } else {
                const files = fs.readdirSync(tmpDir);
                const found = files.find((f) => f.startsWith(baseName) && !f.endsWith('_raw.mp4') && f.endsWith('.mp4'));
                if (found) {
                    fileToSend = path.join(tmpDir, found);
                    archivosCreados.push(fileToSend);
                }
            }

            if (!fileToSend || !fs.existsSync(fileToSend)) {
                throw new Error('No se pudo generar el archivo de Facebook.');
            }

            const caption = `╭─❲ 𝕯𐊅ℜ𝖐-𝕭𝖔𝖙⍉ꤲ ❭─▰\n` +
                            `│ 📘 *Título:* ${title}\n` +
                            (uploader && uploader !== 'Facebook' ? `│ 👤 *Autor:* ${uploader}\n` : '') +
                            (duration && duration !== 'N/A' ? `│ ⏱️ *Duración:* ${duration}\n` : '') +
                            `╰─────────────────▰\n` +
                            `${BOT_SIGNATURE}`;

            await sock.sendMessage(jid, {
                video: { url: fileToSend },
                mimetype: 'video/mp4',
                caption
            }, { quoted: m });
        } catch (e) {
            console.error('❌ Error en plugin fb:', e);
            await sock.sendMessage(jid, {
                text: `*[❗] No se pudo descargar el contenido de Facebook. Verifica que el enlace sea público.*\n${BOT_SIGNATURE}`
            }, { quoted: m });
        } finally {
            for (const p of archivosCreados) {
                try {
                    if (fs.existsSync(p)) fs.unlinkSync(p);
                } catch (_) {}
            }
        }
    }
};
