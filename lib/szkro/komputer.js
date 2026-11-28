// Atol — studio SZykAI
// SZkrO: jedyne miejsce, w którym asystent rusza system. Dostaje wyłącznie stałe adresy i nazwy programów
// (polecenia.js) — tekst użytkownika trafia tylko do zakodowanego adresu wyszukiwarki, nigdy do powłoki.

const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const { blad } = require('./silnik');

function utworz({ shell, loudness, odczytajGlosnosc }) {
  const windows = process.env.SystemRoot || 'C:\\Windows';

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
      catch (e) { await przezPowloke(path.join(windows, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe')); }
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
