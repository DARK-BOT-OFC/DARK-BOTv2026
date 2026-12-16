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

const MIRROR_HOSTS = [
  'https://happymod.cloud',
  'https://happymod.com',
  'https://www.happymod.com',
  'https://m.happymod.com',
  'https://happymod.to'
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

function normalizeTerm(str) {
  return String(str || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\w\s-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function isValidHttpUrl(candidate) {
  if (!candidate || typeof candidate !== 'string') return false;
  try {
    const parsed = new URL(candidate.trim());
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    // Evita falsos hosts sin punto o con extensión de archivo como host (ej. upload.apk)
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

function isHappyModBrandImage(url) {
  const low = String(url || '').toLowerCase();
  return (
    !low ||
    low.includes('happymod') ||
    low.includes('hm-logo') ||
    low.includes('site-logo') ||
    low.includes('favicon') ||
    low.includes('sprite')
  );
}

function isHappyModInstallerUrl(url) {
  if (!isValidHttpUrl(url)) return true;
  const low = String(url || '').toLowerCase();
  return (
    low.includes('happymod') ||
    low.includes('hm_app') ||
    low.includes('hm-app') ||
    low.includes('app_download') ||
    low.includes('download_happymod') ||
    low.includes('get_app') ||
    low.includes('fast-download') ||
    low.includes('quick-download')
  );
}

function pickBestPackageUrl(htmlStr, queryTitle, hostBase) {
  const attrMatches = [
    ...String(htmlStr).matchAll(
      /(?:href|src|data-url|data-href|data-download)=["']([^"']+\.(?:apk|xapk)(?:\?[^"']*)?)["']/gi
    )
  ];

  const rawTextMatches = [
    ...String(htmlStr).matchAll(/https?:\/\/[^"'\s<>]+\.(?:apk|xapk)(?:\?[^"'\s<>]*)?/gi)
  ];

  const combined = [
    ...attrMatches.map((m) => toAbsoluteUrl(m[1], hostBase)),
    ...rawTextMatches.map((m) => (isValidHttpUrl(m[0]) ? m[0] : null))
  ].filter(Boolean);

  const cleanCandidates = combined
    .filter((u) => !isHappyModInstallerUrl(u))
    .map((u) => {
      const extMatch = u.match(/\.(apk|xapk)(?:\?|$)/i);
      return {
        url: u,
        ext: extMatch && extMatch[1].toLowerCase() === 'xapk' ? 'xapk' : 'apk'
      };
    });

  if (!cleanCandidates.length) return null;

  const keywords = normalizeTerm(queryTitle)
    .toLowerCase()
    .split(/\s+/)
    .filter((w) => w.length >= 3);

  const matchedByName = cleanCandidates.find((c) => {
    const lowUrl = c.url.toLowerCase();
    return keywords.some((kw) => lowUrl.includes(kw));
  });

  return matchedByName || cleanCandidates[0];
}

function findVersionSelectorPageUrl(detailHtml, pageUrl, hostBase) {
  const anchorRegex = /<a\b[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi;
  for (const match of String(detailHtml).matchAll(anchorRegex)) {
    const href = match[1];
    const text = decodeHtml(match[2]).toLowerCase();
    const lowHref = href.toLowerCase();

    if (
      text.includes('descargar la aplicación') ||
      text.includes('descarga rápida') ||
      lowHref.includes('happymod')
    ) {
      continue;
    }

    if (
      lowHref.includes('downloading.html') ||
      lowHref.includes('/download') ||
      lowHref.includes('version') ||
      text.includes('descargar (') ||
      text.includes('download (') ||
      text === 'descargar' ||
      text === 'download'
    ) {
      const abs = toAbsoluteUrl(href, hostBase);
      if (abs && !isHappyModInstallerUrl(abs)) return abs;
    }
  }

  const baseWithSlash = pageUrl.endsWith('/') ? pageUrl : `${pageUrl}/`;
  return toAbsoluteUrl(`${baseWithSlash}downloading.html`, hostBase);
}

function findModVariantPageUrls(versionListHtml, hostBase) {
  const found = [];
  const seen = new Set();
  const anchorRegex = /<a\b[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi;

  for (const match of String(versionListHtml).matchAll(anchorRegex)) {
    const href = match[1];
    const text = decodeHtml(match[2]);
    const lowText = text.toLowerCase();
    const lowHref = href.toLowerCase();

    if (
      lowText.includes('descarga rápida') ||
      lowText.includes('happymod app') ||
      lowHref.includes('happymod')
    ) {
      continue;
    }

    const isModOption =
      lowText.includes('mod apk') ||
      lowText.includes('descargar mod') ||
      lowHref.includes('mod');

    const isAnyApkOption =
      lowText.includes('descargar apk') ||
      lowHref.includes('download') ||
      lowHref.includes('downloading');

    if (isModOption || isAnyApkOption) {
      const fullUrl = toAbsoluteUrl(href, hostBase);
      if (fullUrl && !isHappyModInstallerUrl(fullUrl) && !seen.has(fullUrl)) {
        seen.add(fullUrl);
        found.push({
          url: fullUrl,
          label: text,
          priority: isModOption ? 1 : 2
        });
      }
    }
  }

  return found.sort((a, b) => a.priority - b.priority);
}

function extractModFeatures(detailStr) {
  const blockMatch =
    detailStr.match(
      /class=["'][^"']*(?:mod-info|mod_info|info-mod|des-mod|detail-desc)[^"']*["'][^>]*>([\s\S]*?)<\/div>/i
    ) || detailStr.match(/Información sobre el mod[\s\S]{0,600}?<\/(?:div|section|p)>/i);

  if (blockMatch) {
    const clean = decodeHtml(blockMatch[1])
      .replace(/Información sobre el mod[^:]*:/i, '')
      .trim();
    if (clean.length > 5) {
      return clean.slice(0, 220);
    }
  }

  return 'Mod desbloqueado (ver detalles en la ficha)';
}

async function getRealAppIcon(appTitle) {
  if (!gplay || typeof gplay.search !== 'function') return null;
  try {
    const res = await gplay.search({ term: appTitle, num: 1, lang: 'es', country: 've' });
    if (Array.isArray(res) && res.length && res[0].icon && !isHappyModBrandImage(res[0].icon)) {
      return res[0].icon;
    }
  } catch (_) {}
  return null;
}

async function resolveFinalDownloadFromVariant(variantUrl, refererUrl, title, hostBase) {
  if (!isValidHttpUrl(variantUrl)) return null;

  const { data: variantHtml, request, headers } = await axios.get(variantUrl, {
    timeout: 20000,
    maxRedirects: 8,
    headers: { ...DEFAULT_HEADERS, Referer: refererUrl }
  });

  const finalUrl = request?.res?.responseUrl || variantUrl;
  const contentType = String(headers['content-type'] || '').toLowerCase();

  if (
    !contentType.includes('text/html') &&
    !contentType.includes('application/json') &&
    !isHappyModInstallerUrl(finalUrl)
  ) {
    const extMatch = finalUrl.match(/\.(apk|xapk)(?:\?|$)/i);
    return {
      url: finalUrl,
      ext: extMatch && extMatch[1].toLowerCase() === 'xapk' ? 'xapk' : 'apk'
    };
  }

  const htmlStr = String(variantHtml);
  const directPicked = pickBestPackageUrl(htmlStr, title, hostBase);
  if (directPicked) return directPicked;

  const nextDownloadMatch = htmlStr.match(
    /(?:href|action|data-url|window\.location(?:\.href)?)\s*[=:]\s*["']([^"']*(?:download|apk|xapk|file|get)[^"']*)["']/i
  );

  if (nextDownloadMatch) {
    const candidate = toAbsoluteUrl(nextDownloadMatch[1], hostBase);
    if (candidate && !isHappyModInstallerUrl(candidate)) {
      const extMatch = candidate.match(/\.(apk|xapk)(?:\?|$)/i);
      return {
        url: candidate,
        ext: extMatch && extMatch[1].toLowerCase() === 'xapk' ? 'xapk' : 'apk'
      };
    }
  }

  return null;
}

async function scrapeFromHost(hostBase, term) {
  const queriesToTry = Array.from(new Set([term, normalizeTerm(term)].filter(Boolean)));

  for (const q of queriesToTry) {
    const searchUrl = `${hostBase}/search.html?q=${encodeURIComponent(q)}`;
    const { data: html } = await axios.get(searchUrl, {
      timeout: 18000,
      headers: DEFAULT_HEADERS
    });

    const rawHtml = String(html);
    const linkMatches = [
      ...rawHtml.matchAll(/href="(\/[a-zA-Z0-9_.-]+(?:\/[a-zA-Z0-9_.-]+){1,4}\/?)"/gi)
    ];

    const candidatePath = linkMatches
      .map((match) => match[1])
      .find((href) => {
        const low = href.toLowerCase();
        return (
          !low.startsWith('/search') &&
          !low.startsWith('/tag') &&
          !low.startsWith('/category') &&
          !low.startsWith('/categories') &&
          !low.startsWith('/top') &&
          !low.startsWith('/new') &&
          !low.startsWith('/post') &&
          !low.startsWith('/dmca') &&
          !low.startsWith('/privacy') &&
          !low.startsWith('/terms') &&
          !low.includes('happymod') &&
          (low.includes('mod') ||
            low.includes('apk') ||
            low.includes('com.') ||
            low.split('/').filter(Boolean).length >= 2)
        );
      });

    if (!candidatePath) continue;

    const pageUrl = toAbsoluteUrl(candidatePath, hostBase);
    if (!pageUrl) continue;

    const { data: detailHtml } = await axios.get(pageUrl, {
      timeout: 18000,
      headers: DEFAULT_HEADERS
    });

    const detailStr = String(detailHtml);
    const h1Match = detailStr.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i);
    const title = h1Match
      ? decodeHtml(h1Match[1]).replace(/\s+(Mod\s*APK|Mod|Apk|Download|Free).*$/i, '').trim() || q
      : q;

    let icon = await getRealAppIcon(title);

    if (!icon) {
      const imgMatches = [...detailStr.matchAll(/<img[^>]+src="([^"]+)"/gi)].map((m) => m[1]);
      const validImg = imgMatches.find((src) => {
        const full = toAbsoluteUrl(src, hostBase);
        return full && !isHappyModBrandImage(full) && /\.(png|jpe?g|webp)/i.test(full);
      });
      if (validImg) {
        icon = toAbsoluteUrl(validImg, hostBase);
      }
    }

    const verMatch =
      detailStr.match(/v\d+\.\d+(?:\.\d+){0,3}/i) ||
      detailStr.match(/Version:\s*<[^>]*>([^<]+)</i);
    const version = verMatch ? decodeHtml(verMatch[1] || verMatch[0]) : 'Última versión Mod';

    const modInfo = extractModFeatures(detailStr);

    let downloadUrl = null;
    let ext = 'apk';

    const selectorPageUrl = findVersionSelectorPageUrl(detailStr, pageUrl, hostBase);
    if (selectorPageUrl) {
      try {
        const { data: selectorHtml, request } = await axios.get(selectorPageUrl, {
          timeout: 18000,
          maxRedirects: 8,
          headers: { ...DEFAULT_HEADERS, Referer: pageUrl }
        });

        const finalSelectorUrl = request?.res?.responseUrl || selectorPageUrl;
        const variantPages = findModVariantPageUrls(selectorHtml, hostBase);

        for (const variant of variantPages) {
          try {
            const resolved = await resolveFinalDownloadFromVariant(
              variant.url,
              finalSelectorUrl,
              title,
              hostBase
            );
            if (resolved && isValidHttpUrl(resolved.url) && !isHappyModInstallerUrl(resolved.url)) {
              downloadUrl = resolved.url;
              ext = resolved.ext;
              break;
            }
          } catch (_) {}
        }

        if (!downloadUrl) {
          const fallbackPicked = pickBestPackageUrl(selectorHtml, title, hostBase);
          if (fallbackPicked && isValidHttpUrl(fallbackPicked.url)) {
            downloadUrl = fallbackPicked.url;
            ext = fallbackPicked.ext;
          }
        }
      } catch (_) {}
    }

    return {
      title,
      version,
      modInfo,
      icon,
      pageUrl,
      downloadUrl,
      ext
    };
  }

  return null;
}

async function searchHappyMod(term) {
  const customEndpoint = process.env.HAPPYMOD_API_URL || process.env.MOD_MIRROR_URL;
  if (customEndpoint) {
    const url = `${customEndpoint.replace(/\/+$/, '')}?q=${encodeURIComponent(term)}`;
    const { data } = await axios.get(url, { timeout: 20000 });
    if (data && data.title) {
      const realIcon =
        data.icon && !isHappyModBrandImage(data.icon)
          ? data.icon
          : await getRealAppIcon(data.title);
      const candidateUrl = data.url || data.downloadUrl || null;
      const safeUrl =
        candidateUrl && isValidHttpUrl(candidateUrl) && !isHappyModInstallerUrl(candidateUrl)
          ? candidateUrl
          : null;
      return {
        title: data.title,
        version: data.version || 'Mod Latest',
        modInfo: data.modInfo || 'Mod desbloqueado',
        icon: realIcon,
        pageUrl: isValidHttpUrl(data.pageUrl) ? data.pageUrl : null,
        downloadUrl: safeUrl,
        ext: data.ext === 'xapk' ? 'xapk' : 'apk'
      };
    }
  }

  let lastError = null;
  for (const host of MIRROR_HOSTS) {
    try {
      const result = await scrapeFromHost(host, term);
      if (result) return result;
    } catch (err) {
      lastError = err;
    }
  }

  if (lastError && lastError.code === 'ENOTFOUND') {
    throw new Error(
      'No se pudo resolver el dominio de mods desde esta red (ENOTFOUND). Revisa la conexión/DNS o configura HAPPYMOD_API_URL.'
    );
  }

  return null;
}

module.exports = {
  DEFAULT_HEADERS,
  searchHappyMod,
  isHappyModInstallerUrl,
  isValidHttpUrl
};
