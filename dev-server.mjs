import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GET as discoverGet, POST as discoverPost } from './api/discover.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 5182);
const STATIC_FILES = {
  '/': { file: 'index.html', mime: 'text/html; charset=utf-8' },
  '/index.html': { file: 'index.html', mime: 'text/html; charset=utf-8' },
  '/styles.css': { file: 'styles.css', mime: 'text/css; charset=utf-8' },
  '/app.js': { file: 'app.js', mime: 'application/javascript; charset=utf-8' },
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

    const hit = STATIC_FILES[reqUrl.pathname] || STATIC_FILES['/'];
    res.writeHead(200, { 'Content-Type': hit.mime, 'Cache-Control': 'no-store' });
    res.end(fs.readFileSync(path.join(__dirname, hit.file)));
  } catch (err) {
    console.error('[dev-server] error:', err);
    res.writeHead(500, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ ok: false, error: String(err?.message || err) }));
  }
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`MEDIAWAN SIGNAL WALL + /api/discover -> http://127.0.0.1:${PORT}/`);
});
