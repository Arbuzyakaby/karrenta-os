import http from 'node:http';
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
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.json': 'application/json', '.png':'image/png', '.zip':'application/zip' };
const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://localhost');
    if(await bridge(req,res,url)) return;
    if(await agent(req,res,url)) return;
    const pathname = decodeURIComponent(url.pathname);
    const path = resolve(root, '.' + (pathname === '/' ? '/index.html' : pathname));
    if (!path.startsWith(root + sep)) { res.writeHead(403); return res.end('Forbidden'); }
    const data = await readFile(path);
    res.writeHead(200, { 'Content-Type': types[extname(path)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
    res.end(data);
  } catch { res.writeHead(404); res.end('Not found'); }
});
server.listen(port, '127.0.0.1', () => console.log('Local: http://127.0.0.1:' + server.address().port));
