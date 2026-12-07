/**
 * Príprava súborov na nasadenie (make build).
 *
 * Skopíruje obsah adresára data/ do dist/ a vytvorí build-info.json.
 * Obsah dist/ sa nahráva do LittleFS na ESP8266 (PlatformIO: uploadfs).
 *
 * Použitie: node scripts/build.js [zdroj] [cieľ]
 */
'use strict';

const fs = require('node:fs');
const path = require('node:path');

const src = path.resolve(process.argv[2] || 'data');
const out = path.resolve(process.argv[3] || 'dist');

if (!fs.existsSync(path.join(src, 'index.html'))) {
  console.error('Chyba: ' + src + ' neobsahuje index.html');
  process.exit(1);
}

fs.rmSync(out, { recursive: true, force: true });
fs.cpSync(src, out, { recursive: true });

// súbory skopírované do dist/ (okrem build-info.json) a ich veľkosť
const files = fs.readdirSync(out).sort();
let total = 0;
files.forEach(function (name) {
  const size = fs.statSync(path.join(out, name)).size;
  total += size;
  console.log('  ' + name.padEnd(14) + String(size).padStart(7) + ' B');
});

const info = {
  project: 'AquaControl',
  version: require('../package.json').version,
  files: files,
  totalBytes: total
};
fs.writeFileSync(path.join(out, 'build-info.json'), JSON.stringify(info, null, 2) + '\n');

console.log('Build hotový: ' + files.length + ' súborov, ' + (total / 1024).toFixed(1) + ' kB -> ' + path.relative(process.cwd(), out) + '/');
