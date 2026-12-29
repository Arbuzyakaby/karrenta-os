import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
const root = new URL('../',import.meta.url);
const archive = fileURLToPath(new URL('web/downloads/karrenta-windows.zip', root));
const manifest = JSON.parse(readFileSync(new URL('web/release.json',root)));
function entry(name, encoding = 'utf8') {
  const path = 'KarrentaOS/' + name;
  return process.platform === 'win32'
    ? execFileSync('tar.exe',['-xOf',archive,path],{windowsHide:true,encoding,maxBuffer:16000000})
    : execFileSync('unzip',['-p',archive,path],{encoding,maxBuffer:16000000});
}
const packed = JSON.parse(entry('web/release.json'));
if (packed.version !== manifest.version || packed.build !== manifest.build ||
    JSON.parse(entry('package.json')).version !== manifest.version ||
    entry('web/core/release.js').replaceAll('\r\n','\n') !== readFileSync(new URL('web/core/release.js',root),'utf8').replaceAll('\r\n','\n'))
  throw new Error('Windows ZIP version or build ID differs from the web release');
for (const name of [
  'Start-Karrenta.cmd', 'web/apps/index.js', 'web/apps/files/index.js', 'web/apps/files/import.js',
  'web/system/widgets.js','web/vendor/zip.js',
  'web/apps/paint/studio.js', 'web/apps/files/catalog.js', 'web/apps/files/mosaic.js',
  'web/apps/notes-modern.js', 'web/apps/notes-engine.js', 'web/apps/tasks-modern.js', 'web/apps/calendar-modern.js',
  'web/apps/focus/modern.js', 'web/apps/calculator-modern.js', 'web/apps/music-modern.js',
  'web/apps/gallery-modern.js', 'web/apps/browser/modern.js', 'web/agent/modern.js',
  'web/apps/browser/routing.js', 'web/brandbook.html', 'web/brandbook/book.css', 'web/brandbook/book.js',
  'web/apps/terminal/modern.js', 'web/apps/terminal/engine.js', 'web/apps/windows/modern.js', 'web/apps/trash-modern.js',
  'web/apps/about-modern.js', 'web/apps/settings-modern.js',
  'web/styles/mosaic-7.css', 'web/styles/themes/mosaic/tokens.css', 'web/styles/themes/mosaic/editorial-7.css',
  'web/styles/themes/mosaic/board.css', 'web/styles/themes/mosaic/studio.css',
  'web/styles/themes/mosaic/notes.css', 'web/styles/themes/mosaic/settings.css',
  'web/styles/themes/mosaic/telemetry.css',
  'web/system/telemetry.js', 'web/system/desktop-native.js', 'web/apps/telemetry-view.js',
  'web/styles/themes/mosaic/desktop-app.css',
  'web/apps/games/engine.js', 'web/apps/games/index.js', 'web/apps/games/modern.js',
  'web/apps/ide/engine.js', 'web/apps/ide/index.js', 'web/apps/ide/modern.js',
  'web/core/i18n.js', 'web/core/i18n/en.js', 'web/core/i18n/be.js', 'web/core/i18n/be-latn.js',
  'web/core/i18n/uk.js', 'web/core/i18n/es.js', 'web/core/i18n/tt.js', 'web/core/i18n/pl.js',
  'web/core/i18n/la.js', 'web/core/i18n/ru-old.js', 'web/core/i18n/fi.js', 'web/ui/brand.js',
  'web/styles/base/fonts.css',
  'web/styles/themes/mosaic/games.css', 'web/styles/themes/mosaic/ide.css',
  'web/styles/themes/mosaic/dock.css',
  'web/vendor/thesvg.svg',
  'web/assets/fonts/karrenta-sans-latin.woff2', 'web/assets/fonts/karrenta-sans-latin-ext.woff2',
  'web/assets/fonts/karrenta-sans-cyrillic.woff2', 'web/assets/fonts/karrenta-sans-cyrillic-ext.woff2',
  'web/assets/fonts/karrenta-radius-latin.woff2', 'web/assets/fonts/karrenta-radius-latin-ext.woff2',
  'web/assets/fonts/karrenta-radius-cyrillic.woff2', 'web/assets/fonts/karrenta-radius-cyrillic-ext.woff2',
  'web/assets/fonts/karrenta-display-latin.woff2', 'web/assets/fonts/karrenta-display-cyrillic.woff2',
  'web/assets/fonts/karrenta-mono-latin.woff2', 'web/assets/fonts/karrenta-mono-cyrillic.woff2',
]) {
  const packedBytes = entry(name, null);
  const local = readFileSync(new URL(name,root));
  const equal = /\.(woff2?|png|webp)$/.test(name) ? packedBytes.equals(local) :
    packedBytes.toString().replaceAll('\r\n','\n') === local.toString().replaceAll('\r\n','\n');
  if (!equal) throw new Error('Stale ZIP entry: ' + name);
}
console.log('ZIP matches KarrentaOS ' + packed.version + ' · ' + packed.build);
