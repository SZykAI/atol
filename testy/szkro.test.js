// Testy SZkrO (parsery i przebieg rozmowy z udawanym modelem i komputerem): uruchom `npm test`
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const P = require('../lib/szkro/polecenia');
const PAMIEC = require('../lib/szkro/pamiec');
const SILNIK = require('../lib/szkro/silnik');
const ASYSTENT = require('../lib/szkro/asystent');

test('nazwa akcji z odpowiedzi modelu; nieznana → rozmowa', () => {
  assert.equal(P.rozpoznajAkcje(' **Akcja: Minutnik**'), 'minutnik');
  assert.equal(P.rozpoznajAkcje('{type: do_kosza}'), 'do_kosza');
  assert.equal(P.rozpoznajAkcje('muzyka (pauza)'), 'muzyka');
  assert.equal(P.rozpoznajAkcje('format c:'), 'odpowiedz');
  assert.equal(P.rozpoznajAkcje(''), 'odpowiedz');
});

test('instrukcja przełącznika taka sama jak w szkro.py', (t) => {
  const plik = path.join(__dirname, '..', '..', 'szkro-model', 'laptop', 'szkro.py');
  if (!fs.existsSync(plik)) return t.skip('brak szkro.py');
  const blok = /^SYSTEM = \(([\s\S]*?)\)\r?\n\r?\n/m.exec(fs.readFileSync(plik, 'utf8'))[1];
  // sklejone napisy Pythona: bierzemy zawartość kolejnych '…'
  const system = [...blok.matchAll(/'([^']*)'/g)].map((m) => m[1]).join('');
  assert.equal(ASYSTENT.SYSTEM_AKCJI, system);
});

test('minutnik: zdanie o piecu liczy się nawet wtedy, gdy model uzna je za rozmowę', () => {
  assert.equal(P.doPieca('wrzucam pizze na kwadrans do pieca'), true);
  assert.equal(P.doPieca('wstawiam ciasto na 40 minut'), true);
  assert.equal(P.doPieca('na ile minut wstawiam pizzę do pieca?'), false);
  assert.equal(P.doPieca('opowiedz mi o kwadransie akademickim'), false);
});

test('minutnik: czas po polsku', () => {
  const min = (z) => { const c = P.czas(z); return c && c.minuty; };
  assert.equal(min('minutnik na 5 minut'), 5);
  assert.equal(min('10min'), 10);
  assert.equal(min('wrzucam pizze na kwadrans do pieca'), 15);
  assert.equal(min('ustaw na pół godziny'), 30);
  assert.equal(min('za półtorej godziny'), 90);
  assert.equal(min('na godzinę i 15 minut'), 75);
  assert.equal(min('godzinę i pół'), 90);
  assert.equal(min('dwadzieścia pięć minut'), 25);
  assert.equal(min('nastaw minutnik na minutę'), 1);
  assert.equal(min('minutnik na 7'), 7);
  assert.equal(min('ustaw minutnik'), null);
  assert.equal(min('obudź mnie na 7:30'), null);
  assert.deepEqual(P.czas('30 sekund'), { minuty: 1, zaokraglone: true, zaDuzo: false });
  assert.equal(P.czas('4 godziny').zaDuzo, true);
  assert.equal(P.czasZOdpowiedzi('12').minuty, 12);
  assert.equal(P.czasZOdpowiedzi('na pięć').minuty, 5);
  assert.equal(P.czasZOdpowiedzi('a co u ciebie'), null);
});

test('głośność', () => {
  assert.deepEqual(P.glosnosc('daj głośność na 40'), { typ: 'ustaw', poziom: 40 });
  assert.deepEqual(P.glosnosc('wycisz to'), { typ: 'wycisz' });
  assert.deepEqual(P.glosnosc('odcisz'), { typ: 'odcisz' });
  assert.deepEqual(P.glosnosc('podgłośnij'), { typ: 'zmien', o: 10 });
  assert.deepEqual(P.glosnosc('daj miodu'), { typ: 'zmien', o: 10 });
  assert.deepEqual(P.glosnosc('ścisz trochę'), { typ: 'zmien', o: -5 });
  assert.deepEqual(P.glosnosc('dużo ciszej'), { typ: 'zmien', o: -25 });
  assert.deepEqual(P.glosnosc('ciszej o 15'), { typ: 'zmien', o: -15 });
  assert.equal(P.glosnosc('co z dźwiękiem'), null);
});

test('muzyka', () => {
  assert.equal(P.muzyka('zatrzymaj'), 'pauza');
  assert.equal(P.muzyka('puść muzykę'), 'graj');
  assert.equal(P.muzyka('odpauzuj'), 'graj');
  assert.equal(P.muzyka('weź to zmień'), 'next');
  assert.equal(P.muzyka('puść następną'), 'next');
  assert.equal(P.muzyka('cofnij piosenkę'), 'prev');
  assert.equal(P.muzyka('od początku'), 'poczatek');
});

test('przewijanie', () => {
  const rowne = (z, w) => assert.deepEqual(P.przewin(z), w, z);
  rowne('przewiń do minuty 1:30', { typ: 'do', sekundy: 90 });
  rowne('na minutę 30', { typ: 'do', sekundy: 90 });
  rowne('przewiń do 2 minuty', { typ: 'do', sekundy: 120 });
  rowne('do drugiej minuty', { typ: 'do', sekundy: 120 });
  rowne('o 20 sekund do przodu', { typ: 'o', sekundy: 20 });
  rowne('cofnij o 20 sekund', { typ: 'o', sekundy: -20 });
  rowne('przewiń w tył', { typ: 'o', sekundy: -10 });
  rowne('od początku', { typ: 'do', sekundy: 0 });
  rowne('przeskocz do refrenu', { typ: 'zwrotka' });
  rowne('przewiń', null);
});

test('otwieranie tylko ze stałej listy', () => {
  assert.equal(P.otworz('otwórz youtube').adres, 'https://www.youtube.com/');
  assert.equal(P.otworz('włącz gmaila').nazwa, 'Gmail');
  assert.equal(P.otworz('odpal menedżer zadań').program, 'Taskmgr.exe');
  assert.equal(P.otworz('otwórz ustawienia').adres, 'ms-settings:');
  assert.equal(P.otworz('otwórz cmd.exe /c del *'), null);
  assert.equal(P.otworz('otwórz photoshopa'), null);
});

test('szukanie: bez początku polecenia, zakodowany adres', () => {
  assert.equal(P.szukaj('wyszukaj w necie przepis na żurek'), 'przepis na żurek');
  assert.equal(P.szukaj('sprawdź w google pogodę w Łodzi'), 'pogodę w Łodzi');
  assert.equal(P.szukaj('poszukaj taniego roweru w internecie'), 'taniego roweru');
  assert.equal(P.szukaj('wyszukaj'), '');
  assert.equal(P.adresSzukania('a&b c'), 'https://www.google.com/search?q=a%26b%20c');
});

test('pamięć: co zapisać i czego nie wolno', () => {
  assert.equal(P.doZapamietania('Zapamiętaj, że lubię pizzę'), 'lubię pizzę');
  assert.equal(P.doZapamietania('zapamiętaj sobie: mam psa'), 'mam psa');
  assert.equal(P.doZapamietania('Mam na imię Ola'), 'Mam na imię Ola');
  for (const z of ['moje hasło to kot123', 'PIN do telefonu 1234', 'mój token abc', 'klucz API xyz',
    'numer karty 4111 1111 1111 1111', 'mój PESEL to 90010112345']) assert.equal(P.wygladaNaTajne(z), true, z);
  assert.equal(P.wygladaNaTajne('lubię pinezki i mam 2 koty'), false);
});

test('zapominanie: wspólne początki słów, „wszystko”, brak', () => {
  const wpisy = ['lubię pizzę', 'mam dwa koty', 'lubię rower'];
  assert.deepEqual(P.doZapomnienia('zapomnij o kotach', wpisy).pasujace, ['mam dwa koty']);
  assert.deepEqual(P.doZapomnienia('zapomnij że lubię pizzę', wpisy).pasujace, ['lubię pizzę']);
  assert.equal(P.doZapomnienia('zapomnij wszystko', wpisy).wszystko, true);
  assert.deepEqual(P.doZapomnienia('zapomnij o samochodzie', wpisy), { wszystko: false, pasujace: [] });
});

test('plik pamięci: bez duplikatów, limit 50 po 300 znaków', () => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'szkro-test-'));
  const plik = path.join(folder, 'szkro-pamiec.json');
  const p = PAMIEC.utworz({ plik: () => plik });
  assert.equal(p.dodaj('Lubię koty', 1), 'Lubię koty');
  assert.equal(p.dodaj('lubię koty.', 2), null);
  assert.equal(p.dodaj('x'.repeat(400), 3).length, 300);
  for (let i = 0; i < 60; i++) p.dodaj('wpis ' + i, i);
  assert.equal(p.teksty().length, 50);
  assert.equal(p.teksty()[0], 'wpis 59');
  assert.equal(PAMIEC.utworz({ plik: () => plik }).teksty().length, 50);
  assert.equal(p.usun(['wpis 59']), 1);
  fs.rmSync(folder, { recursive: true, force: true });
});

test('folder modelu i argumenty serwera', () => {
  const f = (o) => SILNIK.folderModelu({ folderAplikacji: 'C:\\x\\wyspa', localAppData: 'C:\\L', ...o });
  assert.equal(f({ ustawiony: 'D:\\m' }), 'D:\\m');
  assert.equal(f({ spakowana: true }), path.join('C:\\L', 'SZkrO'));
  assert.equal(f({}), path.join('C:\\x\\wyspa', '..', 'szkro-model', 'llama'));
  const a = SILNIK.argumenty('m.gguf', 5000, 'k');
  assert.equal(a[a.indexOf('--host') + 1], '127.0.0.1');
  assert.equal(a[a.indexOf('--api-key') + 1], 'k');
});

// udawany model: pierwszy argument kolejki to nazwa akcji, dalej odpowiedzi rozmowy
function udawany(odpowiedzi) {
  const zrobione = [], zapytania = [];
  const wpisy = [];
  const asystent = ASYSTENT.utworz({
    silnik: {
      spi: () => false, start: async () => {},
      zapytaj: async (cialo) => { zapytania.push(cialo); return odpowiedzi.shift() || ''; }
    },
    pamiec: {
      teksty: () => wpisy.slice(),
      dodaj: (t) => { wpisy.unshift(t); return t; },
      usun: (l) => { for (const t of l) wpisy.splice(wpisy.indexOf(t), 1); }
    },
    komputer: {
      minutnik: async (m) => { zrobione.push('minutnik ' + m); return false; },
      otworzTerminal: async () => { zrobione.push('terminal'); }
    }
  });
  return { asystent, zrobione, zapytania, wpisy };
}

test('minutnik bez czasu: dopytuje, a sama liczba kończy sprawę bez modelu', async () => {
  const u = udawany(['minutnik']);
  assert.equal((await u.asystent.wyslij('ustaw minutnik')).odpowiedz, 'Na ile minut?');
  const w = await u.asystent.wyslij('8');
  assert.equal(w.akcja, 'minutnik');
  assert.deepEqual(u.zrobione, ['minutnik 8']);
  assert.equal(u.zapytania.length, 1);
});

test('terminal tylko po potwierdzeniu i tylko raz', async () => {
  const u = udawany(['terminal', 'terminal']);
  const a = await u.asystent.wyslij('otwórz terminal');
  assert.deepEqual(u.zrobione, []);
  await u.asystent.decyzja(a.karta.id, false);
  const b = await u.asystent.wyslij('terminal');
  await u.asystent.decyzja(999, true);
  await u.asystent.decyzja(b.karta.id, true);
  await u.asystent.decyzja(b.karta.id, true);
  assert.deepEqual(u.zrobione, ['terminal']);
});

test('zapamiętywanie z cofnięciem; rozmowa dostaje pamięć, historię i datę na końcu', async () => {
  const u = udawany(['zapamietaj', 'zapamietaj', 'odpowiedz', 'Cześć!']);
  const a = await u.asystent.wyslij('zapamiętaj, że lubię koty');
  assert.equal(a.odpowiedz, 'Zapamiętane: lubię koty');
  assert.match((await u.asystent.wyslij('zapamiętaj moje hasło: abc')).odpowiedz, /Tego nie zapiszę/);
  assert.deepEqual(u.wpisy, ['lubię koty']);
  assert.equal((await u.asystent.wyslij('hej')).odpowiedz, 'Cześć!');
  const rozmowa = u.zapytania[u.zapytania.length - 1];
  assert.equal(rozmowa.id_slot, 1);
  assert.equal(u.zapytania[0].id_slot, 0);
  assert.match(rozmowa.messages[0].content, /O użytkowniku pamiętasz [^\n]+\n- „lubię koty”\n\nTeraz jest .+\.$/);
  assert.equal(rozmowa.messages.length, 4);                       // system, para o kotach (bez hasła), pytanie
  await u.asystent.decyzja(a.karta.id, true);
  assert.deepEqual(u.wpisy, []);
});
