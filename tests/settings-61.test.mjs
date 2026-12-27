import test from 'node:test';
import assert from 'node:assert/strict';

import {
  SCHEMA,
  SECTIONS,
  SECTION_ALIASES,
  DEFAULTS,
  SETTING,
  QUICK_PRESETS,
  checkSetting,
  normalizeSchema,
  isSettingModified,
  getModifiedSettings,
  getModifiedCountBySection,
  detectActivePreset,
  applyPresetBundle,
  exportSettingsJson,
  importSettingsJson,
  getSettingsDiagnostics,
} from '../web/core/settings-schema.js';
import {
  normalizeAppearance,
  livePreviewCard,
  quickPresetsGrid,
  styleSnapshot,
  personalizationPage,
  keyboardPage,
} from '../web/ui/customization.js';
import { setApi, local } from '../web/apps/shared.js';
import { renderSettings } from '../web/apps/settings.js';

const NEW_KEYS = [
  'textScale', 'lineHeight', 'monoFont', 'windowShadowDepth', 'activeAccentBorder',
  'inactiveDimLevel', 'scrollbarStyle', 'focusRingStyle',
  'clockSize', 'clock24h', 'wallpaperVignette', 'signatureStyle', 'desktopIconGap',
  'titlebarDblClickAction', 'snapThreshold', 'centerNewWindows', 'rememberWindowBounds',
  'showWindowShadows', 'compactTitlebars', 'windowGap', 'showWindowBadges',
  'animSpeed', 'ecoBlur', 'hoverTransitions', 'ambientGlow', 'gpuLayers', 'reduceFlicker',
  'warmthLevel', 'selectionContrast',
  'autoLockTimeout', 'blurOnLock', 'confirmCloseApps', 'startupBehavior', 'clipboardHistoryLimit',
];

function makeMockApi(design = 'mosaic', overrides = {}) {
  const settings = normalizeAppearance({ ...DEFAULTS, design, name: 'Тестер', ...overrides });
  return {
    state: {
      settings,
      files: [{ id: 'f1', name: 'readme.txt', type: 'text', content: 'hello world' }],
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

test('KOS 6.1 schema contains unique keys, legacy sections, and all 34 new wired settings', () => {
  const keys = SCHEMA.map(item => item.key);
  assert.equal(new Set(keys).size, keys.length, 'schema keys must be unique');
  assert.ok(SCHEMA.length >= 150, `expected expanded schema, got ${SCHEMA.length}`);
  assert.equal(SECTION_ALIASES.appearance, 'personalization');
  assert.equal(SECTION_ALIASES.material, 'sky');
  assert.ok(SECTIONS.personalization && SECTIONS.windows && SECTIONS.privacy && SECTIONS.motion);

  for (const key of NEW_KEYS) {
    const item = SETTING[key];
    assert.ok(item, `missing new setting: ${key}`);
    assert.ok(SECTIONS[item.section], `invalid section for ${key}: ${item.section}`);
    const checked = checkSetting(key, item.def);
    assert.equal(checked.ok, true, `default value for ${key} must be valid`);
  }
});

test('KOS 6.1 validation clamps ranges, checks enums/bools, and rejects invalid values', () => {
  assert.deepEqual(checkSetting('textScale', 500), { ok: true, value: 125 });
  assert.deepEqual(checkSetting('textScale', 10), { ok: true, value: 85 });
  assert.deepEqual(checkSetting('wallpaperVignette', 120), { ok: true, value: 80 });
  assert.deepEqual(checkSetting('desktopIconGap', 2), { ok: true, value: 4 });
  assert.deepEqual(checkSetting('snapThreshold', 99), { ok: true, value: 64 });
  assert.deepEqual(checkSetting('warmthLevel', -5), { ok: true, value: 0 });
  assert.equal(checkSetting('windowShadowDepth', 'mega').ok, false);
  assert.equal(checkSetting('autoLockTimeout', '999').ok, false);
  assert.equal(checkSetting('startupBehavior', 'invalid').ok, false);
  assert.deepEqual(checkSetting('ecoBlur', 'true'), { ok: true, value: true });

  const norm = normalizeSchema({ textScale: 'bad', signatureStyle: 'alien', animSpeed: 'warp' });
  assert.equal(norm.textScale, 100);
  assert.equal(norm.signatureStyle, 'pill');
  assert.equal(norm.animSpeed, 'normal');
});

test('QUICK_PRESETS validate cleanly, apply bundles, and detect active preset accurately', () => {
  assert.equal(QUICK_PRESETS.length, 6);
  const ids = new Set();
  for (const preset of QUICK_PRESETS) {
    assert.ok(!ids.has(preset.id), `duplicate preset id: ${preset.id}`);
    ids.add(preset.id);
    assert.ok(preset.name && preset.description && Array.isArray(preset.swatch));
    for (const [k, v] of Object.entries(preset.settings)) {
      const check = checkSetting(k, v);
      assert.equal(check.ok, true, `preset ${preset.id} has invalid ${k}=${v}: ${check.error}`);
    }
    const applied = applyPresetBundle(DEFAULTS, preset.id);
    assert.ok(applied, `failed to apply preset ${preset.id}`);
    assert.equal(detectActivePreset(applied), preset.id, `must detect active preset ${preset.id}`);
  }

  assert.equal(applyPresetBundle(DEFAULTS, 'unknown'), null);
  const tweaked = { ...applyPresetBundle(DEFAULTS, 'neon'), rounding: 7 };
  assert.equal(detectActivePreset(tweaked), null);
});

test('modified settings helpers track scalar, color, range, and array diffs', () => {
  const clean = { ...DEFAULTS };
  assert.equal(getModifiedSettings(clean).length, 0);
  assert.deepEqual(getModifiedCountBySection(clean), {});

  assert.equal(isSettingModified('accent', '#4C6FFF'), false);
  assert.equal(isSettingModified('accent', '#ff6fa3'), true);
  assert.equal(isSettingModified('pinnedApps', [...DEFAULTS.pinnedApps]), false);
  assert.equal(isSettingModified('pinnedApps', ['files', 'settings']), true);

  const dirty = {
    ...DEFAULTS,
    accent: '#ff6fa3',
    compactTitlebars: true,
    windowGap: 16,
    ecoBlur: true,
  };
  const mods = getModifiedSettings(dirty);
  assert.equal(mods.length, 4);
  const counts = getModifiedCountBySection(dirty);
  assert.equal(counts.personalization, 1);
  assert.equal(counts.windows, 2);
  assert.equal(counts.motion, 1);
});

test('exportSettingsJson, importSettingsJson, and getSettingsDiagnostics work end-to-end', () => {
  const source = {
    ...DEFAULTS,
    accent: '#2ec5e6',
    textScale: 112,
    ecoBlur: true,
    startupBehavior: 'launcher',
    notARealKey: 'ignored',
  };
  const exported = exportSettingsJson(source);
  assert.equal(exported.kind, 'karrenta-settings');
  assert.equal(exported.count, SCHEMA.length);
  assert.equal('notARealKey' in exported.settings, false);

  const imported = importSettingsJson(JSON.stringify(exported), DEFAULTS);
  assert.equal(imported.ok, true);
  assert.equal(imported.settings.accent, '#2ec5e6');
  assert.equal(imported.settings.textScale, 112);
  assert.equal(imported.settings.ecoBlur, true);
  assert.equal(imported.settings.startupBehavior, 'launcher');

  const styleImport = importSettingsJson({ kind: 'karrenta-style', settings: { rounding: 24, fake: 1 } }, DEFAULTS);
  assert.equal(styleImport.ok, true);
  assert.equal(styleImport.settings.rounding, 24);
  assert.ok(styleImport.skipped.includes('fake'));

  assert.equal(importSettingsJson('{bad json', DEFAULTS).ok, false);
  assert.equal(importSettingsJson({ unknown: 1 }, DEFAULTS).ok, false);

  const diag = getSettingsDiagnostics(source, 4096);
  assert.equal(diag.totalKeys, SCHEMA.length);
  assert.equal(diag.modifiedCount, 4);
  assert.equal(diag.defaultCount, SCHEMA.length - 4);
  assert.equal(diag.storageBytes, 4096);
});

test('styleSnapshot excludes privacy and runtime settings', () => {
  const snap = styleSnapshot({
    ...DEFAULTS,
    textScale: 115,
    autoLockTimeout: '15',
    confirmCloseApps: true,
    clipboardHistoryLimit: '10',
  });
  assert.equal(snap.textScale, 115);
  assert.equal('autoLockTimeout' in snap, false);
  assert.equal('confirmCloseApps' in snap, false);
  assert.equal('clipboardHistoryLimit' in snap, false);
});

test('livePreviewCard, quickPresetsGrid, keyboardPage, and Settings views render across all 3 designs safely', () => {
  const xss = '<img src=x onerror=alert(1)>';
  for (const design of ['mosaic', 'material', 'astrasky']) {
    const api = makeMockApi(design, { accent: '#8b6bff', textScale: 108, ecoBlur: true, compactTitlebars: true });
    api.state.settings.name = xss;
    api.state.settings.desktopGreeting = xss;
    setApi(api);

    for (const section of ['home', 'personalization', 'changed', 'diagnostics', 'keyboard']) {
      local.settings.section = section;
      local.settings.query = '';
      local.settings.listOpen = false;
      const html = renderSettings();
      assert.ok(!html.includes(xss), `${design}/${section} must escape XSS`);
      assert.ok(html.includes('as-settings-main'), `${design}/${section} missing main container`);
      assert.ok(html.includes('as-filter-pill'), `${design}/${section} missing changed filter pill`);
      assert.ok(html.includes('data-field="settings-search"'), `${design}/${section} missing search`);

      if (section === 'home') {
        assert.ok(html.includes('as-quick-presets'), `${design} home missing quick presets`);
      }
      if (section === 'personalization') {
        assert.ok(html.includes('data-live-preview'), `${design} personalization missing live preview`);
        assert.ok(html.includes('data-field="accent-hex"'), `${design} personalization missing hex input`);
        assert.ok(html.includes('as-row-reset'), `${design} personalization missing per-setting reset button`);
      }
      if (section === 'changed') {
        assert.ok(html.includes('as-diff-row'), `${design} changed view missing diff rows`);
        assert.ok(html.includes('settings-reset-all'), `${design} changed view missing reset all`);
      }
      if (section === 'diagnostics') {
        assert.ok(html.includes('as-diag-grid'), `${design} diagnostics missing stats grid`);
        assert.ok(html.includes('settings-json-copy'), `${design} diagnostics missing copy JSON`);
        assert.ok(html.includes('settings-json-export'), `${design} diagnostics missing export JSON`);
        assert.ok(html.includes('settings-json-import'), `${design} diagnostics missing import JSON`);
        assert.ok(html.includes('settings-json-paste'), `${design} diagnostics missing paste JSON`);
      }
      if (section === 'keyboard') {
        assert.ok(html.includes('<kbd>'), `${design} keyboard view missing kbd badges`);
        assert.ok(html.includes('as-kbd-banner'), `${design} keyboard view missing banner`);
      }
    }
  }

  const s = normalizeAppearance({ ...DEFAULTS, accent: '#ff6fa3', rounding: 20, textScale: 110, density: 'spacious' });
  const lp = livePreviewCard(s);
  assert.ok(lp.includes('--alp-r:20px'));
  assert.ok(lp.includes('#ff6fa3'));
  assert.ok(lp.includes('Текст 110 %'));

  const qp = quickPresetsGrid(applyPresetBundle(DEFAULTS, 'focus'));
  assert.ok(qp.includes('data-id="focus" aria-pressed="true"'));
  assert.ok(personalizationPage(s).includes('data-live-preview'));
  assert.ok(keyboardPage().includes('Ctrl'));
});
