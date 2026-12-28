import { local, api } from '../shared.js';
import {
  resolveAddress,
  closeBrowserTab,
  isLikelyUrl,
  searchUrl,
  parseSearchUrl,
  isSafeExternalUrl,
  siteLabel,
} from './routing.js';
import { renderBrowserView } from './view.js';

let engineCheckPromise = null;

function ensureBrowserLocal() {
  local.browser.engineStatus ||= { checked: false, available: false, token: '', version: '' };
  local.browser.searchCache ||= {};
  local.browser.readerCache ||= {};
  if (!Array.isArray(local.browser.tabs) || !local.browser.tabs.length) {
    local.browser.tabs = [{ url: 'karrenta://start', title: '', loading: false, reader: false, zoom: 100, nonce: 0, history: ['karrenta://start'], position: 0 }];
    local.browser.active = 0;
  }
  return local.browser;
}

function currentTab() {
  ensureBrowserLocal();
  const idx = Math.max(0, Math.min(local.browser.active || 0, local.browser.tabs.length - 1));
  local.browser.active = idx;
  return local.browser.tabs[idx];
}

function currentSearchLang() {
  return String(api?.state?.settings?.language || 'ru').trim().toLowerCase() || 'ru';
}

function legacySearchKey(query, engine) {
  const eng = engine === 'wikipedia' ? 'wikipedia' : 'duckduckgo';
  return `${eng}:${String(query || '').trim()}`;
}

function searchKey(query, engine, lang = currentSearchLang()) {
  const eng = engine === 'wikipedia' ? 'wikipedia' : 'duckduckgo';
  const l = String(lang || 'ru').trim().toLowerCase() || 'ru';
  return `${eng}:${l}:${String(query || '').trim()}`;
}

function syncLegacySearchSlot(br, query, engine, lang = currentSearchLang()) {
  const key = searchKey(query, engine, lang);
  const legacy = legacySearchKey(query, engine);
  if (br.searchCache[key]) br.searchCache[legacy] = br.searchCache[key];
  else delete br.searchCache[legacy];
}

export function ensureBrowserEngine() {
  const br = ensureBrowserLocal();
  if (br.engineStatus.checked) return Promise.resolve(br.engineStatus);
  if (engineCheckPromise) return engineCheckPromise;
  if (typeof fetch !== 'function') {
    br.engineStatus = { checked: true, available: false, token: '', version: '' };
    return Promise.resolve(br.engineStatus);
  }
  engineCheckPromise = fetch('/browser/status', { cache: 'no-store' })
    .then(async res => {
      if (!res.ok) throw new Error('status');
      const ct = res.headers?.get?.('content-type') || '';
      if (ct && !ct.includes('json')) throw new Error('non-json');
      const data = await res.json();
      if (data && data.ok === true && data.engine === 'rust') {
        br.engineStatus = {
          checked: true,
          available: true,
          token: String(data.token || ''),
          version: String(data.version || ''),
        };
        api?.refresh?.('browser');
      } else {
        br.engineStatus = { checked: true, available: false, token: '', version: '' };
      }
      return br.engineStatus;
    })
    .catch(() => {
      br.engineStatus = { checked: true, available: false, token: '', version: '' };
      return br.engineStatus;
    })
    .finally(() => {
      engineCheckPromise = null;
    });
  return engineCheckPromise;
}

export function loadBrowserSearch(query, engine = 'duckduckgo', force = false) {
  const br = ensureBrowserLocal();
  const q = String(query || '').trim();
  const eng = engine === 'wikipedia' ? 'wikipedia' : 'duckduckgo';
  if (!q) return Promise.resolve(null);
  const lang = currentSearchLang();
  const key = searchKey(q, eng, lang);
  const legacy = legacySearchKey(q, eng);
  if (!force && br.searchCache[key]?.loading) return Promise.resolve(br.searchCache[key]);
  br.searchCache[key] = { loading: true, error: '', source: eng, results: [] };
  if (currentSearchLang() === lang) br.searchCache[legacy] = br.searchCache[key];
  api?.refresh?.('browser');
  if (typeof fetch !== 'function') {
    br.searchCache[key] = { loading: false, error: 'Поиск недоступен в этом окружении.', source: eng, results: [] };
    if (currentSearchLang() === lang) br.searchCache[legacy] = br.searchCache[key];
    return Promise.resolve(br.searchCache[key]);
  }
  const url = `/browser/search?q=${encodeURIComponent(q)}&engine=${encodeURIComponent(eng)}&lang=${encodeURIComponent(lang)}`;
  return fetch(url, { cache: 'no-store' })
    .then(async res => {
      const ct = res.headers?.get?.('content-type') || '';
      if (ct && !ct.includes('json')) throw new Error('Сервер вернул некорректный ответ');
      const data = await res.json();
      if (!res.ok || data?.ok === false) {
        throw new Error(data?.error || 'Не удалось выполнить поиск');
      }
      const results = Array.isArray(data?.results) ? data.results : [];
      br.searchCache[key] = {
        loading: false,
        error: '',
        source: String(data?.source || eng),
        results,
      };
      if (currentSearchLang() === lang) br.searchCache[legacy] = br.searchCache[key];
    })
    .catch(err => {
      br.searchCache[key] = {
        loading: false,
        error: String(err?.message || 'Ошибка поиска'),
        source: eng,
        results: [],
      };
      if (currentSearchLang() === lang) br.searchCache[legacy] = br.searchCache[key];
    })
    .finally(() => {
      api?.refresh?.('browser');
    });
}

export function loadBrowserReader(url, force = false) {
  const br = ensureBrowserLocal();
  const target = String(url || '').trim();
  if (!isSafeExternalUrl(target)) return Promise.resolve(null);
  if (!force && br.readerCache[target]?.loading) return Promise.resolve(br.readerCache[target]);
  br.readerCache[target] = { loading: true, error: '', article: null };
  api?.refresh?.('browser');
  if (typeof fetch !== 'function') {
    br.readerCache[target] = { loading: false, error: 'Режим чтения недоступен.', article: null };
    return Promise.resolve(br.readerCache[target]);
  }
  const endpoint = `/browser/reader?url=${encodeURIComponent(target)}`;
  return fetch(endpoint, { cache: 'no-store' })
    .then(async res => {
      const ct = res.headers?.get?.('content-type') || '';
      if (ct && !ct.includes('json')) throw new Error('Сервер вернул некорректный ответ');
      const data = await res.json();
      if (!res.ok || data?.ok === false) {
        throw new Error(data?.error || 'Не удалось извлечь текст статьи');
      }
      const article = data?.article && typeof data.article === 'object'
        ? data.article
        : {
            title: data?.title || siteLabel(target),
            site: data?.site || siteLabel(target),
            description: data?.description || '',
            blocks: Array.isArray(data?.blocks) ? data.blocks : [],
          };
      br.readerCache[target] = { loading: false, error: '', article };
    })
    .catch(err => {
      br.readerCache[target] = {
        loading: false,
        error: String(err?.message || 'Не удалось загрузить режим чтения'),
        article: null,
      };
    })
    .finally(() => {
      api?.refresh?.('browser');
    });
}

function updateActiveTabMetaDom(tab) {
  if (typeof document === 'undefined') return;
  const span = document.querySelector('.browser-tab.active-tab > button:first-child > span');
  if (span && tab.title) span.textContent = tab.title;
  const bar = document.querySelector('.br-progress');
  if (bar) {
    bar.classList.remove('is-loading');
    bar.classList.add('is-done');
  }
}

function installBrowserBridge() {
  if (typeof window === 'undefined' || globalThis.__karrentaBrowserBridgeBound) return;
  globalThis.__karrentaBrowserBridgeBound = true;
  window.addEventListener('message', e => {
    const data = e?.data;
    if (!data || typeof data !== 'object') return;
    if (data.type !== 'karrenta-browser-nav' && data.type !== 'karrenta-browser-meta') return;
    if (typeof document !== 'undefined') {
      const frame = document.querySelector('.br-frame');
      if (!frame || !frame.contentWindow || e.source !== frame.contentWindow) return;
    }
    if (data.type === 'karrenta-browser-nav') {
      if (!isSafeExternalUrl(data.url)) return;
      navigateBrowser(data.url, { newTab: Boolean(data.newTab) });
      api?.refresh?.('browser');
      return;
    }
    if (data.type === 'karrenta-browser-meta') {
      const tab = currentTab();
      if (!tab) return;
      const title = typeof data.title === 'string' ? data.title.trim().slice(0, 80) : '';
      if (title) tab.title = title;
      tab.loading = false;
      updateActiveTabMetaDom(tab);
      saveBrowser();
    }
  });
}

installBrowserBridge();

export function navigateBrowser(value, options = {}) {
  const br = ensureBrowserLocal();
  const raw = String(value || '').trim();
  if(/^karrenta:\/\/museum\/?$/i.test(raw)){queueMicrotask(()=>api.open('museum'));return;}
  if (!raw) {
    api.toast('Введите адрес сайта или поисковый запрос');
    return;
  }
  const browserEngine = api.state.browser.engine || 'google';
  const preferredEngine = browserEngine === 'wikipedia' ? 'wikipedia' : 'duckduckgo';
  let url = null;
  if (!isLikelyUrl(raw) && (br.engineStatus.available || !br.engineStatus.checked)) {
    url = searchUrl(raw, preferredEngine);
  } else {
    url = resolveAddress(raw, browserEngine);
  }
  if (!url) {
    api.toast('Введите адрес сайта или поисковый запрос');
    return;
  }
  const parsedSearch = parseSearchUrl(url);
  if (parsedSearch && !url.startsWith('karrenta://search') && br.engineStatus.available) {
    url = searchUrl(parsedSearch.query, parsedSearch.engine === 'google' ? 'duckduckgo' : parsedSearch.engine);
  }

  let tab;
  if (options.newTab) {
    tab = {
      url,
      title: '',
      loading: !url.startsWith('karrenta://'),
      reader: false,
      zoom: 100,
      nonce: 0,
      history: [url],
      position: 0,
    };
    br.tabs.push(tab);
    br.active = br.tabs.length - 1;
  } else {
    tab = currentTab();
    const baseHistory = Array.isArray(tab.history) ? tab.history : [tab.url];
    const history = baseHistory.slice(0, (tab.position || 0) + 1);
    history.push(url);
    tab.url = url;
    tab.title = '';
    tab.loading = !url.startsWith('karrenta://');
    tab.reader = false;
    tab.zoom = tab.zoom || 100;
    tab.nonce = 0;
    tab.history = history;
    tab.position = history.length - 1;
  }

  if (isSafeExternalUrl(url)) {
    api.state.browser.history = [{ url, at: Date.now() }, ...(api.state.browser.history || []).filter(x => x.url !== url)].slice(0, 60);
  }

  saveBrowser();

  const isSearch = url.startsWith('karrenta://search?');
  if (!br.engineStatus.checked && (!url.startsWith('karrenta://') || isSearch)) {
    ensureBrowserEngine();
  }
  if (isSearch && br.engineStatus.available) {
    const parsed = parseSearchUrl(url);
    if (parsed) {
      const key = searchKey(parsed.query, parsed.engine);
      if (!br.searchCache[key]) loadBrowserSearch(parsed.query, parsed.engine);
      else syncLegacySearchSlot(br, parsed.query, parsed.engine);
    }
  }
}

export function saveBrowser() {
  api.state.browser.tabs = local.browser.tabs;
  api.state.browser.active = local.browser.active;
  api.persist();
}

export function renderBrowser() {
  const br = ensureBrowserLocal();
  const tab = currentTab();
  if (tab?.url?.startsWith('karrenta://search?')) {
    const parsed = parseSearchUrl(tab.url);
    if (parsed) syncLegacySearchSlot(br, parsed.query, parsed.engine);
  }
  return renderBrowserView(api, local.browser);
}

export function browserClick(id, e, root, action, key, file) {
  const br = ensureBrowserLocal();
  if (action === 'browser-nav') { navigateBrowser(key); api.refresh('browser'); }
  if (action === 'browser-new') {
    br.tabs.push({ url: 'karrenta://start', title: '', loading: false, reader: false, zoom: 100, nonce: 0, history: ['karrenta://start'], position: 0 });
    br.active = br.tabs.length - 1;
    api.refresh('browser');
  }
  if (action === 'browser-tab') {
    const idx = Number(key);
    if (Number.isInteger(idx) && idx >= 0 && idx < br.tabs.length) {
      br.active = idx;
      api.refresh('browser');
    }
  }
  if (action === 'browser-close') { closeBrowserTab(br, Number(key)); api.refresh('browser'); }
  if (action === 'browser-back' && currentTab().position > 0) {
    const t = currentTab();
    if (Array.isArray(t.history) && t.history[t.position - 1] !== undefined) {
      t.url = t.history[--t.position];
      t.title = '';
      t.reader = false;
      t.loading = !t.url.startsWith('karrenta://');
      api.refresh('browser');
    }
  }
  if (action === 'browser-forward' && Array.isArray(currentTab().history) && currentTab().position < currentTab().history.length - 1) {
    const t = currentTab();
    t.url = t.history[++t.position];
    t.title = '';
    t.reader = false;
    t.loading = !t.url.startsWith('karrenta://');
    api.refresh('browser');
  }
  if (action === 'browser-refresh') {
    const t = currentTab();
    if (t.url.startsWith('karrenta://search?')) {
      const parsed = parseSearchUrl(t.url);
      if (parsed) {
        delete br.searchCache[searchKey(parsed.query, parsed.engine)];
        delete br.searchCache[legacySearchKey(parsed.query, parsed.engine)];
        loadBrowserSearch(parsed.query, parsed.engine, true);
      } else {
        api.refresh('browser');
      }
    } else if (t.reader && isSafeExternalUrl(t.url)) {
      delete br.readerCache[t.url];
      loadBrowserReader(t.url, true);
    } else if (isSafeExternalUrl(t.url)) {
      t.nonce = (t.nonce || 0) + 1;
      t.loading = true;
      api.refresh('browser');
    } else {
      api.refresh('browser');
    }
  }
  if (action === 'browser-embed') { currentTab().embedded = true; api.refresh('browser'); }
  if (action === 'browser-reader') {
    const t = currentTab();
    if (!isSafeExternalUrl(t.url)) return;
    t.reader = !t.reader;
    if (t.reader) {
      if (!br.readerCache[t.url] || br.readerCache[t.url].error) {
        loadBrowserReader(t.url, Boolean(br.readerCache[t.url]?.error));
      } else {
        api.refresh('browser');
      }
    } else {
      api.refresh('browser');
    }
  }
  if (action === 'browser-zoom-in') {
    const t = currentTab();
    t.zoom = Math.min(150, (t.zoom || 100) + 15);
    api.refresh('browser');
  }
  if (action === 'browser-zoom-out') {
    const t = currentTab();
    t.zoom = Math.max(75, (t.zoom || 100) - 15);
    api.refresh('browser');
  }
  if (action === 'browser-zoom-reset') {
    const t = currentTab();
    t.zoom = 100;
    api.refresh('browser');
  }
  if (action === 'browser-search-engine') {
    const t = currentTab();
    const eng = key === 'wikipedia' ? 'wikipedia' : 'duckduckgo';
    const parsed = parseSearchUrl(t.url);
    if (parsed) {
      const next = searchUrl(parsed.query, eng);
      t.url = next;
      t.history ||= [];
      t.history[t.position] = next;
      api.state.browser.engine = eng;
      if (br.engineStatus.available) {
        const cacheKey = searchKey(parsed.query, eng);
        if (!br.searchCache[cacheKey]) {
          loadBrowserSearch(parsed.query, eng);
        } else {
          syncLegacySearchSlot(br, parsed.query, eng);
          api.refresh('browser');
        }
      } else {
        api.refresh('browser');
      }
    }
  }
  if (action === 'browser-bookmark') {
    const url = currentTab().url;
    const b = (api.state.browser.bookmarks ||= []);
    api.state.browser.bookmarks = b.includes(url) ? b.filter(x => x !== url) : [url, ...b];
    saveBrowser();
    api.refresh('browser');
  }
  if (action.startsWith('browser-')) saveBrowser();
}

export function bindBrowser(root) {
  if (!root) return;
  const br = ensureBrowserLocal();
  ensureBrowserEngine();
  root.querySelectorAll('.browser-tab > button:first-child > span').forEach((span, i) => {
    const t = br.tabs[i];
    if (t) span.textContent = t.title || siteLabel(t.url);
  });
  const tab = currentTab();
  const frame = root.querySelector('.br-frame');
  if (frame) {
    frame.addEventListener('load', () => {
      tab.loading = false;
      const bar = root.querySelector('.br-progress');
      if (bar) {
        bar.classList.remove('is-loading');
        bar.classList.add('is-done');
      }
      saveBrowser();
    });
  }
  if (tab.url.startsWith('karrenta://search?') && br.engineStatus.available) {
    const parsed = parseSearchUrl(tab.url);
    if (parsed) {
      const key = searchKey(parsed.query, parsed.engine);
      if (!br.searchCache[key]) loadBrowserSearch(parsed.query, parsed.engine);
      else syncLegacySearchSlot(br, parsed.query, parsed.engine);
    }
  }
  if (tab.reader && isSafeExternalUrl(tab.url) && !br.readerCache[tab.url]) {
    if (br.engineStatus.available || !br.engineStatus.checked) {
      loadBrowserReader(tab.url);
    }
  }
}
