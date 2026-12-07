/**
 * Automatizované testy programovej logiky zariadenia (data/device.js).
 * Používajú vstavaný test runner Node.js (node:test) – nie je potrebná
 * žiadna inštalácia balíčkov a žiadna fyzická doska ESP8266.
 */
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { AquariumDevice, LIMITS, THRESHOLDS } = require('../data/device.js');

/** Zariadenie bez náhodného šumu – správanie je plne deterministické. */
function makeDevice() {
  return new AquariumDevice({
    rng: () => 0.5,
    clock: () => new Date('2026-01-01T12:00:00Z')
  });
}

// ---------------------------------------------------------------------
//  Ovládanie zariadení
// ---------------------------------------------------------------------

test('zapnutie a vypnutie ohrievača zmení stav zariadenia', () => {
  const dev = makeDevice();
  assert.equal(dev.getState().actuators.heater.on, false);

  assert.equal(dev.setSwitch('heater', true).ok, true);
  assert.equal(dev.getState().actuators.heater.on, true);

  assert.equal(dev.toggle('heater').ok, true);
  assert.equal(dev.getState().actuators.heater.on, false);
});

test('spínače sú na sebe nezávislé', () => {
  const dev = makeDevice();
  dev.setSwitch('light', false);
  const state = dev.getState();
  assert.equal(state.actuators.light.on, false);
  assert.equal(state.actuators.filter.on, true);   // filter ostal nezmenený
  assert.equal(state.actuators.heater.on, false);  // ohrev ostal nezmenený
});

test('neznáme zariadenie a nesprávny typ hodnoty sa odmietnu', () => {
  const dev = makeDevice();
  const before = dev.getStateJson();
  assert.equal(dev.setSwitch('toaster', true).ok, false);
  assert.equal(dev.setSwitch('heater', 'yes').ok, false);
  assert.equal(dev.setSwitch('heater', 1).ok, false);
  assert.equal(dev.toggle('toaster').ok, false);
  assert.equal(dev.getStateJson(), before);
});

// ---------------------------------------------------------------------
//  Číselné hodnoty a ich rozsah
// ---------------------------------------------------------------------

test('platná cieľová teplota sa uloží (číslo aj text s čiarkou)', () => {
  const dev = makeDevice();
  assert.equal(dev.setTargetTemp(27).ok, true);
  assert.equal(dev.getState().settings.targetTemp, 27);

  const res = dev.setTargetTemp('26,5');
  assert.equal(res.ok, true);
  assert.equal(dev.getState().settings.targetTemp, 26.5);
});

test('neplatná cieľová teplota sa odmietne a stav sa nezmení', () => {
  const dev = makeDevice();
  const invalid = ['abc', '', '   ', null, undefined, NaN, Infinity, '1e3', true, {}, [], '12abc'];
  for (const value of invalid) {
    const res = dev.setTargetTemp(value);
    assert.equal(res.ok, false, 'malo byť odmietnuté: ' + String(value));
    assert.equal(typeof res.error, 'string');
  }
  assert.equal(dev.getState().settings.targetTemp, 25);
});

test('dodržanie povoleného rozsahu cieľovej teploty (hranice)', () => {
  const dev = makeDevice();
  assert.equal(dev.setTargetTemp(LIMITS.targetTemp.min).ok, true);
  assert.equal(dev.setTargetTemp(LIMITS.targetTemp.max).ok, true);
  assert.equal(dev.setTargetTemp(LIMITS.targetTemp.min - 0.1).ok, false);
  assert.equal(dev.setTargetTemp(LIMITS.targetTemp.max + 0.1).ok, false);
  assert.equal(dev.getState().settings.targetTemp, LIMITS.targetTemp.max);
});

test('jas osvetlenia akceptuje 0 až 100 a odmieta hodnoty mimo rozsahu', () => {
  const dev = makeDevice();
  assert.equal(dev.setBrightness(0).ok, true);
  assert.equal(dev.setBrightness(100).ok, true);
  assert.equal(dev.setBrightness(-1).ok, false);
  assert.equal(dev.setBrightness(101).ok, false);
  assert.equal(dev.setBrightness('50').ok, true);
  assert.equal(dev.getState().settings.brightness, 50);
});

// ---------------------------------------------------------------------
//  JSON
// ---------------------------------------------------------------------

test('stav zariadenia je platný JSON so všetkými očakávanými poľami', () => {
  const dev = makeDevice();
  const parsed = JSON.parse(dev.getStateJson());
  assert.deepEqual(Object.keys(parsed.sensors), ['temperature', 'ph', 'level']);
  assert.deepEqual(Object.keys(parsed.actuators), ['heater', 'filter', 'light']);
  assert.deepEqual(Object.keys(parsed.settings), ['targetTemp', 'brightness']);
  assert.equal(parsed.online, true);
  assert.deepEqual(parsed, dev.getState());   // JSON a objekt sú zhodné
});

test('príkaz vo formáte JSON zmení stav zariadenia', () => {
  const dev = makeDevice();
  const r1 = dev.applyCommand('{"command":"setSwitch","name":"heater","value":true}');
  const r2 = dev.applyCommand({ command: 'setTargetTemp', value: 28 });
  const r3 = dev.applyCommand('{"command":"setBrightness","value":15}');
  assert.deepEqual([r1.ok, r2.ok, r3.ok], [true, true, true]);

  const state = dev.getState();
  assert.equal(state.actuators.heater.on, true);
  assert.equal(state.settings.targetTemp, 28);
  assert.equal(state.settings.brightness, 15);
});

test('chybný JSON a neznámy príkaz sa odmietnu', () => {
  const dev = makeDevice();
  assert.equal(dev.applyCommand('{nie je json').ok, false);
  assert.equal(dev.applyCommand('[1,2,3]').ok, false);
  assert.equal(dev.applyCommand('null').ok, false);
  assert.equal(dev.applyCommand({ command: 'explode' }).ok, false);
  assert.equal(dev.applyCommand({ command: 'setTargetTemp', value: 99 }).ok, false);
  assert.equal(dev.applyCommand({ command: 'setSwitch', name: 'heater' }).ok, false);
});

// ---------------------------------------------------------------------
//  Nedostupné zariadenie
// ---------------------------------------------------------------------

test('nedostupné zariadenie nevráti stav a neprijíma príkazy', () => {
  const dev = makeDevice();
  dev.setOnline(false);

  assert.equal(dev.readState().ok, false);
  assert.equal(dev.setSwitch('heater', true).ok, false);
  assert.equal(dev.setTargetTemp(26).ok, false);
  assert.equal(dev.applyCommand({ command: 'setBrightness', value: 10 }).ok, false);
  assert.equal(dev.refill().ok, false);

  dev.setOnline(true);
  assert.equal(dev.readState().ok, true);
  assert.equal(dev.getState().actuators.heater.on, false);
});

// ---------------------------------------------------------------------
//  Simulácia senzorov
// ---------------------------------------------------------------------

test('zapnutý ohrev zvyšuje teplotu až k cieľovej hodnote', () => {
  const dev = makeDevice();
  dev.setTargetTemp(28);
  dev.setSwitch('heater', true);
  const start = dev.getState().sensors.temperature;

  for (let i = 0; i < 60; i++) dev.tick();

  const end = dev.getState().sensors.temperature;
  assert.ok(end > start + 2, 'teplota mala vzrásť (' + start + ' -> ' + end + ')');
  assert.ok(Math.abs(end - 28) < 1, 'teplota mala zostať blízko cieľa 28 °C, je ' + end);
});

test('vypnutý ohrev nechá vodu vychladnúť smerom k teplote miestnosti', () => {
  const dev = makeDevice();
  dev.setSwitch('heater', false);
  for (let i = 0; i < 100; i++) dev.tick();
  const t = dev.getState().sensors.temperature;
  assert.ok(t < 23.5 && t > 21.5, 'neočakávaná teplota ' + t);
  assert.equal(dev.getState().actuators.heater.heating, false);
});

test('vypnutý filter znižuje pH a zapnutý ho vráti k 7,2', () => {
  const dev = makeDevice();
  dev.setSwitch('filter', false);
  for (let i = 0; i < 20; i++) dev.tick();
  const lowered = dev.getState().sensors.ph;
  assert.ok(lowered < 7.0, 'pH malo klesnúť, je ' + lowered);

  dev.setSwitch('filter', true);
  for (let i = 0; i < 60; i++) dev.tick();
  assert.ok(Math.abs(dev.getState().sensors.ph - 7.2) < 0.1);
});

test('hodnoty senzorov zostanú dlho v povolených fyzikálnych medziach', () => {
  const dev = new AquariumDevice();      // skutočný náhodný šum
  dev.setSwitch('heater', true);
  dev.setTargetTemp(30);
  for (let i = 0; i < 2000; i++) {
    const s = dev.tick().sensors;
    assert.ok(s.temperature >= 10 && s.temperature <= 40);
    assert.ok(s.ph >= 5.5 && s.ph <= 8.5);
    assert.ok(s.level >= 0 && s.level <= 100);
  }
});

test('hladina vody klesá a doplnenie ju vráti na 100 %', () => {
  const dev = makeDevice();
  const start = dev.getState().sensors.level;
  for (let i = 0; i < 10; i++) dev.tick();
  assert.ok(dev.getState().sensors.level < start);

  assert.equal(dev.refill().ok, true);
  assert.equal(dev.getState().sensors.level, 100);
});

test('upozornenia sa vytvoria podľa hodnôt senzorov', () => {
  const dev = makeDevice();
  dev.state.sensors.level = THRESHOLDS.levelLow - 1;
  dev.state.sensors.temperature = THRESHOLDS.tempHigh + 1;
  dev.state.sensors.ph = THRESHOLDS.phLow - 0.1;
  dev.updateAlerts();
  assert.deepEqual(dev.getState().alerts.sort(), ['LEVEL_LOW', 'PH_LOW', 'TEMP_HIGH']);

  dev.refill();
  assert.equal(dev.getState().alerts.includes('LEVEL_LOW'), false);
});

test('každý simulačný krok zvýši počítadlo a aktualizuje časovú pečiatku', () => {
  let now = 0;
  const dev = new AquariumDevice({ rng: () => 0.5, clock: () => new Date(now += 1000) });
  const t0 = dev.getState().timestamp;
  dev.tick();
  dev.tick();
  assert.equal(dev.getState().tick, 2);
  assert.notEqual(dev.getState().timestamp, t0);
});
