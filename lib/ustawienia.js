/*
 * Wyspa — ustawienia: wartości domyślne, sprawdzanie i przenoszenie starego formatu.
 * Czysta logika (bez Electrona i bez dysku), dzięki czemu można ją przetestować: `npm test`.
 *
 * Format (wersja 2):
 * {
 *   wersja: 2,
 *   moduly:        { muzyka, tekst, bateria, procesor, glosnosc, timer, schowek, szkro } — co wyspa w ogóle pokazuje
 *                  (tekst = tekst piosenki z lrclib.net; domyślnie wyłączony, bo wysyła dane o utworze;
 *                  szkro = lokalny asystent, domyślnie wyłączony, bo potrzebuje modelu i dużo pamięci)
 *   szkro:         { folder: string, klawisz: number, glos: bool, internet: bool } — internet = odpowiedzi
 *                  z Wikipedii i Open-Meteo (domyślnie nie); folder z llama.cpp, whisper i modelami
 *                  (pusty = domyślny, lib/szkro/silnik.js); klawisz = kod klawisza lub przycisku myszy
 *                  (lib/szkro/klawisze.js, 0 = brak); glos = czytanie odpowiedzi na głos (domyślnie nie)
 *   powiadomienia: { timer, bateria, glosnosc, ladowanie, aktualizacja } — które powiadomienia są włączone
 *                  (aktualizacja = „Aktualizacja gotowa” z przyciskami; samo sprawdzanie to osobne pole niżej)
 *   wyglad:        { styl: 'pastylka' | 'notch' }                   — pastylka lewituje, notch jest przy krawędzi
 *   minutnik:      { dzwiek: bool, wlasny: 1–180 } — dźwięk na koniec i ostatni własny czas (minuty)
 *   aktualizacje:  bool       — automatyczne sprawdzanie i pobieranie aktualizacji (4.2), domyślnie włączone
 *   autostartUstawiony: bool  — czy aplikacja już raz ustawiła autostart domyślnie (żeby nie nadpisywać
 *                               wyboru użytkownika przy każdym starcie)
 *   konfiguracjaZrobiona: bool — czy konfigurator pierwszego uruchomienia jest za nami (lib/konfigurator.js)
 * }
 * Sam autostart nie jest tu zapisywany: jego stan trzyma Windows (rejestr), aplikacja tylko go czyta.
 * Nieznane pola (np. "wyzwalacz" z 3.0 i "unikanie" z 3.2 — usunięte funkcje) są pomijane.
 */

const M = require('./minutnik');
const MARKA = require('./marka');
const K = require('./szkro/klawisze');

const MODULY = ['muzyka', 'tekst', 'bateria','procesor', 'glosnosc', 'timer', 'schowek', 'szkro'];
const POWIADOMIENIA = ['timer', 'bateria', 'glosnosc', 'ladowanie', 'aktualizacja'];
const STYLE = ['pastylka', 'notch'];
const DODATKI = ['chowaj', 'zegar'];      // 4.5: chowanie przy zmaksymalizowanym oknie, zegar w spoczynku
const MATERIALY = ['czarny', 'szklo'];   // 4.5 beta: czarna wyspa albo półprzezroczyste szkło

// W spoczynku wyspa jest pustą pastylką: domyślnie włączona jest muzyka i schowek na pliki (4.1) —
// schowek nic nie pokazuje na zwiniętej wyspie, dopóki ktoś nie przeciągnie na nią pliku.
function domyslne() {
  return {
    wersja: 2,
    moduly: { muzyka: true, tekst: false, bateria: false,procesor: false, glosnosc: false, timer: false, schowek: true, szkro: false },
    powiadomienia: { timer: true, bateria: true, glosnosc: true, ladowanie: true, aktualizacja: true },
    // beta od razu pokazuje nowości: szkło, chowanie przy zmaksymalizowanym oknie i zegar
    wyglad: { styl: 'pastylka', material: MARKA.BETA ? 'szklo' : 'czarny', chowaj: MARKA.BETA, zegar: MARKA.BETA },
    minutnik: { dzwiek: true, wlasny: M.DOMYSLNY },
    aktualizacje: true,
    szkro: { folder: '', klawisz: 0, glos: false, internet: false, pytano: false },
    jezyk: '',                 // 'pl' | 'en'; pusty = jeszcze nie wybrany (main.js bierze domyślny)
    autostartUstawiony: false,
    konfiguracjaZrobiona: false
  };
}

// Z dowolnego obiektu (wczytanego z pliku) robi poprawne ustawienia.
function normalizuj(wejscie) {
  const u = domyslne();
  if (!wejscie || typeof wejscie !== 'object') return u;

  // Wersja 1.x zapisywała płasko same powiadomienia: { timer, bateria, glosnosc, ladowanie }
  const stary = !wejscie.moduly && !wejscie.powiadomienia;
  const zrodloPowiad = stary ? wejscie : wejscie.powiadomienia;

  if (zrodloPowiad && typeof zrodloPowiad === 'object') {
    for (const k of POWIADOMIENIA) if (typeof zrodloPowiad[k] === 'boolean') u.powiadomienia[k] = zrodloPowiad[k];
  }
  if (wejscie.moduly && typeof wejscie.moduly === 'object') {
    for (const k of MODULY) if (typeof wejscie.moduly[k] === 'boolean') u.moduly[k] = wejscie.moduly[k];
  }
  if (wejscie.jezyk === 'pl' || wejscie.jezyk === 'en') u.jezyk = wejscie.jezyk;
  if (typeof wejscie.aktualizacje === 'boolean') u.aktualizacje = wejscie.aktualizacje;
  if (typeof wejscie.autostartUstawiony === 'boolean') u.autostartUstawiony = wejscie.autostartUstawiony;
  if (typeof wejscie.konfiguracjaZrobiona === 'boolean') u.konfiguracjaZrobiona = wejscie.konfiguracjaZrobiona;
  if (wejscie.wyglad && STYLE.includes(wejscie.wyglad.styl)) u.wyglad.styl = wejscie.wyglad.styl;
  if (wejscie.wyglad && MATERIALY.includes(wejscie.wyglad.material)) u.wyglad.material = wejscie.wyglad.material;
  for (const k of DODATKI) if (wejscie.wyglad && typeof wejscie.wyglad[k] === 'boolean') u.wyglad[k] = wejscie.wyglad[k];
  if (wejscie.minutnik && typeof wejscie.minutnik === 'object') {
    if (typeof wejscie.minutnik.dzwiek === 'boolean') u.minutnik.dzwiek = wejscie.minutnik.dzwiek;
    u.minutnik.wlasny = M.ogranicz(wejscie.minutnik.wlasny);
  }
  if (wejscie.szkro && typeof wejscie.szkro === 'object') {
    if (typeof wejscie.szkro.folder === 'string') u.szkro.folder = wejscie.szkro.folder.trim();
    if (K.dozwolony(wejscie.szkro.klawisz)) u.szkro.klawisz = wejscie.szkro.klawisz;
    if (typeof wejscie.szkro.glos === 'boolean') u.szkro.glos = wejscie.szkro.glos;
    if (typeof wejscie.szkro.internet === 'boolean') u.szkro.internet = wejscie.szkro.internet;
    if (typeof wejscie.szkro.pytano === 'boolean') u.szkro.pytano = wejscie.szkro.pytano;
  }
  return u;
}

// Czy zdarzenie z monitora (lib/zdarzenia.js) albo koniec minutnika ma się pokazać na wyspie.
// Powiadomienia są NIEZALEŻNE od modułów: decyduje tylko przełącznik danego powiadomienia.
// (Moduły mówią, co wyspa pokazuje na stałe; powiadomienia działają nawet przy wszystkich modułach wyłączonych.)
function czyPokazac(ustawienia, typZdarzenia) {
  if (!POWIADOMIENIA.includes(typZdarzenia)) return false;
  return !!ustawienia.powiadomienia[typZdarzenia];
}

// Czy trzeba w ogóle czytać baterię / głośność (dla kafelka modułu albo dla powiadomień).
function potrzebaBaterii(u) { return !!(u.moduly.bateria || u.powiadomienia.bateria || u.powiadomienia.ladowanie); }
function potrzebaGlosnosci(u) { return !!(u.moduly.glosnosc || u.powiadomienia.glosnosc); }

module.exports = { MODULY, POWIADOMIENIA, STYLE, MATERIALY, DODATKI, domyslne, normalizuj, czyPokazac, potrzebaBaterii, potrzebaGlosnosci };
