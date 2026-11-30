/*
 * Konfigurator pierwszego uruchomienia — kiedy się pokazuje (czysta logika, testy w testy/).
 * Tylko przy świeżej instalacji: przy starcie nie ma pliku ustawień. Flaga `konfiguracjaZrobiona` = false
 * zostaje w pliku, dopóki okno nie zostanie zamknięte. Starzy użytkownicy (plik bez flagi) go nie widzą.
 */
const U = require('./ustawienia');

// przełączniki w kroku „Moduły” (SZkrO ma osobny krok)
const MODULY = ['muzyka', 'schowek', 'timer', 'bateria', 'glosnosc'];

// tekst: zawartość ustawienia.json; null = pliku nie ma → ustawienia z flagą
function wczytaj(tekst) {
  if (tekst === null) return U.domyslne();
  let zapisane = null;
  try { zapisane = JSON.parse(tekst); } catch (e) { /* uszkodzony plik — to nie jest świeża instalacja */ }
  const u = U.normalizuj(zapisane);
  u.konfiguracjaZrobiona = !(zapisane && zapisane.konfiguracjaZrobiona === false);
  return u;
}

// wymus: zmienna WYSPA_KONFIGURATOR — działa tylko w trybie deweloperskim
function czyPokazac(ustawienia, { wymus, spakowana } = {}) {
  return !ustawienia.konfiguracjaZrobiona || (!spakowana && wymus === '1');
}

module.exports = { MODULY, wczytaj, czyPokazac };
