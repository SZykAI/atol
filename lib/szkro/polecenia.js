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
  if (/\bodcisz|\bprzywroc (dzwiek|glos)|\bwlacz (z powrotem )?(dzwiek|glos)\b/.test(s)) return { typ: 'odcisz' };
  if (/\bwycisz|\bwylacz (dzwiek|glos)|\bmute\b|\bcisza\b/.test(s)) return { typ: 'wycisz' };
  const gora = /glosniej|podglos|poglosn|zglosn|daj miodu|podkrec|podnies|zwieksz|w gore|do gory/.test(s);
  const dol = /ciszej|scisz|przycisz|zmniejsz|obniz|w dol/.test(s);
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

/* ---------- muzyka i przewijanie ---------- */

// → 'poczatek' | 'prev' | 'next' | 'pauza' | 'graj' | null
function muzyka(zdanie) {
  const s = bez(zdanie);
  if (/\bodpauzuj/.test(s)) return 'graj';
  if (/od poczatku|od nowa/.test(s)) return 'poczatek';
  if (/poprzedni|\bcofnij|wczesniejsz/.test(s)) return 'prev';
  if (/nastepn|\bzmien|\bdalej\b|przelacz|pomin|\bskip\b|\bnext\b|\binn(a|y|e) (piosenk|utwor|kawal|nut)/.test(s)) return 'next';
  if (/pauz|\bstop\b|zatrzymaj|wstrzymaj|przestan grac|wylacz (muzyk|piosenk)/.test(s)) return 'pauza';
  if (/\bgraj|\bzagraj|\bpusc|wznow|\bplay\b|odtworz|\bwlacz|kontynuuj/.test(s)) return 'graj';
  return null;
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

  const tyl = /w tyl|do tylu|wstecz|\bcofn/.test(s);
  const przod = /do przodu|w przod|naprzod|\bdalej\b/.test(s);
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

// Stała lista — nic spoza niej nie zostanie otwarte. adres = https / ms-settings, program = nazwa pliku exe.
const CELE = [
  { nazwa: 'Menedżer zadań', wzor: /\b(menedzer|menadzer|manager)[a-z]* zadan|\btaskmgr\b|\btask ?manager/, program: 'Taskmgr.exe' },
  { nazwa: 'YouTube', wzor: /\b(youtube[a-z]*|you tube|jutub[a-z]*|yt)\b/, adres: 'https://www.youtube.com/' },
  { nazwa: 'Gmail', wzor: /\bgmail[a-z]*|\bpoczt[a-z]*/, adres: 'https://mail.google.com/' },
  { nazwa: 'Google', wzor: /\bgoogl[a-z]*|\bgugl[a-z]*/, adres: 'https://www.google.com/' },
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

const POCZATEK_SZUKANIA = /^[\s,]*(?:(?:szkro|proszę|prosze|hej)[\s,!]+)*(?:(?:wyszukaj|poszukaj|znajdź|znajdz|sprawdź|sprawdz|wygoogluj|zagoogluj|wygugluj|zagugluj|googluj)(?=[\s,:]|$))?(?:[\s,:]+(?:mi|proszę|prosze|w necie|w internecie|w sieci|w google|w googlach|w googlu|na google)(?=[\s,:?!.]|$))*[\s,:]*/iu;
const KONIEC_SZUKANIA = /(?:^|[\s,]+)(?:w necie|w internecie|w sieci|w google|w googlach|w googlu|na google)[\s?!.]*$/iu;

// → fraza do wyszukiwarki (pusta = nie wiadomo, czego szukać)
function szukaj(zdanie) {
  return String(zdanie || '').replace(POCZATEK_SZUKANIA, '').replace(KONIEC_SZUKANIA, '').trim();
}

const adresSzukania = (fraza) => 'https://www.google.com/search?q=' + encodeURIComponent(fraza);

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

// wpisy: teksty z pamięci → { wszystko: bool, pasujace: [teksty z największą liczbą wspólnych słów] }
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
  AKCJE, rozpoznajAkcje, bez, cyfry, czas, czasZOdpowiedzi, doPieca,glosnosc, muzyka, przewin, CELE, otworz, szukaj,
  adresSzukania, doZapamietania, wygladaNaTajne, doZapomnienia
};
