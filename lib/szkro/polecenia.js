// Atol — studio SZykAI
// SZkrO: wyciąganie parametrów akcji ze zdania po polsku. Model wybiera TYLKO nazwę akcji — resztę
// (ile minut, o ile ciszej, co otworzyć) robi ten kod. Czysta logika, testowana w `npm test`.

const MINUTNIK = require('../minutnik');

const AKCJE = ['glosnosc', 'muzyka', 'przewin', 'playlista', 'minutnik', 'otworz', 'terminal', 'szukaj',
  'do_kosza', 'zasoby', 'zamknij_program', 'zapamietaj', 'zapomnij', 'odpowiedz'];

// Odpowiedź przełącznika → nazwa akcji z listy (cokolwiek innego = zwykła rozmowa)
function rozpoznajAkcje(tekstModelu) {
  const t = String(tekstModelu || '').toLowerCase().replace(/[*"{}]|akcja:|type:/g, '').trim();
  return AKCJE.find((a) => t.startsWith(a)) || 'odpowiedz';
}

// małe litery, bez ogonków, pojedyncze spacje
function bez(s) {
  return String(s || '').toLowerCase().replace(/ł/g, 'l').normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/\s+/g, ' ').trim();
}

const przytnij = (v, min, max) => Math.max(min, Math.min(max, v));

/* ---------- liczby słownie ---------- */

const JEDNOSCI = {
  zero: 0, jeden: 1, jedna: 1, jedno: 1, jednej: 1, dwa: 2, dwie: 2, dwoch: 2, trzy: 3, trzech: 3, cztery: 4,
  czterech: 4, piec: 5, pieciu: 5, szesc: 6, szesciu: 6, siedem: 7, siedmiu: 7, osiem: 8, osmiu: 8,
  dziewiec: 9, dziewieciu: 9, dziesiec: 10, dziesieciu: 10, jedenascie: 11, jedenastu: 11, dwanascie: 12,
  dwunastu: 12, trzynascie: 13, trzynastu: 13, czternascie: 14, czternastu: 14, pietnascie: 15, pietnastu: 15,
  szesnascie: 16, szesnastu: 16, siedemnascie: 17, siedemnastu: 17, osiemnascie: 18, osiemnastu: 18,
  dziewietnascie: 19, dziewietnastu: 19
};
const DZIESIATKI = {
  dwadziescia: 20, dwudziestu: 20, trzydziesci: 30, trzydziestu: 30, czterdziesci: 40, czterdziestu: 40,
  piecdziesiat: 50, piecdziesieciu: 50, szescdziesiat: 60, szescdziesieciu: 60, siedemdziesiat: 70,
  osiemdziesiat: 80, dziewiecdziesiat: 90, sto: 100
};

// „dwadzieścia pięć minut” → „25 minut”; „10min” → „10 min” (wynik bez ogonków)
function cyfry(zdanie) {
  const slowa = bez(zdanie).replace(/(\d)([a-z%])/g, '$1 $2').split(' ');
  const czytaj = (s) => /^([a-z]+)([^a-z0-9]*)$/.exec(s || '');
  const wynik = [];
  for (let i = 0; i < slowa.length; i++) {
    const m = czytaj(slowa[i]);
    if (m && Object.hasOwn(DZIESIATKI, m[1])) {
      let v = DZIESIATKI[m[1]], ogon = m[2];
      const n = !ogon && czytaj(slowa[i + 1]);
      if (n && Object.hasOwn(JEDNOSCI, n[1]) && JEDNOSCI[n[1]] >= 1 && JEDNOSCI[n[1]] <= 9) {
        v += JEDNOSCI[n[1]]; ogon = n[2]; i++;
      }
      wynik.push(v + ogon);
    } else if (m && Object.hasOwn(JEDNOSCI, m[1])) wynik.push(JEDNOSCI[m[1]] + m[2]);
    else wynik.push(slowa[i]);
  }
  return wynik.join(' ');
}

/* ---------- minutnik ---------- */

// Jednoznaczne „zatrzymaj minutnik” — łapiemy sami, bez modelu
function zatrzymajMinutnik(zdanie) {
  const s = bez(zdanie);
  const stop = '(?:zatrzymaj|wylacz|anuluj|stop|stopuj|zastopuj|przerwij|skasuj|usun)';
  const co = '(?:minutnik|timer|odliczani|czasomierz)[a-z]*';
  return !/\bnie (?:zatrzymuj|wylaczaj|anuluj|przerywaj|kasuj|usuwaj|wylacz|zatrzymaj)/.test(s) &&
    (new RegExp('\\b' + stop + ' (?:(?:mi|ten|juz|prosze|teraz) )*' + co).test(s) ||
      new RegExp('\\b' + co + ' (?:stop|wylacz|anuluj)\\b').test(s));
}

/* ---------- moduły wyspy ---------- */

// kolejność ma znaczenie tylko dla czytelności listy; klucze jak w lib/ustawienia.js
const MODULY = [
  { klucz: 'muzyka', nazwa: 'Muzyka i filmy', wzor: /muzyk|multimedi|\bfilm/ },
  { klucz: 'tekst', nazwa: 'Tekst piosenki', wzor: /\btekst/ },
  { klucz: 'bateria', nazwa: 'Bateria', wzor: /bateri/ },
  { klucz: 'procesor', nazwa: 'Procesor', wzor: /procesor|\bcpu\b/ },
  { klucz: 'glosnosc', nazwa: 'Głośność', wzor: /glosnos|dzwiek/ },
  { klucz: 'timer', nazwa: 'Minutnik', wzor: /minutnik|\btimer|\bstoper/ },
  { klucz: 'schowek', nazwa: 'Schowek na pliki', wzor: /schow(?:ek|k)/ },
  { klucz: 'szkro', nazwa: 'SZkrO', wzor: /\bszkro|asystent/ }
];

// „wyłącz moduł baterii” → { wlacz, cel } (cel = null, gdy nie wiadomo który); inne zdanie → null
function modul(zdanie) {
  const s = bez(zdanie);
  const m = /\bmodul[a-z]*/.exec(s);
  if (!m || /^(?:jak|po co|dlaczego|czemu|co)\b/.test(s) || /\bnie (?:w|wy)lacz/.test(s)) return null;
  const wylacz = /\b(?:wylacz(?:yc)?|dezaktywuj|ukryj)\b/.test(s);
  if (!wylacz && !/\b(?:wlacz(?:yc)?|aktywuj)\b/.test(s)) return null;
  const ktore = (t) => MODULY.filter((x) => x.wzor.test(t));
  let pasuje = ktore(s.slice(m.index + m[0].length));      // „SZkrO, wyłącz moduł X” — nazwa stoi po „moduł”
  if (!pasuje.length) pasuje = ktore(s.slice(0, m.index).replace(/^(?:hej )?szkro\b/, ''));
  return { wlacz: !wylacz, cel: pasuje.length === 1 ? pasuje[0] : null };
}

function wynikCzasu(sekundy) {
  if (!(sekundy > 0)) return null;
  const minuty = Math.max(1, Math.ceil(sekundy / 60));
  return { minuty, zaokraglone: sekundy % 60 !== 0, zaDuzo: minuty > MINUTNIK.MAKS };
}

// → { minuty, zaokraglone, zaDuzo } albo null, gdy w zdaniu nie ma czasu
function czas(zdanie) {
  let s = cyfry(zdanie);
  let sekundy = 0, jest = false;
  const zbierz = (wzor, ile) => {
    s = s.replace(wzor, (...a) => { sekundy += ile(...a); jest = true; return ' '; });
  };
  const liczba = (t) => (t === undefined ? 1 : parseFloat(t.replace(',', '.')));
  zbierz(/\bpoltor(?:ej|a) godzin[a-z]*/g, () => 5400);
  zbierz(/\bpoltor(?:ej|a) minut[a-z]*/g, () => 90);
  zbierz(/\b(\d+) i pol godzin[a-z]*/g, (_c, n) => n * 3600 + 1800);
  zbierz(/\bpol godzin[a-z]*/g, () => 1800);
  zbierz(/\bpol minut[a-z]*/g, () => 30);
  zbierz(/(?:\b(\d+) )?\bkwadrans[a-z]*/g, (_c, n) => liczba(n) * 900);
  zbierz(/(?:\b(\d+(?:[.,]\d+)?) )?\b(?:godzin[a-z]*|godz\b\.?)( i pol\b)?/g,
    (_c, n, pol) => liczba(n) * 3600 + (pol ? 1800 : 0));
  zbierz(/\b(\d+(?:[.,]\d+)?) h\b/g, (_c, n) => liczba(n) * 3600);
  zbierz(/(?:\b(\d+(?:[.,]\d+)?) )?\b(?:minut(?!nik)[a-z]*|min\b)( i pol\b)?/g,
    (_c, n, pol) => liczba(n) * 60 + (pol ? 30 : 0));
  zbierz(/(?:\b(\d+) )?\bsekund[a-z]*/g, (_c, n) => liczba(n));
  zbierz(/\b(\d+) (?:sek|s)\b/g, (_c, n) => Number(n));
  if (!jest) {
    // sama liczba: „minutnik na 5” (ale nie godzina „7:30”)
    const m = /\b(?:na|minutnik[a-z]*|timer|odlicz[a-z]*) (\d+)\b(?![:.]\d)/.exec(s);
    if (m) sekundy = Number(m[1]) * 60;
  }
  return wynikCzasu(Math.round(sekundy));
}

// odpowiedź na „Na ile minut?” — wystarczy sama liczba
function czasZOdpowiedzi(zdanie) {
  const m = /^(?:[a-z]+ ){0,2}(\d+)[.!]?$/.exec(cyfry(zdanie));
  return m ? wynikCzasu(Number(m[1]) * 60) : czas(zdanie);
}

// Przełącznik bierze „wrzucam pizzę na kwadrans do pieca” za rozmowę — jasny przypadek kuchenny łapiemy sami
function doPieca(zdanie) {
  const s = bez(zdanie);
  return !s.includes('?') && !!czas(zdanie) &&
    /\b(wrzucam|wstawiam|do pieca|do piekarnika|gotuje|pieke)\b/.test(s);
}

/* ---------- głośność ---------- */

// → { typ: 'wycisz' | 'odcisz' } | { typ: 'ustaw', poziom } | { typ: 'zmien', o } | null
function glosnosc(zdanie) {
  const s = cyfry(zdanie);
  if (/\bodcisz|\b(wylacz|cofnij|usun) wyciszeni|\bprzywroc (dzwiek|glos)|\bwlacz (z powrotem )?(dzwiek|glos)\b/.test(s)) return { typ: 'odcisz' };
  if (/\bwycisz|\bwylacz (dzwiek|glos)|\bmute\b|\bcisza\b/.test(s)) return { typ: 'wycisz' };
  const gora = /glosniej|podglos|poglosn|zglosn|daj miodu|podkrec|podnies|zwieksz|w gore|do gory/.test(s);
  const dol = /ciszej|scisz|przycisz|zmniejsz|obniz|w dol|nie tak glosno|za glosno/.test(s);
  const kierunek = gora ? 1 : -1;
  const o = /\bo (\d{1,3})\b/.exec(s);
  if ((gora || dol) && o) return { typ: 'zmien', o: kierunek * przytnij(Number(o[1]), 0, 100) };
  const na = /\b(?:na|do) (\d{1,3})\b/.exec(s) || /\b(\d{1,3}) ?(?:%|procent)/.exec(s)
    || /\bglosnosc[a-z]* (\d{1,3})\b/.exec(s);
  if (na) return { typ: 'ustaw', poziom: przytnij(Number(na[1]), 0, 100) };
  if (/\bna (maks|max|full)[a-z]*|na caly regulator/.test(s)) return { typ: 'ustaw', poziom: 100 };
  if (/\bna (pol|polowe)\b/.test(s)) return { typ: 'ustaw', poziom: 50 };
  if (!gora && !dol) return null;
  const sama = /\b(\d{1,3})\b/.exec(s);             // „głośniej 20” = o 20
  const ile = sama ? przytnij(Number(sama[1]), 0, 100)
    : /troch|odrobin|lekko|ciut|delikatnie/.test(s) ? 5 : /duzo|mocno|bardzo|znacznie/.test(s) ? 25 : 10;
  return { typ: 'zmien', o: kierunek * ile };
}

/* ---------- system Windows ---------- */

const ZBEDNE = /^(?:szkro|prosze|mi|teraz)$/;
const NA_POCZATKU = /^(?:hej|no|a|czy|mozesz|moglbys|moglabys)$/;

// Całe zdanie jako gołe polecenie: bez ogonków, interpunkcji i grzeczności. Wzorce niżej muszą pasować od
// początku do końca — dzięki temu pytanie („jak zablokować komputer?”) i przeczenie zostają rozmową.
function golePolecenie(zdanie) {
  const slowa = cyfry(zdanie).replace(/[^a-z0-9%]+/g, ' ').split(' ').filter((w) => w && !ZBEDNE.test(w));
  while (slowa.length && NA_POCZATKU.test(slowa[0])) slowa.shift();
  return slowa.join(' ');
}

const SPRZET = '(?:(?:ten|moj|mojego) )?(?:komputer|komputera|komp|kompa|laptop|laptopa|pc|peceta|windows|windowsa)';
const ZABLOKUJ = new RegExp('^(?:zablokuj|zablokowac|zablokujesz|blokuj) (?:' + SPRZET +
  '|ekran(?: (?:komputera|kompa|laptopa))?)$');
const USPIJ = new RegExp('^(?:(?:uspij|uspic|uspisz) ' + SPRZET +
  '|(?:przelacz|wprowadz) ' + SPRZET + ' w (?:tryb uspienia|stan uspienia|uspienie)' +
  '|wlacz (?:tryb uspienia|uspienie)(?: ' + SPRZET + ')?)$');
const ZRZUT = new RegExp('^(?:(?:zrob|zrobic|zrobisz|pstryknij|cyknij|strzel|zapisz) )?' +
  '(?:(?:zrzut|screen|screena|skrin|skrina|screenshot|screenshota|screen shot|print screen|printscreen)(?: ekranu)?' +
  '|(?:zdjecie|fotke) ekranu)$');
const PULPIT = new RegExp('^(?:(?:pokaz|pokazac|odslon|przejdz na|wroc na|idz na) pulpit' +
  '|(?:zminimalizuj|zminimalizowac|minimalizuj|zwin|schowaj|ukryj) (?:(?:wszystkie|te|moje) )*(?:okna|wszystko))$');

// jasność: dozwolone są tylko te słowa i liczby — jakiekolwiek inne słowo = to nie polecenie
const SLOWA_JASNOSCI = new RegExp('^(?:\\d{1,3}|%|procent|ustaw|ustawic|zmien|daj|zrob|zwieksz|zwiekszyc|podnies|' +
  'podniesc|podkrec|zmniejsz|zmniejszyc|obniz|obnizyc|jasnosc|jasnosci|jasniej|ciemniej|rozjasnij|rozjasnic|' +
  'przyciemnij|przyciemnic|sciemnij|sciemnic|ekran|ekranu|monitor|monitora|komputera|laptopa|na|do|o|w|gore|dol|' +
  'gory|dolu|troche|odrobine|lekko|ciut|delikatnie|duzo|mocno|bardzo|znacznie|jeszcze|maks|maksa|max|maksimum|' +
  'maksymalna|full|pol|polowe|min|minimum|minimalna)$');

// → { poziom } | { o } | {} (nie wiadomo, o ile) | null (to nie o jasności)
function jasnosc(s) {
  if (!/\b(?:jasnosc|jasnosci|jasniej|ciemniej|rozjasni|przyciemni|sciemni)/.test(s) ||
    !s.split(' ').every((w) => SLOWA_JASNOSCI.test(w))) return null;
  const gora = /\b(?:jasniej|rozjasni[a-z]*|zwieksz[a-z]*|podnies[a-z]*|podkrec|w gore|do gory)\b/.test(s);
  const dol = /\b(?:ciemniej|przyciemni[a-z]*|sciemni[a-z]*|zmniejsz[a-z]*|obniz[a-z]*|w dol|do dolu)\b/.test(s);
  const kierunek = gora ? 1 : -1;
  const o = /\bo (\d{1,3})\b/.exec(s);
  if ((gora || dol) && o) return { o: kierunek * przytnij(Number(o[1]), 0, 100) };
  const na = /\b(?:na|do) (\d{1,3})\b/.exec(s) || /\b(\d{1,3}) ?(?:%|procent)/.exec(s)
    || /\bjasnosc[a-z]* (?:(?:ekranu|monitora) )?(\d{1,3})\b/.exec(s);
  if (na) return { poziom: przytnij(Number(na[1]), 0, 100) };
  if (/\b(?:maks|maksa|max|maksimum|maksymalna|full)\b/.test(s)) return { poziom: 100 };
  if (/\b(?:min|minimum|minimalna)\b/.test(s)) return { poziom: 0 };
  if (/\bna (?:pol|polowe)\b/.test(s)) return { poziom: 50 };
  if (!gora && !dol) return {};
  const sama = /\b(\d{1,3})\b/.exec(s);             // „jaśniej 20” = o 20
  const ile = sama ? przytnij(Number(sama[1]), 0, 100)
    : /troche|odrobin|lekko|ciut|delikatnie/.test(s) ? 5 : /duzo|mocno|bardzo|znacznie/.test(s) ? 25 : 10;
  return { o: kierunek * ile };
}

// → { typ: 'zablokuj' | 'uspij' | 'zrzut' | 'pulpit' } | { typ: 'jasnosc', poziom? , o? } | null
function system(zdanie) {
  const s = golePolecenie(zdanie);
  if (ZABLOKUJ.test(s)) return { typ: 'zablokuj' };
  if (USPIJ.test(s)) return { typ: 'uspij' };
  if (ZRZUT.test(s)) return { typ: 'zrzut' };
  if (PULPIT.test(s)) return { typ: 'pulpit' };
  const j = jasnosc(s);
  return j && { typ: 'jasnosc', ...j };
}

/* ---------- muzyka i przewijanie ---------- */

// → 'poczatek' | 'prev' | 'next' | 'pauza' | 'graj' | null
function muzyka(zdanie) {
  const s = bez(zdanie);
  if (/\bodpauzuj/.test(s)) return 'graj';
  if (/od poczatku|od nowa/.test(s)) return 'poczatek';
  if (/poprzedni|\bcofnij|wczesniejsz/.test(s)) return 'prev';
  if (/\b(graj|grac|puszczaj|lec|lecimy) dalej\b/.test(s)) return 'graj';     // „dalej” tu nie znaczy następnej
  if (/nastepn|\bzmien|\bdalej\b|przelacz|pomin|\bskip\b|\bnext\b|\binn(a|y|e) (piosenk|utwor|kawal|nut)/.test(s)) return 'next';
  if (/pauz|\bstop(uj)?\b|zatrzymaj|wstrzymaj|przestan grac|wylacz (te |ta |to |ten )?(muzyk|piosenk|utwor|kawal|nute)/.test(s)) return 'pauza';
  if (/\bgraj|\bzagraj|\bpusc|wznow|\bplay\b|odtworz|\bwlacz|kontynuuj/.test(s)) return 'graj';
  return null;
}

/* „puść <utwór>” — wyszukiwanie, gdy jest fraza albo nic nie gra */

const slowo = (w) => bez(w).replace(/^[^a-z0-9]+|[^a-z0-9]+$/g, '');
const PRZED_PUSZCZANIEM = /^(?:szkro|hej|no|a|prosze|czy|mozesz|moglbys|moglabys|mi|to|teraz|)$/;
const PUSZCZAJ = /^(?:pusc|puscic|puscisz|puszczaj|zagraj|zagrac|graj|odtworz|odtworzyc|wlacz|wlaczyc|play)$/;
const SERWIS = /^(?:(youtube[a-z]*|yt|jutub[a-z]*)|(spoti[a-z]*))$/;
const GRZECZNE = /^(?:mi|mnie|prosze|teraz|sobie|jeszcze|)$/;
const OGOLNE = /^(?:cos|jakas|jakis|jakies|jakiegos|troche|muzyk[a-z]*|muzyczk[a-z]*|piosenk[a-z]*|utwor[a-z]*|kawal(?:ek|ki|ka)|nut(?:a|e|y|ke|ki))$/;
const ZAIMKI = /^(?:ta|te|to|tej|tego|ten)$/;
// same takie słowa = nie ma czego szukać („graj dalej”, „włącz to z powrotem”)
const BEZ_TRESCI = /^(?:dalej|z|powrotem|od|raz|znowu|ponownie|ja|go|inn(?:a|y|e|ego|ej)|wstrzyman[a-z]*|zatrzyman[a-z]*|spauzowan[a-z]*)$/;

// → { fraza (pusta = po prostu „graj”), serwis: 'youtube' | 'spotify' } albo null, gdy to nie „puść …”
function doPuszczenia(zdanie) {
  const slowa = String(zdanie || '').trim().split(/\s+/);
  let i = 0;
  while (i < slowa.length && PRZED_PUSZCZANIEM.test(slowo(slowa[i]))) i++;
  if (i >= slowa.length || !PUSZCZAJ.test(slowo(slowa[i]))) return null;
  let serwis = 'youtube';
  const reszta = [];
  for (const w of slowa.slice(i + 1)) {
    const s = slowo(w);
    const m = SERWIS.exec(s) || (s === 'tube' && slowo(reszta[reszta.length - 1] || '') === 'you' ? [s, s] : null);
    if (!m) { reszta.push(w); continue; }
    if (s === 'tube') reszta.pop();
    serwis = m[2] ? 'spotify' : 'youtube';
    if (/^(?:na|w|we|z|ze|przez)$/.test(slowo(reszta[reszta.length - 1] || ''))) reszta.pop();
  }
  while (reszta.length) {
    const s = slowo(reszta[0]), dalej = reszta.length > 1 ? slowo(reszta[1]) : '';
    if (!GRZECZNE.test(s) && !OGOLNE.test(s) && !(ZAIMKI.test(s) && (!dalej || OGOLNE.test(dalej)))) break;
    reszta.shift();
  }
  while (reszta.length && GRZECZNE.test(slowo(reszta[reszta.length - 1]))) reszta.pop();
  const pusta = reszta.every((w) => [GRZECZNE, OGOLNE, ZAIMKI, BEZ_TRESCI].some((r) => r.test(slowo(w))));
  return { fraza: pusta ? '' : reszta.join(' ').replace(/^[\s,:–"„”-]+|[\s,.!?"„”]+$/g, ''), serwis };
}

function adresMuzyki(serwis, fraza, maSpotify) {
  const f = encodeURIComponent(fraza);
  if (serwis !== 'spotify') return 'https://www.youtube.com/results?search_query=' + f;
  return maSpotify ? 'spotify:search:' + f : 'https://open.spotify.com/search/' + f;
}

const PORZADKOWE = {
  pierwsza: 1, pierwszej: 1, druga: 2, drugiej: 2, trzecia: 3, trzeciej: 3, czwarta: 4, czwartej: 4, piata: 5, piatej: 5
};

// → { typ: 'zwrotka' } | { typ: 'do', sekundy } | { typ: 'o', sekundy: ±n } | null
function przewin(zdanie) {
  const s = cyfry(zdanie)
    .replace(/\b([a-z]+)(?= (?:minut|sekund))/g, (w) => (Object.hasOwn(PORZADKOWE, w) ? String(PORZADKOWE[w]) : w))
    .replace(/(\d)\.(?= )/g, '$1');
  if (/zwrotk|refren/.test(s)) return { typ: 'zwrotka' };
  if (/od poczatku|na poczatek|do poczatku|od nowa/.test(s)) return { typ: 'do', sekundy: 0 };

  const tyl = /w tyl|do tylu|wstecz|\bcofn|\bwroc/.test(s);
  const przod = /do przodu|w przod|naprzod|\bdalej\b|przeskocz/.test(s);
  const oIle = /\bo (?:\d+ |pol )?(?:sek|s\b|min)/.test(s);
  const zegar = /\b(?:(\d{1,2}):)?(\d{1,3}):([0-5]\d)\b/.exec(s);
  if (zegar) {
    const t = Number(zegar[1] || 0) * 3600 + Number(zegar[2]) * 60 + Number(zegar[3]);
    if ((przod || tyl) && /\bo \d/.test(s)) return { typ: 'o', sekundy: tyl ? -t : t };
    return { typ: 'do', sekundy: t };
  }

  // „do minuty 2”, „na 40 sekundę” — konkretne miejsce; reszta z kierunkiem albo ilością — przesunięcie
  const miejsce = /\b(?:do|na|od) (?:\d+ )?(?:minut|min\b|sekund)/.test(s);
  const ilePrzed = /\b\d+ (?:minut|min\b|sek|s\b)/.test(s);
  if (!miejsce && (tyl || przod || oIle || (/przewin/.test(s) && ilePrzed))) {
    let t = 0;
    if (/\bpol minut/.test(s)) t = 30;
    else {
      const min = /(?:\b(\d+) )?\b(?:minut[a-z]*|min\b)/.exec(s);
      const sek = /\b(\d+) (?:sekund[a-z]*|sek\b|s\b)/.exec(s);
      if (min) t += Number(min[1] || 1) * 60;
      if (sek) t += Number(sek[1]);
      if (!min && !sek) {
        const sama = /\b(\d+)\b/.exec(s);
        t = sama ? Number(sama[1]) : /sekund/.test(s) ? 1 : 10;
      }
    }
    return { typ: 'o', sekundy: tyl ? -t : t };
  }

  const przed = /\b(\d+) (?:minut[a-z]*|min\b)(?: (?:i )?(\d+))?/.exec(s);
  if (przed) return { typ: 'do', sekundy: Number(przed[1]) * 60 + Number(przed[2] || 0) };
  const po = /\b(minut[a-z]*|min\b)(?: (\d+))?(?: i (\d+))?/.exec(s);
  if (po) {
    const reszta = Number(po[3] || 0);
    if (po[2] === undefined) return { typ: 'do', sekundy: 60 + reszta };
    const n = Number(po[2]);
    // „na minutę 30” to 1:30, ale „do minuty 2” to druga minuta
    if (po[1] === 'minute' && n >= 10) return { typ: 'do', sekundy: 60 + n };
    return { typ: 'do', sekundy: n * 60 + reszta };
  }
  const sek = /\b(\d+) (?:sekund[a-z]*|sek\b|s\b)/.exec(s) || /\bsekund[a-z]* (\d+)/.exec(s);
  return sek ? { typ: 'do', sekundy: Number(sek[1]) } : null;
}

/* ---------- otwieranie i szukanie ---------- */

// Stała lista — ma pierwszeństwo przed menu Start. adres = https / ms-settings, program = nazwa pliku exe.
const CELE = [
  { nazwa: 'Menedżer zadań', wzor: /\b(menedzer|menadzer|manager)[a-z]* zadan|\btaskmgr\b|\btask ?manager/, program: 'Taskmgr.exe' },
  { nazwa: 'YouTube', wzor: /\b(youtube[a-z]*|you tube|jutub[a-z]*|yt)\b/, adres: 'https://www.youtube.com/' },
  { nazwa: 'Gmail', wzor: /\bgmail[a-z]*|\bpoczt[a-z]*/, adres: 'https://mail.google.com/' },
  // „Google Chrome” to program (menu Start), nie strona google.com
  { nazwa: 'Google', wzor: /\b(?:googl|gugl)[a-z]*\b(?![ -]?chrom)/, adres: 'https://www.google.com/' },
  { nazwa: 'Spotify', wzor: /\bspoti[a-z]*/, adres: 'https://open.spotify.com/' },
  { nazwa: 'GitHub', wzor: /\bgit ?hub[a-z]*/, adres: 'https://github.com/' },
  { nazwa: 'TikTok', wzor: /\btik[ -]?tok[a-z]*/, adres: 'https://www.tiktok.com/' },
  { nazwa: 'Claude', wzor: /\bclaude[a-z]*/, adres: 'https://claude.ai/' },
  { nazwa: 'Notatnik', wzor: /\bnotatnik[a-z]*|\bnotepad/, program: 'notepad.exe' },
  { nazwa: 'Kalkulator', wzor: /\bkalkulator[a-z]*/, program: 'calc.exe' },
  { nazwa: 'Paint', wzor: /\bpaint(a|cie|em)?\b/, program: 'mspaint.exe' },
  { nazwa: 'Eksplorator plików', wzor: /\b(eksplorator|explorer)[a-z]*|\bmoj komputer\b/, program: 'explorer.exe' },
  { nazwa: 'Ustawienia Windows', wzor: /\bustawieni[a-z]*/, adres: 'ms-settings:' }
];

function otworz(zdanie) {
  const s = bez(zdanie);
  return CELE.find((c) => c.wzor.test(s)) || null;
}

/* programy z menu Start (poza stałą listą) */

const OKOLICE_NAZWY = new Set(('szkro hej no a czy prosze mozesz moglbys moglabys mi teraz otworz otworzyc wlacz wlaczyc ' +
  'odpal odpalic uruchom uruchomic zalacz startuj program programu aplikacje aplikacja apke apka gre dla mnie na ' +
  'komputerze').split(' '));

const prostaNazwa = (s) => bez(s).replace(/[^a-z0-9+#']+/g, ' ').trim();

// „Otwórz mi program Discord, proszę” → „discord” (bez ogonków; pusta = nie wiadomo, co otworzyć)
function nazwaProgramu(zdanie) {
  const slowa = prostaNazwa(zdanie).split(' ');
  while (slowa.length && OKOLICE_NAZWY.has(slowa[0])) slowa.shift();
  while (slowa.length && OKOLICE_NAZWY.has(slowa[slowa.length - 1])) slowa.pop();
  return slowa.join(' ');
}

// programy: [{ nazwa, sciezka }] → pasujące (0 = brak, więcej niż 1 = niejednoznaczne). Najpierw cała nazwa,
// potem całe słowa wewnątrz nazwy („chrome” → „Google Chrome”); odmiana: „discorda”, „chrome'a”, „operę”.
function znajdzProgram(fraza, programy) {
  const q = prostaNazwa(fraza);
  if (q.length < 2) return [];
  const odmiany = [q, q.replace(/'?(?:a|em|ie|u)$/, ''), q.replace(/e$/, 'a')]
    .map((w) => w.replace(/'/g, '')).filter((w) => w.length >= 3 || w === q);
  const nazwy = new Map();
  for (const p of programy) {
    const n = prostaNazwa(p.nazwa).replace(/'/g, '');
    if (/uninstall|odinstal|deinstal|\bunins|^usun\b/.test(n) || nazwy.has(n)) continue;
    nazwy.set(n, p);
  }
  const zbite = (s) => s.replace(/ /g, '');
  for (const pasuje of [(n, w) => zbite(n) === zbite(w), (n, w) => (' ' + n + ' ').includes(' ' + w + ' ')]) {
    for (const w of odmiany) {
      const trafione = [...nazwy].filter(([n]) => pasuje(n, w)).map(([, p]) => p);
      if (trafione.length) return trafione;
    }
  }
  return [];
}

// skrót do powłoki systemu otwieramy dopiero po potwierdzeniu (jak „terminal”)
const toPowloka = (nazwa) => /powershell|\bcmd\b|terminal|wiersz polecen|command prompt|\bbash\b/.test(bez(nazwa));

// Z polecenia „weź mi poszukaj w necie informacji o żubrach, proszę” ma zostać sam temat („żubrach”).
const KONIEC_SLOWA = '(?=[\\s,:;?!.–\\-]|$)';
const zacznijOd = (wzor) => new RegExp('^[\\s,:;–\\-]*(?:' + wzor + ')' + KONIEC_SLOWA, 'iu');
const MIEJSCE_W_SIECI = '(?:w|na) (?:necie|neci|internecie|sieci|google|googlach|googlu|guglach|guglu|przeglądarce|przegladarce)';
const PRZED_CZASOWNIKIEM = zacznijOd('szkro|hej|ej|no|a|to|teraz|jeszcze|może|moze|dobra|ok|okej|weź|wez|proszę|prosze|czy|możesz|mozesz|mógłbyś|moglbys|' +
  'mogłabyś|moglabys|(?:chcę|chce|chciałbym|chcialbym|chciałabym|chcialabym),? (?:żebyś|zebys|abyś|abys)|mi|' + MIEJSCE_W_SIECI);
const CZASOWNIK_SZUKANIA = zacznijOd('(?:wy|po)?szukaj(?:cie)?|(?:wy|po)?szuka(?:ć|c|sz|j)|(?:wy|po)szuka(?:ł|l|ła|la)(?:byś|bys|ś|s)?|' +
  'znajdź|znajdz|znaleźć|znalezc|znajdziesz|sprawdź|sprawdz|sprawdzić|sprawdzic|zobacz|(?:wy|za)?(?:googluj|gugluj)');
const PO_CZASOWNIKU = zacznijOd('mi|proszę|prosze|dla mnie|' + MIEJSCE_W_SIECI + '|' +
  '(?:(?:jakieś|jakies|jakichś|jakichs) )?(?:informacje|informacji|info|wiadomości|wiadomosci|coś|cos|czegoś|czegos)(?: (?:więcej|wiecej))? (?:o|na temat)|' +
  'na temat|(?:co|kto) to (?:jest|są|sa|był|byl|była|byla)|(?:co|kto) to|(?:czym|kim) (?:jest|są|sa|był|byl|była|byla)');
const KONIEC_SZUKANIA = new RegExp('(?:^|[\\s,]+)(?:' + MIEJSCE_W_SIECI + '|proszę|prosze|dla mnie)[\\s?!.]*$', 'iu');

function obetnij(tekst, wzor) {
  let t = tekst, przed;
  do { przed = t; t = t.replace(wzor, ''); } while (t !== przed);
  return t;
}

// → fraza do wyszukiwarki (pusta = nie wiadomo, czego szukać)
function szukaj(zdanie) {
  let t = obetnij(String(zdanie || ''), PRZED_CZASOWNIKIEM).replace(CZASOWNIK_SZUKANIA, '');
  t = obetnij(t, PO_CZASOWNIKU).replace(/\s+w necie(?=\s)/giu, '');
  return obetnij(t.replace(/[\s,:;?!.]+$/, ''), KONIEC_SZUKANIA).replace(/^[\s,:;–-]+|[\s,:;–-]+$/g, '').trim();
}

// gdzie szukać: 'przegladarka' (wskazana wprost) | 'komputer' | 'siec' (odpowiedź w czacie) | null (nie padło polecenie)
function gdzieSzukac(zdanie) {
  const s = bez(String(zdanie || ''));
  if (/\b(?:w|na) (?:googl|gugl)[a-z]*|\b(?:wy|za)?(?:googluj|gugluj)|\bw przegladarce\b|\bna (?:youtube|yt|jutub[a-z]*|spotify)\b/.test(s)) return 'przegladarka';
  if (/\b(?:plik|folder|dysk)[a-z]*|\bna (?:moim )?(?:komputerze|kompie|laptopie|pulpicie)\b/.test(s)) return 'komputer';
  if (/\b(?:wy|po)?szuka|\b(?:w|na) (?:necie|internecie|sieci)\b/.test(s)) return 'siec';
  return null;
}

const adresSzukania = (fraza) => 'https://www.google.com/search?q=' + encodeURIComponent(fraza);

/* ---------- pytania do internetu (tylko przy włączonym „Odpowiadaj z internetu”) ---------- */

const GRZECZNOSC = '^[\\s,]*(?:(?:szkro|hej|no|a|proszę|prosze|czy|możesz|mozesz|mógłbyś|moglbys|mogłabyś|moglabys)[\\s,!:]+)*';
const POGODA = new RegExp(GRZECZNOSC +
  '(?:(?:wyszukaj|poszukaj|szukaj|sprawdź|sprawdz|pokaż|pokaz|podaj|powiedz)(?:\\s+mi)?[\\s,:]+)?' +
  '(?:(?:jaka|jak)(?:\\s+(?:jest|tam|teraz|dzisiaj|dziś|dzis))*\\s+)?pogod[aeęy](?:\\s+(?:jest|mamy|teraz|dzisiaj|dziś|dzis))*' +
  '[\\s,]+(?:w|we|dla)\\s+(.+?)(?:[\\s,]+(?:teraz|dzisiaj|dziś|dzis|proszę|prosze))*[\\s?!.]*$', 'iu');
const NAZWA_MIEJSCA = /^\p{L}[\p{L}.'’-]*(?: \p{L}[\p{L}.'’-]*){0,3}$/u;
// prognoz na później i „pogody w domu” nie obsługujemy — zostaje dotychczasowe zachowanie
const NIE_MIEJSCE = /\b(?:jutr|pojutrz|weekend|tygodni|miesiac|godzin|wieczor|nocy|rano|poniedzial|wtorek|srod[ea]|czwartek|piatek|sobot|niedziel|domu|pokoju|necie|internecie|sieci|googl)|\b(?:za|na)\b/;

const POLECENIE_SZUKAJ = new RegExp(GRZECZNOSC +
  '(?:wyszukaj|poszukaj|szukaj|wyszukać|wyszukac|poszukać|poszukac)(?=[\\s,:]|$)', 'iu');
// wskazany inny serwis albo rzeczy z komputera — to nie sprawa dla Wikipedii
const NIE_WIKIPEDIA = /googl|gugl|youtube|\byt\b|jutub|spoti|\b(?:plik|folder|dysk|komput|laptop|pamie)|\b(?:moj|moja|moje|mojej|mojego|moim|moich)\b/;

const PYTANIE_O_HASLO = new RegExp(GRZECZNOSC + '(?:(?:co to (?:jest|są|sa)|czym (?:jest|są|sa))|' +
  '(kto to(?:\\s+(?:jest|był|byl|była|byla))?|kim (?:jest|był|byl|była|byla)))(?=[\\s,:])[\\s,:]+(.+?)[\\s?!.]*$', 'iu');
// rozmowa, pytania o SZkrO, o użytkownika, o czas i o ten komputer
const ROZMOWA = new RegExp('^(?:za|ze|co|kto|jak)\\b|\\b(?:to|ten|ta|te|tego|tej|tamto|tamten|tam|tu|tutaj|taki|taka|takie|' +
  'jest|sa|byl|byla|ja|ty|mnie|mi|ciebie|cie|tobie|ci|on|ona|ono|oni|nas|nam|was|wam|moj|moja|moje|mojego|mojej|moim|' +
  'moich|twoj|twoja|twoje|twojego|twojej|twoim|nasz|nasza|nasze|wasz|wasza|wasze|swoj|swoja|swoje|data|wczoraj|teraz|' +
  'jutro|komp|kompa|kompie)\\b|\\b(?:szkro|atol|szykai|bielik|pamie|komputer|laptop|pulpit|godzin|dzis)');
const PO_KTO_TO = /^(?:wie|widzi|slyszy|robi|dzwoni|pisze|idzie|mowi|zrozumie|moze|ma|bedzie|potrafi|umie|czyta|gra|spiewa)\b/;

// → { typ: 'pogoda', miasto } | { typ: 'haslo', fraza, szukanie?, osoba? } | null
function zInternetu(zdanie) {
  const z = String(zdanie || '').trim();
  const p = POGODA.exec(z);
  if (p) {
    return NAZWA_MIEJSCA.test(p[1]) && p[1].length <= 60 && !NIE_MIEJSCE.test(bez(p[1]))
      ? { typ: 'pogoda', miasto: p[1] } : null;
  }
  const dobra = (f) => f.length >= 2 && f.length <= 80 && f.split(/\s+/).length <= 8;
  if (POLECENIE_SZUKAJ.test(z) || (gdzieSzukac(z) === 'siec' && CZASOWNIK_SZUKANIA.test(obetnij(z, PRZED_CZASOWNIKIEM)))) {
    const fraza = szukaj(z).replace(/[\s?!.]+$/, '');
    return dobra(fraza) && !NIE_WIKIPEDIA.test(bez(z)) && !/\b(?:szkro|atol)\b|\bpogod/.test(bez(fraza))
      ? { typ: 'haslo', fraza, szukanie: true } : null;
  }
  const m = PYTANIE_O_HASLO.exec(z);
  if (!m) return null;
  const fraza = m[2].replace(/^[„"'«]+|[”"'»]+$/g, '').trim();
  const s = bez(fraza);
  if (!dobra(fraza) || !/\p{L}/u.test(fraza) || ROZMOWA.test(s)) return null;
  // „kto to zrobił”, „kto to wie” — to nie pytanie o osobę
  if (m[1] && bez(m[1]) === 'kto to' && (PO_KTO_TO.test(s) || /^\p{Ll}*(?:ł|ła|ło|li|ły)(?!\p{L})/u.test(fraza))) return null;
  return { typ: 'haslo', fraza, osoba: !!m[1] };
}

/* ---------- odpowiedzi od razu, bez modelu ---------- */

const KIM_JESTEM = 'Jestem SZkrO 1.0, asystentem od polskiego studia SZykAI, zbudowanym na modelu Bielik 4.5B v3 Instruct od SpeakLeash.';
const CO_POTRAFIE = 'Ustawiam i zatrzymuję minutnik, steruję muzyką i głośnością, puszczam utwory, otwieram programy i strony, ' +
  'włączam moduły wyspy, blokuję lub usypiam komputer (po potwierdzeniu), robię zrzut ekranu, zmieniam jasność, ' +
  'zapamiętuję to, o co poprosisz, szukam w Wikipedii i odpowiadam na proste pytania. Czasem się mylę.';
const DZIALANIA = { '+': '+', 'plus': '+', 'dodac': '+', '-': '−', 'minus': '−', 'odjac': '−', '*': '×', 'x': '×', '×': '×', 'razy': '×',
  '/': ':', ':': ':', 'przez': ':', 'podzielic przez': ':', 'podzielone przez': ':', 'dzielone przez': ':' };
const RACHUNEK = /^(?:(?:ile (?:to |jest |to jest |bedzie )?)|(?:policz|oblicz) )?(\d+(?:[.,]\d+)?) ?(\+|-|\*|x|×|\/|:|plus|dodac|minus|odjac|razy|podzielic przez|podzielone przez|dzielone przez|przez) ?(\d+(?:[.,]\d+)?)$/;

// → gotowa odpowiedź albo null; tylko CAŁE zdanie pasuje, żeby nie przechwycić rozmowy
function natychmiast(zdanie, data = new Date()) {
  const s = bez(String(zdanie || '')).replace(/[?!]+|\.$/g, '').replace(/\s+/g, ' ').trim()
    .replace(/^(?:(?:szkro|hej|czesc|a|no|powiedz mi|powiedz),? )+/, '');
  if (/^(?:ktora(?: jest)?(?: teraz)? godzina|jaka (?:jest )?godzina)(?: (?:jest|teraz))?$/.test(s)) {
    return 'Jest ' + data.toLocaleTimeString('pl-PL', { hour: '2-digit', minute: '2-digit' }) + '.';
  }
  if (/^(?:jaki (?:jest )?(?:dzisiaj|dzis) (?:jest )?dzien|jaki (?:mamy |jest )?(?:dzisiaj|dzis) dzien|jaka (?:jest )?(?:dzisiaj |dzis )?(?:jest )?data|ktorego (?:dzisiaj |dzis )?(?:mamy|jest))(?: (?:dzisiaj|dzis))?$/.test(s)) {
    return 'Dziś jest ' + data.toLocaleDateString('pl-PL', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }) + '.';
  }
  if (/^(?:(?:kim|kto) (?:ty )?jestes|jak (?:sie nazywasz|masz na imie)|przedstaw sie)$/.test(s)) return KIM_JESTEM;
  if (/^(?:co (?:ty )?(?:potrafisz|umiesz)(?: robic| zrobic)?|w czym (?:mozesz (?:mi )?)?pomoc|co mozesz(?: zrobic)?|pomoc)$/.test(s)) return CO_POTRAFIE;
  const r = RACHUNEK.exec(s);
  if (!r) return null;
  const a = Number(r[1].replace(',', '.')), b = Number(r[3].replace(',', '.')), znak = DZIALANIA[r[2]];
  if (znak === ':' && b === 0) return 'Przez zero się nie dzieli.';
  const wynik = znak === '+' ? a + b : znak === '−' ? a - b : znak === '×' ? a * b : a / b;
  const pl = (n) => n.toLocaleString('pl-PL', { maximumFractionDigits: 6, useGrouping: false });
  return pl(a) + ' ' + znak + ' ' + pl(b) + ' = ' + pl(wynik);
}

/* ---------- pamięć ---------- */

const POCZATEK_PAMIECI = /^[\s,]*(?:szkro[\s,!]+)?(?:proszę[\s,]+|prosze[\s,]+)?(?:zapamiętaj|zapamietaj|zanotuj|pamiętaj|pamietaj)(?:\s+(?:sobie|proszę|prosze)(?=[\s,:]|$))*[\s,:–-]*(?:(?:że|ze|iż)\s+)?/iu;

function doZapamietania(zdanie) {
  return String(zdanie || '').replace(POCZATEK_PAMIECI, '').trim();
}

// Haseł, kodów i numerów nie zapisujemy — plik pamięci to zwykły tekst na dysku.
function wygladaNaTajne(zdanie) {
  const s = bez(zdanie);
  if (/\bhas(l|el)|password|\bpin(u|em|y|ow)?\b|\bblik|token|\bklucz(a|e|y|em|u|ami|ow)?\b|\bapi.?key|\bcvv|\bcvc|\bpesel/.test(s)) return true;
  if (/\b(numer|nr)[a-z]* (mojej |mojego )?(karty|konta|dowodu|paszportu)|\bkart[ay] (platnicz|kredytow|debetow|bankow)/.test(s)) return true;
  if (/(?:\d[ -]?){11,}/.test(s)) return true;                       // numer karty, konta, PESEL
  return String(zdanie).split(/\s+/).some((w) => /\bsk-|\bghp_/.test(w)
    || (w.length >= 20 && /\d/.test(w) && /[a-z]/i.test(w) && !w.includes('://')));
}

const POMIN = new Set(('zapomnij zapomniec prosze szkro ze o to co tym tamto ten ta te tego moj moja moje moim mojej mnie mi ja ' +
  'sie jest mam na w z i a do od po juz nie pamietasz pamiec pamieci wpis wpisy wszystko wszystkim wszystkie cala cale calej ' +
  'wyczysc usun informacje informacji').split(' '));

const slowaKluczowe = (s) => bez(s).split(/[^a-z0-9]+/).filter((w) => w.length >= 2 && !POMIN.has(w));

// proste dopasowanie początków słów (końcówki odmiany nie przeszkadzają)
function podobne(a, b) {
  if (a === b) return true;
  const n = Math.max(3, Math.min(a.length, b.length) - 2);
  return a.length >= n && b.length >= n && a.slice(0, n) === b.slice(0, n);
}

// czy choć jedno słowo frazy pojawia się (z dokładnością do odmiany) w którymś z tekstów
function wPamieci(fraza, wpisy) {
  const slowa = slowaKluczowe(fraza);
  return wpisy.some((w) => { const jego = slowaKluczowe(w); return slowa.some((s) => jego.some((j) => podobne(s, j))); });
}

// wpisy: teksty z pamięci →{ wszystko: bool, pasujace: [teksty z największą liczbą wspólnych słów] }
function doZapomnienia(zdanie, wpisy) {
  const slowa = slowaKluczowe(zdanie);
  if (!slowa.length && /\bwszystk|\bcal[a-z]* pamiec|\bwyczysc pamiec/.test(bez(zdanie))) return { wszystko: true, pasujace: [] };
  const oceny = wpisy.map((w) => {
    const jego = slowaKluczowe(w);
    return { w, ile: slowa.filter((s) => jego.some((j) => podobne(s, j))).length };
  });
  const max = Math.max(0, ...oceny.map((o) => o.ile));
  return { wszystko: false, pasujace: max ? oceny.filter((o) => o.ile === max).map((o) => o.w) : [] };
}

module.exports = {
  AKCJE, rozpoznajAkcje, bez, cyfry, czas, czasZOdpowiedzi, doPieca,glosnosc, muzyka, przewin, CELE, otworz, szukaj, gdzieSzukac,
  adresSzukania, doZapamietania, wygladaNaTajne, doZapomnienia, zatrzymajMinutnik, MODULY, modul, doPuszczenia,
  adresMuzyki, natychmiast, nazwaProgramu, znajdzProgram, toPowloka, system, zInternetu, wPamieci
};
