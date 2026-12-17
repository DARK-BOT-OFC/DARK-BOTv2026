const fs = require('fs');
const path = require('path');
const { exec } = require('child_process');
const util = require('util');
const axios = require('axios');
const execAsync = util.promisify(exec);

const { HEADERS, searchTikTok, resolveTikTokVideo } = require('../lib/tiktokScrape');

const sigModule = require('../config/botSignature');
const BOT_SIGNATURE =
  (typeof sigModule === 'string' && sigModule) ||
  sigModule?.BOT_SIGNATURE ||
  sigModule?.default ||
  '> ༒𝕯𐊅ℜ𝖐-𝕭𝖔𝖙⍉ꤲ';

const sessions = new Map();
const TTL_MS = 5 * 60 * 1000;

const REACTIONS = {
  search: '🔎',
  found: '✅',
  next: '⏭️',
  download: '⏳',
  done: '🎬',
  cancel: '🛑',
  error: '❌',
  warn: '⚠️',
};

async function reactMsg(conn, jid, m, emoji) {
  if (!m?.key || !emoji) return;
  try {
    await conn.sendMessage(jid, { react: { text: emoji, key: m.key } });
  } catch (_) {}
}

function getSession(jid) {
  const s = sessions.get(jid);
  if (!s) return null;
  if (Date.now() > s.expiresAt) {
    sessions.delete(jid);
    return null;
  }
  return s;
}

async function sendCard(conn, jid, s, quoted) {
  const item = s.items[s.index];
  if (!item.loaded && item.pageUrl) {
    item.loaded = true;
    try {
      Object.assign(item, await resolveTikTokVideo(item.pageUrl));
    } catch (_) {}
  }

  const text =
    `╭─❲ 𝕯𐊅ℜ𝖐-𝕭𝖔𝖙⍉ꤲ ❭─▰\n` +
    `│ 🔍 *Búsqueda:* ${s.query}\n` +
    `│ 📌 *Resultado:* ${s.index + 1} de ${s.items.length}\n` +
    `│ 🎬 *Título:* ${item.title}\n` +
    `│ 👤 *Autor:* ${item.author}\n` +
    `│ ⏱️ *Duración:* ${item.duration}\n` +
    `│ 🔗 *Enlace:* ${item.pageUrl}\n` +
    `│\n` +
    `│ *.1* ➔ Descargar video\n` +
    `│ *.2* ➔ Siguiente resultado\n` +
    `│ *.3* ➔ Cancelar y cerrar\n` +
    `╰─────────────────▰\n` +
    `${BOT_SIGNATURE}`;

  if (item.coverUrl) {
    try {
      return await conn.sendMessage(jid, { image: { url: item.coverUrl }, caption: text }, { quoted });
    } catch (_) {}
  }
  await conn.sendMessage(jid, { text }, { quoted });
}

async function downloadVideo(conn, jid, item, quoted) {
  const tmpDir = path.join(process.cwd(), 'tmp');
  if (!fs.existsSync(tmpDir)) fs.mkdirSync(tmpDir, { recursive: true });

  const id = `ttb_${Date.now()}`;
  const rawPath = path.join(tmpDir, `${id}_raw.mp4`);
  const outPath = path.join(tmpDir, `${id}.mp4`);

  const clean = () => {
    for (const f of [rawPath, outPath]) {
      try {
        if (fs.existsSync(f)) fs.unlinkSync(f);
      } catch (_) {}
    }
  };

  try {
    await reactMsg(conn, jid, quoted, REACTIONS.download);
    await conn.sendMessage(jid, { text: `*_⏳ Descargando "${item.title}"..._*` }, { quoted });

    if (!item.videoUrl) {
      Object.assign(item, await resolveTikTokVideo(item.pageUrl));
    }

    const res = await axios.get(item.videoUrl, {
      responseType: 'arraybuffer',
      headers: { 'User-Agent': HEADERS['User-Agent'], Referer: 'https://www.tikwm.com/' },
      timeout: 45000,
    });

    fs.writeFileSync(rawPath, Buffer.from(res.data));
    await execAsync(
      `ffmpeg -y -i "${rawPath}" -c:v libx264 -preset veryfast -crf 24 -c:a aac -b:a 128k -movflags +faststart "${outPath}"`
    );

    const fileToSend = fs.existsSync(outPath) ? outPath : rawPath;
    await conn.sendMessage(
      jid,
      {
        video: { url: fileToSend },
        mimetype: 'video/mp4',
        caption: `🎬 *${item.title}*\n👤 *Autor:* ${item.author}\n${BOT_SIGNATURE}`,
      },
      { quoted }
    );

    await reactMsg(conn, jid, quoted, REACTIONS.done);
    await conn.sendMessage(jid, { text: `✅ *Descarga terminada y sesión cerrada.*\n${BOT_SIGNATURE}` }, { quoted });
    clean();
  } catch (e) {
    clean();
    throw e;
  }
}

module.exports = {
  command: ['ttb', '1', '2', '3'],
  help: ['ttb <búsqueda>', '1', '2', '3'],
  tags: ['search', 'downloader'],

  async run(sock, senderNumber, m, args, extra) {
    const jid = m.chat || m.key.remoteJid;
    const conn = extra?.conn || sock;
    const cmd = String(extra?.commandName || '').toLowerCase();

    if (cmd === '1') {
      const s = getSession(jid);
      if (!s) {
        await reactMsg(conn, jid, m, REACTIONS.warn);
        return conn.sendMessage(jid, { text: `*[❗] No hay búsqueda activa. Usa *.ttb <búsqueda>*.*\n${BOT_SIGNATURE}` }, { quoted: m });
      }
      const item = s.items[s.index];
      sessions.delete(jid);
      try {
        return await downloadVideo(conn, jid, item, m);
      } catch (e) {
        console.error('❌ Error .1 (.ttb):', e);
        await reactMsg(conn, jid, m, REACTIONS.error);
        return conn.sendMessage(jid, { text: `*[❗] No se pudo descargar el video.*\n${BOT_SIGNATURE}` }, { quoted: m });
      }
    }

    if (cmd === '2') {
      const s = getSession(jid);
      if (!s) {
        await reactMsg(conn, jid, m, REACTIONS.warn);
        return conn.sendMessage(jid, { text: `*[❗] No hay búsqueda activa. Usa *.ttb <búsqueda>*.*\n${BOT_SIGNATURE}` }, { quoted: m });
      }
      if (s.index + 1 < s.items.length) {
        s.index += 1;
        s.expiresAt = Date.now() + TTL_MS;
        await reactMsg(conn, jid, m, REACTIONS.next);
        await conn.sendMessage(
          jid,
          { text: `*_⏭️ Confirmación: pasando al resultado ${s.index + 1} de ${s.items.length}..._*` },
          { quoted: m }
        );
        return sendCard(conn, jid, s, m);
      }
      sessions.delete(jid);
      await reactMsg(conn, jid, m, REACTIONS.found);
      return conn.sendMessage(
        jid,
        { text: `✅ *Búsqueda terminada: no hay más resultados para "${s.query}".*\n${BOT_SIGNATURE}` },
        { quoted: m }
      );
    }

    if (cmd === '3') {
      const s = getSession(jid);
      sessions.delete(jid);
      await reactMsg(conn, jid, m, REACTIONS.cancel);
      return conn.sendMessage(
        jid,
        { text: `🛑 *Confirmación: búsqueda cancelada${s ? ` para "${s.query}"` : ''} y plugin cerrado.*\n${BOT_SIGNATURE}` },
        { quoted: m }
      );
    }

    const query = Array.isArray(args) ? args.join(' ').trim() : '';
    if (!query) {
      await reactMsg(conn, jid, m, REACTIONS.warn);
      return conn.sendMessage(
        jid,
        { text: `*[❗] Usa: *.ttb <búsqueda>* (ej. \`.ttb canserbero llovia\`)*\n${BOT_SIGNATURE}` },
        { quoted: m }
      );
    }

    try {
      await reactMsg(conn, jid, m, REACTIONS.search);
      await conn.sendMessage(jid, { text: `*_🔎 Buscando "${query}" en TikTok..._*` }, { quoted: m });

      const items = await searchTikTok(query);
      if (!items.length) {
        await reactMsg(conn, jid, m, REACTIONS.error);
        return conn.sendMessage(
          jid,
          { text: `*[❗] No se encontraron resultados para '${query}'. Realiza otra búsqueda.*\n${BOT_SIGNATURE}`
 },
          { quoted: m }
        );
      }

      const s = { query, items, index: 0, expiresAt: Date.now() + TTL_MS };
      sessions.set(jid, s);

      await reactMsg(conn, jid, m, REACTIONS.found);
      await conn.sendMessage(
        jid,
        { text: `*_✅ Confirmación: se encontraron ${items.length} resultado(s) para "${query}"._*` },
        { quoted: m }
      );
      await sendCard(conn, jid, s, m);
    } catch (e) {
      console.error('❌ Error .ttb:', e);
      await reactMsg(conn, jid, m, REACTIONS.error);
      await conn.sendMessage(
        jid,
        { text: `*[❗] No se encontraron resultados válidos para "${query}".*\n${BOT_SIGNATURE}` },
        { quoted: m }
      );
    }
  },
};
