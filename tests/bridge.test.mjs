import {test} from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {mkdtemp,readFile,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve,sep} from 'node:path';
import {EventEmitter} from 'node:events';
import {createBridge,validSharedName} from '../bridge.mjs';
test('shared names reject traversal, executable files and Windows reserved devices',()=>{
  for(const name of ['../a.txt','C:\\secret.txt','con.txt','NUL.md','COM1.txt','a.exe','x.html','x.txt.','a/b.txt'])assert.equal(validSharedName(name),false,name);
  for(const name of ['Заметка.txt','notes.md','data.json','pic.webp'])assert.equal(validSharedName(name),true,name);
});
test('local bridge enforces origin and token, exchanges files, and launches only fixed Windows apps',async()=>{
  const folder=await mkdtemp(join(tmpdir(),'karrenta-bridge-test-'));const launches=[];let handler;
  const server=http.createServer((req,res)=>handler(req,res,new URL(req.url,'http://localhost')));
  await new Promise(yes=>server.listen(0,'127.0.0.1',yes));const port=server.address().port;const base=`http://127.0.0.1:${port}`;
  handler=createBridge({folder,port,platform:'win32',nativeSpawn:(file,args,options)=>{launches.push({file,args,options});const child=new EventEmitter();child.unref=()=>{};process.nextTick(()=>child.emit('spawn'));return child;},nativeRun:async()=>({stdout:'clipboard fixture\r\n'})});
  try {
    const session=await (await fetch(base+'/bridge/session')).json();assert.equal(session.token.length,64);
    assert.equal((await fetch(base+'/bridge/status')).status,401);
    assert.equal((await fetch(base+'/bridge/session',{headers:{Origin:'https://evil.example'}})).status,403);
    const spoofedHost=await new Promise((yes,no)=>{http.get(base+'/bridge/session',{headers:{Host:'evil.example'}},res=>{res.resume();yes(res.statusCode);}).on('error',no);});assert.equal(spoofedHost,403);
    const headers={'X-Karrenta-Token':session.token,'Content-Type':'application/json',Origin:base};
    const status=await (await fetch(base+'/bridge/status',{headers})).json();assert.equal(status.platform,'win32');assert.equal(status.sharedFolder,folder);
    const post=(path,body)=>fetch(base+'/bridge/'+path,{method:'POST',headers,body:JSON.stringify(body)});
    assert.equal((await post('export',{name:'../escape.txt',content:'x'})).status,400);
    const exported=await post('export',{name:'Тест.txt',content:'Заметка из ОС'});const saved=await exported.json();assert.equal(exported.status,201,JSON.stringify(saved));assert.equal(await readFile(join(folder,saved.name),'utf8'),'Заметка из ОС');
    assert.equal((await (await fetch(base+'/bridge/files',{headers})).json()).files.length,1);
    const imported=await (await fetch(base+'/bridge/file?name='+encodeURIComponent(saved.name),{headers})).json();assert.equal(imported.content,'Заметка из ОС');
    await writeFile(join(folder,'skip.exe'),'test');assert.equal((await (await fetch(base+'/bridge/files',{headers})).json()).files.length,1);
    assert.equal((await post('open',{app:'powershell -command arbitrary'})).status,400);
    assert.equal((await post('open',{app:'constructor'})).status,400);
    assert.equal((await post('open',{app:'explorer'})).status,200);
    assert.deepEqual(launches[0].args,[folder]);assert.equal(launches[0].file,'explorer.exe');assert.equal(launches[0].options.shell,false);
    assert.equal((await (await fetch(base+'/bridge/clipboard',{headers})).json()).text,'clipboard fixture');
    assert.equal((await fetch(base+'/bridge/file?name=..%2Fsecret.txt',{headers})).status,400);
  } finally {await new Promise(yes=>server.close(yes));if(!resolve(folder).startsWith(resolve(tmpdir())+sep+'karrenta-bridge-test-'))throw new Error('Unsafe cleanup target');await rm(folder,{recursive:true,force:true});}
});
