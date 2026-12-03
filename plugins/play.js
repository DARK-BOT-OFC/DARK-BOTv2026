const fs = require('fs');
const path = require('path');
const { exec } = require('child_process');
const util = require('util');
const execAsync = util.promisify(exec);

global.db = global.db || { data: { users: {} } };
global.playCache = global.playCache || {};

async function buscarYouTube(query) {
    const safeQuery = query.replace(/"/g, '\\"');
    const cmd = `yt-dlp --dump-single-json --no-warnings --flat-playlist "ytsearch5:${safeQuery}"`;
    const { stdout } = await execAsync(cmd, { maxBuffer: 1024 * 1024 * 10 });
    const parsed = JSON.parse(stdout);
    const entries = Array.isArray(parsed?.entries) ? parsed.entries : [];

    return entries
        .filter(item => item && (item.id || item.url))
        .map(item => {
            const videoId = item.id || '';
            const videoUrl = item.webpage_url || item.url || `https://www.youtube.com/watch?v=${videoId}`;
            const thumbs = Array.isArray(item.thumbnails) ? item.thumbnails : [];
            const thumbnail = thumbs.length ? thumbs[thumbs.length - 1].url : (item.thumbnail || '');
            return {
                videoId,
                title: item.title || 'Sin título',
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
        
        let text = args.join(' ');
        const fullText = m.text || '';
        
        const isPlay1 = fullText.includes('play1') || fullText.includes('play.1');
        const isPlay2 = fullText.includes('play2') || fullText.includes('play.2');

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
                        text: `*[❗] No hay ninguna búsqueda previa activa. Usa primero .play <nombre>*` 
                    }, { quoted: m });
                }

                const isVideo = isPlay2;
                await sock.sendMessage(jid, { text: `*_⏳ Descargando y preparando archivo..._*` }, { quoted: m });

                const outputFileName = `media_${Date.now()}`;
                const outputPath = path.join(tmpDir, outputFileName);

                let command = '';
                if (isVideo) {
                    const rawVideoPath = `${outputPath}_raw.mp4`;
                    const finalVideoPath = `${outputPath}.mp4`;
                    command = `yt-dlp -f "bv*[vcodec^=avc1][ext=mp4]+ba[ext=m4a]/bv*[ext=mp4]+ba[ext=m4a]/b[ext=mp4]/b" --merge-output-format mp4 -o "${rawVideoPath}" "${cached.url}" && ffmpeg -y -i "${rawVideoPath}" -c:v libx264 -preset veryfast -crf 24 -c:a aac -b:a 128k -movflags +faststart "${finalVideoPath}"`;
                } else {
                    command = `yt-dlp -x --audio-format m4a --audio-quality 0 -o "${outputPath}.%(ext)s" "${cached.url}"`;
                }

                await execAsync(command);

                const rawCleanup = path.join(tmpDir, `${outputFileName}_raw.mp4`);
                if (fs.existsSync(rawCleanup)) {
                    try { fs.unlinkSync(rawCleanup); } catch (err) {}
                }

                let finalFile = '';
                if (isVideo) {
                    if (fs.existsSync(`${outputPath}.mp4`)) {
                        finalFile = `${outputPath}.mp4`;
                    } else {
                        const files = fs.readdirSync(tmpDir);
                        const found = files.find(f => f.startsWith(outputFileName) && !f.endsWith('_raw.mp4') && f.endsWith('.mp4'));
                        if (found) finalFile = path.join(tmpDir, found);
                    }
                } else {
                    if (fs.existsSync(`${outputPath}.m4a`)) {
                        finalFile = `${outputPath}.m4a`;
                    } else if (fs.existsSync(`${outputPath}.mp3`)) {
                        finalFile = `${outputPath}.mp3`;
                    } else {
                        const files = fs.readdirSync(tmpDir);
                        const found = files.find(f => f.startsWith(outputFileName));
                        if (found) finalFile = path.join(tmpDir, found);
                    }
                }

                if (!finalFile || !fs.existsSync(finalFile)) {
                    throw new Error("No se pudo generar el archivo multimedia localmente.");
                }

                if (isVideo) {
                    await sock.sendMessage(jid, { 
                        video: { url: finalFile }, 
                        caption: `🎵 *${cached.title}*\n𝕯𐊅𐊅ℜ𝖐-𝕭𝖔𝖙⍉ꤲ` 
                    }, { quoted: m });
                } else {
                    await sock.sendMessage(jid, { 
                        audio: { url: finalFile }, 
                        mimetype: 'audio/mp4',
                        ptt: false,
                        fileName: `${cached.title}.m4a`
                    }, { quoted: m });
                }

                // Limpieza de archivos temporales
                try {
                    if (fs.existsSync(finalFile)) fs.unlinkSync(finalFile);
                } catch (err) {}

                delete global.playCache[jid];
                return;
            }

            // PASO A: Búsqueda local con yt-dlp
            if (!text) {
                return await sock.sendMessage(jid, { 
                    text: `[❗𝐈𝐍𝐅𝐎❗] Por favor, ingresa el texto a buscar.\n\n*Ejemplo:* \`.play canserbero maquiavélico\`` 
                }, { quoted: m });
            }

            await sock.sendMessage(jid, { text: `*_⏳ Buscando en YouTube..._*` }, { quoted: m });

            const videos = await buscarYouTube(text);

            if (!videos || videos.length === 0) {
                return await sock.sendMessage(jid, { 
                    text: `*[❗] No se encontró ningún resultado para "${text}".*` 
                }, { quoted: m });
            }

            const first = videos[0];
            const videoUrl = first.url;
            const title = first.title;
            const thumbnail = first.thumbnail || first.image || '';

            global.playCache[jid] = { url: videoUrl, title };

            const caption = `╭─❲ 𝕯𐊅𐊅ℜ𝖐-𝕭𝖔𝖙⍉ꤲ ❭─▰\n` +
                            `│ 🎵 *Título:* ${title}\n` +
                            `│ 🔗 *Enlace:* ${videoUrl}\n` +
                            `╰─────────────────▰\n\n` +
                            `*¿Cómo deseas descargarlo?*\n` +
                            `📌 Envía *\.play1* para audio con reproductor\n` +
                            `📌 Envía *\.play2* para video (MP4)`;

            let tempFilePath = null;

            if (thumbnail) {
                try {
                    const imgRes = await fetch(thumbnail);
                    const buffer = Buffer.from(await imgRes.arrayBuffer());
                    tempFilePath = path.join(tmpDir, `thumb_${Date.now()}.jpg`);
                    fs.writeFileSync(tempFilePath, buffer);

                    await sock.sendMessage(jid, { 
                        image: { url: tempFilePath }, 
                        caption: caption 
                    }, { quoted: m });
                } catch (imgErr) {
                    await sock.sendMessage(jid, { text: caption }, { quoted: m });
                } finally {
                    if (tempFilePath && fs.existsSync(tempFilePath)) {
                        fs.unlinkSync(tempFilePath);
                    }
                }
            } else {
                await sock.sendMessage(jid, { text: caption }, { quoted: m });
            }

        } catch (e) {
            console.error("❌ Error en plugin play:", e);
            await sock.sendMessage(jid, { 
                text: '*[❗] Ocurrió un error al procesar la solicitud. Revisa la consola.*' 
            }, { quoted: m });
        }
    }
};
