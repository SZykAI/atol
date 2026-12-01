// Atol — studio SZykAI
// SZkrO: pobieranie plików prosto z Atola (program llama.cpp, model, rozpoznawanie mowy whisper).
// Można przerwać i wznowić (częściowe pliki zostają), a każdy plik ma sprawdzany skrót SHA-256.

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const childProcess = require('child_process');
const PLIKI = require('./pliki');

const ZAPAS_DYSKU = 300 * 1024 ** 2;
const LIMIT_CISZY_MS = 60000;                        // tyle bez ani jednego bajtu = zrywamy i próbujemy znowu
const PRZERWY_MS = [2000, 4000, 8000, 16000, 30000]; // kolejne próby po błędzie sieci
const CO_ILE_ZGLASZAC_MS = 400;

const jeden = (adres, bajty) => [{ adres, bajty }];
const SZKRO_PLIK = 'model/szkro-1.0-c-Q4_K_M.gguf';

// Kolejność pobierania. rozpakuj: { do, program } = to jest zip, a gotowość poznajemy po programie.
const ZESTAW = [
  {
    nazwa: 'program SZkrO', cel: 'pobieranie/llama.zip', bajty: 25370864,
    sha256: '9db4a5c0d5996e8ca4cfdcea1599d8864a2cfabfba7282577bdb74b96d284322',
    czesci: jeden('https://github.com/ggml-org/llama.cpp/releases/download/b12833/llama-b12833-bin-win-cpu-x64.zip', 25370864),
    rozpakuj: { do: 'program', program: 'llama-server.exe' }
  },
  {
    nazwa: 'model SZkrO', cel: SZKRO_PLIK, bajty: PLIKI.MODEL.bajty, sha256: PLIKI.MODEL.sha256, szyfr: PLIKI.szyfr,
    czesci: PLIKI.CZESCI.map((c) => ({ adres: PLIKI.ADRES + c.nazwa, bajty: c.bajty }))
  },
  {
    nazwa: 'program mowy', cel: 'pobieranie/whisper.zip', bajty: 8928640,
    sha256: '6ba69e3482d7826214f90a6a9c84ca07782aec1e1d0c6a7c30c994fd5d816ccb',
    czesci: jeden('https://github.com/ggml-org/whisper.cpp/releases/download/b5454/whisper-bin-x64.zip', 8928640),
    rozpakuj: { do: 'whisper/program', program: 'whisper-cli.exe' }
  },
  {
    nazwa: 'model mowy', cel: 'whisper/model/ggml-small.bin', bajty: 487601967,
    sha256: '1be3a9b2063867b937e64e2ec7483364a79917e157fa98c5d94b5c1fffea987b',
    czesci: jeden('https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-small.bin', 487601967)
  }
];

const blad = (tekst) => Object.assign(new Error(tekst), { czytelny: true });
const rozmiar = (plik) => { try { return fs.statSync(plik).size; } catch (e) { return 0; } };

// czy dana pozycja już jest na komputerze
function jest(folder, p) {
  if (p.rozpakuj) return fs.existsSync(path.join(folder, p.rozpakuj.do, p.rozpakuj.program));
  return rozmiar(path.join(folder, p.cel)) === p.bajty;
}
const komplet = (folder, zestaw = ZESTAW) => zestaw.every((p) => jest(folder, p));

// tar.exe z Windows 10/11 umie rozpakować zip
function rozpakujTarem(zip, cel) {
  const tar = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'tar.exe');
  return new Promise((ok, nie) => childProcess.execFile(tar, ['-xf', zip, '-C', cel], { windowsHide: true },
    (e) => (e ? nie(blad('Nie udało się rozpakować pobranego pliku.')) : ok())));
}

// folder, w którym leży szukany program (zip bywa z dodatkowym katalogiem w środku)
function znajdz(katalog, program, glebokosc = 2) {
  if (fs.existsSync(path.join(katalog, program))) return katalog;
  if (!glebokosc) return null;
  for (const w of fs.readdirSync(katalog, { withFileTypes: true })) {
    const wynik = w.isDirectory() && znajdz(path.join(katalog, w.name), program, glebokosc - 1);
    if (wynik) return wynik;
  }
  return null;
}

async function skrot(plik, przerwij) {
  const h = crypto.createHash('sha256');
  for await (const kawalek of fs.createReadStream(plik, { highWaterMark: 4 * 1024 ** 2 })) {
    if (przerwij.aborted) throw blad('Przerwano.');
    h.update(kawalek);
  }
  return h.digest('hex');
}

function utworz({
  folder, pobierz = (adres, opcje) => fetch(adres, opcje), zestaw = ZESTAW, rozpakuj = rozpakujTarem,
  dbg = () => {}, naZmiane = () => {}, przerwy = PRZERWY_MS,
  wolneMiejsce = async (k) => { const s = await fs.promises.statfs(k); return s.bavail * s.bsize; }
}) {
  const razem = zestaw.reduce((n, p) => n + p.bajty, 0);
  let etap = 'brak', komunikat = '', co = '', pobrane = 0, przerywacz = null, trwajace = null, ostatnioZgloszono = 0;

  function zglos(teraz) {
    const t = Date.now();
    if (!teraz && t - ostatnioZgloszono < CO_ILE_ZGLASZAC_MS) return;
    ostatnioZgloszono = t;
    naZmiane();
  }
  function ustaw(nowy, tekst = '') { etap = nowy; komunikat = tekst; zglos(true); }

  const czekaj = (ms, sygnal) => new Promise((ok) => {
    const t = setTimeout(ok, ms);
    sygnal.addEventListener('abort', () => { clearTimeout(t); ok(); }, { once: true });
  });

  // Jedna część pliku: bajty [poczatek, poczatek + c.bajty) w pliku wynikowym. Wznawia od tego, co już jest.
  async function czesc(plik, p, c, poczatek, juzPrzed, sygnal) {
    let proby = 0;
    for (;;) {
      if (sygnal.aborted) throw blad('Przerwano.');
      let mam = Math.max(0, Math.min(c.bajty, rozmiar(plik) - poczatek));
      if (p.szyfr && mam < c.bajty) mam -= mam % 16;             // odszyfrowywać da się od wielokrotności 16
      pobrane = juzPrzed + mam;
      if (mam === c.bajty) return;
      const zerwij = new AbortController();
      const naPrzerwanie = () => zerwij.abort();
      sygnal.addEventListener('abort', naPrzerwanie, { once: true });
      let cisza = setTimeout(naPrzerwanie, LIMIT_CISZY_MS);
      let uchwyt = null, przedtem = mam, ostateczny = null;
      try {
        const odp = await pobierz(c.adres, { signal: zerwij.signal, cache: 'no-store', headers: mam ? { Range: 'bytes=' + mam + '-' } : {} });
        if (odp.status === 404) ostateczny = blad('Plików SZkrO nie ma teraz na serwerze. Spróbuj później.');
        if (odp.status !== 200 && odp.status !== 206) throw new Error('HTTP ' + odp.status);
        if (mam && odp.status === 200) mam = przedtem = 0;       // serwer nie wznawia: ta część od początku
        uchwyt = await fs.promises.open(plik, fs.existsSync(plik) ? 'r+' : 'w');
        await uchwyt.truncate(poczatek + mam);
        const szyfr = p.szyfr ? p.szyfr(poczatek + mam) : null;
        const czytnik = odp.body.getReader();
        // zerwanie musi też wybudzić czekający odczyt, gdyby sama sieć tego nie zrobiła
        zerwij.signal.addEventListener('abort', () => { czytnik.cancel().catch(() => {}); }, { once: true });
        for (;;) {
          const { done, value } = await czytnik.read();
          if (done) break;
          clearTimeout(cisza);
          cisza = setTimeout(naPrzerwanie, LIMIT_CISZY_MS);
          if (mam + value.length > c.bajty) { ostateczny = blad('Plik na serwerze ma inny rozmiar niż powinien.'); throw ostateczny; }
          const dane = szyfr ? szyfr.update(value) : value;
          let zapisane = 0;
          while (zapisane < dane.length) {
            zapisane += (await uchwyt.write(dane, zapisane, dane.length - zapisane, poczatek + mam + zapisane)).bytesWritten;
          }
          mam += dane.length;
          pobrane = juzPrzed + mam;
          zglos();
        }
        if (mam < c.bajty) throw new Error('połączenie urwane');
        return;
      } catch (e) {
        if (sygnal.aborted) throw blad('Przerwano.');
        if (ostateczny) throw ostateczny;
        if (e.code === 'ENOSPC') throw blad('Skończyło się miejsce na dysku.');
        if (mam > przedtem) proby = 0;                           // coś doszło — liczymy próby od nowa
        dbg('pobieranie SZkrO:', e.message);
        if (proby >= przerwy.length) throw blad('Nie udało się pobrać. Sprawdź internet i kliknij „Wznów”.');
        await czekaj(przerwy[proby++], sygnal);
      } finally {
        clearTimeout(cisza);
        sygnal.removeEventListener('abort', naPrzerwanie);
        if (uchwyt) await uchwyt.close();
      }
    }
  }

  async function pozycja(katalog, p, juzPrzed, sygnal) {
    co = p.nazwa;
    const cel = path.join(katalog, p.cel), czesciowy = cel + '.part';
    await fs.promises.mkdir(path.dirname(cel), { recursive: true });
    if (rozmiar(cel) !== p.bajty) {
      ustaw('pobieranie');
      let poczatek = 0;
      for (const c of p.czesci) { await czesc(czesciowy, p, c, poczatek, juzPrzed + poczatek, sygnal); poczatek += c.bajty; }
      ustaw('sprawdzam');
      if (await skrot(czesciowy, sygnal) !== p.sha256) {
        await fs.promises.rm(czesciowy, { force: true });
        throw blad('Pobrany plik jest uszkodzony. Kliknij „Wznów”, żeby pobrać go jeszcze raz.');
      }
      await fs.promises.rm(cel, { force: true });
      await fs.promises.rename(czesciowy, cel);
    }
    if (!p.rozpakuj) return;
    ustaw('rozpakowuje');
    const tymczasowy = path.join(katalog, 'pobieranie', 'rozpakowane');
    await fs.promises.rm(tymczasowy, { recursive: true, force: true });
    await fs.promises.mkdir(tymczasowy, { recursive: true });
    await rozpakuj(cel, tymczasowy);
    const zrodlo = znajdz(tymczasowy, p.rozpakuj.program);
    if (!zrodlo) throw blad('W pobranej paczce brakuje programu ' + p.rozpakuj.program + '.');
    const docelowy = path.join(katalog, p.rozpakuj.do);
    await fs.promises.rm(docelowy, { recursive: true, force: true });
    await fs.promises.mkdir(path.dirname(docelowy), { recursive: true });
    await fs.promises.rename(zrodlo, docelowy);
    await fs.promises.rm(tymczasowy, { recursive: true, force: true });
    await fs.promises.rm(cel, { force: true });
  }

  async function calosc(sygnal) {
    const katalog = folder();
    await fs.promises.mkdir(katalog, { recursive: true });
    const braki = zestaw.filter((p) => !jest(katalog, p));
    const doPobrania = braki.reduce((n, p) => n + p.bajty - Math.max(rozmiar(path.join(katalog, p.cel)), rozmiar(path.join(katalog, p.cel + '.part'))), 0);
    const wolne = await wolneMiejsce(katalog);
    if (braki.length && wolne < doPobrania + ZAPAS_DYSKU) {
      const gb = (n) => (n / 1e9).toFixed(1).replace('.', ',');
      throw blad('Za mało miejsca na dysku: potrzeba ' + gb(doPobrania + ZAPAS_DYSKU) + ' GB, wolne ' + gb(wolne) + ' GB.');
    }
    let przed = 0;
    for (const p of zestaw) {
      if (!jest(katalog, p)) await pozycja(katalog, p, przed, sygnal);
      przed += p.bajty;
      pobrane = przed;
    }
    await fs.promises.rm(path.join(katalog, 'pobieranie'), { recursive: true, force: true });
  }

  return {
    // → { etap, pobrane, razem, co, blad, komplet }
    stan: () => ({ etap, pobrane, razem, co, blad: komunikat, komplet: komplet(folder(), zestaw) }),

    // → true, gdy wszystko jest na komputerze; drugie wywołanie w trakcie dostaje tę samą obietnicę
    start() {
      if (trwajace) return trwajace;
      przerywacz = new AbortController();
      const sygnal = przerywacz.signal;
      trwajace = calosc(sygnal)
        .then(() => { trwajace = null; ustaw('gotowe'); return true; })
        .catch((e) => {
          trwajace = null;
          dbg('pobieranie SZkrO przerwane:', e.message);
          if (sygnal.aborted) ustaw('przerwane');
          else ustaw('blad', e.czytelny ? e.message : 'Nie udało się pobrać SZkrO.');
          return false;
        });
      ustaw('pobieranie');
      return trwajace;
    },

    przerwij() { if (trwajace) przerywacz.abort(); }
  };
}

module.exports = { utworz, komplet, ZESTAW };
