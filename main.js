/*
 * Atol (studio SZykAI) — proces główny (Electron)
 * ------------------------------------------------------------------
 * Jedna aplikacja, dwie części:
 *  - WYSPA: przezroczyste okno na górze ekranu (zawsze na wierzchu, bez paska zadań, klikalne tylko
 *    w obrębie pastylki). Startuje od razu, także z autostartem Windows.
 *  - USTAWIENIA: zwykłe okno konfiguracji. Otwiera się przy ręcznym uruchomieniu (skrót), przy próbie
 *    uruchomienia drugiej kopii i z menu w zasobniku.
 *
 * Tu są też: zasobnik, autostart, zapis ustawień, schowek na pliki, odczyt baterii / głośności / procesora,
 * monitor zdarzeń (powiadomienia), proces pomocnika (multimedia + wykrywanie pełnego ekranu)
 * i asystent SZkrO (lokalny model, lib/szkro/).
 */
const { app, BrowserWindow, Tray, Menu, ipcMain, screen, nativeImage, shell, globalShortcut, session,
  desktopCapturer, net, dialog } = require('electron');
const path = require('path');
const fs = require('fs');
const readline = require('readline');
const { spawn } = require('child_process');
const os = require('os');
const si = require('systeminformation');   // bateria i procesor
const loudness = require('loudness');       // głośność systemowa w Windows
const { utworzDetektor } = require('./lib/zdarzenia');
const U = require('./lib/ustawienia');
const { tlumacz } = require('./okna/jezyk');
const KONF = require('./lib/konfigurator');
const S = require('./lib/schowek');
const MARKA = require('./lib/marka');
const AKT = require('./lib/aktualizacje');
const STABILNA = require('./lib/stabilna');
const OFERTA = require('./lib/oferta');
const { utworzFiltrGrania } = require('./lib/granie');
const { utworzFiltrPozycji, moznaPrzewinac } = require('./lib/przewijanie');
const { utworzTeksty } = require('./lib/tekst');
const MINUTNIK = require('./lib/minutnik');
const EKRAN = require('./lib/ekran');
const OKLADKI = require('./lib/okladki');
const SZKRO_SILNIK = require('./lib/szkro/silnik');
const SZKRO_ASYSTENT = require('./lib/szkro/asystent');
const SZKRO_PAMIEC = require('./lib/szkro/pamiec');
const SZKRO_KOMPUTER = require('./lib/szkro/komputer');
const SZKRO_MOWA = require('./lib/szkro/mowa');
const SZKRO_KLAWISZE = require('./lib/szkro/klawisze');
const SZKRO_STRAZNIK = require('./lib/szkro/straznik');
const SZKRO_INTERNET = require('./lib/szkro/internet');
const SZKRO_POBIERANIE = require('./lib/szkro/pobieranie');

// ---------- stałe ----------
const SZEROKOSC_OKNA_WYSPY = 680;   // okno jest stałe i większe niż pastylka — zmienia się tylko pastylka (CSS)
const WYSOKOSC_OKNA_WYSPY = 520;    // przezroczysty obszar wokół pastylki przepuszcza kliknięcia
const BATERIA_CACHE_MS = 2000;      // si.battery() w Windows jest wolne
const MONITOR_CO_MS = 1000;         // co ile sprawdzamy baterię / głośność / procesor
const MEDIA_PAUZA_POKAZUJ_MS = 30000; // po pauzie wyspa jeszcze tyle pokazuje utwór (żeby dało się wznowić)
const CZAS_ANIMACJI_UKRYCIA_MS = 520; // tyle czeka proces główny, zanim naprawdę schowa okno po animacji
const AUTOSTART = { name: MARKA.AUTOSTART, args: ['--autostart'] };
const SKROT_SZKRO = 'Control+Shift+Space';
const DEBUG = !!process.env.WYSPA_DEBUG;

const dbg = (...a) => { if (DEBUG) console.log('[atol]', ...a); };

let oknoWyspa = null;
let oknoUstawien = null;
let oknoStart = null;               // konfigurator pierwszego uruchomienia
let tacka = null;
let wyspaRozwinieta = false;
let pelnyEkran = false;
let koniecAplikacji = false;

app.setAppUserModelId(MARKA.ID);
app.setName(MARKA.NAZWA);
// Folder danych zostaje stary (%APPDATA%\wyspa) — ustawienia z poprzednich wersji się zachowują.
// Musi być ustawiony przed blokadą jednej kopii, bo ona też korzysta z tego folderu.
// Wyjątek: gdy podano --user-data-dir (testy z osobnym profilem) — wtedy zostaje podany folder.
if (!app.commandLine.hasSwitch('user-data-dir')) {
  app.setPath('userData', path.join(app.getPath('appData'), MARKA.FOLDER_DANYCH));
}

const uruchomionoZAutostartu = process.argv.includes('--autostart');

// Tylko jedna kopia aplikacji naraz. Druga próba uruchomienia (np. skrót) otwiera ustawienia.
if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  // mały instalator SZkrO uruchamia Atola z --pobierz-szkro
  app.on('second-instance', (_e, argumenty) => (argumenty.includes('--pobierz-szkro') ? zPobieraniemSzkro() : otworzUstawienia()));
}

const ikonaSciezka = path.join(__dirname, 'build', 'icon.png');

const opcjeWeb = {
  preload: path.join(__dirname, 'preload.js'),
  contextIsolation: true,
  nodeIntegration: false,
  sandbox: true,
  spellcheck: false           // nie ma gdzie pisać dłuższych tekstów — bez słownika mniej pamięci
};

function zyje(okno) { return okno && !okno.isDestroyed(); }
function doWyspy(kanal, dane) { if (zyje(oknoWyspa)) oknoWyspa.webContents.send(kanal, dane); }
function doUstawien(kanal, dane) { if (zyje(oknoUstawien)) oknoUstawien.webContents.send(kanal, dane); }

/* ======================== ustawienia ======================== */

let ustawienia = U.domyslne();

function plikUstawien() { return path.join(app.getPath('userData'), 'ustawienia.json'); }

function wczytajUstawienia() {
  let tekst = '';               // pusty = plik jest, ale nie da się go odczytać
  try { tekst = fs.readFileSync(plikUstawien(), 'utf8'); }
  catch (e) { if (e.code === 'ENOENT') tekst = null; }
  ustawienia = KONF.wczytaj(tekst);      // brak pliku lub uszkodzony — domyślne
  if (!ustawienia.jezyk) ustawienia.jezyk = domyslnyJezyk(tekst === null);
}

/* ========================== język ========================== */

// wybór z instalatora; bez niego: nowa instalacja idzie za językiem Windows, dotychczasowi zostają przy polskim
function domyslnyJezyk(nowa) {
  if (app.isPackaged) {
    try {
      const w = require('child_process').execFileSync('reg', ['query', 'HKCU\\Software\\SZykAI\\Atol', '/v', 'Jezyk'], { encoding: 'utf8', windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] });
      if (/\b1045\b/.test(w)) return 'pl';
      if (/\b1033\b/.test(w)) return 'en';
    } catch (e) { /* brak wpisu */ }
  }
  return !nowa || app.getLocale().startsWith('pl') ? 'pl' : 'en';
}
const T = (s) => (ustawienia.jezyk === 'en' ? tlumacz(s) : s);

ipcMain.on('jezyk', (e) => { e.returnValue = ustawienia.jezyk; });

// zmiana języka: zapis, nowe menu w zasobniku i przeładowanie otwartych okien
function ustawJezyk(jezyk) {
  if ((jezyk !== 'pl' && jezyk !== 'en') || jezyk === ustawienia.jezyk) return;
  ustawienia.jezyk = jezyk;
  zapiszUstawienia();
  odswiezTacke();
  if (tacka) tacka.setToolTip(MARKA.NAZWA + T(' — kliknij, żeby otworzyć ustawienia'));
  setImmediate(() => {
    for (const okno of [oknoStart, oknoUstawien]) if (zyje(okno)) okno.webContents.reload();
    if (zyje(oknoWyspa)) resetujWyspe();
  });
}
ipcMain.on('panel:jezyk', (e, jezyk) => { if (zyje(oknoUstawien) && e.sender === oknoUstawien.webContents) ustawJezyk(jezyk); });
ipcMain.on('start:jezyk', (e, jezyk) => { if (zyje(oknoStart) && e.sender === oknoStart.webContents) ustawJezyk(jezyk); });

// Aktualizacje z GitHub Releases (tylko w zainstalowanej aplikacji; błędy sieci są ciche)
const aktualizator = AKT.utworz({
  app,
  dbg: (...a) => dbg(...a),
  czyWlaczone: () => !MARKA.BETA && ustawienia.aktualizacje !== false,   // beta nie aktualizuje się sama (latest.yml jest stabilny)
  naZmiane: () => { doUstawien('panel:stan', stanPanelu()); wyslijOferte(); }
});

// Powiadomienie "Aktualizacja gotowa" na wyspie. Pamięć zamkniętych wersji trzyma proces główny,
// więc "Później" działa także po resecie wyspy — do następnego uruchomienia aplikacji.
const pamiecOferty = OFERTA.pamiec();
// Druga propozycja na tej samej karcie: pliki SZkrO są na komputerze, a asystent nie jest podłączony.
let szkroNaPozniej = false;                 // „Później” — do następnego uruchomienia
function ofertaSzkro() {
  const tak = !szkroNaPozniej && ustawienia.konfiguracjaZrobiona && !ustawienia.moduly.szkro && !ustawienia.szkro.pytano &&
    SZKRO_SILNIK.saPliki(folderSzkro()) && !['pobieranie', 'sprawdzam', 'rozpakowuje'].includes(pobieranieSzkro.stan().etap);
  return tak ? { rodzaj: 'szkro' } : null;
}
function biezacaOferta() {
  return pamiecOferty.oferta(aktualizator.stan(), U.czyPokazac(ustawienia, 'aktualizacja')) || ofertaSzkro();
}
function wyslijOferte() { doWyspy('wyspa:aktualizacja', biezacaOferta()); }

function zapiszUstawienia() {
  // zapis przez plik tymczasowy: wyłączenie prądu w trakcie zapisu nie zostawi połówki pliku
  try {
    const plik = plikUstawien();
    fs.mkdirSync(path.dirname(plik), { recursive: true });
    fs.writeFileSync(plik + '.tmp', JSON.stringify(ustawienia, null, 2), 'utf8');
    fs.renameSync(plik + '.tmp', plik);
  } catch (e) { dbg('zapis ustawień:', e.message); }
}

// Wysyła aktualne ustawienia do obu okien i dostosowuje to, co działa w tle.
function zastosujUstawienia() {
  doWyspy('wyspa:ustawienia', ustawienia);
  doUstawien('panel:stan', stanPanelu());
  wykryjZdarzenia = utworzDetektor();      // po włączeniu modułu nie porównuj ze starym odczytem
  wyslijDoPomocnika('media ' + (ustawienia.moduly.muzyka ? 1 : 0));
  if (!ustawienia.moduly.muzyka) ustawMedia(null);
  odswiezTekst(true);                      // przełącznik tekstu: pobierz od razu albo wyczyść
  wyslijOferte();                          // przełącznik „Aktualizacja gotowa”
  odswiezSzkro();                          // skrót i klawisz; wyłączony moduł zamyka model
}

/* ===================== schowek na pliki ===================== */
// Pliki przeciągnięte na wyspę. Zapamiętujemy tylko ścieżki (lib/schowek.js) w osobnym pliku schowek.json.
// Do wyspy idzie lista z miniaturą (obrazki i PDF-y — podgląd, inne pliki — ikona z Windows)
// i informacją, czy plik dalej istnieje.

let schowek = [];
const miniatury = new Map();     // ścieżka → { mtime, url (data:), obraz (nativeImage do przeciągania) }

function plikSchowka() { return path.join(app.getPath('userData'), 'schowek.json'); }

function wczytajSchowek() {
  try { schowek = S.normalizuj(JSON.parse(fs.readFileSync(plikSchowka(), 'utf8'))); }
  catch (e) { schowek = []; }
}

function zapiszSchowek() {
  try {
    const plik = plikSchowka();
    fs.mkdirSync(path.dirname(plik), { recursive: true });
    fs.writeFileSync(plik + '.tmp', JSON.stringify({ wersja: 1, pliki: schowek }, null, 2), 'utf8');
    fs.renameSync(plik + '.tmp', plik);
  } catch (e) { dbg('zapis schowka:', e.message); }
}

async function miniatura(sciezka, st) {
  const m = miniatury.get(sciezka);
  if (m && m.mtime === st.mtimeMs) return m;
  let obraz = null;
  // folder: wyspa rysuje własną ikonę (Windows podaje dla folderów w Temp/OneDrive dziwne ikony dysków)
  if (st.isDirectory()) { const w = { mtime: st.mtimeMs, url: null, obraz: null }; miniatury.set(sciezka, w); return w; }
  if (st.isFile()) {
    try { obraz = await nativeImage.createThumbnailFromPath(sciezka, { width: 96, height: 96 }); }
    catch (e) { obraz = null; /* brak podglądu — weźmiemy ikonę */ }
  }
  if (!obraz || obraz.isEmpty()) {
    try { obraz = await app.getFileIcon(sciezka, { size: 'large' }); } catch (e) { obraz = null; }
  }
  const wynik = { mtime: st.mtimeMs, url: obraz && !obraz.isEmpty() ? obraz.toDataURL() : null, obraz };
  miniatury.set(sciezka, wynik);
  return wynik;
}

async function opisSchowka() {
  return Promise.all(schowek.map(async (p) => {
    let st = null;
    try { st = await fs.promises.stat(p.sciezka); } catch (e) { /* plik usunięty lub przeniesiony */ }
    const m = st ? await miniatura(p.sciezka, st) : null;
    return { sciezka: p.sciezka, nazwa: p.nazwa, istnieje: !!st, folder: !!(st && st.isDirectory()), ikona: m && m.url };
  }));
}

let numerSchowka = 0;
async function wyslijSchowek() {
  const nr = ++numerSchowka;
  const lista = await opisSchowka();
  if (nr === numerSchowka) doWyspy('wyspa:schowek', lista);    // starsza (wolniejsza) odpowiedź nie nadpisze nowszej
  for (const k of miniatury.keys()) if (!S.zawiera(schowek, k)) miniatury.delete(k);
}

/* ========================= autostart ========================= */
// Autostart działa tylko w zainstalowanej / spakowanej aplikacji. Przy `npm start` Windows zapisałby
// do autostartu "goły" electron.exe, który bez kodu wyspy pokazałby tylko okno powitalne Electrona.

function autostartDostepny() { return app.isPackaged; }

function czyAutostart() {
  if (!autostartDostepny()) return null;
  try {
    const s = app.getLoginItemSettings({ path: process.execPath, args: AUTOSTART.args });
    if (Array.isArray(s.launchItems)) {
      const nasz = s.launchItems.find((i) => i.name === AUTOSTART.name);
      if (nasz) return !!nasz.enabled;
    }
    return !!s.openAtLogin;
  } catch (e) { dbg('autostart odczyt:', e.message); return null; }
}

function ustawAutostart(wlacz) {
  if (!autostartDostepny()) return;
  try {
    app.setLoginItemSettings({ openAtLogin: !!wlacz, path: process.execPath, args: AUTOSTART.args, name: AUTOSTART.name });
  } catch (e) { dbg('autostart zapis:', e.message); }
}

// Wpisy autostartu ze starej nazwy ("Wyspa") wskazują na plik, którego po aktualizacji już nie ma.
// Usuwamy je, a jeśli były włączone — włączamy autostart pod nową nazwą.
// UWAGA: getLoginItemSettings pokazuje tylko wpisy dla podanej ścieżki programu — stary wpis wskazuje na
// Wyspa.exe (w tym samym folderze), więc pytamy właśnie o tę ścieżkę.
function przeniesStareAutostarty() {
  if (!autostartDostepny()) return;
  try {
    let byl = false;
    for (const nazwa of MARKA.STARE_AUTOSTARTY) {
      const staraSciezka = path.join(path.dirname(process.execPath), nazwa + '.exe');
      const s = app.getLoginItemSettings({ path: staraSciezka, args: AUTOSTART.args });
      const stare = (s.launchItems || []).filter((i) => i.name === nazwa);
      if (!stare.length && !s.openAtLogin) continue;
      if (stare.some((i) => i.enabled) || (!stare.length && s.openAtLogin)) byl = true;
      app.setLoginItemSettings({ openAtLogin: false, name: nazwa, path: staraSciezka, args: AUTOSTART.args });
      dbg('usunięto stary wpis autostartu:', nazwa);
    }
    if (byl) { ustawAutostart(true); dbg('autostart przeniesiony na nazwę', AUTOSTART.name); }
  } catch (e) { dbg('przenoszenie autostartu:', e.message); }
}

// Przy pierwszym uruchomieniu zainstalowanej aplikacji włączamy autostart (domyślnie: tak).
// Później już nie dotykamy — decyduje przełącznik w ustawieniach.
function autostartDomyslny() {
    if (!autostartDostepny() || ustawienia.autostartUstawiony) return;
  ustawAutostart(true);
  ustawienia.autostartUstawiony = true;
  zapiszUstawienia();
}

/* ========================= wyspa ========================= */

function polozenieWyspy() {
  // wyśrodkowana na górze głównego monitora
  const b = screen.getPrimaryDisplay().bounds;
  return {
    x: Math.round(b.x + (b.width - SZEROKOSC_OKNA_WYSPY) / 2),
    y: b.y,
    width: SZEROKOSC_OKNA_WYSPY,
    height: WYSOKOSC_OKNA_WYSPY
  };
}

function utworzOknoWyspy() {
  if (zyje(oknoWyspa)) return;
  wyspaRozwinieta = false;
  oknoWyspa = new BrowserWindow({
    ...polozenieWyspy(),
    transparent: true,       // przezroczyste tło
    frame: false,            // bez ramki
    alwaysOnTop: true,       // zawsze na wierzchu
    skipTaskbar: true,       // bez przycisku na pasku zadań
    resizable: false,
    movable: false,
    maximizable: false,
    minimizable: false,
    fullscreenable: false,
    hasShadow: false,
    focusable: false,        // nie kradnie fokusu (fokus bierze tylko na czas rozwinięcia)
    show: false,
    title: MARKA.NAZWA,
    backgroundColor: '#00000000',
    webPreferences: opcjeWeb
  });

  oknoWyspa.setAlwaysOnTop(true, 'screen-saver');
  // Domyślnie kliknięcia przechodzą przez okno. "forward" przekazuje ruch myszy do strony,
  // więc wie, kiedy kursor jest nad pastylką, i wtedy sama prosi o przechwytywanie kliknięć.
  oknoWyspa.setIgnoreMouseEvents(true, { forward: true });

  oknoWyspa.loadFile(path.join(__dirname, 'okna', 'wyspa.html'));
  oknoWyspa.once('ready-to-show', () => {
    if (!zyje(oknoWyspa)) return;
    doWyspy('wyspa:ustawienia', ustawienia);
    if (ostatniaMedia) doWyspy('wyspa:media', ostatniaMedia);
    if (wyspaSchowana()) return;                // pełny ekran: pokażemy po jego zakończeniu
    oknoWyspa.showInactive();
    doWyspy('wyspa:widocznosc', true);           // animacja wysunięcia
  });

  // Klik gdziekolwiek poza rozwiniętą wyspą: okno traci fokus → zwijamy.
  oknoWyspa.on('blur', () => { if (wyspaRozwinieta) doWyspy('wyspa:zwin'); });
  oknoWyspa.on('closed', () => { oknoWyspa = null; wyspaRozwinieta = false; ustawBudzikMinutnika(0); odswiezTacke(); doUstawien('panel:stan', stanPanelu()); });
}

// Minutnik liczy wyspa, ale gdy jest ukryta (pełny ekran), Chromium spowalnia jej timery — nawet do
// jednego na minutę. Dlatego proces główny pilnuje godziny końca i budzi ją punktualnie.
let tMinutnika = null;
let koniecMinutnika = 0;       // godzina końca chodzącego minutnika (0 = stoi) — pyta o to SZkrO
function ustawBudzikMinutnika(koniec) {
  koniecMinutnika = koniec;
  clearTimeout(tMinutnika);
  const za = koniec - Date.now();
  if (!(za > 0 && za <= (MINUTNIK.MAKS + 1) * 60000)) return;
  tMinutnika = setTimeout(() => doWyspy('wyspa:minutnik-tik'), za + 30);
}

let tUkrycia = null;
const ODDANIE_MS = 130;        // tyle gaśnie treść wyspy, zanim kształt przejmie ekran muzyki
const POKRYCIE_MS = 90;        // tyle dajemy drugiemu oknu na narysowanie się, zanim pierwsze zniknie
let ignorujPelnyDo = 0;

// Pełny ekran w innej aplikacji: wyspa płynnie znika (animacja w oknie), potem chowamy okno naprawdę,
// żeby nie wisiało nad grą. Po wyjściu z pełnego ekranu — pokazujemy i wysuwamy.
let zmaksymalizowane = false;      // okno na wierzchu jest zmaksymalizowane (pomocnik)
function ustawPelnyEkran(wartosc) {
  if (wartosc && Date.now() < ignorujPelnyDo) return;     // spóźniony odczyt naszego zamykanego ekranu muzyki
  if (pelnyEkran === wartosc) return;
  pelnyEkran = wartosc;
  dbg('pełny ekran:', wartosc);
  odswiezWidocznoscWyspy();
}

// Wyspa jest schowana, gdy coś działa na pełnym ekranie ALBO otwarty jest nasz ekran muzyki. (Pomocnik widzi
// ekran muzyki jako pełny ekran — dlatego o widoczności zawsze decydują oba warunki razem.)
function wyspaSchowana() { return pelnyEkran || ekranMuzyki.otwarty(); }

function odswiezWidocznoscWyspy() {
  odswiezPoziom();
  if (!zyje(oknoWyspa)) return;
  clearTimeout(tUkrycia);
  if (ekranMuzyki.otwarty()) {
    // Ekran muzyki przejmuje kształt wyspy: bez animacji chowania. Chwila zwłoki, aż nowe okno się narysuje.
    // Okna wyspy nie ukrywamy (jest niewidoczne i przepuszcza mysz), dzięki czemu wraca bez opóźnienia.
    tUkrycia = setTimeout(() => { if (ekranMuzyki.otwarty()) doWyspy('wyspa:ekran-etap', 'ukryj'); }, POKRYCIE_MS);
  } else if (wyspaSchowana()) {
    doWyspy('wyspa:widocznosc', false);
    tUkrycia = setTimeout(() => { if (zyje(oknoWyspa) && wyspaSchowana()) oknoWyspa.hide(); }, CZAS_ANIMACJI_UKRYCIA_MS);
  } else {
    if (!oknoWyspa.isVisible()) oknoWyspa.showInactive();
    oknoWyspa.setAlwaysOnTop(true, 'screen-saver');   // po grze system mógł zmienić kolejność okien
    doWyspy('wyspa:widocznosc', true);
  }
}

/* ===================== ekran muzyki ===================== */
// Cały ekran z okładką, sterowaniem i tekstem (lib/ekran.js, okna/ekran.*). Otwiera go klik w okładkę.
const ekranMuzyki = EKRAN.utworz({
  BrowserWindow, screen,
  opcje: { title: MARKA.NAZWA + ' — ekran muzyki'   /* przed wczytaniem ustawień */, icon: ikonaSciezka, webPreferences: opcjeWeb },
  strona: path.join(__dirname, 'okna', 'ekran.html'),
  // rozwinięta wyspa oddaje fokus PRZED pokazaniem ekranu (później mogłaby go ekranowi odebrać),
  // a jej treść gaśnie — zostaje czarny kształt, z którego wyrośnie ekran
  przedPokazaniem: () => {
    if (!zyje(oknoWyspa)) return null;
    wyspaRozwinieta = false;
    oknoWyspa.setFocusable(false);
    doWyspy('wyspa:ekran-etap', 'oddaj');
    return new Promise((dalej) => setTimeout(dalej, ODDANIE_MS));
  },
  // ekran skurczył się do kształtu wyspy: wyspa pojawia się dokładnie pod nim (zanim okno ekranu zniknie)
  przedZnikniecem: () => {
    pelnyEkran = false;                                   // „pełny ekran” widziany przez pomocnika to był nasz
    ignorujPelnyDo = Date.now() + 800;
    clearTimeout(tUkrycia);
    if (!zyje(oknoWyspa)) return;
    if (!oknoWyspa.isVisible()) oknoWyspa.showInactive();
    oknoWyspa.setAlwaysOnTop(true, 'screen-saver');
    doWyspy('wyspa:ekran-etap', 'wroc');
    odswiezPoziom();
  },
  pokrycie: POKRYCIE_MS,
  naZmiane: () => odswiezWidocznoscWyspy(),
  dbg: (...a) => dbg(...a)
});

ipcMain.on('wyspa:ekran', (e, ksztalt) => {
  if (zyje(oknoWyspa) && e.sender === oknoWyspa.webContents) ekranMuzyki.otworz(ksztalt);
});

ipcMain.handle('ekran:start', async () => {
  const glosnosc = zPomocnika.glosnosc !== undefined ? zPomocnika.glosnosc : await odczytajGlosnosc();
  odswiezOstraOkladke();             // bez czekania — ekran otwiera się od razu, ostry obrazek dojdzie
  return { media: ostatniaMedia, tekst: ostatniTekst, glosnosc, ksztalt: ekranMuzyki.ksztalt() };
});

ipcMain.handle('ekran:pokaz', (e) => ekranMuzyki.nadawca(e.sender) && ekranMuzyki.pokaz());

ipcMain.on('ekran:zamknij', (e) => { if (ekranMuzyki.nadawca(e.sender)) ekranMuzyki.wroc(); });

// Suwak głośności: przez pomocnika (natychmiast), a gdy go nie ma — przez zapasową bibliotekę.
ipcMain.on('ekran:glosnosc', (e, wartosc) => {
  if (!ekranMuzyki.nadawca(e.sender) || !Number.isFinite(wartosc)) return;
  const poziom = Math.round(Math.max(0, Math.min(100, wartosc)));
  if (pomocnik && !systemNiedostepny) { wyslijDoPomocnika('glosnosc ' + poziom); return; }
  loudness.setVolume(poziom)
    .then(() => (poziom > 0 ? loudness.setMuted(false) : null))
    .catch((blad) => dbg('ustawianie głośności:', blad.message));
});

function uruchomWyspe() {
  if (zyje(oknoWyspa)) return;
  utworzOknoWyspy();
  uruchomMonitor();
  // pomocnik startuje chwilę po wyspie — jego start (PowerShell + multimedia) nie nakłada się na start okna
  clearTimeout(tStartuPomocnika);
  tStartuPomocnika = setTimeout(uruchomPomocnika, 900);
  odswiezTacke();
  doUstawien('panel:stan', stanPanelu());
  odswiezSzkro();
}

// Wyłączenie: animacja schowania, potem zamknięcie okna i zatrzymanie pracy w tle.
// Aplikacja dalej działa (zasobnik, ustawienia), więc wyspę można włączyć ponownie.
function wylaczWyspe(potem) {
  ekranMuzyki.zamknij(true);
  silnikSzkro.zatrzymaj();
  mowaSzkro.zatrzymaj();
  straznikKlawisza.zatrzymaj();
  zatrzymajMonitor();
  zatrzymajPomocnika();
  const okno = oknoWyspa;
  if (!zyje(okno)) { if (potem) potem(); return; }
  doWyspy('wyspa:widocznosc', false);
  setTimeout(() => {
    if (zyje(okno)) okno.destroy();
    if (potem) potem();
  }, okno.isVisible() ? CZAS_ANIMACJI_UKRYCIA_MS : 0);
}

// Reset: gdy coś się zawiesi — zamykamy wyspę i pomocnika, i uruchamiamy wszystko od nowa.
function resetujWyspe() {
  dbg('reset wyspy');
  wylaczWyspe(() => setTimeout(uruchomWyspe, 150));
}

// Gdy zmieni się układ monitorów lub rozdzielczość — ustaw wyspę ponownie
function pilnujPolozenia() {
  const przesun = () => { if (zyje(oknoWyspa)) oknoWyspa.setBounds(polozenieWyspy()); ekranMuzyki.dopasuj(); };
  screen.on('display-metrics-changed', przesun);
  screen.on('display-added', przesun);
  screen.on('display-removed', przesun);
}

/* ===================== okno ustawień ===================== */

// samouczek === true tylko po „Zacznij” w konfiguratorze
function otworzUstawienia(samouczek, sekcja) {
  // dopóki trwa konfigurator, zasobnik i drugie uruchomienie pokazują właśnie jego
  if (zyje(oknoStart)) {
    if (oknoStart.isMinimized()) oknoStart.restore();
    oknoStart.show();
    oknoStart.focus();
    return;
  }
  if (zyje(oknoUstawien)) {
    if (oknoUstawien.isMinimized()) oknoUstawien.restore();
    oknoUstawien.show();
    oknoUstawien.focus();
    if (sekcja) doUstawien('panel:sekcja', sekcja);
    return;
  }
  oknoUstawien = new BrowserWindow({
    width: 860,                // menu boczne + treść sekcji
    height: 620,
    minWidth: 720,
    minHeight: 520,
    show: false,
    title: MARKA.NAZWA,
    icon: ikonaSciezka,
    backgroundColor: '#0b0b10',
    autoHideMenuBar: true,
    maximizable: false,
    fullscreenable: false,
    // ciemny pasek tytułu: rysujemy go sami, systemowe przyciski (—, ✕) zostają
    titleBarStyle: 'hidden',
    titleBarOverlay: { color: '#101016', symbolColor: '#c9c9d6', height: 44 },
    webPreferences: opcjeWeb
  });
  const query = { ...(samouczek === true ? { samouczek: '1' } : {}), ...(sekcja ? { sekcja } : {}) };
  oknoUstawien.loadFile(path.join(__dirname, 'okna', 'ustawienia.html'), { query });
  oknoUstawien.once('ready-to-show', () => { oknoUstawien.show(); oknoUstawien.focus(); });
  // zamknięcie ustawień nie kończy aplikacji — wyspa działa dalej w tle
  oknoUstawien.on('closed', () => {
    oknoUstawien = null;
    if (lapanieKlawisza) { lapanieKlawisza = false; odswiezSzkro(); }
  });
}

/* ============== konfigurator pierwszego uruchomienia ============== */

function otworzKonfigurator() {
  oknoStart = new BrowserWindow({
    width: 720,
    height: 580,
    show: false,
    title: MARKA.NAZWA,
    icon: ikonaSciezka,
    backgroundColor: '#07070a',
    autoHideMenuBar: true,
    resizable: false,
    maximizable: false,
    fullscreenable: false,
    titleBarStyle: 'hidden',
    titleBarOverlay: { color: '#07070a', symbolColor: '#c9c9d6', height: 44 },
    webPreferences: { ...opcjeWeb, preload: path.join(__dirname, 'okna', 'start-preload.js') }
  });
  oknoStart.loadFile(path.join(__dirname, 'okna', 'start.html'));
  oknoStart.once('ready-to-show', () => { oknoStart.show(); oknoStart.focus(); });
  // zamknięcie okna = konfiguracja ukończona; „Zakończ” w zasobniku w trakcie — pokaże się następnym razem
  oknoStart.on('closed', () => {
    oknoStart = null;
    if (koniecAplikacji) return;
    ustawienia.konfiguracjaZrobiona = true;
    zapiszUstawienia();
  });
}

function stanStartu() {
  return {
    styl: ustawienia.wyglad.styl,
    moduly: ustawienia.moduly,
    przelaczniki: KONF.MODULY,
    szkroPliki: SZKRO_SILNIK.saPliki(folderSzkro()),
    pobieranie: pobieranieSzkro.stan(),
    internet: ustawienia.szkro.internet === true
  };
}

// IPC tylko z okna konfiguratora; każda odpowiedź to aktualny stan
function zeStartu(kanal, akcja) {
  ipcMain.handle(kanal, (e, ...a) => {
    if (!zyje(oknoStart) || e.sender !== oknoStart.webContents) return null;
    akcja(...a);
    return stanStartu();
  });
}
zeStartu('start:stan', () => {});
zeStartu('start:styl', (styl) => ustawStyl(styl));
zeStartu('start:modul', (klucz, wartosc) => { if (KONF.MODULY.includes(klucz)) ustawModul(klucz, wartosc); });
zeStartu('start:internet', (wartosc) => {
  if (typeof wartosc !== 'boolean') return;
  ustawienia.szkro.internet = wartosc;
  zapiszUstawienia();
  zastosujUstawienia();
});
zeStartu('start:szkro', () => { if (SZKRO_SILNIK.saPliki(folderSzkro())) ustawModul('szkro', true); });
zeStartu('start:pobierz', () => { pobierzSzkro(); });
zeStartu('start:zakoncz', (zacznij) => {
  if (zacznij === true) oknoStart.once('closed', () => { if (!koniecAplikacji) otworzUstawienia(true); });
  setImmediate(() => { if (zyje(oknoStart)) oknoStart.close(); });   // najpierw odpowiedź, potem zamknięcie
});

function stanPanelu() {
  return {
    aktualizacja: Object.assign({ dostepna: aktualizator.dostepne() }, aktualizator.stan()),
    ustawienia,
    autostart: czyAutostart(),                 // null = niedostępny (uruchomiono z kodu, nie z instalacji)
    wyspaDziala: zyje(oknoWyspa),
    klawiszBlad: straznikKlawisza.blad(),
    szkroPobieranie: pobieranieSzkro.stan(),
    szkroPliki: SZKRO_SILNIK.saPliki(folderSzkro()),
    wersja: app.getVersion(),
    nazwa: MARKA.NAZWA,
    beta: MARKA.BETA,
    studio: MARKA.STUDIO
  };
}

/* ===================== ikona w zasobniku ===================== */

function odswiezTacke() {
  if (!tacka) return;
  const dziala = zyje(oknoWyspa);
  tacka.setContextMenu(Menu.buildFromTemplate([
    { label: T('Ustawienia'), click: otworzUstawienia },
    { type: 'separator' },
    dziala
      ? { label: T('Wyłącz wyspę'), click: () => wylaczWyspe() }
      : { label: T('Uruchom wyspę'), click: uruchomWyspe },
    { label: T('Resetuj wyspę'), click: resetujWyspe },
    { type: 'separator' },
    { label: T('Zakończ'), click: () => app.quit() }
  ]));
}

function utworzTacke() {
  if (tacka) return;
  // osobna ikona 32×32 (build/generuj-ikone.js) — ostra także przy skalowaniu ekranu 200%
  let ikona = nativeImage.createFromPath(path.join(__dirname, 'build', 'tray.png'));
  if (ikona.isEmpty()) ikona = nativeImage.createFromPath(ikonaSciezka).resize({ width: 16, height: 16 });
  tacka = new Tray(ikona);
  tacka.setToolTip(MARKA.NAZWA + T(' — kliknij, żeby otworzyć ustawienia'));
  tacka.on('click', otworzUstawienia);       // lewy klik w ikonę = ustawienia
  odswiezTacke();
}

/* ====================== odczyt danych ====================== */
// Każda funkcja zwraca null, gdy danych nie da się odczytać — wyspa pokaże wtedy "brak danych".

let cacheBaterii = { czas: 0, wartosc: null };

async function odczytajBaterie() {
  if (Date.now() - cacheBaterii.czas < BATERIA_CACHE_MS) return cacheBaterii.wartosc;
  let wartosc = null;
  try {
    const b = await si.battery();
    if (b && b.hasBattery && typeof b.percent === 'number') {
      wartosc = { procent: Math.round(b.percent), laduje: !!b.isCharging };
    }
  } catch (e) { dbg('bateria:', e.message); }
  cacheBaterii = { czas: Date.now(), wartosc };
  return wartosc;
}

async function odczytajProcesor() {
  try {
    const c = await si.currentLoad();
    return typeof c.currentLoad === 'number' ? Math.round(c.currentLoad) : null;
  } catch (e) { dbg('procesor:', e.message); return null; }
}

async function odczytajGlosnosc() {
  try {
    const [poziom, wyciszony] = await Promise.all([loudness.getVolume(), loudness.getMuted()]);
    return typeof poziom === 'number' ? { poziom: Math.round(poziom), wyciszony: !!wyciszony } : null;
  } catch (e) { dbg('głośność:', e.message); return null; }
}

/* ================= monitor: dane + zdarzenia ================= */
// Baterię i głośność dostarcza POMOCNIK (co 0,1 s, tylko zmiany) — wtedy zdarzenie sprawdzamy od razu.
// Pętla co 1 s czyta procesor (tylko przy rozwiniętej wyspie) i — jako zapas, gdy pomocnik nie działa —
// baterię i głośność starymi, wolniejszymi bibliotekami.
// Baterię / głośność czytamy, gdy potrzebuje ich moduł ALBO powiadomienie (powiadomienia są niezależne od modułów).

let ostatnieDane = {};
let monitorTimer = null;
let monitorDziala = false;
let wykryjZdarzenia = utworzDetektor();
let zPomocnika = { bateria: undefined, glosnosc: undefined };   // undefined = pomocnik jeszcze nie przysłał

// Nowy odczyt baterii / głośności: odśwież kafelki i sprawdź, czy zaszło zdarzenie (powiadomienie)
function nowyOdczyt(bateria, glosnosc) {
  ostatnieDane = { ...ostatnieDane, bateria, glosnosc };
  doWyspy('wyspa:dane', ostatnieDane);
  const odczyt = {
    bateria: U.potrzebaBaterii(ustawienia) ? bateria || null : null,
    glosnosc: U.potrzebaGlosnosci(ustawienia) ? glosnosc || null : null
  };
  for (const z of wykryjZdarzenia(odczyt)) {
    if (!U.czyPokazac(ustawienia, z.typ)) continue;
    if (z.typ === 'glosnosc' && ekranMuzyki.otwarty()) continue;     // ekran muzyki ma własny suwak
    dbg('zdarzenie:', JSON.stringify(z));
    doWyspy('wyspa:powiadomienie', z);
  }
}

async function krokMonitora() {
  const m = ustawienia.moduly;
  // Zapasowe (wolne, ciężkie) odczyty TYLKO gdy pomocnik naprawdę nie działa — nie w czasie jego startu.
  // (si.battery() w Windows uruchamia PowerShella z WMI, loudness — osobny program; co sekundę to było odczuwalne.)
  const zapas = (pole) => zPomocnika[pole] === undefined && zapasDozwolony();
  const [bateria, glosnosc, procesor] = await Promise.all([
    !U.potrzebaBaterii(ustawienia) ? Promise.resolve(undefined)
      : zPomocnika.bateria !== undefined ? Promise.resolve(zPomocnika.bateria)
      : zapas('bateria') ? odczytajBaterie() : Promise.resolve(ostatnieDane.bateria),
    !U.potrzebaGlosnosci(ustawienia) ? Promise.resolve(undefined)
      : zPomocnika.glosnosc !== undefined ? Promise.resolve(zPomocnika.glosnosc)
      : zapas('glosnosc') ? odczytajGlosnosc() : Promise.resolve(ostatnieDane.glosnosc),
    m.procesor && wyspaRozwinieta ? odczytajProcesor() : Promise.resolve(ostatnieDane.procesor)
  ]);
  ostatnieDane.procesor = procesor;
  nowyOdczyt(bateria, glosnosc);
}

function uruchomMonitor() {
  if (monitorDziala) return;
  monitorDziala = true;
  const petla = async () => {
    if (!monitorDziala) return;
    try { await krokMonitora(); } catch (e) { dbg('monitor:', e.message); }
    if (monitorDziala) monitorTimer = setTimeout(petla, MONITOR_CO_MS);
  };
  petla();
}

function zatrzymajMonitor() {
  monitorDziala = false;
  clearTimeout(monitorTimer);
}

/* ========= pomocnik: multimedia (GSMTC) + pełny ekran ========= */
// Długo żyjący proces PowerShell (skrypty/pomocnik.ps1). Wypisuje linie JSON na stdout,
// komendy (pauza, następny, poprzedni, przewinięcie, włącz/wyłącz multimedia) dostaje na stdin.

let pomocnik = null;
let pomocnikRestarty = 0;
let pomocnikStop = false;
let tStartuPomocnika = null;
let pomocnikCzasStartu = 0;
let systemNiedostepny = false;

// Czy wolno użyć zapasowych odczytów: pomocnik wyłączony (testy), nie umie czytać systemu, padł na stałe
// albo działa już 8 s i dalej nic nie przysłał.
function zapasDozwolony() {
  if (process.env.WYSPA_BEZ_POMOCNIKA || systemNiedostepny || pomocnikRestarty > 5) return true;
  return !!pomocnik && pomocnikCzasStartu > 0 && Date.now() - pomocnikCzasStartu > 8000;
}
let mediaNiedostepne = false;
let ostatnioGralo = 0;
let ostatniaMedia = null;          // ostatni stan wysłany do wyspy (null = nic nie gra)
let ostatniaOkladka = null;        // okładka przychodzi raz na utwór — pamiętamy ją (np. dla resetu wyspy)
const filtrGrania = utworzFiltrGrania();   // odsiewa chwilowe, nieaktualne „gra / pauza” z systemu
const filtrPozycji = utworzFiltrPozycji(); // po przewinięciu odsiewa jeszcze starą pozycję z systemu
let czasMedii = 0;                 // kiedy przyszła ostatniaMedia (do wyliczenia bieżącej pozycji)
let mediaSystemu = null;           // utwór w systemie, także wstrzymany tak długo, że wyspa już go schowała

function sciezkaSkryptu(nazwa) {
  // PowerShell nie odczyta pliku z archiwum asar, więc skrypty są "rozpakowane" obok
  return path.join(__dirname, 'skrypty', nazwa).replace(`app.asar${path.sep}`, `app.asar.unpacked${path.sep}`);
}

function ustawMedia(stan) {
  ostatniaMedia = stan;
  czasMedii = Date.now();
  doWyspy('wyspa:media', stan);
  ekranMuzyki.wyslij('ekran:media', stan);
  odswiezPoziom();
  odswiezTekst();
  odswiezOstraOkladke();
}

// Ostra okładka (lib/okladki.js, wyszukiwarka iTunes) — pytamy tylko, gdy istnieje okno ekranu muzyki.
const okladki = OKLADKI.utworz({ fetch: (adres, opcje) => fetch(adres, opcje), dbg: (...a) => dbg(...a) });

async function odswiezOstraOkladke() {
  const m = ostatniaMedia;
  if (!m || !m.klucz || !ekranMuzyki.okno()) return;
  const url = await okladki.znajdz(m.klucz, m.tytul, m.wykonawca);
  if (url && ostatniaMedia && ostatniaMedia.klucz === m.klucz) ekranMuzyki.wyslij('ekran:okladka', { klucz: m.klucz, url });
}

// Poziom dźwięku dla słupków pomocnik czyta i wysyła (~15 razy/s) tylko wtedy, gdy słupki są widoczne i coś gra.
let poziomWlaczony = false;        // ostatnio wysłane do pomocnika (nowy pomocnik startuje z wyłączonym)

function odswiezPoziom() {
  const potrzebny = !!(pomocnik && zyje(oknoWyspa) && !wyspaSchowana() && ustawienia.moduly.muzyka
    && ostatniaMedia && ostatniaMedia.gra);
  if (potrzebny === poziomWlaczony) return;
  poziomWlaczony = potrzebny;
  dbg('poziom dźwięku:', potrzebny);
  wyslijDoPomocnika('poziom ' + (potrzebny ? 1 : 0));
}

/* ----- tekst piosenki (lib/tekst.js, lrclib.net) — tylko przy włączonych modułach „muzyka” i „tekst” ----- */
const OPOZNIENIE_TEKSTU_MS = 800;   // przy szybkim przeskakiwaniu utworów nie pytamy o każdy
const teksty = utworzTeksty({ fetch: (adres, opcje) => fetch(adres, opcje), dbg: (...a) => dbg(...a) });
let ostatniTekst = null;            // stan wysłany do wyspy: null | { klucz, szukam } | { klucz, synchroniczny, linie }
let zapytanieTekstu = null;         // { klucz, dlugosc } — utwór, którego tekst pobieramy albo już pobraliśmy
let tTekstu = null;

function ustawTekst(t) {
  ostatniTekst = t;
  doWyspy('wyspa:tekst', t);
  ekranMuzyki.wyslij('ekran:tekst', t);
}

function odswiezTekst(odRazu) {
  const m = ostatniaMedia;
  if (!m || !ustawienia.moduly.tekst || !ustawienia.moduly.muzyka) {
    clearTimeout(tTekstu);
    zapytanieTekstu = null;
    if (ostatniTekst) ustawTekst(null);
    return;
  }
  const nowyUtwor = !zapytanieTekstu || zapytanieTekstu.klucz !== m.klucz;
  // ten sam utwór: pytamy ponownie tylko, gdy odtwarzacz dopiero teraz podał (inną) długość
  if (!nowyUtwor && !(m.dlugosc > 0 && Math.abs(m.dlugosc - zapytanieTekstu.dlugosc) > 3)) return;
  const z = { klucz: m.klucz, dlugosc: m.dlugosc };
  zapytanieTekstu = z;
  clearTimeout(tTekstu);
  if (nowyUtwor) ustawTekst({ klucz: z.klucz, szukam: true });
  tTekstu = setTimeout(async () => {
    if (zapytanieTekstu !== z || !ostatniaMedia) return;
    z.dlugosc = ostatniaMedia.dlugosc;
    const wynik = await teksty.pobierz(ostatniaMedia).catch((e) => { dbg('tekst:', e.message); return null; });
    if (zapytanieTekstu !== z) return;          // spóźniona odpowiedź: inny utwór albo wyłączony moduł
    ustawTekst(wynik ? { klucz: z.klucz, ...wynik } : null);
  }, odRazu ? 0 : OPOZNIENIE_TEKSTU_MS);
}

function przetworzMedia(s) {
  if (!ustawienia.moduly.muzyka) return;
  if (s.okladkaBlad) dbg('okładka:', s.okladkaBlad);
  if (!s.aktywna) { mediaSystemu = null; filtrGrania.wyczysc(); filtrPozycji.wyczysc(); if (ostatniaMedia) ustawMedia(null); return; }

  const gra = filtrGrania.odczyt(s.klucz, !!s.gra, Date.now());
  if (gra) ostatnioGralo = Date.now();
  // pokazujemy, gdy gra; po pauzie jeszcze przez chwilę (żeby dało się wznowić z wyspy);
  // na otwartym ekranie muzyki wstrzymany utwór zostaje bez limitu czasu
  const pokazuj = gra || ekranMuzyki.otwarty() || (Date.now() - ostatnioGralo < MEDIA_PAUZA_POKAZUJ_MS);
  mediaSystemu = {
    klucz: s.klucz, gra, dlugosc: s.dlugosc || 0, pozycja: s.pozycja || 0,
    poprzedni: !!s.poprzedni, nastepny: !!s.nastepny, przewijanie: !!s.przewijanie
  };
  if (!pokazuj) { if (ostatniaMedia) ustawMedia(null); return; }

  if (!ostatniaMedia || ostatniaMedia.klucz !== s.klucz) ostatniaOkladka = null;
  if (s.okladka) ostatniaOkladka = s.okladka;

  ustawMedia({
    klucz: s.klucz, gra, tytul: s.tytul || '', wykonawca: s.wykonawca || '', album: s.album || '',
    zrodlo: s.zrodlo || '', dlugosc: s.dlugosc || 0,
    pozycja: filtrPozycji.odczyt(s.klucz, s.pozycja || 0, gra, s.dlugosc || 0, Date.now()),
    poprzedni: !!s.poprzedni, nastepny: !!s.nastepny, przewijanie: !!s.przewijanie,
    okladka: ostatniaOkladka || undefined
  });
}

function przetworzLiniePomocnika(linia) {
  let s;
  try { s = JSON.parse(linia); } catch (e) { return; }
  switch (s.typ) {
    case 'media': przetworzMedia(s); break;
    case 'pelny': ustawPelnyEkran(!!s.wartosc); break;
    case 'zmaks': zmaksymalizowane = !!s.wartosc; doWyspy('wyspa:zmaks', zmaksymalizowane); break;
    case 'poziom': if (!pelnyEkran) doWyspy('wyspa:poziom', s.p / 10000); break;
    case 'glosnosc':
      zPomocnika.glosnosc = s.brak ? null : { poziom: s.poziom, wyciszony: !!s.wyciszony };
      ekranMuzyki.wyslij('ekran:glosnosc-stan', zPomocnika.glosnosc);
      if (U.potrzebaGlosnosci(ustawienia)) nowyOdczyt(ostatnieDane.bateria, zPomocnika.glosnosc);
      break;
    case 'zasilanie':
      // "laduje" = ładowarka podłączona (to dokładnie moment, w którym użytkownik wpina / wypina kabel)
      zPomocnika.bateria = s.bateria ? { procent: s.procent, laduje: !!s.ladowarka } : null;
      if (U.potrzebaBaterii(ustawienia)) nowyOdczyt(zPomocnika.bateria, ostatnieDane.glosnosc);
      break;
    case 'system-niedostepny':
      systemNiedostepny = true;
      dbg('głośność/zasilanie z pomocnika niedostępne:', s.powod);
      break;
    case 'media-niedostepne':
      mediaNiedostepne = true;
      dbg('multimedia niedostępne:', s.powod);
      ustawMedia(null);
      break;
  }
}

function wyslijDoPomocnika(komenda) {
  if (!pomocnik) return;
  try { pomocnik.stdin.write(komenda + '\n'); } catch (e) { dbg('komenda:', e.message); }
}

function uruchomPomocnika() {
  if (pomocnik || koniecAplikacji) return;
  if (process.env.WYSPA_BEZ_POMOCNIKA) return;   // tylko do testów: wyłącza prawdziwy odczyt systemu
  pomocnikStop = false;
  let proces;
  try {
    proces = spawn('powershell.exe',
      ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', sciezkaSkryptu('pomocnik.ps1')],
      { windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] });
  } catch (e) {
    dbg('nie można uruchomić PowerShella:', e.message);
    return;
  }
  pomocnik = proces;
  poziomWlaczony = false;
  const start = Date.now();
  pomocnikCzasStartu = start;
  // niższy priorytet: przy dużym obciążeniu Windows najpierw obsłuży Twoje programy, a dopiero potem pomocnika
  try { os.setPriority(proces.pid, os.constants.priority.PRIORITY_BELOW_NORMAL); } catch (e) { /* bez znaczenia */ }
  readline.createInterface({ input: proces.stdout }).on('line', przetworzLiniePomocnika);
  proces.stderr.on('data', (d) => dbg('pomocnik stderr:', String(d).slice(0, 300)));
  proces.stdin.on('error', () => { /* proces już nie żyje */ });
  proces.on('error', (e) => { dbg('pomocnik błąd:', e.message); });
  proces.on('exit', (kod) => {
    if (pomocnik === proces) pomocnik = null;
    zPomocnika = { bateria: undefined, glosnosc: undefined };   // pętla wraca do zapasowych odczytów
    mediaSystemu = null;
    ustawMedia(null);
    ustawPelnyEkran(false);
    if (pomocnikStop || koniecAplikacji) return;
    // proces żył długo → licznik awarii od zera; kilka szybkich awarii z rzędu → poddajemy się
    if (Date.now() - start > 60000) pomocnikRestarty = 0;
    pomocnikRestarty++;
    dbg('pomocnik zakończył się, kod', kod, '— próba', pomocnikRestarty);
    if (pomocnikRestarty <= 5) setTimeout(() => { if (zyje(oknoWyspa)) uruchomPomocnika(); }, 2000 * pomocnikRestarty);
  });
  if (!ustawienia.moduly.muzyka) wyslijDoPomocnika('media 0');
}

function zatrzymajPomocnika() {
  pomocnikStop = true;
  clearTimeout(tStartuPomocnika);
  pomocnikCzasStartu = 0;
  const p = pomocnik;
  pomocnik = null;
  zPomocnika = { bateria: undefined, glosnosc: undefined };
  mediaSystemu = null;
  ustawMedia(null);
  pelnyEkran = false;        // po cichu: wyspa i tak jest właśnie wyłączana albo restartowana
  if (p) {
    try { p.stdin.end(); } catch (e) { /* ignoruj */ }     // pomocnik sam kończy się po zamknięciu wejścia
    setTimeout(() => { try { p.kill(); } catch (e) { /* już nie żyje */ } }, 1500);
  }
}

const DOZWOLONE_KOMENDY_MEDIA = new Set(['toggle', 'next', 'prev']);

/* ============================ IPC: wyspa ============================ */

// widoczna: czy okno już jest pokazane (np. strona została przeładowana) — wtedy wyspa od razu się wysuwa
ipcMain.handle('wyspa:start', async () => ({
  ustawienia, dane: ostatnieDane, schowek: await opisSchowka(),
  zmaks: zmaksymalizowane,
  media: ostatniaMedia, tekst: ostatniTekst,       // czytane PO await — oba z tej samej chwili
  aktualizacja: biezacaOferta(),
  widoczna: zyje(oknoWyspa) && oknoWyspa.isVisible() && !wyspaSchowana()
}));

ipcMain.on('wyspa:rozwiniecie', (_e, rozwinieta) => {
  const byla = wyspaRozwinieta;
  wyspaRozwinieta = !!rozwinieta;
  if (!zyje(oknoWyspa)) return;
  if (wyspaRozwinieta) {
    // Rozwinięta wyspa bierze fokus: wtedy klik gdziekolwiek indziej daje zdarzenie "blur" i ją zwija.
    oknoWyspa.setFocusable(true);
    oknoWyspa.focus();
    if (ustawienia.moduly.szkro) oknoWyspa.webContents.focus();    // klawiatura do pola SZkrO
    if (schowek.length) wyslijSchowek();     // plik mógł zostać w międzyczasie usunięty / przeniesiony
    if (ustawienia.moduly.procesor) {
      odczytajProcesor().then((c) => { ostatnieDane = { ...ostatnieDane, procesor: c }; doWyspy('wyspa:dane', ostatnieDane); });
    }
  } else if (byla || oknoWyspa.isFocusable()) {    // isFocusable: skrót mógł dać fokus, choć panel się nie otworzył
    oknoWyspa.setFocusable(false);
  }
});

function komendaMedia(komenda) {
  if (!DOZWOLONE_KOMENDY_MEDIA.has(komenda)) return;
  dbg('komenda media:', komenda);
  if (komenda === 'toggle') filtrGrania.klikniecie(Date.now());
  wyslijDoPomocnika(komenda);
}
ipcMain.on('wyspa:media-komenda', (_e, komenda) => komendaMedia(komenda));

// Przewinięcie: klucz = utwór, na którego pasku użytkownik puścił mysz (inny już gra → nic nie robimy)
ipcMain.on('wyspa:media-przewin', (_e, sekundy, klucz) => {
  if (ostatniaMedia && ostatniaMedia.klucz === klucz) przewinMedia(sekundy);
});

function przewinMedia(sekundy) {
  const m = ostatniaMedia || mediaSystemu;
  if (!m || !moznaPrzewinac(sekundy, m)) return false;
  dbg('przewinięcie:', sekundy.toFixed(3));
  filtrPozycji.przewiniecie(m.klucz, sekundy, Date.now());
  wyslijDoPomocnika('seek ' + sekundy.toFixed(3));
  if (ostatniaMedia) ustawMedia({ ...m, pozycja: sekundy });   // od razu nowa pozycja (także po przeładowaniu wyspy)
  return true;
}

// ignoruj = true → kliknięcia przechodzą do aplikacji pod spodem; false → pastylka je przechwytuje
ipcMain.on('wyspa:ignoruj-mysz', (_e, ignoruj) => {
  if (!zyje(oknoWyspa)) return;
  if (ignoruj) oknoWyspa.setIgnoreMouseEvents(true, { forward: true });
  else oknoWyspa.setIgnoreMouseEvents(false);
});

ipcMain.on('wyspa:minutnik', (_e, koniec) => ustawBudzikMinutnika(koniec));

// Przyciski powiadomienia o aktualizacji ('pozniej' przychodzi też po upływie czasu pokazu).
// "Zainstaluj" idzie tą samą drogą co przycisk w ustawieniach: restart, a before-quit sprząta pomocnika.
ipcMain.on('wyspa:aktualizacja', (_e, akcja) => {
  const o = biezacaOferta();
  if (!o || (akcja !== 'zainstaluj' && akcja !== 'pozniej')) return;
  if (o.rodzaj === 'szkro') {
    if (akcja === 'zainstaluj') ustawModul('szkro', true);
    else szkroNaPozniej = true;
    wyslijOferte();
    return;
  }
  pamiecOferty.zamknij(o.wersja);
  wyslijOferte();
  if (akcja === 'zainstaluj') aktualizator.zainstalujTeraz();
});

// Ostatni własny czas: tylko zapis — wyspa już go zna, nie trzeba rozsyłać ustawień.
ipcMain.on('wyspa:minutnik-wlasny', (_e, minuty) => {
  if (!Number.isFinite(minuty)) return;
  const wlasny = MINUTNIK.ogranicz(minuty);
  if (wlasny === ustawienia.minutnik.wlasny) return;
  ustawienia.minutnik.wlasny = wlasny;
  zapiszUstawienia();
});

// Schowek: wyspa podaje ścieżki upuszczonych plików (z preload: webUtils.getPathForFile).
ipcMain.on('wyspa:schowek-dodaj', (_e, sciezki) => {
  if (!ustawienia.moduly.schowek || !Array.isArray(sciezki)) return;
  const istniejace = sciezki.slice(0, 50).filter((s) => typeof s === 'string' && fs.existsSync(s));
  if (!istniejace.length) return;
  schowek = S.dodaj(schowek, istniejace, Date.now());
  dbg('schowek +', istniejace.length, '→', schowek.length);
  zapiszSchowek();
  wyslijSchowek();
});

ipcMain.on('wyspa:schowek-usun', (_e, sciezka) => {
  if (!S.zawiera(schowek, sciezka)) return;
  schowek = S.usun(schowek, sciezka);
  zapiszSchowek();
  wyslijSchowek();
});

// Otwieranie i przeciąganie — tylko plików, które naprawdę są w schowku (strona nie poda dowolnej ścieżki).
ipcMain.on('wyspa:schowek-otworz', (_e, sciezka) => {
  if (!S.zawiera(schowek, sciezka)) return;
  shell.openPath(sciezka).then((blad) => { if (blad) dbg('otwieranie:', blad); });
});

ipcMain.on('wyspa:schowek-pokaz', (_e, sciezka) => {
  if (S.zawiera(schowek, sciezka)) shell.showItemInFolder(sciezka);
});

// Przeciągnięcie pliku Z wyspy do innej aplikacji (Eksplorator, przeglądarka, komunikator…).
// Windows potrzebuje obrazka pod kursorem — miniatura pliku albo ikona Atola.
ipcMain.on('wyspa:schowek-przeciagnij', (e, sciezka) => {
  if (!S.zawiera(schowek, sciezka) || !fs.existsSync(sciezka)) return;
  const m = miniatury.get(sciezka);
  let ikona = m && m.obraz && !m.obraz.isEmpty() ? m.obraz : nativeImage.createFromPath(ikonaSciezka);
  if (!ikona.isEmpty()) ikona = ikona.resize({ width: 48 });
  e.sender.startDrag({ file: sciezka, icon: ikona });
});

/* ============================ asystent SZkrO ============================ */
// Lokalny model (llama.cpp). Startuje dopiero po otwarciu panelu SZkrO — nigdy razem z Atolem.

const folderSzkro = () => SZKRO_SILNIK.folderModelu({
  ustawiony: ustawienia.szkro.folder, spakowana: app.isPackaged,
  folderAplikacji: app.getAppPath(), localAppData: process.env.LOCALAPPDATA
});
const silnikSzkro = SZKRO_SILNIK.utworz({
  folder: folderSzkro, dbg: (...a) => dbg(...a),
  // słaby komputer: między pytaniami pomocnik oddaje Windowsowi pamięć modelu
  przycinanie: { mozna: () => !!pomocnik, przytnij: (pid) => wyslijDoPomocnika('przytnij ' + pid) }
});
// pobieranie plików z Atola; po udanym asystent od razu się włącza
const pobieranieSzkro = SZKRO_POBIERANIE.utworz({
  folder: folderSzkro, dbg: (...a) => dbg(...a),
  pobierz: (adres, opcje) => net.fetch(adres, opcje),
  naZmiane: () => {
    doUstawien('panel:stan', stanPanelu());
    if (zyje(oknoStart)) oknoStart.webContents.send('start:zmiana', stanStartu());
  }
});
function pobierzSzkro() {
  return pobieranieSzkro.start().then((gotowe) => {
    if (gotowe) ustawModul('szkro', true);
    return gotowe;
  });
}
function zPobieraniemSzkro() {
  if (!app.isReady()) return;
  otworzUstawienia(false, 'moduly');
  pobierzSzkro();                    // gdy wszystko już jest, kończy się od razu i tylko włącza asystenta
}

// mowa → tekst (whisper.cpp); nagranie leży w pliku tymczasowym tylko na czas rozpoznawania
const mowaSzkro = SZKRO_MOWA.utworz({
  folder: folderSzkro, folderTemp: () => path.join(app.getPath('temp'), 'Atol-SZkrO'), dbg: (...a) => dbg(...a)
});

// obraz głównego ekranu w pełnej rozdzielczości (PNG) — tylko na polecenie „zrzut ekranu”
async function przechwycEkran() {
  const ekran = screen.getPrimaryDisplay();
  // wyspa znika z obrazka: chowamy samą treść przezroczystego okna (hide() zabrałby fokus i zwinął panel)
  const strona = zyje(oknoWyspa) && oknoWyspa.isVisible() ? oknoWyspa.webContents : null;
  const ukrycie = strona ? await strona.insertCSS('html { opacity: 0 !important; }') : null;
  let zrodla;
  try {
    if (ukrycie) await new Promise((dalej) => setTimeout(dalej, 200));     // czas na narysowanie pustej klatki
    zrodla = await desktopCapturer.getSources({
      types: ['screen'],
      thumbnailSize: {
        width: Math.round(ekran.size.width * ekran.scaleFactor), height: Math.round(ekran.size.height * ekran.scaleFactor)
      }
    });
  } finally {
    if (ukrycie && !strona.isDestroyed()) await strona.removeInsertedCSS(ukrycie);
  }
  const zrodlo = zrodla.find((z) => z.display_id === String(ekran.id)) || zrodla[0];
  return zrodlo && !zrodlo.thumbnail.isEmpty() ? zrodlo.thumbnail.toPNG() : null;
}

// To, co asystent może zrobić na komputerze: system (komputer.js) + minutnik i muzyka stąd.
const komputerSzkro = {
  ...SZKRO_KOMPUTER.utworz({
    shell, loudness, odczytajGlosnosc, nazwaDlaProtokolu: (p) => app.getApplicationNameForProtocol(p),
    przechwycEkran, folderObrazow: () => app.getPath('pictures')
  }),
  // minutnik liczy wyspa — ten sam co ręczny; zwraca true, gdy trzeba było włączyć moduł
  minutnik(minuty) {
    if (!zyje(oknoWyspa)) throw SZKRO_SILNIK.blad('Wyspa jest wyłączona.');
    const wlaczyc = ustawModul('timer', true);    // bez modułu nie dałoby się go zatrzymać
    doWyspy('wyspa:szkro-minutnik', minuty);
    return wlaczyc;
  },
  // → false, gdy nic nie odliczało
  zatrzymajMinutnik() {
    if (!zyje(oknoWyspa) || !(koniecMinutnika > Date.now())) return false;
    ustawBudzikMinutnika(0);
    doWyspy('wyspa:szkro-minutnik', 0);
    return true;
  },
  ustawModul: (klucz, wartosc) => ustawModul(klucz, wartosc),
  muzykaWlaczona: () => ustawienia.moduly.muzyka,
  media() {
    const m = ostatniaMedia || mediaSystemu;
    if (!m) return null;
    const uplynelo = ostatniaMedia && m.gra ? (Date.now() - czasMedii) / 1000 : 0;
    const pozycja = (m.pozycja || 0) + uplynelo;
    return { ...m, pozycja: m.dlugosc > 0 ? Math.min(m.dlugosc, pozycja) : pozycja };
  },
  mediaKomenda: komendaMedia,
  mediaPrzewin: przewinMedia
};

const asystentSzkro = SZKRO_ASYSTENT.utworz({
  silnik: silnikSzkro,
  pamiec: SZKRO_PAMIEC.utworz({ plik: () => path.join(app.getPath('userData'), 'szkro-pamiec.json'), dbg: (...a) => dbg(...a) }),
  komputer: komputerSzkro,
  internet: SZKRO_INTERNET.utworz(),
  internetWlaczony: () => ustawienia.szkro.internet === true,
  doOkna: (z) => doWyspy('wyspa:szkro', z),
  dbg: (...a) => dbg(...a)
});

// jedna droga dla okna wyspy i dla haka testowego
function szkroWyslij(tekst) {
  if (!ustawienia.moduly.szkro) return Promise.resolve(null);
  return asystentSzkro.wyslij(tekst);
}

// 'stukniecie' (także Ctrl+Shift+Spacja): panel SZkrO do pisania, a gdy otwarty — zwinięcie.
// 'przytrzymanie': panel i nagrywanie. O tym, co jest otwarte, decyduje wyspa.
function otworzSzkro(rodzaj) {
  if (!ustawienia.moduly.szkro || !zyje(oknoWyspa) || wyspaSchowana()) return;
  oknoWyspa.setFocusable(true);
  oknoWyspa.focus();               // od razu — Windows daje fokus tylko tuż po naciśnięciu skrótu
  doWyspy('wyspa:szkro-klawisz', rodzaj);
}

/* ----- własny klawisz lub przycisk myszy (skrypty/klawisz.ps1) ----- */
let lapanieKlawisza = false;       // okno ustawień właśnie łapie nowy klawisz — wtedy nie pilnujemy
const przyciskSzkro = SZKRO_KLAWISZE.utworzPrzycisk({
  stukniecie: () => otworzSzkro('stukniecie'),
  przytrzymanie: () => otworzSzkro('przytrzymanie'),
  puszczenie: () => doWyspy('wyspa:szkro-klawisz', 'puszczenie'),
  anulowanie: () => doWyspy('wyspa:szkro-klawisz', 'anuluj')
});
const straznikKlawisza = SZKRO_STRAZNIK.utworz({
  skrypt: () => sciezkaSkryptu('klawisz.ps1'),
  naZmiane: (co) => przyciskSzkro[co](),
  naPrzerwanie: () => przyciskSzkro.anuluj(),
  naBlad: () => doUstawien('panel:stan', stanPanelu()),
  dbg: (...a) => dbg(...a)
});

// Skrót i klawisz działają tylko przy włączonym module; wyłączenie zamyka model i czyści rozmowę.
function odswiezSzkro() {
  if (koniecAplikacji) return;
  straznikKlawisza.ustaw(ustawienia.moduly.szkro && zyje(oknoWyspa) && !lapanieKlawisza ? ustawienia.szkro.klawisz : 0);
  const wlaczony = !!ustawienia.moduly.szkro;
  const jest = globalShortcut.isRegistered(SKROT_SZKRO);
  if (wlaczony && !jest) {
    if (!globalShortcut.register(SKROT_SZKRO, () => otworzSzkro('stukniecie'))) dbg('skrót SZkrO zajęty przez inny program');
  } else if (!wlaczony) {
    if (jest) globalShortcut.unregister(SKROT_SZKRO);
    silnikSzkro.zatrzymaj();
    mowaSzkro.zatrzymaj();
    asystentSzkro.wyczysc();
  }
}

const odSzkro = (e) => zyje(oknoWyspa) && e.sender === oknoWyspa.webContents && ustawienia.moduly.szkro;
ipcMain.handle('szkro:obudz', (e) => (odSzkro(e) ? asystentSzkro.obudz() : null));
ipcMain.handle('szkro:wyslij', (e, tekst) => (odSzkro(e) ? szkroWyslij(tekst) : null));
ipcMain.handle('szkro:decyzja', (e, id, tak) => (odSzkro(e) ? asystentSzkro.decyzja(id, tak === true) : null));
ipcMain.handle('szkro:mowa', async (e, wav) => {
  if (!odSzkro(e)) return null;
  try { return await mowaSzkro.rozpoznaj(wav); }
  catch (blad) {
    dbg('mowa:', blad.message);
    return { blad: blad.czytelny ? blad.message : 'Nie udało się rozpoznać mowy.' };
  }
});

// Mikrofon dostaje tylko okno wyspy (przy włączonym SZkrO) i tylko dźwięk; inne uprawnienia bez zmian.
function pilnujUprawnien() {
  const zWyspy = (strona) => zyje(oknoWyspa) && strona === oknoWyspa.webContents && ustawienia.moduly.szkro;
  session.defaultSession.setPermissionRequestHandler((strona, uprawnienie, odpowiedz, szczegoly) => {
    odpowiedz(SZKRO_MOWA.wolno(uprawnienie, szczegoly && szczegoly.mediaTypes, zWyspy(strona)));
  });
  session.defaultSession.setPermissionCheckHandler((strona, uprawnienie, _adres, szczegoly) =>
    SZKRO_MOWA.wolno(uprawnienie, [szczegoly && szczegoly.mediaType], zWyspy(strona)));
}

/* ========================== IPC: ustawienia ========================== */

ipcMain.handle('panel:stan', () => stanPanelu());

// Jedna droga dla przełącznika w ustawieniach i dla SZkrO. → true, gdy coś się zmieniło
function ustawModul(klucz, wartosc) {
  if (!U.MODULY.includes(klucz) || typeof wartosc !== 'boolean' || ustawienia.moduly[klucz] === wartosc) return false;
  ustawienia.moduly[klucz] = wartosc;
  if (klucz === 'szkro') ustawienia.szkro.pytano = true;     // decyzja podjęta — nie pytamy na wyspie
  zapiszUstawienia();
  zastosujUstawienia();
  if (klucz === 'szkro') wyslijOferte();
  return true;
}

ipcMain.on('panel:modul', (_e, klucz, wartosc) => { ustawModul(klucz, wartosc); });

ipcMain.on('panel:powiadomienie', (_e, klucz, wartosc) => {
  if (!U.POWIADOMIENIA.includes(klucz) || typeof wartosc !== 'boolean') return;
  ustawienia.powiadomienia[klucz] = wartosc;
  zapiszUstawienia();
  zastosujUstawienia();
});

ipcMain.on('panel:autostart', (_e, wartosc) => {
  ustawAutostart(!!wartosc);
  doUstawien('panel:stan', stanPanelu());
});

// Wygląd wyspy: 'pastylka' albo 'notch' — wyspa sama animuje przejście
function ustawStyl(styl) {
  if (!U.STYLE.includes(styl)) return;
  ustawienia.wyglad = { ...ustawienia.wyglad, styl };
  zapiszUstawienia();
  zastosujUstawienia();
}
ipcMain.on('panel:wyglad', (_e, styl) => ustawStyl(styl));

// Beta: powrót do stabilnej wersji i usunięcie bety (potwierdzenie w oknie systemowym; stabilna jest pobierana z GitHuba, jeśli jej nie ma)
let powrotTrwa = false;
// ścieżkę instalatora bety zapisuje sam instalator (build/instalator-beta.nsh)
function skadZainstalowano() {
  try { return fs.readFileSync(path.join(path.dirname(process.execPath), 'instalator.txt'), 'utf16le').replace(/^﻿/, '').trim(); }
  catch (e) { return ''; }
}
ipcMain.handle('beta:wroc', async () => {
  if (!MARKA.BETA || powrotTrwa) return false;
  const wybor = await dialog.showMessageBox(zyje(oknoUstawien) ? oknoUstawien : undefined, {
    type: 'question', buttons: ['Wróć do wydanej wersji', 'Anuluj'], defaultId: 1, cancelId: 1, noLink: true,
    title: MARKA.NAZWA,
    message: 'Wrócić do wydanej wersji Atola i usunąć betę?',
    detail: 'Jeśli stabilnego Atola nie ma na komputerze, zostanie pobrany z GitHuba i zainstalowany. Potem beta, jej ustawienia i plik instalatora zostaną usunięte.'
  });
  if (wybor.response !== 0) return false;
  powrotTrwa = true;
  const raport = (r) => doUstawien('beta:postep', r);
  try {
    await STABILNA.przywroc({ execPath: process.execPath, nazwaProduktu: MARKA.NAZWA, folderDanych: app.getPath('userData'), plikInstalatora: skadZainstalowano(), raport, dbg: (...a) => dbg(...a) });
    raport({ etap: 'koniec', tekst: 'Gotowe. Zamykam betę…' });
    setTimeout(() => app.exit(0), 1500);
    return true;
  } catch (e) {
    powrotTrwa = false;
    dbg('powrót do stabilnej:', e.message);
    raport({ etap: 'blad', tekst: 'Nie udało się: ' + e.message });
    return false;
  }
});

// Beta blokuje wydaną wersję: zamyka ją przy starcie i za każdym razem, gdy ktoś ją uruchomi.
// Blokada znika dopiero po „Wróć do wydanej wersji” w ustawieniach (wtedy beta się usuwa).
async function sprawdzStabilnego() {
  if (!MARKA.BETA || process.env.WYSPA_DEBUG) return;     // testy nie mogą zamykać prawdziwego Atola
  const pilnuj = async () => {
    if (!powrotTrwa && await STABILNA.czyDziala('Atol.exe')) await STABILNA.zamknij('Atol.exe');
  };
  await pilnuj();
  setInterval(pilnuj, 5000);
}

// Materiał wyspy: 'czarny' albo 'szklo' (beta)
ipcMain.on('panel:dodatek', (_e, klucz, wartosc) => {
  if (!U.DODATKI.includes(klucz) || typeof wartosc !== 'boolean') return;
  ustawienia.wyglad = { ...ustawienia.wyglad, [klucz]: wartosc };
  zapiszUstawienia();
  zastosujUstawienia();
});

ipcMain.on('panel:material', (_e, material) => {
  if (!U.MATERIALY.includes(material)) return;
  ustawienia.wyglad = { ...ustawienia.wyglad, material };
  zapiszUstawienia();
  zastosujUstawienia();
});

ipcMain.on('panel:dzwiek-minutnika', (_e, wartosc) => {
  if (typeof wartosc !== 'boolean') return;
  ustawienia.minutnik.dzwiek = wartosc;
  zapiszUstawienia();
  zastosujUstawienia();
});

// własny klawisz SZkrO: tylko z listy (0 = usuń)
ipcMain.on('panel:szkro-klawisz', (_e, kod) => {
  if (kod !== 0 && !SZKRO_KLAWISZE.dozwolony(kod)) return;
  lapanieKlawisza = false;
  straznikKlawisza.zatrzymaj();           // ten sam klawisz ustawiony ponownie = nowa próba
  ustawienia.szkro.klawisz = kod;
  zapiszUstawienia();
  zastosujUstawienia();
});

ipcMain.on('panel:szkro-lapanie', (_e, trwa) => {
  lapanieKlawisza = trwa === true;
  odswiezSzkro();
});

ipcMain.on('panel:szkro-glos', (_e, wartosc) => {
  if (typeof wartosc !== 'boolean') return;
  ustawienia.szkro.glos = wartosc;
  zapiszUstawienia();
  zastosujUstawienia();
});

ipcMain.on('panel:szkro-pobierz', (_e, akcja) => {
  if (akcja === 'start') pobierzSzkro();
  else if (akcja === 'przerwij') pobieranieSzkro.przerwij();
});

ipcMain.on('panel:szkro-internet', (_e, wartosc) => {
  if (typeof wartosc !== 'boolean') return;
  ustawienia.szkro.internet = wartosc;
  zapiszUstawienia();
  zastosujUstawienia();
});

ipcMain.on('panel:aktualizacje', (_e, wartosc) => {
  if (typeof wartosc !== 'boolean') return;
  ustawienia.aktualizacje = wartosc;
  zapiszUstawienia();
  aktualizator.zastosuj();
  doUstawien('panel:stan', stanPanelu());
});

ipcMain.on('panel:aktualizuj', (_e, akcja) => {
  if (akcja === 'sprawdz') aktualizator.sprawdz();
  else if (akcja === 'zainstaluj') aktualizator.zainstalujTeraz();
});

ipcMain.on('panel:wyspa', (_e, akcja) => {
  if (akcja === 'uruchom') uruchomWyspe();
  else if (akcja === 'wylacz') wylaczWyspe();
  else if (akcja === 'resetuj') resetujWyspe();
});

/* ========================= cykl życia ========================= */

app.whenReady().then(() => {
  wczytajUstawienia();
  wczytajSchowek();
  przeniesStareAutostarty();
  autostartDomyslny();
  pilnujPolozenia();
  pilnujUprawnien();
  mowaSzkro.sprzatnij();       // resztki nagrań po awarii
  odczytajProcesor();          // "rozgrzewka": pierwszy odczyt CPU jest niedokładny
  utworzTacke();
  uruchomWyspe();
  if (MARKA.BETA && !DEBUG) setTimeout(sprawdzStabilnego, 3000);   // w trybie testowym (WYSPA_DEBUG) bez pytania
  odswiezSzkro();
  aktualizator.zastosuj();
  // świeża instalacja: konfigurator zamiast okna ustawień
  if (KONF.czyPokazac(ustawienia, { wymus: process.env.WYSPA_KONFIGURATOR, spakowana: app.isPackaged })) otworzKonfigurator();
  else if (!uruchomionoZAutostartu && !process.argv.includes('--pobierz-szkro')) otworzUstawienia();
  if (process.argv.includes('--pobierz-szkro')) zPobieraniemSzkro();

  // Tryb testowy (tylko z WYSPA_DEBUG=1): pozwala z zewnątrz wstrzyknąć zdarzenie, stan multimediów itp.
  if (DEBUG) {
    global.__wyspaTest = {
      zdarzenie: (z) => doWyspy('wyspa:powiadomienie', z),
      media: (m) => ustawMedia(m),
      tekst: () => ostatniTekst,
      ustawTekst: (t) => ustawTekst(t),                          // zmyślony tekst do testów
      ekran: (ksztalt) => ekranMuzyki.otworz(ksztalt),
      oknoEkranu: () => ekranMuzyki.okno(),
      dane: (d) => { ostatnieDane = d; doWyspy('wyspa:dane', d); },
      pobierzSzkro: () => pobierzSzkro(),
      pobieranie: () => pobieranieSzkro.stan(),
      szkro: (tekst) => szkroWyslij(tekst),                     // → { akcja, odpowiedz } (null = moduł wyłączony)
      pelny: (v) => ustawPelnyEkran(!!v),
      pomocnik: (obiekt) => przetworzLiniePomocnika(JSON.stringify(obiekt)),   // udaje linię z pomocnika
      ustawienia: () => JSON.parse(JSON.stringify(ustawienia)),
      plikUstawien: plikUstawien(),
      schowek: () => JSON.parse(JSON.stringify(schowek)),
      dodajDoSchowka: (sciezki) => { schowek = S.dodaj(schowek, sciezki, Date.now()); zapiszSchowek(); return wyslijSchowek(); },
      okna: () => ({ wyspa: zyje(oknoWyspa), wyspaWidoczna: zyje(oknoWyspa) && oknoWyspa.isVisible(), ustawienia: zyje(oknoUstawien) }),
      // udaje pobraną aktualizację; zamiast instalacji atrapa tylko zapisuje wywołanie (instalacje())
      aktualizacja: (wersja) => {
        const atrapa = new (require('events'))();
        atrapa.quitAndInstall = (...a) => { global.__wyspaTest.wywolania.push(a); };
        aktualizator.podepnij(atrapa);
        atrapa.emit('update-downloaded', { version: wersja });
      },
      wywolania: [],
      instalacje: () => global.__wyspaTest.wywolania.slice()
    };
  }
});

app.on('before-quit', () => {
  koniecAplikacji = true;
  silnikSzkro.zatrzymaj();
  mowaSzkro.zatrzymaj();
  straznikKlawisza.zatrzymaj();
  ekranMuzyki.zamknij(true);
  zatrzymajMonitor();
  zatrzymajPomocnika();
});

app.on('will-quit', () => { if (app.isReady()) globalShortcut.unregisterAll(); });

// Wyspa działa w tle z ikoną w zasobniku: zamknięcie okien nie kończy aplikacji.
// Kończy ją tylko "Zakończ" w zasobniku.
app.on('window-all-closed', () => { /* celowo nic */ });
