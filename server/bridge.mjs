import { randomBytes, timingSafeEqual } from 'node:crypto';
import { mkdir, readdir, readFile, writeFile, realpath, lstat, open, unlink } from 'node:fs/promises';
import { createReadStream, watch, realpathSync } from 'node:fs';
import { resolve, join, extname } from 'node:path';
import os from 'node:os';
import { execFile, spawn } from 'node:child_process';
import { promisify } from 'node:util';
import { release } from '../web/core/release.js';

const run = promisify(execFile);
// В KNFS (браузер) попадают файлы до 2 МБ; через общую папку и на флешки — до 512 МБ потоком.
const MAX = 2 * 1024 * 1024;
export const UPLOAD_MAX = 512 * 1024 * 1024;
const mime = {
  '.txt':'text/plain', '.md':'text/markdown', '.json':'application/json', '.csv':'text/csv', '.js':'text/javascript', '.mjs':'text/javascript', '.py':'text/x-python', '.css':'text/css', '.html':'text/html', '.log':'text/plain', '.xml':'text/xml', '.yaml':'text/yaml', '.yml':'text/yaml', '.ts':'text/plain', '.ini':'text/plain', '.rtf':'application/rtf',
  '.png':'image/png', '.jpg':'image/jpeg', '.jpeg':'image/jpeg', '.webp':'image/webp', '.gif':'image/gif', '.bmp':'image/bmp', '.avif':'image/avif', '.heic':'image/heic',
  '.pdf':'application/pdf', '.doc':'application/msword', '.docx':'application/vnd.openxmlformats-officedocument.wordprocessingml.document', '.xls':'application/vnd.ms-excel', '.xlsx':'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', '.ppt':'application/vnd.ms-powerpoint', '.pptx':'application/vnd.openxmlformats-officedocument.presentationml.presentation', '.odt':'application/vnd.oasis.opendocument.text', '.ods':'application/vnd.oasis.opendocument.spreadsheet', '.epub':'application/epub+zip',
  '.zip':'application/zip', '.7z':'application/x-7z-compressed', '.rar':'application/vnd.rar', '.tar':'application/x-tar', '.gz':'application/gzip',
  '.mp3':'audio/mpeg', '.wav':'audio/wav', '.ogg':'audio/ogg', '.flac':'audio/flac', '.m4a':'audio/mp4',
  '.mp4':'video/mp4', '.webm':'video/webm', '.mov':'video/quicktime', '.mkv':'video/x-matroska', '.avi':'video/x-msvideo',
};
// Исполняемые и опасные при двойном клике файлы не принимаются никогда, даже если их назвать иначе.
const BLOCKED = new Set(['.exe','.bat','.cmd','.com','.ps1','.psm1','.vbs','.vbe','.jse','.wsf','.wsh','.lnk','.url','.msi','.msp','.scr','.hta','.cpl','.reg','.pif','.jar','.appx','.msix','.dll','.sys','.inf','.scf','.application','.gadget']);
// Эти типы показываются в Блокноте Windows и читаются в KNFS как текст.
const TEXT = new Set(['.txt','.md','.json','.csv','.js','.mjs','.py','.css','.html','.log','.xml','.yaml','.yml','.ts','.ini']);
const IMAGE = new Set(['.png','.jpg','.jpeg','.webp','.gif','.bmp']);
const typeOf = name => mime[extname(name).toLowerCase()];
export function validSharedName(name) {
  return typeof name === 'string' && name.length > 0 && name.length <= 140 && !/[<>:"/\\|?*\x00-\x1f]/.test(name) && !/[. ]$/.test(name) && !/^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(name) && !BLOCKED.has(extname(name).toLowerCase()) && Boolean(typeOf(name));
}
// Для KNFS подходят только текст и изображения: остальное остаётся файлом Windows.
export const knfsReadable = name => TEXT.has(extname(name).toLowerCase()) || IMAGE.has(extname(name).toLowerCase());
// Свободное имя рядом с занятым: «Отчёт.pdf» → «Отчёт (2).pdf».
export const numberedName = (name, n) => { if (n < 2) return name; const ext = extname(name); return `${name.slice(0, name.length - ext.length)} (${n})${ext}`; };
// Диски Windows по Win32_LogicalDisk: 2 — съёмный (флешка, карта), 3 — локальный, 4 — сетевой, 5 — оптический.
export function parseDrives(output) {
  let list; try { list = JSON.parse(String(output || '[]')); } catch { return []; }
  const kinds = { 2:'removable', 3:'fixed', 4:'network', 5:'optical' };
  return (Array.isArray(list) ? list : [list]).filter(d => /^[A-Z]:$/i.test(d?.DeviceID || '')).map(d => ({ drive: d.DeviceID[0].toUpperCase(), label: String(d.VolumeName || '').slice(0, 60), kind: kinds[d.DriveType] || 'other', free: Number(d.FreeSpace) || 0, total: Number(d.Size) || 0 })).filter(d => d.kind !== 'other' && (d.kind !== 'optical' || d.total > 0));
}
export function createBridge({ folder, port, platform = process.platform, nativeRun = run, nativeSpawn = spawn, deviceRoot = drive => `${drive}:\\`, watchFolder = watch } = {}) {
  const token = randomBytes(32).toString('hex');
  const shared = resolve(folder);
  const origins = new Set([`http://127.0.0.1:${port}`, `http://localhost:${port}`]);
  const json = (res, status, data) => { res.writeHead(status, { 'Content-Type':'application/json; charset=utf-8', 'Cache-Control':'no-store', 'X-Content-Type-Options':'nosniff', ...(status === 413 ? { Connection: 'close' } : {}) }); res.end(JSON.stringify(data)); };
  const validToken = value => { const supplied = Buffer.from(String(value || '')); return supplied.length === token.length && timingSafeEqual(supplied, Buffer.from(token)); };
  async function body(req) {
    if (!String(req.headers['content-type'] || '').toLowerCase().startsWith('application/json')) throw new Error('Нужен JSON');
    const chunks = []; let length = 0;
    for await (const chunk of req) { length += chunk.length; if (length > MAX * 1.4 + 4096) throw Object.assign(new Error('Файл больше 2 МБ'), { status: 413 }); chunks.push(chunk); }
    let parsed;
    try { parsed = JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch { throw new Error('Некорректный JSON'); }
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('Нужен JSON-объект');
    return parsed;
  }
  function parts(name,folder=false) {
    if(typeof name!=='string'||name.length>1200||(!name&&!folder)||name.startsWith('/')||name.includes('\\'))throw new Error('Недопустимый путь');
    const pieces=name?name.split('/'):[];
    for(const piece of pieces)if(!piece||piece==='.'||piece==='..'||/[<>:"|?*\x00-\x1f]/.test(piece)||/[. ]$/.test(piece)||/^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(piece))throw new Error('Недопустимый путь');
    if(!folder&&!validSharedName(pieces.at(-1)))throw new Error('Такой тип файла нельзя передать');return pieces;
  }
  async function safeDirectory(name='', base=shared) {
    const pieces=parts(name,true);let path=base;
    if((await lstat(path)).isSymbolicLink())throw new Error('Общая папка не должна быть ссылкой');
    for(const piece of pieces){path=join(path,piece);const stat=await lstat(path);if(!stat.isDirectory()||stat.isSymbolicLink())throw new Error('Папка недоступна');}
    const actual=await realpath(path),root=await realpath(base),sepChar=platform==='win32'?'\\':'/';
    if(actual!==root&&!actual.startsWith(root+sepChar))throw new Error('Папка недоступна');return path;
  }
  async function safeFile(name, limit = MAX) {
    const pieces=parts(name),parent=await safeDirectory(pieces.slice(0,-1).join('/')),path=join(parent,pieces.at(-1));
    const stat=await lstat(path);if(!stat.isFile()||stat.isSymbolicLink()||stat.size>limit)throw new Error('Файл недоступен');return {path,size:stat.size};
  }
  // Запись потока в папку: имя не перезаписывает существующий файл, оборванная передача не оставляет обрывков.
  async function receive(req, directory, original) {
    const declared = Number(req.headers['content-length']);
    if (!Number.isFinite(declared) && req.headers['transfer-encoding'] !== 'chunked') throw new Error('Неизвестен размер файла');
    if (declared > UPLOAD_MAX) { const error = new Error('Файл больше 512 МБ'); error.status = 413; throw error; }
    let handle, name, path;
    for (let n = 1; n < 1000 && !handle; n++) {
      name = numberedName(original, n); path = join(directory, name);
      try { handle = await open(path, 'wx'); } catch (error) { if (error.code !== 'EEXIST') throw error; }
    }
    if (!handle) throw new Error('Слишком много файлов с таким именем');
    let size = 0;
    try {
      for await (const chunk of req) { size += chunk.length; if (size > UPLOAD_MAX) { const error = new Error('Файл больше 512 МБ'); error.status = 413; throw error; } await handle.write(chunk); }
      if (Number.isFinite(declared) && size !== declared) throw new Error('Передача прервалась');
      await handle.close(); handle = null;
      return { name, size };
    } catch (error) { await handle?.close().catch(() => {}); await unlink(path).catch(() => {}); throw error; }
  }
  const powershell = async (script, input) => {
    const args = ['-NoProfile','-NonInteractive','-STA','-EncodedCommand',Buffer.from("[Console]::OutputEncoding = [Text.UTF8Encoding]::new(); [Console]::InputEncoding = [Text.UTF8Encoding]::new(); $ErrorActionPreference='Stop'; " + script,'utf16le').toString('base64')];
    if (input === undefined) return (await nativeRun('powershell.exe',args,{windowsHide:true,timeout:5000,maxBuffer:MAX})).stdout;
    return new Promise((yes,no) => { const child = nativeSpawn('powershell.exe', args, {windowsHide:true,stdio:['pipe','ignore','pipe']}); let error=''; child.stderr.on('data',b=>error+=b); child.on('error',no); child.on('close',code=>code===0?yes(''):no(new Error(error || 'Буфер обмена недоступен'))); child.stdin.on('error',no); child.stdin.end(input); });
  };
  const launch = (file, args) => new Promise((yes,no)=>{const child=nativeSpawn(file,args,{detached:true,windowsHide:false,stdio:'ignore',shell:false});child.once('error',no);child.once('spawn',()=>{child.unref();yes();});});
  // Диски опрашиваются не чаще раза в 3 секунды: PowerShell запускается заметно.
  let drives = { at: 0, list: [] }, drivesPending = null;
  async function devices(fresh = false) {
    if (platform !== 'win32') return [];
    if (!fresh && Date.now() - drives.at < 3000) return drives.list;
    drivesPending ||= powershell('Get-CimInstance Win32_LogicalDisk | Select-Object DeviceID,DriveType,VolumeName,FreeSpace,Size | ConvertTo-Json -Compress').then(out => { const system = String(process.env.SystemDrive || 'C:')[0].toUpperCase(); drives = { at: Date.now(), list: parseDrives(out).map(d => ({ ...d, system: d.drive === system })) }; return drives.list; }).finally(() => { drivesPending = null; });
    return drivesPending;
  }
  async function removable(letter) {
    const drive = String(letter || '').toUpperCase();
    const found = (await devices(true)).find(d => d.drive === drive);
    if (!found) throw new Error('Диск не найден. Подключите флешку ещё раз.');
    if (found.kind !== 'removable') throw new Error('Писать можно только на съёмные диски');
    return found;
  }
  // Живые события: изменения общей папки и подключение дисков приходят сами, без кнопки «Обновить».
  const listeners = new Set();
  let watcher = null, devicePoll = null, filesTimer = null, lastDrives = '';
  const send = (event, data) => {
    const payload = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
    for (const res of listeners) {
      if (res.destroyed || res.writableEnded) { listeners.delete(res); continue; }
      try { res.write(payload); } catch { listeners.delete(res); }
    }
    if (!listeners.size) stopEvents();
  };
  function startEvents() {
    // Следим за настоящим путём: короткие имена 8.3 (C:\Users\ABC~1) роняют наблюдение в Windows.
    if (!watcher) { try { watcher = watchFolder(realpathSync.native(shared), { recursive: true }, () => { clearTimeout(filesTimer); filesTimer = setTimeout(() => send('files', { at: Date.now() }), 250); }); watcher.on?.('error', () => {}); } catch { watcher = null; } }
    if (!devicePoll && platform === 'win32') devicePoll = setInterval(() => devices(true).then(list => { const key = JSON.stringify(list.map(d => [d.drive, d.kind, d.label, d.total])); if (key !== lastDrives) { lastDrives = key; send('devices', { devices: list }); } }).catch(() => {}), 3000);
  }
  function stopEvents() { if (listeners.size) return; watcher?.close?.(); watcher = null; clearInterval(devicePoll); devicePoll = null; clearTimeout(filesTimer); }
  const handler = async (req, res, url) => {
    if (!url.pathname.startsWith('/bridge/')) return false;
    if (!origins.has(`http://${req.headers.host}`) || (req.headers.origin && !origins.has(req.headers.origin)) || req.headers['sec-fetch-site'] === 'cross-site') { json(res,403,{error:'Доступ только из локальной KarrentaOS'}); return true; }
    try {
      if (url.pathname === '/bridge/session' && req.method === 'GET') { json(res,200,{token,platform,version:release.version,protocolVersion:3,localOnly:true,limits:{upload:UPLOAD_MAX,knfs:MAX},features:['upload','download','devices','events','open-url']}); return true; }
      // EventSource не умеет заголовки, поэтому токен событий приходит в адресе (только с этого же компьютера).
      if (url.pathname === '/bridge/events' && req.method === 'GET') {
        if (!validToken(url.searchParams.get('token'))) { json(res,401,{error:'Подключите Windows заново'}); return true; }
        await mkdir(shared,{recursive:true});
        res.writeHead(200, { 'Content-Type':'text/event-stream; charset=utf-8', 'Cache-Control':'no-store', 'Connection':'keep-alive', 'X-Content-Type-Options':'nosniff' });
        res.write(`retry: 2000\nevent: hello\ndata: ${JSON.stringify({ version: release.version })}\n\n`);
        listeners.add(res); startEvents();
        const ping = setInterval(() => {
          if (res.destroyed || res.writableEnded) { cleanup(); return; }
          try { res.write(': ping\n\n'); } catch { cleanup(); }
        }, 20000);
        const cleanup = () => { clearInterval(ping); listeners.delete(res); stopEvents(); };
        req.on('close', cleanup);
        res.on('close', cleanup);
        res.on('error', cleanup);
        return true;
      }
      if (!validToken(req.headers['x-karrenta-token'])) { json(res,401,{error:'Подключите Windows заново'}); return true; }
      if (url.pathname === '/bridge/status' && req.method === 'GET') {
        json(res,200,{platform,release:os.release(),host:os.hostname(),cpus:os.cpus().length,totalMemory:os.totalmem(),freeMemory:os.freemem(),uptime:os.uptime(),sharedFolder:shared,apps:platform==='win32'?['notepad','calculator','explorer','settings']:[]}); return true;
      }
      if (url.pathname === '/bridge/devices' && req.method === 'GET') { json(res,200,{devices:await devices()}); return true; }
      await mkdir(shared,{recursive:true});
      if ((await lstat(shared)).isSymbolicLink()) throw new Error('Общая папка не должна быть ссылкой');
      if (url.pathname === '/bridge/files' && req.method === 'GET') {
        const relative=url.searchParams.get('path')||'',directory=await safeDirectory(relative),files=[];
        for(const name of await readdir(directory)) {try{const path=relative?relative+'/'+name:name;const stat=await lstat(join(directory,name));if(stat.isSymbolicLink())continue;if(stat.isDirectory()){parts(path,true);files.push({name,path,size:0,type:'folder',modified:stat.mtimeMs});}else if(validSharedName(name)&&stat.size<=UPLOAD_MAX){files.push({name,path,size:stat.size,type:typeOf(name),modified:stat.mtimeMs,knfs:knfsReadable(name)&&stat.size<=MAX});}}catch{/* Skip unsupported files. */}}
        json(res,200,{path:relative,files});return true;
      }
      if(url.pathname==='/bridge/folder'&&req.method==='POST'){
        const data=await body(req),pieces=parts(data.path,true);if(!pieces.length)throw new Error('Укажите имя папки');const parent=await safeDirectory(pieces.slice(0,-1).join('/'));await mkdir(join(parent,pieces.at(-1)));json(res,201,{path:data.path});return true;
      }
      if (url.pathname === '/bridge/file' && req.method === 'GET') {
        const name=url.searchParams.get('name');if(!knfsReadable(name||''))throw new Error('В KNFS можно забрать только текст и изображения');
        const data=await readFile((await safeFile(name)).path); const type=typeOf(name);
        json(res,200,{name:name.split('/').at(-1),path:name,type,content:type.startsWith('image/')?data.toString('base64'):data.toString('utf8')}); return true;
      }
      if (url.pathname === '/bridge/download' && req.method === 'GET') {
        const name=url.searchParams.get('name'),{path,size}=await safeFile(name,UPLOAD_MAX);
        res.writeHead(200,{'Content-Type':typeOf(name)||'application/octet-stream','Content-Length':size,'Content-Disposition':`attachment; filename*=UTF-8''${encodeURIComponent(name.split('/').at(-1))}`,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});
        createReadStream(path).on('error',()=>res.destroy()).pipe(res);return true;
      }
      if (url.pathname === '/bridge/upload' && req.method === 'POST') {
        const name=url.searchParams.get('name')||'',pieces=parts([url.searchParams.get('path')||'',name].filter(Boolean).join('/'));
        const result=await receive(req,await safeDirectory(pieces.slice(0,-1).join('/')),pieces.at(-1));
        json(res,201,{...result,path:[...pieces.slice(0,-1),result.name].join('/')});return true;
      }
      if (url.pathname === '/bridge/export' && req.method === 'POST') {
        const data=await body(req);const pieces=parts(data.name);if(typeof data.content!=='string')throw new Error('Укажите содержимое файла');
        const type=typeOf(data.name),image=type.startsWith('image/');
        if(image&&(data.encoding!=='base64'||!/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(data.content)))throw new Error('Нужен корректный base64 изображения');
        const content=image?Buffer.from(data.content,'base64'):Buffer.from(data.content,'utf8');if(content.length>MAX)throw new Error('Файл больше 2 МБ');
        const directory=await safeDirectory(pieces.slice(0,-1).join('/')),original=pieces.at(-1),extension=extname(original),name=original.slice(0,-extension.length)+'-'+randomBytes(3).toString('hex')+extension;
        await writeFile(join(directory,name),content,{flag:'wx'});json(res,201,{name,path:[...pieces.slice(0,-1),name].join('/')});return true;
      }
      if(platform!=='win32'){json(res,409,{error:'Эта функция доступна в Windows'});return true;}
      if (url.pathname === '/bridge/device-upload' && req.method === 'POST') {
        const drive=await removable(url.searchParams.get('drive')),name=url.searchParams.get('name')||'';parts(name);
        const root=join(deviceRoot(drive.drive),'Karrenta Shared');await mkdir(root,{recursive:true});
        const result=await receive(req,await safeDirectory('',root),name);json(res,201,{...result,drive:drive.drive});return true;
      }
      if (url.pathname === '/bridge/open-drive' && req.method === 'POST') {
        const {drive:letter}=await body(req),drive=String(letter||'').toUpperCase(),found=(await devices(true)).find(d=>d.drive===drive);
        if(!found)throw new Error('Диск не найден');await launch('explorer.exe',[deviceRoot(drive)]);json(res,200,{opened:drive});return true;
      }
      if (url.pathname === '/bridge/open-url' && req.method === 'POST') {
        const {url:link}=await body(req);let target;try{target=new URL(String(link));}catch{throw new Error('Это не ссылка');}
        if(!['http:','https:'].includes(target.protocol)||target.href.length>2048||target.username||target.password)throw new Error('Открываются только ссылки http и https');
        await launch('explorer.exe',[target.href]);json(res,200,{opened:target.href});return true;
      }
      if((url.pathname==='/bridge/open-file'||url.pathname==='/bridge/open-folder')&&req.method==='POST'){
        const {path:relative=''}=await body(req),folder=url.pathname.endsWith('folder'),path=folder?await safeDirectory(relative):(await safeFile(relative,UPLOAD_MAX)).path;
        // Текст открывается в Блокноте, остальное — программой Windows по умолчанию (исполняемые файлы сюда не попадают).
        const text=!folder&&TEXT.has(extname(relative).toLowerCase());
        await launch(text?'notepad.exe':'explorer.exe',[path]);json(res,200,{opened:relative});return true;
      }
      if (url.pathname === '/bridge/open' && req.method === 'POST') {
        const {app}=await body(req); const commands={notepad:['notepad.exe',[]],calculator:['calc.exe',[]],explorer:['explorer.exe',[shared]],settings:['explorer.exe',['ms-settings:']]};
        if(!Object.hasOwn(commands,app)) throw new Error('Приложение не поддерживается');
        const [file,args]=commands[app]; await launch(file,args);json(res,200,{opened:app});return true;
      }
      if (url.pathname === '/bridge/clipboard' && req.method === 'GET') { const text=await powershell('Get-Clipboard -Raw');json(res,200,{text:String(text).replace(/\r?\n$/,'')});return true; }
      if (url.pathname === '/bridge/clipboard' && req.method === 'POST') { const {text}=await body(req);if(typeof text!=='string'||Buffer.byteLength(text)>100000)throw new Error('Текст должен быть короче 100 КБ');await powershell('$value = [Console]::In.ReadToEnd(); Set-Clipboard -Value $value',text);json(res,200,{copied:true});return true; }
      json(res,404,{error:'Действие не найдено'});
    } catch(error) { if(res.headersSent){res.destroy();return true;} json(res,error.status||400,{error:error.code==='ENOENT'?'Файл не найден':error.code==='ENOSPC'?'На диске нет места':String(error.message).slice(0,180)}); }
    return true;
  };
  handler.close = () => { for (const res of listeners) res.end(); listeners.clear(); stopEvents(); };
  return handler;
}
