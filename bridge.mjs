import { randomBytes, timingSafeEqual } from 'node:crypto';
import { mkdir, readdir, readFile, writeFile, realpath, lstat } from 'node:fs/promises';
import { resolve, join, extname } from 'node:path';
import os from 'node:os';
import { execFile, spawn } from 'node:child_process';
import { promisify } from 'node:util';
import {release} from './dist/release.js';

const run = promisify(execFile);
const MAX = 2 * 1024 * 1024;
const mime = { '.txt':'text/plain', '.md':'text/markdown', '.json':'application/json', '.csv':'text/csv', '.png':'image/png', '.jpg':'image/jpeg', '.jpeg':'image/jpeg', '.webp':'image/webp' };
export function validSharedName(name) {
  return typeof name === 'string' && name.length > 0 && name.length <= 140 && !/[<>:"/\\|?*\x00-\x1f]/.test(name) && !/[. ]$/.test(name) && !/^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(name) && Boolean(mime[extname(name).toLowerCase()]);
}
export function createBridge({ folder, port, platform = process.platform, nativeRun = run, nativeSpawn = spawn } = {}) {
  const token = randomBytes(32).toString('hex');
  const shared = resolve(folder);
  const origins = new Set([`http://127.0.0.1:${port}`, `http://localhost:${port}`]);
  const json = (res, status, data) => { res.writeHead(status, { 'Content-Type':'application/json; charset=utf-8', 'Cache-Control':'no-store', 'X-Content-Type-Options':'nosniff' }); res.end(JSON.stringify(data)); };
  async function body(req) {
    if (!String(req.headers['content-type'] || '').startsWith('application/json')) throw new Error('Нужен JSON');
    const chunks = []; let length = 0;
    for await (const chunk of req) { length += chunk.length; if (length > MAX * 1.4 + 4096) throw new Error('Файл больше 2 МБ'); chunks.push(chunk); }
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  }
  async function safeFile(name) {
    if (!validSharedName(name)) throw new Error('Недопустимое имя файла');
    const path = join(shared, name);
    const stat = await lstat(path);
    const expected=join(await realpath(shared),name);const actual=await realpath(path);
    if (!stat.isFile() || stat.isSymbolicLink() || stat.size > MAX || (process.platform==='win32'?actual.toLowerCase()!==expected.toLowerCase():actual!==expected)) throw new Error('Файл недоступен');
    return path;
  }
  const powershell = async (script, input) => {
    const args = ['-NoProfile','-NonInteractive','-STA','-EncodedCommand',Buffer.from("[Console]::OutputEncoding = [Text.UTF8Encoding]::new(); [Console]::InputEncoding = [Text.UTF8Encoding]::new(); $ErrorActionPreference='Stop'; " + script,'utf16le').toString('base64')];
    if (input === undefined) return (await nativeRun('powershell.exe',args,{windowsHide:true,timeout:5000,maxBuffer:MAX})).stdout;
    return new Promise((yes,no) => { const child = nativeSpawn('powershell.exe', args, {windowsHide:true,stdio:['pipe','ignore','pipe']}); let error=''; child.stderr.on('data',b=>error+=b); child.on('error',no); child.on('close',code=>code===0?yes(''):no(new Error(error || 'Буфер обмена недоступен'))); child.stdin.on('error',no); child.stdin.end(input); });
  };
  return async (req, res, url) => {
    if (!url.pathname.startsWith('/bridge/')) return false;
    if (!origins.has(`http://${req.headers.host}`) || (req.headers.origin && !origins.has(req.headers.origin)) || req.headers['sec-fetch-site'] === 'cross-site') { json(res,403,{error:'Доступ только из локальной KarrentaOS'}); return true; }
    try {
      if (url.pathname === '/bridge/session' && req.method === 'GET') { json(res,200,{token,platform,version:release.version,protocolVersion:1,localOnly:true}); return true; }
      const supplied = Buffer.from(String(req.headers['x-karrenta-token'] || ''));
      if (supplied.length !== token.length || !timingSafeEqual(supplied, Buffer.from(token))) { json(res,401,{error:'Подключите Windows заново'}); return true; }
      if (url.pathname === '/bridge/status' && req.method === 'GET') {
        json(res,200,{platform,release:os.release(),cpus:os.cpus().length,totalMemory:os.totalmem(),freeMemory:os.freemem(),uptime:os.uptime(),sharedFolder:shared,apps:platform==='win32'?['notepad','calculator','explorer','settings']:[]}); return true;
      }
      await mkdir(shared,{recursive:true});
      if ((await lstat(shared)).isSymbolicLink()) throw new Error('Общая папка не должна быть ссылкой');
      if (url.pathname === '/bridge/files' && req.method === 'GET') {
        const files=[]; for(const name of await readdir(shared)){ if(!validSharedName(name)) continue; try{const path=await safeFile(name);const stat=await lstat(path);files.push({name,size:stat.size,type:mime[extname(name).toLowerCase()]});}catch{ /* Skip unsupported or linked files. */ }}
        json(res,200,{files}); return true;
      }
      if (url.pathname === '/bridge/file' && req.method === 'GET') {
        const name=url.searchParams.get('name'); const data=await readFile(await safeFile(name)); const type=mime[extname(name).toLowerCase()];
        json(res,200,{name,type,content:type.startsWith('image/')?data.toString('base64'):data.toString('utf8')}); return true;
      }
      if (url.pathname === '/bridge/export' && req.method === 'POST') {
        const data=await body(req); if(!validSharedName(data.name)||typeof data.content!=='string'||mime[extname(data.name).toLowerCase()].startsWith('image/')) throw new Error('Выберите текстовый файл');
        if(Buffer.byteLength(data.content)>MAX) throw new Error('Файл больше 2 МБ');
        const suffix=randomBytes(3).toString('hex'); const extension=extname(data.name); const name=data.name.slice(0,-extension.length)+'-'+suffix+extension;
        await writeFile(join(shared,name),data.content,{flag:'wx',encoding:'utf8'});json(res,201,{name});return true;
      }
      if(platform!=='win32'){json(res,409,{error:'Эта функция доступна в Windows'});return true;}
      if (url.pathname === '/bridge/open' && req.method === 'POST') {
        const {app}=await body(req); const commands={notepad:['notepad.exe',[]],calculator:['calc.exe',[]],explorer:['explorer.exe',[shared]],settings:['explorer.exe',['ms-settings:']]};
        if(!Object.hasOwn(commands,app)) throw new Error('Приложение не поддерживается');
        const [file,args]=commands[app]; await new Promise((yes,no)=>{const child=nativeSpawn(file,args,{detached:true,windowsHide:false,stdio:'ignore',shell:false});child.once('error',no);child.once('spawn',()=>{child.unref();yes();});});json(res,200,{opened:app});return true;
      }
      if (url.pathname === '/bridge/clipboard' && req.method === 'GET') { const text=await powershell('Get-Clipboard -Raw');json(res,200,{text:String(text).replace(/\r?\n$/,'')});return true; }
      if (url.pathname === '/bridge/clipboard' && req.method === 'POST') { const {text}=await body(req);if(typeof text!=='string'||Buffer.byteLength(text)>100000)throw new Error('Текст должен быть короче 100 КБ');await powershell('$value = [Console]::In.ReadToEnd(); Set-Clipboard -Value $value',text);json(res,200,{copied:true});return true; }
      json(res,404,{error:'Действие не найдено'});
    } catch(error) { json(res,400,{error:error.code==='ENOENT'?'Файл не найден':String(error.message).slice(0,180)}); }
    return true;
  };
}
