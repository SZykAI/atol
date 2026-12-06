/*
 * Atol — nazwa aplikacji i autor w jednym miejscu.
 * (Atol = koralowa wyspa w kształcie pierścienia — dynamiczna wyspa na górze ekranu.)
 * Żeby zmienić nazwę: tu + "productName" i "shortcutName" w package.json.
 */
// Wersja BETA (instalator z build/beta-config.json ustawia w package.json atolBeta: true) to OSOBNA aplikacja obok stabilnej:
// inna nazwa, identyfikator, folder ustawień i wpis autostartu — stabilna wersja nie jest ruszana.
let BETA = false;
try { BETA = !!require('../package.json').atolBeta; } catch (e) { /* brak package.json */ }

const BAZA = {
  NAZWA: 'Atol',
  STUDIO: 'SZykAI',
  OPIS: 'Dynamiczna wyspa na górze ekranu Windows',
  ID: 'pl.wyspa.app',                  // identyfikator systemowy — bez zmian, żeby aktualizacja zastąpiła starą wersję
  FOLDER_DANYCH: 'wyspa',              // %APPDATA%\wyspa — bez zmian, żeby zostały ustawienia z poprzednich wersji
  AUTOSTART: 'Atol',                   // nazwa wpisu w autostarcie Windows
  STARE_AUTOSTARTY: ['Wyspa']          // wpisy z poprzednich wersji — przenosimy je na nową nazwę
};

module.exports = BETA
  ? Object.assign({}, BAZA, { BETA: true, NAZWA: 'Atol Beta', ID: 'pl.wyspa.beta', FOLDER_DANYCH: 'wyspa-beta', AUTOSTART: 'Atol Beta', STARE_AUTOSTARTY: [] })
  : Object.assign({ BETA: false }, BAZA);
