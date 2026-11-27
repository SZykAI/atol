// Atol — studio SZykAI
// Ostra okładka dla ekranu muzyki. Windows podaje często mały obrazek (z Chrome 150×150), więc szukamy większego
// w publicznych wyszukiwarkach Deezer i iTunes: bez konta i klucza. Wysyłane są tylko tytuł i wykonawca, tylko
// gdy ekran muzyki jest otwarty. Gdy nic pewnego się nie znajdzie, zostaje obrazek z Windows.

const ADRES = 'https://itunes.apple.com/search';
const ROZMIAR = 1000;
const CZAS_MS = 6000;
const MAKS_BAJTOW = 3000000;
const PAMIETAJ = 20;

// małe litery, bez ogonków i znaków — do porównywania nazw
function uprosc(s) {
  return String(s || '').toLowerCase().replace(/ł/g, 'l').normalize('NFD').replace(/\p{M}/gu, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}

// „Utwór (Official Video) [4K]” → „Utwór”; „Artysta - Topic” → „Artysta”
function oczysc(tytul, wykonawca) {
  let t = String(tytul || '').replace(/[([][^)\]]*[)\]]/g, ' ');
  t = t.replace(/\b(official( music)? (video|audio)|lyrics?( video)?|teledysk)\b/gi, ' ').replace(/\s(feat|ft)\.?\s.*$/i, ' ');
  let a = String(wykonawca || '').replace(/\s*-\s*topic$/i, '').replace(/vevo$/i, '');
  const czesci = t.split(/\s+[-–—|]\s+/);           // YouTube: „Artysta - Utwór”, a wykonawcą bywa kanał
  if (czesci.length >= 2 && uprosc(czesci[0])) {
    a = czesci[0];
    t = czesci[1];
  }
  return { tytul: t.replace(/\s+/g, ' ').trim(), wykonawca: a.split(/,| & | x /i)[0].trim() };
}

const zawiera = (a, b) => (' ' + a + ' ').includes(' ' + b + ' ');

// Tylko pewne trafienie: zgadza się i tytuł, i wykonawca (zła okładka jest gorsza niż rozmyta).
function wybierz(wyniki, szukane) {
  const t = uprosc(szukane.tytul);
  const a = uprosc(szukane.wykonawca);
  if (!t || !a) return null;
  const pasuje = (w) => {
    const wt = uprosc(oczysc(w.trackName, '').tytul);
    const wa = uprosc(w.artistName);
    return !!wt && !!wa && (wt === t || zawiera(t, wt) || zawiera(wt, t)) && (zawiera(wa, a) || zawiera(a, wa));
  };
  const lista = (Array.isArray(wyniki) ? wyniki : []).filter((w) => w && typeof w.artworkUrl100 === 'string' && pasuje(w));
  const w = lista.find((x) => uprosc(oczysc(x.trackName, '').tytul) === t) || lista[0];
  if (!w) return null;
  const url = w.artworkUrl100.replace(/\/\d+x\d+bb\./, '/' + ROZMIAR + 'x' + ROZMIAR + 'bb.');
  return /^https:\/\/[a-z0-9-]+\.(mzstatic\.com|dzcdn\.net)\//i.test(url) ? url : null;
}

// Źródła po kolei: Deezer (zna też mniej znanych polskich wykonawców), potem iTunes. Wyniki w jednym kształcie.
const ZRODLA = [
  async (fetch, s) => {
    const odp = await fetch('https://api.deezer.com/search?' + new URLSearchParams({ q: s.wykonawca + ' ' + s.tytul, limit: '8' }),
      { signal: AbortSignal.timeout(CZAS_MS) });
    if (!odp.ok) throw new Error('Deezer: ' + odp.status);
    return ((await odp.json()).data || []).map((w) => ({
      trackName: w.title, artistName: w.artist && w.artist.name, artworkUrl100: w.album && w.album.cover_xl
    }));
  },
  async (fetch, s) => {
    const pytanie = new URLSearchParams({
      term: s.wykonawca + ' ' + s.tytul, media: 'music', entity: 'song', limit: '8', country: 'PL'
    });
    const odp = await fetch(ADRES + '?' + pytanie, { signal: AbortSignal.timeout(CZAS_MS) });
    if (!odp.ok) throw new Error('iTunes: ' + odp.status);
    return (await odp.json()).results;
  }
];

function utworz({ fetch, dbg = () => {} }) {
  const pamiec = new Map();          // klucz utworu → obietnica „data:…” albo null

  async function pobierz(tytul, wykonawca) {
    const szukane = oczysc(tytul, wykonawca);
    if (!szukane.tytul || !szukane.wykonawca) return null;
    let url = null, blad = null;
    for (const zrodlo of ZRODLA) {
      try { url = wybierz(await zrodlo(fetch, szukane), szukane); }
      catch (e) { blad = e; }
      if (url) break;
    }
    if (!url) { if (blad) throw blad; return null; }
    const obraz = await fetch(url, { signal: AbortSignal.timeout(CZAS_MS) });
    const typ = obraz.headers.get('content-type') || '';
    if (!obraz.ok || !/^image\/(jpeg|png)/.test(typ)) return null;
    const bajty = Buffer.from(await obraz.arrayBuffer());
    if (bajty.length < 100 || bajty.length > MAKS_BAJTOW) return null;
    return 'data:' + typ.split(';')[0] + ';base64,' + bajty.toString('base64');
  }

  function znajdz(klucz, tytul, wykonawca) {
    if (pamiec.has(klucz)) return pamiec.get(klucz);
    const obietnica = pobierz(tytul, wykonawca).catch((e) => {
      dbg('okładka z internetu:', e.message);
      pamiec.delete(klucz);          // błąd sieci — spróbujemy przy następnej okazji
      return null;
    });
    pamiec.set(klucz, obietnica);
    if (pamiec.size > PAMIETAJ) pamiec.delete(pamiec.keys().next().value);
    return obietnica;
  }

  return { znajdz };
}

module.exports = { utworz, oczysc, wybierz, uprosc };
