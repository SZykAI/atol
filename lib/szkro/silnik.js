// Atol — studio SZykAI
// SZkrO: lokalny model w llama.cpp (llama-server). Proces startuje dopiero, gdy jest potrzebny, działa
// tylko na 127.0.0.1 z losowym kluczem i znika po dłuższej bezczynności (albo przy wyłączeniu modułu).

const fs = require('fs');
const os = require('os');
const net = require('net');
const path = require('path');
const crypto = require('crypto');
const childProcess = require('child_process');

const PLIK_SERWERA = path.join('program', 'llama-server.exe');
const PLIK_MODELU = path.join('model', 'szkro-1.0-c-Q4_K_M.gguf');
const SEN_PO_S = 180;                         // po tylu sekundach llama-server sam zwalnia pamięć modelu
const ZABIJ_PO_MS = 15 * 60000;               // po tylu minutach bezczynności zamykamy cały proces
const LIMIT_STARTU_MS = 4 * 60000;
const LIMIT_CISZY_MS = 4 * 60000;             // brak jakiejkolwiek odpowiedzi na zapytanie
const PYTAJ_O_ZDROWIE_CO_MS = 700;
// Tryb oszczędny (słaby komputer): mniejszy kontekst i szybszy sen. Sloty ZAWSZE dwa — wybór akcji i rozmowa mają
// osobne instrukcje; przy jednym slocie model czytał je od nowa przy każdym pytaniu (12–14 s zamiast 2–8 s).
// Dwa wątki tylko, gdy procesor ma najwyżej 4 rdzenie.
const NORMALNY = { kontekst: 4096, sloty: 2, watki: 4, senPoS: SEN_PO_S };
const OSZCZEDNY = { kontekst: 3072, sloty: 2, watki: 4, senPoS: 60 };
const SLABY_RAM = 8.5 * 1024 ** 3, SLABE_RDZENIE = 4;
const czyOszczedny = (ram, rdzenie) => ram <= SLABY_RAM || rdzenie <= SLABE_RDZENIE;
// Oddawanie pamięci (słaby komputer): chwilę po odpowiedzi prosimy Windows, żeby zabrał z procesu strony modelu
// (EmptyWorkingSet). Zajęte ok. 2,8 GB spada do kilku MB, a następne pytanie trwa ok. 1 s dłużej. Przycięty model
// nie przeszkadza w RAM-ie, więc usypiamy go dużo później (po śnie wczytywanie od nowa trwa ok. 10 s).
const PRZYTNIJ_PO_MS = 4000, SEN_PRZYCIETY_S = 600;
function tryb(oszczedny, rdzenie = os.cpus().length, przycinanie = false) {
  if (!oszczedny) return NORMALNY;
  return { ...OSZCZEDNY, watki: rdzenie <= SLABE_RDZENIE ? 2 : OSZCZEDNY.watki, senPoS: przycinanie ? SEN_PRZYCIETY_S : OSZCZEDNY.senPoS };
}
// ustawienia oszczędzające RAM
const staleArgumenty = ({ kontekst, sloty, watki, senPoS }) => [
  '-c', String(kontekst), '-np', String(sloty), '--kv-unified', '-t', String(watki), '-ub', '256', '-ctk', 'q8_0', '-ctv', 'q8_0',
  '--cache-ram', '0', '--sleep-idle-seconds', String(senPoS), '--jinja',
  '--no-repack'];  // bez kopii wag w pamięci: model czytany wprost z pliku, Windows może tę pamięć odzyskać

// Kod wyjścia Windows „nie znaleziono biblioteki DLL”: na świeżym systemie brakuje bibliotek Visual C++
const KOD_BRAK_DLL = 3221225781;
const BRAK_VC = 'Brakuje darmowych bibliotek Microsoft Visual C++. Zainstaluj je z https://aka.ms/vs/17/release/vc_redist.x64.exe i spróbuj ponownie.';

// Błąd z komunikatem, który można pokazać użytkownikowi
function blad(tekst) { return Object.assign(new Error(tekst), { czytelny: true }); }

function folderModelu({ ustawiony, spakowana, folderAplikacji, localAppData }) {
  if (ustawiony) return ustawiony;
  return spakowana ? path.join(localAppData || '', 'SZkrO') : path.join(folderAplikacji, '..', 'szkro-model', 'llama');
}

// czy w folderze są już program i model (konfigurator pierwszego uruchomienia)
const saPliki = (katalog) =>
  fs.existsSync(path.join(katalog, PLIK_SERWERA)) && fs.existsSync(path.join(katalog, PLIK_MODELU));

function argumenty(model, port, klucz, oszczedny = false, rdzenie, przycinanie = false) {
  return ['-m', model, '--host', '127.0.0.1', '--port', String(port), '--api-key', klucz, ...staleArgumenty(tryb(oszczedny, rdzenie, przycinanie))];
}

function wolnyPort() {
  return new Promise((ok, nie) => {
    const s = net.createServer();
    s.on('error', nie);
    s.listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => ok(port)); });
  });
}

const czekaj = (ms) => new Promise((ok) => setTimeout(ok, ms));

// folder: funkcja zwracająca folder z podfolderami program\ i model\
function utworz({ folder, dbg = () => {}, oszczedny = czyOszczedny(os.totalmem(), os.cpus().length), przycinanie = null }) {
  // przycinanie: { mozna(), przytnij(pid) } — kto potrafi oddać pamięć procesu (w Atolu: pomocnik PowerShell)
  const { sloty } = tryb(oszczedny);
  let przycina = false, senPoS = tryb(oszczedny).senPoS, tPrzyciecia = null;
  let proces = null, adres = '', klucz = '';
  let gotowy = false;
  let start = null;                 // trwający start (jedna obietnica dla wszystkich czekających)
  let pokolenie = 0;                // rośnie przy zatrzymaniu — przerywa start, który jeszcze trwa
  let ostatnio = 0, wToku = 0, tBezczynnosci = null;
  const przerywacze = new Set();

  function uzbrojBezczynnosc() {
    clearTimeout(tBezczynnosci);
    clearTimeout(tPrzyciecia);
    if (!proces || wToku) return;
    tBezczynnosci = setTimeout(() => { dbg('SZkrO: bezczynność, zamykam'); zatrzymaj(); }, ZABIJ_PO_MS);
    if (przycina) tPrzyciecia = setTimeout(() => { if (proces && !wToku) przycinanie.przytnij(proces.pid); }, PRZYTNIJ_PO_MS);
  }

  function zatrzymaj() {
    pokolenie++;
    start = null;
    gotowy = false;
    clearTimeout(tBezczynnosci);
    clearTimeout(tPrzyciecia);
    for (const p of przerywacze) p.abort();
    przerywacze.clear();
    const p = proces;
    proces = null;
    if (p) { try { p.kill(); } catch (e) { /* już nie żyje */ } }
  }

  async function uruchom(nr) {
    const katalog = folder();
    const serwer = path.join(katalog, PLIK_SERWERA), model = path.join(katalog, PLIK_MODELU);
    if (!fs.existsSync(serwer) || !fs.existsSync(model)) {
      throw blad('Brakuje plików SZkrO (' + PLIK_SERWERA + ' i ' + PLIK_MODELU + ') w folderze ' + path.resolve(katalog) + '.');
    }
    const port = await wolnyPort();
    if (nr !== pokolenie) throw blad('SZkrO został wyłączony.');
    klucz = crypto.randomBytes(24).toString('hex');
    adres = 'http://127.0.0.1:' + port;
    przycina = oszczedny && !!przycinanie && przycinanie.mozna();
    senPoS = tryb(oszczedny, undefined, przycina).senPoS;
    const p = childProcess.spawn(serwer, argumenty(model, port, klucz, oszczedny, undefined, przycina), { windowsHide: true, stdio: 'ignore' });
    proces = p;
    const padl = () => { if (proces === p) { proces = null; gotowy = false; clearTimeout(tBezczynnosci); clearTimeout(tPrzyciecia); } };
    p.on('error', (e) => { dbg('SZkrO:', e.message); padl(); });
    let kodWyjscia = null;
    p.on('exit', (kod) => { kodWyjscia = kod; dbg('SZkrO zakończył się, kod', kod); padl(); });
    try { os.setPriority(p.pid, os.constants.priority.PRIORITY_BELOW_NORMAL); } catch (e) { /* bez znaczenia */ }

    const koniec = Date.now() + LIMIT_STARTU_MS;
    while (Date.now() < koniec) {
      if (nr !== pokolenie) throw blad('SZkrO został wyłączony.');
      if (proces !== p) throw blad(kodWyjscia === KOD_BRAK_DLL ? BRAK_VC : 'SZkrO wyłączył się przy starcie (może brakuje wolnej pamięci).');
      try {
        const o = await fetch(adres + '/health', { signal: AbortSignal.timeout(2000) });
        await o.arrayBuffer();
        if (o.ok && nr === pokolenie && proces === p) {
          gotowy = true;
          ostatnio = Date.now();
          uzbrojBezczynnosc();
          return;
        }
      } catch (e) { /* serwer jeszcze nie słucha */ }
      await czekaj(PYTAJ_O_ZDROWIE_CO_MS);
    }
    zatrzymaj();
    throw blad('SZkrO nie wstał w 4 minuty.');
  }

  function wystartuj() {
    if (gotowy && proces) return Promise.resolve();
    if (start) return start;
    const p = uruchom(pokolenie).finally(() => { if (start === p) start = null; });
    start = p;
    return p;
  }

  // Odpowiedź strumieniowa (SSE): linie „data: {...}”
  async function czytajStrumien(odpowiedz, naTekst, zycie) {
    const dekoder = new TextDecoder();
    let bufor = '', calosc = '';
    for await (const porcja of odpowiedz.body) {
      zycie();
      bufor += dekoder.decode(porcja, { stream: true });
      const linie = bufor.split('\n');
      bufor = linie.pop();
      for (const linia of linie) {
        if (!linia.startsWith('data:')) continue;
        const dane = linia.slice(5).trim();
        if (!dane || dane === '[DONE]') continue;
        const j = JSON.parse(dane);
        if (j.error) throw new Error(j.error.message || 'błąd modelu');
        const kawalek = j.choices && j.choices[0] && j.choices[0].delta && j.choices[0].delta.content;
        if (kawalek) { calosc += kawalek; naTekst(calosc); }
      }
    }
    return calosc;
  }

  // cialo: zapytanie /v1/chat/completions; naTekst(całość dotąd) włącza strumieniowanie
  async function zapytaj(cialo, naTekst) {
    await wystartuj();
    // w trybie oszczędnym jest tylko slot 0
    if (cialo.id_slot >= sloty) cialo = { ...cialo, id_slot: sloty - 1 };
    const przerywacz = new AbortController();
    let tCiszy = null;
    const zycie = () => { clearTimeout(tCiszy); tCiszy = setTimeout(() => przerywacz.abort(), LIMIT_CISZY_MS); };
    przerywacze.add(przerywacz);
    wToku++;
    clearTimeout(tBezczynnosci);
    clearTimeout(tPrzyciecia);
    zycie();
    try {
      const o = await fetch(adres + '/v1/chat/completions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + klucz },
        body: JSON.stringify({ ...cialo, cache_prompt: true, stream: !!naTekst }),
        signal: przerywacz.signal
      });
      if (!o.ok) throw new Error('HTTP ' + o.status);
      if (naTekst) return await czytajStrumien(o, naTekst, zycie);
      const j = await o.json();
      return (j.choices && j.choices[0] && j.choices[0].message && j.choices[0].message.content) || '';
    } catch (e) {
      dbg('SZkrO zapytanie:', e.message);
      throw blad(proces ? 'SZkrO nie odpowiada. Spróbuj jeszcze raz.' : 'SZkrO się wyłączył. Spróbuj jeszcze raz.');
    } finally {
      clearTimeout(tCiszy);
      przerywacze.delete(przerywacz);
      wToku--;
      ostatnio = Date.now();
      uzbrojBezczynnosc();
    }
  }

  return {
    oszczedny,
    start: wystartuj,
    zapytaj,
    zatrzymaj,
    // trzeba czekać na wczytanie modelu: proces nie działa albo model już zasnął
    spi: () => !gotowy || !proces || (!wToku && Date.now() - ostatnio > senPoS * 1000)
  };
}

module.exports = { utworz, folderModelu, saPliki, argumenty, czyOszczedny, blad, KOD_BRAK_DLL, BRAK_VC };
