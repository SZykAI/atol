// Atol — studio SZykAI
// SZkrO: jedyne miejsce, w którym asystent rusza system. Dostaje stałe adresy i nazwy programów
// (polecenia.js) albo skróty znalezione tu w menu Start — tekst użytkownika trafia tylko do zakodowanego
// adresu wyszukiwarki, nigdy do powłoki. Polecenia systemowe to stałe skrypty (execFile, bez powłoki).

const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn, execFile } = require('child_process');
const { blad } = require('./silnik');

// → to, co program wypisał; błąd, gdy zakończył się niepowodzeniem
function wykonajPlik(plik, argumenty, opcje) {
  return new Promise((ok, nie) => {
    execFile(plik, argumenty, { windowsHide: true, timeout: 20000, ...opcje },
      (e, wyjscie) => (e ? nie(e) : ok(String(wyjscie))));
  });
}

// Stałe skrypty PowerShella — bez cudzysłowów i bez żadnego tekstu od użytkownika.
const PS_USPIJ = "Add-Type -AssemblyName System.Windows.Forms; " +
  "if (-not [System.Windows.Forms.Application]::SetSuspendState('Suspend', $false, $false)) { exit 1 }";
const PS_PULPIT = "$ErrorActionPreference = 'Stop'; (New-Object -ComObject Shell.Application).MinimizeAll()";
const PS_JASNOSC = "$ErrorActionPreference = 'Stop'; " +
  '(Get-CimInstance -Namespace root/WMI -ClassName WmiMonitorBrightness | Where-Object Active | ' +
  'Select-Object -First 1).CurrentBrightness';
// poziom idzie przez zmienną środowiskową, więc sam skrypt się nie zmienia
const PS_USTAW_JASNOSC = "$ErrorActionPreference = 'Stop'; " +
  '$m = @(Get-CimInstance -Namespace root/WMI -ClassName WmiMonitorBrightnessMethods | Where-Object Active); ' +
  'if ($m.Count -eq 0) { exit 2 }; ' +
  '$m | ForEach-Object { Invoke-CimMethod -InputObject $_ -MethodName WmiSetBrightness ' +
  '-Arguments @{ Timeout = [uint32]1; Brightness = [byte]$env:ATOL_JASNOSC } | Out-Null }';

// oba foldery „Programy” z menu Start: wspólny i użytkownika
function folderyStartu() {
  const programy = ['Microsoft', 'Windows', 'Start Menu', 'Programs'];
  return [process.env.ProgramData || 'C:\\ProgramData',
    process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming')].map((f) => path.join(f, ...programy));
}

// skróty .lnk z folderu i podfolderów; folder, którego nie da się odczytać, pomijamy
async function skroty(folder, glebia = 0) {
  let wpisy;
  try { wpisy = await fs.promises.readdir(folder, { withFileTypes: true }); } catch (e) { return []; }
  const wynik = [];
  for (const w of wpisy) {
    const sciezka = path.join(folder, w.name);
    if (w.isDirectory() && glebia < 4) wynik.push(...await skroty(sciezka, glebia + 1));
    else if (w.isFile() && /\.lnk$/i.test(w.name)) wynik.push({ nazwa: w.name.slice(0, -4), sciezka });
  }
  return wynik;
}

function utworz({ shell, loudness, odczytajGlosnosc, nazwaDlaProtokolu = () => '', foldery = folderyStartu(),
  wykonaj = wykonajPlik, przechwycEkran, folderObrazow, teraz = () => new Date() }) {
  const windows = process.env.SystemRoot || 'C:\\Windows';
  const powershell = path.join(windows, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
  const ps = (skrypt, opcje) => wykonaj(powershell, ['-NoProfile', '-NonInteractive', '-Command', skrypt], opcje);
  const zrob = async (praca, komunikat) => {
    try { await praca(); } catch (e) { throw blad(komunikat); }
  };

  // program bez argumentów, niezależny od Atola (nie zamknie się razem z nim)
  function odpal(plik) {
    return new Promise((ok, nie) => {
      const p = spawn(plik, [], { detached: true, stdio: 'ignore', cwd: os.homedir() });
      p.once('error', nie);
      p.once('spawn', () => { p.unref(); ok(); });
    });
  }

  async function przezPowloke(sciezka) {
    const problem = await shell.openPath(sciezka);
    if (problem) throw blad('Nie udało się tego otworzyć.');
  }

  return {
    glosnosc: odczytajGlosnosc,
    async ustawGlosnosc(poziom) {
      await loudness.setVolume(poziom);
      if (poziom > 0) await loudness.setMuted(false);
    },
    wycisz: (czy) => loudness.setMuted(czy),

    otworzAdres: (adres) => shell.openExternal(adres),

    // czy jakiś program obsługuje adresy spotify:
    maSpotify() {
      try { return !!nazwaDlaProtokolu('spotify://'); } catch (e) { return false; }
    },

    // → [{ nazwa, sciezka }] — wszystko z menu Start
    programy: async () => (await Promise.all(foldery.map((f) => skroty(f)))).flat(),
    // tylko ścieżka zwrócona przez programy()
    otworzSkrot: przezPowloke,

    async uruchomProgram(nazwa) {
      // pełna ścieżka z folderu Windows, a gdy tam pliku nie ma (np. Paint w Windows 11) — sama nazwa
      const pelna = [path.join(windows, 'System32', nazwa), path.join(windows, nazwa)].find((p) => fs.existsSync(p));
      try { await odpal(pelna || nazwa); }
      catch (e) {
        if (!pelna) throw blad('Nie udało się tego otworzyć.');
        await przezPowloke(pelna);        // Menedżer zadań wymaga uruchomienia przez powłokę (uprawnienia)
      }
    },

    async otworzTerminal() {
      try { await odpal('wt.exe'); }
      catch (e) { await przezPowloke(powershell); }
    },

    zablokuj: () => zrob(() => wykonaj(path.join(windows, 'System32', 'rundll32.exe'), ['user32.dll,LockWorkStation']),
      'Nie udało się zablokować komputera.'),

    // bez limitu czasu: proces kończy się dopiero po wybudzeniu komputera
    uspij: () => zrob(() => ps(PS_USPIJ, { timeout: 0 }), 'Nie udało się uśpić komputera.'),

    pokazPulpit: () => zrob(() => ps(PS_PULPIT), 'Nie udało się zminimalizować okien.'),

    // → 0–100 albo null, gdy ekran nie podaje jasności (zwykle zewnętrzny monitor)
    async jasnosc() {
      try {
        const tekst = String(await ps(PS_JASNOSC)).trim();
        return /^\d{1,3}$/.test(tekst) && Number(tekst) <= 100 ? Number(tekst) : null;
      } catch (e) { return null; }
    },

    // → false, gdy się nie dało
    async ustawJasnosc(poziom) {
      if (!Number.isFinite(poziom)) return false;
      const n = Math.max(0, Math.min(100, Math.round(poziom)));
      try {
        await ps(PS_USTAW_JASNOSC, { env: { ...process.env, ATOL_JASNOSC: String(n) } });
        return true;
      } catch (e) { return false; }
    },

    // zapisuje PNG w Obrazy\Zrzuty ekranu → nazwa pliku
    async zrzutEkranu() {
      const nieUdalo = 'Nie udało się zrobić zrzutu ekranu.';
      let nazwa;
      await zrob(async () => {
        const png = await przechwycEkran();
        if (!png || !png.length) throw new Error('pusty obraz');
        const folder = path.join(folderObrazow(), 'Zrzuty ekranu');
        await fs.promises.mkdir(folder, { recursive: true });
        const d = teraz(), dwa = (n) => String(n).padStart(2, '0');
        const baza = 'Zrzut ekranu ' + d.getFullYear() + '-' + dwa(d.getMonth() + 1) + '-' + dwa(d.getDate()) + ' ' +
          dwa(d.getHours()) + '.' + dwa(d.getMinutes()) + '.' + dwa(d.getSeconds());
        for (let i = 1; !nazwa; i++) {
          const proba = baza + (i > 1 ? ' (' + i + ')' : '') + '.png';
          try {
            await fs.promises.writeFile(path.join(folder, proba), png, { flag: 'wx' });   // nie nadpisujemy
            nazwa = proba;
          } catch (e) { if (e.code !== 'EEXIST' || i >= 100) throw e; }
        }
      }, nieUdalo);
      return nazwa;
    },

    // tylko odczyt
    async zasoby() {
      let dysk = null;
      try {
        const s = await fs.promises.statfs('C:\\');
        dysk = { wolne: s.bavail * s.bsize, razem: s.blocks * s.bsize };
      } catch (e) { /* bez dysku też odpowiemy */ }
      return { ramWolne: os.freemem(), ramRazem: os.totalmem(), dysk };
    }
  };
}

module.exports = { utworz };
