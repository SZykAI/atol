/*
 * Atol Beta — powrót do stabilnej wersji.
 * Beta instaluje się OBOK stabilnego Atola (inna nazwa, folder, ustawienia). Ten moduł:
 *   - pobiera instalator stabilnej wersji z GitHuba (gdy jej nie ma na komputerze) i instaluje po cichu,
 *   - uruchamia stabilnego Atola,
 *   - po wyjściu betę odinstalowuje i kasuje jej ustawienia.
 * Czyste funkcje (polecenie usunięcia, odczyt listy procesów) są testowane w testy/stabilna.test.js.
 */
const https = require('https');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn, execFile } = require('child_process');

const URL_STABILNEJ = 'https://github.com/SZykAI/atol/releases/latest/download/Atol-Instalator.exe';

function sciezkaStabilnej(localAppData = process.env.LOCALAPPDATA || '') {
  return path.join(localAppData, 'Programs', 'wyspa', 'Atol.exe');   // folder i plik stabilnej wersji
}

// "tasklist /FO CSV /NH" → czy na liście jest proces o danej nazwie
function parsujTasklist(wyjscie, nazwa = 'Atol.exe') {
  return String(wyjscie || '').split(/\r?\n/).some((l) => l.trim().toLowerCase().startsWith('"' + nazwa.toLowerCase() + '"'));
}

// Polecenie cmd: chwila czekania (aż beta się zamknie), cichy deinstalator, kasowanie ustawień bety
// plik instalatora kasujemy tylko, gdy to na pewno nasz instalator bety (po nazwie)
function instalatorBety(plik) {
  return /^Atol-Beta[^\\\/"&|<>^%]*\.exe$/i.test(path.win32.basename(plik || '')) && !/["&|<>^%]/.test(plik);
}

function polecenieUsuniecia(execPath, nazwaProduktu, folderDanych, plikInstalatora) {
  const odinstalator = path.join(path.dirname(execPath), 'Uninstall ' + nazwaProduktu + '.exe');
  const czesci = ['ping -n 5 127.0.0.1 >nul', '"' + odinstalator + '" /S'];
  if (folderDanych) czesci.push('rmdir /s /q "' + folderDanych + '"');
  if (instalatorBety(plikInstalatora)) czesci.push('del /f /q "' + plikInstalatora + '"');
  return { odinstalator, linia: czesci.join(' & ') };
}

function pobierz(url, cel, naPostep, zostalo = 6) {
  return new Promise((ok, blad) => {
    const zadanie = https.get(url, { headers: { 'User-Agent': 'Atol-Beta' } }, (odp) => {
      if ([301, 302, 303, 307, 308].includes(odp.statusCode) && odp.headers.location) {
        odp.resume();
        if (zostalo <= 0) return blad(new Error('za dużo przekierowań'));
        return pobierz(new URL(odp.headers.location, url).toString(), cel, naPostep, zostalo - 1).then(ok, blad);
      }
      if (odp.statusCode !== 200) { odp.resume(); return blad(new Error('serwer odpowiedział ' + odp.statusCode)); }
      const razem = Number(odp.headers['content-length']) || 0;
      let jest = 0;
      const plik = fs.createWriteStream(cel);
      odp.on('data', (d) => { jest += d.length; if (razem && naPostep) naPostep(Math.round(jest * 100 / razem)); });
      odp.pipe(plik);
      plik.on('finish', () => plik.close(() => ok(cel)));
      plik.on('error', blad);
      odp.on('error', blad);
    });
    zadanie.setTimeout(30000, () => zadanie.destroy(new Error('przekroczono czas połączenia')));
    zadanie.on('error', blad);
  });
}

function czyDziala(nazwa = 'Atol.exe') {
  return new Promise((ok) => {
    execFile('tasklist', ['/FI', 'IMAGENAME eq ' + nazwa, '/FO', 'CSV', '/NH'], { windowsHide: true }, (blad, wyjscie) => ok(!blad && parsujTasklist(wyjscie, nazwa)));
  });
}

function zamknij(nazwa = 'Atol.exe') {
  return new Promise((ok) => {
    execFile('taskkill', ['/IM', nazwa, '/F'], { windowsHide: true }, () => ok());
  });
}

function zainstaluj(plik) {
  return new Promise((ok, blad) => {
    const p = spawn(plik, ['/S'], { windowsHide: true, stdio: 'ignore' });
    p.on('error', blad);
    p.on('close', (kod) => (kod === 0 ? ok() : blad(new Error('instalator zakończył się kodem ' + kod))));
  });
}

// Cały powrót. raport({ etap, tekst }) idzie do okna ustawień. Zwraca po uruchomieniu stabilnej i zaplanowaniu usunięcia bety.
async function przywroc({ execPath, nazwaProduktu, folderDanych, plikInstalatora, raport, dbg = () => {} }) {
  const stabilna = sciezkaStabilnej();
  if (!fs.existsSync(stabilna)) {
    raport({ etap: 'pobieram', tekst: 'Pobieram stabilną wersję Atola…' });
    const cel = path.join(os.tmpdir(), 'Atol-Instalator-stabilny.exe');
    await pobierz(URL_STABILNEJ, cel, (p) => raport({ etap: 'pobieram', tekst: 'Pobieram stabilną wersję Atola… ' + p + '%' }));
    raport({ etap: 'instaluje', tekst: 'Instaluję stabilną wersję…' });
    await zainstaluj(cel);
    try { fs.unlinkSync(cel); } catch (e) { /* tymczasowy plik, nic się nie stanie */ }
    if (!fs.existsSync(stabilna)) throw new Error('po instalacji nie znaleziono stabilnego Atola');
  } else {
    dbg('stabilna wersja już zainstalowana:', stabilna);
  }
  raport({ etap: 'uruchamiam', tekst: 'Uruchamiam stabilnego Atola…' });
  spawn(stabilna, [], { detached: true, stdio: 'ignore' }).unref();
  const { odinstalator, linia } = polecenieUsuniecia(execPath, nazwaProduktu, folderDanych, plikInstalatora);
  if (fs.existsSync(odinstalator)) {
    raport({ etap: 'usuwam', tekst: 'Usuwam betę…' });
    spawn('cmd.exe', ['/d', '/s', '/c', '"' + linia + '"'], { detached: true, windowsHide: true, stdio: 'ignore', windowsVerbatimArguments: true }).unref();
  } else {
    dbg('brak deinstalatora bety (uruchomiono z kodu?):', odinstalator);
  }
}

module.exports = { instalatorBety, URL_STABILNEJ, sciezkaStabilnej, parsujTasklist, polecenieUsuniecia, pobierz, czyDziala, zamknij, zainstaluj, przywroc };
