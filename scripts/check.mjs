import {readdir} from 'node:fs/promises';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('../',import.meta.url));
const modules=[...(await readdir(root)).filter(name=>/\.(js|mjs)$/.test(name))];
for(const dir of ['web','server','api','scripts','tests'])for(const name of await readdir(root+dir,{recursive:true}))if(/\.(js|mjs)$/.test(name))modules.push(dir+'/'+name);
for(const file of modules)execFileSync(process.execPath,['--check',root+file],{stdio:'pipe',windowsHide:true});
execFileSync(process.execPath,[root+'scripts/build-release.mjs','--check'],{stdio:'inherit',windowsHide:true});
console.log(`All ${modules.length} JavaScript modules and release metadata checked.`);
