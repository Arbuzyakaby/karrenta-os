import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,copyFile,writeFile,readFile,rm} from 'node:fs/promises';
import {join,resolve,sep} from 'node:path';
import {tmpdir} from 'node:os';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import { migrateState } from '../web/core/migrations.js';
import { release } from '../web/core/release.js';
import { compareVersions, updateAvailable } from '../web/core/versioning.js';
import { mergeBackup } from '../web/core/backup.js';
test('update checks compare semantic versions numerically and reject downgrades',()=>{
  assert.equal(compareVersions('2.10.0','2.9.0'),1);assert.equal(compareVersions('2.1.0','2.1.0'),0);
  assert.equal(updateAvailable({version:'2.1.0',build:'a'},{version:'2.0.0',build:'b'}),false);
  assert.equal(updateAvailable({version:'2.1.0',build:'a'},{version:'2.1.0',build:'b'}),true);
  assert.equal(updateAvailable({version:'2.1.0',build:'a'},{version:'2.1.1',build:'b'}),true);
  assert.throws(()=>compareVersions('2.01.0','2.1.0'));
});
test('update checks recognize 26.12.x -> 6.2.0+ migration and block downgrade back to 26.12.x',()=>{
  assert.equal(updateAvailable({version:'26.12.1',build:'a'},{version:'6.2.0',build:'b'}),true);
  assert.equal(updateAvailable({version:'26.12.0',build:'a'},{version:'6.2.0',build:'b'}),true);
  assert.equal(updateAvailable({version:'26.12.1',build:'a'},{version:'6.3.0',build:'b'}),true);
  assert.equal(updateAvailable({version:'6.2.0',build:'b'},{version:'26.12.1',build:'a'}),false);
  assert.equal(updateAvailable({version:'26.12.1',build:'a'},{version:'6.1.0',build:'b'}),false);
  assert.equal(updateAvailable({version:'26.12.0',build:'a'},{version:'26.12.1',build:'b'}),true);
  assert.equal(updateAvailable({version:'26.12.1',build:'a'},{version:'26.12.0',build:'b'}),false);
  assert.equal(
    updateAvailable(
      {version:'26.12.1',build:'a'},
      {version:'6.2.0',build:'b',history:[{version:'6.2.0'},{version:'26.12.1'}]},
    ),
    true,
  );
});
test('legacy data migrates without replacing notes, files or personal preferences',()=>{
  const state={notes:[{title:'Keep',body:'Original'}],files:[{id:'a',name:'Mine'}],settings:{accent:'#9b6249',name:'Personal'}};
  const oldNotes=state.notes,oldFiles=state.files,oldSettings=state.settings;migrateState(state);
  assert.equal(state.notes,oldNotes);assert.equal(state.files,oldFiles);assert.equal(state.settings,oldSettings);assert.equal(state.appVersion,release.version);assert.equal(state.schemaVersion,release.dataSchema);assert.deepEqual(state.tasks,[]);
});
test('real release command increments patch/minor/major and generates matching manifests and history',async()=>{
  const folder=await mkdtemp(join(tmpdir(),'karrenta-release-test-'));
  try {
    for(const dir of ['scripts','web/core','server'])await mkdir(join(folder,dir),{recursive:true});
    for(const script of ['release.mjs','build-release.mjs'])await copyFile(new URL('../scripts/'+script,import.meta.url),join(folder,'scripts',script));
    await writeFile(join(folder,'package.json'),JSON.stringify({type:'module',version:'1.2.3'}));
    await writeFile(join(folder,'release.config.json'),JSON.stringify({channel:'stable',codename:'Test',dataSchema:2,history:[{version:'1.2.3',date:'2026-10-29',changes:['Initial']}]}));
    for(const file of ['server.mjs','server/bridge.mjs','web/main.js','Start-Karrenta.cmd'])await writeFile(join(folder,file),'// Fixture\n');
    for(const [kind,expected] of [['patch','1.2.4'],['minor','1.3.0'],['major','2.0.0']]){
      await promisify(execFile)(process.execPath,[join(folder,'scripts/release.mjs'),kind,'--note','Verified change'],{windowsHide:true});
      const pkg=JSON.parse(await readFile(join(folder,'package.json'),'utf8'));const manifest=JSON.parse(await readFile(join(folder,'web/release.json'),'utf8'));
      assert.equal(pkg.version,expected);assert.equal(manifest.version,expected);assert.equal(manifest.history[0].version,expected);assert.match(await readFile(join(folder,'CHANGELOG.md'),'utf8'),new RegExp(expected.replaceAll('.','\\.')));
      await promisify(execFile)(process.execPath,[join(folder,'scripts/build-release.mjs'),'--check'],{windowsHide:true});
    }
  } finally {if(!resolve(folder).startsWith(resolve(tmpdir())+sep+'karrenta-release-test-'))throw new Error('Unsafe cleanup target');await rm(folder,{recursive:true,force:true});}
});
test('legacy wallpapers migrate to the new 7.0 SVG wallpaper after migration and backup import',()=>{
  const state={notes:[],files:[{id:'w',name:'Тихая форма.png',type:'image',parent:'pictures',src:'./wallpaper.png'},{id:'v',name:'Тихая форма.webp',type:'image',parent:'pictures',src:'./assets/wallpaper.webp'}],settings:{customWallpaper:'./wallpaper.png'},styleProfiles:[{id:'p',settings:{customWallpaper:'./assets/wallpaper.png'}}]};
  migrateState(state);
  for(const id of ['w','v']){const file=state.files.find(f=>f.id===id);assert.equal(file.src,'./assets/wallpapers/editorial.svg');assert.equal(file.name,'Бумажный лист 7.0.svg');}
  assert.equal(state.settings.customWallpaper,'./assets/wallpapers/editorial.svg');assert.equal(state.styleProfiles[0].settings.customWallpaper,'./assets/wallpapers/editorial.svg');
  const target={notes:[],files:[],tasks:[],settings:{}};mergeBackup(target,{notes:[],files:[{id:'x',name:'Обои.png',type:'image',parent:'pictures',src:'./wallpaper.png'},{id:'y',name:'Обои 2',type:'image',parent:'pictures',src:'./assets/wallpapers/zune.svg'}]});
  assert.equal(target.files[0].src,'./assets/wallpapers/editorial.svg');assert.equal(target.files[1].src,'./assets/wallpapers/zune.svg');
});
