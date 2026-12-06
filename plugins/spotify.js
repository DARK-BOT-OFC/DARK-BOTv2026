const fs = require('fs');
const path = require('path');
const { exec } = require('child_process');
const util = require('util');
const execAsync = util.promisify(exec);

const BOT_SIGNATURE = '> ༒𝕯𐊅ℜ𝖐-𝕭𝖔𝖙⍉ꤲ';

global.spotifyCache = global.spotifyCache || {};

function formatDuration(ms) {
    if (!ms || Number.isNaN(Number(ms))) return 'N/A';
    const totalSec = Math.floor(Number(ms) / 1000);
    const min = Math.floor(totalSec / 60);
    const sec = totalSec % 60;
    return `${min}:${String(sec).padStart(2, '0')}`;
}

async function buscarSpotify(query) {
    const headers = {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
        'Accept': 'application/json, text/plain, */*'
    };

    // Intento 1: endpoint público de búsqueda de Spotify
    try {
        const searchUrl = `https://api.spotify.com/v1/search?q=${encodeURIComponent(query)}&type=track&limit=5`;
        const res = await fetch(searchUrl, { headers, signal: AbortSignal.timeout(15000) });
        if (res.ok) {
            const data = await res.json();
            const items = data?.tracks?.items;
            if (Array.isArray(items) && items.length > 0) {
                return items.map((t) => ({
                    title: t.name || 'Sin título',
                    artists: Array.isArray(t.artists) ? t.artists.map((a) => a.name).join(', ') : 'Desconocido',
                    album: t.album?.name || 'Sencillo / Álbum',
                    releaseDate: t.album?.release_date || 'N/A',
                    duration: formatDuration(t.duration_ms),
                    popularity: typeof t.popularity === 'number' ? `${t.popularity}/100` : 'N/A',
                    explicit: t.explicit ? 'Sí' : 'No',
                    url: t.external_urls?.spotify || '',
                    thumbnail: Array.isArray(t.album?.images) && t.album.images.length
                        ? t.album.images[0].url
                        : ''
                }));
            }
        }
    } catch (_) {
        // Pasa al respaldo
    }

    // Intento 2: respaldo vía iTunes Search API (datos de canción, artista, álbum y duración)
    const itunesUrl = `https://itunes.apple.com/search?term=${encodeURIComponent(query)}&media=music&entity=song&limit=5`;
    const fbRes = await fetch(itunesUrl, { headers, signal: AbortSignal.timeout(15000) });
    if (!fbRes.ok) {
        throw new Error(`No se pudo consultar el catálogo musical (HTTP ${fbRes.status}).`);
    }

    const fbData = await fbRes.json();
    const results = Array.isArray(fbData?.results) ? fbData.results : [];
    if (!results.length) return [];

    return results.map((item) => ({
        title: item.trackName || 'Sin título',
        artists: item.artistName || 'Desconocido',
        album: item.collectionName || 'Álbum',
        releaseDate: item.releaseDate ? String(item.releaseDate).slice(0, 10) : 'N/A',
        duration: formatDuration(item.trackTimeMillis),
        popularity: 'N/A',
        explicit: item.trackExplicitness === 'explicit' ? 'Sí' : 'No',
        url: item.trackViewUrl || '',
        thumbnail: item.artworkUrl100 ? item.artworkUrl100.replace('100x100', '600x600') : ''
    }));
}

async function resolveYouTubeMatch(trackInfo) {
    const searchQuery = `${trackInfo.title} ${trackInfo.artists}`.replace(/"/g, '\\"');
    const cmd = `yt-dlp --dump-single-json --no-warnings --flat-playlist "ytsearch1:${searchQuery}"`;
    const { stdout } = await execAsync(cmd, { maxBuffer: 1024 * 1024 * 10 });
    const parsed = JSON.parse(stdout);
    const first = Array.isArray(parsed?.entries) ? parsed.entries[0] : null;
    if (!first || (!first.id && !first.url)) {
        throw new Error('No se encontró fuente multimedia para descargar.');
    }
    return first.webpage_url || first.url || `https://www.youtube.com/watch?v=${first.id}`;
}

module.exports = {
    command: ['spotify', 'sp', 'sp1', 'sp2'],
    help: ['spotify <canción>', 'sp1', 'sp2'],
    tags: ['downloader'],

    async run(sock, senderNumber, m, args, extra) {
        const jid = m.chat || m.key.remoteJid;
        const fullText = (m.text || m.body || (Array.isArray(args) ? args.join(' ') : '') || '').trim();
        const text = Array.isArray(args) ? args.join(' ').trim() : '';

        const isAudioChoice = /\bsp1\b/i.test(fullText);
        const isVideoChoice = /\bsp2\b/i.test(fullText);

        const tmpDir = path.join(process.cwd(), 'tmp');
        if (!fs.existsSync(tmpDir)) {
            fs.mkdirSync(tmpDir, { recursive: true });
        }

        try {
            // PASO B: Descargar según la elección del usuario (.sp1 audio / .sp2 video)
            if (isAudioChoice || isVideoChoice) {
                const cached = global.spotifyCache[jid];
                if (!cached) {
                    return await sock.sendMessage(jid, {
                        text: `╭─❲ 𝕯𐊅ℜ𝖐-𝕭𝖔𝖙⍉ꤲ ❭─▰\n` +
                              `│ ⚠️ *Sin búsqueda activa*\n` +
                              `│ Primero busca con *.sp <canción>*\n` +
                              `╰─────────────────▰\n` +
                              `${BOT_SIGNATURE}`
                    }, { quoted: m });
                }

                await sock.sendMessage(jid, {
                    text: `*_⏳ Descargando y preparando ${isVideoChoice ? 'video' : 'audio'} de "${cached.title}"..._*`
                }, { quoted: m });

                const sourceUrl = await resolveYouTubeMatch(cached);
                const safeUrl = sourceUrl.replace(/"/g, '\\"');
                const baseName = `sp_${Date.now()}`;
                const outputPath = path.join(tmpDir, baseName);

                if (isVideoChoice) {
                    const rawVideoPath = `${outputPath}_raw.mp4`;
                    const finalVideoPath = `${outputPath}.mp4`;

                    const cmd = `yt-dlp --no-warnings -f "bv*[vcodec^=avc1][ext=mp4]+ba[ext=m4a]/bv*[ext=mp4]+ba[ext=m4a]/b[ext=mp4]/b" --merge-output-format mp4 -o "${rawVideoPath}" "${safeUrl}" && ffmpeg -y -i "${rawVideoPath}" -c:v libx264 -preset veryfast -crf 24 -c:a aac -b:a 128k -movflags +faststart "${finalVideoPath}"`;
                    await execAsync(cmd, { maxBuffer: 1024 * 1024 * 15 });

                    if (fs.existsSync(rawVideoPath)) {
                        try { fs.unlinkSync(rawVideoPath); } catch (_) {}
                    }

                    const fileToSend = fs.existsSync(finalVideoPath) ? finalVideoPath : '';
                    if (!fileToSend) {
                        throw new Error('No se pudo generar el archivo de video.');
                    }

                    const caption = `╭─❲ 𝕯𐊅ℜ𝖐-𝕭𝖔𝖙⍉ꤲ ❭─▰\n` +
                                    `│ 🎧 *Título:* ${cached.title}\n` +
                                    `│ 👤 *Artista:* ${cached.artists}\n` +
                                    `│ ⏱️ *Duración:* ${cached.duration}\n` +
                                    `╰─────────────────▰\n` +
                                    `${BOT_SIGNATURE}`;

                    await sock.sendMessage(jid, {
                        video: { url: fileToSend },
                        mimetype: 'video/mp4',
                        caption
                    }, { quoted: m });

                    try { if (fs.existsSync(fileToSend)) fs.unlinkSync(fileToSend); } catch (_) {}
                } else {
                    const cmd = `yt-dlp --no-warnings -x --audio-format m4a --audio-quality 0 -o "${outputPath}.%(ext)s" "${safeUrl}"`;
                    await execAsync(cmd, { maxBuffer: 1024 * 1024 * 15 });

                    let finalAudio = '';
                    if (fs.existsSync(`${outputPath}.m4a`)) {
                        finalAudio = `${outputPath}.m4a`;
                    } else if (fs.existsSync(`${outputPath}.mp3`)) {
                        finalAudio = `${outputPath}.mp3`;
                    } else {
                        const files = fs.readdirSync(tmpDir);
                        const found = files.find((f) => f.startsWith(baseName));
                        if (found) finalAudio = path.join(tmpDir, found);
                    }

                    if (!finalAudio || !fs.existsSync(finalAudio)) {
                        throw new Error('No se pudo generar el archivo de audio.');
                    }

                    await sock.sendMessage(jid, {
                        audio: { url: finalAudio },
                        mimetype: 'audio/mp4',
                        ptt: false,
                        fileName: `${cached.artists} - ${cached.title}.m4a`
                    }, { quoted: m });

                    await sock.sendMessage(jid, {
                        text: `╭─❲ 𝕯𐊅ℜ𝖐-𝕭𝖔𝖙⍉ꤲ ❭─▰\n` +
                              `│ 🎵 *Audio:* ${cached.title}\n` +
                              `│ 👤 *Artista:* ${cached.artists}\n` +
                              `│ ⏱️ *Duración:* ${cached.duration}\n` +
                              `╰─────────────────▰\n` +
                              `${BOT_SIGNATURE}`
                    }, { quoted: m });

                    try { if (fs.existsSync(finalAudio)) fs.unlinkSync(finalAudio); } catch (_) {}
                }

                delete global.spotifyCache[jid];
                return;
            }

            // PASO A: Búsqueda y ficha detallada
            if (!text) {
                return await sock.sendMessage(jid, {
                    text: `╭─❲ 𝕯𐊅ℜ𝖐-𝕭𝖔𝖙⍉ꤲ ❭─▰\n` +
                          `│ 🎧 *Buscador Spotify*\n` +
                          `│ Escribe el nombre de la canción\n` +
                          `│\n` +
                          `│ 📌 *Ejemplo:*\n` +
                          `│ \`.sp canserbero pensando en ti\`\n` +
                          `╰─────────────────▰\n` +
                          `${BOT_SIGNATURE}`
                }, { quoted: m });
            }

            await sock.sendMessage(jid, {
                text: `*_⏳ Buscando canción en Spotify..._*`
            }, { quoted: m });

            const tracks = await buscarSpotify(text);
            if (!tracks || tracks.length === 0) {
                return await sock.sendMessage(jid, {
                    text: `*[❗] No encontré resultados para "${text}".*\n${BOT_SIGNATURE}`
                }, { quoted: m });
            }

            const track = tracks[0];
            global.spotifyCache[jid] = track;

            const infoText = `╭─❲ 𝕯𐊅ℜ𝖐-𝕭𝖔𝖙⍉ꤲ ❭─▰\n` +
                             `│ 🎵 *Canción:* ${track.title}\n` +
                             `│ 👤 *Artista:* ${track.artists}\n` +
                             `│ 💿 *Álbum:* ${track.album}\n` +
                             `│ ⏱️ *Duración:* ${track.duration}\n` +
                             `│ 📅 *Lanzamiento:* ${track.releaseDate}\n` +
                             `│ 🔥 *Popularidad:* ${track.popularity}\n` +
                             `│ 🔞 *Explícita:* ${track.explicit}\n` +
                             (track.url ? `│ 🔗 *Enlace:* ${track.url}\n` : '') +
                             `╰─────────────────▰\n\n` +
                             `*¿Qué deseas descargar?*\n` +
                             `📌 Envía *.sp1* para descargar *Audio*\n` +
                             `📌 Envía *.sp2* para descargar *Video*\n` +
                             `${BOT_SIGNATURE}`;

            let tempThumbPath = null;
            if (track.thumbnail) {
                try {
                    const imgRes = await fetch(track.thumbnail, { signal: AbortSignal.timeout(15000) });
                    if (imgRes.ok) {
                        const buf = Buffer.from(await imgRes.arrayBuffer());
                        tempThumbPath = path.join(tmpDir, `sp_thumb_${Date.now()}.jpg`);
                        fs.writeFileSync(tempThumbPath, buf);

                        await sock.sendMessage(jid, {
                            image: { url: tempThumbPath },
                            caption: infoText
                        }, { quoted: m });
                    } else {
                        await sock.sendMessage(jid, { text: infoText }, { quoted: m });
                    }
                } catch (_) {
                    await sock.sendMessage(jid, { text: infoText }, { quoted: m });
                } finally {
                    if (tempThumbPath && fs.existsSync(tempThumbPath)) {
                        try { fs.unlinkSync(tempThumbPath); } catch (_) {}
                    }
                }
            } else {
                await sock.sendMessage(jid, { text: infoText }, { quoted: m });
            }
        } catch (e) {
            console.error('❌ Error en plugin spotify:', e);
            await sock.sendMessage(jid, {
                text: `*[❗] Ocurrió un error al buscar o descargar la canción. Revisa la consola.*\n${BOT_SIGNATURE}`
            }, { quoted: m });
        }
    }
};
