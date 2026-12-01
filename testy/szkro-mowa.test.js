// Testy mowy i klawisza SZkrO (bez mikrofonu, dźwięku i prawdziwych procesów): uruchom `npm test`
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { EventEmitter } = require('events');
const { PassThrough } = require('stream');
const WAV = require('../lib/szkro/wav');
const MOWA = require('../lib/szkro/mowa');
const K = require('../lib/szkro/klawisze');
const STRAZNIK = require('../lib/szkro/straznik');
const { domyslne, normalizuj } = require('../lib/ustawienia');

// zmyślone nagranie: ton o podanej głośności
function nagranie(sekundy, glosnosc) {
  const probki = new Float32Array(Math.round(sekundy * 16000));
  for (let i = 0; i < probki.length; i++) probki[i] = glosnosc * Math.sin(i / 6);
  return Buffer.from(WAV.zloz(probki));
}

// udawany proces: nic nie uruchamia
function atrapa() {
  const p = new EventEmitter();
  p.stdout = new PassThrough();
  p.stdin = new PassThrough();
  p.zabity = false;
  p.kill = () => { p.zabity = true; setImmediate(() => p.emit('close', null)); };
  return p;
}

test('WAV: 16 kHz mono 16 bit, najwyżej 30 s; głośność i długość', () => {
  const b = nagranie(1, 0.5);
  assert.equal(b.length, 44 + 32000);
  assert.equal(b.readUInt32LE(24), 16000);
  assert.equal(b.readUInt16LE(22), 1);
  const a = MOWA.analizujWav(b);
  assert.equal(a.sekundy, 1);
  assert.ok(a.glosnosc > 0.3 && a.glosnosc < 0.4);
  assert.equal(MOWA.analizujWav(nagranie(40, 0.1)).sekundy, 30);
  assert.ok(MOWA.analizujWav(nagranie(1, 0.002)).glosnosc < MOWA.PROG_CISZY);
  assert.equal(MOWA.analizujWav(Buffer.from('to nie jest dźwięk, tylko zwykły długi napis do testu')), null);
  assert.equal(MOWA.analizujWav(b.subarray(0, 1000)), null);
});

test('okno analizy i argumenty whispera', () => {
  assert.equal(MOWA.oknoAnalizy(1), 768);
  assert.equal(MOWA.oknoAnalizy(20), 1064);
  assert.equal(MOWA.oknoAnalizy(30), 1500);
  assert.deepEqual(MOWA.argumenty('m.bin', 2, 'n.wav'),
    ['-m', 'm.bin', '-l', 'pl', '-t', '4', '-nt', '-np', '-ac', '768', '-f', 'n.wav']);
});

test('filtr tekstu: znaczniki w nawiasach i zmyślenia ciszy', () => {
  assert.equal(MOWA.oczysc(' [muzyka] Ustaw minutnik na pięć minut. (śmiech)\n'), 'Ustaw minutnik na pięć minut.');
  assert.equal(MOWA.oczysc('Napisy stworzone przez społeczność Amara.org'), '');
  assert.equal(MOWA.oczysc('Dziękuję za uwagę.'), '');
  assert.equal(MOWA.oczysc('Która godzina? Dziękuję za oglądanie!'), 'Która godzina?');
  assert.equal(MOWA.oczysc('*cisza* ...'), '');
  assert.equal(MOWA.oczysc('Włącz napisy w filmie'), 'Włącz napisy w filmie');
});

test('rozpoznawanie: cisza bez whispera, plik zawsze skasowany, jedno naraz', async () => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'szkro-mowa-test-'));
  const temp = path.join(folder, 'temp');
  for (const p of ['whisper/program/whisper-cli.exe', 'whisper/model/ggml-small.bin']) {
    fs.mkdirSync(path.dirname(path.join(folder, p)), { recursive: true });
    fs.writeFileSync(path.join(folder, p), '');
  }
  const procesy = [];
  let start = null;
  const m = MOWA.utworz({
    folder: () => folder, folderTemp: () => temp,
    uruchom: (program, args, opcje) => {
      const p = Object.assign(atrapa(), { args, opcje });
      procesy.push(p);
      setImmediate(() => start());
      return p;
    }
  });
  const uruchomiony = () => new Promise((ok) => { start = ok; });

  assert.deepEqual(await m.rozpoznaj(nagranie(0.2, 0.5)), { tekst: '' });
  assert.deepEqual(await m.rozpoznaj(nagranie(1, 0)), { tekst: '' });
  assert.equal(procesy.length, 0);

  let czekaj = uruchomiony();
  const pierwsze = m.rozpoznaj(new Uint8Array(nagranie(1, 0.3)));
  await assert.rejects(m.rozpoznaj(nagranie(1, 0.3)), /poprzednie/);
  await czekaj;
  const plik = procesy[0].args[procesy[0].args.indexOf('-f') + 1];
  assert.ok(fs.existsSync(plik));
  assert.equal(procesy[0].opcje.shell, undefined);
  procesy[0].stdout.write('Cześć.\n');
  setImmediate(() => procesy[0].emit('close', 0));
  assert.deepEqual(await pierwsze, { tekst: 'Cześć.' });
  assert.ok(!fs.existsSync(plik));

  czekaj = uruchomiony();
  const przerwane = m.rozpoznaj(nagranie(1, 0.3));
  await czekaj;
  m.zatrzymaj();
  await assert.rejects(przerwane);
  assert.ok(procesy[1].zabity);
  assert.deepEqual(fs.readdirSync(temp), []);

  fs.writeFileSync(path.join(temp, 'atol-mowa-0a1b.wav'), '');
  fs.writeFileSync(path.join(temp, 'inny.wav'), '');
  m.sprzatnij();
  assert.deepEqual(fs.readdirSync(temp), ['inny.wav']);

  const bez = MOWA.utworz({ folder: () => path.join(folder, 'brak'), folderTemp: () => temp });
  await assert.rejects(bez.rozpoznaj(nagranie(1, 0.3)), /Brakuje plików mowy/);
  fs.rmSync(folder, { recursive: true, force: true });
});

test('uprawnienia: mikrofon tylko dla wyspy i tylko dźwięk, reszta bez zmian', () => {
  assert.equal(MOWA.wolno('media', ['audio'], true), true);
  assert.equal(MOWA.wolno('media', ['audio'], false), false);
  assert.equal(MOWA.wolno('media', ['video'], true), false);
  assert.equal(MOWA.wolno('media', ['audio', 'video'], true), false);
  assert.equal(MOWA.wolno('media', [], true), false);
  assert.equal(MOWA.wolno('clipboard-read', undefined, false), true);
});

test('klawisze: tylko dozwolone', () => {
  assert.equal(K.KODY.length, 33);
  assert.equal(K.nazwa(112), 'F1');
  assert.equal(K.nazwa(135), 'F24');
  assert.equal(K.zKlawiatury('F8'), 119);
  assert.equal(K.zKlawiatury('ControlRight'), 163);
  assert.equal(K.zKlawiatury('ContextMenu'), 93);
  for (const c of ['KeyA', 'Space', 'AltRight', 'ControlLeft', 'ShiftLeft', 'Escape', 'F25', 'Numpad0']) assert.equal(K.zKlawiatury(c), 0, c);
  assert.deepEqual([0, 1, 2, 3, 4].map(K.zMyszy), [0, 4, 0, 5, 6]);
  for (const k of [0, 1, 2, 32, 65, 162, 165, '119', null]) assert.equal(K.dozwolony(k), false, String(k));
});

test('skrypt klawisza: ta sama lista kodów i BOM', () => {
  const s = fs.readFileSync(path.join(__dirname, '..', 'skrypty', 'klawisz.ps1'), 'utf8');
  assert.equal(s.charCodeAt(0), 0xfeff);
  const m = /\$dozwolone = @\(([\d, ]+)\) \+ @\((\d+)\.\.(\d+)\)/.exec(s);
  const kody = m[1].split(',').map(Number);
  for (let i = Number(m[2]); i <= Number(m[3]); i++) kody.push(i);
  assert.deepEqual(kody.sort((a, b) => a - b), [...K.KODY].sort((a, b) => a - b));
});

test('stuknięcie i przytrzymanie (próg 350 ms)', () => {
  const co = [];
  let zegar = null;
  const p = K.utworzPrzycisk({
    stukniecie: () => co.push('stuk'), przytrzymanie: () => co.push('trzym'),
    puszczenie: () => co.push('pusc'), anulowanie: () => co.push('anuluj'),
    ustaw: (f, ms) => { assert.equal(ms, 350); zegar = f; return 1; }, usun: () => { zegar = null; }
  });
  p.gora();                                   // puszczenie bez naciśnięcia — nic
  p.dol(); p.dol(); p.gora();
  assert.equal(zegar, null);
  p.dol(); zegar(); p.gora();
  p.dol(); zegar(); p.anuluj(); p.gora();
  p.dol(); p.anuluj(); p.gora();
  assert.deepEqual(co, ['stuk', 'trzym', 'pusc', 'trzym', 'anuluj']);
});

test('pilnowanie klawisza: start, zmiana, awaria bez ponawiania', () => {
  const procesy = [], zdarzenia = [];
  const s = STRAZNIK.utworz({
    skrypt: () => 'klawisz.ps1', naZmiane: (c) => zdarzenia.push(c),
    uruchom: (program, args, opcje) => { const p = Object.assign(atrapa(), { args, opcje }); procesy.push(p); return p; }
  });
  s.ustaw(0); s.ustaw(65);
  assert.equal(procesy.length, 0);
  s.ustaw(119); s.ustaw(119);
  assert.equal(procesy.length, 1);
  assert.equal(procesy[0].args[procesy[0].args.indexOf('-Kod') + 1], '119');
  assert.equal(procesy[0].opcje.windowsHide, true);
  s.ustaw(5);
  assert.ok(procesy[0].zabity);
  procesy[1].emit('exit', 1);
  assert.equal(s.blad(), STRAZNIK.KOMUNIKAT);
  s.ustaw(5);
  assert.equal(procesy.length, 2);
  s.zatrzymaj();
  assert.equal(s.blad(), '');
});

test('ustawienia SZkrO: klawisz z listy, czytanie na głos domyślnie wyłączone', () => {
  assert.deepEqual(domyslne().szkro, { folder: '', klawisz: 0, glos: false, internet: false, pytano: false });
  assert.deepEqual(normalizuj({ szkro: { klawisz: 119, glos: true } }).szkro, { folder: '', klawisz: 119, glos: true, internet: false, pytano: false });
  assert.deepEqual(normalizuj({ szkro: { klawisz: 65, glos: 'tak' } }).szkro, { folder: '', klawisz: 0, glos: false, internet: false, pytano: false });
});
