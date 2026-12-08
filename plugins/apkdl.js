const fs = require('fs');
const path = require('path');

const sigModule = require('../config/botSignature');
const BOT_SIGNATURE =
    (typeof sigModule === 'string' && sigModule) ||
    sigModule?.BOT_SIGNATURE ||
    sigModule?.default ||
    '> ༒𝕯𐊅ℜ𝖐-𝕭𝖔𝖙⍉ꤲ';

function sanitizeFileName(name = 'aplicacion') {
    const clean = String(name)
        .replace(/[\\/:*?"<>|]+/g, '_')
        .replace(/\s+/g, '_')
        .trim();
    return clean || 'aplicacion';
}

async function fetchJsonWithTimeout(url, timeoutMs = 15000) {
    const res = await fetch(url, {
        headers: {
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
            'Accept': 'application/json, text/plain, */*'
        },
        signal: AbortSignal.timeout(timeoutMs)
    });
    if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
    }
    return await res.json();
}

async function buscarApkEnFuentes(query) {
    const q = encodeURIComponent(query.trim());

    // 1. Intento vía Aptoide API (suele ser más estable que endpoints de terceros)
    try {
        const aptoideUrl = `https://ws75.aptoide.com/api/7/apps/search/query=${q}&limit=1&offset=0`;
        const data = await fetchJsonWithTimeout(aptoideUrl, 15000);
        const app = data?.datalist?.list?.[0];

        if (app && app?.file?.path) {
            return {
                nombre: app.name || query,
                version: app?.file?.vername || 'Desconocida',
                updated: app?.updated || 'Desconocida',
                developer: app?.developer?.name || 'Desconocido',
                id: app?.package || 'Desconocido',
                requirements: app?.file?.hardware?.sdk ? `SDK ${app.file.hardware.sdk}+` : 'Android',
                sizeBytes: Number(app?.size || app?.file?.filesize || 0),
                downloadUrl: app.file.path,
                iconUrl: app.icon || ''
            };
        }
    } catch (_) {
        // Pasa al siguiente respaldo
    }

    // 2. Respaldo estilo Akuari / APIs JSON compatibles
    try {
        const akuariUrl = `https://api.akuari.my.id/downloader/apkdownloader?query=${q}`;
        const json = await fetchJsonWithTimeout(akuariUrl, 15000);
        const info = json?.info || {};
        const dlUrl = json?.apkdownload || json?.url || info?.dl_link || '';

        if (dlUrl && /^https?:\/\//i.test(dlUrl)) {
            return {
                nombre: info?.name || query,
                version: info?.version || 'Desconocida',
                updated: info?.updated || 'Desconocida',
                developer: info?.developer || 'Desconocido',
                id: info?.id || 'Desconocido',
                requirements: info?.requirements || 'Android',
                sizeBytes: 0,
                downloadUrl: dlUrl,
                iconUrl: info?.icon || ''
            };
        }
    } catch (_) {
        // Sin resultados en respaldos
    }

    return null;
}

module.exports = {
    command: ['dlapk', 'apkdl', 'apk'],
    help: ['apkdl <nombre de app>'],
    tags: ['downloader'],

    async run(sock, senderNumber, m, args, extra) {
        const jid = m.chat || m.key.remoteJid;
        const conn = extra?.conn || sock;
        const query = Array.isArray(args) ? args.join(' ').trim() : '';

        if (!query) {
            return await conn.sendMessage(jid, {
                text: `╭─❲ 𝕯𐊅ℜ𝖐-𝕭𝖔𝖙⍉ꤲ ❭─▰\n` +
                      `│ 📱 *APK Downloader*\n` +
                      `│ Escribe el nombre de la aplicación\n` +
                      `│ que deseas descargar.\n` +
                      `│\n` +
                      `│ 📌 *Ejemplo:*\n` +
                      `│ \`.apkdl zarchiver\`\n` +
                      `╰─────────────────▰\n` +
                      `${BOT_SIGNATURE}`
            }, { quoted: m });
        }

        const tmpDir = path.join(process.cwd(), 'tmp');
        if (!fs.existsSync(tmpDir)) {
            fs.mkdirSync(tmpDir, { recursive: true });
        }

        let apkTempPath = '';

        try {
            await conn.sendMessage(jid, {
                text: `*_⏳ Buscando y descargando APK de "${query}"..._*`
            }, { quoted: m });

            const appData = await buscarApkEnFuentes(query);
            if (!appData || !appData.downloadUrl) {
                return await conn.sendMessage(jid, {
                    text: `*[❗] No se encontraron resultados o enlace directo para "${query}".*\n${BOT_SIGNATURE}`
                }, { quoted: m });
            }

            const safeBase = sanitizeFileName(appData.nombre || query);
            apkTempPath = path.join(tmpDir, `apk_${Date.now()}_${safeBase}.apk`);

            const dlRes = await fetch(appData.downloadUrl, {
                headers: {
                    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36'
                },
                signal: AbortSignal.timeout(120000)
            });

            if (!dlRes.ok) {
                throw new Error(`Error al bajar el APK (HTTP ${dlRes.status})`);
            }

            const buffer = Buffer.from(await dlRes.arrayBuffer());
            if (buffer.length < 10240) {
                throw new Error('El archivo descargado es demasiado pequeño o inválido.');
            }

            const headStr = buffer.slice(0, 128).toString('utf8').toLowerCase();
            if (headStr.includes('<!doctype html') || headStr.includes('<html')) {
                throw new Error('La fuente devolvió HTML en lugar de un archivo APK.');
            }

            fs.writeFileSync(apkTempPath, buffer);

            const pesoMB = (buffer.length / (1024 * 1024)).toFixed(2);

            const ficha = `╭─❲ 𝕯𐊅ℜ𝖐-𝕭𝖔𝖙⍉ꤲ ❭─▰\n` +
                          `│ 📱 *Detalles del APK*\n` +
                          `│ 📦 *Nombre:* ${appData.nombre}\n` +
                          `│ 🏷️ *Versión:* ${appData.version}\n` +
                          `│ 📅 *Actualización:* ${appData.updated}\n` +
                          `│ 👨‍💻 *Desarrollador:* ${appData.developer}\n` +
                          `│ 🆔 *Paquete:* ${appData.id}\n` +
                          `│ 🤖 *Requisitos:* ${appData.requirements}\n` +
                          `│ 💾 *Peso:* ${pesoMB} MB\n` +
                          `╰─────────────────▰\n` +
                          `${BOT_SIGNATURE}`;

            await conn.sendMessage(jid, {
                text: ficha
            }, { quoted: m });

            await conn.sendMessage(jid, {
                document: { url: apkTempPath },
                mimetype: 'application/vnd.android.package-archive',
                fileName: `${safeBase}.apk`,
                caption: `📦 *${safeBase}.apk*\n${BOT_SIGNATURE}`
            }, { quoted: m });
        } catch (e) {
            console.error('❌ Error en plugin apkdl:', e);
            await conn.sendMessage(jid, {
                text: `*[❗] No se pudo completar la descarga del APK. Intenta con otro nombre o más tarde.*\n${BOT_SIGNATURE}`
            }, { quoted: m });
        } finally {
            if (apkTempPath && fs.existsSync(apkTempPath)) {
                try { fs.unlinkSync(apkTempPath); } catch (_) {}
            }
        }
    }
};
