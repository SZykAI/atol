// Atol — studio SZykAI
// SZkrO: to, co kazano zapamiętać. Plik szkro-pamiec.json w folderze danych, najnowsze na początku.
// Format: { wersja: 1, wpisy: [ { tekst, dodano } ] }

const fs = require('fs');
const path = require('path');

const LIMIT = 50;
const ZNAKI = 300;

const oczysc = (t) => String(t || '').replace(/\s+/g, ' ').trim().slice(0, ZNAKI).trim();
const klucz = (t) => oczysc(t).toLowerCase().replace(/[.!]+$/, '');

function normalizuj(wejscie) {
  const zrodlo = wejscie && Array.isArray(wejscie.wpisy) ? wejscie.wpisy : [];
  const lista = [];
  for (const w of zrodlo) {
    if (!w || typeof w.tekst !== 'string' || !oczysc(w.tekst)) continue;
    if (lista.some((x) => klucz(x.tekst) === klucz(w.tekst))) continue;
    lista.push({ tekst: oczysc(w.tekst), dodano: Number.isFinite(w.dodano) ? w.dodano : 0 });
    if (lista.length >= LIMIT) break;
  }
  return lista;
}

// plik: funkcja zwracająca ścieżkę (folder danych znamy dopiero w działającej aplikacji)
function utworz({ plik, dbg = () => {} }) {
  let lista = null;

  function wczytaj() {
    if (lista) return lista;
    try { lista = normalizuj(JSON.parse(fs.readFileSync(plik(), 'utf8'))); }
    catch (e) { lista = []; }
    return lista;
  }

  function zapisz(nowa) {
    lista = nowa;
    try {
      const p = plik();
      fs.mkdirSync(path.dirname(p), { recursive: true });
      fs.writeFileSync(p + '.tmp', JSON.stringify({ wersja: 1, wpisy: lista }, null, 2), 'utf8');
      fs.renameSync(p + '.tmp', p);
      return true;
    } catch (e) { dbg('zapis pamięci:', e.message); return false; }
  }

  return {
    teksty: () => wczytaj().map((w) => w.tekst),
    // → zapisany tekst albo null (pusty lub już jest)
    dodaj(tekst, teraz = Date.now()) {
      const t = oczysc(tekst);
      if (!t || wczytaj().some((w) => klucz(w.tekst) === klucz(t))) return null;
      zapisz([{ tekst: t, dodano: teraz }, ...wczytaj()].slice(0, LIMIT));
      return t;
    },
    usun(teksty) {
      const precz = new Set(teksty.map(klucz));
      const nowa = wczytaj().filter((w) => !precz.has(klucz(w.tekst)));
      const ile = wczytaj().length - nowa.length;
      if (ile) zapisz(nowa);
      return ile;
    }
  };
}

module.exports = { LIMIT, ZNAKI, normalizuj, utworz };
