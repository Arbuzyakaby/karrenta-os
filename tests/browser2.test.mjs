import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  resolveAddress,
  isLikelyUrl,
  searchUrl,
  parseSearchUrl,
  proxyUrlFor,
  isSafeExternalUrl,
  siteLabel,
} from '../web/apps/browser/routing.js';
import { renderBrowserModern } from '../web/apps/browser/modern.js';
import { renderBrowserView } from '../web/apps/browser/view.js';

function makeApi(design = 'mosaic') {
  return {
    state: {
      settings: { design },
      browser: { bookmarks: [], history: [], engine: 'duckduckgo' },
    },
    fs: {
      list: () => [],
      path: id => `/home/guest/${id}`,
    },
  };
}

function makeBrowser(tab, overrides = {}) {
  return {
    tabs: [
      {
        title: '',
        loading: false,
        reader: false,
        zoom: 100,
        nonce: 0,
        history: [tab.url],
        position: 0,
        ...tab,
      },
    ],
    active: 0,
    sidebar: true,
    engineStatus: { checked: false, available: false, token: '', version: '' },
    searchCache: {},
    readerCache: {},
    ...overrides,
  };
}

test('routing helpers classify URLs, build/parse search URLs, build proxy URLs, and validate safety', () => {
  assert.equal(isLikelyUrl('karrenta://start'), true);
  assert.equal(isLikelyUrl('karrenta://search?q=rust&engine=duckduckgo'), true);
  assert.equal(isLikelyUrl('https://example.com/path'), true);
  assert.equal(isLikelyUrl('example.com'), true);
  assert.equal(isLikelyUrl('localhost:8080/test'), true);
  assert.equal(isLikelyUrl('коты в космосе'), false);
  assert.equal(isLikelyUrl(''), false);

  assert.equal(isSafeExternalUrl('https://example.com/page'), true);
  assert.equal(isSafeExternalUrl('http://localhost:3000'), true);
  assert.equal(isSafeExternalUrl('https://user:pass@example.com'), false);
  assert.equal(isSafeExternalUrl('javascript:alert(1)'), false);
  assert.equal(isSafeExternalUrl('data:text/html,hi'), false);
  assert.equal(isSafeExternalUrl('karrenta://start'), false);

  const built = searchUrl('матовое стекло & окна', 'wikipedia');
  assert.equal(
    built,
    'karrenta://search?q=%D0%BC%D0%B0%D1%82%D0%BE%D0%B2%D0%BE%D0%B5%20%D1%81%D1%82%D0%B5%D0%BA%D0%BB%D0%BE%20%26%20%D0%BE%D0%BA%D0%BD%D0%B0&engine=wikipedia',
  );
  assert.equal(resolveAddress(built), built);
  assert.equal(resolveAddress('karrenta://search?q=rust'), 'karrenta://search?q=rust');
  assert.equal(resolveAddress('karrenta://search'), null);
  assert.equal(resolveAddress('karrenta://search?q='), null);

  assert.deepEqual(parseSearchUrl(built), { query: 'матовое стекло & окна', engine: 'wikipedia' });
  assert.deepEqual(parseSearchUrl('https://www.google.com/search?q=hello+world'), { query: 'hello world', engine: 'google' });
  assert.deepEqual(parseSearchUrl('https://duckduckgo.com/?q=karrenta'), { query: 'karrenta', engine: 'duckduckgo' });
  assert.equal(parseSearchUrl('https://example.com/?q=nope'), null);

  assert.equal(proxyUrlFor('https://example.com/a?b=1', 'tok123', 2), '/browser/proxy?url=https%3A%2F%2Fexample.com%2Fa%3Fb%3D1&t=tok123&_r=2');
  assert.equal(proxyUrlFor('https://example.com'), '/browser/proxy?url=https%3A%2F%2Fexample.com');

  assert.equal(siteLabel('karrenta://search?q=Rust&engine=duckduckgo'), 'Поиск: Rust');
  const longLabel = siteLabel('karrenta://search?q=' + encodeURIComponent('очень длинный поисковый запрос для проверки обрезки'));
  assert.ok(longLabel.startsWith('Поиск: '));
  assert.ok(longLabel.length <= 30);
  assert.ok(longLabel.endsWith('…'));
});

for (const design of ['mosaic', 'material']) {
  test(`renderBrowserModern (${design}): start page renders with quick dial and embedded engine footer`, () => {
    const html = renderBrowserModern(design, makeApi(design), makeBrowser({ url: 'karrenta://start' }));
    if (design === 'material') {
      assert.ok(html.includes('knt-br-wordmark'));
      assert.ok(html.includes('knt-br-shortcuts'));
      assert.ok(html.includes('knt-br-chrome'));
    } else {
      assert.ok(html.includes('За следующей идеей.'));
    }
    assert.ok(html.includes('https://ru.wikipedia.org'));
    assert.ok(html.includes('https://github.com'));
    assert.ok(html.includes('karrenta://whats-new'));
    assert.ok(html.includes('Встроенный движок Karrenta'));
    assert.ok(html.includes('data-form="browser-search"'));
    assert.ok(html.includes('data-form="browser-address"'));
    assert.ok(html.includes('data-action="browser-reader"'));
  });

  test(`renderBrowserModern (${design}): external URL renders sandboxed proxy iframe without allow-same-origin`, () => {
    const url = 'https://example.com/article';
    const html = renderBrowserModern(
      design,
      makeApi(design),
      makeBrowser(
        { url, loading: true, nonce: 3, zoom: 115 },
        { engineStatus: { checked: true, available: true, token: 'abc', version: '6.0' } },
      ),
    );
    assert.ok(html.includes('<iframe class="br-frame"'));
    assert.ok(html.includes('sandbox="allow-scripts allow-forms"'));
    assert.ok(!html.includes('allow-same-origin'));
    assert.ok(html.includes('src="/browser/proxy?url=https%3A%2F%2Fexample.com%2Farticle&amp;t=abc&amp;_r=3"'));
    assert.ok(html.includes('br-progress is-loading'));
    assert.ok(html.includes('zoom: 1.15;'));
    assert.ok(html.includes(`href="${url}" target="_blank" rel="noopener noreferrer"`));
  });

  test(`renderBrowserModern (${design}): external URL without engine shows clean fallback card`, () => {
    const url = 'https://example.com/';
    const html = renderBrowserModern(
      design,
      makeApi(design),
      makeBrowser(
        { url },
        { engineStatus: { checked: true, available: false, token: '', version: '' } },
      ),
    );
    assert.ok(!html.includes('<iframe'));
    assert.ok(html.includes('локальный сервер Rust'));
    assert.ok(html.includes('Открыть во внешнем браузере'));
    assert.ok(html.includes('data-action="browser-reader"'));
  });

  test(`renderBrowserModern (${design}): reader mode renders blocks and escapes XSS payloads`, () => {
    const url = 'https://example.com/post';
    const xss = '<script>alert(1)</script><img src=x onerror=alert(2)>';
    const html = renderBrowserModern(
      design,
      makeApi(design),
      makeBrowser(
        { url, reader: true },
        {
          engineStatus: { checked: true, available: true, token: 'abc', version: '6.0' },
          readerCache: {
            [url]: {
              loading: false,
              error: '',
              article: {
                title: `Title ${xss}`,
                site: `Site ${xss}`,
                description: `Desc ${xss}`,
                blocks: [
                  { type: 'h2', text: `Heading ${xss}` },
                  { type: 'p', text: `Body ${xss}` },
                  { type: 'li', text: 'First bullet' },
                  { type: 'blockquote', text: 'Quoted text' },
                  { type: 'script', text: 'Forced to paragraph' },
                ],
              },
            },
          },
        },
      ),
    );
    assert.ok(html.includes('class="br-reader"'));
    assert.ok(html.includes('&lt;script&gt;alert(1)&lt;/script&gt;'));
    assert.ok(!html.includes('<script>'));
    assert.ok(!html.includes('<img src=x'));
    assert.ok(html.includes('<ul><li>First bullet</li></ul>'));
    assert.ok(html.includes('<blockquote>Quoted text</blockquote>'));
    assert.ok(html.includes('<p>Forced to paragraph</p>'));
  });

  test(`renderBrowserModern (${design}): search page renders results and escapes XSS payloads`, () => {
    const q = 'karrenta <os>';
    const url = searchUrl(q, 'duckduckgo');
    const html = renderBrowserModern(
      design,
      makeApi(design),
      makeBrowser(
        { url },
        {
          engineStatus: { checked: true, available: true, token: 'abc', version: '6.0' },
          searchCache: {
            [`duckduckgo:${q}`]: {
              loading: false,
              error: '',
              source: 'duckduckgo',
              results: [
                {
                  title: '<b>Karrenta</b>',
                  domain: 'example.com',
                  url: 'https://example.com/os',
                  snippet: '<script>evil()</script>Описание',
                },
                {
                  title: 'Bad JS',
                  domain: 'evil',
                  url: 'javascript:alert(1)',
                  snippet: 'Must be filtered out',
                },
              ],
            },
          },
        },
      ),
    );
    assert.ok(html.includes('data-action="browser-search-engine" data-id="duckduckgo"'));
    assert.ok(html.includes('data-action="browser-search-engine" data-id="wikipedia"'));
    assert.ok(html.includes('data-action="browser-nav" data-id="https://example.com/os"'));
    assert.ok(html.includes('&lt;b&gt;Karrenta&lt;/b&gt;'));
    assert.ok(html.includes('&lt;script&gt;evil()&lt;/script&gt;'));
    assert.ok(!html.includes('javascript:alert(1)'));
    assert.ok(!html.includes('<script>evil()'));
  });
}

test('renderBrowserView (astrasky): renders embedded iframe and search results safely', () => {
  const api = makeApi('astrasky');
  const frameHtml = renderBrowserView(
    api,
    makeBrowser(
      { url: 'https://example.com/', loading: false },
      { engineStatus: { checked: true, available: true, token: 'xyz', version: '6.0' } },
    ),
  );
  assert.ok(frameHtml.includes('browser-layout'));
  assert.ok(frameHtml.includes('<iframe class="br-frame"'));
  assert.ok(frameHtml.includes('sandbox="allow-scripts allow-forms"'));
  assert.ok(!frameHtml.includes('allow-same-origin'));
  assert.ok(frameHtml.includes('is-frame'));

  const q = 'rust';
  const searchHtml = renderBrowserView(
    api,
    makeBrowser(
      { url: searchUrl(q, 'wikipedia') },
      {
        engineStatus: { checked: true, available: true, token: 'xyz', version: '6.0' },
        searchCache: {
          'wikipedia:rust': {
            loading: false,
            error: '',
            source: 'wikipedia',
            results: [
              { title: 'Rust', domain: 'ru.wikipedia.org', url: 'https://ru.wikipedia.org/wiki/Rust', snippet: 'Язык программирования' },
            ],
          },
        },
      },
    ),
  );
  assert.ok(searchHtml.includes('browser-search-results'));
  assert.ok(searchHtml.includes('https://ru.wikipedia.org/wiki/Rust'));
  assert.ok(searchHtml.includes('Язык программирования'));
});

test('karrenta://whats-new resolves and renders embedded showcase iframe across all designs', () => {
  assert.equal(resolveAddress('karrenta://whats-new'), 'karrenta://whats-new');
  assert.equal(isLikelyUrl('karrenta://whats-new'), true);
  assert.equal(siteLabel('karrenta://whats-new'), 'Обзор 6.0');

  for (const design of ['mosaic', 'material', 'astrasky']) {
    const html = renderBrowserView(
      makeApi(design),
      makeBrowser({ url: 'karrenta://whats-new' }),
    );
    assert.ok(html.includes('is-frame'), `${design}: full-bleed frame class`);
    assert.ok(html.includes('./whats-new.html?'), `${design}: points to whats-new.html`);
    assert.ok(html.includes(`design=${design}`), `${design}: passes active design param`);
    assert.ok(html.includes('embedded=1'), `${design}: passes embedded=1`);
  }
});
