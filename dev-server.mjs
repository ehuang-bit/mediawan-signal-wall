import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GET as discoverGet, POST as discoverPost } from './api/discover.js';
import { GET as trendsGet } from './api/trends.js';
import { GET as keysGet, POST as keysPost } from './api/keys.js';
import { GET as videosGet } from './api/videos.js';
import { POST as importPost } from './api/import.js';
import { GET as webtoonGet } from './api/webtoon.js';

// clés posées en local (même noms que sur Vercel), si un fichier .env.local existe (ignoré par git)
try { process.loadEnvFile(path.join(path.dirname(fileURLToPath(import.meta.url)), '.env.local')); } catch { /* facultatif */ }

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const HTML_PATH = path.join(__dirname, 'index.html');
const PORT = Number(process.env.PORT || 5182);

const server = http.createServer(async (req, res) => {
  try {
    const reqUrl = new URL(req.url || '/', `http://127.0.0.1:${PORT}`);
    if (reqUrl.pathname === '/api/discover') {
      const chunks = [];
      for await (const chunk of req) chunks.push(chunk);
      const bodyBuf = Buffer.concat(chunks);
      const webReq = new Request(reqUrl.toString(), {
        method: req.method,
        headers: req.headers,
        body: req.method === 'POST' ? bodyBuf : undefined,
      });
      const webRes = req.method === 'POST' ? await discoverPost(webReq) : await discoverGet(webReq);
      const text = await webRes.text();
      res.writeHead(webRes.status, Object.fromEntries(webRes.headers.entries()));
      res.end(text);
      return;
    }
    if (reqUrl.pathname === '/api/keys') {
      const chunks = [];
      for await (const chunk of req) chunks.push(chunk);
      const webReq = new Request(reqUrl.toString(), {
        method: req.method,
        headers: req.headers,
        body: req.method === 'POST' ? Buffer.concat(chunks) : undefined,
      });
      const webRes = req.method === 'POST' ? await keysPost(webReq) : await keysGet(webReq);
      const text = await webRes.text();
      res.writeHead(webRes.status, Object.fromEntries(webRes.headers.entries()));
      res.end(text);
      return;
    }
    if (reqUrl.pathname === '/api/import') {
      const chunks = [];
      for await (const chunk of req) chunks.push(chunk);
      const webRes = req.method === 'POST'
        ? await importPost(new Request(reqUrl.toString(), { method: 'POST', headers: req.headers, body: Buffer.concat(chunks) }))
        : Response.json({ ok: false, note: 'POST attendu.' }, { status: 405 });
      const text = await webRes.text();
      res.writeHead(webRes.status, Object.fromEntries(webRes.headers.entries()));
      res.end(text);
      return;
    }
    if (reqUrl.pathname === '/api/trends' || reqUrl.pathname === '/api/videos' || reqUrl.pathname === '/api/webtoon') {
      const handler = reqUrl.pathname === '/api/trends' ? trendsGet : reqUrl.pathname === '/api/webtoon' ? webtoonGet : videosGet;
      const webRes = await handler(new Request(reqUrl.toString(), { method: 'GET', headers: req.headers }));
      const text = await webRes.text();
      res.writeHead(webRes.status, Object.fromEntries(webRes.headers.entries()));
      res.end(text);
      return;
    }

    const ext = path.extname(reqUrl.pathname).toLowerCase();
    const mimeMap = {
      '.jpg': 'image/jpeg',
      '.jpeg': 'image/jpeg',
      '.png': 'image/png',
      '.webp': 'image/webp',
      '.svg': 'image/svg+xml',
      '.js': 'text/javascript; charset=utf-8',
      '.css': 'text/css; charset=utf-8',
    };
    if (mimeMap[ext]) {
      const rel = reqUrl.pathname.replace(/^\/+/, '');
      const filePath = path.resolve(__dirname, rel);
      if (filePath.startsWith(path.resolve(__dirname) + path.sep) && fs.existsSync(filePath)) {
        const cache = ext === '.js' || ext === '.css' ? 'no-cache' : 'public, max-age=300';
        res.writeHead(200, { 'Content-Type': mimeMap[ext], 'Cache-Control': cache });
        res.end(fs.readFileSync(filePath));
        return;
      }
      res.writeHead(404);
      res.end('Not found');
      return;
    }

    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(fs.readFileSync(HTML_PATH));
  } catch (err) {
    console.error('[dev-server] error:', err);
    res.writeHead(500, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ ok: false, error: String(err?.message || err) }));
  }
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`MEDIAWAN SIGNAL WALL + /api/discover -> http://127.0.0.1:${PORT}/`);
});
