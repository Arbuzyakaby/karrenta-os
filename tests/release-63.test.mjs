import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { designPicker, applyAppearance, normalizeAppearance, row } from '../web/ui/customization.js';
import { SETTING, normalizeSchema } from '../web/core/settings-schema.js';
import { setComparePos, museum, museumPage } from '../web/anniversary/museum.js';
import { renderAboutModern } from '../web/apps/about-modern.js';
import { renderAbout } from '../web/apps/about.js';

test('KarrentaOS 6.3 font system: exactly 3 custom fonts + 1 bundled third-party Roboto, zero external CDN', () => {
  const fontSetting = SETTING.font;
  assert.deepEqual(fontSetting.values, ['native', 'karrenta-sans', 'karrenta-display', 'karrenta-mono', 'roboto']);
  assert.equal(fontSetting.def, 'karrenta-sans');
  assert.deepEqual(SETTING.monoFont.values, ['karrenta-mono']);

  for (const file of [
    'karrenta-sans-latin.woff2',
    'karrenta-sans-latin-ext.woff2',
    'karrenta-sans-cyrillic.woff2',
    'karrenta-sans-cyrillic-ext.woff2',
    'karrenta-display-latin.woff2',
    'karrenta-display-cyrillic.woff2',
    'karrenta-mono-latin.woff2',
    'karrenta-mono-cyrillic.woff2',
  ]) {
    const p = new URL(`../web/assets/fonts/${file}`, import.meta.url);
    assert.ok(fs.existsSync(p) && fs.statSync(p).size > 15000, `missing or empty custom font ${file}`);
  }

  const indexHtml = fs.readFileSync(new URL('../web/index.html', import.meta.url), 'utf8');
  assert.ok(!indexHtml.includes('fonts.googleapis.com'), 'index.html must not load external Google Fonts CDN');
  assert.ok(indexHtml.includes('./styles/base/fonts.css'), 'index.html must load centralized fonts.css');

  const fontsHtml = fs.readFileSync(new URL('../web/fonts.html', import.meta.url), 'utf8');
  assert.ok(!fontsHtml.includes('fonts.googleapis.com'), 'fonts.html must not load external Google Fonts CDN');
  assert.ok(fontsHtml.includes('#EF4444') && fontsHtml.includes('#0A0A0A') && fontsHtml.includes('#FAFAFA'), 'fonts.html implements VoiceBox palette');
  assert.ok(fontsHtml.includes('Zażółć gęślą jaźń'), 'fonts.html includes Polish pangram');

  // Legacy font values migrate cleanly to custom Karrenta fonts
  assert.equal(normalizeAppearance({ font: 'astra' }).font, 'karrenta-sans');
  assert.equal(normalizeAppearance({ font: 'mono' }).font, 'karrenta-mono');
  assert.equal(normalizeAppearance({ monoFont: 'cascadia' }).monoFont, 'karrenta-mono');
});

test('whats-new.html is removed and replaced by fonts.html', () => {
  assert.equal(fs.existsSync(new URL('../web/whats-new.html', import.meta.url)), false);
  assert.equal(fs.existsSync(new URL('../web/fonts.html', import.meta.url)), true);
});

test('Heritage is visually hidden from UI pickers while remaining valid in schema', () => {
  const pickerHtml = designPicker({ design: 'mosaic' });
  assert.ok(pickerHtml.includes('data-design-choice="mosaic"'));
  assert.ok(pickerHtml.includes('data-design-choice="material"'));
  assert.ok(pickerHtml.includes('data-design-choice="astrasky"'));
  assert.ok(!pickerHtml.includes('data-design-choice="heritage"'), 'Heritage must be visually hidden in designPicker');

  const designRowHtml = row('design', { design: 'mosaic' });
  assert.ok(!designRowHtml.includes('value="heritage"'), 'Heritage must be hidden from Settings select dropdown');

  const spacesSrc = fs.readFileSync(new URL('../web/anniversary/spaces.js', import.meta.url), 'utf8');
  assert.ok(!spacesSrc.includes("['heritage'"), 'Heritage must be visually hidden in Theme Studio');

  // Schema still accepts heritage for backward compatibility
  assert.equal(normalizeSchema({ design: 'heritage' }).design, 'heritage');
});

test('Museum comparison slider clamps/persists position and CSS fixes specificity and scale', () => {
  assert.equal(setComparePos(25), 25);
  assert.equal(setComparePos(-10), 0);
  assert.equal(setComparePos(150), 100);
  setComparePos(62.5);
  museumPage('compare');
  const html = museum();
  assert.ok(html.includes('--pos:62.5%'), 'compare view uses persisted slider position');
  assert.ok(html.includes('value="62.5"'), 'range input syncs with persisted position');
  setComparePos(50);

  const css = fs.readFileSync(new URL('../web/anniversary/edition.css', import.meta.url), 'utf8');
  assert.ok(css.includes("#desktop .an-compare input[type='range']"), 'high-specificity range override beats desktop.css');
  assert.ok(css.includes('object-fit: contain'), 'compare screenshots render at true uncropped scale');
  assert.ok(css.includes('max-height: min(58vh, 520px)'), 'compare container constrains vertical scale');
});

test('Button unification: About CTA order is consistent across Mosaic, Kontur, and AstraSky', () => {
  const fakeApi = { state: { settings: { design: 'mosaic', language: 'ru' } } };
  const mos = renderAboutModern('mosaic', fakeApi);
  const knt = renderAboutModern('material', fakeApi);
  const air = renderAbout(fakeApi);

  for (const [name, html] of [['mosaic', mos], ['material', knt], ['astrasky', air]]) {
    const iFonts = html.indexOf('data-action="open-fonts"');
    const iFiles = html.indexOf('data-open="files"');
    const iSettings = html.indexOf('data-open="settings"');
    assert.ok(iFonts >= 0 && iFiles > iFonts && iSettings > iFiles, `${name}: expected Fonts -> Files -> Settings button order`);
  }
});
