const INTERNAL_PAGES = {
  start: 'Новая вкладка',
  'whats-new': 'Обзор 6.2',
  museum: 'Музей KarrentaOS',
  guide: 'Руководство',
  discover: 'Karrenta',
  history: 'История',
  bookmarks: 'Закладки',
  downloads: 'Загрузки',
};

const ENGINE_NAMES = new Set(['duckduckgo', 'wikipedia', 'google']);

export function isSafeExternalUrl(url) {
  if (typeof url !== 'string') return false;
  const input = url.trim();
  if (!input || !/^https?:\/\//i.test(input)) return false;
  try {
    const parsed = new URL(input);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false;
    return !(parsed.username || parsed.password);
  } catch {
    return false;
  }
}

export function isLikelyUrl(value) {
  const input = String(value || '').trim();
  if (!input || /\s/.test(input)) return false;
  if (/^karrenta:\/\/(start|whats-new|museum|guide|discover|history|bookmarks|downloads)$/i.test(input)) return true;
  if (/^karrenta:\/\/search\?/i.test(input)) return true;
  if (/^https?:\/\//i.test(input)) return true;
  return /^(localhost|(?:[a-z\d-]+\.)+[a-z\d-]{2,})(:\d+)?([/?#].*)?$/i.test(input);
}

export function searchUrl(query, engine = 'duckduckgo') {
  const q = String(query || '').trim();
  const normalized = String(engine || '').toLowerCase();
  const eng = ENGINE_NAMES.has(normalized) ? normalized : 'duckduckgo';
  return `karrenta://search?q=${encodeURIComponent(q)}&engine=${encodeURIComponent(eng)}`;
}

export function parseSearchUrl(url) {
  if (typeof url !== 'string') return null;
  const input = url.trim();
  if (!input) return null;
  if (/^karrenta:\/\/search\?/i.test(input)) {
    try {
      const parsed = new URL(input);
      const q = (parsed.searchParams.get('q') || '').trim();
      if (!q) return null;
      const rawEng = (parsed.searchParams.get('engine') || '').toLowerCase();
      const engine = ENGINE_NAMES.has(rawEng) ? rawEng : 'duckduckgo';
      return { query: q, engine };
    } catch {
      return null;
    }
  }
  try {
    const parsed = new URL(input);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    if (parsed.username || parsed.password) return null;
    const host = parsed.hostname.replace(/^www\./i, '').toLowerCase();
    const q = (parsed.searchParams.get('q') || '').trim();
    if (!q) return null;
    if (host === 'google.com' && parsed.pathname === '/search') {
      return { query: q, engine: 'google' };
    }
    if (host === 'duckduckgo.com' && (parsed.pathname === '/' || parsed.pathname === '')) {
      return { query: q, engine: 'duckduckgo' };
    }
    return null;
  } catch {
    return null;
  }
}

export function proxyUrlFor(url, token = '', nonce = 0) {
  const params = new URLSearchParams();
  params.set('url', String(url || ''));
  if (token) params.set('t', String(token));
  if (Number(nonce) > 0) params.set('_r', String(nonce));
  return `/browser/proxy?${params.toString()}`;
}

export function resolveAddress(value, engine = 'google') {
  const input = String(value || '').trim();
  if (!input) return null;
  if (/^karrenta:\/\/(start|whats-new|museum|guide|discover|history|bookmarks|downloads)$/i.test(input)) return input.toLowerCase();
  if (/^karrenta:\/\/search\?/i.test(input)) {
    try {
      const parsed = new URL(input);
      const q = (parsed.searchParams.get('q') || '').trim();
      if (!q) return null;
      const rawEng = (parsed.searchParams.get('engine') || '').toLowerCase();
      let out = `karrenta://search?q=${encodeURIComponent(q)}`;
      if (rawEng && ENGINE_NAMES.has(rawEng)) out += `&engine=${encodeURIComponent(rawEng)}`;
      return out;
    } catch {
      return null;
    }
  }
  if (/^[a-z][a-z\d+.-]*:/i.test(input) && !/^https?:\/\//i.test(input)) return null;
  let url;
  if (/^https?:\/\//i.test(input)) url = input;
  else if (/^(localhost|(?:[a-z\d-]+\.)+[a-z\d-]{2,})(:\d+)?([/?#].*)?$/i.test(input)) url = 'https://' + input;
  else return (engine === 'duckduckgo' ? 'https://duckduckgo.com/?q=' : 'https://www.google.com/search?q=') + encodeURIComponent(input);
  try {
    const parsed = new URL(url);
    return parsed.username || parsed.password ? null : parsed.href;
  } catch {
    return null;
  }
}

export function siteLabel(url) {
  if (!url || typeof url !== 'string') return 'Страница';
  if (url.startsWith('karrenta://search?')) {
    const parsed = parseSearchUrl(url);
    if (parsed?.query) {
      const full = 'Поиск: ' + parsed.query;
      return full.length > 30 ? full.slice(0, 29).trimEnd() + '…' : full;
    }
    return 'Поиск';
  }
  if (url.startsWith('karrenta://')) return INTERNAL_PAGES[url.slice(11)] || 'Karrenta';
  try {
    const parsed = new URL(url);
    return parsed.hostname.replace(/^www\./, '');
  } catch {
    return 'Страница';
  }
}

export function closeBrowserTab(browser, index) {
  if (!Number.isInteger(index) || index < 0 || index >= browser.tabs.length) return;
  browser.tabs.splice(index, 1);
  if (index < browser.active) browser.active--;
  if (!browser.tabs.length) browser.tabs.push({ url: 'karrenta://start', title: '', loading: false, reader: false, zoom: 100, nonce: 0, history: ['karrenta://start'], position: 0 });
  browser.active = Math.max(0, Math.min(browser.active, browser.tabs.length - 1));
}
