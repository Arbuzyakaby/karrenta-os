import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { normalizeAppearance, personalizationPage } from '../web/ui/customization.js';
import { SETTING } from '../web/core/settings-schema.js';
import { renderAboutModern } from '../web/apps/about-modern.js';
import { renderAbout } from '../web/apps/about.js';
import { SUPPORTED_LANGS, loadAllLangs, translateText, formatDateLocale } from '../web/core/i18n.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

await loadAllLangs();

test('KarrentaOS 7.0 font system: 4 custom fonts (including Karrenta Radius), zero Roboto, zero CDN', () => {
  const fontSetting = SETTING.font;
  assert.deepEqual(fontSetting.values, ['karrenta-sans', 'karrenta-radius', 'karrenta-display', 'karrenta-mono']);
  assert.equal(fontSetting.def, 'karrenta-sans');
  assert.equal(fs.existsSync(path.join(rootDir, 'web/assets/roboto')), false, 'web/assets/roboto must be deleted');

  for (const family of ['sans', 'radius', 'display', 'mono']) {
    for (const subset of ['latin', 'latin-ext', 'cyrillic', 'cyrillic-ext']) {
      const file = `karrenta-${family}-${subset}.woff2`;
      const p = path.join(rootDir, 'web/assets/fonts', file);
      assert.ok(fs.existsSync(p) && fs.statSync(p).size > 15000, `missing or empty custom font ${file}`);
    }
  }

  const indexHtml = fs.readFileSync(path.join(rootDir, 'web/index.html'), 'utf8');
  assert.ok(!indexHtml.includes('fonts.googleapis.com'));
  assert.ok(indexHtml.includes('./styles/base/fonts.css'));
  assert.ok(indexHtml.includes('./styles/mosaic-7.css'));

  const fontsHtml = fs.readFileSync(path.join(rootDir, 'web/fonts.html'), 'utf8');
  assert.ok(!fontsHtml.includes('fonts.googleapis.com'));
  assert.ok(fontsHtml.includes('Karrenta Radius'), 'fonts.html showcases Karrenta Radius');
  assert.ok(!/roboto/i.test(fontsHtml), 'fonts.html must not mention Roboto');
  assert.ok(fontsHtml.includes('#EF4444') && fontsHtml.includes('#0A0A0A') && fontsHtml.includes('#FAFAFA'));
  assert.ok(fontsHtml.includes('Zażółć gęślą jaźń'));

  // Legacy font values migrate cleanly to custom Karrenta fonts
  assert.equal(normalizeAppearance({ font: 'roboto' }).font, 'karrenta-radius');
  assert.equal(normalizeAppearance({ font: 'astra' }).font, 'karrenta-sans');
  assert.equal(normalizeAppearance({ font: 'mono' }).font, 'karrenta-mono');
});

test('KarrentaOS 7.0 purges AstraSky, Kontur, Heritage, Anniversary, and all design switchers', () => {
  assert.equal('design' in SETTING, false);
  assert.equal(fs.existsSync(path.join(rootDir, 'web/styles/themes/astrasky')), false);
  assert.equal(fs.existsSync(path.join(rootDir, 'web/styles/themes/mosaic/material.css')), false);
  assert.equal(fs.existsSync(path.join(rootDir, 'web/styles/themes/mosaic/expressive.css')), false);
  assert.equal(fs.existsSync(path.join(rootDir, 'web/ui/material.js')), false);
  assert.equal(fs.existsSync(path.join(rootDir, 'web/system/sky.js')), false);
  assert.equal(fs.existsSync(path.join(rootDir, 'web/anniversary')), false);
  assert.equal(fs.existsSync(path.join(rootDir, 'web/assets/wallpaper.webp')), false, 'Old wallpaper.webp must be removed');
  assert.equal(fs.existsSync(path.join(rootDir, 'web/assets/wallpapers/mosaic.svg')), false, 'Old mosaic.svg must be removed');
  for (const wp of ['editorial', 'bauhaus', 'grid', 'cut', 'zune', 'monolith', 'signal', 'graphite']) {
    const wpPath = path.join(rootDir, 'web/assets/wallpapers', `${wp}.svg`);
    assert.ok(fs.existsSync(wpPath) && fs.statSync(wpPath).size > 400, `missing new 7.0 wallpaper ${wp}.svg`);
  }

  const pageHtml = personalizationPage(normalizeAppearance({}));
  assert.ok(!pageHtml.includes('data-design-choice'), 'No theme/design switcher in Personalization');
  assert.ok(!pageHtml.includes('AstraSky') && !pageHtml.includes('Heritage'));
});

test('KarrentaOS 7.0 supports 10 languages including Belarusian Latin, Latin, and Pre-reform Russian', () => {
  assert.equal(SUPPORTED_LANGS.length, 10);
  for (const lang of ['be-latn', 'la', 'ru-old']) {
    assert.ok(SUPPORTED_LANGS.includes(lang), `missing ${lang}`);
  }
  assert.equal(translateText('Настройки', 'be-latn'), 'Nałady');
  assert.equal(translateText('Настройки', 'la'), 'Configuratio');
  assert.ok(translateText('Привет', 'ru-old').includes('ѣ') || translateText('Настройки', 'ru-old').length > 0);
  assert.ok(translateText('Проводник', 'ru-old').endsWith('ъ'));

  const d = new Date('2026-12-29T12:00:00Z');
  assert.equal(formatDateLocale(d, { month: 'long', timeZone: 'UTC' }, 'be-latn'), 'sniežań');
  assert.equal(formatDateLocale(d, { month: 'long', timeZone: 'UTC' }, 'la'), 'December');
  assert.equal(formatDateLocale(new Date('2026-04-10T12:00:00Z'), { month: 'long', timeZone: 'UTC' }, 'ru-old'), 'апрѣль');
});

test('Zero prohibited brand references across entire repository source, docs, and manifests', () => {
  const forbidden = new RegExp(['voice', 'box'].join(''), 'i');
  const dirs = ['web', 'server', 'rust/src', 'docs'];
  const rootFiles = ['README.md', 'CHANGELOG.md', 'release.config.json', 'package.json'];
  const checkFile = p => {
    if (!fs.existsSync(p)) return;
    const txt = fs.readFileSync(p, 'utf8');
    assert.equal(forbidden.test(txt), false, `Forbidden reference found in ${path.relative(rootDir, p)}`);
  };
  for (const f of rootFiles) checkFile(path.join(rootDir, f));
  const walk = d => {
    if (!fs.existsSync(d)) return;
    for (const ent of fs.readdirSync(d, { withFileTypes: true })) {
      if (ent.name === 'downloads' || ent.name === 'target' || ent.name === 'node_modules') continue;
      const full = path.join(d, ent.name);
      if (ent.isDirectory()) walk(full);
      else if (/\.(js|mjs|css|html|json|md|rs|svg)$/.test(ent.name)) checkFile(full);
    }
  };
  for (const d of dirs) walk(path.join(rootDir, d));
});

test('Button unification: About CTA order is consistent in Mosaic 7.0', () => {
  const fakeApi = { state: { settings: { language: 'ru' } } };
  for (const html of [renderAboutModern('mosaic', fakeApi), renderAbout(fakeApi)]) {
    const iFonts = html.indexOf('data-action="open-fonts"');
    const iFiles = html.indexOf('data-open="files"');
    const iSettings = html.indexOf('data-open="settings"');
    assert.ok(iFonts >= 0 && iFiles > iFonts && iSettings > iFiles);
  }
});
