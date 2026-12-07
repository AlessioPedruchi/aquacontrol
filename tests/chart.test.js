/**
 * Testy pomocných funkcií pre graf (data/chart.js).
 */
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { pushLimited, scaleY, buildPoints, toPolyline, toArea } = require('../data/chart.js');

const OPTS = { width: 600, height: 200, min: 20, max: 30, maxPoints: 40, padding: 10 };

test('pushLimited ponechá iba posledných N hodnôt', () => {
  const list = [];
  for (let i = 1; i <= 7; i++) pushLimited(list, i, 5);
  assert.deepEqual(list, [3, 4, 5, 6, 7]);
});

test('scaleY: minimum je dole, maximum hore a hodnoty mimo sa orežú', () => {
  assert.equal(scaleY(20, OPTS), 190);
  assert.equal(scaleY(30, OPTS), 10);
  assert.equal(scaleY(25, OPTS), 100);
  assert.equal(scaleY(5, OPTS), 190);     // pod minimom
  assert.equal(scaleY(99, OPTS), 10);     // nad maximom
});

test('buildPoints: najnovší bod je vpravo a body sú v rámci grafu', () => {
  const points = buildPoints([21, 22, 23], OPTS);
  assert.equal(points.length, 3);
  assert.equal(points[2][0], 590);                       // width - padding
  assert.ok(points[0][0] < points[1][0] && points[1][0] < points[2][0]);
  for (const [x, y] of points) {
    assert.ok(x >= 10 && x <= 590);
    assert.ok(y >= 10 && y <= 190);
  }
});

test('toPolyline a toArea vytvoria text pre SVG a zvládnu prázdny vstup', () => {
  const points = [[10, 100], [20, 50]];
  assert.equal(toPolyline(points), '10,100 20,50');
  assert.equal(toArea(points, 200, 10), '10,190 10,100 20,50 20,190');
  assert.equal(toArea([], 200, 10), '');
  assert.equal(toPolyline([]), '');
});
