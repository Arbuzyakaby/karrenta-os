import { icon, esc } from '../../ui/icons.js';
import { siteLabel, parseSearchUrl, proxyUrlFor, isSafeExternalUrl } from './routing.js';
import { release } from '../../core/release.js';
import { renderBrowserModern } from './modern.js';

const ALLOWED_READER_TAGS = new Set(['h1', 'h2', 'h3', 'p', 'li', 'blockquote']);

function renderReaderBlocks(blocks) {
  if (!Array.isArray(blocks) || !blocks.length) {
    return '<p class="br-reader-empty">Текст статьи не найден.</p>';
  }
  let html = '';
  let inList = false;
  for (const raw of blocks) {
    const type = ALLOWED_READER_TAGS.has(raw?.type || raw?.tag) ? (raw.type || raw.tag) : 'p';
    const text = String(raw?.text ?? '').trim();
    if (!text) continue;
    if (type === 'li') {
      if (!inList) { html += '<ul>'; inList = true; }
      html += `<li>${esc(text)}</li>`;
    } else {
      if (inList) { html += '</ul>'; inList = false; }
      html += `<${type}>${esc(text)}</${type}>`;
    }
  }
  if (inList) html += '</ul>';
  return html || '<p class="br-reader-empty">Текст статьи не найден.</p>';
}

function renderClassicReader(url, entry) {
  const safeExternal = isSafeExternalUrl(url);
  const topBar = `<div class="br-reader-bar">
    <button type="button" class="soft-button" data-action="browser-reader">${icon('globe')}<span>Полная страница</span></button>
    ${safeExternal ? `<a class="soft-button" href="${esc(url)}" target="_blank" rel="noopener noreferrer">${icon('external')}<span>Внешний браузер</span></a>` : ''}
  </div>`;
  if (!entry || entry.loading) {
    return `<article class="br-reader">${topBar}<div class="br-reader-state"><h2>Загружаем статью…</h2><p>${esc(siteLabel(url))}</p></div></article>`;
  }
  if (entry.error) {
    return `<article class="br-reader">${topBar}<div class="br-reader-state is-error"><h2>Не удалось открыть режим чтения</h2><p>${esc(entry.error)}</p><div class="br-reader-actions"><button type="button" class="primary-button" data-action="browser-refresh">${icon('refresh')}<span>Повторить</span></button><button type="button" class="soft-button" data-action="browser-reader">${icon('globe')}<span>Полная страница</span></button></div></div></article>`;
  }
  const article = entry.article || {};
  return `<article class="br-reader">${topBar}<header class="br-reader-head"><p class="br-reader-site">${esc(article.site || siteLabel(url))}</p><h1>${esc(article.title || siteLabel(url))}</h1>${article.description ? `<p class="br-reader-desc">${esc(article.description)}</p>` : ''}</header><div class="br-reader-body">${renderReaderBlocks(article.blocks)}</div></article>`;
}

function renderClassicSearch(url, browser, engineStatus) {
  const parsed = parseSearchUrl(url);
  const q = parsed?.query || '';
  const eng = parsed?.engine === 'wikipedia' ? 'wikipedia' : 'duckduckgo';
  const entry = browser.searchCache?.[`${eng}:${q}`];
  const ddgFallback = `https://duckduckgo.com/?q=${encodeURIComponent(q)}`;
  const wikiFallback = `https://ru.wikipedia.org/w/index.php?search=${encodeURIComponent(q)}`;

  let body = '';
  if (engineStatus?.checked && !engineStatus.available) {
    body = `<div class="browser-search-state"><h2>Встроенный поиск требует локальный сервер Rust</h2><p>Запустите KarrentaOS через локальный Rust-сервер или откройте запрос во внешнем браузере.</p><div class="browser-search-actions"><a class="primary-button" href="${esc(ddgFallback)}" target="_blank" rel="noopener noreferrer">${icon('external')}<span>DuckDuckGo</span></a><a class="soft-button" href="${esc(wikiFallback)}" target="_blank" rel="noopener noreferrer">${icon('external')}<span>Википедия</span></a></div></div>`;
  } else if (!entry || entry.loading) {
    body = `<div class="browser-search-state"><h2>Ищем «${esc(q)}»…</h2><p>${eng === 'wikipedia' ? 'Википедия' : 'Веб-поиск DuckDuckGo'}</p></div>`;
  } else if (entry.error) {
    body = `<div class="browser-search-state is-error"><h2>Ошибка поиска</h2><p>${esc(entry.error)}</p><button type="button" class="primary-button" data-action="browser-refresh">${icon('refresh')}<span>Повторить</span></button></div>`;
  } else {
    const safeResults = (entry.results || []).filter(r => r && isSafeExternalUrl(r.url));
    if (!safeResults.length) {
      body = `<div class="browser-search-state"><h2>Ничего не найдено</h2><p>Попробуйте изменить запрос или переключить источник.</p></div>`;
    } else {
      body = `<div class="browser-search-results">${safeResults.map(r => {
        const domain = r.domain || siteLabel(r.url);
        return `<button type="button" class="browser-search-result" data-action="browser-nav" data-id="${esc(r.url)}"><span class="browser-result-meta"><b>${esc(domain)}</b><small>${esc(r.url)}</small></span><span class="browser-result-title">${esc(r.title || domain)}</span>${r.snippet ? `<span class="browser-result-snippet">${esc(r.snippet)}</span>` : ''}</button>`;
      }).join('')}</div>`;
    }
  }

  return `<section class="browser-search-page"><header class="browser-search-head"><form class="browser-search" data-form="browser-search">${icon('search')}<input name="url" value="${esc(q)}" placeholder="Поиск или адрес сайта" aria-label="Поисковый запрос" autocomplete="off"><button aria-label="Искать">${icon('chevron')}</button></form><div class="browser-search-engines" role="tablist" aria-label="Источник поиска"><button type="button" role="tab" aria-selected="${eng === 'duckduckgo'}" class="${eng === 'duckduckgo' ? 'is-active' : ''}" data-action="browser-search-engine" data-id="duckduckgo">${icon('globe')}<span>Веб</span></button><button type="button" role="tab" aria-selected="${eng === 'wikipedia'}" class="${eng === 'wikipedia' ? 'is-active' : ''}" data-action="browser-search-engine" data-id="wikipedia">${icon('note')}<span>Википедия</span></button></div></header>${body}</section>`;
}

export function renderBrowserView(api, browser) {
  const design = api?.state?.settings?.design;
  if (['mosaic', 'material'].includes(design)) return renderBrowserModern(design, api, browser);
  const tab = browser.tabs[browser.active];
  const url = tab.url;
  const isSearch = url.startsWith('karrenta://search?');
  const internal = url.startsWith('karrenta://');
  const safeExternal = !internal && isSafeExternalUrl(url);
  const bookmarks = api.state.browser.bookmarks || [];
  const rawEngine = api.state.browser.engine;
  const engine = ['duckduckgo', 'wikipedia'].includes(rawEngine) ? rawEngine : 'google';
  const engineStatus = browser.engineStatus || { checked: false, available: false, token: '' };
  const parsedSearch = isSearch ? parseSearchUrl(url) : null;
  const addressValue = url === 'karrenta://start' ? '' : isSearch ? (parsedSearch?.query || '') : url;
  const isWhatsNew = url === 'karrenta://whats-new';
  const isEmbeddedFrame = isWhatsNew || (safeExternal && !tab.reader && Boolean(engineStatus.available));

  const nav = (path, text, glyph) => `<button class="${url === path ? 'selected' : ''}" aria-label="${text}" data-action="browser-nav" data-id="${path}">${icon(glyph)}<span>${text}</span></button>`;
  const link = (address) => `<button class="browser-saved-link" data-action="browser-nav" data-id="${esc(address)}">${icon('globe')}<span><b>${esc(siteLabel(address))}</b><small>${esc(address)}</small></span>${icon('chevron')}</button>`;
  let content;
  if (url === 'karrenta://start') {
    const recent = (api.state.browser.history || []).slice(0, 3);
    const dial = [
      ['Википедия', 'https://ru.wikipedia.org', 'globe'],
      ['GitHub', 'https://github.com', 'terminal'],
      ['Музей 26.12', 'karrenta://museum', 'spark'],
      ['Обзор 6.0', 'karrenta://whats-new', 'spark'],
      ['Руководство', 'karrenta://guide', 'note'],
      ['Закладки', 'karrenta://bookmarks', 'star'],
      ['Загрузки', 'karrenta://downloads', 'download'],
    ];
    content = `<section class="browser-home"><header><span class="browser-home-mark">k.</span><span>Karrenta Browser <small>${release.label}</small></span></header><div class="browser-home-main"><p class="small-muted">Ваше пространство для открытий</p><h1>За следующей идеей.</h1><form class="browser-search" data-form="browser-search">${icon('search')}<input name="url" placeholder="Поиск или адрес сайта" aria-label="Поисковый запрос" autocomplete="off"><button aria-label="Искать">${icon('chevron')}</button></form><div class="browser-quick-links">${dial.map(([name, address, glyph]) => `<button data-action="browser-nav" data-id="${address}">${icon(glyph)}${name}</button>`).join('')}</div></div><div class="browser-home-lower"><section><h2>Избранные места</h2>${bookmarks.length ? bookmarks.slice(0, 4).map(link).join('') : '<p>Сохраните страницу звёздочкой у адресной строки.</p>'}</section><section><h2>Недавно открывали</h2>${recent.length ? recent.map(item => link(item.url)).join('') : '<p>Здесь появятся ваши последние маршруты.</p>'}</section></div><footer>${icon('globe')}Встроенный движок Karrenta · сайты открываются прямо в окне</footer></section>`;
  } else if (isSearch) {
    content = renderClassicSearch(url, browser, engineStatus);
  } else if (url === 'karrenta://bookmarks' || url === 'karrenta://history') {
    const history = url.endsWith('history'), items = history ? (api.state.browser.history || []).map(x => x.url) : bookmarks;
    content = `<article class="browser-library"><header><span class="browser-page-symbol">${icon(history ? 'clock' : 'star')}</span><h1>${history ? 'История' : 'Закладки'}</h1><p>${history ? 'Маршруты, к которым можно вернуться.' : 'Ваши сохранённые места.'}</p></header><div class="browser-library-list">${items.length ? items.map(link).join('') : '<div class="app-empty"><h2>Пока пусто</h2><p>Откройте сайт или добавьте первую закладку.</p></div>'}</div></article>`;
  } else if (url === 'karrenta://downloads') {
    const files = api.fs.list('downloads');
    content = `<article class="browser-library"><header><span class="browser-page-symbol">${icon('download')}</span><h1>Загрузки</h1><p>Файлы KNFS, доступные всем приложениям.</p><button class="primary-button" data-action="file-upload">${icon('upload')}Импортировать файл</button><button class="soft-button" data-open="files">Открыть Файлы</button></header><div class="browser-library-list">${files.length ? files.map(f => `<button class="browser-saved-link" data-open-file="${esc(f.id)}">${icon(f.type === 'folder' ? 'folder' : 'file')}<span><b>${esc(f.name)}</b><small>${esc(api.fs.path(f.id))}</small></span>${icon('chevron')}</button>`).join('') : '<div class="app-empty"><h2>Нет загрузок</h2><p>Выберите сохранённый на компьютере файл для импорта.</p></div>'}</div></article>`;
  } else if (isWhatsNew) {
    const s = api?.state?.settings || {};
    const qs = new URLSearchParams({
      design: 'astrasky',
      dark: s.dark ? '1' : '0',
      lang: s.language === 'en' ? 'en' : 'ru',
      embedded: '1',
    });
    content = `<div class="br-viewport"><iframe class="br-frame" src="./whats-new.html?${esc(qs.toString())}" title="Обзор KarrentaOS 6.0"></iframe></div>`;
  } else if (internal) {
    content = `<article class="browser-library browser-guide"><span class="browser-home-mark">k.</span><h1>Одна система. Ваш порядок.</h1><p>KarrentaOS ${release.label} · ${release.codename}</p>${[['folder', 'KNFS', 'Один файл виден в Файлах, Блокноте, Терминале и Агенте. Рабочая папка — /home/guest.'], ['terminal', 'Терминал', 'mkdir "Мой проект", cd "Мой проект", echo Привет > hello.txt. Команда help покажет остальные возможности.'], ['calendar', 'Ваши планы', 'Календарь предлагает месяц, неделю и день; события можно изменять.'], ['windows', 'Рядом с Windows', 'В локальной версии общая папка связывает файлы KNFS с вашим компьютером.'], ['layout', 'Dock с вашей стороны', 'Разместите Dock внизу, слева или справа. Окна подстроятся под него.']].map(([glyph, title, text]) => `<section>${icon(glyph)}<div><h2>${title}</h2><p>${text}</p></div></section>`).join('')}</article>`;
  } else if (tab.reader && safeExternal) {
    content = renderClassicReader(url, browser.readerCache?.[url]);
  } else if (isEmbeddedFrame) {
    const zoom = Number(tab.zoom) || 100;
    const zoomStyle = zoom !== 100 ? `zoom: ${zoom / 100};` : '';
    const proxySrc = proxyUrlFor(url, engineStatus.token || '', tab.nonce || 0);
    content = `<div class="br-viewport"><div class="br-progress ${tab.loading ? 'is-loading' : 'is-done'}" aria-hidden="true"></div><iframe class="br-frame" src="${esc(proxySrc)}" sandbox="allow-scripts allow-forms" referrerpolicy="no-referrer" title="${esc(tab.title || siteLabel(url))}" style="${zoomStyle}"></iframe></div>`;
  } else {
    content = `<section class="browser-handoff browser-external"><span class="browser-page-symbol">${icon('globe')}</span><p class="small-muted">Встроенный движок недоступен</p><h1>${esc(siteLabel(url))}</h1><p class="browser-url">${esc(url)}</p><p>Для просмотра сайтов прямо внутри KarrentaOS требуется локальный сервер Rust. Вы можете открыть страницу вручную во внешнем браузере.</p>${safeExternal ? `<a class="primary-button" href="${esc(url)}" target="_blank" rel="noopener noreferrer">${icon('external')}Открыть во внешнем браузере</a><button class="soft-button" data-action="browser-reader">${icon('note')}Режим чтения</button>` : ''}<button class="soft-button" data-action="browser-bookmark">${icon('star')}${bookmarks.includes(url) ? 'Убрать закладку' : 'Сохранить закладку'}</button></section>`;
  }
  const side = browser.sidebar !== false;
  return `<div class="browser-layout browser-v3 ${side ? '' : 'no-sidebar'}"><aside class="browser-sidebar app-sidebar"><div class="browser-brand"><span>k.</span><b>Браузер</b></div><nav aria-label="Разделы браузера">${nav('karrenta://start', 'Обзор', 'home')}${nav('karrenta://whats-new', 'Обзор 6.0', 'spark')}${nav('karrenta://bookmarks', 'Закладки', 'star')}${nav('karrenta://history', 'История', 'clock')}${nav('karrenta://downloads', 'Загрузки', 'download')}</nav><div class="browser-sidebar-bookmarks"><h2>Избранное</h2>${bookmarks.slice(0, 5).map(address => `<button data-action="browser-nav" data-id="${esc(address)}">${icon('globe')}<span>${esc(siteLabel(address))}</span></button>`).join('') || '<p>Сохраните любимые сайты</p>'}</div><label class="browser-engine">Поиск<select data-field="search-engine" aria-label="Поисковая система"><option value="google" ${engine === 'google' ? 'selected' : ''}>Google</option><option value="duckduckgo" ${engine === 'duckduckgo' ? 'selected' : ''}>DuckDuckGo</option><option value="wikipedia" ${engine === 'wikipedia' ? 'selected' : ''}>Википедия</option></select></label></aside><div class="browser-workbench"><nav class="browser-tabs" aria-label="Вкладки">${browser.tabs.map((t, i) => {
    const label = t.title || siteLabel(t.url);
    return `<div class="browser-tab ${i === browser.active ? 'active-tab' : ''}"><button data-action="browser-tab" data-id="${i}" aria-current="${i === browser.active ? 'page' : 'false'}">${icon('globe')}<span>${esc(label)}</span></button><button class="tab-close" data-action="browser-close" data-id="${i}" aria-label="Закрыть вкладку ${esc(label)}">${icon('close')}</button></div>`;
  }).join('')}<button class="icon-button" data-action="browser-new" aria-label="Новая вкладка">${icon('plus')}</button></nav><div class="browser-toolbar app-toolbar"><button class="icon-button sidebar-toggle" data-action="browser-sidebar" aria-label="${side ? 'Скрыть' : 'Показать'} боковую панель" aria-pressed="${side}" title="Боковая панель">${icon('sidebar')}</button><button class="icon-button" data-action="browser-back" ${tab.position <= 0 ? 'disabled' : ''} aria-label="Назад">${icon('back')}</button><button class="icon-button" data-action="browser-forward" ${tab.position >= tab.history.length - 1 ? 'disabled' : ''} aria-label="Вперёд">${icon('chevron')}</button><button class="icon-button" data-action="browser-refresh" aria-label="Обновить">${icon('refresh')}</button><form class="address-bar" data-form="browser-address">${icon(isSearch ? 'search' : internal ? 'leaf' : 'globe')}<input name="url" value="${esc(addressValue)}" placeholder="Поиск или адрес сайта" aria-label="Адрес страницы"><button aria-label="Перейти">${icon('chevron')}</button></form><button class="icon-button ${tab.reader ? 'is-active' : ''}" data-action="browser-reader" ${safeExternal ? '' : 'disabled'} aria-label="Режим чтения" aria-pressed="${Boolean(tab.reader)}" title="Режим чтения">${icon('note')}</button>${safeExternal ? `<a class="icon-button" href="${esc(url)}" target="_blank" rel="noopener noreferrer" aria-label="Открыть в системном браузере" title="Открыть в системном браузере">${icon('external')}</a>` : ''}<button class="icon-button ${bookmarks.includes(url) ? 'favorite-active' : ''}" data-action="browser-bookmark" aria-label="${bookmarks.includes(url) ? 'Убрать закладку' : 'Добавить закладку'}">${icon('star')}</button></div><div class="browser-page ${isEmbeddedFrame ? 'is-frame' : ''}">${content}</div></div></div>`;
}
