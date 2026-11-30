// Konfigurator pierwszego uruchomienia: flaga `konfiguracjaZrobiona`.
const test = require('node:test');
const assert = require('node:assert/strict');
const K = require('../lib/konfigurator');
const U = require('../lib/ustawienia');

const spakowana = { spakowana: true };

test('świeża instalacja (brak pliku) pokazuje konfigurator', () => {
  const u = K.wczytaj(null);
  assert.equal(u.konfiguracjaZrobiona, false);
  assert.equal(K.czyPokazac(u, spakowana), true);
});

test('starzy użytkownicy (plik bez flagi, także 1.x i uszkodzony) go nie widzą', () => {
  for (const tekst of ['{"wersja":2,"moduly":{"muzyka":true}}', '{"timer":false}', '{uszkodzony', 'null', '']) {
    assert.equal(K.czyPokazac(K.wczytaj(tekst), spakowana), false, tekst);
  }
});

test('niedokończona konfiguracja wraca, ukończona nie', () => {
  const u = K.wczytaj(null);
  assert.equal(K.czyPokazac(K.wczytaj(JSON.stringify(u)), spakowana), true);
  u.konfiguracjaZrobiona = true;
  assert.equal(K.czyPokazac(K.wczytaj(JSON.stringify(u)), spakowana), false);
});

test('WYSPA_KONFIGURATOR=1 wymusza tylko w trybie deweloperskim', () => {
  const u = K.wczytaj('{}');
  assert.equal(K.czyPokazac(u, { wymus: '1', spakowana: false }), true);
  assert.equal(K.czyPokazac(u, { wymus: '1', spakowana: true }), false);
  assert.equal(K.czyPokazac(u, { wymus: undefined, spakowana: false }), false);
});

test('przełączniki konfiguratora to istniejące moduły (bez SZkrO)', () => {
  assert.ok(K.MODULY.every((k) => U.MODULY.includes(k)));
  assert.equal(K.MODULY.includes('szkro'), false);
});
