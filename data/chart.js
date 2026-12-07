/**
 * AquaControl – pomocné funkcie pre graf (čistá logika bez DOM).
 *
 * Funkcie prevádzajú namerané hodnoty na súradnice SVG. Vďaka tomu ich
 * vieme otestovať v Node.js a vykresľovanie v app.js zostane jednoduché.
 */
(function (root, factory) {
  'use strict';
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.AquaChart = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  /**
   * Pridá hodnotu na koniec zoznamu a ponechá najviac `maxLength` posledných.
   * Mení pôvodné pole a zároveň ho vracia.
   */
  function pushLimited(list, value, maxLength) {
    list.push(value);
    while (list.length > maxLength) list.shift();
    return list;
  }

  /**
   * Prevedie hodnotu na súradnicu Y (väčšia hodnota = vyššie v grafe).
   * Hodnoty mimo <min, max> sa orežú na okraj grafu.
   */
  function scaleY(value, opts) {
    const pad = opts.padding;
    const span = opts.max - opts.min;
    const ratio = (value - opts.min) / span;
    const clamped = Math.min(1, Math.max(0, ratio));
    const y = opts.height - pad - clamped * (opts.height - 2 * pad);
    return Math.round(y * 10) / 10;
  }

  /**
   * Vytvorí zoznam bodov [x, y] pre čiarový graf. Najnovšia hodnota je
   * vždy úplne vpravo, graf sa teda "posúva" doľava.
   *
   * @param {number[]} values
   * @param {{width:number,height:number,min:number,max:number,maxPoints:number,padding:number}} opts
   * @returns {Array<[number, number]>}
   */
  function buildPoints(values, opts) {
    const step = (opts.width - 2 * opts.padding) / (opts.maxPoints - 1);
    const count = values.length;
    return values.map(function (value, i) {
      const x = opts.width - opts.padding - (count - 1 - i) * step;
      return [Math.round(x * 10) / 10, scaleY(value, opts)];
    });
  }

  /** Body -> text pre atribút `points` elementu <polyline>. */
  function toPolyline(points) {
    return points.map(function (p) { return p[0] + ',' + p[1]; }).join(' ');
  }

  /** Body -> text pre atribút `points` výplne pod čiarou (<polygon>). */
  function toArea(points, height, padding) {
    if (points.length === 0) return '';
    const base = height - padding;
    const first = points[0];
    const last = points[points.length - 1];
    return first[0] + ',' + base + ' ' + toPolyline(points) + ' ' + last[0] + ',' + base;
  }

  return { pushLimited, scaleY, buildPoints, toPolyline, toArea };
});
