/**
 * Jednoduchý lokálny webový server pre adresár data/ (make run).
 * Používa iba vstavané moduly Node.js – nie je potrebná inštalácia balíčkov.
 *
 * Použitie: node scripts/serve.js [adresár] [port]
 */
'use strict';

const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(process.argv[2] || 'data');
const port = Number(process.argv[3] || process.env.PORT || 8000);

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon'
};

const server = http.createServer(function (req, res) {
  const urlPath = decodeURIComponent(req.url.split('?')[0]);
  const relative = urlPath.endsWith('/') ? urlPath + 'index.html' : urlPath;
  const file = path.join(root, path.normalize(relative));

  // ochrana pred čítaním súborov mimo koreňového adresára (../)
  if (!file.startsWith(root + path.sep)) {
    res.writeHead(403).end('Forbidden');
    return;
  }

  fs.readFile(file, function (err, content) {
    if (err) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }).end('404 Not Found');
      return;
    }
    res.writeHead(200, {
      'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream',
      'Cache-Control': 'no-cache'
    });
    res.end(content);
  });
});

server.on('error', function (err) {
  console.error('Server sa nepodarilo spustiť: ' + err.message);
  process.exit(1);
});

server.listen(port, function () {
  console.log('AquaControl beží na http://localhost:' + port + '/  (ukončenie: Ctrl+C)');
});
