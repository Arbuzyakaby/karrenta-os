import {cp, mkdir, mkdtemp, rename, rm} from 'node:fs/promises';
import {execFileSync} from 'node:child_process';
import {tmpdir} from 'node:os';
import {join, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
const root = fileURLToPath(new URL('../', import.meta.url));
const staging = await mkdtemp(join(tmpdir(), 'karrenta-zip-'));
const target = join(root, 'web/downloads/karrenta-windows.zip');
try {
  const folder = join(staging, 'KarrentaOS');
  await mkdir(folder);
  for (const name of ['web','server','api','KarrentaOS.exe','WebView2Loader.dll','karrenta-server.exe','server.mjs','.env.example','Start-Karrenta.cmd','package.json','release.config.json','CHANGELOG.md','README.md','tests','scripts']) {
    await cp(join(root,name),join(folder,name),{recursive:true,filter:path=>resolve(path)!==resolve(target)});
  }
  // The unpacked package must also be able to build its own release.
  await mkdir(join(folder,'web/downloads'),{recursive:true});
  const zip = join(staging, 'package.zip');
  if (process.platform === 'win32') execFileSync('tar.exe',['-a','-cf',zip,'KarrentaOS'],{cwd:staging,windowsHide:true});
  else execFileSync('zip',['-qr',zip,'KarrentaOS'],{cwd:staging});
  await mkdir(join(root,'web/downloads'),{recursive:true});
  // Stage on the target volume so publishing also works across drives.
  const incoming = target + '.' + process.pid;
  try { await cp(zip,incoming); await rename(incoming,target); }
  finally { await rm(incoming,{force:true}); }
  console.log(target);
} finally { await rm(staging,{recursive:true,force:true}); }
