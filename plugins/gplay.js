const fs = require('fs');
const path = require('path');
const axios = require('axios');

const rawGplay = require('google-play-scraper');
const gplay = rawGplay && rawGplay.default ? rawGplay.default : rawGplay;

let BOT_SIGNATURE = '> ༒𝕯𐊅ℜ𝖐-𝕭𝖔𝖙⍉ꤲ';
try {
  const sigConfig = require('../config/botSignature');
  if (sigConfig && typeof sigConfig.BOT_SIGNATURE === 'string') {
    BOT_SIGNATURE = sigConfig.BOT_SIGNATURE;
  }
} catch (_) {}

const TMP_DIR = path.join(process.cwd(), 'tmp');
const MAX_SIZE_MB = 500;

function withSignature(body) {
  return `${String(body).trim()}\n\n${BOT_SIGNATURE}`;
}

async function reactMsg(conn, chatId, key, emoji) {
  if (!conn || !chatId || !key) return;
  try {
    await conn.sendMessage(chatId, { react: { text: emoji, key } });
  } catch (_) {}
}

function ensureTmpDir() {
  if (!fs.existsSync(TMP_DIR)) {
    fs.mkdirSync(TMP_DIR, { recursive: true });
  }
}

function cleanFile(filePath) {
  if (filePath && fs.existsSync(filePath)) {
    try {
      fs.unlinkSync(filePath);
    } catch (_) {}
  }
}

function extractQuery(m, extra = {}) {
  if (typeof extra.text === 'string' && extra.text.trim()) {
    return extra.text.trim();
  }
  if (Array.isArray(extra.args) && extra.args.length) {
    return extra.args.join(' ').trim();
  }

  const rawBody =
    m.body ||
    m.text ||
    m.msg?.conversation ||
    m.msg?.extendedTextMessage?.text ||
    m.message?.conversation ||
    m.message?.extendedTextMessage?.text ||
    '';

  const match = String(rawBody).trim().match(/^\S*gplay\s+([\s\S]+)$/i);
  return match ? match[1].trim() : '';
}

function extractCommand(m, extra = {}) {
  if (typeof extra.command === 'string' && extra.command.trim()) {
    return extra.command.trim().toLowerCase();
  }
  const rawBody =
    m.body ||
    m.text ||
    m.msg?.conversation ||
    m.msg?.extendedTextMessage?.text ||
    m.message?.conversation ||
    m.message?.extendedTextMessage?.text ||
    '';
  const match = String(rawBody).trim().match(/^[.!#/]?([a-zA-Z0-9_]+)/);
  return match ? match[1].toLowerCase() : '';
}

async function searchPlayStoreByName(term) {
  if (gplay && typeof gplay.search === 'function') {
    const res = await gplay.search({ term, num: 1, lang: 'es', country: 've' });
    if (Array.isArray(res) && res.length && res[0].appId) {
      return res[0].appId;
    }
  }

  const url = `https://play.google.com/store/search?q=${encodeURIComponent(term)}&c=apps&hl=es&gl=VE`;
  const { data: html } = await axios.get(url, {
    timeout: 20000,
    headers: {
      'User-Agent':
        'Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 Chrome/124.0.0.0 Mobile Safari/537.36'
    }
  });

  const match = String(html).match(/\/store\/apps\/details\?id=([a-zA-Z0-9_.-]+)/);
  return match ? match[1] : null;
}

async function getPlayStoreDetails(appId) {
  if (gplay && typeof gplay.app === 'function') {
    return gplay.app({ appId, lang: 'es', country: 've' });
  }
  return { appId, title: appId, free: true };
}

async function resolveFromAptoide(appInfo) {
  const pkg = appInfo.appId;

  try {
    const metaUrl = `https://ws75.aptoide.com/api/7/app/getMeta?package_name=${encodeURIComponent(pkg)}`;
    const { data } = await axios.get(metaUrl, { timeout: 15000 });
    const dlUrl = data?.data?.file?.path || data?.data?.file?.path_alt;
    if (typeof dlUrl === 'string' && dlUrl.startsWith('http')) {
      return { url: dlUrl, ext: 'apk', source: 'Aptoide' };
    }
  } catch (_) {}

  try {
    const searchUrl = `https://ws75.aptoide.com/api/7/apps/search?query=${encodeURIComponent(appInfo.title || pkg)}&limit=5`;
    const { data } = await axios.get(searchUrl, { timeout: 15000 });
    const list = data?.datalist?.list || [];
    const exact = list.find((item) => item.package === pkg) || list[0];
    const dlUrl = exact?.file?.path || exact?.file?.path_alt;
    if (typeof dlUrl === 'string' && dlUrl.startsWith('http')) {
      return { url: dlUrl, ext: 'apk', source: 'Aptoide' };
    }
  } catch (_) {}

  return null;
}

async function resolveFromFDroid(appId) {
  try {
    const apiUrl = `https://f-droid.org/api/v1/packages/${encodeURIComponent(appId)}`;
    const { data } = await axios.get(apiUrl, { timeout: 12000 });
    if (data && Array.isArray(data.packages) && data.packages.length > 0) {
      const latest = data.packages[0];
      if (latest.versionCode) {
        return {
          url: `https://f-droid.org/repo/${appId}_${latest.versionCode}.apk`,
          ext: 'apk',
          source: 'F-Droid'
        };
      }
    }
  } catch (_) {}

  return null;
}

async function resolveApkDownload(appInfo) {
  const fromAptoide = await resolveFromAptoide(appInfo);
  if (fromAptoide) return fromAptoide;

  const fromFdroid = await resolveFromFDroid(appInfo.appId);
  if (fromFdroid) return fromFdroid;

  return null;
}

async function downloadToTmp(url, fileName) {
  ensureTmpDir();
  const outPath = path.join(TMP_DIR, fileName);

  const response = await axios({
    method: 'GET',
    url,
    responseType: 'stream',
    timeout: 180000,
    maxRedirects: 8,
    headers: {
      'User-Agent':
        'Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 Chrome/124.0.0.0 Mobile Safari/537.36'
    }
  });

  const contentType = String(response.headers['content-type'] || '').toLowerCase();
  if (contentType.includes('text/html') || contentType.includes('application/json')) {
    throw new Error('La fuente no devolvió un paquete APK válido.');
  }

  let downloadedBytes = 0;
  const maxBytes = MAX_SIZE_MB * 1024 * 1024;

  await new Promise((resolve, reject) => {
    const writer = fs.createWriteStream(outPath);

    response.data.on('data', (chunk) => {
      downloadedBytes += chunk.length;
      if (downloadedBytes > maxBytes) {
        response.data.destroy();
        writer.destroy();
        reject(new Error(`El archivo supera el límite de ${MAX_SIZE_MB} MB.`));
      }
    });

    response.data.pipe(writer);
    writer.on('finish', resolve);
    writer.on('error', reject);
    response.data.on('error', reject);
  });

  const stats = fs.statSync(outPath);
  const sizeMb = stats.size / (1024 * 1024);
  if (stats.size < 1024) {
    cleanFile(outPath);
    throw new Error('El archivo descargado está vacío o incompleto.');
  }

  return { outPath, sizeMb: sizeMb.toFixed(2) };
}

const handler = async (m, extra = {}) => {
  const conn = extra.conn || extra.sock || extra.client;
  const chatId = m.chat || m.key?.remoteJid;
  if (!conn || !chatId) return;

  const cmdName = extractCommand(m, extra);
  if (cmdName !== 'gplay') return;

  const prefix = extra.usedPrefix || '.';
  const appName = extractQuery(m, extra);

  if (!appName) {
    await reactMsg(conn, chatId, m.key, '❓');
    return conn.sendMessage(
      chatId,
      {
        text: withSignature(
          `📦 *GOOGLE PLAY DOWNLOADER*\n\n` +
            `Escribe el nombre de la app:\n` +
            `• *${prefix}gplay* <nombre de la app>\n` +
            `Ejemplo: *${prefix}gplay* Clash of clans`
        )
      },
      { quoted: m }
    );
  }

  // 1. Acepta la petición
  await reactMsg(conn, chatId, m.key, '🫡');

  let tempFile = null;

  try {
    // 2. Cargando / buscando en Google Play
    await reactMsg(conn, chatId, m.key, '⏳');

    const foundAppId = await searchPlayStoreByName(appName);
    if (!foundAppId) {
      throw new Error(`No se encontró "${appName}" en Google Play.`);
    }

    const appInfo = await getPlayStoreDetails(foundAppId);

    const infoBody =
      `📲 *${appInfo.title}*\n` +
      `• *Dev:* ${appInfo.developer || 'Desconocido'}\n` +
      `• *Rating:* ⭐ ${appInfo.scoreText || 'N/A'}\n` +
      `• *Versión:* ${appInfo.version || 'Varia según dispositivo'}`;

    const caption = withSignature(infoBody);

    if (appInfo.icon) {
      await conn.sendMessage(chatId, { image: { url: appInfo.icon }, caption }, { quoted: m });
    } else {
      await conn.sendMessage(chatId, { text: caption }, { quoted: m });
    }

    if (appInfo.free === false) {
      await reactMsg(conn, chatId, m.key, '⚠️');
      await conn.sendMessage(
        chatId,
        {
          text: withSignature(
            `⚠️ *${appInfo.title}* es una aplicación de pago en Google Play, por lo que no tiene descarga pública gratuita.`
          )
        },
        { quoted: m }
      );
      return;
    }

    const source = await resolveApkDownload(appInfo);
    if (!source) {
      await reactMsg(conn, chatId, m.key, '⚠️');
      await conn.sendMessage(
        chatId,
        {
          text: withSignature(
            `⚠️ No se encontró un enlace de descarga disponible para *${appInfo.title}* (\`${appInfo.appId}\`).`
          )
        },
        { quoted: m }
      );
      return;
    }

    // 3. Descargando el archivo
    await reactMsg(conn, chatId, m.key, '📥');

    const safeTitle = appInfo.title.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 32);
    const fileName = `${safeTitle}.${source.ext}`;
    const downloaded = await downloadToTmp(source.url, fileName);
    tempFile = downloaded.outPath;

    await conn.sendMessage(
      chatId,
      {
        document: { url: tempFile },
        fileName,
        mimetype: 'application/vnd.android.package-archive',
        caption: withSignature(
          `✅ *${appInfo.title}* (${downloaded.sizeMb} MB)\n• *Fuente:* ${source.source}`
        )
      },
      { quoted: m }
    );

    // 4. Listo
    await reactMsg(conn, chatId, m.key, '✅');
  } catch (err) {
    await reactMsg(conn, chatId, m.key, '❌');
    await conn.sendMessage(
      chatId,
      { text: withSignature(`❌ *Error en .gplay:* ${err.message || err}`) },
      { quoted: m }
    );
  } finally {
    cleanFile(tempFile);
  }
};

handler.command = ['gplay'];
handler.tags = ['descargas'];
handler.help = ['gplay <nombre de la app>'];

module.exports = handler;
