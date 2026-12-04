/*
 * Atol — ekran muzyki (cały ekran).
 * Data i zegar, duża okładka z panelem (postęp z przewijaniem, przyciski, głośność), a obok tekst piosenki,
 * gdy moduł „tekst” jest włączony i tekst się znalazł. Bez tekstu kolumna z okładką stoi na środku.
 * Wejście: ekran wyrasta z miejsca wyspy (clip-path liczony sprężyną), elementy wchodzą kolejno; wyjście odwrotnie.
 * Zamykanie: Esc albo X. Spacja: pauza / odtwarzanie.
 */
(function () {
  'use strict';

  var api = window.ekran;
  var $ = function (id) { return document.getElementById(id); };
  var body = document.body;
  var ekranEl = $('ekran');

  var IKONY = {
    nuta: '<svg viewBox="0 0 24 24"><path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/></svg>',
    prev: '<svg viewBox="0 0 24 24"><path d="M5 5h2.4v14H5zM20 5.6v12.8a.8.8 0 0 1-1.25.66L9.5 12.66a.8.8 0 0 1 0-1.32l9.25-6.4A.8.8 0 0 1 20 5.6z"/></svg>',
    next: '<svg viewBox="0 0 24 24"><path d="M16.6 5H19v14h-2.4zM4 5.6v12.8a.8.8 0 0 0 1.25.66l9.25-6.4a.8.8 0 0 0 0-1.32l-9.25-6.4A.8.8 0 0 0 4 5.6z"/></svg>',
    play: '<svg viewBox="0 0 24 24"><path d="M7 4.9v14.2a.9.9 0 0 0 1.37.77l11.4-7.1a.9.9 0 0 0 0-1.54L8.37 4.13A.9.9 0 0 0 7 4.9z"/></svg>',
    pauza: '<svg viewBox="0 0 24 24"><rect x="5.5" y="4.5" width="4.6" height="15" rx="1.3"/><rect x="13.9" y="4.5" width="4.6" height="15" rx="1.3"/></svg>',
    glosnik: '<svg viewBox="0 0 24 24"><path d="M11 5 6 9H3v6h3l5 4z"/><path d="M15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13"/></svg>',
    wyciszony: '<svg viewBox="0 0 24 24"><path d="M11 5 6 9H3v6h3l5 4z"/><path d="m16 9 6 6M22 9l-6 6"/></svg>',
    x: '<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18"/></svg>'
  };
  Array.prototype.forEach.call(document.querySelectorAll('[data-ikona]'), function (el) {
    el.innerHTML = IKONY[el.dataset.ikona] || '';
  });
  // przyciski nie biorą fokusu — spacja zawsze znaczy „pauza / odtwarzaj”
  Array.prototype.forEach.call(document.querySelectorAll('button'), function (b) {
    b.addEventListener('mousedown', function (e) { e.preventDefault(); });
  });

  /* ====================== zegar ====================== */
  function tikZegara() {
    var d = new Date();
    var data = d.toLocaleDateString(document.documentElement.lang === 'en' ? 'en-GB' : 'pl-PL', { weekday: 'long', day: 'numeric', month: 'long' });
    $('data').textContent = data.charAt(0).toUpperCase() + data.slice(1);
    $('zegar').textContent = ('0' + d.getHours()).slice(-2) + ':' + ('0' + d.getMinutes()).slice(-2);
    setTimeout(tikZegara, 1000 - d.getMilliseconds() + 10);
  }
  tikZegara();

  /* ====================== wejście i wyjście ====================== */
  var ksztalt = { w: 372, h: 190, r: 40, y: 8 };   // wyspa w chwili kliknięcia (okno i wyspa są wyśrodkowane)
  var zamyka = false;

  // p = 0 → kształt wyspy (k), p = 1 → cały ekran. Notch (y = 0) ma proste górne rogi.
  function klip(p, k) {
    k = k || ksztalt;
    var ile = function (v) { return Math.max(0, v * (1 - p)).toFixed(1) + 'px'; };
    var bok = (window.innerWidth - k.w) / 2;
    var dol = window.innerHeight - k.y - k.h;
    var gora = ile(k.y === 0 ? 0 : k.r), spod = ile(k.r);
    return 'inset(' + ile(k.y) + ' ' + ile(bok) + ' ' + ile(dol) + ' ' + ile(bok) + ' round ' +
      gora + ' ' + gora + ' ' + spod + ' ' + spod + ')';
  }

  // zanim wyspa pod spodem zniknie, ekran stoi w jej kształcie — dopiero potem rośnie
  var ZANIM_UROSNIE_MS = 110;

  // przebieg miękkiej sprężyny 0 → 1, próbka na klatkę (60/s)
  function sprezyna(k, c) {
    var x = 0, v = 0, probki = [0];
    while (probki.length < 70 && (Math.abs(1 - x) > 0.001 || Math.abs(v) > 0.02)) {
      for (var i = 0; i < 4; i++) { v += (-k * (x - 1) - c * v) / 240; x += v / 240; }
      probki.push(x);
    }
    probki.push(1);
    return probki;
  }

  function elementy() {
    return [].filter.call(document.querySelectorAll('[data-a]'), function (e) { return e.getClientRects().length > 0; });
  }

  var SCHOWANY = { opacity: 0, transform: 'translateY(26px) scale(.94)' };
  var WIDOCZNY = { opacity: 1, transform: 'none' };

  function wejdz() {
    if (zamyka) return;
    var probki = sprezyna(170, 23);
    ekranEl.style.clipPath = 'none';
    ekranEl.animate(probki.map(function (p) { return { clipPath: klip(p) }; }),
      { duration: probki.length * 1000 / 60, delay: ZANIM_UROSNIE_MS, fill: 'backwards' });
    $('tlo').animate([{ opacity: 0 }, { opacity: 1 }],
      { duration: 600, delay: ZANIM_UROSNIE_MS, easing: 'ease-out', fill: 'backwards' });
    body.classList.add('weszlo');
    elementy().forEach(function (e, i) {
      e.animate([SCHOWANY, WIDOCZNY], { duration: 560, delay: ZANIM_UROSNIE_MS + 160 + i * 60,
        easing: 'cubic-bezier(.25, 1.15, .4, 1)', fill: 'backwards' });
    });
    przewinTekst();
  }

  function zamknij() {
    if (zamyka) return;
    zamyka = true;
    var lista = elementy().reverse();
    lista.forEach(function (e, i) {
      var cs = getComputedStyle(e);
      var teraz = { opacity: cs.opacity, transform: cs.transform };
      e.getAnimations().forEach(function (a) { a.cancel(); });
      e.animate([teraz, SCHOWANY], { duration: 160, delay: i * 22, easing: 'cubic-bezier(.4, 0, 1, 1)', fill: 'forwards' });
    });
    // jeden ruch aż do zwiniętej wyspy: tło czernieje, kształt kurczy się i zostaje — przejmie go wyspa
    var probki = sprezyna(210, 27);
    var czas = probki.length * 1000 / 60;
    var cel = ksztalt.powrot || ksztalt;
    $('tlo').animate([{ opacity: 1 }, { opacity: 0 }], { duration: czas * 0.7, delay: 110, fill: 'forwards' });
    ekranEl.animate(probki.map(function (p) { return { clipPath: klip(1 - p, cel) }; }),
      { duration: czas, delay: 110, fill: 'forwards' });
    setTimeout(api.zamknij, 110 + czas + 30);
  }

  /* ====================== okładka i tło ====================== */
  var okladka = { el: $('okladka'), warstwy: $('okladka').querySelectorAll('.okl-w'), aktywna: 0, url: null };

  function ustawOkladke(url) {
    url = url || null;
    if (url === okladka.url) return;
    okladka.url = url;
    var stara = okladka.warstwy[okladka.aktywna];
    var nowa = okladka.warstwy[1 - okladka.aktywna];
    okladka.aktywna = 1 - okladka.aktywna;
    okladka.el.classList.toggle('ma-obraz', !!url);
    stara.getAnimations().forEach(function (a) { a.cancel(); });
    nowa.getAnimations().forEach(function (a) { a.cancel(); });
    nowa.style.backgroundImage = url ? 'url("' + url + '")' : '';
    nowa.style.opacity = url ? '1' : '0';
    stara.style.opacity = '0';
    if (!body.classList.contains('weszlo')) return;
    if (url) {
      nowa.animate([{ opacity: 0, transform: 'scale(.86)' }, { opacity: 1, transform: 'scale(1)' }],
        { duration: 620, easing: 'cubic-bezier(.3, 1.4, .55, 1)' });
    }
    stara.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 320, easing: 'ease-out' });
  }

  // Nowe tło przenika nad starym (dwa gradienty naraz tylko przez chwilę)
  var kolorTla = '';
  function ustawTlo(kolor) {
    var k = kolor || [70, 72, 88];
    var c = function (f) { return 'rgb(' + k.map(function (x) { return Math.round(x * f); }).join(',') + ')'; };
    var klucz = k.join(',');
    if (klucz === kolorTla) return;
    kolorTla = klucz;
    var w = document.createElement('div');
    w.className = 'tlo-w';
    w.style.background =
      'radial-gradient(120% 95% at 16% 6%, ' + c(0.52) + ' 0%, transparent 62%), ' +
      'radial-gradient(100% 90% at 92% 100%, ' + c(0.36) + ' 0%, transparent 62%), ' +
      'linear-gradient(165deg, ' + c(0.25) + ', ' + c(0.08) + ' 68%, #000)';
    $('tlo').appendChild(w);
    var sprzataj = function () { while (w.previousSibling) w.previousSibling.remove(); };
    w.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 1100, easing: 'ease-in-out' }).onfinish = sprzataj;
  }

  function kolorZOkladki(url) {
    if (!url) { ustawTlo(null); return; }
    window.AtolKolor.zOkladki(url, function (k) { if (url === okladka.url) ustawTlo(k); });
  }

  /* ====================== multimedia ====================== */
  var media = null;
  var postep = { baza: 0, czas: 0, gra: false, dl: 0, ostSek: -1 };
  var oczekiwanaGra = null;            // { gra, do } — zaraz po kliknięciu system podaje jeszcze stary stan
  var przeciaganie = null;             // przewijanie na pasku: { id, klucz, ulamek }
  var pole = $('pole'), postepEl = $('postep'), toggle = $('toggle');

  function formatCzasu(sekundy) {
    var s = Math.max(0, Math.floor(sekundy));
    var h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), r = s % 60;
    return (h ? h + ':' + ('0' + m).slice(-2) : m) + ':' + ('0' + r).slice(-2);
  }

  function pozycjaTeraz() {
    var p = postep.baza + (postep.gra ? (performance.now() - postep.czas) / 1000 : 0);
    return postep.dl > 0 ? Math.min(postep.dl, p) : p;
  }

  function krokPostepu() {
    if (!media || !(postep.dl > 0)) return;
    var p = przeciaganie ? przeciaganie.ulamek * postep.dl : pozycjaTeraz();
    $('wyp').style.transform = 'scaleX(' + (p / postep.dl).toFixed(4) + ')';
    var s = Math.floor(p);
    if (s === postep.ostSek) return;
    postep.ostSek = s;
    $('poz').textContent = formatCzasu(s);
    $('zostalo').textContent = '-' + formatCzasu(Math.max(0, Math.round(postep.dl) - s));
  }

  function zmienNapis(e, napis) {
    if (e.textContent === napis) return;
    e.textContent = napis;
    if (body.classList.contains('weszlo')) {
      e.animate([{ opacity: 0, transform: 'translateY(8px)' }, WIDOCZNY], { duration: 420, easing: 'cubic-bezier(.2, 1.2, .4, 1)' });
    }
  }

  function pokazGranie(gra) {
    toggle.classList.toggle('gra', gra);
    body.classList.toggle('pauza', !!media && !gra);
  }

  function naMedia(m) {
    var poprzednie = media;
    media = m && typeof m === 'object' && m.klucz ? m : null;
    body.classList.toggle('cisza', !media);

    if (!media) {
      zmienNapis($('tytul'), 'Cisza');
      zmienNapis($('wykonawca'), 'Nic teraz nie gra');
      ustawOkladke(null);
      ustawTlo(null);
      oczekiwanaGra = null;
      postep.gra = false;
      koniecPrzewijania(false);
      pokazGranie(false);
      uklad();
      return;
    }

    var nowyUtwor = !poprzednie || poprzednie.klucz !== media.klucz;
    zmienNapis($('tytul'), media.tytul || 'Bez tytułu');
    zmienNapis($('wykonawca'), media.wykonawca || media.album || media.zrodlo || '');

    var url = ostra && ostra.klucz === media.klucz ? ostra.url : media.okladka || (nowyUtwor ? null : okladka.url);
    if (url !== okladka.url || !poprzednie) { ustawOkladke(url); kolorZOkladki(url); }

    var graTeraz = !!media.gra;
    if (oczekiwanaGra) {
      if (nowyUtwor || performance.now() > oczekiwanaGra.do || graTeraz === oczekiwanaGra.gra) oczekiwanaGra = null;
      else graTeraz = oczekiwanaGra.gra;
    }
    if (nowyUtwor || postep.gra !== graTeraz || Math.abs(pozycjaTeraz() - media.pozycja) > 1.2 || postep.dl !== media.dlugosc) {
      postep.baza = media.pozycja || 0;
      postep.czas = performance.now();
      postep.ostSek = -1;
    }
    postep.gra = graTeraz;
    postep.dl = media.dlugosc || 0;
    var maDl = postep.dl > 0;
    postepEl.classList.toggle('bez-dlugosci', !maDl);
    postepEl.classList.toggle('mozna', maDl && !!media.przewijanie);
    if (przeciaganie && (przeciaganie.klucz !== media.klucz || !maDl || !media.przewijanie)) koniecPrzewijania(false);
    $('prev').disabled = !media.poprzedni;
    $('next').disabled = !media.nastepny;
    pokazGranie(graTeraz);
    krokPostepu();
    uklad();
  }

  // Przy zmianie utworu system na chwilę nie podaje żadnych multimediów — czekamy, zanim pokażemy „ciszę”.
  var BRAK_MEDIOW_MS = 4000;
  var tBrakMediow = null;
  function odbierzMedia(m) {
    if (!media || (m && typeof m === 'object' && m.klucz)) {
      clearTimeout(tBrakMediow); tBrakMediow = null;
      naMedia(m);
    } else if (!tBrakMediow) {
      tBrakMediow = setTimeout(function () { tBrakMediow = null; naMedia(null); }, BRAK_MEDIOW_MS);
    }
  }

  // Ostra okładka z internetu zastępuje małą z Windows (dla tego samego utworu).
  var ostra = null;
  function naOkladke(o) {
    if (!o || !o.klucz || !o.url) return;
    ostra = o;
    if (media && media.klucz === o.klucz && okladka.url !== o.url) { ustawOkladke(o.url); kolorZOkladki(o.url); }
  }

  function przelacz() {
    if (!media || zamyka) return;
    var nowaGra = !postep.gra;
    oczekiwanaGra = { gra: nowaGra, do: performance.now() + 1500 };
    postep.baza = pozycjaTeraz();
    postep.czas = performance.now();
    postep.gra = nowaGra;
    pokazGranie(nowaGra);
    api.mediaKomenda('toggle');
  }

  toggle.addEventListener('click', przelacz);
  $('prev').addEventListener('click', function () { api.mediaKomenda('prev'); });
  $('next').addEventListener('click', function () { api.mediaKomenda('next'); });

  /* ---------- przewijanie utworu (jak na wyspie) ---------- */
  function wskazPozycje(e) {
    var r = pole.firstElementChild.getBoundingClientRect();
    przeciaganie.ulamek = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width));
    postep.ostSek = -1;
    krokPostepu();
  }

  function koniecPrzewijania(wyslij) {
    var p = przeciaganie;
    if (!p) return;
    przeciaganie = null;
    postepEl.classList.remove('przeciaga');
    if (pole.hasPointerCapture(p.id)) pole.releasePointerCapture(p.id);
    if (wyslij && media && media.klucz === p.klucz && postep.dl > 0) {
      postep.baza = p.ulamek * postep.dl;
      postep.czas = performance.now();
      recznieDo = 0;                       // tekst od razu idzie za nową pozycją
      api.mediaPrzewin(postep.baza, p.klucz);
      tikTekstu();
    }
    postep.ostSek = -1;
    krokPostepu();
  }

  pole.addEventListener('pointerdown', function (e) {
    if (e.button !== 0 || !media || !postepEl.classList.contains('mozna')) return;
    e.preventDefault();
    przeciaganie = { id: e.pointerId, klucz: media.klucz, ulamek: 0 };
    try { pole.setPointerCapture(e.pointerId); } catch (x) { /* bez przechwycenia też zadziała */ }
    postepEl.classList.add('przeciaga');
    wskazPozycje(e);
  });
  pole.addEventListener('pointermove', function (e) {
    if (!przeciaganie || e.pointerId !== przeciaganie.id) return;
    if (!(e.buttons & 1)) koniecPrzewijania(false);
    else wskazPozycje(e);
  });
  pole.addEventListener('pointerup', function (e) {
    if (!przeciaganie || e.pointerId !== przeciaganie.id || e.button !== 0) return;
    wskazPozycje(e);
    koniecPrzewijania(true);
  });
  pole.addEventListener('pointercancel', function () { koniecPrzewijania(false); });
  pole.addEventListener('lostpointercapture', function () { koniecPrzewijania(false); });

  /* ====================== głośność ====================== */
  var suwak = $('suwak');
  var ODSTEP_GLOSNOSCI_MS = 80;       // przy przeciąganiu nie wysyłamy każdego drgnięcia
  var tGlosnosci = null, doWyslania = null, ruszalDo = 0;

  function malujGlosnosc(poziom, wyciszony) {
    suwak.style.setProperty('--p', poziom + '%');
    $('g-wartosc').textContent = poziom + '%';
    var ikona = wyciszony || poziom === 0 ? 'wyciszony' : 'glosnik';
    var g = $('g-ikona');
    if (g.dataset.ikona !== ikona) { g.dataset.ikona = ikona; g.innerHTML = IKONY[ikona]; }
  }

  var ostatniaGlosnosc = null, tPoRuchu = null;
  function naGlosnosc(g) {
    ostatniaGlosnosc = g || null;
    clearTimeout(tPoRuchu);
    var czekaj = ruszalDo - performance.now();
    if (czekaj > 0) { tPoRuchu = setTimeout(function () { naGlosnosc(ostatniaGlosnosc); }, czekaj + 10); return; }
    $('glosnosc').hidden = !g;
    if (!g) return;
    suwak.value = g.poziom;
    malujGlosnosc(g.poziom, g.wyciszony);
  }

  function wyslijGlosnosc() {
    tGlosnosci = null;
    if (doWyslania === null) return;
    api.glosnosc(doWyslania);
    doWyslania = null;
    tGlosnosci = setTimeout(wyslijGlosnosc, ODSTEP_GLOSNOSCI_MS);
  }

  suwak.addEventListener('input', function () {
    var poziom = Number(suwak.value);
    ruszalDo = performance.now() + 600;
    ostatniaGlosnosc = { poziom: poziom, wyciszony: false };
    malujGlosnosc(poziom, false);
    doWyslania = poziom;
    if (!tGlosnosci) wyslijGlosnosc();
  });

  /* ====================== tekst piosenki ====================== */
  // Dane jak na wyspie: null, { klucz, szukam } albo { klucz, synchroniczny, linie: [{ czas?, tekst }] }.
  // Teksty pochodzą z internetu — wstawiamy je wyłącznie przez textContent.
  var slowa = null;
  var wypelnione = null;               // które „slowa” są teraz w liście
  var liniaTeraz = -1, przesuniecie = 0, recznieDo = 0;
  var WYPRZEDZENIE_S = 0.25;
  var PRZERWA_PO_PRZEWINIECIU_MS = 3000;
  var tLista = $('t-lista'), tOkno = $('t-okno');

  // Dwie kolumny tylko, gdy jest co pokazać. W trakcie szukania (zmiana utworu) układ zostaje, jaki był.
  function uklad() {
    var jest = body.classList.contains('z-tekstem');
    var pokaz = false;
    if (media && slowa) {
      if (slowa.klucz !== media.klucz) pokaz = jest;       // nowy utwór, odpowiedź o tekście zaraz przyjdzie
      else if (slowa.linie && slowa.linie.length) pokaz = true;
      else pokaz = !!slowa.szukam && jest;
    }
    if (pokaz && wypelnione !== slowa && slowa.klucz === media.klucz) wypelnijTekst();
    if (pokaz === jest) return;
    body.classList.toggle('z-tekstem', pokaz);
    if (pokaz && body.classList.contains('weszlo') && !zamyka) {
      $('tekst').animate([SCHOWANY, WIDOCZNY], { duration: 620, delay: 180, easing: 'cubic-bezier(.25, 1.15, .4, 1)', fill: 'backwards' });
    }
    przewinTekst();
  }

  function wypelnijTekst() {
    wypelnione = slowa;
    var gotowy = !!(slowa.linie && slowa.linie.length);
    var sync = gotowy && !!slowa.synchroniczny;
    tLista.textContent = '';
    tLista.classList.toggle('sync', sync);
    $('t-dopisek').hidden = !gotowy || sync;
    (gotowy ? slowa.linie : [{ tekst: 'Szukam tekstu…' }]).forEach(function (l) {
      var p = document.createElement('p');
      p.className = 't-linia';
      p.textContent = l.tekst || (sync ? '♪' : ' ');
      tLista.appendChild(p);
    });
    liniaTeraz = -1;
    recznieDo = 0;
    przesuniecie = 0;
    przesun();
    tikTekstu();
    przewinTekst();
  }

  function przesun() { tLista.style.transform = 'translate3d(0,' + (-przesuniecie).toFixed(1) + 'px,0)'; }

  // tekst z czasami: trwająca linia stoi trochę nad środkiem
  function przewinTekst() {
    if (!wypelnione || !tLista.classList.contains('sync') || performance.now() < recznieDo) return;
    var cel = tLista.children[Math.max(0, liniaTeraz)];
    if (!cel || !tOkno.clientHeight) return;
    przesuniecie = cel.offsetTop + cel.offsetHeight / 2 - tOkno.clientHeight * 0.42;
    przesun();
  }

  function tikTekstu() {
    if (!media || !wypelnione || wypelnione.klucz !== media.klucz || !wypelnione.synchroniczny || !wypelnione.linie) return;
    var i = window.AtolLinie.indeks(wypelnione.linie, pozycjaTeraz() + WYPRZEDZENIE_S);
    var zmiana = i !== liniaTeraz;
    if (zmiana) {
      if (tLista.children[liniaTeraz]) tLista.children[liniaTeraz].classList.remove('teraz');
      if (tLista.children[i]) tLista.children[i].classList.add('teraz');
      liniaTeraz = i;
    }
    if (zmiana || (recznieDo && performance.now() >= recznieDo)) {
      if (performance.now() >= recznieDo) recznieDo = 0;
      przewinTekst();
    }
  }

  function naTekst(t) {
    slowa = t && typeof t === 'object' && t.klucz ? t : null;
    if (!slowa) wypelnione = null;
    // ten sam utwór, nowa zawartość (np. koniec szukania) — odśwież listę także bez zmiany układu
    uklad();
  }

  // kółko nad tekstem: ręczne przewijanie, po chwili wracamy do aktualnej linii
  $('tekst').addEventListener('wheel', function (e) {
    var sync = tLista.classList.contains('sync');
    var min = sync ? -tOkno.clientHeight * 0.4 : 0;
    var max = Math.max(min, tLista.offsetHeight - tOkno.clientHeight * (sync ? 0.5 : 1));
    przesuniecie = Math.max(min, Math.min(max, przesuniecie + e.deltaY));
    if (sync) recznieDo = performance.now() + PRZERWA_PO_PRZEWINIECIU_MS;
    przesun();
  }, { passive: true });

  window.addEventListener('resize', przewinTekst);

  /* ====================== klawiatura i start ====================== */
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') { e.preventDefault(); zamknij(); }
    else if (e.code === 'Space') { e.preventDefault(); if (!e.repeat) przelacz(); }
  });
  document.addEventListener('keyup', function (e) { if (e.code === 'Space') e.preventDefault(); });
  $('zamknij').addEventListener('click', zamknij);

  setInterval(function () { krokPostepu(); tikTekstu(); }, 150);

  api.naMedia(odbierzMedia);
  api.naTekst(naTekst);
  api.naGlosnosc(naGlosnosc);
  api.naOkladke(naOkladke);

  api.start().then(function (s) {
    ksztalt = s.ksztalt;
    naMedia(s.media);
    if (!s.media) ustawTlo(null);
    naTekst(s.tekst);
    naGlosnosc(s.glosnosc);
    ekranEl.style.clipPath = klip(0);        // pierwsza klatka okna wygląda jak wyspa
    return api.pokaz();
  }).then(wejdz).catch(function () { api.zamknij(); });
})();
