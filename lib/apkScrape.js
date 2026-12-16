const dns = require('dns');
const { URL } = require('url');
const axios = require('axios');

let rawGplay = null;
try {
  rawGplay = require('google-play-scraper');
} catch (_) {}
const gplay = rawGplay && rawGplay.default ? rawGplay.default : rawGplay;

try {
  dns.setServers(['1.1.1.1', '8.8.8.8', '9.9.9.9']);
} catch (_) {}

const APK_MIRRORS = [
  'https://apkpure.com',
  'https://m.apkpure.com'
];

const DEFAULT_HEADERS = {
  'User-Agent':
    'Mozilla/5.0 (Linux; Android 13; Redmi Note 12 Pro) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Mobile Safari/537.36',
  Accept:
    'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8',
  'Accept-Language': 'es-ES,es;q=0.9,en;q=0.8'
};

function decodeHtml(str) {
  return String(str || '')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizeText(str) {
  return String(str || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9\s.-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function simplifyQuery(query) {
  return String(query || '')
    .replace(/\b(premium|mod|pro|apk|xapk|free|full|unlocked|latest|version)\b/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function isValidHttpUrl(candidate) {
  if (!candidate || typeof candidate !== 'string') return false;
  try {
    const parsed = new URL(candidate.trim());
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    if (!host || !host.includes('.') || /\.(apk|xapk|zip|rar|7z|exe)$/i.test(host)) {
      return false;
    }
    return true;
  } catch (_) {
    return false;
  }
}

function toAbsoluteUrl(href, hostBase) {
  if (!href) return null;
  const clean = String(href).trim();
  if (!clean || clean.startsWith('javascript:') || clean.startsWith('mailto:') || clean.startsWith('#')) {
    return null;
  }

  let resolved = null;
  if (/^https?:\/\//i.test(clean)) {
    resolved = clean;
  } else if (clean.startsWith('//')) {
    resolved = `https:${clean}`;
  } else {
    resolved = `${hostBase}${clean.startsWith('/') ? '' : '/'}${clean}`;
  }

  return isValidHttpUrl(resolved) ? resolved : null;
}

function isBlockedInstallerUrl(url) {
  if (!isValidHttpUrl(url)) return true;
  const low = String(url).toLowerCase();
  return (
    low.includes('happymod') ||
    low.includes('installer') ||
    low.includes('apkpure-app') ||
    low.includes('get_app') ||
    low.includes('/share') ||
    low.includes('/comment') ||
    low.includes('/privacy') ||
    low.includes('/dmca')
  );
}

async function getPlayMetadata(appTitle) {
  if (!gplay || typeof gplay.search !== 'function') return null;
  try {
    const res = await gplay.search({ term: appTitle, num: 1, lang: 'es', country: 've' });
    if (Array.isArray(res) && res.length) {
      return {
        title: res[0].title || null,
        icon: res[0].icon || null,
        version: res[0].version || null
      };
    }
  } catch (_) {}
  return null;
}

function extractSizeText(htmlStr) {
  const sizeMatch =
    String(htmlStr).match(/(\d+(?:[.,]\d+)?\s*(?:GB|MB|KB))/i) ||
    String(htmlStr).match(/File\s*Size[:\s]*<[^>]*>([^<]+)</i);
  return sizeMatch ? decodeHtml(sizeMatch[1]) : 'No especificado';
}

function extractVersionText(htmlStr) {
  const verMatch =
    String(htmlStr).match(/class=["'][^"']*version[^"']*["'][^>]*>([\s\S]*?)<\//i) ||
    String(htmlStr).match(/\bv?\d+\.\d+(?:\.\d+){0,3}\b/);
  return verMatch ? decodeHtml(verMatch[1] || verMatch[0]) : 'Última versión';
}

function extractPackageCandidates(htmlStr, hostBase) {
  const candidates = [];
  const seen = new Set();
  const attrMatches = [
    ...String(htmlStr).matchAll(
      /(?:href|data-url|data-href)=["']([^"']*(?:\.apk|\.xapk|\/download)[^"']*)["']/gi
    )
  ];

  for (const match of attrMatches) {
    const abs = toAbsoluteUrl(match[1], hostBase);
    if (abs && !isBlockedInstallerUrl(abs) && !seen.has(abs)) {
      seen.add(abs);
      const extMatch = abs.match(/\.(apk|xapk)(?:\?|$)/i);
      candidates.push({
        url: abs,
        ext: extMatch && extMatch[1].toLowerCase() === 'xapk' ? 'xapk' : 'apk'
      });
    }
  }

  return candidates;
}

async function verifyReachableDownload(url, referer) {
  if (!isValidHttpUrl(url) || isBlockedInstallerUrl(url)) return false;
  try {
    const res = await axios.head(url, {
      timeout: 12000,
      maxRedirects: 8,
      validateStatus: (s) => s >= 200 && s < 400,
      headers: {
        ...DEFAULT_HEADERS,
        ...(referer ? { Referer: referer } : {})
      }
    });
    const cType = String(res.headers['content-type'] || '').toLowerCase();
    return !cType.includes('text/html');
  } catch (_) {
    return false;
  }
}

function findBestAppPageUrl(searchHtml, hostBase, query, playMeta) {
  const htmlStr = String(searchHtml);
  const hostOrigin = new URL(hostBase).origin;
  const anchorMatches = [...htmlStr.matchAll(/<a\b[^>]*href=["']([^"'#?]+)["'][^>]*>([\s\S]*?)<\/a>/gi)];

  const refTitle = normalizeText((playMeta && playMeta.title) || query);
  const tokens = refTitle.split(/\s+/).filter((w) => w.length >= 3);

  let bestUrl = null;
  let bestScore = -1;

  for (const match of anchorMatches) {
    const abs = toAbsoluteUrl(match[1], hostBase);
    if (!abs) continue;

    let parsed;
    try {
      parsed = new URL(abs);
    } catch (_) {
      continue;
    }

    if (parsed.origin !== hostOrigin) continue;

    const pathname = parsed.pathname.toLowerCase();
    const segments = pathname.split('/').filter(Boolean);

    if (segments.length < 2) continue;
    if (
      pathname.startsWith('/search') ||
      pathname.startsWith('/tag') ||
      pathname.startsWith('/category') ||
      pathname.startsWith('/developer') ||
      pathname.startsWith('/login') ||
      pathname.startsWith('/register') ||
      pathname.includes('happymod')
    ) {
      continue;
    }

    const linkText = normalizeText(decodeHtml(match[2]));
    const hay = `${normalizeText(pathname)} ${linkText}`;

    let score = 0;
    if (refTitle && hay.includes(refTitle)) score += 10;
    for (const tk of tokens) {
      if (hay.includes(tk)) score += 4;
    }

    if (score > bestScore) {
      bestScore = score;
      bestUrl = abs;
    }
  }

  return bestScore > 0 ? bestUrl : null;
}

async function scrapeMirror(hostBase, query) {
  const searchUrl = `${hostBase}/search?q=${encodeURIComponent(query)}`;
  const { data: searchHtml } = await axios.get(searchUrl, {
    timeout: 18000,
    headers: DEFAULT_HEADERS
  });

  const playMeta = await getPlayMetadata(query);
  const pageUrl = findBestAppPageUrl(searchHtml, hostBase, query, playMeta);
  if (!pageUrl) return null;

  const { data: detailHtml } = await axios.get(pageUrl, {
    timeout: 18000,
    headers: DEFAULT_HEADERS
  });

  const detailStr = String(detailHtml);
  const h1Match = detailStr.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i);
  const scrapedTitle = h1Match
    ? decodeHtml(h1Match[1]).replace(/\s+(APK|XAPK|Download|for Android).*$/i, '').trim()
    : '';
  const title = (playMeta && playMeta.title) || scrapedTitle || query;

  let icon = playMeta && isValidHttpUrl(playMeta.icon) ? playMeta.icon : null;
  if (!icon) {
    const imgMatches = [...detailStr.matchAll(/<img[^>]+src=["']([^"']+)["']/gi)].map((m) => m[1]);
    const validImg = imgMatches.find((src) => {
      const abs = toAbsoluteUrl(src, hostBase);
      return abs && !abs.toLowerCase().includes('logo') && /\.(png|jpe?g|webp)/i.test(abs);
    });
    if (validImg) icon = toAbsoluteUrl(validImg, hostBase);
  }

  const version = (playMeta && playMeta.version) || extractVersionText(detailStr);
  const size = extractSizeText(detailStr);

  let validPkg = null;
  const candidates = extractPackageCandidates(detailStr, hostBase);

  for (const cand of candidates) {
    if (/\.(apk|xapk)(\?|$)/i.test(cand.url)) {
      const ok = await verifyReachableDownload(cand.url, pageUrl);
      if (ok) {
        validPkg = cand;
        break;
      }
    } else {
      try {
        const { data: dlHtml } = await axios.get(cand.url, {
          timeout: 18000,
          headers: { ...DEFAULT_HEADERS, Referer: pageUrl }
        });
        const subCands = extractPackageCandidates(dlHtml, hostBase);
        for (const sub of subCands) {
          if (/\.(apk|xapk)(\?|$)/i.test(sub.url)) {
            const ok = await verifyReachableDownload(sub.url, cand.url);
            if (ok) {
              validPkg = sub;
              break;
            }
          }
        }
        if (validPkg) break;
      } catch (_) {}
    }
  }

  return {
    title,
    version,
    size,
    icon,
    pageUrl,
    downloadUrl: validPkg ? validPkg.url : null,
    ext: validPkg ? validPkg.ext : 'apk'
  };
}

async function searchApk(query) {
  const candidates = Array.from(
    new Set([String(query || '').trim(), simplifyQuery(query)].filter(Boolean))
  );

  const customApi = process.env.APK_SOURCE_URL;
  if (customApi && isValidHttpUrl(customApi)) {
    for (const q of candidates) {
      try {
        const endpoint = `${customApi.replace(/\/+$/, '')}?q=${encodeURIComponent(q)}`;
        const { data } = await axios.get(endpoint, { timeout: 20000 });
        if (data && data.title) {
          const playMeta = await getPlayMetadata(data.title);
          return {
            title: data.title,
            version: data.version || (playMeta && playMeta.version) || 'Última versión',
            size: data.size || 'No especificado',
            icon: isValidHttpUrl(data.icon)
              ? data.icon
              : playMeta && playMeta.icon
                ? playMeta.icon
                : null,
            pageUrl: isValidHttpUrl(data.pageUrl) ? data.pageUrl : null,
            downloadUrl:
              isValidHttpUrl(data.url || data.downloadUrl) &&
              !isBlockedInstallerUrl(data.url || data.downloadUrl)
                ? data.url || data.downloadUrl
                : null,
            ext: data.ext === 'xapk' ? 'xapk' : 'apk'
          };
        }
      } catch (_) {}
    }
  }

  for (const q of candidates) {
    for (const host of APK_MIRRORS) {
      try {
        const item = await scrapeMirror(host, q);
        if (item) return item;
      } catch (_) {}
    }
  }

  return null;
}

module.exports = {
  DEFAULT_HEADERS,
  searchApk,
  isBlockedInstallerUrl,
  isValidHttpUrl
};
