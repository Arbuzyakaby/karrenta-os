import {test} from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {mkdtemp,readFile,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve,sep} from 'node:path';
import {EventEmitter} from 'node:events';
import { createBridge, validSharedName, parseDrives, numberedName } from '../server/bridge.mjs';

test('bridge 3.7 parses Windows drives and names copies without overwriting',()=>{
  const drives=parseDrives(JSON.stringify([{DeviceID:'C:',DriveType:3,VolumeName:'Windows',FreeSpace:5,Size:10},{DeviceID:'E:',DriveType:2,VolumeName:'FLASH',FreeSpace:1,Size:2},{DeviceID:'Z:',DriveType:4,VolumeName:'',FreeSpace:0,Size:0},{DeviceID:'D:',DriveType:5,Size:0},{DeviceID:'bad'}]));
  assert.deepEqual(drives.map(d=>[d.drive,d.kind]),[['C','fixed'],['E','removable'],['Z','network']]);
  assert.deepEqual(parseDrives(JSON.stringify({DeviceID:'F:',DriveType:2,VolumeName:'Card',FreeSpace:1,Size:4})).map(d=>d.drive),['F'],'a single drive comes as an object');
  assert.deepEqual(parseDrives('not json'),[]);
  assert.equal(numberedName('Отчёт.pdf',1),'Отчёт.pdf');assert.equal(numberedName('Отчёт.pdf',3),'Отчёт (3).pdf');
  for(const name of ['film.mp4','book.pdf','song.flac','archive.zip','table.xlsx'])assert.equal(validSharedName(name),true,name);
  for(const name of ['setup.msi','run.bat','tool.ps1','link.lnk','site.url','x.hta','y.scr','z.cmd'])assert.equal(validSharedName(name),false,name);
});

test('bridge 3.7 streams uploads, writes to removable drives only and pushes live events',async()=>{
  const folder=await mkdtemp(join(tmpdir(),'karrenta-bridge-test-'));const flash=await mkdtemp(join(tmpdir(),'karrenta-bridge-test-'));const launches=[];let handler;
  const server=http.createServer((req,res)=>handler(req,res,new URL(req.url,'http://localhost')));
  await new Promise(yes=>server.listen(0,'127.0.0.1',yes));const port=server.address().port;const base=`http://127.0.0.1:${port}`;
  const disks=[{DeviceID:'C:',DriveType:3,VolumeName:'Windows',FreeSpace:5,Size:10},{DeviceID:'E:',DriveType:2,VolumeName:'FLASH',FreeSpace:1,Size:2}];
  const nativeRun=async(file,args)=>{const script=Buffer.from(args.at(-1),'base64').toString('utf16le');return {stdout:script.includes('Win32_LogicalDisk')?JSON.stringify(disks):'clip'};};
  handler=createBridge({folder,port,platform:'win32',nativeRun,deviceRoot:drive=>drive==='E'?flash:join(folder,'no-such-drive'),nativeSpawn:(file,args,options)=>{launches.push({file,args,options});const child=new EventEmitter();child.unref=()=>{};process.nextTick(()=>child.emit('spawn'));return child;}});
  try {
    const session=await (await fetch(base+'/bridge/session')).json();assert.equal(session.protocolVersion,3);assert.ok(session.features.includes('devices'));
    const headers={'X-Karrenta-Token':session.token,Origin:base};
    const raw={...headers,'Content-Type':'application/octet-stream'};
    const upload=(query,body)=>fetch(base+'/bridge/upload?'+new URLSearchParams(query),{method:'POST',headers:raw,body});
    const big=Buffer.alloc(3*1024*1024,7);
    const first=await (await upload({name:'Фильм.mp4'},big)).json();assert.equal(first.name,'Фильм.mp4');assert.equal(first.size,big.length);
    const second=await (await upload({name:'Фильм.mp4'},Buffer.from('x'))).json();assert.equal(second.name,'Фильм (2).mp4','an existing file is never overwritten');
    assert.equal((await readFile(join(folder,'Фильм.mp4'))).length,big.length);
    assert.equal((await upload({name:'virus.exe'},Buffer.from('MZ'))).status,400);
    assert.equal((await upload({name:'../out.txt'},Buffer.from('x'))).status,400);
    const tooBig=await new Promise(yes=>{const req=http.request(base+'/bridge/upload?name=huge.zip',{method:'POST',headers:{...raw,'Content-Length':String(600*1024*1024)}},res=>{res.resume();yes(res.statusCode);});req.on('error',()=>yes(413));req.end();});
    assert.equal(tooBig,413);
    const listed=(await (await fetch(base+'/bridge/files',{headers})).json()).files;assert.equal(listed.find(f=>f.name==='Фильм.mp4').knfs,false,'a 3 MB video stays a Windows file');
    const download=await fetch(base+'/bridge/download?name='+encodeURIComponent('Фильм.mp4'),{headers});assert.equal(download.status,200);assert.equal((await download.arrayBuffer()).byteLength,big.length);
    assert.equal((await fetch(base+'/bridge/file?name='+encodeURIComponent('Фильм.mp4'),{headers})).status,400,'only text and images go to KNFS');
    const devices=(await (await fetch(base+'/bridge/devices',{headers})).json()).devices;assert.deepEqual(devices.map(d=>d.drive),['C','E']);
    const onFlash=await fetch(base+'/bridge/device-upload?drive=E&name='+encodeURIComponent('Фото.png'),{method:'POST',headers:raw,body:Buffer.from('png')});
    assert.equal(onFlash.status,201);assert.equal(await readFile(join(flash,'Karrenta Shared','Фото.png'),'utf8'),'png');
    assert.equal((await fetch(base+'/bridge/device-upload?drive=C&name=a.txt',{method:'POST',headers:raw,body:'x'})).status,400,'fixed drives are read only');
    assert.equal((await fetch(base+'/bridge/device-upload?drive=Q&name=a.txt',{method:'POST',headers:raw,body:'x'})).status,400);
    const post=(path,body)=>fetch(base+'/bridge/'+path,{method:'POST',headers:{...headers,'Content-Type':'application/json'},body:JSON.stringify(body)});
    assert.equal((await post('open-url',{url:'https://example.com/a?b=1'})).status,200);assert.equal(launches.at(-1).file,'explorer.exe');assert.deepEqual(launches.at(-1).args,['https://example.com/a?b=1']);
    for(const url of ['file:///C:/Windows/system32/calc.exe','javascript:alert(1)','ms-settings:','https://user:pw@example.com/'])assert.equal((await post('open-url',{url})).status,400,url);
    assert.equal((await post('open-file',{path:'Фильм.mp4'})).status,200);assert.equal(launches.at(-1).file,'explorer.exe','media opens in its default Windows app');
    assert.equal((await post('open-drive',{drive:'E'})).status,200);
    assert.equal((await fetch(base+'/bridge/events')).status,401);
    const controller=new AbortController();const events=await fetch(base+'/bridge/events?token='+session.token,{signal:controller.signal});
    assert.equal(events.headers.get('content-type'),'text/event-stream; charset=utf-8');
    const reader=events.body.getReader();let text='';
    const until=async needle=>{const stop=Date.now()+4000;while(!text.includes(needle)&&Date.now()<stop){const {value,done}=await reader.read();if(done)break;text+=Buffer.from(value).toString();}return text.includes(needle);};
    assert.ok(await until('event: hello'));
    setTimeout(()=>writeFile(join(folder,'новый.txt'),'x'),100);
    assert.ok(await until('event: files'),'a change in the shared folder is pushed');
    controller.abort();
  } finally {
    handler.close();server.closeAllConnections?.();await new Promise(yes=>server.close(yes));
    for(const dir of [folder,flash]){if(!resolve(dir).startsWith(resolve(tmpdir())+sep+'karrenta-bridge-test-'))throw new Error('Unsafe cleanup target');await rm(dir,{recursive:true,force:true});}
  }
});
