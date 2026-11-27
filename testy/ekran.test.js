const test = require('node:test');
const assert = require('node:assert');
const { oczyscKsztalt } = require('../lib/ekran');
const { indeks } = require('../lib/linie');

test('kształt wyspy ze strony: poprawny przechodzi, bzdury dostają wartości domyślne lub granice', () => {
  assert.deepStrictEqual(oczyscKsztalt({ w: 580, h: 200, r: 30, y: 0 }), { w: 580, h: 200, r: 30, y: 0 });
  const domyslny = { w: 372, h: 190, r: 40, y: 8 };
  assert.deepStrictEqual(oczyscKsztalt(), domyslny);
  assert.deepStrictEqual(oczyscKsztalt('x'), domyslny);
  assert.deepStrictEqual(oczyscKsztalt({ w: NaN, h: '200', r: Infinity, y: null }), domyslny);
  assert.deepStrictEqual(oczyscKsztalt({ w: 9999, h: -5, r: 500, y: -1 }), { w: 700, h: 20, r: 60, y: 0 });
});

test('kształt powrotu (zwinięta wyspa) jest przekazywany i ograniczany', () => {
  const k = oczyscKsztalt({ w: 372, h: 190, r: 40, y: 8, powrot: { w: 240, h: 36, r: 18, y: 8 } });
  assert.deepStrictEqual(k.powrot, { w: 240, h: 36, r: 18, y: 8 });
  assert.deepStrictEqual(oczyscKsztalt({ powrot: { w: 5, h: 'x' } }).powrot, { w: 100, h: 34, r: 17, y: 8 });
});

// Ekran muzyki kurczy się na środek monitora — wyspa musi stać dokładnie tam (inaczej „przeskakuje”).
test('płótno wyspy leży na środku okna, tak samo w CSS i w JS', () => {
  const plik = (n) => require('node:fs').readFileSync(require('node:path').join(__dirname, '..', n), 'utf8');
  const okno = Number(/const SZEROKOSC_OKNA_WYSPY = (\d+)/.exec(plik('main.js'))[1]);
  const [, szer, x] = /var PLOTNO_W = (\d+), PLOTNO_H = \d+, PLOTNO_X = (\d+)/.exec(plik('okna/wyspa.js')).map(Number);
  const css = /#wyspa \{[^}]*?left: (\d+)px;[^}]*?width: (\d+)px/.exec(plik('okna/wyspa.css'));
  assert.deepStrictEqual([Number(css[1]), Number(css[2])], [x, szer]);
  assert.strictEqual(x * 2 + szer, okno);
});

test('trwająca linia tekstu', () => {
  const linie = [{ czas: 1 }, { czas: 5 }, { czas: 9 }];
  assert.strictEqual(indeks(linie, 0), -1);
  assert.strictEqual(indeks(linie, 1), 0);
  assert.strictEqual(indeks(linie, 8.9), 1);
  assert.strictEqual(indeks(linie, 100), 2);
  assert.strictEqual(indeks([], 3), -1);
});
