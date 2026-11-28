// Atol — studio SZykAI
// SZkrO: dwa kroki na każdą wiadomość. 1) model wybiera nazwę akcji, 2) akcję wykonuje nasz kod
// (parametry ze zdania: polecenia.js) albo — przy zwykłej rozmowie — model pisze odpowiedź.
// Tekst modelu to wyłącznie dane do pokazania. Komputer ruszamy tylko przez obiekt „komputer”.

const P = require('./polecenia');

// dokładnie ta sama instrukcja co przy treningu (szkro-model/laptop/szkro.py)
const SYSTEM_AKCJI = 'Jesteś SZkrO. Wybierz akcję dla wypowiedzi użytkownika. Odpowiedz samą nazwą akcji. Akcje: ' +
  'glosnosc, muzyka (graj, pauza, następny, poprzedni), przewin (przejście w utworze do innej minuty, sekundy, ' +
  'zwrotki lub refrenu), playlista, minutnik (tylko odliczanie czasu), otworz (program lub stronę), terminal, ' +
  'szukaj (aktualne informacje), do_kosza, zasoby (pamięć i dysk), zamknij_program, zapamietaj (użytkownik ' +
  'mówi coś o sobie, co warto zapamiętać), zapomnij, odpowiedz (rozmowa i pytania).';

const SYSTEM_ROZMOWY = 'Jesteś SZkrO 1.0, asystent w aplikacji Atol na komputerze z Windows. Stworzyło cię polskie studio SZykAI na bazie polskiego modelu Bielik 4.5B v3 Instruct od SpeakLeash. Jesteś programem, nie człowiekiem. Odpowiadaj po polsku, potocznie i krótko (1–3 zdania). Nie zmyślaj; gdy czegoś nie wiesz, powiedz to. W tej rozmowie niczego nie wykonujesz na komputerze, więc nie udawaj, że coś zrobiłeś. Nie pomagaj w sprawach przemocy i broni, treści dla dorosłych, narkotyków i hakowania; nie przeklinaj i nie obrażaj.';

const MAKS_ZNAKOW = 500;
const HISTORIA_WIADOMOSCI = 12;
const HISTORIA_ZNAKOW = 5000;
const PAMIEC_W_ROZMOWIE = 20;
const CZEKAJ_NA_CZAS_MS = 5 * 60000;
const WAZNOSC_POTWIERDZENIA_MS = 10 * 60000;
const NIE_UMIEM = 'Tego jeszcze nie umiem.';

function systemRozmowy(wpisy, data) {
  let s = SYSTEM_ROZMOWY;
  // wpisy przychodzą od najnowszych; w tej kolejności (starsze wyżej) nowy wpis nie psuje pamięci podręcznej
  if (wpisy.length) {
    s += '\n\nO użytkowniku pamiętasz poniższe jego słowa („mój” i „moja” dotyczą użytkownika, nie ciebie). ' +
      'Imiona i liczby przepisuj dokładnie i odpowiadaj pełnym zdaniem:\n' +
      wpisy.slice(0, PAMIEC_W_ROZMOWIE).reverse().map((w) => '- „' + w + '”').join('\n');
  }
  // data NA KOŃCU: zmienia się często, a wszystko przed nią model może wziąć z pamięci podręcznej
  return s + '\n\nTeraz jest ' + data.toLocaleString('pl-PL',
    { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' }) + '.';
}

const gb = (bajty) => (bajty / 2 ** 30).toFixed(1).replace('.', ',') + ' GB';
const formatCzasu = (s) => Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0');

function utworz({ silnik, pamiec, komputer, doOkna = () => {}, teraz = () => Date.now(), dbg = () => {} }) {
  let historia = [];
  let zajety = false;
  let epoka = 0;                      // rośnie przy wyłączeniu modułu — stare zapytanie nic już nie robi
  let czekaNaCzas = 0;                // do kiedy następna wiadomość z liczbą ustawia minutnik
  let numer = 0;
  const potwierdzenia = new Map();    // id → { tak, nie, do } — tylko te akcje można potwierdzić z okna

  const stan = (tekst) => doOkna({ typ: 'stan', tekst });

  function karta(przyciski, tak, nie) {
    const id = ++numer;
    potwierdzenia.set(id, { tak, nie, do: teraz() + WAZNOSC_POTWIERDZENIA_MS });
    if (potwierdzenia.size > 5) potwierdzenia.delete(potwierdzenia.keys().next().value);
    return { id, przyciski };
  }
  const takNie = (napis) => [{ tak: true, napis }, { tak: false, napis: 'Anuluj' }];

  function dopiszHistorie(pytanie, odpowiedz) {
    historia.push({ role: 'user', content: pytanie }, { role: 'assistant', content: odpowiedz });
    const znaki = () => historia.reduce((n, w) => n + w.content.length, 0);
    while (historia.length > 2 && (historia.length > HISTORIA_WIADOMOSCI || znaki() > HISTORIA_ZNAKOW)) historia.splice(0, 2);
  }

  /* ---------- akcje: każda zwraca { odpowiedz, karta?, bezHistorii? } ---------- */

  const o = (odpowiedz, reszta) => ({ odpowiedz, ...reszta });

  async function ustawMinutnik(c) {
    if (c.zaDuzo) return o('Minutnik mierzy najwyżej 180 minut.');
    const wlaczono = await komputer.minutnik(c.minuty);
    return o('Minutnik na ' + c.minuty + ' min ruszył.' +
      (c.zaokraglone ? ' Liczy w pełnych minutach, więc zaokrągliłem w górę.' : '') +
      (wlaczono ? ' Włączyłem też moduł minutnika.' : ''));
  }

  function wMuzyce() {
    if (!komputer.muzykaWlaczona()) return 'Moduł muzyki jest wyłączony — włącz go w ustawieniach.';
    return komputer.media() ? '' : 'Teraz nic nie gra.';
  }

  function przewinDo(sekundy) {
    if (!komputer.mediaPrzewin(sekundy)) return o('Tego odtwarzacza nie da się teraz przewinąć.');
    return o('Przewijam do ' + formatCzasu(sekundy) + '.');
  }

  const AKCJE = {
    async minutnik(zdanie) {
      const c = P.czas(zdanie);
      if (c) return ustawMinutnik(c);
      if (/\b(zatrzymaj|wylacz|anuluj|stop|skasuj|usun)/.test(P.bez(zdanie))) {
        return o('Tego jeszcze nie umiem — minutnik zatrzymasz przyciskiem „Zatrzymaj” na wyspie.');
      }
      czekaNaCzas = teraz() + CZEKAJ_NA_CZAS_MS;
      return o('Na ile minut?');
    },

    async glosnosc(zdanie) {
      const c = P.glosnosc(zdanie);
      if (!c) return o('Głośniej, ciszej czy na ile procent?');
      if (c.typ === 'wycisz' || c.typ === 'odcisz') {
        await komputer.wycisz(c.typ === 'wycisz');
        return o(c.typ === 'wycisz' ? 'Wyciszone.' : 'Dźwięk włączony.');
      }
      let poziom = c.poziom;
      if (c.typ === 'zmien') {
        const g = await komputer.glosnosc();
        if (!g) return o('Nie mogę odczytać głośności.');
        poziom = Math.max(0, Math.min(100, g.poziom + c.o));
      }
      await komputer.ustawGlosnosc(poziom);
      return o('Głośność: ' + poziom + '%.');
    },

    async muzyka(zdanie) {
      const co = P.muzyka(zdanie);
      const przeszkoda = wMuzyce();
      if (przeszkoda) return o(przeszkoda);
      const m = komputer.media();
      if (!co) return o('Pauza, graj, następny czy poprzedni?');
      if (co === 'poczatek') return przewinDo(0);
      if (co === 'pauza' || co === 'graj') {
        if (m.gra === (co === 'graj')) return o(m.gra ? 'Już gra.' : 'Muzyka już jest wstrzymana.');
        komputer.mediaKomenda('toggle');
        return o(co === 'graj' ? 'Gram dalej.' : 'Pauza.');
      }
      if (co === 'next' ? !m.nastepny : !m.poprzedni) return o('Ten odtwarzacz teraz na to nie pozwala.');
      komputer.mediaKomenda(co);
      return o(co === 'next' ? 'Następny utwór.' : 'Poprzedni utwór.');
    },

    async przewin(zdanie) {
      const c = P.przewin(zdanie);
      if (c && c.typ === 'zwrotka') return o('Zwrotek i refrenów jeszcze nie umiem znaleźć. Podaj minutę, np. „do 1:30”.');
      const przeszkoda = wMuzyce();
      if (przeszkoda) return o(przeszkoda);
      if (!c) return o('Do której minuty albo o ile przewinąć?');
      const m = komputer.media();
      if (!m.przewijanie || !(m.dlugosc > 0)) return o('Tego odtwarzacza nie da się teraz przewinąć.');
      if (c.typ === 'do' && c.sekundy > m.dlugosc) return o('Ten utwór trwa tylko ' + formatCzasu(m.dlugosc) + '.');
      return przewinDo(c.typ === 'do' ? c.sekundy : Math.max(0, Math.min(m.dlugosc, m.pozycja + c.sekundy)));
    },

    async otworz(zdanie) {
      const cel = P.otworz(zdanie);
      if (!cel) return o('Tego jeszcze nie umiem otworzyć.');
      if (cel.adres) await komputer.otworzAdres(cel.adres);
      else await komputer.uruchomProgram(cel.program);
      return o('Otwieram: ' + cel.nazwa + '.');
    },

    async terminal() {
      return o('Otworzyć terminal?', {
        karta: karta(takNie('Otwórz'), async () => { await komputer.otworzTerminal(); return 'Otwieram terminal.'; },
          () => 'Nie otwieram.')
      });
    },

    async szukaj(zdanie) {
      const fraza = P.szukaj(zdanie);
      if (!fraza) return o('Czego mam poszukać?');
      await komputer.otworzAdres(P.adresSzukania(fraza));
      return o('Szukam w Google: ' + fraza);
    },

    async zasoby() {
      const z = await komputer.zasoby();
      return o('Wolna pamięć RAM: ' + gb(z.ramWolne) + ' z ' + gb(z.ramRazem) + '.' +
        (z.dysk ? ' Wolne miejsce na C: ' + gb(z.dysk.wolne) + ' z ' + gb(z.dysk.razem) + '.' : ''));
    },

    async zapamietaj(zdanie) {
      if (P.wygladaNaTajne(zdanie)) {
        return o('Tego nie zapiszę — wygląda na hasło, kod albo numer, który powinien zostać tylko u ciebie.', { bezHistorii: true });
      }
      const tekst = P.doZapamietania(zdanie);
      if (!tekst) return o('Co mam zapamiętać?');
      const zapisany = pamiec.dodaj(tekst, teraz());
      if (!zapisany) return o('To już pamiętam.');
      return o('Zapamiętane: ' + zapisany, {
        karta: karta([{ tak: true, napis: 'Cofnij' }], () => { pamiec.usun([zapisany]); historia = []; return 'Cofnięte.'; })
      });
    },

    async zapomnij(zdanie) {
      const wpisy = pamiec.teksty();
      if (!wpisy.length) return o('Nic jeszcze nie pamiętam.');
      const z = P.doZapomnienia(zdanie, wpisy);
      const precz = z.wszystko ? wpisy : z.pasujace;
      if (!precz.length) return o('Nie mam w pamięci niczego takiego.');
      return o(z.wszystko ? 'Wyczyścić całą pamięć (wpisów: ' + precz.length + ')?' : 'Zapomnieć?\n' + precz.map((w) => '• ' + w).join('\n'), {
        karta: karta(takNie('Zapomnij'), () => { pamiec.usun(precz); historia = []; return 'Zapomniane.'; },
          () => 'Zostawiam w pamięci.')
      });
    },

    playlista: async () => o(NIE_UMIEM + ' Playlisty włącz w swoim odtwarzaczu.'),
    do_kosza: async () => o(NIE_UMIEM + ' Niczego nie usuwam.'),
    zamknij_program: async () => o(NIE_UMIEM + ' Niczego nie zamykam.')
  };

  async function rozmowa(zdanie) {
    const messages = [{ role: 'system', content: systemRozmowy(pamiec.teksty(), new Date(teraz())) },
      ...historia, { role: 'user', content: zdanie }];
    const moja = epoka;
    const tekst = await silnik.zapytaj({ messages, temperature: 0.3, max_tokens: 220, id_slot: 1 },
      (calosc) => { if (moja === epoka) doOkna({ typ: 'fragment', tekst: calosc }); });
    return o(tekst.trim() || 'Nie wiem, co odpowiedzieć.');
  }

  async function obsluz(zdanie) {
    const moja = epoka;
    if (czekaNaCzas > teraz()) {
      czekaNaCzas = 0;
      const c = P.czasZOdpowiedzi(zdanie);
      if (c) return { akcja: 'minutnik', ...await ustawMinutnik(c) };
    }
    czekaNaCzas = 0;
    stan(silnik.spi() ? 'Budzę SZkrO…' : 'Myślę…');
    await silnik.start();
    const wybor = await silnik.zapytaj({
      messages: [{ role: 'system', content: SYSTEM_AKCJI }, { role: 'user', content: zdanie }],
      temperature: 0, max_tokens: 12, id_slot: 0
    });
    if (moja !== epoka) return { akcja: '', odpowiedz: 'SZkrO został wyłączony.', bezHistorii: true };
    let akcja = P.rozpoznajAkcje(wybor);
    if (akcja === 'odpowiedz' && P.doPieca(zdanie)) akcja = 'minutnik';
    dbg('SZkrO akcja:', akcja);
    stan('Myślę…');
    return { akcja, ...await (akcja === 'odpowiedz' ? rozmowa(zdanie) : AKCJE[akcja](zdanie)) };
  }

  const komunikat = (e) => (e && e.czytelny ? e.message : 'Nie udało się tego zrobić.');

  return {
    // start modelu w tle po otwarciu panelu
    async obudz() {
      if (zajety) return;
      if (silnik.spi()) stan('Budzę SZkrO…');
      try { await silnik.start(); if (!zajety) stan(''); }
      catch (e) { dbg('SZkrO start:', e.message); if (!zajety) stan(komunikat(e)); }
    },

    // → { akcja, odpowiedz, karta? }
    async wyslij(wiadomosc) {
      const zdanie = typeof wiadomosc === 'string' ? wiadomosc.trim().slice(0, MAKS_ZNAKOW) : '';
      if (!zdanie) return { akcja: '', odpowiedz: 'Napisz coś.' };
      if (zajety) return { akcja: '', odpowiedz: 'Chwila — jeszcze odpowiadam na poprzednie.' };
      zajety = true;
      const moja = epoka;
      try {
        const { bezHistorii, ...wynik } = await obsluz(zdanie);
        if (!bezHistorii && moja === epoka) dopiszHistorie(zdanie, wynik.odpowiedz);
        return wynik;
      } catch (e) {
        dbg('SZkrO:', e.message);
        return { akcja: '', odpowiedz: komunikat(e) };
      } finally {
        zajety = false;
        stan('');
      }
    },

    // przycisk na karcie; wykonuje tylko własną, czekającą akcję o tym numerze
    async decyzja(id, tak) {
      const p = potwierdzenia.get(id);
      potwierdzenia.delete(id);
      const wybor = p && p.do >= teraz() && (tak ? p.tak : p.nie);
      if (!wybor) return { odpowiedz: 'To już nieaktualne.' };
      try {
        const odpowiedz = await wybor();
        const ostatnia = historia[historia.length - 1];
        if (ostatnia) ostatnia.content += ' ' + odpowiedz;
        return { odpowiedz };
      } catch (e) {
        dbg('SZkrO potwierdzenie:', e.message);
        return { odpowiedz: komunikat(e) };
      }
    },

    wyczysc() {
      epoka++;
      historia = [];
      czekaNaCzas = 0;
      potwierdzenia.clear();
    }
  };
}

module.exports = { utworz, systemRozmowy, SYSTEM_AKCJI, MAKS_ZNAKOW };
