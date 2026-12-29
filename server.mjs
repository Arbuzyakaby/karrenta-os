import http from 'node:http';
import { spawn } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { dirname, resolve, extname, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createBridge } from './server/bridge.mjs';
import { createAgent } from './server/agent/index.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), 'web');
const port = Number(process.env.PORT || 4173);
try { process.loadEnvFile(resolve(root, '..', '.env')); } catch { /* Файла .env нет: ключ можно задать в окружении. */ }
const bridge = createBridge({folder: resolve(root, '..', 'Karrenta Shared'), port});
const agent = createAgent({port});
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.json': 'application/json', '.png':'image/png', '.webp':'image/webp', '.woff':'font/woff', '.woff2':'font/woff2', '.zip':'application/zip' };
const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://localhost');
    if(await bridge(req,res,url)) return;
    if(await agent(req,res,url)) return;
    const pathname = decodeURIComponent(url.pathname);
    const path = resolve(root, '.' + (pathname === '/' ? '/index.html' : pathname));
    if (!path.startsWith(root + sep)) { res.writeHead(403); return res.end('Forbidden'); }
    const data = await readFile(path);
    res.writeHead(200, { 'Content-Type': types[extname(path).toLowerCase()] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
    res.end(data);
  } catch (error) {
    const status = error instanceof URIError ? 400 : 404;
    res.writeHead(status);
    res.end(status === 400 ? 'Bad request' : 'Not found');
  }
});
const openBrowser = url => {
  if (process.env.KARRENTA_OPEN !== '1') return;
  const [cmd, args] = process.platform === 'win32' ? ['cmd', ['/c', 'start', '""', url]] : process.platform === 'darwin' ? ['open', [url]] : ['xdg-open', [url]];
  try { spawn(cmd, args, { detached: true, stdio: 'ignore', windowsVerbatimArguments: true }).on('error', () => {}).unref(); } catch { /* Адрес остаётся в консоли. */ }
};
server.on('error', error => {
  if (error.code === 'EADDRINUSE') { console.log('KarrentaOS уже запущена: http://127.0.0.1:' + port + '/'); openBrowser('http://127.0.0.1:' + port + '/'); setTimeout(() => process.exit(0), 1500); return; }
  console.error('Не удалось запустить сервер:', error.message); process.exit(1);
});
server.listen(port, '127.0.0.1', () => { const url = 'http://127.0.0.1:' + server.address().port + '/'; console.log('Local: ' + url); openBrowser(url); });
