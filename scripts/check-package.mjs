import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
const root = new URL('../',import.meta.url);
const archive = fileURLToPath(new URL('web/downloads/karrenta-windows.zip', root));
const manifest = JSON.parse(readFileSync(new URL('web/release.json',root)));
function entry(name, encoding = 'utf8') {
  const path = 'KarrentaOS/' + name;
  return process.platform === 'win32'
    ? execFileSync('tar.exe',['-xOf',archive,path],{windowsHide:true,encoding})
    : execFileSync('unzip',['-p',archive,path],{encoding:'utf8'});
}
const packed = JSON.parse(entry('web/release.json'));
if (packed.version !== manifest.version || packed.build !== manifest.build ||
    JSON.parse(entry('package.json')).version !== manifest.version ||
    entry('web/core/release.js').replaceAll('\r\n','\n') !== readFileSync(new URL('web/core/release.js',root),'utf8').replaceAll('\r\n','\n'))
  throw new Error('Windows ZIP version or build ID differs from the web release');
for (const name of [
  'web/apps/paint/studio.js', 'web/apps/files/catalog.js', 'web/apps/files/mosaic.js',
  'web/styles/themes/mosaic/board.css', 'web/styles/themes/mosaic/studio.css',
  'web/vendor/thesvg.svg', 'web/vendor/material-colors.js', 'web/vendor/material-icons.js',
  'web/assets/roboto/cyrillic.woff2', 'web/assets/roboto/latin.woff2'
]) {
  const packedBytes = entry(name, null);
  const local = readFileSync(new URL(name,root));
  const equal = name.endsWith('.woff2') ? packedBytes.equals(local) :
    packedBytes.toString().replaceAll('\r\n','\n') === local.toString().replaceAll('\r\n','\n');
  if (!equal) throw new Error('Stale ZIP entry: ' + name);
}
console.log('ZIP matches KarrentaOS ' + packed.version + ' · ' + packed.build);
