'use strict';
/* Simülatörü yerelde sunar: npm run build && npm run sim */
const http = require('http');
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..', '..', 'dist', 'sim');
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png' };
http.createServer((req, res) => {
  let p = path.normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname));
  if (p.endsWith('/')) p += p === '/' ? 'EkaTVDiagnostics/index.html' : 'index.html';
  if (p === '/EkaTVDiagnostics/index.html' && req.url === '/') { res.writeHead(302, { Location: '/EkaTVDiagnostics/' }); res.end(); return; }
  const file = path.join(ROOT, p);
  if (!file.startsWith(ROOT + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream' });
  fs.createReadStream(file).pipe(res);
}).listen(8080, '127.0.0.1', () => console.log('http://127.0.0.1:8080/'));
