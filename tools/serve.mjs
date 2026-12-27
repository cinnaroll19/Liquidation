/* Tiny static server for local play and tests:  node tools/serve.mjs [port] */
import http from 'node:http';
import { createReadStream, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TYPE = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.md': 'text/plain; charset=utf-8' };

export function serve(port = 0, host = '127.0.0.1') {
  const server = http.createServer((req, res) => {
    let file, info;
    try {
      const url = decodeURIComponent(new URL(req.url, 'http://x').pathname);
      file = path.join(ROOT, url.endsWith('/') ? url + 'index.html' : url);
      info = statSync(file);
      if (!file.startsWith(ROOT + path.sep) || /[\\/]\./.test(file.slice(ROOT.length)) || !info.isFile()) throw 0;
    } catch (e) { res.writeHead(404); return res.end('Not found'); }
    res.writeHead(200, { 'Content-Type': TYPE[path.extname(file)] || 'application/octet-stream', 'Content-Length': info.size, 'Last-Modified': info.mtime.toUTCString(), 'Cache-Control': 'no-cache' });
    if (req.method === 'HEAD') res.end(); else createReadStream(file).pipe(res);
  });
  return new Promise((ok, no) => server.once('error', no).listen(port, host, () => ok(server)));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const s = await serve(+process.argv[2] || 8080);
  console.log(`http://localhost:${s.address().port}/`);
}
