// Atol — studio SZykAI
// SZkrO: odpowiedzi z internetu (tylko przy włączonym „Odpowiadaj z internetu”). Wysyłamy wyłącznie szukaną
// frazę albo nazwę miejscowości, tylko przez HTTPS i tylko do hostów z listy. To, co wróci, jest wyłącznie
// tekstem do pokazania: nie trafia do modelu i niczego nie uruchamia. Adresy przycisków składa ten kod.

const P = require('./polecenia');

const HOSTY = new Set(['pl.wikipedia.org', 'geocoding-api.open-meteo.com', 'api.open-meteo.com']);
const LIMIT_CZASU_MS = 6000;           // na całą odpowiedź (także gdy potrzeba kilku zapytań)
const LIMIT_BAJTOW = 200 * 1024;
const MAKS_STRESZCZENIA = 450;
const MAKS_PROB_MIEJSCA = 5;
const DUZE_MIASTO = 20000;             // tylu mieszkańców wystarczy, żeby nie sprawdzać dalszych odmian nazwy

const czysty = (t, ile) => String(typeof t === 'string' ? t : '')
  .replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2066-\u2069]+/g, ' ')
  .replace(/\s+/g, ' ').trim().slice(0, ile);

function skroc(tekst) {
  if (tekst.length <= MAKS_STRESZCZENIA) return tekst;
  const poczatek = tekst.slice(0, MAKS_STRESZCZENIA);
  const kropka = poczatek.lastIndexOf('. ');
  return kropka > 120 ? poczatek.slice(0, kropka + 1) : poczatek.replace(/\s+\S*$/, '') + '…';
}

/* ---------- miejscowości ---------- */

// częste odmiany („w Krakowie”) → mianownik; klucze bez ogonków
const MIEJSCOWNIKI = new Map(Object.entries({
  warszawie: 'Warszawa', krakowie: 'Kraków', lodzi: 'Łódź', wroclawiu: 'Wrocław', poznaniu: 'Poznań',
  gdansku: 'Gdańsk', gdyni: 'Gdynia', sopocie: 'Sopot', szczecinie: 'Szczecin', bydgoszczy: 'Bydgoszcz',
  lublinie: 'Lublin', bialymstoku: 'Białystok', katowicach: 'Katowice', czestochowie: 'Częstochowa',
  radomiu: 'Radom', toruniu: 'Toruń', sosnowcu: 'Sosnowiec', rzeszowie: 'Rzeszów', kielcach: 'Kielce',
  gliwicach: 'Gliwice', zabrzu: 'Zabrze', olsztynie: 'Olsztyn', bytomiu: 'Bytom', opolu: 'Opole',
  'zielonej gorze': 'Zielona Góra', 'jeleniej gorze': 'Jelenia Góra', 'nowym saczu': 'Nowy Sącz',
  'gorzowie wielkopolskim': 'Gorzów Wielkopolski', zakopanem: 'Zakopane', londynie: 'Londyn',
  paryzu: 'Paryż', berlinie: 'Berlin', rzymie: 'Rzym', pradze: 'Praga', wiedniu: 'Wiedeń',
  madrycie: 'Madryt', 'nowym jorku': 'Nowy Jork'
}));

// końcówka miejscownika → możliwe końcówki mianownika (zły strzał odpada, bo nazwa musi się zgadzać)
const KONCOWKI = [
  [/owie$/i, ['ów']], [/niu$/i, ['ń']], [/dze$/i, ['ga']], [/ach$/i, ['e', 'y']], [/ie$/i, ['a', '']],
  [/iu$/i, ['']], [/u$/i, ['', 'e']], [/em$/i, ['e']], [/y$/i, ['', 'a']], [/i$/i, ['a', '']]
];

function odmianyMiejsca(miasto) {
  const znane = MIEJSCOWNIKI.get(P.bez(miasto));
  if (znane) return [znane];
  const wynik = [miasto];
  for (const [wzor, nowe] of KONCOWKI) {
    if (!wzor.test(miasto)) continue;
    for (const n of nowe) {
      const proba = miasto.replace(wzor, n);
      if (proba.length >= 3 && !wynik.includes(proba)) wynik.push(proba);
    }
  }
  return wynik.slice(0, MAKS_PROB_MIEJSCA);
}

// kody pogody WMO
const NIEBO = new Map([
  [0, 'bezchmurnie'], [1, 'prawie bezchmurnie'], [2, 'częściowe zachmurzenie'], [3, 'pochmurno'], [45, 'mgła'],
  [48, 'mgła osadzająca szadź'], [51, 'lekka mżawka'], [53, 'mżawka'], [55, 'gęsta mżawka'],
  [56, 'marznąca mżawka'], [57, 'gęsta marznąca mżawka'], [61, 'lekki deszcz'], [63, 'deszcz'],
  [65, 'ulewny deszcz'], [66, 'marznący deszcz'], [67, 'silny marznący deszcz'], [71, 'lekki śnieg'],
  [73, 'śnieg'], [75, 'intensywny śnieg'], [77, 'ziarnisty śnieg'], [80, 'przelotny deszcz'], [81, 'przelotne opady'],
  [82, 'gwałtowne ulewy'], [85, 'przelotny śnieg'], [86, 'silny przelotny śnieg'], [95, 'burza'],
  [96, 'burza z gradem'], [99, 'silna burza z gradem']
]);

function utworz({ pobieracz = (...a) => globalThis.fetch(...a), limitCzasu = LIMIT_CZASU_MS } = {}) {
  async function pobierz(baza, parametry, signal) {
    const adres = new URL(baza);
    adres.search = new URLSearchParams(parametry).toString();
    if (adres.protocol !== 'https:' || !HOSTY.has(adres.hostname)) throw new Error('niedozwolony adres');
    const odp = await pobieracz(adres.href, {
      signal, redirect: 'error', credentials: 'omit', referrerPolicy: 'no-referrer',
      headers: { 'User-Agent': 'Atol', Accept: 'application/json' }
    });
    if (!odp.ok) throw new Error('HTTP ' + odp.status);
    const czesci = [];
    let bajty = 0;
    for await (const czesc of odp.body || []) {
      bajty += czesc.byteLength;
      if (bajty > LIMIT_BAJTOW) throw new Error('za duża odpowiedź');
      czesci.push(czesc);
    }
    return JSON.parse(Buffer.concat(czesci).toString('utf8'));
  }

  async function zLimitem(praca) {
    const stop = new AbortController();
    const budzik = setTimeout(() => stop.abort(), limitCzasu);
    try { return await praca(stop.signal); } finally { clearTimeout(budzik); }
  }

  return {
    // → { tekst, adres } albo null, gdy nic pasującego; błąd sieci = wyjątek
    haslo: (fraza) => zLimitem(async (signal) => {
      const dane = await pobierz('https://pl.wikipedia.org/w/api.php', {
        action: 'query', format: 'json', formatversion: '2', generator: 'search', gsrsearch: fraza, gsrlimit: '1',
        prop: 'extracts|pageprops', exintro: '1', explaintext: '1', exsentences: '3', ppprop: 'disambiguation'
      }, signal);
      const strona = dane && dane.query && Array.isArray(dane.query.pages) ? dane.query.pages[0] : null;
      if (!strona || !Number.isInteger(strona.pageid) || strona.pageid <= 0) return null;
      const tytul = czysty(strona.title, 120);
      const streszczenie = skroc(czysty(strona.extract, 2000));
      // wyszukiwarka potrafi oddać coś zupełnie obok — choć jedno słowo frazy musi się zgadzać
      if (!tytul || !streszczenie || !P.wPamieci(fraza, [tytul + ' ' + streszczenie])) return null;
      const wiele = strona.pageprops && strona.pageprops.disambiguation !== undefined;
      return {
        tekst: (wiele ? 'Hasło „' + tytul + '” ma kilka znaczeń.' : streszczenie) +
          '\nŹródło: Wikipedia („' + tytul + '”)',
        adres: 'https://pl.wikipedia.org/?curid=' + strona.pageid
      };
    }),

    // → { tekst, adres } albo null, gdy nie ma takiej miejscowości; błąd sieci = wyjątek
    pogoda: (miasto) => zLimitem(async (signal) => {
      let miejsce = null;
      for (const nazwa of odmianyMiejsca(miasto)) {
        const dane = await pobierz('https://geocoding-api.open-meteo.com/v1/search',
          { name: nazwa, count: '10', language: 'pl', format: 'json' }, signal);
        for (const m of dane && Array.isArray(dane.results) ? dane.results : []) {
          if (!m || P.bez(m.name) !== P.bez(nazwa) || !Number.isFinite(m.latitude) || !Number.isFinite(m.longitude)) continue;
          if (!miejsce || (m.population || 0) > (miejsce.population || 0)) miejsce = m;
        }
        if (miejsce && miejsce.population >= DUZE_MIASTO) break;
      }
      if (!miejsce) return null;
      const dane = await pobierz('https://api.open-meteo.com/v1/forecast', {
        latitude: String(miejsce.latitude), longitude: String(miejsce.longitude), timezone: 'auto',
        current: 'temperature_2m,apparent_temperature,relative_humidity_2m,weather_code,wind_speed_10m'
      }, signal);
      const t = (dane && dane.current) || {};
      if (!Number.isFinite(t.temperature_2m)) return null;
      const stopnie = (n) => (Math.round(n) || 0) + '°C';
      const reszta = [
        Number.isFinite(t.apparent_temperature) && 'odczuwalna ' + stopnie(t.apparent_temperature),
        Number.isFinite(t.relative_humidity_2m) && 'wilgotność ' + Math.round(t.relative_humidity_2m) + '%',
        Number.isFinite(t.wind_speed_10m) && 'wiatr ' + Math.round(t.wind_speed_10m) + ' km/h'
      ].filter(Boolean).join(', ');
      const gdzie = [czysty(miejsce.admin1, 60), czysty(miejsce.country, 60)].filter(Boolean).join(', ');
      return {
        tekst: 'Pogoda teraz, ' + czysty(miejsce.name, 80) + (gdzie ? ' (' + gdzie + ')' : '') + ': ' +
          stopnie(t.temperature_2m) + (NIEBO.has(t.weather_code) ? ', ' + NIEBO.get(t.weather_code) : '') + '.' +
          (reszta ? '\n' + reszta[0].toUpperCase() + reszta.slice(1) + '.' : '') + '\nŹródło: Open-Meteo',
        adres: P.adresSzukania('pogoda ' + miasto)
      };
    })
  };
}

module.exports = { utworz, odmianyMiejsca, HOSTY };
