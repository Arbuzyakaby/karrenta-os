import {readdir} from 'node:fs/promises';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('../',import.meta.url));
for(const dir of ['','dist/','scripts/','tests/'])for(const name of await readdir(new URL('../'+dir,import.meta.url)))if(/\.(js|mjs)$/.test(name))execFileSync(process.execPath,['--check',root+dir+name],{stdio:'pipe',windowsHide:true});
execFileSync(process.execPath,[root+'scripts/build-release.mjs','--check'],{stdio:'inherit',windowsHide:true});
console.log('All JavaScript modules and release metadata checked.');
