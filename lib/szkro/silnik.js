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
// ustawienia oszczędzające RAM
const STALE_ARGUMENTY = ['-c', '4096', '-np', '2', '--kv-unified', '-t', '4', '-ub', '256', '-ctk', 'q8_0', '-ctv', 'q8_0',
  '--cache-ram', '0', '--sleep-idle-seconds', String(SEN_PO_S), '--jinja',
  '--no-repack'];  // bez kopii wag w pamięci: model czytany wprost z pliku, Windows może tę pamięć odzyskać

// Błąd z komunikatem, który można pokazać użytkownikowi
function blad(tekst) { return Object.assign(new Error(tekst), { czytelny: true }); }

function folderModelu({ ustawiony, spakowana, folderAplikacji, localAppData }) {
  if (ustawiony) return ustawiony;
  return spakowana ? path.join(localAppData || '', 'SZkrO') : path.join(folderAplikacji, '..', 'szkro-model', 'llama');
}

function argumenty(model, port, klucz) {
  return ['-m', model, '--host', '127.0.0.1', '--port', String(port), '--api-key', klucz, ...STALE_ARGUMENTY];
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
function utworz({ folder, dbg = () => {} }) {
  let proces = null, adres = '', klucz = '';
  let gotowy = false;
  let start = null;                 // trwający start (jedna obietnica dla wszystkich czekających)
  let pokolenie = 0;                // rośnie przy zatrzymaniu — przerywa start, który jeszcze trwa
  let ostatnio = 0, wToku = 0, tBezczynnosci = null;
  const przerywacze = new Set();

  function uzbrojBezczynnosc() {
    clearTimeout(tBezczynnosci);
    if (proces && !wToku) tBezczynnosci = setTimeout(() => { dbg('SZkrO: bezczynność, zamykam'); zatrzymaj(); }, ZABIJ_PO_MS);
  }

  function zatrzymaj() {
    pokolenie++;
    start = null;
    gotowy = false;
    clearTimeout(tBezczynnosci);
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
    const p = childProcess.spawn(serwer, argumenty(model, port, klucz), { windowsHide: true, stdio: 'ignore' });
    proces = p;
    const padl = () => { if (proces === p) { proces = null; gotowy = false; clearTimeout(tBezczynnosci); } };
    p.on('error', (e) => { dbg('SZkrO:', e.message); padl(); });
    p.on('exit', (kod) => { dbg('SZkrO zakończył się, kod', kod); padl(); });
    try { os.setPriority(p.pid, os.constants.priority.PRIORITY_BELOW_NORMAL); } catch (e) { /* bez znaczenia */ }

    const koniec = Date.now() + LIMIT_STARTU_MS;
    while (Date.now() < koniec) {
      if (nr !== pokolenie) throw blad('SZkrO został wyłączony.');
      if (proces !== p) throw blad('SZkrO wyłączył się przy starcie (może brakuje wolnej pamięci).');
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
    const przerywacz = new AbortController();
    let tCiszy = null;
    const zycie = () => { clearTimeout(tCiszy); tCiszy = setTimeout(() => przerywacz.abort(), LIMIT_CISZY_MS); };
    przerywacze.add(przerywacz);
    wToku++;
    clearTimeout(tBezczynnosci);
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
    start: wystartuj,
    zapytaj,
    zatrzymaj,
    // trzeba czekać na wczytanie modelu: proces nie działa albo model już zasnął
    spi: () => !gotowy || !proces || (!wToku && Date.now() - ostatnio > SEN_PO_S * 1000)
  };
}

module.exports = { utworz, folderModelu, argumenty, blad };
