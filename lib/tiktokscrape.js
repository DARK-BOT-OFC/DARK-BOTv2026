const axios = require('axios');

const HEADERS = {
  'User-Agent':
    'Mozilla/5.0 (Linux; Android 13; Redmi Note 12 Pro) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Mobile Safari/537.36',
  Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
  'Accept-Language': 'es-ES,es;q=0.9,en;q=0.8',
};

function decodeHtml(str = '') {
  let text = String(str)
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>');
  try {
    text = decodeURIComponent(text);
  } catch (_) {}
  return text;
}

function extractTikTokUrls(html) {
  const decoded = decodeHtml(html);
  let corpus = decoded;

  for (const m of decoded.matchAll(/[?&]uddg=([^&"'<> \n]+)/gi)) {
    try {
      corpus += '\n' + decodeURIComponent(m[1]);
    } catch (_) {}
  }

  const list = [];
  const seen = new Set();

  for (const m of corpus.matchAll(
    /https?:\/\/(?:www\.|m\.)?tiktok\.com\/@([A-Za-z0-9._-]+)\/video\/(\d{5,})/gi
  )) {
    const pageUrl = `https://www.tiktok.com/@${m[1]}/video/${m[2]}`;
    if (!seen.has(pageUrl)) {
      seen.add(pageUrl);
      list.push({
        title: `Video de @${m[1]}`,
        author: `@${m[1]}`,
        duration: 'N/A',
        pageUrl,
        coverUrl: '',
        videoUrl: '',
      });
    }
    if (list.length >= 10) return list;
  }

  for (const m of corpus.matchAll(
    /https?:\/\/(?:vm|vt)\.tiktok\.com\/([A-Za-z0-9_-]{4,})\/?/gi
  )) {
    const pageUrl = `https://vm.tiktok.com/${m[1]}/`;
    if (!seen.has(pageUrl)) {
      seen.add(pageUrl);
      list.push({
        title: `Video de TikTok (${m[1]})`,
        author: '@tiktok',
        duration: 'N/A',
        pageUrl,
        coverUrl: '',
        videoUrl: '',
      });
    }
    if (list.length >= 10) return list;
  }

  return list;
}

async function searchTikTok(query) {
  const queries = [
    `site:tiktok.com/video ${query}`,
    `tiktok video ${query}`,
    `${query} tiktok video`,
  ];

  for (const qRaw of queries) {
    const q = encodeURIComponent(qRaw);
    const urls = [
      `https://html.duckduckgo.com/html/?q=${q}`,
      `https://lite.duckduckgo.com/lite/?q=${q}`,
      `https://www.bing.com/search?q=${q}`,
    ];

    for (const url of urls) {
      try {
        const { data } = await axios.get(url, {
          headers: HEADERS,
          timeout: 18000,
        });
        const items = extractTikTokUrls(data);
        if (items.length > 0) return items;
      } catch (_) {}
    }
  }

  return [];
}

async function resolveTikTokVideo(pageUrl) {
  const { data: json } = await axios.get(
    `https://www.tikwm.com/api/?url=${encodeURIComponent(pageUrl)}&hd=1`,
    {
      headers: {
        'User-Agent': HEADERS['User-Agent'],
        Accept: 'application/json, text/plain, */*',
      },
      timeout: 22000,
    }
  );

  const d = json?.data;
  const rawVid = d?.hdplay || d?.play;
  if (json?.code !== 0 || !rawVid) {
    throw new Error('No se pudo obtener el enlace sin marca de agua.');
  }

  const fixUrl = (u) =>
    u && u.startsWith('http') ? u : u ? `https://www.tikwm.com${u}` : '';

  return {
    videoUrl: fixUrl(rawVid),
    coverUrl: fixUrl(d?.cover),
    pageUrl:
      d?.id && d?.author?.unique_id
        ? `https://www.tiktok.com/@${d.author.unique_id}/video/${d.id}`
        : pageUrl,
    title: String(d?.title || 'Video de TikTok').trim().slice(0, 120),
    author: d?.author?.nickname || d?.author?.unique_id || 'Desconocido',
    duration: d?.duration ? `${d.duration}s` : 'N/A',
  };
}

module.exports = {
  HEADERS,
  searchTikTok,
  resolveTikTokVideo,
};
