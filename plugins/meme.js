const fs = require('fs');
const path = require('path');

const sigModule = require('../config/botSignature');
const BOT_SIGNATURE =
    (typeof sigModule === 'string' && sigModule) ||
    sigModule?.BOT_SIGNATURE ||
    sigModule?.default ||
    '> ༒𝕯𐊅ℜ𝖐-𝕭𝖔𝖙⍉ꤲ';

const SPANISH_SUBREDDITS = [
    'SpanishMeme',
    'memexico',
    'yo_elvr',
    'MAAU',
    'elxokas',
    'orslokx'
];

const MEMES_EN_ESPANOL = [
    {
        title: 'Cuando dices que solo vas a revisar el código un minuto y son las 3 de la mañana',
        source: 'DARK-BOT Español',
        imageUrl: 'https://i.imgflip.com/1bij.jpg',
        ext: 'jpg'
    },
    {
        title: 'Yo intentando explicar que el bot sí funciona pero en mi teléfono',
        source: 'DARK-BOT Español',
        imageUrl: 'https://i.imgflip.com/30b1gx.jpg',
        ext: 'jpg'
    },
    {
        title: 'La cartera revisando el saldo después de decir "es barato"',
        source: 'DARK-BOT Español',
        imageUrl: 'https://i.imgflip.com/26am.jpg',
        ext: 'jpg'
    },
    {
        title: 'Cuando el grupo está muerto todo el día y de repente todos escriben a la vez',
        source: 'DARK-BOT Español',
        imageUrl: 'https://i.imgflip.com/4/1ti1.jpg',
        ext: 'jpg'
    },
    {
        title: 'Yo fingiendo que entiendo lo que pasó antes de entrar al chat',
        source: 'DARK-BOT Español',
        imageUrl: 'https://i.imgflip.com/9ehk.jpg',
        ext: 'jpg'
    },
    {
        title: 'Cuando cambias una línea y todo empieza a fallar en cadena',
        source: 'DARK-BOT Español',
        imageUrl: 'https://i.imgflip.com/2/1otk96.jpg',
        ext: 'jpg'
    }
];

function pareceEspanol(texto = '') {
    const t = String(texto).toLowerCase().trim();
    if (!t) return false;
    if (/[ñáéíóúü¿¡]/i.test(t)) return true;

    const palabrasEs = [
        'cuando', 'que', 'por', 'para', 'como', 'pero', 'sin', 'con', 'del', 'las', 'los',
        'una', 'uno', 'este', 'esta', 'eso', 'esa', 'yo', 'tu', 'mi', 'me', 'te', 'se',
        'no', 'si', 'ya', 'muy', 'mas', 'más', 'hoy', 'ayer', 'nunca', 'siempre', 'nadie',
        'todos', 'todo', 'algo', 'nada', 'aqui', 'aquí', 'aca', 'acá', 'bien', 'mal', 'peor'
    ];
    const palabrasEn = [
        'when', 'the', 'and', 'you', 'my', 'me', 'your', 'this', 'that', 'with', 'for',
        'not', 'but', 'have', 'just', 'like', 'know', 'what', 'they', 'from', 'out', 'all'
    ];

    const tokens = t.split(/[^a-záéíóúüñ0-9]+/i).filter(Boolean);
    let scoreEs = 0;
    let scoreEn = 0;

    for (const tok of tokens) {
        if (palabrasEs.includes(tok)) scoreEs++;
        if (palabrasEn.includes(tok)) scoreEn++;
    }

    return scoreEs > scoreEn;
}

async function fetchJsonSafe(url, timeoutMs = 15000) {
    const res = await fetch(url, {
        headers: {
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
            'Accept': 'application/json, */*'
        },
        signal: AbortSignal.timeout(timeoutMs)
    });
    if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
    }
    return await res.json();
}

async function obtenerMemeEspanol() {
    const subs = [...SPANISH_SUBREDDITS].sort(() => Math.random() - 0.5);

    for (const sub of subs) {
        try {
            const data = await fetchJsonSafe(`https://meme-api.com/gimme/${encodeURIComponent(sub)}`, 15000);
            if (!data || data.nsfw || data.spoiler) continue;

            const title = String(data.title || '').trim();
            const rawUrl = String(data.url || '').trim();

            if (!/^https?:\/\//i.test(rawUrl)) continue;
            if (/\.gif(\?.*)?$/i.test(rawUrl)) continue;
            if (!pareceEspanol(title)) continue;

            const extMatch = rawUrl.match(/\.(jpe?g|png|webp)(?:\?|$)/i);
            const ext = extMatch ? extMatch[1].toLowerCase().replace('jpeg', 'jpg') : 'jpg';

            return {
                title,
                source: data.subreddit ? `r/${data.subreddit}` : `r/${sub}`,
                imageUrl: rawUrl,
                ext
            };
        } catch (_) {
            // Sigue intentando con otro subreddit en español
        }
    }

    const fallback = [...MEMES_EN_ESPANOL].sort(() => Math.random() - 0.5);
    return fallback[0];
}

async function descargarImagenTemporal(imageUrl, tmpDir, ext = 'jpg') {
    const filePath = path.join(tmpDir, `meme_es_${Date.now()}_${Math.floor(Math.random() * 1000)}.${ext}`);
    const res = await fetch(imageUrl, {
        headers: {
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
            'Accept': 'image/*,*/*;q=0.8'
        },
        signal: AbortSignal.timeout(20000)
    });

    if (!res.ok) {
        throw new Error(`HTTP ${res.status} al descargar imagen`);
    }

    const buffer = Buffer.from(await res.arrayBuffer());
    if (buffer.length < 500) {
        throw new Error('Imagen vacía o corrupta');
    }

    const headText = buffer.slice(0, 64).toString('utf8').toLowerCase();
    if (headText.includes('<!doctype') || headText.includes('<html')) {
        throw new Error('Respuesta HTML en lugar de imagen');
    }

    fs.writeFileSync(filePath, buffer);
    return filePath;
}

module.exports = {
    command: ['meme', 'memes'],
    help: ['meme'],
    tags: ['fun'],

    async run(sock, senderNumber, m, args, extra) {
        const jid = m.chat || m.key.remoteJid;

        const tmpDir = path.join(process.cwd(), 'tmp');
        if (!fs.existsSync(tmpDir)) {
            fs.mkdirSync(tmpDir, { recursive: true });
        }

        let imgPath = '';

        try {
            await sock.sendMessage(jid, {
                text: `*_⏳ Buscando un meme en español..._*`
            }, { quoted: m });

            let lastError = null;
            for (let attempt = 0; attempt < 3; attempt++) {
                try {
                    const meme = await obtenerMemeEspanol();
                    imgPath = await descargarImagenTemporal(meme.imageUrl, tmpDir, meme.ext);

                    const caption = `╭─❲ 𝕯𐊅ℜ𝖐-𝕭𝖔𝖙⍉ꤲ ❭─▰\n` +
                                    `│ 😂 *Meme*\n` +
                                    `│ 📝 *Título:* ${meme.title}\n` +
                                    `│ 📌 *Fuente:* ${meme.source}\n` +
                                    `╰─────────────────▰\n` +
                                    `${BOT_SIGNATURE}`;

                    await sock.sendMessage(jid, {
                        image: { url: imgPath },
                        caption
                    }, { quoted: m });

                    lastError = null;
                    break;
                } catch (err) {
                    lastError = err;
                    if (imgPath && fs.existsSync(imgPath)) {
                        try { fs.unlinkSync(imgPath); } catch (_) {}
                        imgPath = '';
                    }
                }
            }

            if (lastError) {
                throw lastError;
            }
        } catch (e) {
            console.error('❌ Error en plugin meme:', e);
            await sock.sendMessage(jid, {
                text: `*[❗] No se pudo cargar un meme ahorita. Intenta de nuevo en unos segundos.*\n${BOT_SIGNATURE}`
            }, { quoted: m });
        } finally {
            if (imgPath && fs.existsSync(imgPath)) {
                try { fs.unlinkSync(imgPath); } catch (_) {}
            }
        }
    }
};
