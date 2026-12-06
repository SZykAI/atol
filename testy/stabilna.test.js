// Testy czystych funkcji powrotu bety do stabilnej wersji: uruchom `npm test`
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { parsujTasklist, polecenieUsuniecia, sciezkaStabilnej } = require('../lib/stabilna');

test('lista procesów: wykrywa stabilnego Atola, nie myli go z betą', () => {
  const stabilny = '"Atol.exe","1234","Console","1","85 000 K"\r\n"Atol.exe","1300","Console","1","40 000 K"\r\n';
  const beta = '"Atol Beta.exe","999","Console","1","80 000 K"\r\n';
  assert.equal(parsujTasklist(stabilny, 'Atol.exe'), true);
  assert.equal(parsujTasklist(beta, 'Atol.exe'), false);
  assert.equal(parsujTasklist('INFO: Brak uruchomionych zadań spełniających podane kryteria.', 'Atol.exe'), false);
  assert.equal(parsujTasklist('', 'Atol.exe'), false);
});

test('polecenie usunięcia bety: deinstalator obok programu, ciche, kasuje ustawienia bety', () => {
  const p = polecenieUsuniecia('C:\\Users\\X\\AppData\\Local\\Programs\\wyspa-beta\\Atol Beta.exe', 'Atol Beta', 'C:\\Users\\X\\AppData\\Roaming\\wyspa-beta');
  assert.equal(p.odinstalator, path.join('C:\\Users\\X\\AppData\\Local\\Programs\\wyspa-beta', 'Uninstall Atol Beta.exe'));
  assert.match(p.linia, /Uninstall Atol Beta\.exe" \/S/);
  assert.match(p.linia, /rmdir \/s \/q "C:\\Users\\X\\AppData\\Roaming\\wyspa-beta"/);
  // nie dotyka folderu danych stabilnej wersji
  assert.doesNotMatch(p.linia, /Roaming\\wyspa"/);
});

test('ścieżka stabilnej wersji: Programs\\wyspa\\Atol.exe', () => {
  assert.equal(sciezkaStabilnej('C:\\L'), path.join('C:\\L', 'Programs', 'wyspa', 'Atol.exe'));
});

test('powrót kasuje tylko plik instalatora bety', () => {
  const S2 = require('../lib/stabilna');
  assert.ok(S2.instalatorBety('C:\\Pobrane\\Atol-Beta-Instalator.exe'));
  assert.ok(!S2.instalatorBety('C:\\Pobrane\\zdjecia.exe'));
  assert.ok(!S2.instalatorBety('C:\\a & b\\Atol-Beta-Instalator.exe'));
  assert.ok(!S2.instalatorBety(''));
});
