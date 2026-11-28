// Atol — studio SZykAI
// SZkrO: proces pilnujący jednego klawisza (skrypty/klawisz.ps1). Gdy nie wstanie albo padnie (np. blokuje go
// antywirus), zgłaszamy to w ustawieniach i nie próbujemy w kółko — dopiero po ponownym ustawieniu klawisza.

const readline = require('readline');
const childProcess = require('child_process');
const { dozwolony } = require('./klawisze');

const LIMIT_STARTU_MS = 20000;
const KOMUNIKAT = 'Nie udało się pilnować tego klawisza (może blokuje to antywirus). Ctrl+Shift+Spacja nadal działa.';

// skrypt: funkcja → ścieżka; naZmiane('dol' | 'gora'); naPrzerwanie(); naBlad() — zmienił się komunikat błędu
function utworz({ skrypt, naZmiane, naPrzerwanie = () => {}, naBlad = () => {}, dbg = () => {}, uruchom = childProcess.spawn }) {
  let proces = null, kod = 0, blad = '', tStartu = null;

  function ustawBlad(t) { if (t !== blad) { blad = t; naBlad(); } }

  function ubij() {
    clearTimeout(tStartu);
    const p = proces;
    proces = null;
    if (!p) return;
    try { p.stdin.end(); p.kill(); } catch (e) { /* już nie żyje */ }
    naPrzerwanie();
  }

  function padl(p, powod) {
    if (proces !== p) return;
    dbg('pilnowanie klawisza:', powod);
    ubij();
    ustawBlad(KOMUNIKAT);
  }

  function start() {
    let p;
    try {
      p = uruchom('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', skrypt(),
        '-Kod', String(kod), '-Rodzic', String(process.pid)], { windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'] });
    } catch (e) { dbg('pilnowanie klawisza:', e.message); ustawBlad(KOMUNIKAT); return; }
    proces = p;
    tStartu = setTimeout(() => padl(p, 'brak odpowiedzi'), LIMIT_STARTU_MS);
    p.stdin.on('error', () => { /* proces już nie żyje */ });
    p.on('error', (e) => padl(p, e.message));
    p.on('exit', (k) => padl(p, 'koniec, kod ' + k));
    readline.createInterface({ input: p.stdout }).on('line', (linia) => {
      if (proces !== p) return;
      const l = linia.trim();
      if (l === 'gotowy') clearTimeout(tStartu);
      else if (l === 'dol' || l === 'gora') naZmiane(l);
    });
  }

  return {
    // 0 albo kod spoza listy = nie pilnujemy niczego; ten sam kod = bez zmian
    ustaw(nowy) {
      const k = dozwolony(nowy) ? nowy : 0;
      if (k === kod) return;
      ubij();
      ustawBlad('');
      kod = k;
      if (kod) start();
    },
    zatrzymaj() { this.ustaw(0); },
    blad: () => blad
  };
}

module.exports = { utworz, KOMUNIKAT };
