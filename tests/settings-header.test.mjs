import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { DEFAULTS } from '../web/core/settings-schema.js';
import { normalizeAppearance } from '../web/ui/customization.js';
import { setApi, local } from '../web/apps/shared.js';
import { renderSettings, nextSettingsScrolled } from '../web/apps/settings.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const readCss = rel => fs.readFileSync(path.join(rootDir, rel), 'utf8');

function makeMockApi(design = 'astrasky', overrides = {}) {
  const settings = normalizeAppearance({ ...DEFAULTS, design, name: 'Тестер', ...overrides });
  return {
    state: {
      settings,
      files: [{ id: 'f1', name: 'readme.txt', type: 'text', content: 'hello' }],
      notes: [{ id: 'n1', title: 'Test', body: 'Body' }],
      tasks: [],
      events: [],
      notifications: [],
      styleProfiles: [],
      revision: 1,
    },
    refresh() {},
    persist() {},
    applySettings() {},
    toast() {},
    windowsInfo: () => [],
  };
}

test('nextSettingsScrolled applies clean hysteresis and rejects invalid values', () => {
  assert.equal(nextSettingsScrolled(0, false), false);
  assert.equal(nextSettingsScrolled(-10, true), false);
  assert.equal(nextSettingsScrolled(Number.NaN, true), false);
  assert.equal(nextSettingsScrolled(4, false), false);
  assert.equal(nextSettingsScrolled(6, false), false);
  assert.equal(nextSettingsScrolled(7, false), true);
  assert.equal(nextSettingsScrolled(120, false), true);
  // Hysteresis: once scrolled, stays scrolled down to scrollTop > 2
  assert.equal(nextSettingsScrolled(5, true), true);
  assert.equal(nextSettingsScrolled(3, true), true);
  assert.equal(nextSettingsScrolled(2, true), false);
  assert.equal(nextSettingsScrolled(0, true), false);
});

test('Settings header renders consistent structure across all 4 design languages', () => {
  for (const design of ['mosaic', 'material', 'astrasky', 'heritage']) {
    setApi(makeMockApi(design, { accent: '#ff6fa3' }));

    // Home page: title is "Настройки", no breadcrumb root link
    local.settings.section = 'home';
    local.settings.query = '';
    local.settings.listOpen = false;
    local.settings.scrolled = false;
    const homeHtml = renderSettings();
    assert.match(homeHtml, /<header class="as-page-bar">/, `${design} home missing .as-page-bar`);
    assert.match(homeHtml, /<button type="button" class="as-back"/, `${design} home .as-back must be type="button"`);
    assert.ok(!homeHtml.includes('class="as-trail-root"'), `${design} home must not render breadcrumb root`);
    assert.match(homeHtml, /<h1>Настройки<\/h1>/, `${design} home must render h1 Настройки`);
    assert.ok(homeHtml.includes('class="as-bar-mod-btn"'), `${design} home should show modified counter pill`);

    // Sub-section: breadcrumb root + chevron + section title
    local.settings.section = 'personalization';
    const subHtml = renderSettings();
    assert.match(subHtml, /<button type="button" class="as-trail-root"[^>]*>Настройки<\/button>/, `${design} sub-section missing .as-trail-root`);
    assert.match(subHtml, /<h1>Персонализация<\/h1>/, `${design} sub-section missing section h1`);

    // Changed section hides the modified pill (already on changed page)
    local.settings.section = 'changed';
    const changedHtml = renderSettings();
    assert.ok(!changedHtml.includes('class="as-bar-mod-btn"'), `${design} changed section must hide .as-bar-mod-btn`);

    // Search view renders breadcrumb "Поиск" and hides modified pill
    local.settings.section = 'personalization';
    local.settings.query = 'обои';
    const searchHtml = renderSettings();
    assert.match(searchHtml, /<h1>Поиск<\/h1>/, `${design} search must render h1 Поиск`);
    assert.ok(!searchHtml.includes('class="as-bar-mod-btn"'), `${design} search must hide .as-bar-mod-btn`);
  }
});

test('renderSettings preserves is-scrolled on same-view refresh and resets on view switch across all 4 designs', () => {
  for (const design of ['mosaic', 'material', 'astrasky', 'heritage']) {
    setApi(makeMockApi(design));
    local.settings.section = 'personalization';
    local.settings.query = '';
    local.settings.listOpen = false;
    local.settings._viewKey = 'personalization';
    local.settings.scrolled = true;

    // Same section re-render (e.g. toggling a switch while scrolled): MUST keep is-scrolled
    const scrolledHtml = renderSettings();
    assert.match(
      scrolledHtml,
      /<main class="as-settings-main settings-content is-scrolled" data-view="personalization">/,
      `${design} must preserve .is-scrolled on same-view re-render`
    );

    // Switching section: MUST clear is-scrolled
    local.settings.section = 'display';
    const switchedHtml = renderSettings();
    assert.match(
      switchedHtml,
      /<main class="as-settings-main settings-content" data-view="display">/,
      `${design} must clear .is-scrolled when switching section`
    );
    assert.equal(local.settings.scrolled, false);

    // Scrolled inside search results: re-rendering same query preserves is-scrolled, changing query resets it
    local.settings.query = 'тема';
    renderSettings();
    local.settings.scrolled = true;
    const searchScrolledHtml = renderSettings();
    assert.ok(searchScrolledHtml.includes('as-settings-main settings-content is-scrolled'), `${design} search same-query refresh must preserve is-scrolled`);

    local.settings.query = 'обои';
    const searchChangedHtml = renderSettings();
    assert.ok(!searchChangedHtml.includes('as-settings-main settings-content is-scrolled'), `${design} changing search query must reset is-scrolled`);
  }
});

test('Settings header CSS invariants prevent scroll-bounce, breakpoint mismatch, Heritage clash, and expressive interference', () => {
  const baseCss = readCss('web/styles/base/settings.css');
  const astraCss = readCss('web/styles/themes/astrasky/settings.css');
  const mosaicCss = readCss('web/styles/themes/mosaic/settings.css');
  const expressiveCss = readCss('web/styles/themes/mosaic/expressive.css');

  // 1. Window app-content locks overflow so .as-settings-main is the sole scrollport
  assert.match(baseCss, /#desktop \.window-settings \.app-content\s*\{[^}]*overflow:\s*hidden/);
  assert.match(baseCss, /#desktop \.as-settings-main\.settings-content\s*\{[^}]*padding:\s*0/);

  // 2. Fixed sticky header height & z-index >= 20, with NO height/padding/font-size mutation on .is-scrolled
  assert.match(baseCss, /#desktop \.as-page-bar\s*\{[^}]*position:\s*sticky[^}]*z-index:\s*20[^}]*height:\s*56px/s);
  assert.ok(!/\.is-scrolled\s+\.as-page-bar\s*\{[^}]*(min-height|height|padding-top|padding-bottom)\s*:/s.test(baseCss), 'base/settings.css must not mutate header height/padding on .is-scrolled');
  assert.ok(!/\.is-scrolled[^{]*\.as-trail[^{]*\{[^}]*font-size\s*:/s.test(astraCss), 'astrasky/settings.css must not mutate header font-size on .is-scrolled');
  assert.ok(!/\.is-scrolled[^{]*\.as-trail[^{]*\{[^}]*font-size\s*:/s.test(mosaicCss), 'mosaic/settings.css must not mutate header font-size on .is-scrolled');

  // 3. Unified 720px narrow breakpoint across base, astrasky, and mosaic (no 700px mismatch)
  assert.ok(baseCss.includes('@container app-window (max-width: 720px)'));
  assert.ok(astraCss.includes('@container app-window (max-width: 720px)'));
  assert.ok(mosaicCss.includes('@container app-window (max-width: 720px)'));
  assert.ok(!mosaicCss.includes('@container app-window (width < 700px)'), 'mosaic/settings.css must not keep mismatched 700px breakpoint');

  // 4. Narrow header keeps single-line ellipsis (prevents 2-line wrap jump)
  const narrowBase = baseCss.slice(baseCss.indexOf('@container app-window (max-width: 720px)'));
  assert.match(narrowBase, /#desktop \.as-trail h1\s*\{[^}]*white-space:\s*nowrap[^}]*text-overflow:\s*ellipsis/);

  // 5. Heritage light + dark explicit header styling
  assert.ok(astraCss.includes('#desktop[data-design="heritage"] .as-page-bar'));
  assert.ok(astraCss.includes('#desktop[data-design="heritage"] .as-settings-main.is-scrolled .as-page-bar'));
  assert.ok(astraCss.includes('#desktop.dark[data-design="heritage"] .as-settings-main.is-scrolled .as-page-bar'));

  // 6. Kontur Expressive excludes header buttons from generic [class*="knt-"] button overrides
  assert.ok(expressiveCss.includes(':not(.as-trail-root):not(.as-back):not(.as-bar-mod-btn)'));
});
