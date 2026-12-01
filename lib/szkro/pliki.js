// Atol — studio SZykAI
// Pliki SZkrO do pobrania: model w dwóch zaszyfrowanych częściach. To NIE jest zabezpieczenie (klucz leży tutaj, w kodzie).
// Chodzi tylko o to, żeby przypadkiem znalezione pliki nie dawały się uruchomić poza Atolem.
const crypto = require('crypto');

const ADRES = 'https://github.com/SZykAI/xgisiihab-777/releases/download/v0/';
const CZESCI = [
  { nazwa: 'qzv-a2628d4a3b.bin', bajty: 1439443408, sha256: '3fed7e6b31f7b1e9b0ee757ae30b66aca092c353aee7a7b380e370f888960cdc' },
  { nazwa: 'qzv-b611f6e253.bin', bajty: 1439443408, sha256: '6af9a3e99d92d4350d414cb51fb9ad7c981614487008f2f8a2d63901a891752b' }
];
const MODEL = { bajty: 2878886816, sha256: 'c9d501c9b87542682e7c801985632326cd67a35f1c6f0caf273e67b33a2a86f2' };
const KLUCZ = Buffer.from('819388b049898643269a111a00febe9d45af5d3dfe1186eff5eef391378eb448', 'hex');
const POCZATEK = BigInt('0x2e29a6b179f6cccd51b56806ecb78351');

// szyfruje i odszyfrowuje tak samo (AES-256-CTR); miejsce = pozycja w całym pliku modelu, podzielna przez 16
function szyfr(miejsce) {
  if (!Number.isSafeInteger(miejsce) || miejsce < 0 || miejsce % 16) throw new Error('złe miejsce: ' + miejsce);
  const licznik = (POCZATEK + BigInt(miejsce / 16)) % (1n << 128n);
  return crypto.createDecipheriv('aes-256-ctr', KLUCZ, Buffer.from(licznik.toString(16).padStart(32, '0'), 'hex'));
}

module.exports = { ADRES, CZESCI, MODEL, szyfr };
