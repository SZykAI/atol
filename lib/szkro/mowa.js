// Atol — studio SZykAI
// SZkrO: mowa → tekst, lokalnie (whisper.cpp). Nagranie trafia na chwilę do pliku tymczasowego, który jest
// kasowany zaraz po rozpoznaniu (także po błędzie), a resztki po awarii — przy następnym starcie.

const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { types } = require('util');
const childProcess = require('child_process');
const { blad, KOD_BRAK_DLL, BRAK_VC } = require('./silnik');
const { bez } = require('./polecenia');
const WAV = require('./wav');

const PLIK_PROGRAMU = path.join('whisper', 'program', 'whisper-cli.exe');
const PLIK_MODELU = path.join('whisper', 'model', 'ggml-small.bin');
const WZOR_NAGRANIA = /^atol-mowa-[0-9a-f]+\.wav$/;
const MIN_S = 0.4;
const PROG_CISZY = 0.008;          // RMS najgłośniejszego kawałka 0,1 s (skala 0…1)
const LIMIT_MS = 90000;
const MAKS_ZNAKOW = 500;

// Wolno tylko mikrofon i tylko dla okna wyspy; pozostałe uprawnienia — jak dotąd (Electron na nie pozwala).
function wolno(uprawnienie, typy, zWyspy) {
  if (uprawnienie !== 'media') return true;
  return !!zWyspy && Array.isArray(typy) && typy.length > 0 && typy.every((t) => t === 'audio');
}

// → { sekundy, glosnosc } albo null, gdy to nie jest WAV 16 kHz mono 16 bit (do 30 s)
function analizujWav(b) {
  if (!Buffer.isBuffer(b) || b.length < 44 || b.toString('latin1', 0, 4) !== 'RIFF' || b.toString('latin1', 8, 12) !== 'WAVE') return null;
  let format = false, poz = 12;
  while (poz + 8 <= b.length) {
    const nazwa = b.toString('latin1', poz, poz + 4), dl = b.readUInt32LE(poz + 4), od = poz + 8;
    if (od + dl > b.length) return null;
    if (nazwa === 'fmt ') {
      format = dl >= 16 && b.readUInt16LE(od) === 1 && b.readUInt16LE(od + 2) === 1 &&
        b.readUInt32LE(od + 4) === WAV.CZESTOTLIWOSC && b.readUInt16LE(od + 14) === 16;
    } else if (nazwa === 'data') {
      const n = Math.floor(dl / 2), sekundy = n / WAV.CZESTOTLIWOSC;
      if (!format || sekundy > WAV.MAKS_S + 0.5) return null;
      const okno = WAV.CZESTOTLIWOSC / 10;
      let glosnosc = 0;
      for (let i = 0; i < n; i += okno) {
        const koniec = Math.min(n, i + okno);
        let suma = 0;
        for (let j = i; j < koniec; j++) { const p = b.readInt16LE(od + j * 2) / 32768; suma += p * p; }
        glosnosc = Math.max(glosnosc, Math.sqrt(suma / (koniec - i)));
      }
      return { sekundy, glosnosc };
    }
    poz = od + dl + (dl % 2);
  }
  return null;
}

// krótsze okno analizy = szybsze rozpoznanie krótkiego nagrania
const oknoAnalizy = (sekundy) => Math.min(1500, Math.max(768, Math.ceil(sekundy * 50) + 64));

function argumenty(model, sekundy, plik) {
  return ['-m', model, '-l', 'pl', '-t', '4', '-nt', '-np', '-ac', String(oknoAnalizy(sekundy)), '-f', plik];
}

// zdania, które whisper lubi „usłyszeć” w ciszy (porównanie bez ogonków)
const ZMYSLENIA = [
  /^napisy\b.*\b(stworzone|przygotowane|wykonane|zrobione) przez\b/, /amara\.org/, /^napisy[ .:!-]*$/,
  /^dziekuj[a-z]* (panstwu )?za (uwage|ogladanie|obejrzenie|wysluchanie)\b[ .!]*$/,
  /^(zapraszam[a-z]* )?(i )?do zobaczenia w (nastepnym|kolejnym) odcinku[ .!]*$/
];

function oczysc(wyjscie) {
  const tekst = String(wyjscie || '')
    .replace(/\[[^\]]*\]|\([^)]*\)|\{[^}]*\}|<[^>]*>|\*[^*\n]*\*|[♪♫]/g, ' ')   // [muzyka], (śmiech), *cisza*
    .split(/(?<=[.!?…])\s+|\r?\n/)
    .filter((zdanie) => !ZMYSLENIA.some((w) => w.test(bez(zdanie))))
    .join(' ').replace(/\s+/g, ' ').trim();
  return /[a-z0-9]/.test(bez(tekst)) ? tekst.slice(0, MAKS_ZNAKOW) : '';
}

function jakoBufor(dane) {
  if (Buffer.isBuffer(dane)) return dane;
  if (ArrayBuffer.isView(dane)) return Buffer.from(dane.buffer, dane.byteOffset, dane.byteLength);
  return types.isAnyArrayBuffer(dane) ? Buffer.from(dane) : null;
}

// folder: folder SZkrO; folderTemp: gdzie kłaść nagranie na czas rozpoznawania (obie to funkcje)
function utworz({ folder, folderTemp, dbg = () => {}, uruchom = childProcess.spawn }) {
  let zajete = false;
  let pokolenie = 0;                  // rośnie przy zatrzymaniu
  let proces = null, plikTeraz = '';

  function usun(plik) {
    try { fs.rmSync(plik, { force: true }); } catch (e) { dbg('mowa: nie skasowano nagrania:', e.message); }
  }

  function whisper(program, args) {
    return new Promise((ok, nie) => {
      const p = uruchom(program, args, { windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'], cwd: path.dirname(program) });
      proces = p;
      if (p.pid) { try { os.setPriority(p.pid, os.constants.priority.PRIORITY_BELOW_NORMAL); } catch (e) { /* bez znaczenia */ } }
      const porcje = [];
      let zaDlugo = false;
      const t = setTimeout(() => { zaDlugo = true; p.kill(); }, LIMIT_MS);
      const koniec = () => { clearTimeout(t); if (proces === p) proces = null; };
      p.stdout.on('data', (d) => porcje.push(d));
      p.on('error', (e) => { koniec(); dbg('mowa:', e.message); nie(blad('Nie udało się uruchomić rozpoznawania mowy.')); });
      p.on('close', (kod) => {
        koniec();
        if (zaDlugo) nie(blad('Rozpoznawanie mowy trwało za długo.'));
        else if (kod !== 0) nie(blad(kod === KOD_BRAK_DLL ? BRAK_VC : 'Nie udało się rozpoznać mowy.'));
        else ok(Buffer.concat(porcje).toString('utf8'));
      });
    });
  }

  return {
    // → { tekst } (pusty = nic nie słychać)
    async rozpoznaj(dane) {
      const wav = jakoBufor(dane);
      const info = wav && analizujWav(wav);
      if (!info) throw blad('Tego nagrania nie da się odczytać.');
      if (info.sekundy < MIN_S || info.glosnosc < PROG_CISZY) return { tekst: '' };
      if (zajete) throw blad('Jeszcze rozpoznaję poprzednie nagranie.');
      const katalog = folder();
      const program = path.join(katalog, PLIK_PROGRAMU), model = path.join(katalog, PLIK_MODELU);
      if (!fs.existsSync(program) || !fs.existsSync(model)) {
        throw blad('Brakuje plików mowy (' + PLIK_PROGRAMU + ' i ' + PLIK_MODELU + ') w folderze ' + path.resolve(katalog) + '.');
      }
      zajete = true;
      const nr = pokolenie;
      const plik = path.join(folderTemp(), 'atol-mowa-' + crypto.randomBytes(8).toString('hex') + '.wav');
      try {
        plikTeraz = plik;
        await fs.promises.mkdir(path.dirname(plik), { recursive: true });
        await fs.promises.writeFile(plik, wav);
        if (nr !== pokolenie) throw blad('Rozpoznawanie przerwane.');
        const wyjscie = await whisper(program, argumenty(model, info.sekundy, plik));
        if (nr !== pokolenie) throw blad('Rozpoznawanie przerwane.');
        return { tekst: oczysc(wyjscie) };
      } finally {
        usun(plik);
        plikTeraz = '';
        zajete = false;
      }
    },

    // wyłączenie modułu albo wyjście z aplikacji
    zatrzymaj() {
      pokolenie++;
      if (proces) { try { proces.kill(); } catch (e) { /* już nie żyje */ } proces = null; }
      if (plikTeraz) usun(plikTeraz);
    },

    // resztki nagrań po awarii (wywoływane przy starcie aplikacji)
    sprzatnij() {
      try {
        for (const nazwa of fs.readdirSync(folderTemp())) if (WZOR_NAGRANIA.test(nazwa)) usun(path.join(folderTemp(), nazwa));
      } catch (e) { /* folderu jeszcze nie ma */ }
    }
  };
}

module.exports = { utworz, wolno, analizujWav, oknoAnalizy, argumenty, oczysc, MIN_S, PROG_CISZY };
