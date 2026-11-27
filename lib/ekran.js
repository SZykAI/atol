// Atol — studio SZykAI
// Okno „ekran muzyki” (cały ekran). Powstaje dopiero po kliknięciu w okładkę i jest NISZCZONE po zamknięciu
// (oszczędność pamięci). Zwykłe okno, nie „zawsze na wierzchu” — Alt+Tab działa normalnie.

const CZAS_NA_START_MS = 8000;     // strona nie zgłosiła gotowości → zamykamy niewidoczne okno

// Kształt wyspy w chwili kliknięcia (stąd „wyrasta” ekran) — przychodzi ze strony, więc go sprawdzamy.
function oczyscKsztalt(k) {
  const liczba = (v, min, max, domyslna) => (Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : domyslna);
  const o = k && typeof k === 'object' ? k : {};
  const wynik = { w: liczba(o.w, 100, 700, 372), h: liczba(o.h, 20, 520, 190), r: liczba(o.r, 0, 60, 40), y: liczba(o.y, 0, 20, 8) };
  const p = o.powrot;                // kształt, do którego ekran ma się skurczyć przy zamykaniu
  if (p && typeof p === 'object') {
    wynik.powrot = { w: liczba(p.w, 100, 700, 200), h: liczba(p.h, 20, 520, 34), r: liczba(p.r, 0, 60, 17), y: liczba(p.y, 0, 20, 8) };
  }
  return wynik;
}

// opcje: opcje (dodatkowe dla BrowserWindow), strona (plik HTML), przedPokazaniem, naZmiane (widoczność ekranu)
function utworz({ BrowserWindow, screen, opcje, strona, przedPokazaniem, przedZnikniecem, pokrycie, naZmiane, dbg }) {
  let okno = null;
  let pokazane = false;
  let pokazuje = false;
  let ksztalt = oczyscKsztalt();
  let tStartu = null;

  const zyje = () => !!okno && !okno.isDestroyed();
  // monitor z wyspą = główny
  const monitor = () => screen.getPrimaryDisplay().bounds;

  function zapomnij() {
    clearTimeout(tStartu);
    okno = null;
    pokazane = false;
    pokazuje = false;
  }

  function otworz(k) {
    if (zyje()) {
      if (pokazane) { if (okno.isMinimized()) okno.restore(); okno.focus(); }
      return;
    }
    ksztalt = oczyscKsztalt(k);
    const o = new BrowserWindow({
      ...monitor(),
      ...opcje,
      show: false,
      frame: false,
      thickFrame: false,             // bez systemowych animacji okna (przy znikaniu „podskakiwało”)
      transparent: true,            // w czasie wejścia i wyjścia widać pulpit wokół rosnącego kształtu
      backgroundColor: '#00000000',
      resizable: false,
      movable: false,
      maximizable: false,
      fullscreenable: false,
      hasShadow: false
    });
    okno = o;
    pokazane = false;
    o.setBounds(monitor());          // przy tworzeniu Windows przycina okno do obszaru bez paska zadań
    o.on('minimize', () => naZmiane());
    o.on('restore', () => { o.setBounds(monitor()); naZmiane(); });
    o.on('closed', () => { if (okno === o) { zapomnij(); naZmiane(); } });
    o.webContents.on('render-process-gone', () => zamknij());
    o.loadFile(strona);
    tStartu = setTimeout(() => {
      if (okno === o && !pokazane) { dbg('ekran muzyki: brak odpowiedzi strony'); zamknij(); }
    }, CZAS_NA_START_MS);
  }

  async function pokaz() {
    if (!zyje() || pokazane || pokazuje) return false;
    clearTimeout(tStartu);
    const o = okno;
    pokazuje = true;
    await przedPokazaniem();
    if (okno !== o || !zyje()) return false;      // zamknięty w czasie czekania
    pokazuje = false;
    pokazane = true;
    okno.setBounds(monitor());
    okno.show();
    okno.focus();
    naZmiane();
    return true;
  }

  // cicho = bez zawiadamiania (wyłączanie wyspy albo aplikacji — nie ma czego pokazywać z powrotem)
  function zamknij(cicho) {
    if (!zyje()) return;
    const o = okno;
    if (pokazuje && !cicho) przedZnikniecem();    // wyspa zdążyła oddać kształt — niech go odzyska
    zapomnij();                      // najpierw stan, potem niszczenie — 'closed' już nic nie zrobi
    if (o.setOpacity) o.setOpacity(0);
    o.destroy();
    if (!cicho) naZmiane();
  }

  // Koniec animacji zamykania: najpierw wyspa pod spodem, dopiero po chwili znika okno ekranu.
  function wroc() {
    if (!zyje() || !pokazane) { zamknij(); return; }
    const o = okno;
    pokazane = false;                // od teraz ekran nie liczy się jako otwarty
    przedZnikniecem();
    setTimeout(() => { if (okno === o) zamknij(true); }, pokrycie);
  }

  return {
    otworz, pokaz, zamknij, wroc,
    otwarty: () => zyje() && pokazane && !okno.isMinimized(),
    ksztalt: () => ksztalt,
    nadawca: (webContents) => zyje() && okno.webContents === webContents,
    wyslij: (kanal, dane) => { if (zyje()) okno.webContents.send(kanal, dane); },
    dopasuj: () => { if (zyje()) okno.setBounds(monitor()); },
    okno: () => (zyje() ? okno : null)
  };
}

module.exports = { utworz, oczyscKsztalt };
