/**
 * Kontrola zdrojového kódu (make check).
 *
 *  1. Syntax všetkých JavaScript súborov (node --check).
 *  2. Súbory, na ktoré odkazuje index.html (CSS, JS), existujú.
 *  3. Každé id použité v app.js existuje v index.html.
 *  4. Spínače v HTML zodpovedajú zoznamu SWITCHES v device.js.
 *  5. Celková veľkosť adresára data/ sa zmestí do limitu pre LittleFS.
 *
 * Skončí s kódom 1, ak niektorá kontrola zlyhá.
 */
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const ROOT = path.resolve(__dirname, '..');
const DATA = path.join(ROOT, 'data');
const MAX_DATA_BYTES = 300 * 1024;     // rozumný limit pre súborový systém ESP8266

const problems = [];
const fail = function (message) { problems.push(message); };

/** Rekurzívne vráti všetky súbory v adresári. */
function listFiles(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap(function (entry) {
    const full = path.join(dir, entry.name);
    return entry.isDirectory() ? listFiles(full) : [full];
  });
}

const rel = function (file) { return path.relative(ROOT, file); };

// 1) Syntax JavaScriptu -------------------------------------------------
const jsFiles = ['data', 'scripts', 'tests']
  .flatMap(function (dir) { return listFiles(path.join(ROOT, dir)); })
  .filter(function (file) { return file.endsWith('.js'); });

jsFiles.forEach(function (file) {
  const res = spawnSync(process.execPath, ['--check', file], { encoding: 'utf8' });
  if (res.status !== 0) fail('Syntaktická chyba v ' + rel(file) + ':\n' + res.stderr.trim());
});
console.log('[1/5] Syntax JavaScriptu: ' + jsFiles.length + ' súborov skontrolovaných');

// 2) Odkazy v index.html -------------------------------------------------
const html = fs.readFileSync(path.join(DATA, 'index.html'), 'utf8');
const refs = [];
html.replace(/<script[^>]+src="([^"]+)"/g, function (_, src) { refs.push(src); return _; });
html.replace(/<link[^>]+href="([^"]+)"/g, function (_, href) { refs.push(href); return _; });

refs.forEach(function (ref) {
  if (!fs.existsSync(path.join(DATA, ref))) fail('index.html odkazuje na neexistujúci súbor: ' + ref);
});
['style.css', 'device.js', 'chart.js', 'app.js'].forEach(function (needed) {
  if (refs.indexOf(needed) === -1) fail('index.html nenačítava súbor ' + needed);
});
console.log('[2/5] Odkazy v index.html: ' + refs.length + ' skontrolovaných');

// 3) Id elementov používané v app.js ------------------------------------
const app = fs.readFileSync(path.join(DATA, 'app.js'), 'utf8');
const htmlIds = new Set();
html.replace(/\sid="([^"]+)"/g, function (_, id) { htmlIds.add(id); return _; });

const usedIds = new Set();
app.replace(/\$\('([a-z0-9-]+)'\)/g, function (_, id) { usedIds.add(id); return _; });
// dynamické id: $(name + '-state') a $(key + '-range') / '-input' / '-error'
['heater', 'filter', 'light'].forEach(function (n) { usedIds.add(n + '-state'); });
['target', 'brightness'].forEach(function (k) {
  ['range', 'input', 'error'].forEach(function (s) { usedIds.add(k + '-' + s); });
});

usedIds.forEach(function (id) {
  if (!htmlIds.has(id)) fail('app.js používa id "' + id + '", ktoré neexistuje v index.html');
});
console.log('[3/5] Id elementov: ' + usedIds.size + ' použitých v app.js existuje v HTML');

// 4) Spínače -------------------------------------------------------------
const { SWITCHES } = require(path.join(DATA, 'device.js'));
const htmlSwitches = [];
html.replace(/data-switch="([^"]+)"/g, function (_, name) { htmlSwitches.push(name); return _; });
if (JSON.stringify(htmlSwitches) !== JSON.stringify(SWITCHES)) {
  fail('Spínače v HTML (' + htmlSwitches.join(', ') + ') nezodpovedajú device.js (' + SWITCHES.join(', ') + ')');
}
console.log('[4/5] Spínače: ' + SWITCHES.join(', '));

// 5) Veľkosť data/ -------------------------------------------------------
const total = listFiles(DATA).reduce(function (sum, file) { return sum + fs.statSync(file).size; }, 0);
if (total > MAX_DATA_BYTES) fail('Adresár data/ má ' + total + ' B, limit je ' + MAX_DATA_BYTES + ' B');
console.log('[5/5] Veľkosť data/: ' + (total / 1024).toFixed(1) + ' kB (limit ' + MAX_DATA_BYTES / 1024 + ' kB)');

// Výsledok ---------------------------------------------------------------
if (problems.length > 0) {
  console.error('\nKontrola zlyhala:');
  problems.forEach(function (p) { console.error(' - ' + p); });
  process.exit(1);
}
console.log('\nKontrola prebehla úspešne.');
