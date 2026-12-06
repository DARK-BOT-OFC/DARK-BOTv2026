const fs = require('fs');
const path = require('path');
const { BOT_SIGNATURE } = require('../config/botSignature');

const API_TIMEOUT_MS = 5000;
const DOWNLOAD_TIMEOUT_MS = 8000;

const NEKOS_BEST_CATEGORIES = [
    'waifu',
    'neko',
    'kitsune',
    'husbando'
];

const WAIFU_PICS_CATEGORIES = [
    'waifu',
    'neko',
    'shinobu',
    'megumin',
    'awoo'
];

function pickRandom(arr) {
    return arr[Math.floor(Math.random() * arr.length)];
}

async function fetchJsonSafe(url, timeoutMs = API_TIMEOUT_MS) {
    try {
        const res = await fetch(url, {
            headers: {
                'User-Agent': 'DARK-BOTv2026/1.0 (https://github.com)',
                'Accept': 'application/json, */*'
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

function mapCategory(userInput) {
    const clean = String(userInput || '').trim().toLowerCase();
    if (!clean) {
        return {
            nekosCat: pickRandom(NEKOS_BEST_CATEGORIES),
            waifuPicsCat: pickRandom(WAIFU_PICS_CATEGORIES),
            label: 'Anime Random'
        };
    }

    if (/\b(neko|gato|cat)\b/.test(clean)) {
        return { nekosCat: 'neko', waifuPicsCat: 'neko', label: 'Anime Neko' };
    }
    if (/\b(kitsune|zorro|fox)\b/.test(clean)) {
        return { nekosCat: 'kitsune', waifuPicsCat: 'awoo', label: 'Anime Kitsune' };
    }
    if (/\b(shinobu)\b/.test(clean)) {
        return { nekosCat: 'waifu', waifuPicsCat: 'shinobu', label: 'Anime Shinobu' };
    }
    if (/\b(megumin)\b/.test(clean)) {
        return { nekosCat: 'waifu', waifuPicsCat: 'megumin', label: 'Anime Megumin' };
    }
    if (/\b(husbando|chico|boy|man)\b/.test(clean)) {
        return { nekosCat: 'husbando', waifuPicsCat: 'waifu', label: 'Anime Husbando' };
    }

    return {
        nekosCat: pickRandom(NEKOS_BEST_CATEGORIES),
        waifuPicsCat: pickRandom(WAIFU_PICS_CATEGORIES),
        label: `Anime (${userInput.trim()})`
    };
}

async function obtenerImagenAnime(userInput) {
    const cat = mapCategory(userInput);

    // 1. nekos.best (máximo 5s para responder)
    const nekosData = await fetchJsonSafe(`https://nekos.best/api/v2/${cat.nekosCat}`, API_TIMEOUT_MS);
    const nekosItem = Array.isArray(nekosData?.results) ? nekosData.results[0] : null;
    if (nekosItem && nekosItem.url) {
        return {
            url: nekosItem.url,
            title: nekosItem.artist_name ? `${nekosItem.artist_name} (${cat.label})` : cat.label
        };
    }

    // 2. api.waifu.pics (máximo 5s para responder)
    const wpData = await fetchJsonSafe(`https://api.waifu.pics/sfw/${cat.waifuPicsCat}`, API_TIMEOUT_MS);
    if (wpData && wpData.url) {
        return {
            url: wpData.url,
            title: cat.label
        };
    }

    // 3. api.waifu.im (máximo 5s para responder)
    const wimData = await fetchJsonSafe('https://api.waifu.im/search?included_tags=waifu&is_nsfw=false', API_TIMEOUT_MS);
    const wimImg = Array.isArray(wimData?.images) ? wimData.images[0] : null;
    if (wimImg && wimImg.url) {
        return {
            url: wimImg.url,
            title: cat.label
        };
    }

    // 4. Respaldo en Wikimedia Commons (máximo 5s para responder)
    const wikiUrl =
        `https://commons.wikimedia.org/w/api.php?action=query&generator=search` +
        `&gsrsearch=${encodeURIComponent('anime illustration')}&gsrnamespace=6&gsrlimit=12` +
        `&prop=imageinfo&iiprop=url&iiurlwidth=1024&format=json&origin=*`;
    const wikiData = await fetchJsonSafe(wikiUrl, API_TIMEOUT_MS);
    const pages = wikiData?.query?.pages ? Object.values(wikiData.query.pages) : [];
    const validImgs = pages
        .map((p) => ({
            url: p?.imageinfo?.[0]?.thumburl || p?.imageinfo?.[0]?.url || '',
            title: (p?.title || cat.label).replace(/^File:/i, '').replace(/\.[a-z0-9]+$/i, '')
        }))
        .filter((item) => /^https?:\/\//i.test(item.url) && !/\.(svg|gif|tiff|tif|pdf|ogg|webm|mp4)$/i.test(item.url));

    if (validImgs.length > 0) {
        return pickRandom(validImgs);
    }

    return null;
}

module.exports = {
    command: ['anime', 'randanime', 'animerandom', 'waifu'],
    help: ['anime'],
    tags: ['random'],

    async run(sock, senderNumber, m, args) {
        const jid = m.chat || m.key.remoteJid;
        const queryText = Array.isArray(args) ? args.join(' ').trim() : '';

        const tmpDir = path.join(process.cwd(), 'tmp');
        if (!fs.existsSync(tmpDir)) {
            fs.mkdirSync(tmpDir, { recursive: true });
        }

        const imgPath = path.join(tmpDir, `anime_${Date.now()}.jpg`);

        try {
            await sock.sendMessage(jid, {
                text: `*_⏳ Buscando imagen random de anime..._*`
            }, { quoted: m });

            const animeItem = await obtenerImagenAnime(queryText);
            if (!animeItem || !animeItem.url) {
                return await sock.sendMessage(jid, {
                    text: `*[❗] Se agotó el tiempo de espera o no pude obtener una imagen de anime ahorita. Intenta de nuevo.*\n${BOT_SIGNATURE}`
                }, { quoted: m });
            }

            const imgRes = await fetch(animeItem.url, {
                headers: {
                    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'
                },
                redirect: 'follow',
                signal: AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS)
            });

            if (!imgRes.ok) {
                throw new Error(`Error descargando imagen de anime (HTTP ${imgRes.status}).`);
            }

            const buf = Buffer.from(await imgRes.arrayBuffer());
            if (!buf || buf.length < 512) {
                throw new Error('Imagen de anime vacía o corrupta.');
            }

            fs.writeFileSync(imgPath, buf);

            const caption = `╭─❲ 𝕯𐊅ℜ𝖐-𝕭𝖔𝖙⍉ꤲ ❭─▰\n` +
                            `│ 🌸 *Categoría:* ${String(animeItem.title).slice(0, 75)}\n` +
                            `╰─────────────────▰\n` +
                            `${BOT_SIGNATURE}`;

            await sock.sendMessage(jid, {
                image: { url: imgPath },
                caption
            }, { quoted: m });

            try { if (fs.existsSync(imgPath)) fs.unlinkSync(imgPath); } catch (_) {}
        } catch (e) {
            console.error('❌ Error en plugin anime:', e);

            try { if (fs.existsSync(imgPath)) fs.unlinkSync(imgPath); } catch (_) {}

            const isTimeout = e?.name === 'TimeoutError' || e?.name === 'AbortError';
            const msg = isTimeout
                ? `*[❗] Se agotó el tiempo de espera al cargar la imagen de anime. Intenta de nuevo.*\n${BOT_SIGNATURE}`
                : `*[❗] Ocurrió un error al traer la imagen de anime. Revisa la consola.*\n${BOT_SIGNATURE}`;

            await sock.sendMessage(jid, { text: msg }, { quoted: m });
        }
    }
};
