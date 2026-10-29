import {readFile,writeFile} from 'node:fs/promises';
const [kind,...args]=process.argv.slice(2);const note=args.indexOf('--note');
if(!['major','minor','patch'].includes(kind)||note<0||!args[note+1])throw new Error('Usage: node scripts/release.mjs major|minor|patch --note "Release description"');
const pkg=JSON.parse(await readFile(new URL('../package.json',import.meta.url),'utf8'));
const config=JSON.parse(await readFile(new URL('../release.config.json',import.meta.url),'utf8'));
const values=pkg.version.split('.').map(Number);const index={major:0,minor:1,patch:2}[kind];values[index]++;for(let i=index+1;i<3;i++)values[i]=0;pkg.version=values.join('.');
config.history.unshift({version:pkg.version,date:new Date().toISOString().slice(0,10),changes:[args[note+1]]});
await writeFile(new URL('../package.json',import.meta.url),JSON.stringify(pkg,null,2)+'\n');await writeFile(new URL('../release.config.json',import.meta.url),JSON.stringify(config,null,2)+'\n');
await import('./build-release.mjs');
