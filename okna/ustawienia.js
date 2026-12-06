/*
 * Atol — aplikacja ustawień (menu boczne + sekcje).
 * Każda zmiana idzie od razu do procesu głównego, który zapisuje ją na dysku i przekazuje wyspie.
 * Proces główny odsyła potem aktualny stan (panel:stan), więc to okno zawsze pokazuje prawdę.
 */
(function () {
  'use strict';

  var api = window.panel;
  var $ = function (id) { return document.getElementById(id); };
  var wszystkie = function (sel) { return Array.prototype.slice.call(document.querySelectorAll(sel)); };

  /* ====================== nawigacja między sekcjami ====================== */
  // Ostatnio otwarta sekcja jest pamiętana (localStorage) — gdy się nie da, zaczynamy od "Wyspa".

  // Podświetlenie w menu to jeden element, który przesuwa się sprężyście pod klikniętą pozycję
  var wskaznik = document.createElement('span');
  wskaznik.className = 'menu-wskaznik';
  document.querySelector('.menu').prepend(wskaznik);

  function przesunWskaznik(przycisk, odRazu) {
    if (!przycisk) return;
    if (odRazu) wskaznik.style.transition = 'none';
    wskaznik.style.transform = 'translateY(' + przycisk.offsetTop + 'px)';
    wskaznik.style.height = przycisk.offsetHeight + 'px';
    if (odRazu) { void wskaznik.offsetWidth; wskaznik.style.transition = ''; }
  }

  // Każdy element sekcji dostaje numer (--i) — CSS opóźnia jego wejście o numer × 45 ms (wjeżdżają kolejno)
  function numeruj(sekcja) {
    var i = 0;
    Array.prototype.forEach.call(sekcja.children, function (el) {
      el.style.setProperty('--i', i++);
      if (el.classList.contains('lista') || el.classList.contains('style')) {
        Array.prototype.forEach.call(el.children, function (w) { w.style.setProperty('--i', i++); });
      }
    });
  }

  function pokazSekcje(nazwa, odRazu) {
    var sekcja = document.querySelector('.sekcja[data-sekcja="' + nazwa + '"]');
    if (!sekcja) { nazwa = 'wyspa'; sekcja = document.querySelector('.sekcja[data-sekcja="wyspa"]'); }
    numeruj(sekcja);
    wszystkie('.sekcja').forEach(function (s) { s.classList.toggle('aktywna', s === sekcja); });
    var aktywny = null;
    wszystkie('.menu-poz').forEach(function (b) {
      var ten = b.dataset.sekcja === nazwa;
      b.setAttribute('aria-current', String(ten));
      if (ten) aktywny = b;
    });
    przesunWskaznik(aktywny, odRazu);

    // tytuł: podmiana z animacją (zdjęcie i ponowne nadanie klasy uruchamia animację od nowa)
    var nag = document.querySelector('.naglowek');
    nag.classList.remove('zmiana'); void nag.offsetWidth; nag.classList.add('zmiana');
    $('tytul-sekcji').textContent = sekcja.dataset.tytul;
    $('opis-sekcji').textContent = sekcja.dataset.opis;
    $('przewijanie').scrollTop = 0;
    try { localStorage.setItem('atol-sekcja', nazwa); } catch (e) { /* bez zapamiętywania */ }
  }

  wszystkie('.menu-poz').forEach(function (b) {
    b.addEventListener('click', function () { pokazSekcje(b.dataset.sekcja); });
  });

  var startowa = 'wyspa';
  try { startowa = localStorage.getItem('atol-sekcja') || 'wyspa'; } catch (e) { /* domyślna */ }
  startowa = new URLSearchParams(location.search).get('sekcja') || startowa;
  pokazSekcje(startowa, true);
  window.panel.naSekcje(function (nazwa) { pokazSekcje(nazwa); });
  window.addEventListener('resize', function () {
    przesunWskaznik(document.querySelector('.menu-poz[aria-current="true"]'), true);
  });

  /* ====================== ikony i listy ====================== */

  var IK = {
    nuta: '<svg viewBox="0 0 24 24"><path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/></svg>',
    bateria: '<svg viewBox="0 0 24 24"><rect x="2" y="7" width="17" height="10" rx="2.5"/><path d="M22 11v2"/><rect x="5" y="10" width="8" height="4" rx="1" fill="currentColor" stroke="none"/></svg>',
    cpu: '<svg viewBox="0 0 24 24"><rect x="6" y="6" width="12" height="12" rx="2"/><rect x="9.5" y="9.5" width="5" height="5" rx=".8"/><path d="M9 2.5v3M15 2.5v3M9 18.5v3M15 18.5v3M2.5 9h3M2.5 15h3M18.5 9h3M18.5 15h3"/></svg>',
    glosnik: '<svg viewBox="0 0 24 24"><path d="M11 5 6 9H3v6h3l5 4z"/><path d="M15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13"/></svg>',
    zegar: '<svg viewBox="0 0 24 24"><circle cx="12" cy="13" r="8"/><path d="M12 9v4l2.5 2.5M9.5 2.5h5"/></svg>',
    piorun: '<svg viewBox="0 0 24 24"><path d="M13 2 4 14h7l-1 8 9-12h-7z"/></svg>',
    schowek: '<svg viewBox="0 0 24 24"><path d="M3 13h5l1.5 3h5l1.5-3h5"/><path d="M5.6 5h12.8L21 13v5a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-5z"/></svg>',
    mikrofon: '<svg viewBox="0 0 24 24"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21M8.5 21h7"/></svg>',
    iskra: '<svg viewBox="0 0 24 24"><path d="M12 3l2 6 6 2-6 2-2 6-2-6-6-2 6-2z"/><path d="M19 16v5M16.5 18.5h5"/></svg>',
    pobierz: '<svg viewBox="0 0 24 24"><path d="M12 3v11M7.5 9.5 12 14l4.5-4.5"/><path d="M4 15v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3"/></svg>'
  };

  var MODULY = [
    { klucz: 'muzyka', nazwa: 'Muzyka i filmy', opis: 'Okładka i wizualizator, gdy coś gra (Spotify, YouTube…)', ikona: 'nuta', kolor: 'rozowy' },
    { klucz: 'tekst', nazwa: 'Tekst piosenki', opis: 'Mikrofon w karcie muzyki. Po włączeniu tytuł, wykonawca i długość utworu są wysyłane do lrclib.net', ikona: 'mikrofon', kolor: 'rozowy' },
    { klucz: 'bateria', nazwa: 'Bateria', opis: 'Poziom i ładowanie w rozwiniętej wyspie', ikona: 'bateria', kolor: 'zielony' },
    { klucz: 'procesor', nazwa: 'Procesor', opis: 'Zużycie procesora w rozwiniętej wyspie', ikona: 'cpu', kolor: 'fiolet' },
    { klucz: 'glosnosc', nazwa: 'Głośność', opis: 'Poziom głośności w rozwiniętej wyspie', ikona: 'glosnik', kolor: 'niebieski' },
    { klucz: 'timer', nazwa: 'Minutnik', opis: '1 / 5 / 10 / 25 min albo własny czas, licznik na zwiniętej wyspie', ikona: 'zegar', kolor: 'pomarancz' },
    { klucz: 'schowek', nazwa: 'Schowek na pliki', opis: 'Przeciągnij plik na wyspę — poczeka tam (kółkiem w dół na rozwiniętej)', ikona: 'schowek', kolor: 'zolty' },
    { klucz: 'szkro', nazwa: 'SZkrO — asystent', opis: 'Bywa „trochę głupi”, bo to mały model (tylko 4,5 B). Działa lokalnie, ok. 3,5 GB RAM tylko podczas używania, zwalnia po 3 min. Skrót Ctrl+Shift+Spacja', ikona: 'iskra', kolor: 'fiolet' }
  ];

  var POWIADOMIENIA = [
    { klucz: 'ladowanie', nazwa: 'Ładowarka', opis: 'Podłączenie i odłączenie ładowarki', ikona: 'piorun', kolor: 'zielony' },
    { klucz: 'bateria', nazwa: 'Niski poziom baterii', opis: 'Poniżej 20% i 10%', ikona: 'bateria', kolor: 'zolty' },
    { klucz: 'glosnosc', nazwa: 'Zmiana głośności', opis: 'Pasek głośności przy każdej zmianie', ikona: 'glosnik', kolor: 'niebieski' },
    { klucz: 'aktualizacja', nazwa: 'Aktualizacja gotowa', opis: 'Gdy nowa wersja się pobierze: „Zainstaluj” albo „Później”', ikona: 'pobierz', kolor: 'niebieski' },
    { klucz: 'timer', nazwa: 'Koniec minutnika', opis: 'Gdy minutnik dobiegnie końca', ikona: 'zegar', kolor: 'pomarancz' }
  ];

  // Wiersz: ikona, nazwa z opisem i przełącznik. Klik w przełącznik zmienia go od razu (nie czekamy na odpowiedź).
  function wiersz(o, id, naZmiane) {
    var d = document.createElement('div');
    d.className = 'wiersz';
    d.innerHTML =
      '<span class="ikona ' + o.kolor + '">' + IK[o.ikona] + '</span>' +
      '<div class="tekst"><strong></strong><span></span></div>' +
      '<button type="button" class="przelacznik" role="switch" aria-checked="false"></button>';
    d.querySelector('strong').textContent = o.nazwa;
    d.querySelector('.tekst span').textContent = o.opis || '';
    var p = d.querySelector('.przelacznik');
    p.id = id;
    p.setAttribute('aria-label', o.nazwa);
    p.addEventListener('click', function () {
      var nowa = p.getAttribute('aria-checked') !== 'true';
      p.setAttribute('aria-checked', String(nowa));
      naZmiane(nowa);
    });
    return d;
  }

  MODULY.forEach(function (m) {
    $('moduly').appendChild(wiersz(m, 'modul-' + m.klucz, function (v) { api.ustawModul(m.klucz, v); }));
  });
  POWIADOMIENIA.forEach(function (p) {
    $('powiadomienia').appendChild(wiersz(p, 'pow-' + p.klucz, function (v) { api.ustawPowiadomienie(p.klucz, v); }));
  });

  // dźwięk minutnika: przełącznik + "Odsłuchaj" (gra od razu, niezależnie od przełącznika)
  var wierszDzwieku = wiersz(
    { nazwa: 'Dźwięk minutnika', opis: 'Krótki, łagodny sygnał po końcu odliczania', ikona: 'glosnik', kolor: 'pomarancz' },
    'dzwiek-minutnika', function (v) { api.ustawDzwiekMinutnika(v); });
  var odsluch = document.createElement('button');
  odsluch.type = 'button';
  odsluch.className = 'btn';
  odsluch.id = 'btn-odsluchaj';
  odsluch.textContent = 'Odsłuchaj';
  odsluch.addEventListener('click', function () { window.AtolDzwiek.zagraj(); });
  wierszDzwieku.insertBefore(odsluch, wierszDzwieku.querySelector('.przelacznik'));
  $('powiadomienia').appendChild(wierszDzwieku);

  /* ====================== opcje SZkrO ====================== */
  // Własny klawisz: „Ustaw” łapie następne naciśnięcie w tym oknie (Esc anuluje).

  var K = window.AtolKlawisze;
  var ODMOWA = 'Tego nie można użyć. Dozwolone: F1–F24, boczne i środkowy przycisk myszy, prawy Ctrl, prawy Shift, ' +
    'Pause, ScrollLock, Insert, klawisz Menu. Spróbuj jeszcze raz (Esc anuluje).';
  var klawiszTeraz = 0, bladKlawisza = '', lapie = false;

  var wierszKlawisza = wiersz({ nazwa: 'Klawisz lub przycisk SZkrO', ikona: 'iskra', kolor: 'fiolet' }, 'szkro-klawisz', function () {});
  var opisKlawisza = wierszKlawisza.querySelector('.tekst span');
  wierszKlawisza.querySelector('.przelacznik').remove();
  function przyciskKlawisza(id, napis) {
    var b = document.createElement('button');
    b.type = 'button';
    b.className = 'btn';
    b.id = id;
    b.textContent = napis;
    wierszKlawisza.appendChild(b);
    return b;
  }
  var bUstaw = przyciskKlawisza('szkro-ustaw', 'Ustaw');
  var bUsun = przyciskKlawisza('szkro-usun', 'Usuń');
  $('szkro-opcje').appendChild(wierszKlawisza);
  $('szkro-opcje').appendChild(wiersz(
    { nazwa: 'Czytaj odpowiedzi na głos', opis: 'Polskim głosem Windows, przy obecnej głośności komputera', ikona: 'glosnik', kolor: 'fiolet' },
    'szkro-glos', function (v) { api.ustawSzkroGlos(v); }));
  $('szkro-opcje').appendChild(wiersz(
    { nazwa: 'Odpowiadaj z internetu', opis: 'Także na „co to jest…” i „pogoda w…” — fraza albo miejscowość trafia do Wikipedii lub Open-Meteo. ' +
      '„Wyszukaj w necie…” robi to zawsze', ikona: 'iskra', kolor: 'fiolet' },
    'szkro-internet', function (v) { api.ustawSzkroInternet(v); }));

  /* ---------- pobieranie SZkrO ---------- */
  var wierszPobierania = wiersz({ nazwa: 'Pobierz SZkrO 1.0 (beta)', ikona: 'pobierz', kolor: 'fiolet' }, 'szkro-pobierz', function () {});
  wierszPobierania.querySelector('.przelacznik').remove();
  var bPobierz = document.createElement('button');
  bPobierz.type = 'button';
  bPobierz.className = 'btn';
  bPobierz.id = 'szkro-pobierz';
  wierszPobierania.appendChild(bPobierz);
  var pasekPobierania = document.createElement('div');
  pasekPobierania.className = 'pobieranie-pasek';
  pasekPobierania.appendChild(document.createElement('i'));
  $('szkro-pobieranie').appendChild(wierszPobierania);
  $('szkro-pobieranie').appendChild(pasekPobierania);
  bPobierz.addEventListener('click', function () { api.pobierzSzkro(bPobierz.dataset.akcja); });

  // Zawsze jedna droga: nie ma plików → tylko „Pobierz”; są → tylko przełącznik w module.
  function pokazPobieranie(p, maPliki, wlaczony) {
    var trwa = !!p && (p.etap === 'pobieranie' || p.etap === 'sprawdzam' || p.etap === 'rozpakowuje');
    $('modul-szkro').closest('.wiersz').hidden = !wlaczony && (!maPliki || trwa);
    $('szkro-pobieranie').hidden = !p || (!trwa && (p.komplet || (maPliki && !wlaczony)));
    if (!p) return;
    var procent = p.razem ? Math.floor(100 * p.pobrane / p.razem) : 0;
    var gb = function (n) { return (n / 1e9).toFixed(2).replace('.', ','); };
    var opis = maPliki
      ? 'Brakuje części plików SZkrO (np. rozpoznawania mowy). Pobiorę tylko to, czego brakuje.'
      : 'Bywa „trochę głupi”, bo to mały model (tylko 4,5 B). Działa na Twoim komputerze. Do pobrania ok. ' + gb(p.razem) +
        ' GB. Bazuje na modelu Bielik 4.5B v3.0 Instruct (SpeakLeash, ACK Cyfronet AGH), licencja Apache 2.0.';
    if (p.etap === 'pobieranie') opis = 'Pobieram (' + p.co + '): ' + gb(p.pobrane) + ' z ' + gb(p.razem) + ' GB — ' + procent + '%. Można zamknąć to okno.';
    else if (p.etap === 'sprawdzam') opis = 'Sprawdzam pobrany plik (' + p.co + ')…';
    else if (p.etap === 'rozpakowuje') opis = 'Rozpakowuję (' + p.co + ')…';
    else if (p.etap === 'przerwane') opis = 'Wstrzymane na ' + procent + '%. Pobrana część zostaje na dysku.';
    else if (p.etap === 'blad') opis = p.blad;
    wierszPobierania.querySelector('.tekst span').textContent = opis;
    bPobierz.dataset.akcja = trwa ? 'przerwij' : 'start';
    bPobierz.textContent = trwa ? 'Wstrzymaj' : p.etap === 'przerwane' || p.etap === 'blad' ? 'Wznów' : 'Pobierz';
    pasekPobierania.hidden = !trwa && p.etap !== 'przerwane';
    pasekPobierania.firstChild.style.width = procent + '%';
  }

  function opiszKlawisz(komunikat) {
    bUstaw.textContent = lapie ? 'Anuluj' : 'Ustaw';
    bUsun.disabled = lapie || !klawiszTeraz;
    opisKlawisza.textContent = lapie ? komunikat || 'Naciśnij klawisz lub przycisk myszy… (Esc anuluje)'
      : (klawiszTeraz ? 'Ustawiony: ' + K.nazwa(klawiszTeraz) + '. ' : 'Nie ustawiony. ') +
        'Stuknij, żeby pisać; przytrzymaj, żeby mówić. Klawisz nie jest blokowany dla innych programów ' +
        '(np. boczny przycisk nadal cofa w przeglądarce).' + (bladKlawisza ? ' ' + bladKlawisza : '');
  }

  function zacznijLapac() {
    lapie = true;
    api.lapSzkroKlawisz(true);          // obecny klawisz przestaje na chwilę działać
    opiszKlawisz();
  }
  function koniecLapania(kod) {
    if (!lapie) return;
    lapie = false;
    if (kod) { klawiszTeraz = kod; api.ustawSzkroKlawisz(kod); }
    else api.lapSzkroKlawisz(false);
    opiszKlawisz();
  }
  function zlap(kod) {
    if (kod) koniecLapania(kod);
    else opiszKlawisz(ODMOWA);
  }
  function zatrzymaj(e) { e.preventDefault(); e.stopPropagation(); }

  bUstaw.addEventListener('click', function () { if (lapie) koniecLapania(0); else zacznijLapac(); });
  bUsun.addEventListener('click', function () { klawiszTeraz = 0; api.ustawSzkroKlawisz(0); opiszKlawisz(); });
  window.addEventListener('keydown', function (e) {
    if (!lapie) return;
    zatrzymaj(e);
    if (e.repeat) return;
    if (e.code === 'Escape') koniecLapania(0);
    else zlap(K.zKlawiatury(e.code));
  }, true);
  window.addEventListener('mousedown', function (e) {
    if (!lapie || (e.button === 0 && e.target === bUstaw)) return;    // „Anuluj”
    zatrzymaj(e);
    var kod = K.zMyszy(e.button);
    // po lewym przycisku zostajemy w łapaniu, żeby jego „click” niczego nie przełączył
    zlap(kod);
  }, true);
  ['click', 'contextmenu'].forEach(function (typ) {
    window.addEventListener(typ, function (e) { if (lapie && e.target !== bUstaw) zatrzymaj(e); }, true);
  });
  // spacja „klika” przycisk przy puszczeniu — w czasie łapania nie może go nacisnąć
  window.addEventListener('keyup', function (e) { if (lapie) zatrzymaj(e); }, true);
  // boczne przyciski nie mają w tym oknie „cofać”, a środkowy przewijać
  window.addEventListener('mouseup', function (e) { if (e.button === 1 || e.button > 2) e.preventDefault(); }, true);
  window.addEventListener('blur', function () { koniecLapania(0); });
  opiszKlawisz();

  /* ====================== przyciski i przełączniki ====================== */

  document.querySelectorAll('[data-jezyk]').forEach(function (b) {
    b.disabled = b.dataset.jezyk === window.jezykAtola();
    b.addEventListener('click', function () { api.ustawJezyk(b.dataset.jezyk); });
  });

  $('autostart').addEventListener('click', function () {
    var nowa = this.getAttribute('aria-checked') !== 'true';
    this.setAttribute('aria-checked', String(nowa));
    api.ustawAutostart(nowa);
  });

  $('aktualizacje').addEventListener('click', function () {
    var nowa = this.getAttribute('aria-checked') !== 'true';
    this.setAttribute('aria-checked', String(nowa));
    api.ustawAktualizacje(nowa);
  });
  $('btn-aktualizuj').addEventListener('click', function () {
    api.aktualizuj(this.dataset.akcja === 'zainstaluj' ? 'zainstaluj' : 'sprawdz');
  });

  $('btn-uruchom').addEventListener('click', function () { api.wyspa('uruchom'); });
  $('btn-wylacz').addEventListener('click', function () { api.wyspa('wylacz'); });
  $('btn-resetuj').addEventListener('click', function () {
    var b = this;
    b.classList.remove('kreci'); void b.offsetWidth; b.classList.add('kreci');
    api.wyspa('resetuj');
  });

  // wygląd: kafelki "Pastylka" / "Notch" (jak przyciski opcji); podgląd ekranu u góry zmienia się razem z nimi
  var obecnyStyl = null, tPrzeskoku = null;
  function zaznaczStyl(styl) {
    wszystkie('.styl[data-styl]').forEach(function (k) { k.setAttribute('aria-checked', String(k.dataset.styl === styl)); });
    var ekran = $('ekran');
    if (obecnyStyl !== null && obecnyStyl !== styl) {
      // zmiana stylu: sprężyste "przeskoczenie" wyspy w podglądzie
      ekran.classList.remove('zmiana'); void ekran.offsetWidth; ekran.classList.add('zmiana');
      clearTimeout(tPrzeskoku);
      tPrzeskoku = setTimeout(function () { ekran.classList.remove('zmiana'); }, 650);
    }
    obecnyStyl = styl;
    ekran.classList.toggle('notch', styl === 'notch');
  }
  wszystkie('.styl[data-styl]').forEach(function (k) {
    k.addEventListener('click', function () { zaznaczStyl(k.dataset.styl); api.ustawWyglad(k.dataset.styl); });
  });

  // beta: powrót do stabilnej wersji (potwierdza okno systemowe w procesie głównym)
  $('btn-wroc').addEventListener('click', function () {
    var b = this; b.disabled = true;
    api.wrocDoStabilnej().then(function (ok) { if (!ok) b.disabled = false; });
  });
  api.naBetaPostep(function (p) {
    $('beta-status').textContent = p.tekst || '';
    if (p.etap === 'blad') $('btn-wroc').disabled = false;
  });

  // materiał wyspy: kafelki "Czarny" / "Szkło" (beta)
  // 4.5: dwa przełączniki wyglądu
  [{ klucz: 'chowaj', nazwa: 'Nie zasłaniaj kart', opis: 'Przy zmaksymalizowanym oknie wyspa zwija się do cienkiej kreski. Najedź myszą, żeby wróciła', ikona: 'iskra', kolor: 'niebieski' },
   { klucz: 'zegar', nazwa: 'Zegar na wyspie', opis: 'Godzina na wyspie, gdy nic nie gra i nie liczy minutnik', ikona: 'zegar', kolor: 'pomarancz' }].forEach(function (d) {
    $('dodatki').appendChild(wiersz(d, 'dodatek-' + d.klucz, function (v) { api.ustawDodatek(d.klucz, v); }));
  });

  function zaznaczMaterial(m) {
    wszystkie('.styl[data-material]').forEach(function (k) { k.setAttribute('aria-checked', String(k.dataset.material === m)); });
  }
  wszystkie('.styl[data-material]').forEach(function (k) {
    k.addEventListener('click', function () { zaznaczMaterial(k.dataset.material); api.ustawMaterial(k.dataset.material); });
  });

  /* ====================== stan z procesu głównego ====================== */

  function pokaz(s) {
    if (!s) return;
    var u = s.ustawienia;

    // nazwa i autor (jedno źródło: lib/marka.js w procesie głównym)
    if (s.nazwa) {
      document.title = s.nazwa;
      $('marka-nazwa').textContent = s.nazwa;
      $('o-nazwa').textContent = s.nazwa;
    }
    if (s.studio) { $('marka-studio').textContent = s.studio; $('o-studio').textContent = s.studio; }
    $('wersja-bok').textContent = 'wersja ' + (s.wersja || '—');
    $('beta-karta').hidden = !s.beta;
    $('o-wersja').textContent = 'wersja ' + (s.wersja || '—');

    // stan wyspy
    document.body.classList.toggle('wylaczona', !s.wyspaDziala);
    $('stan-tekst').textContent = s.wyspaDziala ? 'Wyspa działa' : 'Wyspa wyłączona';
    $('stan-mini').textContent = s.wyspaDziala ? 'Wyspa działa' : 'Wyspa wyłączona';
    $('stan-opis').textContent = s.wyspaDziala
      ? 'Jest na górze ekranu. Kliknij ją, żeby rozwinąć.'
      : 'Aplikacja czeka w zasobniku. Uruchom wyspę, żeby wróciła.';
    $('btn-uruchom').disabled = !!s.wyspaDziala;
    $('btn-wylacz').disabled = !s.wyspaDziala;

    zaznaczStyl(u.wyglad && u.wyglad.styl === 'notch' ? 'notch' : 'pastylka');
    ['chowaj', 'zegar'].forEach(function (k) { $('dodatek-' + k).setAttribute('aria-checked', String(!!(u.wyglad && u.wyglad[k]))); });
    zaznaczMaterial(u.wyglad && u.wyglad.material === 'szklo' ? 'szklo' : 'czarny');

    // autostart
    var a = $('autostart');
    if (s.autostart === null) {
      a.disabled = true;
      a.setAttribute('aria-checked', 'false');
      $('autostart-opis').textContent = 'Dostępne w zainstalowanej aplikacji (teraz działa z kodu źródłowego).';
    } else {
      a.disabled = false;
      a.setAttribute('aria-checked', String(!!s.autostart));
      $('autostart-opis').textContent = 'Wyspa pojawi się sama po zalogowaniu, bez tego okna.';
    }

    // aktualizacje
    var ak = s.aktualizacja || { dostepna: false, stan: 'brak' };
    var wl = u.aktualizacje !== false;
    $('aktualizacje').setAttribute('aria-checked', String(wl));
    var tekst = 'Dostępne w zainstalowanej aplikacji (teraz działa z kodu źródłowego).';
    var przycisk = $('btn-aktualizuj');
    przycisk.dataset.akcja = ak.stan === 'gotowa' ? 'zainstaluj' : 'sprawdz';
    przycisk.textContent = ak.stan === 'gotowa' ? 'Uruchom ponownie i zainstaluj' : 'Sprawdź aktualizacje';
    przycisk.disabled = !ak.dostepna || !wl || ak.stan === 'sprawdzam' || ak.stan === 'pobieram';
    if (ak.dostepna) {
      if (!wl) tekst = 'Automatyczne aktualizacje są wyłączone.';
      else if (ak.stan === 'sprawdzam') tekst = 'Sprawdzam…';
      else if (ak.stan === 'pobieram') tekst = 'Pobieram wersję ' + (ak.wersja || '') + ' — ' + (ak.postep || 0) + '%';
      else if (ak.stan === 'gotowa') tekst = 'Wersja ' + (ak.wersja || '') + ' jest gotowa do instalacji.';
      else if (ak.stan === 'aktualna') tekst = 'Masz najnowszą wersję.';
      else if (ak.stan === 'blad') tekst = 'Nie udało się sprawdzić (brak internetu?). Spróbuj później.';
      else tekst = 'Sprawdzam automatycznie co kilka godzin.';
    }
    $('akt-status').textContent = tekst;
    $('aktualizacje-opis').textContent = ak.dostepna ? 'Atol sam sprawdza nowe wersje i pobiera je w tle.' : 'Dostępne w zainstalowanej aplikacji.';
    $('aktualizacje').disabled = !ak.dostepna;

    MODULY.forEach(function (m) { $('modul-' + m.klucz).setAttribute('aria-checked', String(!!u.moduly[m.klucz])); });
    POWIADOMIENIA.forEach(function (p) { $('pow-' + p.klucz).setAttribute('aria-checked', String(!!u.powiadomienia[p.klucz])); });
    $('dzwiek-minutnika').setAttribute('aria-checked', String(!u.minutnik || u.minutnik.dzwiek !== false));

    pokazPobieranie(s.szkroPobieranie, !!s.szkroPliki, !!u.moduly.szkro);

    var szkro = u.szkro || {};
    if (!u.moduly.szkro) koniecLapania(0);
    $('szkro-opcje').hidden = !u.moduly.szkro;
    $('szkro-glos').setAttribute('aria-checked', String(!!szkro.glos));
    $('szkro-internet').setAttribute('aria-checked', String(!!szkro.internet));
    klawiszTeraz = szkro.klawisz || 0;
    bladKlawisza = s.klawiszBlad || '';
    if (!lapie) opiszKlawisz();
  }

  api.naStan(pokaz);
  api.stan().then(pokaz);
})();
