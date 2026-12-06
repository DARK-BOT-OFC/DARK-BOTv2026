const fs = require('fs');
const path = require('path');
const { BOT_SIGNATURE } = require('../config/botSignature');

const API_TIMEOUT_MS = 12000;
const DOWNLOAD_TIMEOUT_MS = 20000;

const WALLPAPER_TOPICS = [
    'dark wallpaper',
    'amoled wallpaper',
    'cyberpunk city night',
    'nebula space stars',
    'mountain landscape hd',
    'sports car night',
    'abstract 4k wallpaper'
];

function pickRandom(arr) {
    return arr[Math.floor(Math.random() * arr.length)];
}

function shuffleArray(arr) {
    const copy = arr.slice();
    for (let i = copy.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
}

function getFondoQuery(m, args) {
    const rawMsg = String(
        m?.text ||
        m?.body ||
        m?.message?.conversation ||
        m?.message?.extendedTextMessage?.text ||
        ''
    ).trim();

    const matchAfterCmd = rawMsg.match(/^[./#!~-]?(?:fondo|fondohd|wallpaper|wp|randwallpaper)\b\s*(.*)$/i);
    if (matchAfterCmd && typeof matchAfterCmd[1] === 'string' && matchAfterCmd[1].trim().length > 0) {
        return matchAfterCmd[1].trim();
    }

    return Array.isArray(args) ? args.join(' ').trim() : '';
}

async function fetchJsonSafe(url, timeoutMs = API_TIMEOUT_MS) {
    try {
        const res = await fetch(url, {
            headers: {
                'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
                'Accept': 'application/json, text/plain, */*'
            },
            redirect: 'follow',
            signal: AbortSignal.timeout(timeoutMs)
        });
        if (!res.ok) return null;
        const text = await res.text();
        try {
            return JSON.parse(text);
        } catch (_) {
            return null;
        }
    } catch (_) {
        return null;
    }
}

async function buscarWikimediaFallback(query, limit = 15) {
    const out = [];
    const wikiUrl =
        `https://commons.wikimedia.org/w/api.php?action=query&generator=search` +
        `&gsrsearch=${encodeURIComponent(query)}&gsrnamespace=6&gsrlimit=${limit}` +
        `&prop=imageinfo&iiprop=url|size&iiurlwidth=1920&format=json&origin=*`;
    const wikiData = await fetchJsonSafe(wikiUrl, API_TIMEOUT_MS);
    const pages = wikiData?.query?.pages ? shuffleArray(Object.values(wikiData.query.pages)) : [];

    for (const p of pages) {
        const info = p?.imageinfo && p.imageinfo[0];
        const imgUrl = info?.thumburl || info?.url || '';
        if (!imgUrl || !/^https?:\/\//i.test(imgUrl)) continue;
        if (/\.(svg|gif|tiff|tif|pdf|ogg|webm|mp4)$/i.test(imgUrl)) continue;

        const cleanTitle = (p?.title || query)
            .replace(/^(File|Archivo):/i, '')
            .replace(/\.[a-z0-9]+$/i, '')
            .replace(/[_-]+/g, ' ')
            .trim();

        out.push({
            title: `${cleanTitle} (HD)`,
            url: imgUrl
        });
    }
    return out;
}

async function buscarCandidatosFondoHD(userQuery, isRandomMode) {
    const query = String(userQuery || '').trim() || pickRandom(WALLPAPER_TOPICS);
    const candidates = [];
    const seen = new Set();

    const addCandidate = (title, url) => {
        if (!url || typeof url !== 'string') return;
        const cleanUrl = url.trim();
        if (!/^https?:\/\//i.test(cleanUrl)) return;
        if (/\.(svg|gif|tiff|tif|pdf|ogg|webm|mp4)$/i.test(cleanUrl)) return;
        if (seen.has(cleanUrl)) return;
        seen.add(cleanUrl);
        candidates.push({
            title: String(title || query).trim(),
            url: cleanUrl
        });
    };

    // 1. Wallhaven con filtro HD 1280x720+
    const whUrl =
        `https://wallhaven.cc/api/v1/search?q=${encodeURIComponent(query)}` +
        `&categories=111&purity=100&atleast=1280x720&sorting=random`;
    const whData = await fetchJsonSafe(whUrl, API_TIMEOUT_MS);
    const whList = Array.isArray(whData?.data) ? whData.data : [];
    for (const item of shuffleArray(whList)) {
        const resLabel = item?.resolution ? `${item.resolution} HD` : 'HD';
        addCandidate(`${query} (${resLabel})`, item?.path);
    }

    // 2. Wallhaven amplio si hay pocos resultados
    if (candidates.length < 4) {
        const whBroadUrl =
            `https://wallhaven.cc/api/v1/search?q=${encodeURIComponent(query)}` +
            `&categories=111&purity=100&sorting=random`;
        const whBroadData = await fetchJsonSafe(whBroadUrl, API_TIMEOUT_MS);
        const whBroadList = Array.isArray(whBroadData?.data) ? whBroadData.data : [];
        for (const item of shuffleArray(whBroadList)) {
            const resLabel = item?.resolution ? `${item.resolution}` : 'HD';
            addCandidate(`${query} (${resLabel})`, item?.path);
        }
    }

    // 3. Wikimedia Commons con la búsqueda específica o tema
    if (candidates.length < 6) {
        const wikiTerm = isRandomMode ? `${query} wallpaper` : query;
        const wikiItems = await buscarWikimediaFallback(wikiTerm, 15);
        for (const w of wikiItems) {
            addCandidate(w.title, w.url);
        }
    }

    // 4. Si aún no hay suficientes, prueba primera palabra clave en Wikimedia
    const firstWord = query.split(/\s+/)[0];
    if (candidates.length < 4 && firstWord && firstWord.length >= 2) {
        const extraWiki = await buscarWikimediaFallback(firstWord, 10);
        for (const w of extraWiki) {
            addCandidate(w.title, w.url);
        }
    }

    return { query, candidates };
}

async function descargarPrimeraImagenValida(candidates, imgPath) {
    for (const item of candidates) {
        try {
            const imgRes = await fetch(item.url, {
                headers: {
                    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'
                },
                redirect: 'follow',
                signal: AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS)
            });

            if (!imgRes.ok) {
                continue;
            }

            const buf = Buffer.from(await imgRes.arrayBuffer());
            if (!buf || buf.length < 1024) {
                continue;
            }

            fs.writeFileSync(imgPath, buf);
            return item;
        } catch (_) {
            // Intenta con la siguiente candidata si falla una URL (ej. HTTP 500 o timeout)
        }
    }

    return null;
}

module.exports = {
    command: ['wallpaper', 'wp', 'fondo', 'fondohd', 'randwallpaper'],
    help: ['fondo [búsqueda]'],
    tags: ['random'],

    async run(sock, senderNumber, m, args) {
        const jid = m.chat || m.key.remoteJid;
        const queryText = getFondoQuery(m, args);
        const isRandomMode = !queryText;

        const tmpDir = path.join(process.cwd(), 'tmp');
        if (!fs.existsSync(tmpDir)) {
            fs.mkdirSync(tmpDir, { recursive: true });
        }

        const imgPath = path.join(tmpDir, `wp_${Date.now()}.jpg`);

        try {
            await sock.sendMessage(jid, {
                text: isRandomMode
                    ? `*_⏳ Buscando fondo de pantalla en HD random..._*`
                    : `*_⏳ Buscando fondo HD de "${queryText}"..._*`
            }, { quoted: m });

            const { candidates } = await buscarCandidatosFondoHD(queryText, isRandomMode);
            if (!candidates.length) {
                return await sock.sendMessage(jid, {
                    text: `*[❗] No encontré fondos HD para "${queryText || 'random'}" ahorita. Intenta de nuevo.*\n${BOT_SIGNATURE}`
                }, { quoted: m });
            }

            const chosen = await descargarPrimeraImagenValida(candidates, imgPath);
            if (!chosen) {
                return await sock.sendMessage(jid, {
                    text: `*[❗] Los servidores de imágenes respondieron con error al descargar. Intenta de nuevo en unos segundos.*\n${BOT_SIGNATURE}`
                }, { quoted: m });
            }

            const modoLabel = isRandomMode ? 'Fondo HD Random' : `Fondo HD: ${queryText}`;

            const caption = `╭─❲ 𝕯𐊅ℜ𝖐-𝕭𝖔𝖙⍉ꤲ ❭─▰\n` +
                            `│ 🖼️ *Modo:* ${modoLabel}\n` +
                            `│ 📝 *Título:* ${String(chosen.title).slice(0, 75)}\n` +
                            `╰─────────────────▰\n` +
                            `${BOT_SIGNATURE}`;

            await sock.sendMessage(jid, {
                image: { url: imgPath },
                caption
            }, { quoted: m });

            try { if (fs.existsSync(imgPath)) fs.unlinkSync(imgPath); } catch (_) {}
        } catch (e) {
            console.error('❌ Error en plugin wallpaper:', e);

            try { if (fs.existsSync(imgPath)) fs.unlinkSync(imgPath); } catch (_) {}

            const isTimeout = e?.name === 'TimeoutError' || e?.name === 'AbortError';
            const msg = isTimeout
                ? `*[❗] Se agotó el tiempo de espera al descargar el fondo HD. Intenta de nuevo.*\n${BOT_SIGNATURE}`
                : `*[❗] Ocurrió un error al buscar el fondo HD. Revisa la consola.*\n${BOT_SIGNATURE}`;

            await sock.sendMessage(jid, { text: msg }, { quoted: m });
        }
    }
};
