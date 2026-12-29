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

function makeMockApi(overrides = {}) {
  const settings = normalizeAppearance({ ...DEFAULTS, name: 'Тестер', ...overrides });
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

test('KarrentaOS 7.0 streamlined schema contains unique keys, valid sections, and zero design switchers', () => {
  const keys = SCHEMA.map(item => item.key);
  assert.equal(new Set(keys).size, keys.length, 'schema keys must be unique');
  assert.ok(SCHEMA.length >= 60 && SCHEMA.length <= 160, `expected streamlined schema, got ${SCHEMA.length}`);
  assert.equal('design' in SETTING, false, 'design setting must be removed');
  assert.equal('konturScheme' in SETTING, false, 'kontur settings must be removed');
  assert.equal('skyMotion' in SETTING, false, 'sky settings must be removed');
  assert.equal(SECTION_ALIASES.appearance, 'personalization');
  assert.ok(SECTIONS.personalization && SECTIONS.windows && SECTIONS.privacy && SECTIONS.motion);

  for (const item of SCHEMA) {
    assert.ok(SECTIONS[item.section], `invalid section for ${item.key}: ${item.section}`);
    const checked = checkSetting(item.key, item.def);
    assert.equal(checked.ok, true, `default value for ${item.key} must be valid`);
  }
});

test('KarrentaOS 7.0 validation clamps ranges, checks enums/bools, and rejects invalid values', () => {
  assert.deepEqual(checkSetting('textScale', 500), { ok: true, value: 125 });
  assert.deepEqual(checkSetting('textScale', 10), { ok: true, value: 85 });
  assert.deepEqual(checkSetting('dockSize', 99), { ok: true, value: 54 });
  assert.deepEqual(checkSetting('dockSize', 10), { ok: true, value: 36 });
  assert.equal(checkSetting('font', 'roboto').ok, false, 'Roboto must not be accepted as a valid font');
  assert.deepEqual(checkSetting('font', 'karrenta-radius'), { ok: true, value: 'karrenta-radius' });
  assert.deepEqual(checkSetting('language', 'be-latn'), { ok: true, value: 'be-latn' });
  assert.deepEqual(checkSetting('language', 'la'), { ok: true, value: 'la' });
  assert.deepEqual(checkSetting('language', 'ru-old'), { ok: true, value: 'ru-old' });

  const norm = normalizeSchema({ textScale: 'bad', font: 'alien' });
  assert.equal(norm.textScale, 100);
  assert.equal(norm.font, 'karrenta-sans');
});

test('QUICK_PRESETS (4 Mosaic 7.0 presets) validate cleanly, apply bundles, and detect active preset', () => {
  assert.equal(QUICK_PRESETS.length, 4);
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
  const tweaked = { ...applyPresetBundle(DEFAULTS, 'zune'), accent: '#123456' };
  assert.equal(detectActivePreset(tweaked), null);
});

test('modified settings helpers track scalar, color, range, and array diffs', () => {
  const clean = { ...DEFAULTS };
  assert.equal(getModifiedSettings(clean).length, 0);
  assert.deepEqual(getModifiedCountBySection(clean), {});

  assert.equal(isSettingModified('accent', DEFAULTS.accent.toLowerCase()), false);
  assert.equal(isSettingModified('accent', '#ff6fa3'), true);
  assert.equal(isSettingModified('pinnedApps', [...DEFAULTS.pinnedApps]), false);
  assert.equal(isSettingModified('pinnedApps', ['files', 'settings']), true);

  const dirty = {
    ...DEFAULTS,
    accent: '#ff6fa3',
    titleAlign: 'center',
    dockPosition: 'left',
  };
  const mods = getModifiedSettings(dirty);
  assert.equal(mods.length, 3);
  const counts = getModifiedCountBySection(dirty);
  assert.equal(counts.personalization, 1);
  assert.equal(counts.windows, 1);
  assert.equal(counts.dock, 1);
});

test('exportSettingsJson, importSettingsJson, and getSettingsDiagnostics work end-to-end', () => {
  const source = {
    ...DEFAULTS,
    accent: '#2ec5e6',
    textScale: 112,
    font: 'karrenta-radius',
    language: 'la',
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
  assert.equal(imported.settings.font, 'karrenta-radius');
  assert.equal(imported.settings.language, 'la');

  const styleImport = importSettingsJson({ kind: 'karrenta-style', settings: { wallpaper: 'grid', fake: 1 } }, DEFAULTS);
  assert.equal(styleImport.ok, true);
  assert.equal(styleImport.settings.wallpaper, 'grid');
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
    autoLock: '15',
  });
  assert.equal(snap.textScale, 115);
  assert.equal('autoLock' in snap, false);
});

test('livePreviewCard, quickPresetsGrid, keyboardPage, and Settings views render cleanly in Mosaic 7.0', () => {
  const xss = '<img src=x onerror=alert(1)>';
  const api = makeMockApi({ accent: '#EF4444', textScale: 108, font: 'karrenta-radius' });
  api.state.settings.name = xss;
  api.state.settings.desktopGreeting = xss;
  setApi(api);

  for (const section of ['home', 'personalization', 'changed', 'diagnostics', 'keyboard']) {
    local.settings.section = section;
    local.settings.query = '';
    local.settings.listOpen = false;
    const html = renderSettings();
    assert.ok(!html.includes(xss), `${section} must escape XSS`);
    assert.ok(!html.includes('data-design-choice'), `${section} must not contain theme switcher`);
    assert.ok(html.includes('as-settings-main'), `${section} missing main container`);
    assert.ok(html.includes('as-filter-pill'), `${section} missing changed filter pill`);
    assert.ok(html.includes('data-field="settings-search"'), `${section} missing search`);

    if (section === 'home') assert.ok(html.includes('as-quick-presets'));
    if (section === 'personalization') {
      assert.ok(html.includes('data-live-preview'));
      assert.ok(html.includes('data-field="accent-hex"'));
      assert.ok(html.includes('as-row-reset'));
    }
    if (section === 'changed') {
      assert.ok(html.includes('as-diff-row'));
      assert.ok(html.includes('settings-reset-all'));
    }
    if (section === 'diagnostics') {
      assert.ok(html.includes('as-diag-grid'));
      assert.ok(html.includes('settings-json-copy'));
      assert.ok(html.includes('settings-json-export'));
      assert.ok(html.includes('settings-json-import'));
      assert.ok(html.includes('settings-json-paste'));
    }
    if (section === 'keyboard') {
      assert.ok(html.includes('<kbd>'));
      assert.ok(html.includes('as-kbd-banner'));
    }
  }

  const s = normalizeAppearance({ ...DEFAULTS, accent: '#ff6fa3', textScale: 110, density: 'spacious' });
  const lp = livePreviewCard(s);
  assert.ok(lp.includes('#ff6fa3'));
  assert.ok(lp.includes('Текст 110 %'));

  const qp = quickPresetsGrid(applyPresetBundle(DEFAULTS, 'zune'));
  assert.ok(qp.includes('data-id="zune" aria-pressed="true"'));
  assert.ok(personalizationPage(s).includes('data-live-preview'));
  assert.ok(keyboardPage().includes('Ctrl'));
});
