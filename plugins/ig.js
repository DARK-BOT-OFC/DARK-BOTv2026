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

const INSTAGRAM_REGEX = /https?:\/\/(?:www\.)?(?:m\.)?instagram\.com\/(?:p|reel|reels|tv|share(?:\/reel|\/p)?)\/[^\s)>\]"']+/i;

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

async function inspeccionarInstagram(url) {
    const safeUrl = String(url).replace(/"/g, '\\"');
    const cmd = `yt-dlp --dump-single-json --no-warnings "${safeUrl}"`;
    const { stdout } = await execAsync(cmd, { maxBuffer: 1024 * 1024 * 15 });
    return JSON.parse(stdout || '{}');
}

function extraerItemsMedia(data) {
    const items = [];
    const entries = Array.isArray(data?.entries) && data.entries.length ? data.entries : [data];

    for (const entry of entries) {
        if (!entry || typeof entry !== 'object') continue;

        const hasVideoFormat =
            Array.isArray(entry.formats) &&
            entry.formats.some((f) => f && f.vcodec && f.vcodec !== 'none');

        const ext = String(entry.ext || '').toLowerCase();
        const isVideo = Boolean(entry.is_video) || hasVideoFormat || ['mp4', 'webm', 'mov', 'm4v'].includes(ext);

        if (isVideo) {
            items.push({
                type: 'video',
                title: entry.title || data.title || 'Reel / Video de Instagram',
                uploader: entry.uploader || entry.channel || data.uploader || 'Instagram',
                url: entry.webpage_url || entry.url || ''
            });
        } else {
            const thumbs = Array.isArray(entry.thumbnails) ? entry.thumbnails.filter((t) => t && t.url) : [];
            const bestThumb = thumbs.length ? thumbs[thumbs.length - 1].url : (entry.thumbnail || '');
            const directImg = /^https?:\/\//i.test(String(entry.url || '')) && !isVideo ? entry.url : '';
            const imgUrl = directImg || bestThumb;

            if (imgUrl) {
                items.push({
                    type: 'image',
                    url: imgUrl,
                    title: entry.title || data.title || 'Imagen de Instagram',
                    uploader: entry.uploader || entry.channel || data.uploader || 'Instagram'
                });
            }
        }
    }

    return items;
}

module.exports = {
    command: ['ig', 'instagram', 'igdl'],
    help: ['ig <enlace de instagram> (o responde al mensaje con el link)'],
    tags: ['downloader'],

    async run(sock, senderNumber, m, args, extra) {
        const jid = m.chat || m.key.remoteJid;
        const argText = Array.isArray(args) ? args.join(' ').trim() : '';
        const quotedText = extractQuotedText(m, extra);
        const combinedText = `${argText} ${quotedText} ${m?.text || ''}`.trim();

        const urlMatch = combinedText.match(INSTAGRAM_REGEX);
        const url = urlMatch ? urlMatch[0].replace(/[>*)\]]+$/, '') : '';

        if (!url) {
            return await sock.sendMessage(jid, {
                text: `╭─❲ 𝕯𐊅ℜ𝖐-𝕭𝖔𝖙⍉ꤲ ❭─▰\n` +
                      `│ 📸 *Descargador Instagram*\n` +
                      `│ Envía el enlace de un post, reel\n` +
                      `│ o imagen, o *responde* al mensaje\n` +
                      `│ que contiene el link con *.ig*\n` +
                      `│\n` +
                      `│ 📌 *Ejemplo:*\n` +
                      `│ \`.ig https://www.instagram.com/reel/xxxx/\`\n` +
                      `╰─────────────────▰\n` +
                      `${BOT_SIGNATURE}`
            }, { quoted: m });
        }

        const tmpDir = path.join(process.cwd(), 'tmp');
        if (!fs.existsSync(tmpDir)) {
            fs.mkdirSync(tmpDir, { recursive: true });
        }

        const baseName = `ig_${Date.now()}`;
        const archivosCreados = [];

        try {
            await sock.sendMessage(jid, {
                text: `*_⏳ Procesando contenido de Instagram..._*`
            }, { quoted: m });

            const data = await inspeccionarInstagram(url);
            const items = extraerItemsMedia(data);

            const title = data?.title || data?.fulltitle || 'Publicación de Instagram';
            const uploader = data?.uploader || data?.channel || 'Instagram';

            const imageItems = items.filter((it) => it.type === 'image');
            const hasVideo = items.some((it) => it.type === 'video');

            // Si hay imágenes (foto única o carrusel sin video)
            if (!hasVideo && imageItems.length > 0) {
                for (let i = 0; i < imageItems.length; i++) {
                    const imgItem = imageItems[i];
                    const imgPath = path.join(tmpDir, `${baseName}_${i + 1}.jpg`);
                    archivosCreados.push(imgPath);

                    const res = await fetch(imgItem.url, { signal: AbortSignal.timeout(15000) });
                    if (!res.ok) continue;

                    const buf = Buffer.from(await res.arrayBuffer());
                    if (buf.length < 200) continue;
                    fs.writeFileSync(imgPath, buf);

                    const caption = imageItems.length > 1
                        ? `╭─❲ 𝕯𐊅ℜ𝖐-𝕭𝖔𝖙⍉ꤲ ❭─▰\n` +
                          `│ 📸 *Imagen ${i + 1}/${imageItems.length}*\n` +
                          (uploader && uploader !== 'Instagram' ? `│ 👤 *Autor:* ${uploader}\n` : '') +
                          `╰─────────────────▰\n` +
                          `${BOT_SIGNATURE}`
                        : `╭─❲ 𝕯𐊅ℜ𝖐-𝕭𝖔𝖙⍉ꤲ ❭─▰\n` +
                          `│ 📸 *Título:* ${title}\n` +
                          (uploader && uploader !== 'Instagram' ? `│ 👤 *Autor:* ${uploader}\n` : '') +
                          `╰─────────────────▰\n` +
                          `${BOT_SIGNATURE}`;

                    await sock.sendMessage(jid, {
                        image: { url: imgPath },
                        caption
                    }, { quoted: m });
                }

                if (archivosCreados.some((p) => fs.existsSync(p))) {
                    return;
                }
            }

            // Descarga y re-codificación de video / reel con yt-dlp + ffmpeg
            const rawVideoPath = path.join(tmpDir, `${baseName}_raw.mp4`);
            const finalVideoPath = path.join(tmpDir, `${baseName}.mp4`);
            archivosCreados.push(rawVideoPath, finalVideoPath);

            const safeUrl = String(url).replace(/"/g, '\\"');
            const cmd = `yt-dlp --no-warnings -f "bv*[vcodec^=avc1][ext=mp4]+ba[ext=m4a]/bv*[ext=mp4]+ba[ext=m4a]/b[ext=mp4]/b" --merge-output-format mp4 -o "${rawVideoPath}" "${safeUrl}" && ffmpeg -y -i "${rawVideoPath}" -c:v libx264 -preset veryfast -crf 24 -c:a aac -b:a 128k -movflags +faststart "${finalVideoPath}"`;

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
                throw new Error('No se pudo generar el archivo de Instagram.');
            }

            const caption = `╭─❲ 𝕯𐊅ℜ𝖐-𝕭𝖔𝖙⍉ꤲ ❭─▰\n` +
                            `│ 📸 *Título:* ${title}\n` +
                            (uploader && uploader !== 'Instagram' ? `│ 👤 *Autor:* ${uploader}\n` : '') +
                            `╰─────────────────▰\n` +
                            `${BOT_SIGNATURE}`;

            await sock.sendMessage(jid, {
                video: { url: fileToSend },
                mimetype: 'video/mp4',
                caption
            }, { quoted: m });
        } catch (e) {
            console.error('❌ Error en plugin ig:', e);
            await sock.sendMessage(jid, {
                text: `*[❗] No se pudo descargar el contenido de Instagram. Verifica que el enlace sea público.*\n${BOT_SIGNATURE}`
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