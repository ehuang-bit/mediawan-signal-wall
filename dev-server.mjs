import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GET as discoverGet, POST as discoverPost } from './api/discover.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const HTML_PATH = path.join(__dirname, 'index.html');
const PORT = Number(process.env.PORT || 5182);

const MIME_BY_EXT = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml; charset=utf-8',
  '.ico': 'image/x-icon',
};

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

    const safeRel = decodeURIComponent(reqUrl.pathname).replace(/^\/+/, '');
    if (safeRel && !safeRel.includes('..')) {
      const targetPath = path.join(__dirname, safeRel);
      if (targetPath.startsWith(__dirname) && fs.existsSync(targetPath) && fs.statSync(targetPath).isFile()) {
        const ext = path.extname(targetPath).toLowerCase();
        if (MIME_BY_EXT[ext]) {
          res.writeHead(200, { 'Content-Type': MIME_BY_EXT[ext], 'Cache-Control': 'no-cache' });
          res.end(fs.readFileSync(targetPath));
          return;
        }
      }
    }

    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache' });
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
