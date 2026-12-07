/**
 * AquaControl – model simulovaného zariadenia (inteligentné akvárium).
 *
 * Súbor neobsahuje žiadny kód závislý od DOM, preto ho vieme:
 *   - načítať v prehliadači cez <script> (globálny objekt AquaDevice),
 *   - načítať v Node.js cez require() a automaticky testovať (make test).
 *
 * Stav zariadenia sa vždy dá vyjadriť ako JSON – rovnaký formát sa neskôr
 * použije v REST API na ESP8266 (GET /api/state, POST /api/command).
 */
(function (root, factory) {
  'use strict';
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();          // Node.js (testy)
  } else {
    root.AquaDevice = factory();         // prehliadač
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  /** Názvy ovládateľných zariadení (spínače). */
  const SWITCHES = Object.freeze(['heater', 'filter', 'light']);

  /** Povolené rozsahy číselných nastavení. */
  const LIMITS = Object.freeze({
    targetTemp: Object.freeze({ min: 20, max: 30, step: 0.5, unit: '°C' }),
    brightness: Object.freeze({ min: 0, max: 100, step: 1, unit: '%' })
  });

  /** Chybové hlásenia (zobrazujú sa používateľovi). */
  const MESSAGES = Object.freeze({
    offline: 'Zariadenie je nedostupné.'
  });

  /** Zaokrúhli číslo na daný počet desatinných miest. */
  function round(value, digits) {
    const k = Math.pow(10, digits);
    return Math.round(value * k) / k;
  }

  /** Obmedzí hodnotu do intervalu <min, max>. */
  function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
  }

  /**
   * Simulované zariadenie "inteligentné akvárium".
   *
   * @param {Object}   [options]
   * @param {Function} [options.rng]   generátor náhodných čísel <0,1) – v testoch ho
   *                                   nahradíme deterministickou funkciou
   * @param {Function} [options.clock] funkcia vracajúca aktuálny čas (Date)
   */
  class AquariumDevice {
    constructor(options) {
      const opts = options || {};
      this.rng = opts.rng || Math.random;
      this.clock = opts.clock || function () { return new Date(); };
      this.ambientTemp = 22;             // teplota miestnosti [°C]

      this.state = {
        deviceId: 'aqua-01',
        online: true,
        tick: 0,
        timestamp: this.clock().toISOString(),
        sensors: {
          temperature: 24.0,             // °C
          ph: 7.1,                       // pH
          level: 92.0                    // % naplnenia nádrže
        },
        actuators: {
          heater: { on: false, heating: false },
          filter: { on: true },
          light: { on: true }
        },
        settings: {
          targetTemp: 25,               // °C
          brightness: 60                // %
        }
      };
    }

    /** Hlboká kópia aktuálneho stavu (objekt). */
    getState() {
      return JSON.parse(JSON.stringify(this.state));
    }

    /** Aktuálny stav ako JSON text. */
    getStateJson() {
      return JSON.stringify(this.state);
    }

    /**
     * Načítanie stavu tak, ako ho vidí klient cez sieť.
     * Ak je zariadenie nedostupné, vráti chybu namiesto dát.
     *
     * @returns {{ok: true, state: Object} | {ok: false, error: string}}
     */
    readState() {
      if (!this.state.online) {
        return { ok: false, error: MESSAGES.offline };
      }
      return { ok: true, state: this.getState() };
    }

    /** Simulácia výpadku / obnovenia spojenia so zariadením. */
    setOnline(online) {
      this.state.online = Boolean(online);
      return { ok: true };
    }
  }

  return { AquariumDevice, SWITCHES, LIMITS, MESSAGES, round, clamp };
});
