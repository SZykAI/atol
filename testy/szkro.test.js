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
  assert.equal(P.szukaj('Wyszukaj w internecie, kto to jest Maria Skłodowska.'), 'Maria Skłodowska');
  assert.equal(P.szukaj('SZkrO, chcę żebyś poszukał mi czegoś o rekinach'), 'rekinach');
  assert.equal(P.szukaj('poszukaj mi przepisu w necie na pierogi'), 'przepisu na pierogi');
  assert.equal(P.gdzieSzukac('wyszukaj w necie żubry'), 'siec');
  assert.equal(P.gdzieSzukac('wygoogluj żubry'), 'przegladarka');
  assert.equal(P.gdzieSzukac('poszukaj pliku z fakturą'), 'komputer');
  assert.equal(P.gdzieSzukac('ile kosztuje dolar'), null);
  assert.equal(P.szukaj('dobra to teraz wyszukaj Mount Everest'), 'Mount Everest');
  const kiedy = new Date(2026, 10, 30, 22, 5);
  assert.equal(P.natychmiast('która jest godzina?', kiedy), 'Jest 22:05.');
  assert.ok(P.natychmiast('Jaki dzisiaj jest dzień?', kiedy).includes('30 listopada 2026'));
  assert.equal(P.natychmiast('ile to 17 razy 23?', kiedy), '17 × 23 = 391');
  assert.equal(P.natychmiast('policz 10 podzielić przez 4', kiedy), '10 : 4 = 2,5');
  assert.equal(P.natychmiast('ile to 5 przez 0', kiedy), 'Przez zero się nie dzieli.');
  assert.ok(P.natychmiast('Szkro, co potrafisz?', kiedy).includes('minutnik'));
  assert.ok(P.natychmiast('kim jesteś?', kiedy).includes('Bielik'));
  for (const z of ['która godzina w Tokio?', 'co potrafisz powiedzieć o kotach', 'ile to 3 jabłka plus 2', 'ustaw minutnik na 5 minut', 'jak się masz?']) assert.equal(P.natychmiast(z, kiedy), null, z);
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

test('tryb oszczędny na słabym komputerze: próg i argumenty serwera', () => {
  const GiB = 1024 ** 3;
  assert.equal(SILNIK.czyOszczedny(8 * GiB, 8), true);
  assert.equal(SILNIK.czyOszczedny(16 * GiB, 4), true);
  assert.equal(SILNIK.czyOszczedny(16 * GiB, 8), false);
  const po = (a, n) => a[a.indexOf(n) + 1];
  const wartosci = (a) => ['-c', '-np', '-t', '--sleep-idle-seconds'].map((n) => po(a, n));
  assert.deepEqual(wartosci(SILNIK.argumenty('m', 1, 'k')), ['4096', '2', '4', '180']);
  assert.deepEqual(wartosci(SILNIK.argumenty('m', 1, 'k', true, 8)), ['3072', '2', '4', '60']);
  assert.deepEqual(wartosci(SILNIK.argumenty('m', 1, 'k', true, 4)), ['3072', '2', '2', '60']);
  // gdy pamięć można oddawać między pytaniami, model usypia dużo później (tylko na słabym komputerze)
  assert.deepEqual(wartosci(SILNIK.argumenty('m', 1, 'k', true, 8, true)), ['3072', '2', '4', '600']);
  assert.deepEqual(wartosci(SILNIK.argumenty('m', 1, 'k', false, 8, true)), ['4096', '2', '4', '180']);
});

test('tryb oszczędny: otwarcie panelu nie startuje modelu', async () => {
  let starty = 0;
  const asystent = ASYSTENT.utworz({ silnik: { oszczedny: true, spi: () => true, start: async () => { starty++; } } });
  await asystent.obudz();
  assert.equal(starty, 0);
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

test('SZkrO: codzienne zwroty, które były źle rozumiane (29.11)', () => {
  const P = require('../lib/szkro/polecenia');
  assert.equal(P.glosnosc('wyłącz wyciszenie').typ, 'odcisz');
  assert.ok(P.glosnosc('nie tak głośno').o < 0);
  assert.equal(P.muzyka('graj dalej'), 'graj');
  assert.equal(P.muzyka('wyłącz tę piosenkę'), 'pauza');
  assert.equal(P.muzyka('stopuj'), 'pauza');
  assert.deepEqual(P.przewin('wróć o 15 sekund'), { typ: 'o', sekundy: -15 });
  assert.deepEqual(P.przewin('przeskocz 30 sekund'), { typ: 'o', sekundy: 30 });
  assert.equal(P.szukaj('możesz wyszukać najlepsze gry'), 'najlepsze gry');
  assert.equal(P.szukaj('szukaj kotów'), 'kotów');
  assert.equal(P.szukaj('zobacz w internecie ile ma wzrostu Messi'), 'ile ma wzrostu Messi');
});

// udawany model i komputer z samymi zapisami — nic się naprawdę nie otwiera
function zKomputerem(akcje, komputer) {
  const zapytania = [];
  const asystent = ASYSTENT.utworz({
    silnik: {
      spi: () => false, start: async () => {},
      zapytaj: async (cialo) => { zapytania.push(cialo); return akcje.shift() || ''; }
    },
    pamiec: { teksty: () => [] },
    komputer
  });
  const powiedz = async (z) => (await asystent.wyslij(z)).odpowiedz;
  return { asystent, zapytania, powiedz };
}

test('zatrzymywanie minutnika', async () => {
  for (const z of ['zatrzymaj minutnik', 'Wyłącz minutnik', 'anuluj mi ten timer', 'minutnik stop']) {
    assert.equal(P.zatrzymajMinutnik(z), true, z);
  }
  for (const z of ['ustaw minutnik na 5 minut', 'nie wyłączaj minutnika', 'zatrzymaj muzykę', 'wyłącz moduł minutnika']) {
    assert.equal(P.zatrzymajMinutnik(z), false, z);
  }
  let chodzi = true;
  const u = zKomputerem(['minutnik'], { zatrzymajMinutnik: () => { const bylo = chodzi; chodzi = false; return bylo; } });
  assert.equal(await u.powiedz('zatrzymaj minutnik'), 'Zatrzymałem minutnik.');
  assert.equal(await u.powiedz('anuluj minutnik na 5 minut'), 'Minutnik teraz nie chodzi.');
  assert.equal(u.zapytania.length, 0);
  assert.equal(await u.powiedz('anuluj odmierzanie'), 'Minutnik teraz nie chodzi.');      // akcję wybrał model
});

test('moduły wyspy: włączanie i wyłączanie, SZkrO się nie wyłącza', async () => {
  assert.equal(P.modul('wyłącz moduł baterii').cel.klucz, 'bateria');
  assert.equal(P.modul('SZkrO, włącz moduł tekstu piosenki').cel.klucz, 'tekst');
  assert.equal(P.modul('możesz wyłączyć moduł schowka?').wlacz, false);
  assert.equal(P.modul('wyłącz muzykę'), null);
  assert.equal(P.modul('jak wyłączyć moduł baterii?'), null);
  assert.equal(P.modul('wyłącz moduł').cel, null);
  const U = require('../lib/ustawienia');
  assert.deepEqual(P.MODULY.map((m) => m.klucz).sort(), U.MODULY.slice().sort());
  const stan = { bateria: false, szkro: true }, zmiany = [];
  const u = zKomputerem([], {
    zatrzymajMinutnik: () => false,
    ustawModul: (k, w) => { if (stan[k] === w) return false; stan[k] = w; zmiany.push(k + ' ' + w); return true; }
  });
  assert.equal(await u.powiedz('włącz moduł baterii'), 'Moduł „Bateria” włączony.');
  assert.equal(await u.powiedz('włącz moduł baterii'), 'Moduł „Bateria” jest już włączony.');
  assert.match(await u.powiedz('wyłącz moduł SZkrO'), /w ustawieniach/);
  assert.match(await u.powiedz('wyłącz moduł pogody'), /^Który moduł\?/);
  assert.deepEqual(zmiany, ['bateria true']);
  assert.equal(u.zapytania.length, 0);
});

test('programy z menu Start: dopasowanie nazwy', () => {
  const lista = ['Discord', 'Google Chrome', 'Steam', 'Steam Support Center', 'Uninstall Discord', 'Odinstaluj Grę',
    'Visual Studio Code', 'Visual Studio 2022', 'Żabka'].map((nazwa) => ({ nazwa, sciezka: nazwa + '.lnk' }));
  const znajdz = (z) => P.znajdzProgram(P.nazwaProgramu(z), lista).map((p) => p.nazwa);
  assert.deepEqual(znajdz('Otwórz mi program Discord, proszę'), ['Discord']);
  assert.deepEqual(znajdz('odpal discorda'), ['Discord']);
  assert.deepEqual(znajdz('włącz chrome'), ['Google Chrome']);
  assert.deepEqual(znajdz('uruchom STEAM'), ['Steam']);
  assert.deepEqual(znajdz('otwórz zabke'), ['Żabka']);
  assert.deepEqual(znajdz('otwórz visual studio'), ['Visual Studio Code', 'Visual Studio 2022']);
  assert.deepEqual(znajdz('otwórz grę'), []);
  assert.deepEqual(znajdz('otwórz cmd.exe /c del *'), []);
});

test('otwieranie z menu Start: tylko znalezione skróty, stała lista pierwsza', async () => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'szkro-start-'));
  fs.mkdirSync(path.join(folder, 'Gry'));
  for (const n of ['Gry/Steam.lnk', 'Windows PowerShell.lnk', 'Discord.txt']) fs.writeFileSync(path.join(folder, n), '');
  const otwarte = [];
  const komputer = require('../lib/szkro/komputer').utworz({
    foldery: [folder, path.join(folder, 'nie-ma')],
    shell: { openPath: async (s) => { otwarte.push(s); return ''; }, openExternal: async (a) => { otwarte.push(a); } }
  });
  const u = zKomputerem(['otworz', 'otworz', 'otworz', 'otworz'], komputer);
  assert.equal(await u.powiedz('otwórz steam'), 'Otwieram: Steam.');
  assert.match(await u.powiedz('otwórz discord'), /Nie znalazłem/);
  assert.equal(await u.powiedz('otwórz youtube'), 'Otwieram: YouTube.');
  const karta = (await u.asystent.wyslij('otwórz powershell')).karta;
  assert.deepEqual(otwarte, [path.join(folder, 'Gry', 'Steam.lnk'), 'https://www.youtube.com/']);
  await u.asystent.decyzja(karta.id, true);
  assert.equal(otwarte[2], path.join(folder, 'Windows PowerShell.lnk'));
  fs.rmSync(folder, { recursive: true, force: true });
});

test('Google Chrome to program z menu Start, nie strona google.com', async () => {
  for (const z of ['otwórz Google Chrome', 'odpal google chrome’a', 'włącz gugle chrome']) assert.equal(P.otworz(z), null, z);
  assert.equal(P.otworz('otwórz google').adres, 'https://www.google.com/');
  assert.equal(P.otworz('otwórz youtube w google chrome').nazwa, 'YouTube');
  const otwarte = [];
  const u = zKomputerem(['otworz'], {
    programy: async () => [{ nazwa: 'Google Chrome', sciezka: 'chrome.lnk' }],
    otworzSkrot: async (s) => otwarte.push(s),
    otworzAdres: async (a) => otwarte.push(a)
  });
  assert.equal(await u.powiedz('otwórz Google Chrome'), 'Otwieram: Google Chrome.');
  assert.deepEqual(otwarte, ['chrome.lnk']);
});

test('polecenia systemowe: tylko całe polecenia, pytania zostają rozmową', () => {
  const typ = (z) => { const w = P.system(z); return w && w.typ; };
  const przyklady = {
    zablokuj: ['zablokuj komputer', 'SZkrO, zablokuj mi kompa.', 'czy możesz zablokować ekran?', 'Zablokuj laptopa, proszę'],
    uspij: ['uśpij komputer', 'możesz uśpić laptopa?', 'przełącz komputer w tryb uśpienia'],
    zrzut: ['zrób zrzut ekranu', 'zrzut ekranu', 'zrób screena', 'pstryknij screenshot'],
    pulpit: ['pokaż pulpit', 'zminimalizuj okna', 'zminimalizuj wszystkie okna', 'schowaj wszystko']
  };
  for (const [oczekiwany, zdania] of Object.entries(przyklady)) {
    for (const z of zdania) assert.equal(typ(z), oczekiwany, z);
  }
  for (const z of ['jak zablokować komputer?', 'dlaczego komputer sam się usypia?', 'nie usypiaj komputera',
    'zablokuj', 'uśpij', 'zablokuj reklamy', 'wycisz', 'wycisz komputer', 'wyłącz komputer', 'zrestartuj komputer',
    'uśpij komputer za 10 minut', 'jak zrobić zrzut ekranu?', 'co to jest pulpit', 'zminimalizuj chrome',
    'ustaw minutnik na 5 minut', 'jaka jest jasność słońca?', 'jak zmienić jasność ekranu', 'wytłumacz to jaśniej',
    'głośniej', 'zmniejsz głośność', 'wyłącz moduł baterii', 'otwórz ustawienia', 'puść muzykę']) {
    assert.equal(P.system(z), null, z);
  }
  const jasnosc = (z, oczekiwane) => assert.deepEqual(P.system(z), { typ: 'jasnosc', ...oczekiwane }, z);
  jasnosc('ustaw jasność na 40%', { poziom: 40 });
  jasnosc('jasność siedemdziesiąt', { poziom: 70 });
  jasnosc('jasność na 300', { poziom: 100 });
  jasnosc('ustaw jasność na maksa', { poziom: 100 });
  jasnosc('jaśniej', { o: 10 });
  jasnosc('trochę ciemniej', { o: -5 });
  jasnosc('zmniejsz jasność o 20', { o: -20 });
  jasnosc('możesz rozjaśnić ekran?', { o: 10 });
  jasnosc('ustaw jasność', {});
});

test('polecenia systemowe bez modelu; blokada i uśpienie tylko po potwierdzeniu', async () => {
  const zrobione = [];
  let obecna = 95;
  const u = zKomputerem([], {
    zablokuj: async () => zrobione.push('blokada'),
    uspij: async () => zrobione.push('sen'),
    pokazPulpit: async () => zrobione.push('pulpit'),
    zrzutEkranu: async () => 'zrzut.png',
    jasnosc: async () => obecna,
    ustawJasnosc: async (n) => { zrobione.push('jasność ' + n); return true; }
  });
  const a = await u.asystent.wyslij('zablokuj komputer');
  const b = await u.asystent.wyslij('uśpij komputer');
  assert.deepEqual(zrobione, []);
  assert.equal((await u.asystent.decyzja(a.karta.id, false)).odpowiedz, 'Nie blokuję.');
  await u.asystent.decyzja(b.karta.id, true);
  await u.asystent.decyzja(b.karta.id, true);
  const c = await u.asystent.wyslij('zablokuj komputer');
  await u.asystent.decyzja(c.karta.id, true);
  assert.match(await u.powiedz('zrób zrzut ekranu'), /zrzut\.png$/);
  await u.powiedz('pokaż pulpit');
  assert.equal(await u.powiedz('jaśniej'), 'Jasność: 100%.');
  obecna = null;
  assert.match(await u.powiedz('ciemniej'), /Nie mogę zmienić jasności/);
  assert.deepEqual(zrobione, ['sen', 'blokada', 'pulpit', 'jasność 100']);
  assert.equal(u.zapytania.length, 0);
});

test('system w komputer.js: stałe polecenia, przycięta jasność, zrzut bez nadpisywania', async () => {
  const KOMPUTER = require('../lib/szkro/komputer');
  const wywolania = [];
  let psuje = false;
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'szkro-zrzut-'));
  const k = KOMPUTER.utworz({
    foldery: [],
    wykonaj: async (plik, argumenty, opcje) => {
      if (psuje) throw new Error('nieobsługiwane');
      wywolania.push({ plik: path.basename(plik), argumenty, opcje });
      return '60\r\n';
    },
    przechwycEkran: async () => Buffer.from('png'),
    folderObrazow: () => folder,
    teraz: () => new Date(2026, 10, 30, 9, 5, 7)
  });
  await k.zablokuj();
  assert.deepEqual([wywolania[0].plik, wywolania[0].argumenty], ['rundll32.exe', ['user32.dll,LockWorkStation']]);
  await k.uspij();
  await k.pokazPulpit();
  assert.equal(await k.jasnosc(), 60);
  assert.equal(await k.ustawJasnosc(250.4), true);
  assert.equal(await k.ustawJasnosc(NaN), false);
  assert.equal(await k.ustawJasnosc(-5), true);
  const ustawienia = wywolania.slice(-2);
  assert.deepEqual(ustawienia.map((w) => w.opcje.env.ATOL_JASNOSC), ['100', '0']);
  assert.deepEqual(ustawienia[0].argumenty, ustawienia[1].argumenty);     // skrypt się nie zmienia
  for (const w of wywolania.slice(1)) assert.equal(w.plik, 'powershell.exe');
  for (const w of wywolania) assert.doesNotMatch(w.argumenty.join(' '), /"|Stop-Computer|Restart-Computer|shutdown/);

  const pierwszy = await k.zrzutEkranu();
  assert.equal(pierwszy, 'Zrzut ekranu 2026-11-30 09.05.07.png');
  assert.equal(await k.zrzutEkranu(), 'Zrzut ekranu 2026-11-30 09.05.07 (2).png');
  assert.equal(fs.readFileSync(path.join(folder, 'Zrzuty ekranu', pierwszy), 'utf8'), 'png');

  psuje = true;
  assert.equal(await k.jasnosc(), null);
  assert.equal(await k.ustawJasnosc(50), false);
  await assert.rejects(k.zablokuj(), /Nie udało się zablokować/);
  await assert.rejects(k.uspij(), /Nie udało się uśpić/);
  await assert.rejects(k.pokazPulpit(), /Nie udało się zminimalizować/);
  fs.rmSync(folder, { recursive: true, force: true });
});

test('puszczanie: fraza i serwis', () => {
  const p = P.doPuszczenia;
  for (const z of ['puść muzykę', 'graj dalej', 'włącz tę piosenkę', 'puść to dalej', 'włącz muzykę z powrotem',
    'możesz puścić coś?', 'puść jeszcze raz']) assert.equal(p(z).fraza, '', z);
  assert.deepEqual(p('Puść mi piosenkę Sanah Szampan'), { fraza: 'Sanah Szampan', serwis: 'youtube' });
  assert.deepEqual(p('zagraj Dawida Podsiadło na Spotify, proszę'), { fraza: 'Dawida Podsiadło', serwis: 'spotify' });
  assert.deepEqual(p('włącz na you tube lofi'), { fraza: 'lofi', serwis: 'youtube' });
  assert.equal(p('puść To nie ja').fraza, 'To nie ja');
  assert.equal(p('wznów'), null);
  assert.equal(P.adresMuzyki('youtube', 'a b'), 'https://www.youtube.com/results?search_query=a%20b');
  assert.equal(P.adresMuzyki('spotify', 'a b', true), 'spotify:search:a%20b');
  assert.equal(P.adresMuzyki('spotify', 'a', false), 'https://open.spotify.com/search/a');
});

test('puszczanie: wznowienie, gdy wstrzymane; inaczej uczciwie otwarte wyszukiwanie', async () => {
  const zrobione = [];
  let media = { gra: false };
  const u = zKomputerem(Array(5).fill('muzyka'), {
    muzykaWlaczona: () => true, media: () => media, maSpotify: () => true,
    mediaKomenda: (k) => zrobione.push(k), otworzAdres: async (a) => zrobione.push(a)
  });
  assert.equal(await u.powiedz('puść muzykę'), 'Gram dalej.');
  assert.equal(await u.powiedz('graj dalej'), 'Gram dalej.');
  assert.equal(await u.powiedz('puść lofi w spotify'), 'Otworzyłem wyszukiwanie „lofi” w Spotify.');
  media = null;
  assert.equal(await u.powiedz('puść muzykę'), 'Nic nie gra. Otworzyłem wyszukiwanie „muzyka” w YouTube.');
  assert.equal(await u.powiedz('wyłącz tę piosenkę'), 'Teraz nic nie gra.');
  assert.deepEqual(zrobione, ['toggle', 'toggle', 'spotify:search:lofi',
    'https://www.youtube.com/results?search_query=muzyka']);
});
