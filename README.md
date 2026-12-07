# AquaControl – IoT Web Dashboard

[![CI](https://github.com/AlessioPedruchi/aquacontrol/actions/workflows/ci.yml/badge.svg)](https://github.com/AlessioPedruchi/aquacontrol/actions/workflows/ci.yml)

Webové rozhranie na monitorovanie a ovládanie **inteligentného akvária** postaveného na vývojovej doske **ESP8266**. Správanie zariadenia a hodnoty senzorov sú simulované softvérovo, preto nie je potrebná fyzická doska.

**Autor:** Oleksii Kurinnyi (<oleksii.kurinnyi@student.tuke.sk>)
**Predmet:** zadanie *IoT Web Dashboard* (LT 2026), Technická univerzita v Košiciach

![AquaControl – desktop](docs/screenshot.png)

<p align="center"><img src="docs/screenshot-mobile.png" alt="AquaControl – mobil" width="300"></p>

---

## 1. Zvolená téma a účel zariadenia

Domáce akvárium vyžaduje stabilné podmienky: voda s vhodnou teplotou, správnym pH a dostatočnou hladinou, fungujúci filter a pravidelné osvetlenie. Zariadenie s ESP8266 by tieto veličiny merala a umožnilo by majiteľovi ovládať ohrev, filter a svetlo z mobilu alebo počítača cez Wi-Fi. Upozornenie na nebezpečné hodnoty (studená voda, nízke pH, nízka hladina) pomáha zachrániť ryby aj keď majiteľ nie je pri akváriu.

## 2. Implementované funkcie

- **Tri merané veličiny:** teplota vody (°C), pH, hladina vody (%), každá s ukazovateľom, farebným stavom (OK / Nízka / Vysoká …) a zeleným pásmom ideálnych hodnôt.
- **Tri nezávislé spínače:** ohrev, filter, osvetlenie (vrátane indikácie „ohrev hreje“ / „v pohotovosti“).
- **Dva číselné ovládače:** cieľová teplota 20 – 30 °C a jas osvetlenia 0 – 100 %. Každý má posuvník aj číselné pole.
- **Ošetrenie neplatných vstupov:** text, prázdne pole, hodnoty mimo rozsahu a nezmysly sa odmietnu s hláseniami pod poľom; stav zariadenia sa pri chybe nezmení. Desatinná čiarka aj bodka sú povolené (`26,5` / `26.5`).
- **Automatická simulácia senzorov** (každé 2 s, bez obnovenia stránky): termostat s hysteréziou, filter stabilizuje pH, voda sa pomaly odparuje, svetlo mierne zohrieva.
- **Graf vývoja teploty** (SVG) s čiarou cieľovej teploty.
- **Upozornenia** pri nízkej / vysokej teplote, nízkom / vysokom pH a nízkej hladine.
- **Simulácia výpadku zariadenia** (prepínač „Simulovať výpadok“): rozhranie zobrazí Offline a zablokuje ovládanie.
- **Doplnenie vody** jedným tlačidlom.
- **Živý JSON stav zariadenia** – presne taký formát, aký neskôr pošle ESP8266.
- **Responzívny dizajn** (počítač, tablet, mobil), tmavá aj svetlá téma podľa nastavenia systému, bez externých knižníc a fontov (funguje offline).

## 3. Použité technológie

| Oblasť | Technológia |
| --- | --- |
| Rozhranie | HTML5, CSS3 (grid, premenné), JavaScript (ES2015+), SVG |
| Dátový formát | JSON |
| Testy | Node.js vstavaný test runner (`node:test`) |
| Automatizácia | GNU Make |
| CI | GitHub Actions |
| Verzovanie | Git, GitHub |
| Cieľová platforma | ESP8266, PlatformIO, LittleFS |

## 4. Štruktúra projektu

```
aquacontrol/
├── data/                  # webové rozhranie (nahrá sa do LittleFS na ESP8266)
│   ├── index.html         # štruktúra stránky
│   ├── style.css          # vizuálny štýl a responzivita
│   ├── device.js          # model zariadenia, simulácia, validácia, JSON príkazy
│   ├── chart.js           # pomocné funkcie pre graf (čistá logika)
│   └── app.js             # prepojenie rozhrania s modelom zariadenia
├── tests/                 # automatizované testy
│   ├── device.test.js
│   └── chart.test.js
├── scripts/               # pomocné skripty pre Makefile
│   ├── serve.js           # lokálny webový server
│   ├── check.js           # kontrola zdrojového kódu
│   └── build.js           # príprava dist/
├── docs/                  # snímky obrazovky pre README
├── .github/workflows/ci.yml   # GitHub Actions
├── Makefile
├── package.json
├── .gitignore
└── README.md
```

Súbory sú úmyselne bez podadresárov, aby sa jednoducho nahrali do LittleFS.

## 5. Inštalácia potrebných nástrojov

Potrebné sú **Git**, **GNU Make** a **Node.js 18 alebo novší**. Žiadne npm balíčky sa neinštalujú.

**macOS**

```bash
xcode-select --install          # Git a Make
brew install node               # Node.js (Homebrew: https://brew.sh)
```

**Linux (Debian / Ubuntu)**

```bash
sudo apt install git make nodejs
```

**Windows** – odporúčané WSL (Ubuntu) a postup ako pri Linuxe.

Kontrola: `git --version`, `make --version`, `node --version`.

## 6. Lokálne spustenie

```bash
git clone https://github.com/AlessioPedruchi/aquacontrol.git
cd aquacontrol
make run
```

Potom otvorte <http://localhost:8000>. Iný port: `make run PORT=3000`.
Pre rýchlejšiu ukážku simulácie: <http://localhost:8000/?interval=500> (krok v ms, 100 – 10000).

## 7. Príkazy Makefile

| Príkaz | Funkcia |
| --- | --- |
| `make help` | zobrazí dostupné príkazy |
| `make run` | spustí lokálny webový server pre adresár `data/` |
| `make check` | skontroluje syntax všetkých `.js` súborov (`node --check`), odkazy v `index.html`, existenciu všetkých id, ktoré používa `app.js`, zhodu spínačov s modelom a veľkosť `data/` (limit 300 kB) |
| `make test` | spustí automatizované testy |
| `make build` | skopíruje `data/` do `dist/` a vytvorí `dist/build-info.json` |
| `make clean` | odstráni `dist/` |

Všetky ciele sú označené ako `.PHONY`. Adresár `dist/` je v `.gitignore`.

## 8. Automatizované testovanie a CI

**Testy** (`make test`, 22 testov) bežia bez dosky ESP8266 a bez zásahu používateľa. Overujú:

- zmenu stavu spínačov a ich nezávislosť,
- nastavenie hodnôt a **neplatné vstupy** (text, prázdne hodnoty, `NaN`, `Infinity`, `true`, `{}` …),
- hraničné hodnoty rozsahov (20/30 °C, 0/100 %),
- príkazy a stav vo formáte **JSON** (vrátane chybného JSON),
- **nedostupné zariadenie** (stav sa nevráti, príkazy sa odmietnu),
- simuláciu senzorov (ohrev, chladnutie, pH, hladina, medze hodnôt), upozornenia,
- pomocné funkcie grafu.

**CI** (`.github/workflows/ci.yml`) sa spúšťa pri každom `push` a `pull_request`. Postup: checkout kódu → inštalácia Node.js 20 → `make check` → `make test` → `make build` → nahratie `dist/` ako artefaktu. Ak ktorýkoľvek krok zlyhá, celý workflow skončí neúspešne.

## 9. Návrh prepojenia s ESP8266

Rozhranie je pripravené na výmenu simulovaného zariadenia za skutočné. Model `AquariumDevice` už pracuje s rovnakým JSON stavom a JSON príkazmi, aké bude používať REST API na doske.

**Hardvér**

| Veličina | Súčiastka | Pripojenie |
| --- | --- | --- |
| Teplota | DS18B20 | GPIO (1-Wire) |
| pH | analógový pH modul | A0 (cez delič napätia na 0 – 1 V) |
| Hladina | ultrazvukový HC-SR04 / plavákový snímač | GPIO |
| Ohrev, filter, svetlo | 3× relé modul, svetlo cez PWM + MOSFET | GPIO |

**REST API na doske**

| Metóda | Cesta | Popis |
| --- | --- | --- |
| `GET` | `/api/state` | vráti JSON stav (rovnaký ako na paneli „Stav zariadenia“) |
| `POST` | `/api/command` | prijme JSON príkaz, napr. `{"command":"setSwitch","name":"heater","value":true}` |
| `GET` | `/` | statické súbory z LittleFS (obsah `data/`) |

**Zmena v `app.js`** – namiesto volaní `device.readState()` a `device.toggle()` sa použije:

```js
const state = await (await fetch('/api/state')).json();
await fetch('/api/command', { method: 'POST', body: JSON.stringify(cmd) });
```

Chybu spojenia (`fetch` zlyhá) rozhranie spracuje rovnako ako dnešný stav Offline.

**Firmvér (PlatformIO)** – knižnice `ESP8266WebServer`, `LittleFS`, `ArduinoJson`. Validáciu rozsahov treba zopakovať aj vo firmvéri (nikdy sa nespoliehať iba na prehliadač).

```ini
; platformio.ini
[env:nodemcuv2]
platform = espressif8266
board = nodemcuv2
framework = arduino
board_build.filesystem = littlefs
lib_deps = bblanchon/ArduinoJson
```

**Nahratie webových súborov:** `make build`, obsah `dist/` skopírovať do `data/` PlatformIO projektu a spustiť `pio run -t uploadfs`.

## 10. Git a vetvenie

- `main` – stabilná verzia, `develop` – integračná vetva
- `feature/device-logic`, `feature/web-ui`, `feature/automation`, `docs/readme` – vývoj po častiach, zlučované do `develop` (`--no-ff`)
- Commity majú výstižné anglické popisy a zachytávajú postupný vývoj.

## Licencia

MIT
