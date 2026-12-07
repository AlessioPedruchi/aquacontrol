/**
 * AquaControl – logika používateľského rozhrania.
 *
 * Prepája HTML (index.html) s modelom zariadenia (device.js):
 *   - pravidelne spúšťa simuláciu a načíta stav zariadenia ako JSON,
 *   - zobrazuje hodnoty senzorov, stav zariadení a graf,
 *   - spracúva ovládacie prvky vrátane kontroly neplatných vstupov.
 *
 * Neskôr sa objekt `device` nahradí volaniami fetch('/api/state') a
 * fetch('/api/command') na webový server ESP8266 (viď README).
 */
(function () {
  'use strict';

  const { AquariumDevice, LIMITS, THRESHOLDS, SWITCHES } = window.AquaDevice;
  const Chart = window.AquaChart;

  // ------------------------------------------------------------------
  //  Konštanty a stav aplikácie
  // ------------------------------------------------------------------

  /** Interval simulácie v ms (pre ukážku sa dá zrýchliť: index.html?interval=500). */
  const TICK_MS = readInterval();
  const HISTORY_SIZE = 40;
  const CHART = { width: 600, height: 200, min: 19, max: 31, maxPoints: HISTORY_SIZE, padding: 12 };
  const SVG_NS = 'http://www.w3.org/2000/svg';

  const ALERT_TEXT = {
    TEMP_LOW:  { level: 'warn',   text: 'Teplota vody je nízka – zapnite ohrev alebo zvýšte cieľovú teplotu.' },
    TEMP_HIGH: { level: 'danger', text: 'Teplota vody je príliš vysoká!' },
    PH_LOW:    { level: 'warn',   text: 'Voda je príliš kyslá (nízke pH) – skontrolujte, či beží filter.' },
    PH_HIGH:   { level: 'warn',   text: 'Voda je príliš zásaditá (vysoké pH).' },
    LEVEL_LOW: { level: 'danger', text: 'Hladina vody je nízka – doplňte vodu.' }
  };

  const device = new AquariumDevice();
  const temperatureHistory = [];
  let lastState = null;
  let toastTimer = null;

  // ------------------------------------------------------------------
  //  Pomocné funkcie
  // ------------------------------------------------------------------

  function $(id) {
    return document.getElementById(id);
  }

  function readInterval() {
    const raw = new URLSearchParams(window.location.search).get('interval');
    const n = Number(raw);
    return Number.isFinite(n) && n >= 100 && n <= 10000 ? n : 2000;
  }

  /** Číslo -> text so slovenskou desatinnou čiarkou. */
  function fmt(value, digits) {
    return Number(value).toFixed(digits).replace('.', ',');
  }

  /** Hodnotu prevedie na percentuálnu pozíciu v rozsahu <min, max>. */
  function percent(value, min, max) {
    return Math.min(100, Math.max(0, ((value - min) / (max - min)) * 100));
  }

  function showToast(message, isError) {
    const toast = $('toast');
    toast.textContent = message;
    toast.classList.toggle('error', Boolean(isError));
    toast.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { toast.hidden = true; }, 3500);
  }

  function setChip(id, kind, text) {
    const chip = $(id);
    chip.className = 'chip chip-' + kind;
    chip.textContent = text;
  }

  // ------------------------------------------------------------------
  //  Vykresľovanie stavu
  // ------------------------------------------------------------------

  function renderSensors(state) {
    const s = state.sensors;
    const alerts = state.alerts;

    $('temp-value').textContent = fmt(s.temperature, 1);
    $('ph-value').textContent = fmt(s.ph, 2);
    $('level-value').textContent = fmt(s.level, 0);

    // Teplota: pásmo OK + značka cieľa + značka aktuálnej hodnoty
    $('temp-marker').style.left = percent(s.temperature, 18, 32) + '%';
    $('temp-target-marker').style.left = percent(state.settings.targetTemp, 18, 32) + '%';
    setZone('temp-zone', THRESHOLDS.tempLow, THRESHOLDS.tempHigh, 18, 32);
    $('temp-target-text').textContent = fmt(state.settings.targetTemp, 1);
    $('heater-note').textContent = !state.actuators.heater.on
      ? 'ohrev vypnutý'
      : (state.actuators.heater.heating ? 'ohrev hreje' : 'ohrev v pohotovosti');

    // pH
    $('ph-marker').style.left = percent(s.ph, 5.5, 8.5) + '%';
    setZone('ph-zone', THRESHOLDS.phLow, THRESHOLDS.phHigh, 5.5, 8.5);

    // Hladina
    const fill = $('level-fill');
    fill.style.width = s.level + '%';
    fill.classList.toggle('low', alerts.indexOf('LEVEL_LOW') !== -1);

    // Stavové štítky
    if (alerts.indexOf('TEMP_HIGH') !== -1) setChip('temp-status', 'danger', 'Vysoká');
    else if (alerts.indexOf('TEMP_LOW') !== -1) setChip('temp-status', 'warn', 'Nízka');
    else setChip('temp-status', 'ok', 'OK');

    if (alerts.indexOf('PH_LOW') !== -1) setChip('ph-status', 'warn', 'Kyslá');
    else if (alerts.indexOf('PH_HIGH') !== -1) setChip('ph-status', 'warn', 'Zásaditá');
    else setChip('ph-status', 'ok', 'OK');

    if (alerts.indexOf('LEVEL_LOW') !== -1) setChip('level-status', 'danger', 'Nízka');
    else setChip('level-status', 'ok', 'OK');
  }

  /** Zelené pásmo "ideálnych hodnôt" na ukazovateli. */
  function setZone(id, from, to, min, max) {
    const zone = $(id);
    const left = percent(from, min, max);
    zone.style.left = left + '%';
    zone.style.width = (percent(to, min, max) - left) + '%';
  }

  function renderControls(state) {
    SWITCHES.forEach(function (name) {
      const on = state.actuators[name].on;
      const button = document.querySelector('[data-switch="' + name + '"]');
      button.setAttribute('aria-checked', String(on));
      button.closest('.switch-row').classList.toggle('on', on);
      $(name + '-state').textContent = on ? 'Zapnuté' : 'Vypnuté';
    });
    if (state.actuators.heater.on && state.actuators.heater.heating) {
      $('heater-state').textContent = 'Zapnuté · hreje';
    }

    syncRange('target', state.settings.targetTemp, 1);
    syncRange('brightness', state.settings.brightness, 0);
  }

  /** Nastaví posuvník a číselné pole – okrem poľa, ktoré používateľ práve upravuje. */
  function syncRange(key, value, digits) {
    const range = $(key + '-range');
    const input = $(key + '-input');
    if (document.activeElement !== range) range.value = value;
    if (document.activeElement !== input) input.value = fmt(value, digits);
  }

  function renderAlerts(state) {
    const box = $('alerts');
    box.textContent = '';
    state.alerts.forEach(function (code) {
      const info = ALERT_TEXT[code];
      const div = document.createElement('div');
      div.className = 'alert alert-' + info.level;
      div.textContent = info.text;
      box.appendChild(div);
    });
    box.hidden = state.alerts.length === 0;
  }

  function renderChart(targetTemp) {
    const svg = $('chart');
    svg.textContent = '';

    // vodorovná mriežka
    [21, 23, 25, 27, 29].forEach(function (t) {
      const y = Chart.scaleY(t, CHART);
      svg.appendChild(svgEl('line', { class: 'grid-line', x1: 0, x2: CHART.width, y1: y, y2: y }));
    });

    // cieľová teplota
    const ty = Chart.scaleY(targetTemp, CHART);
    svg.appendChild(svgEl('line', { class: 'target-line', x1: 0, x2: CHART.width, y1: ty, y2: ty }));

    // namerané hodnoty
    const points = Chart.buildPoints(temperatureHistory, CHART);
    if (points.length > 1) {
      svg.appendChild(svgEl('polygon', { class: 'area', points: Chart.toArea(points, CHART.height, CHART.padding) }));
      svg.appendChild(svgEl('polyline', { class: 'series', points: Chart.toPolyline(points) }));
    }
  }

  function svgEl(name, attrs) {
    const el = document.createElementNS(SVG_NS, name);
    Object.keys(attrs).forEach(function (key) { el.setAttribute(key, attrs[key]); });
    return el;
  }

  function renderJson(state) {
    $('json-output').textContent = JSON.stringify(state, null, 2);
    $('tick-count').textContent = state.tick;
    $('last-update').textContent = new Date(state.timestamp).toLocaleTimeString('sk-SK');
  }

  /** Zablokuje / odblokuje ovládacie prvky podľa dostupnosti zariadenia. */
  function setControlsEnabled(enabled) {
    document.querySelectorAll('.controls button, .controls input').forEach(function (el) {
      el.disabled = !enabled;
    });
    document.body.classList.toggle('is-offline', !enabled);
  }

  function renderOffline(message) {
    const badge = $('connection-badge');
    badge.className = 'badge badge-offline';
    $('connection-text').textContent = 'Offline';
    setControlsEnabled(false);

    ['temp-value', 'ph-value', 'level-value'].forEach(function (id) { $(id).textContent = '--'; });
    ['temp-status', 'ph-status', 'level-status'].forEach(function (id) { setChip(id, 'off', 'Bez dát'); });

    const box = $('alerts');
    box.textContent = '';
    const div = document.createElement('div');
    div.className = 'alert alert-danger';
    div.textContent = message + ' Zobrazené sú posledné známe hodnoty v JSON paneli.';
    box.appendChild(div);
    box.hidden = false;
  }

  function renderOnline(state) {
    $('connection-badge').className = 'badge badge-online';
    $('connection-text').textContent = 'Online';
    setControlsEnabled(true);
    $('device-id').textContent = state.deviceId;
    renderSensors(state);
    renderControls(state);
    renderAlerts(state);
    renderChart(state.settings.targetTemp);
    renderJson(state);
  }

  // ------------------------------------------------------------------
  //  Hlavná slučka: simulácia + načítanie stavu
  // ------------------------------------------------------------------

  /** Načíta stav zariadenia (ako JSON) a prekreslí rozhranie. */
  function refresh(addToHistory) {
    const res = device.readState();
    if (!res.ok) {
      renderOffline(res.error);
      return;
    }
    // stav prešiel cez JSON, rovnako ako to bude pri komunikácii s ESP8266
    lastState = JSON.parse(JSON.stringify(res.state));
    if (addToHistory) {
      Chart.pushLimited(temperatureHistory, lastState.sensors.temperature, HISTORY_SIZE);
    }
    renderOnline(lastState);
  }

  function step() {
    device.tick();
    refresh(true);
  }

  // ------------------------------------------------------------------
  //  Ovládacie prvky
  // ------------------------------------------------------------------

  /** Spracuje výsledok príkazu: pri chybe zobrazí hlásenie, inak prekreslí stav. */
  function handleResult(res) {
    if (!res.ok) {
      showToast(res.error, true);
      return false;
    }
    refresh(false);
    return true;
  }

  function bindSwitches() {
    document.querySelectorAll('[data-switch]').forEach(function (button) {
      button.addEventListener('click', function () {
        handleResult(device.toggle(button.dataset.switch));
      });
    });
  }

  /**
   * Prepojí posuvník a číselné pole jedného nastavenia.
   * Posuvník vždy posiela platné hodnoty; pole môže obsahovať aj nezmysly,
   * preto sa jeho hodnota overuje a pri chybe sa zobrazí hlásenie.
   */
  function bindRange(key, setter, digits) {
    const range = $(key + '-range');
    const input = $(key + '-input');
    const error = $(key + '-error');
    const box = input.closest('.number-box');

    function showError(message) {
      error.textContent = message;
      box.classList.toggle('invalid', Boolean(message));
    }

    range.addEventListener('input', function () {
      showError('');
      input.value = fmt(range.value, digits);
      handleResult(setter(range.value));
    });

    function commitText() {
      const res = setter(input.value);
      if (!res.ok) {
        showError(res.error);        // neplatná hodnota – stav zariadenia sa nezmení
        return;
      }
      showError('');
      range.value = res.value;
      input.value = fmt(res.value, digits);
      handleResult(res);
    }

    input.addEventListener('change', commitText);
    input.addEventListener('keydown', function (event) {
      if (event.key === 'Enter') commitText();
    });
    input.addEventListener('input', function () { showError(''); });
  }

  function bindOther() {
    $('refill-btn').addEventListener('click', function () {
      if (handleResult(device.refill())) showToast('Voda bola doplnená na 100 %.', false);
    });

    $('offline-toggle').addEventListener('change', function (event) {
      device.setOnline(!event.target.checked);
      refresh(false);
      if (!event.target.checked) showToast('Spojenie so zariadením bolo obnovené.', false);
    });
  }

  // ------------------------------------------------------------------
  //  Štart
  // ------------------------------------------------------------------

  function init() {
    // medze posuvníkov berieme z modelu, nie sú duplikované v kóde
    $('target-range').min = LIMITS.targetTemp.min;
    $('target-range').max = LIMITS.targetTemp.max;
    $('target-range').step = LIMITS.targetTemp.step;
    $('brightness-range').min = LIMITS.brightness.min;
    $('brightness-range').max = LIMITS.brightness.max;
    $('brightness-range').step = LIMITS.brightness.step;

    bindSwitches();
    bindRange('target', function (v) { return device.setTargetTemp(v); }, 1);
    bindRange('brightness', function (v) { return device.setBrightness(v); }, 0);
    bindOther();

    refresh(true);
    setInterval(step, TICK_MS);
  }

  document.addEventListener('DOMContentLoaded', init);
})();
