const test = require('node:test');
const assert = require('node:assert');
const { oczysc, wybierz } = require('../lib/okladki');

test('czyszczenie nazw z YouTube', () => {
  assert.deepStrictEqual(oczysc('Zespół - Nocny rejs (Official Video) [4K]', 'Jakiś Kanał'),
    { tytul: 'Nocny rejs', wykonawca: 'Zespół' });
  assert.deepStrictEqual(oczysc('Nocny rejs', 'Zespół - Topic'), { tytul: 'Nocny rejs', wykonawca: 'Zespół' });
});

test('okładka tylko przy zgodnym tytule i wykonawcy, w dużym rozmiarze', () => {
  const wynik = (trackName, artistName) => ({ trackName, artistName, artworkUrl100: 'https://is1-ssl.mzstatic.com/a/100x100bb.jpg' });
  const szukane = { tytul: 'Nocny rejs', wykonawca: 'Zespół' };
  assert.strictEqual(wybierz([wynik('Nocny Rejs', 'Zespol')], szukane), 'https://is1-ssl.mzstatic.com/a/1000x1000bb.jpg');
  assert.strictEqual(wybierz([wynik('Nocny rejs', 'Ktoś inny')], szukane), null);
  assert.strictEqual(wybierz([wynik('Dzienny rejs', 'Zespół')], szukane), null);
  assert.strictEqual(wybierz([{ trackName: 'Nocny rejs', artistName: 'Zespół', artworkUrl100: 'http://zly.example/100x100bb.jpg' }], szukane), null);
});
