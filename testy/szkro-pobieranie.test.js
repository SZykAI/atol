// Pobieranie SZkrO: dwie zaszyfrowane części, wznawianie po urwaniu, sprawdzanie skrótu, zip.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const P = require('../lib/szkro/pobieranie');
const PLIKI = require('../lib/szkro/pliki');

const skrot = (b) => crypto.createHash('sha256').update(b).digest('hex');
const MODEL = crypto.randomBytes(64 * 1024);
const POL = MODEL.length / 2;
const CZESCI = [0, POL].map((od) => PLIKI.szyfr(od).update(MODEL.subarray(od, od + POL)));
const ZESTAW = [{
  nazwa: 'model', cel: 'model/m.gguf', bajty: MODEL.length, sha256: skrot(MODEL), szyfr: PLIKI.szyfr,
  czesci: [{ adres: 'a', bajty: POL }, { adres: 'b', bajty: POL }]
}];

// udawany serwer: porcje po 5000 bajtów; urwij: [adres, ile bajtów] raz zrywa połączenie
function serwer({ urwij = null, bezWznawiania = false, dane = { a: CZESCI[0], b: CZESCI[1] } } = {}) {
  const zapytania = [];
  let zostalo = urwij;
  const pobierz = async (adres, { headers }) => {
    const od = !bezWznawiania && headers.Range ? Number(/\d+/.exec(headers.Range)[0]) : 0;
    zapytania.push([adres, headers.Range || '']);
    let reszta = dane[adres].subarray(od);
    const urwane = zostalo && zostalo[0] === adres;
    if (urwane) { reszta = reszta.subarray(0, zostalo[1]); zostalo = null; }
    const body = new ReadableStream({
      start(c) { for (let i = 0; i < reszta.length; i += 5000) c.enqueue(new Uint8Array(reszta.subarray(i, i + 5000))); c.close(); }
    });
    return { status: od ? 206 : 200, body };
  };
  return { pobierz, zapytania };
}
const folder = () => fs.mkdtempSync(path.join(os.tmpdir(), 'atol-pob-'));
const nowy = (k, s, dodatki = {}) => P.utworz({ folder: () => k, pobierz: s.pobierz, zestaw: ZESTAW, przerwy: [1, 1], wolneMiejsce: async () => 1e12, ...dodatki });

test('pobieranie SZkrO: dwie części składają się w oryginalny model', async () => {
  const k = folder(), s = serwer(), p = nowy(k, s);
  assert.equal(await p.start(), true);
  assert.deepEqual(fs.readFileSync(path.join(k, 'model/m.gguf')), MODEL);
  assert.equal(p.stan().komplet, true);
  fs.rmSync(k, { recursive: true, force: true });
});

test('pobieranie SZkrO: po urwanym połączeniu wznawia od wielokrotności 16', async () => {
  const k = folder(), s = serwer({ urwij: ['b', 1234] }), p = nowy(k, s);
  assert.equal(await p.start(), true);
  assert.deepEqual(fs.readFileSync(path.join(k, 'model/m.gguf')), MODEL);
  assert.deepEqual(s.zapytania, [['a', ''], ['b', ''], ['b', 'bytes=1232-']]);
  fs.rmSync(k, { recursive: true, force: true });
});

test('pobieranie SZkrO: serwer bez wznawiania — część od początku', async () => {
  const k = folder(), s = serwer({ urwij: ['a', 20000], bezWznawiania: true }), p = nowy(k, s);
  assert.equal(await p.start(), true);
  assert.deepEqual(fs.readFileSync(path.join(k, 'model/m.gguf')), MODEL);
  fs.rmSync(k, { recursive: true, force: true });
});

test('pobieranie SZkrO: zły skrót — plik skasowany, czytelny błąd', async () => {
  const zepsute = Buffer.from(CZESCI[1]); zepsute[7] ^= 1;
  const k = folder(), p = nowy(k, serwer({ dane: { a: CZESCI[0], b: zepsute } }));
  assert.equal(await p.start(), false);
  assert.match(p.stan().blad, /uszkodzony/);
  assert.equal(fs.existsSync(path.join(k, 'model/m.gguf')), false);
  assert.equal(fs.existsSync(path.join(k, 'model/m.gguf.part')), false);
  fs.rmSync(k, { recursive: true, force: true });
});

test('pobieranie SZkrO: za mało miejsca', async () => {
  const k = folder(), s = serwer(), p = nowy(k, s, { wolneMiejsce: async () => 1000 });
  assert.equal(await p.start(), false);
  assert.match(p.stan().blad, /Za mało miejsca/);
  assert.equal(s.zapytania.length, 0);
  fs.rmSync(k, { recursive: true, force: true });
});

test('pobieranie SZkrO: zip rozpakowany do folderu programu (także z katalogiem w środku)', async () => {
  const zip = Buffer.from('udawany zip');
  const zestaw = [{
    nazwa: 'program', cel: 'pobieranie/x.zip', bajty: zip.length, sha256: skrot(zip), czesci: [{ adres: 'z', bajty: zip.length }],
    rozpakuj: { do: 'whisper/program', program: 'x.exe' }
  }];
  const k = folder();
  const p = nowy(k, serwer({ dane: { z: zip } }), {
    zestaw,
    rozpakuj: async (_zip, cel) => { fs.mkdirSync(path.join(cel, 'Release')); fs.writeFileSync(path.join(cel, 'Release', 'x.exe'), 'x'); }
  });
  assert.equal(await p.start(), true);
  assert.equal(fs.existsSync(path.join(k, 'whisper/program/x.exe')), true);
  assert.equal(fs.existsSync(path.join(k, 'pobieranie')), false);
  fs.rmSync(k, { recursive: true, force: true });
});

test('pobieranie SZkrO: lista plików zgadza się z modelem', () => {
  assert.equal(PLIKI.CZESCI.reduce((n, c) => n + c.bajty, 0), PLIKI.MODEL.bajty);
  for (const c of PLIKI.CZESCI) assert.match(c.sha256, /^[0-9a-f]{64}$/);
  for (const p of P.ZESTAW) { assert.match(p.sha256, /^[0-9a-f]{64}$/); assert.equal(p.czesci.reduce((n, c) => n + c.bajty, 0), p.bajty); }
});
