import {mkdtemp,readFile,rm,stat} from 'node:fs/promises';
import {spawn,execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {join,resolve,sep} from 'node:path';
import {tmpdir} from 'node:os';
import net from 'node:net';
const archive=resolve('web/downloads/karrenta-windows.zip');
const folder=await mkdtemp(join(tmpdir(),'karrenta-package-test-'));
let child;
try {
  await promisify(execFile)('tar.exe',['-xf',archive,'-C',folder],{windowsHide:true});
  const root=join(folder,'KarrentaOS');
  for(const path of ['server.mjs','server/bridge.mjs','server/agent/index.mjs','.env.example','Start-Karrenta.cmd','README.md','web/index.html','web/main.js','web/core/knfs.js','web/agent/settings.js','web/styles/layers/3.0-workspace.css','web/ui/customization.js','web/styles/layers/2.5-customization.css','web/assets/wallpaper.png'])await stat(join(root,path));
  const probe=net.createServer();await new Promise(yes=>probe.listen(0,'127.0.0.1',yes));const port=probe.address().port;await new Promise(yes=>probe.close(yes));
  child=spawn(process.execPath,['server.mjs'],{cwd:root,env:{...process.env,PORT:String(port)},windowsHide:true,stdio:['ignore','pipe','pipe']});
  await new Promise((yes,no)=>{const timeout=setTimeout(()=>no(new Error('Package server did not start')),8000);child.once('error',no);child.once('exit',code=>{clearTimeout(timeout);no(new Error('Package server exited '+code));});child.stdout.on('data',chunk=>{if(String(chunk).includes('Local:')){clearTimeout(timeout);yes();}});});
  const base=`http://127.0.0.1:${port}`;
  const config=await fetch(base+'/agent/config');if(config.status!==200)throw new Error('Agent server missing from package');
  for(const path of ['/','/main.js','/ui/customization.js','/styles/layers/2.5-customization.css','/apps/extras.js','/assets/wallpaper.png']){const response=await fetch(base+path);if(response.status!==200)throw new Error('Missing package asset '+path);await response.arrayBuffer();}
  const session=await(await fetch(base+'/bridge/session')).json();
  const response=await fetch(base+'/bridge/status',{headers:{'X-Karrenta-Token':session.token}});
  if(response.status!==200||(await response.json()).platform!=='win32')throw new Error('Windows bridge unavailable in package');
  const html=await readFile(join(root,'web/index.html'),'utf8');if(!html.includes('styles/base/foundation.css'))throw new Error('Package is stale');
  console.log('Windows ZIP: extracted server, UI assets and authenticated system endpoint passed.');
} finally {
  if(child&&child.exitCode===null){child.kill();await new Promise(yes=>child.once('exit',yes));}
  if(!resolve(folder).startsWith(resolve(tmpdir())+sep+'karrenta-package-test-'))throw new Error('Unsafe cleanup target');
  await rm(folder,{recursive:true,force:true});
}
