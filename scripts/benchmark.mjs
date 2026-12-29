import {createRequire} from 'node:module';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {createServer} from 'node:net';
import {performance} from 'node:perf_hooks';
import assert from 'node:assert/strict';
import {createKNFS, migrateKNFS} from '../web/core/knfs.js';
import {release} from '../web/core/release.js';

console.log(release.version, process.version);
function report(label, values) {
  const sorted = [...values].sort((a,b)=>a-b);
  console.log(label, sorted[Math.floor(values.length/2)].toFixed(3), 'ms', values.map(n=>n.toFixed(2)).join(' '));
}
function measure(label, setup, run) {
  const values = [];
  for (let i=0;i<9;i++) {
    const input = setup();
    const start = performance.now();
    run(input);
    if (i>=2) values.push(performance.now()-start);
  }
  report(label,values);
}
const files = Array.from({length:10000},(_,i)=>({
  id:'id'+i, name:'Document-'+i+'.txt', type:'text', parent:'home', content:'OK'
}));
measure('lookup x1000',()=>{
  const fs = createKNFS({files,notes:[]});
  fs.get('/home/guest/Document-0.txt');
  return fs;
},fs=>{
  for(let i=0;i<1000;i++) {
    const id = i*7919%10000;
    assert.equal(fs.get('/home/guest/document-'+id+'.TXT').id,'id'+id);
  }
});
measure('unique name',()=>createKNFS({notes:[],files:files.slice(0,1000).map((f,i)=>({
  ...f,name:i?'Copy ('+i+').txt':'Copy.txt'
}))}),fs=>assert.equal(fs.uniqueName('home','Copy.txt'),'Copy (1000).txt'));
measure('migration',()=>({
  files:files.map(f=>({...f,version:1,checksum:'present'})),
  notes:files.slice(5000).map(f=>({fileId:f.id})),schemaVersion:7
}),state=>assert.equal(migrateKNFS(state).files.length,10000));

measure('restore 500 untitled notes',()=>({
  files:[], notes:Array.from({length:500},(_,i)=>({body:String(i)}))
}),state=>{
  migrateKNFS(state);
  assert.equal(state.files.length,500);
  assert.equal(state.files.at(-1).name,'Заметка (499).txt');
  assert.equal(new Set(state.notes.map(n=>n.fileId)).size,500);
});

const {chromium}=createRequire(import.meta.url)(process.env.PLAYWRIGHT_PATH || 'playwright');
const probe=createServer().listen(0,'127.0.0.1');
await once(probe,'listening');
const port=String(probe.address().port);
await new Promise(resolve=>probe.close(resolve));
const browser=await chromium.launch({executablePath:process.env.KARRENTA_TEST_BROWSER});
console.log('Chromium', browser.version());
const server=spawn('./karrenta-server.exe',[],{windowsHide:true,env:{...process.env,PORT:port,KARRENTA_OPEN:'0'}});
try {
  const url='http://127.0.0.1:'+port;
  for(let i=0;i<100;i++){
    if(await fetch(url).catch(()=>null)) break;
    await new Promise(resolve=>setTimeout(resolve,50));
  }
  const startup=[];
  for(let i=0;i<9;i++){
    const page=await browser.newPage({viewport:{width:1600,height:950}});
    await page.goto(url,{waitUntil:'commit'});
    const ready=await page.evaluate(()=>new Promise((resolve,reject)=>{
      const timeout=setTimeout(()=>reject(Error("Desktop timeout")),15000);
      function check(){
        if(document.querySelector('#dock [data-open]') && document.querySelector('[data-fx-item="docs"]')) { clearTimeout(timeout); resolve(performance.now()); }
        else requestAnimationFrame(check);
      }
      check();
    }));
    if(i>=2) startup.push(ready);
    if(i===8){
      report('desktop ready',startup);
      const results=await page.evaluate(async()=>{
        const {state}=await import('/system/state.js');
        const {refresh}=await import('/system/render.js');
        for(let i=0;i<500;i++) state.files.push({id:'bench'+i,name:'Test-'+i+'.txt',type:'text',parent:'home',content:'x'.repeat(i*73%500)});
        refresh('files');
        const select=[],sort=[];
        for(let i=0;i<9;i++){
          const item=document.querySelector('[data-fx-item="bench'+i+'"]');
          void item.offsetHeight;
          const start=performance.now();
          item.click();
          void document.body.offsetHeight;
          if(i>=2) select.push(performance.now()-start);
          if(!document.querySelector('[data-fx-item="bench'+i+'"].is-selected')) throw Error('Selection failed');
        }
        document.querySelector('[data-fx="view:details"]').click();
        for(let i=0;i<9;i++){
          const button=document.querySelector('[data-fx="sort:size"]');
          void button.offsetHeight;
          const start=performance.now();
          button.click();
          void document.body.offsetHeight;
          if(i>=2) sort.push(performance.now()-start);
          const rows=[...document.querySelectorAll('[data-fx-item^="bench"]')];
          const sizes=rows.map(row=>Number(row.dataset.fxItem.slice(5))*73%500);
          if(sizes.length!==500 || sizes.some((n,k)=>k && (n-sizes[k-1])*(i%2?-1:1)<0)) {
            throw Error('Incorrect size order');
          }
        }
        return {select,sort};
      });
      for(const [name,values] of Object.entries(results)) report(name,values);
    }
    await page.close();
  }
} finally {
  server.kill();
  await browser.close();
}
