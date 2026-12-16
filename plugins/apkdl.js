const fs = require('fs');
const path = require('path');
const axios = require('axios');
const {
  DEFAULT_HEADERS,
  searchApk,
  isBlockedInstallerUrl,
  isValidHttpUrl
} = require('../lib/apkScrape');

let BOT_SIGNATURE = '> ༒𝕯𐊅ℜ𝖐-𝕭𝖔𝖙⍉ꤲ';
try {
  const sigConfig = require('../config/botSignature');
  if (sigConfig && typeof sigConfig.BOT_SIGNATURE === 'string') {
    BOT_SIGNATURE = sigConfig.BOT_SIGNATURE;
  }
} catch (_) {}

const TMP_DIR = path.join(process.cwd(), 'tmp');
const MAX_SIZE_MB = 500;
const CONFIRM_TIMEOUT_MS = 60 * 1000;

if (!global.__darkbotApkPending) {
  global.__darkbotApkPending = new Map();
}
const pendingApk = global.__darkbotApkPending;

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

function getRawBody(m) {
  return String(
    m.body ||
      m.text ||
      m.msg?.conversation ||
      m.msg?.extendedTextMessage?.text ||
      m.message?.conversation ||
      m.message?.extendedTextMessage?.text ||
      ''
  ).trim();
}

function getSenderId(m) {
  return String(m.sender || m.key?.participant || m.key?.remoteJid || 'unknown').trim();
}

function clearPending(chatId, senderId) {
  const keys = [chatId, `${chatId}::${senderId}`];
  for (const k of keys) {
    const entry = pendingApk.get(k);
    if (entry && entry.timer) clearTimeout(entry.timer);
    pendingApk.delete(k);
  }
}

function savePending(conn, chatId, senderId, reqMsg, appData) {
  clearPending(chatId, senderId);
  const keys = [chatId, `${chatId}::${senderId}`];

  const timer = setTimeout(async () => {
    const current = pendingApk.get(chatId) || pendingApk.get(`${chatId}::${senderId}`);
    for (const k of keys) pendingApk.delete(k);

    if (current) {
      await reactMsg(conn, chatId, reqMsg.key, '⌛');
      try {
        await conn.sendMessage(
          chatId,
          {
            text: withSignature(
              `⌛ Tiempo agotado (1 min). Descarga de *${current.appData.title}* cancelada.`
            )
          },
          { quoted: reqMsg }
        );
      } catch (_) {}
    }
  }, CONFIRM_TIMEOUT_MS);

  for (const k of keys) {
    pendingApk.set(k, { appData, senderId, reqMsg, timer });
  }
}

function findPending(chatId, senderId) {
  const userKey = `${chatId}::${senderId}`;
  if (pendingApk.has(userKey)) return pendingApk.get(userKey);
  if (pendingApk.has(chatId)) return pendingApk.get(chatId);
  return null;
}

function extractCommand(m, extra = {}) {
  const rawBody = getRawBody(m);
  const dotMatch = rawBody.match(/^\.([a-zA-Z0-9_áéíóúÁÉÍÓÚ]+)/);
  if (dotMatch) return dotMatch[1].toLowerCase();
  if (
    typeof extra.usedPrefix === 'string' &&
    extra.usedPrefix === '.' &&
    typeof extra.command === 'string'
  ) {
    return extra.command.trim().toLowerCase();
  }
  return '';
}

function extractQuery(m, extra = {}) {
  if (typeof extra.text === 'string' && extra.text.trim()) return extra.text.trim();
  if (Array.isArray(extra.args) && extra.args.length) return extra.args.join(' ').trim();
  const rawBody = getRawBody(m);
  const match = rawBody.match(/^\.apkdl\s+([\s\S]+)$/i);
  return match ? match[1].trim() : '';
}

async function downloadByStream(url, fileName, referer) {
  if (!isValidHttpUrl(url) || isBlockedInstallerUrl(url)) {
    throw new Error('Enlace de descarga no válido o bloqueado.');
  }

  ensureTmpDir();
  const outPath = path.join(TMP_DIR, fileName);

  const response = await axios({
    method: 'GET',
    url,
    responseType: 'stream',
    timeout: 180000,
    maxRedirects: 8,
    headers: {
      ...DEFAULT_HEADERS,
      ...(referer ? { Referer: referer } : {})
    }
  });

  const finalUrl = response.request?.res?.responseUrl || url;
  if (isBlockedInstallerUrl(finalUrl)) {
    if (response.data && typeof response.data.destroy === 'function') {
      response.data.destroy();
    }
    throw new Error('La fuente redirigió a un instalador no permitido.');
  }

  const contentType = String(response.headers['content-type'] || '').toLowerCase();
  if (contentType.includes('text/html') || contentType.includes('application/json')) {
    throw new Error('La fuente devolvió una página web en lugar del archivo APK/XAPK.');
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
  if (stats.size < 1024) {
    cleanFile(outPath);
    throw new Error('El archivo descargado está vacío o corrupto.');
  }

  return {
    outPath,
    sizeMb: (stats.size / (1024 * 1024)).toFixed(2)
  };
}

async function executeApkDownload(conn, chatId, m, appData) {
  let tempFile = null;

  try {
    if (!appData.downloadUrl) {
      await reactMsg(conn, chatId, m.key, '⚠️');
      await conn.sendMessage(
        chatId,
        {
          text: withSignature(
            `⚠️ No se obtuvo un enlace directo de descarga para *${appData.title}*.\n` +
              (appData.pageUrl ? `• *Ficha:* ${appData.pageUrl}` : '')
          )
        },
        { quoted: m }
      );
      return;
    }

    await reactMsg(conn, chatId, m.key, '📥');

    const safeName = appData.title.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 32);
    const fileName = `${safeName}.${appData.ext}`;
    const downloaded = await downloadByStream(appData.downloadUrl, fileName, appData.pageUrl);
    tempFile = downloaded.outPath;

    await conn.sendMessage(
      chatId,
      {
        document: { url: tempFile },
        fileName,
        mimetype:
          appData.ext === 'xapk'
            ? 'application/octet-stream'
            : 'application/vnd.android.package-archive',
        caption: withSignature(`✅ *${appData.title}* (${downloaded.sizeMb} MB)`)
      },
      { quoted: m }
    );

    await reactMsg(conn, chatId, m.key, '✅');
  } catch (err) {
    await reactMsg(conn, chatId, m.key, '❌');
    await conn.sendMessage(
      chatId,
      { text: withSignature(`❌ *Error al descargar:* ${err.message || err}`) },
      { quoted: m }
    );
  } finally {
    cleanFile(tempFile);
  }
}

async function handleDecision(conn, chatId, senderId, m, decision) {
  const found = findPending(chatId, senderId);
  if (!found) return false;

  clearPending(chatId, senderId);

  if (decision === 'no') {
    await reactMsg(conn, chatId, m.key, '🚫');
    await conn.sendMessage(
      chatId,
      { text: withSignature(`🚫 Descarga de *${found.appData.title}* cancelada.`) },
      { quoted: m }
    );
    return true;
  }

  await reactMsg(conn, chatId, m.key, '🫡');
  await executeApkDownload(conn, chatId, m, found.appData);
  return true;
}

const handler = async (m, extra = {}) => {
  const conn = extra.conn || extra.sock || extra.client;
  const chatId = m.chat || m.key?.remoteJid;
  if (!conn || !chatId) return;

  const cmdName = extractCommand(m, extra);
  const senderId = getSenderId(m);

  if (cmdName === 'si' || cmdName === 'sí') {
    await handleDecision(conn, chatId, senderId, m, 'si');
    return;
  }
  if (cmdName === 'no') {
    await handleDecision(conn, chatId, senderId, m, 'no');
    return;
  }

  if (cmdName !== 'apkdl') return;

  const query = extractQuery(m, extra);
  if (!query) {
    await reactMsg(conn, chatId, m.key, '❓');
    return conn.sendMessage(
      chatId,
      {
        text: withSignature(
          `📦 *APK DOWNLOADER*\n\n` +
            `Busca una app o juego:\n` +
            `• *.apkdl* <nombre>\n` +
            `Ejemplo: *.apkdl* ZArchiver`
        )
      },
      { quoted: m }
    );
  }

  await reactMsg(conn, chatId, m.key, '🫡');

  try {
    await reactMsg(conn, chatId, m.key, '⏳');

    const appData = await searchApk(query);
    if (!appData) {
      throw new Error(`No se encontraron resultados para "${query}".`);
    }

    savePending(conn, chatId, senderId, m, appData);

    await reactMsg(conn, chatId, m.key, '🤔');

    const body =
      `📦 *${appData.title}*\n` +
      `• *Versión:* ${appData.version}\n` +
      `• *Peso:* ${appData.size}\n\n` +
      `Tienes *1 minuto* para confirmar:\n` +
      `• Responde *.si* para descargar\n` +
      `• Responde *.no* para cancelar`;

    const caption = withSignature(body);

    if (appData.icon) {
      await conn.sendMessage(chatId, { image: { url: appData.icon }, caption }, { quoted: m });
    } else {
      await conn.sendMessage(chatId, { text: caption }, { quoted: m });
    }
  } catch (err) {
    await reactMsg(conn, chatId, m.key, '❌');
    await conn.sendMessage(
      chatId,
      { text: withSignature(`❌ *Error en .apkdl:* ${err.message || err}`) },
      { quoted: m }
    );
  }
};

handler.before = async (m, extra = {}) => {
  const conn = extra.conn || extra.sock || extra.client;
  const chatId = m.chat || m.key?.remoteJid;
  if (!conn || !chatId) return false;

  const raw = getRawBody(m).toLowerCase();
  if (raw !== '.si' && raw !== '.sí' && raw !== '.no') return false;

  const senderId = getSenderId(m);
  const decision = raw === '.no' ? 'no' : 'si';
  return handleDecision(conn, chatId, senderId, m, decision);
};

handler.command = ['apkdl', 'si', 'sí', 'no'];
handler.tags = ['descargas'];
handler.help = ['apkdl <nombre de la app>'];

module.exports = handler;
