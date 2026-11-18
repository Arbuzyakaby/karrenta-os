import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
const root = new URL('../',import.meta.url);
const archive = fileURLToPath(new URL('web/downloads/karrenta-windows.zip', root));
const manifest = JSON.parse(readFileSync(new URL('web/release.json',root)));
function entry(name) {
  const path = 'KarrentaOS/' + name;
  return process.platform === 'win32'
    ? execFileSync('tar.exe',['-xOf',archive,path],{windowsHide:true,encoding:'utf8'})
    : execFileSync('unzip',['-p',archive,path],{encoding:'utf8'});
}
const packed = JSON.parse(entry('web/release.json'));
if (packed.version !== manifest.version || packed.build !== manifest.build ||
    JSON.parse(entry('package.json')).version !== manifest.version ||
    entry('web/core/release.js').replaceAll('\r\n','\n') !== readFileSync(new URL('web/core/release.js',root),'utf8').replaceAll('\r\n','\n'))
  throw new Error('Windows ZIP version or build ID differs from the web release');
console.log('ZIP matches KarrentaOS ' + packed.version + ' · ' + packed.build);
