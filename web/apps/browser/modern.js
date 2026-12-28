import { icon, esc } from '../../ui/icons.js';
import { siteLabel, parseSearchUrl, proxyUrlFor, isSafeExternalUrl } from './routing.js';
import { release } from '../../core/release.js';

const SPEED_DIAL = [
  { name: 'Википедия', sub: 'Энциклопедия', url: 'https://ru.wikipedia.org', glyph: 'globe', tone: 't0' },
  { name: 'GitHub', sub: 'Репозитории и код', url: 'https://github.com', glyph: 'terminal', tone: 't5' },
  { name: 'Музей 26.12', sub: 'История KarrentaOS', url: 'karrenta://museum', glyph: 'spark', tone: 't4' },
  { name: 'Руководство', sub: 'Справка KarrentaOS', url: 'karrenta://guide', glyph: 'note', tone: 't1' },
  { name: 'Закладки', sub: 'Сохранённые сайты', url: 'karrenta://bookmarks', glyph: 'star', tone: 't3' },
  { name: 'Загрузки', sub: 'Файлы KNFS', url: 'karrenta://downloads', glyph: 'download', tone: 't2' },
];

const GUIDE_ITEMS = [
  ['folder', 'KNFS', 'Один файл виден в Файлах, Блокноте, Терминале и Агенте. Рабочая папка — /home/guest.', 't0'],
  ['terminal', 'Терминал', 'mkdir "Мой проект", cd "Мой проект", echo Привет > hello.txt. Команда help покажет остальные возможности.', 't5'],
  ['calendar', 'Ваши планы', 'Календарь предлагает месяц, неделю и день; события можно изменять.', 't1'],
  ['windows', 'Рядом с Windows', 'В локальной версии общая папка связывает файлы KNFS с вашим компьютером.', 't2'],
  ['layout', 'Dock с вашей стороны', 'Разместите Dock внизу, слева или справа. Окна подстроятся под него.', 't3'],
];

const NAV_ITEMS = [
  ['karrenta://start', 'Обзор', 'home'],
  ['karrenta://museum', 'Музей 26.12', 'spark'],
  ['karrenta://whats-new', 'Обзор 6.0', 'spark'],
  ['karrenta://bookmarks', 'Закладки', 'star'],
  ['karrenta://history', 'История', 'clock'],
  ['karrenta://downloads', 'Загрузки', 'download'],
  ['karrenta://guide', 'Справка', 'note'],
];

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

function renderReaderView(p, url, entry) {
  const safeExternal = isSafeExternalUrl(url);
  const topBar = `<div class="br-reader-bar">
    <button type="button" class="${p}-btn-soft" data-action="browser-reader">${icon('globe')}<span>Полная страница</span></button>
    ${safeExternal ? `<a class="${p}-btn-soft" href="${esc(url)}" target="_blank" rel="noopener noreferrer">${icon('external')}<span>Внешний браузер</span></a>` : ''}
  </div>`;
  if (!entry || entry.loading) {
    return `<article class="br-reader">${topBar}<div class="br-reader-state"><h2>Загружаем статью…</h2><p>${esc(siteLabel(url))}</p></div></article>`;
  }
  if (entry.error) {
    return `<article class="br-reader">${topBar}<div class="br-reader-state is-error"><h2>Не удалось открыть режим чтения</h2><p>${esc(entry.error)}</p><div class="br-reader-actions"><button type="button" class="${p}-btn-primary" data-action="browser-refresh">${icon('refresh')}<span>Повторить</span></button><button type="button" class="${p}-btn-soft" data-action="browser-reader">${icon('globe')}<span>Полная страница</span></button></div></div></article>`;
  }
  const article = entry.article || {};
  const title = article.title || siteLabel(url);
  const site = article.site || siteLabel(url);
  const description = article.description || '';
  return `<article class="br-reader">${topBar}<header class="br-reader-head"><p class="br-reader-site">${esc(site)}</p><h1>${esc(title)}</h1>${description ? `<p class="br-reader-desc">${esc(description)}</p>` : ''}</header><div class="br-reader-body">${renderReaderBlocks(article.blocks)}</div></article>`;
}

function renderSearchPage(p, url, browser, engineStatus) {
  const parsed = parseSearchUrl(url);
  const q = parsed?.query || '';
  const eng = parsed?.engine === 'wikipedia' ? 'wikipedia' : 'duckduckgo';
  const key = `${eng}:${q}`;
  const entry = browser.searchCache?.[key];
  const ddgFallback = `https://duckduckgo.com/?q=${encodeURIComponent(q)}`;
  const wikiFallback = `https://ru.wikipedia.org/w/index.php?search=${encodeURIComponent(q)}`;

  let body = '';
  if (engineStatus?.checked && !engineStatus.available) {
    body = `<div class="${p}-search-state">
      ${icon('globe')}
      <h2>Встроенный поиск требует локальный сервер Rust</h2>
      <p>Запустите KarrentaOS через локальный Rust-сервер или откройте запрос во внешнем браузере.</p>
      <div class="${p}-ext-actions">
        <a class="${p}-btn-primary" href="${esc(ddgFallback)}" target="_blank" rel="noopener noreferrer">${icon('external')}<span>DuckDuckGo</span></a>
        <a class="${p}-btn-soft" href="${esc(wikiFallback)}" target="_blank" rel="noopener noreferrer">${icon('external')}<span>Википедия</span></a>
      </div>
    </div>`;
  } else if (!entry || entry.loading) {
    body = `<div class="${p}-search-state"><h2>Ищем «${esc(q)}»…</h2><p>${eng === 'wikipedia' ? 'Википедия' : 'Веб-поиск DuckDuckGo'}</p></div>`;
  } else if (entry.error) {
    body = `<div class="${p}-search-state is-error"><h2>Ошибка поиска</h2><p>${esc(entry.error)}</p><button type="button" class="${p}-btn-primary" data-action="browser-refresh">${icon('refresh')}<span>Повторить</span></button></div>`;
  } else {
    const safeResults = (entry.results || []).filter(r => r && isSafeExternalUrl(r.url));
    if (!safeResults.length) {
      body = `<div class="${p}-search-state"><h2>Ничего не найдено</h2><p>Попробуйте изменить запрос или переключить источник поиска.</p></div>`;
    } else {
      body = `<div class="${p}-search-results">${safeResults.map((r, idx) => {
        const domain = r.domain || siteLabel(r.url);
        const title = r.title || domain;
        const snippet = r.snippet || '';
        const letter = (domain.replace(/^www\./, '').trim()[0] || '·').toUpperCase();
        const meta = p === 'knt-br'
          ? `<span class="knt-br-result-head"><span class="knt-br-result-badge b${idx % 4}" aria-hidden="true">${esc(letter)}</span><span class="${p}-result-meta"><b>${esc(domain)}</b><small>${esc(r.url)}</small></span></span>`
          : `<span class="${p}-result-meta"><b>${esc(domain)}</b><small>${esc(r.url)}</small></span>`;
        return `<button type="button" class="${p}-result" data-action="browser-nav" data-id="${esc(r.url)}">
          ${meta}
          <span class="${p}-result-title">${esc(title)}</span>
          ${snippet ? `<span class="${p}-result-snippet">${esc(snippet)}</span>` : ''}
        </button>`;
      }).join('')}</div>`;
    }
  }

  return `<section class="${p}-search-page">
    <header class="${p}-search-head">
      <form class="${p}-search" data-form="browser-search">${icon('search')}<input name="url" value="${esc(q)}" placeholder="Поиск или адрес сайта" aria-label="Поисковый запрос" autocomplete="off"><button type="submit" aria-label="Искать">${icon(p === 'mos-br' ? 'chevron' : 'arrowRight')}</button></form>
      <div class="${p}-search-engines" role="tablist" aria-label="Источник поиска">
        <button type="button" role="tab" aria-selected="${eng === 'duckduckgo'}" class="${p}-eng-pill ${eng === 'duckduckgo' ? 'is-active' : ''}" data-action="browser-search-engine" data-id="duckduckgo">${icon('globe')}<span>Веб</span></button>
        <button type="button" role="tab" aria-selected="${eng === 'wikipedia'}" class="${p}-eng-pill ${eng === 'wikipedia' ? 'is-active' : ''}" data-action="browser-search-engine" data-id="wikipedia">${icon('note')}<span>Википедия</span></button>
      </div>
    </header>
    ${body}
  </section>`;
}

export function renderBrowserModern(design, api, browser) {
  const isMos = design === 'mosaic';
  const p = isMos ? 'mos-br' : 'knt-br';
  const rootCls = isMos ? 'mos-browser' : 'knt-browser';
  const tab = browser.tabs[browser.active];
  const url = tab.url;
  const isSearch = url.startsWith('karrenta://search?');
  const internal = url.startsWith('karrenta://');
  const safeExternal = !internal && isSafeExternalUrl(url);
  const bookmarks = api.state.browser.bookmarks || [];
  const history = api.state.browser.history || [];
  const rawEngine = api.state.browser.engine;
  const engine = ['duckduckgo', 'wikipedia'].includes(rawEngine) ? rawEngine : 'google';
  const isBookmarked = bookmarks.includes(url);
  const side = browser.sidebar !== false;
  const engineStatus = browser.engineStatus || { checked: false, available: false, token: '' };
  const parsedSearch = isSearch ? parseSearchUrl(url) : null;
  const addressValue = url === 'karrenta://start' ? '' : isSearch ? (parsedSearch?.query || '') : url;
  const isWhatsNew = url === 'karrenta://whats-new';
  const isEmbeddedFrame = isWhatsNew || (safeExternal && !tab.reader && Boolean(engineStatus.available));

  const navBtn = ([path, text, glyph]) => {
    const active = url === path;
    return `<button type="button" class="${p}-nav ${active ? 'selected' : ''}" aria-label="${esc(text)}" aria-current="${active ? 'page' : 'false'}" data-action="browser-nav" data-id="${esc(path)}">${icon(glyph)}<span>${esc(text)}</span></button>`;
  };

  const savedLink = (address, idx = 0) => {
    const label = siteLabel(address);
    const isExt = !address.startsWith('karrenta://');
    return `<button type="button" class="${p}-link ${p}-lt-${idx % 6}" data-action="browser-nav" data-id="${esc(address)}"><span class="${p}-link-ico">${icon(isExt ? 'globe' : 'note')}</span><span class="${p}-link-text"><b>${esc(label)}</b><small>${esc(address)}</small></span>${icon(isExt ? 'chevron' : 'chevron', `${p}-link-end`)}</button>`;
  };

  let content = '';
  if (url === 'karrenta://start') {
    const recent = history.slice(0, isMos ? 6 : 4);
    const shownBm = bookmarks.slice(0, isMos ? 6 : 4);
    if (isMos) {
      content = `<section class="mos-br-home">
        <div class="mos-br-hero">
          <div class="mos-br-hero-top">
            <span class="mos-br-mark" aria-hidden="true">k.</span>
            <div>
              <h1>За следующей идеей.</h1>
              <p>Karrenta Browser ${esc(release.label)} · ${esc(release.codename)}</p>
            </div>
          </div>
          <form class="mos-br-search" data-form="browser-search">${icon('search')}<input name="url" placeholder="Поиск или адрес сайта" aria-label="Поисковый запрос" autocomplete="off"><button type="submit" aria-label="Искать">${icon('chevron')}</button></form>
        </div>
        <div class="mos-br-section">
          <h2>Быстрый старт</h2>
          <div class="mos-br-tiles">
            ${SPEED_DIAL.map(d => `<button type="button" class="mos-br-tile ${d.tone}" data-action="browser-nav" data-id="${esc(d.url)}">${icon(d.glyph)}<span class="mos-br-tile-copy"><b>${esc(d.name)}</b><small>${esc(d.sub)}</small></span></button>`).join('')}
          </div>
        </div>
        <div class="mos-br-cols">
          <section class="mos-br-panel">
            <header><h2>Избранное</h2><button type="button" class="mos-br-more" data-action="browser-nav" data-id="karrenta://bookmarks">Все</button></header>
            ${shownBm.length ? `<div class="mos-br-list">${shownBm.map((a, i) => savedLink(a, i)).join('')}</div>` : '<p class="mos-br-muted">Сохраните страницу звёздочкой у адресной строки.</p>'}
          </section>
          <section class="mos-br-panel">
            <header><h2>Недавно открывали</h2><button type="button" class="mos-br-more" data-action="browser-nav" data-id="karrenta://history">Вся</button></header>
            ${recent.length ? `<div class="mos-br-list">${recent.map((item, i) => savedLink(item.url, i + 2)).join('')}</div>` : '<p class="mos-br-muted">Здесь появятся ваши последние маршруты.</p>'}
          </section>
        </div>
        <footer class="mos-br-foot">${icon('globe')}<span>Встроенный движок Karrenta · сайты открываются прямо в окне</span></footer>
      </section>`;
    } else {
      content = `<section class="knt-br-home">
        <div class="knt-br-hero">
          <div class="knt-br-wordmark" aria-hidden="true"><span class="g0">K</span><span class="g1">a</span><span class="g2">r</span><span class="g0">r</span><span class="g3">e</span><span class="g1">n</span><span class="g2">t</span><span class="g0">a</span></div>
          <p class="knt-br-kicker">Браузер · ${esc(release.label)}</p>
          <form class="knt-br-search" data-form="browser-search">${icon('search')}<input name="url" placeholder="Поиск в сети или введите адрес" aria-label="Поисковый запрос" autocomplete="off"><button type="submit" aria-label="Искать">${icon('arrowRight')}</button></form>
          <div class="knt-br-shortcuts">
            ${SPEED_DIAL.map((d, i) => `<button type="button" class="knt-br-shortcut s${i % 6}" data-action="browser-nav" data-id="${esc(d.url)}"><span class="knt-br-shortcut-ico">${icon(d.glyph)}</span><span class="knt-br-shortcut-label">${esc(d.name)}</span></button>`).join('')}
          </div>
        </div>
        <div class="knt-br-sheets">
          <section class="knt-br-sheet">
            <header><h2>Избранное</h2><button type="button" class="knt-br-text-btn" data-action="browser-nav" data-id="karrenta://bookmarks">Все</button></header>
            ${shownBm.length ? `<div class="knt-br-list">${shownBm.map((a, i) => savedLink(a, i)).join('')}</div>` : '<p class="knt-br-muted">Сохраните страницу звёздочкой в адресной строке.</p>'}
          </section>
          <section class="knt-br-sheet">
            <header><h2>Недавно открывали</h2><button type="button" class="knt-br-text-btn" data-action="browser-nav" data-id="karrenta://history">Вся</button></header>
            ${recent.length ? `<div class="knt-br-list">${recent.map((item, i) => savedLink(item.url, i + 2)).join('')}</div>` : '<p class="knt-br-muted">Здесь появятся ваши последние маршруты.</p>'}
          </section>
        </div>
        <footer class="knt-br-foot">${icon('globe')}<span>Встроенный движок Karrenta · сайты открываются прямо в окне</span></footer>
      </section>`;
    }
  } else if (isSearch) {
    content = renderSearchPage(p, url, browser, engineStatus);
  } else if (url === 'karrenta://bookmarks' || url === 'karrenta://history') {
    const isHist = url.endsWith('history');
    const items = isHist ? history.map(x => x.url) : bookmarks;
    content = `<article class="${p}-library">
      <header class="${p}-lib-head">
        <span class="${p}-page-ico">${icon(isHist ? 'clock' : 'star')}</span>
        <div class="${p}-lib-meta">
          <h1>${isHist ? 'История' : 'Закладки'}</h1>
          <p>${isHist ? 'Маршруты, к которым можно вернуться.' : 'Ваши сохранённые места.'}</p>
        </div>
        <span class="${p}-count">${items.length}</span>
      </header>
      <div class="${p}-lib-body">
        ${items.length ? `<div class="${p}-lib-grid">${items.map((a, i) => savedLink(a, i)).join('')}</div>` : `<div class="${p}-empty">${icon(isHist ? 'clock' : 'star')}<h2>Пока пусто</h2><p>Откройте сайт или добавьте первую закладку.</p></div>`}
      </div>
    </article>`;
  } else if (url === 'karrenta://downloads') {
    const files = api.fs.list('downloads');
    content = `<article class="${p}-library">
      <header class="${p}-lib-head">
        <span class="${p}-page-ico">${icon('download')}</span>
        <div class="${p}-lib-meta">
          <h1>Загрузки</h1>
          <p>Файлы KNFS, доступные всем приложениям.</p>
        </div>
        <div class="${p}-head-actions">
          <button type="button" class="${p}-btn-primary" data-action="file-upload">${icon('upload')}<span>Импорт</span></button>
          <button type="button" class="${p}-btn-soft" data-open="files">${icon('folder')}<span>Файлы</span></button>
        </div>
      </header>
      <div class="${p}-lib-body">
        ${files.length ? `<div class="${p}-lib-grid">${files.map((f, i) => `<button type="button" class="${p}-link ${p}-lt-${i % 6}" data-open-file="${esc(f.id)}"><span class="${p}-link-ico">${icon(f.type === 'folder' ? 'folder' : 'file')}</span><span class="${p}-link-text"><b>${esc(f.name)}</b><small>${esc(api.fs.path(f.id))}</small></span>${icon('chevron', `${p}-link-end`)}</button>`).join('')}</div>` : `<div class="${p}-empty">${icon('download')}<h2>Нет загрузок</h2><p>Выберите сохранённый на компьютере файл для импорта.</p></div>`}
      </div>
    </article>`;
  } else if (isWhatsNew) {
    const s = api?.state?.settings || {};
    const qs = new URLSearchParams({
      design: isMos ? 'mosaic' : 'material',
      dark: s.dark ? '1' : '0',
      lang: s.language === 'en' ? 'en' : 'ru',
      embedded: '1',
    });
    content = `<div class="br-viewport"><iframe class="br-frame" src="./whats-new.html?${esc(qs.toString())}" title="Обзор KarrentaOS 6.0"></iframe></div>`;
  } else if (internal) {
    content = `<article class="${p}-library ${p}-guide">
      <header class="${p}-lib-head">
        <span class="${p}-mark" aria-hidden="true">k.</span>
        <div class="${p}-lib-meta">
          <h1>Одна система. Ваш порядок.</h1>
          <p>KarrentaOS ${esc(release.label)} · ${esc(release.codename)}</p>
        </div>
      </header>
      <div class="${p}-guide-grid">
        ${GUIDE_ITEMS.map(([glyph, title, text, tone]) => `<section class="${p}-guide-card ${tone}"><span class="${p}-guide-ico">${icon(glyph)}</span><div><h2>${esc(title)}</h2><p>${esc(text)}</p></div></section>`).join('')}
      </div>
    </article>`;
  } else if (tab.reader && safeExternal) {
    content = renderReaderView(p, url, browser.readerCache?.[url]);
  } else if (isEmbeddedFrame) {
    const zoom = Number(tab.zoom) || 100;
    const zoomStyle = zoom !== 100 ? `zoom: ${zoom / 100};` : '';
    const proxySrc = proxyUrlFor(url, engineStatus.token || '', tab.nonce || 0);
    content = `<div class="br-viewport"><div class="br-progress ${tab.loading ? 'is-loading' : 'is-done'}" aria-hidden="true"></div><iframe class="br-frame" src="${esc(proxySrc)}" sandbox="allow-scripts allow-forms" referrerpolicy="no-referrer" title="${esc(tab.title || siteLabel(url))}" style="${zoomStyle}"></iframe></div>`;
  } else {
    content = `<section class="${p}-external">
      <div class="${p}-ext-card">
        <span class="${p}-page-ico">${icon('globe')}</span>
        <p class="${p}-ext-kicker">Встроенный движок недоступен</p>
        <h1>${esc(siteLabel(url))}</h1>
        <p class="${p}-ext-url">${esc(url)}</p>
        <p class="${p}-ext-desc">Для просмотра сайтов прямо внутри KarrentaOS требуется локальный сервер Rust. Вы можете открыть страницу вручную во внешнем браузере.</p>
        <div class="${p}-ext-actions">
          ${safeExternal ? `<a class="${p}-btn-primary" href="${esc(url)}" target="_blank" rel="noopener noreferrer">${icon('external')}<span>Открыть во внешнем браузере</span></a>` : ''}
          ${safeExternal ? `<button type="button" class="${p}-btn-soft" data-action="browser-reader">${icon('note')}<span>Режим чтения</span></button>` : ''}
          <button type="button" class="${p}-btn-soft ${isBookmarked ? 'is-on' : ''}" data-action="browser-bookmark" aria-pressed="${isBookmarked}">${icon(isBookmarked ? 'starFill' : 'star')}<span>${isBookmarked ? 'Убрать закладку' : 'Сохранить закладку'}</span></button>
        </div>
      </div>
    </section>`;
  }

  return `<div class="browser-layout ${rootCls} ${side ? '' : 'no-sidebar'}">
    <aside class="browser-sidebar ${p}-side">
      <div class="${p}-brand">
        <span class="${p}-brand-mark" aria-hidden="true">k.</span>
        <b>Браузер</b>
      </div>
      <nav class="${p}-navlist" aria-label="Разделы браузера">
        ${NAV_ITEMS.map(navBtn).join('')}
      </nav>
      <div class="${p}-side-bm">
        <h2>Избранное</h2>
        ${bookmarks.slice(0, 6).map(address => `<button type="button" data-action="browser-nav" data-id="${esc(address)}">${icon('globe')}<span>${esc(siteLabel(address))}</span></button>`).join('') || `<p>Сохраните любимые сайты</p>`}
      </div>
      <label class="${p}-engine">
        <span>Поиск</span>
        <select data-field="search-engine" aria-label="Поисковая система">
          <option value="google" ${engine === 'google' ? 'selected' : ''}>Google</option>
          <option value="duckduckgo" ${engine === 'duckduckgo' ? 'selected' : ''}>DuckDuckGo</option>
          <option value="wikipedia" ${engine === 'wikipedia' ? 'selected' : ''}>Википедия</option>
        </select>
      </label>
    </aside>
    <div class="${p}-main">
      ${isMos ? '' : `<div class="knt-br-chrome">`}
      <nav class="${p}-tabs" aria-label="Вкладки">
        <div class="${p}-tabs-scroll">
          ${browser.tabs.map((t, i) => {
            const active = i === browser.active;
            const title = t.title || siteLabel(t.url);
            return `<div class="browser-tab ${p}-tab ${active ? 'active-tab' : ''}"><button type="button" data-action="browser-tab" data-id="${i}" aria-current="${active ? 'page' : 'false'}">${icon(t.url.startsWith('karrenta://') && !t.url.startsWith('karrenta://search?') ? 'home' : 'globe')}<span>${esc(title)}</span></button><button type="button" class="${p}-tab-close" data-action="browser-close" data-id="${i}" aria-label="Закрыть вкладку ${esc(title)}">${icon('close')}</button></div>`;
          }).join('')}
        </div>
        <button type="button" class="${p}-tab-new" data-action="browser-new" aria-label="Новая вкладка" title="Новая вкладка">${icon('plus')}</button>
      </nav>
      <div class="${p}-toolbar">
        <button type="button" class="${p}-icon-btn" data-action="browser-sidebar" aria-label="${side ? 'Скрыть' : 'Показать'} боковую панель" aria-pressed="${side}" title="Боковая панель">${icon('sidebar')}</button>
        <button type="button" class="${p}-icon-btn" data-action="browser-back" ${tab.position <= 0 ? 'disabled' : ''} aria-label="Назад" title="Назад">${icon('back')}</button>
        <button type="button" class="${p}-icon-btn" data-action="browser-forward" ${tab.position >= tab.history.length - 1 ? 'disabled' : ''} aria-label="Вперёд" title="Вперёд">${icon('chevron')}</button>
        <button type="button" class="${p}-icon-btn" data-action="browser-refresh" aria-label="Обновить" title="Обновить">${icon('refresh')}</button>
        <form class="address-bar ${p}-address" data-form="browser-address">
          ${icon(isSearch ? 'search' : internal ? 'leaf' : 'globe')}
          <input name="url" value="${esc(addressValue)}" placeholder="${isMos ? 'Поиск или адрес сайта' : 'Поиск в сети или введите адрес'}" aria-label="Адрес страницы" autocomplete="off">
          <button type="submit" aria-label="Перейти">${icon(isMos ? 'chevron' : 'arrowRight')}</button>
        </form>
        <button type="button" class="${p}-icon-btn ${tab.reader ? 'is-active' : ''}" data-action="browser-reader" ${safeExternal ? '' : 'disabled'} aria-label="Режим чтения" aria-pressed="${Boolean(tab.reader)}" title="Режим чтения">${icon('note')}</button>
        ${safeExternal ? `<a class="${p}-icon-btn" href="${esc(url)}" target="_blank" rel="noopener noreferrer" aria-label="Открыть в системном браузере" title="Открыть в системном браузере">${icon('external')}</a>` : ''}
        <button type="button" class="${p}-icon-btn ${isBookmarked ? 'favorite-active' : ''}" data-action="browser-bookmark" aria-label="${isBookmarked ? 'Убрать закладку' : 'Добавить закладку'}" aria-pressed="${isBookmarked}" title="${isBookmarked ? 'Убрать закладку' : 'Добавить закладку'}">${icon(isBookmarked ? 'starFill' : 'star')}</button>
      </div>
      ${isMos ? '' : `</div>`}
      <div class="${p}-page ${isEmbeddedFrame ? 'is-frame' : ''}">${content}</div>
    </div>
  </div>`;
}
