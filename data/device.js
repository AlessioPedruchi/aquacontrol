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

  /** Hranice, pri ktorých zariadenie hlási upozornenie. */
  const THRESHOLDS = Object.freeze({
    tempLow: 23, tempHigh: 28,
    phLow: 6.5, phHigh: 7.8,
    levelLow: 40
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
        },
        alerts: []                      // kódy aktívnych upozornení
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

    // ---------------------------------------------------------------
    //  Ovládanie zariadenia (všetky metódy vracajú {ok, ...})
    // ---------------------------------------------------------------

    /** Zapne / vypne spínač (heater, filter, light). */
    setSwitch(name, on) {
      if (!this.state.online) return fail(MESSAGES.offline);
      if (SWITCHES.indexOf(name) === -1) {
        return fail('Neznáme zariadenie: ' + String(name) + '.');
      }
      if (typeof on !== 'boolean') {
        return fail('Stav zariadenia musí byť true alebo false.');
      }
      this.state.actuators[name].on = on;
      if (name === 'heater' && !on) this.state.actuators.heater.heating = false;
      this.touch();
      return { ok: true, state: this.getState() };
    }

    /** Prepne spínač na opačný stav. */
    toggle(name) {
      if (SWITCHES.indexOf(name) === -1) {
        return fail('Neznáme zariadenie: ' + String(name) + '.');
      }
      return this.setSwitch(name, !this.state.actuators[name].on);
    }

    /** Nastaví cieľovú teplotu vody (20 – 30 °C). */
    setTargetTemp(value) {
      return this.setNumber('targetTemp', value, 'Cieľová teplota');
    }

    /** Nastaví jas osvetlenia (0 – 100 %). */
    setBrightness(value) {
      return this.setNumber('brightness', value, 'Jas osvetlenia');
    }

    /** Spoločná logika pre číselné nastavenia s kontrolou rozsahu. */
    setNumber(key, value, label) {
      if (!this.state.online) return fail(MESSAGES.offline);
      const parsed = parseNumber(value, LIMITS[key], label);
      if (!parsed.ok) return parsed;
      this.state.settings[key] = parsed.value;
      this.touch();
      return { ok: true, value: parsed.value, state: this.getState() };
    }

    /**
     * Spracuje príkaz vo formáte JSON (objekt alebo text) – rovnako, ako ho
     * neskôr prijme ESP8266 cez HTTP POST.
     *
     * Príklady:
     *   {"command":"setSwitch","name":"heater","value":true}
     *   {"command":"setTargetTemp","value":26.5}
     *   {"command":"setBrightness","value":40}
     */
    applyCommand(input) {
      let cmd = input;
      if (typeof input === 'string') {
        try {
          cmd = JSON.parse(input);
        } catch (e) {
          return fail('Neplatný JSON.');
        }
      }
      if (cmd === null || typeof cmd !== 'object' || Array.isArray(cmd)) {
        return fail('Príkaz musí byť JSON objekt.');
      }
      switch (cmd.command) {
        case 'setSwitch':     return this.setSwitch(cmd.name, cmd.value);
        case 'setTargetTemp': return this.setTargetTemp(cmd.value);
        case 'setBrightness': return this.setBrightness(cmd.value);
        default:
          return fail('Neznámy príkaz: ' + String(cmd.command) + '.');
      }
    }

    /** Aktualizuje časovú pečiatku stavu. */
    touch() {
      this.state.timestamp = this.clock().toISOString();
    }

    // ---------------------------------------------------------------
    //  Simulácia senzorov
    // ---------------------------------------------------------------

    /** Náhodný šum v intervale <-amplitude/2, +amplitude/2>. */
    noise(amplitude) {
      return (this.rng() - 0.5) * amplitude;
    }

    /**
     * Jeden simulačný krok (volá sa pravidelne z časovača).
     * Simulácia beží aj vtedy, keď je zariadenie z pohľadu klienta offline.
     */
    tick() {
      const s = this.state;
      const heater = s.actuators.heater;
      const light = s.actuators.light;
      const sensors = s.sensors;

      // --- Ohrev: termostat s hysteréziou, aby relé neprepínalo stále dokola
      if (heater.on) {
        if (sensors.temperature <= s.settings.targetTemp - 0.3) heater.heating = true;
        if (sensors.temperature >= s.settings.targetTemp + 0.1) heater.heating = false;
      } else {
        heater.heating = false;
      }

      // --- Teplota: ohrev + teplo od svetla - chladenie smerom k teplote miestnosti
      const heatGain = heater.heating ? 0.35 : 0;
      const lightGain = light.on ? (s.settings.brightness / 100) * 0.03 : 0;
      const cooling = 0.04 * (sensors.temperature - this.ambientTemp);
      sensors.temperature = round(
        clamp(sensors.temperature + heatGain + lightGain - cooling + this.noise(0.06), 10, 40), 2);

      // --- pH: filter ho stabilizuje na 7,2, bez filtra voda pomaly okysľuje
      if (s.actuators.filter.on) {
        sensors.ph += 0.08 * (7.2 - sensors.ph);
      } else {
        sensors.ph -= 0.025;
      }
      sensors.ph = round(clamp(sensors.ph + this.noise(0.02), 5.5, 8.5), 2);

      // --- Hladina vody: pomalé odparovanie
      sensors.level = round(clamp(sensors.level - 0.08 - this.rng() * 0.04, 0, 100), 2);

      s.tick += 1;
      this.updateAlerts();
      this.touch();
      return this.getState();
    }

    /** Prepočíta zoznam upozornení podľa aktuálnych hodnôt senzorov. */
    updateAlerts() {
      const v = this.state.sensors;
      const alerts = [];
      if (v.temperature < THRESHOLDS.tempLow) alerts.push('TEMP_LOW');
      if (v.temperature > THRESHOLDS.tempHigh) alerts.push('TEMP_HIGH');
      if (v.ph < THRESHOLDS.phLow) alerts.push('PH_LOW');
      if (v.ph > THRESHOLDS.phHigh) alerts.push('PH_HIGH');
      if (v.level < THRESHOLDS.levelLow) alerts.push('LEVEL_LOW');
      this.state.alerts = alerts;
    }

    /** Doplnenie vody do nádrže. */
    refill() {
      if (!this.state.online) return fail(MESSAGES.offline);
      this.state.sensors.level = 100;
      this.updateAlerts();
      this.touch();
      return { ok: true, state: this.getState() };
    }
  }

  /** Vytvorí objekt s chybou. */
  function fail(error) {
    return { ok: false, error: error };
  }

  /**
   * Overí a prevedie vstup na číslo v povolenom rozsahu.
   * Akceptuje číslo alebo text (aj s desatinnou čiarkou, napr. "26,5").
   *
   * @returns {{ok: true, value: number} | {ok: false, error: string}}
   */
  function parseNumber(value, limits, label) {
    const name = label || 'Hodnota';
    let n;
    if (typeof value === 'number') {
      n = value;
    } else if (typeof value === 'string') {
      const text = value.trim().replace(',', '.');
      if (text === '') return fail(name + ' nesmie byť prázdna.');
      if (!/^[+-]?\d+(\.\d+)?$/.test(text)) {
        return fail(name + ' musí byť číslo.');
      }
      n = Number(text);
    } else {
      return fail(name + ' musí byť číslo.');
    }
    if (!Number.isFinite(n)) return fail(name + ' musí byť číslo.');
    if (n < limits.min || n > limits.max) {
      return fail(name + ' musí byť v rozsahu ' + limits.min + ' až ' +
                  limits.max + ' ' + limits.unit + '.');
    }
    return { ok: true, value: n };
  }

  return { AquariumDevice, SWITCHES, LIMITS, THRESHOLDS, MESSAGES, parseNumber, round, clamp };
});
