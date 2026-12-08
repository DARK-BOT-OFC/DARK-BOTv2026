const fs = require('fs');
const path = require('path');
const { exec } = require('child_process');
const util = require('util');
const execAsync = util.promisify(exec);

const BOT_SIGNATURE = '> ༒𝕯𐊅ℜ𝖐-𝕭𝖔𝖙⍉ꤲ';

global.db = global.db || { data: { users: {} } };
global.playCache = global.playCache || {};

function formatDuration(seconds) {
    if (!seconds || Number.isNaN(Number(seconds))) return 'N/A';
    const totalSec = Math.floor(Number(seconds));
    const min = Math.floor(totalSec / 60);
    const sec = totalSec % 60;
    return `${min}:${String(sec).padStart(2, '0')}`;
}

function formatUploadDate(rawDate) {
    if (!rawDate) return 'N/A';
    const str = String(rawDate).trim();
    if (/^\d{8}$/.test(str)) {
        return `${str.slice(0, 4)}-${str.slice(4, 6)}-${str.slice(6, 8)}`;
    }
    return str;
}

async function buscarYouTube(query) {
    const safeQuery = String(query).replace(/"/g, '\\"');
    const cmd = `yt-dlp --dump-single-json --no-warnings --flat-playlist "ytsearch5:${safeQuery}"`;
    const { stdout } = await execAsync(cmd, { maxBuffer: 1024 * 1024 * 10 });
    const parsed = JSON.parse(stdout);
    const entries = Array.isArray(parsed?.entries) ? parsed.entries : [];

    return entries
        .filter((item) => item && (item.id || item.url))
        .map((item) => {
            const videoId = item.id || '';
            const videoUrl = item.webpage_url || item.url || `https://www.youtube.com/watch?v=${videoId}`;
            const thumbs = Array.isArray(item.thumbnails) ? item.thumbnails : [];
            const thumbnail = thumbs.length ? thumbs[thumbs.length - 1].url : (item.thumbnail || '');
            return {
                videoId,
                title: item.title || 'Sin título',
                channel: item.channel || item.uploader || 'Desconocido',
                duration: formatDuration(item.duration),
                releaseDate: formatUploadDate(item.upload_date),
                url: videoUrl,
                thumbnail
            };
        });
}

module.exports = {
    command: ['play', 'play1', 'play2', 'play.1', 'play.2'],
    help: ['play <canción>', 'play1', 'play2'],
    tags: ['downloader'],

    async run(sock, senderNumber, m, args, extra) {
        const jid = m.chat || m.key.remoteJid;

        const text = Array.isArray(args) ? args.join(' ').trim() : '';
        const fullText = String(
            m?.text ||
            m?.body ||
            m?.message?.conversation ||
            m?.message?.extendedTextMessage?.text ||
            text ||
            ''
        ).trim();

        const isPlay1 = /(?:^|\s|\.)play\.?1(?:\s|$)/i.test(fullText);
        const isPlay2 = /(?:^|\s|\.)play\.?2(?:\s|$)/i.test(fullText);

        const tmpDir = path.join(process.cwd(), 'tmp');
        if (!fs.existsSync(tmpDir)) {
            fs.mkdirSync(tmpDir, { recursive: true });
        }

        try {
            // PASO B: Descarga local robusta para audio y video
            if (isPlay1 || isPlay2) {
                const cached = global.playCache[jid];
                if (!cached) {
                    return await sock.sendMessage(jid, {
                        text: `╭─❲ 𝕯𐊅ℜ𝖐-𝕭𝖔𝖙⍉ꤲ ❭─▰\n` +
                              `│ ⚠️ *Sin búsqueda activa*\n` +
                              `│ Primero busca con *.play <canción>*\n` +
                              `╰─────────────────▰\n` +
                              `${BOT_SIGNATURE}`
                    }, { quoted: m });
                }

                const isVideo = isPlay2;
                await sock.sendMessage(jid, {
                    text: `*_⏳ Descargando y preparando ${isVideo ? 'video' : 'audio'} de "${cached.title}"..._*`
                }, { quoted: m });

                const safeUrl = String(cached.url).replace(/"/g, '\\"');
                const outputFileName = `media_${Date.now()}`;
                const outputPath = path.join(tmpDir, outputFileName);

                let command = '';
                if (isVideo) {
                    const rawVideoPath = `${outputPath}_raw.mp4`;
                    const finalVideoPath = `${outputPath}.mp4`;
                    command = `yt-dlp --no-warnings -f "bv*[vcodec^=avc1][ext=mp4]+ba[ext=m4a]/bv*[ext=mp4]+ba[ext=m4a]/b[ext=mp4]/b" --merge-output-format mp4 -o "${rawVideoPath}" "${safeUrl}" && ffmpeg -y -i "${rawVideoPath}" -c:v libx264 -preset veryfast -crf 24 -c:a aac -b:a 128k -movflags +faststart "${finalVideoPath}"`;
                } else {
                    command = `yt-dlp --no-warnings -x --audio-format m4a --audio-quality 0 -o "${outputPath}.%(ext)s" "${safeUrl}"`;
                }

                await execAsync(command, { maxBuffer: 1024 * 1024 * 15 });

                const rawCleanup = path.join(tmpDir, `${outputFileName}_raw.mp4`);
                if (fs.existsSync(rawCleanup)) {
                    try { fs.unlinkSync(rawCleanup); } catch (_) {}
                }

                let finalFile = '';
                if (isVideo) {
                    if (fs.existsSync(`${outputPath}.mp4`)) {
                        finalFile = `${outputPath}.mp4`;
                    } else {
                        const files = fs.readdirSync(tmpDir);
                        const found = files.find((f) => f.startsWith(outputFileName) && !f.endsWith('_raw.mp4') && f.endsWith('.mp4'));
                        if (found) finalFile = path.join(tmpDir, found);
                    }
                } else {
                    if (fs.existsSync(`${outputPath}.m4a`)) {
                        finalFile = `${outputPath}.m4a`;
                    } else if (fs.existsSync(`${outputPath}.mp3`)) {
                        finalFile = `${outputPath}.mp3`;
                    } else {
                        const files = fs.readdirSync(tmpDir);
                        const found = files.find((f) => f.startsWith(outputFileName));
                        if (found) finalFile = path.join(tmpDir, found);
                    }
                }

                if (!finalFile || !fs.existsSync(finalFile)) {
                    throw new Error('No se pudo generar el archivo multimedia localmente.');
                }

                if (isVideo) {
                    const caption = `╭─❲ 𝕯𐊅ℜ𝖐-𝕭𝖔𝖙⍉ꤲ ❭─▰\n` +
                                    `│ 🎬 *Canción:* ${cached.title}\n` +
                                    (cached.channel && cached.channel !== 'Desconocido' ? `│ 👤 *Canal:* ${cached.channel}\n` : '') +
                                    (cached.duration && cached.duration !== 'N/A' ? `│ ⏱️ *Duración:* ${cached.duration}\n` : '') +
                                    `╰─────────────────▰\n` +
                                    `${BOT_SIGNATURE}`;

                    await sock.sendMessage(jid, {
                        video: { url: finalFile },
                        mimetype: 'video/mp4',
                        caption
                    }, { quoted: m });
                } else {
                    await sock.sendMessage(jid, {
                        audio: { url: finalFile },
                        mimetype: 'audio/mp4',
                        ptt: false,
                        fileName: `${cached.title}.m4a`
                    }, { quoted: m });

                    await sock.sendMessage(jid, {
                        text: `╭─❲ 𝕯𐊅ℜ𝖐-𝕭𝖔𝖙⍉ꤲ ❭─▰\n` +
                              `│ 🎵 *Canción:* ${cached.title}\n` +
                              (cached.channel && cached.channel !== 'Desconocido' ? `│ 👤 *Canal:* ${cached.channel}\n` : '') +
                              (cached.duration && cached.duration !== 'N/A' ? `│ ⏱️ *Duración:* ${cached.duration}\n` : '') +
                              `╰─────────────────▰\n` +
                              `${BOT_SIGNATURE}`
                    }, { quoted: m });
                }

                // Limpieza de archivos temporales
                try {
                    if (fs.existsSync(finalFile)) fs.unlinkSync(finalFile);
                } catch (_) {}

                delete global.playCache[jid];
                return;
            }

            // PASO A: Búsqueda local con yt-dlp
            if (!text) {
                return await sock.sendMessage(jid, {
                    text: `╭─❲ 𝕯𐊅ℜ𝖐-𝕭𝖔𝖙⍉ꤲ ❭─▰\n` +
                          `│ 🎵 *Buscador YouTube*\n` +
                          `│ Escribe el nombre de la canción\n` +
                          `│\n` +
                          `│ 📌 *Ejemplo:*\n` +
                          `│ \`.play canserbero maquiavélico\`\n` +
                          `╰─────────────────▰\n` +
                          `${BOT_SIGNATURE}`
                }, { quoted: m });
            }

            await sock.sendMessage(jid, {
                text: `*_⏳ Buscando en YouTube..._*`
            }, { quoted: m });

            const videos = await buscarYouTube(text);

            if (!videos || videos.length === 0) {
                return await sock.sendMessage(jid, {
                    text: `*[❗] No se encontró ningún resultado para "${text}".*\n${BOT_SIGNATURE}`
                }, { quoted: m });
            }

            const first = videos[0];
            const videoUrl = first.url;
            const title = first.title;
            const thumbnail = first.thumbnail || first.image || '';

            global.playCache[jid] = {
                url: videoUrl,
                title,
                channel: first.channel,
                duration: first.duration
            };

            const caption = `╭─❲ 𝕯𐊅ℜ𝖐-𝕭𝖔𝖙⍉ꤲ ❭─▰\n` +
                            `│ 🎵 *Canción:* ${title}\n` +
                            `│ 👤 *Canal:* ${first.channel}\n` +
                            `│ ⏱️ *Duración:* ${first.duration}\n` +
                            (first.releaseDate && first.releaseDate !== 'N/A' ? `│ 📅 *Fecha:* ${first.releaseDate}\n` : '') +
                            (videoUrl ? `│ 🔗 *Enlace:* ${videoUrl}\n` : '') +
                            `╰─────────────────▰\n\n` +
                            `*¿Qué deseas descargarlo?*\n` +
                            `📌 Envía *.play1* para descargar *Audio*\n` +
                            `📌 Envía *.play2* para descargar *Video*\n` +
                            `${BOT_SIGNATURE}`;

            let tempFilePath = null;

            if (thumbnail) {
                try {
                    const imgRes = await fetch(thumbnail, { signal: AbortSignal.timeout(15000) });
                    if (imgRes.ok) {
                        const buffer = Buffer.from(await imgRes.arrayBuffer());
                        tempFilePath = path.join(tmpDir, `thumb_${Date.now()}.jpg`);
                        fs.writeFileSync(tempFilePath, buffer);

                        await sock.sendMessage(jid, {
                            image: { url: tempFilePath },
                            caption
                        }, { quoted: m });
                    } else {
                        await sock.sendMessage(jid, { text: caption }, { quoted: m });
                    }
                } catch (_) {
                    await sock.sendMessage(jid, { text: caption }, { quoted: m });
                } finally {
                    if (tempFilePath && fs.existsSync(tempFilePath)) {
                        try { fs.unlinkSync(tempFilePath); } catch (_) {}
                    }
                }
            } else {
                await sock.sendMessage(jid, { text: caption }, { quoted: m });
            }

        } catch (e) {
            console.error('❌ Error en plugin play:', e);
            await sock.sendMessage(jid, {
                text: `*[❗] Ocurrió un error al procesar la solicitud. Revisa la consola.*\n${BOT_SIGNATURE}`
            }, { quoted: m });
        }
    }
};
