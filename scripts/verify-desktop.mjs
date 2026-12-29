import {spawn, execFileSync} from 'node:child_process';
import {readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';

export async function verifyDesktop(base, profile) {
  const binary = process.env.KARRENTA_TEST_BROWSER || join(process.env['ProgramFiles(x86)'],'Microsoft/Edge/Application/msedge.exe');
  const browser = spawn(binary,['--headless','--window-size=1600,950','--disable-gpu','--no-first-run','--remote-debugging-port=0','--user-data-dir='+profile,base],
    {stdio:'ignore',windowsHide:true});
  let socket, launchError;
  browser.on('error',error=>{launchError=error;});
  try {
    const limit = Date.now()+25000;
    let target;
    while (!target && Date.now()<limit) {
      if (launchError) throw launchError;
      try {
        const port = (await readFile(join(profile,'DevToolsActivePort'),'utf8')).split(/\r?\n/)[0];
        const tabs = await (await fetch('http://127.0.0.1:'+port+'/json/list')).json();
        target = tabs.find(t=>t.type==='page' && t.url.startsWith(base+'/'));
      } catch {}
      if (!target) await delay(100);
    }
    if (!target) throw new Error('Packaged desktop URL did not open');
    socket = new WebSocket(target.webSocketDebuggerUrl);
    await new Promise((resolve,reject)=>{socket.onopen=resolve; socket.onerror=reject;});
    socket.send(JSON.stringify({id:2,method:'Page.navigate',params:{url:base+'/'}}));
    const expression = `(() => {
      const root = document.querySelector('.window[data-win="files"] .app-content');
      if (!root?.querySelector('[data-fx-item="docs"]') || !document.querySelector('#dock [data-open]')) return false;
      const click = cmd => root.querySelector('[data-fx="' + cmd + '"]')?.click();
      click('knfs-open:docs');
      const file = root.querySelector('[data-fx-item="readme"]');
      if (!file) return false;
      file.click();
      if (!root.querySelector('[data-fx-item="readme"][aria-selected="true"]')) return false;
      click('back');
      return !!root.querySelector('[data-fx-item="docs"]');
    })()`;
    while (Date.now()<limit) {
      const result = new Promise((resolve,reject)=>{
        const timeout=setTimeout(()=>reject(new Error('Browser did not respond')),3000);
        socket.onmessage=e=>{const message=JSON.parse(e.data);if(message.id===1){clearTimeout(timeout);resolve(message.result?.result?.value);}};
      });
      socket.send(JSON.stringify({id:1,method:'Runtime.evaluate',params:{expression,returnByValue:true}}));
      if (await result) return;
      await delay(100);
    }
    throw new Error('Packaged desktop failed Dock or Explorer navigation and selection checks');
  } finally {
    socket?.close();
    if (browser.pid && browser.exitCode===null) execFileSync('taskkill',['/pid',String(browser.pid),'/t','/f'],{windowsHide:true,stdio:'ignore'});
  }
}
