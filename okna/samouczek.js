/*
 * Krótki samouczek „co gdzie jest” w oknie ustawień. Pokazuje się tylko po „Zacznij” w konfiguratorze
 * (proces główny otwiera wtedy okno z ?samouczek=1). Sekcje przełącza zwykłym kliknięciem w menu.
 */
(function () {
  'use strict';
  if (!new URLSearchParams(location.search).has('samouczek')) return;

  var KROKI = [
    { cel: 'wyspa', tytul: 'Wyspa', tekst: 'Tu włączasz i wyłączasz wyspę oraz wybierasz jej wygląd: pastylka albo notch.' },
    { cel: 'moduly', tytul: 'Moduły', tekst: 'To, co wyspa pokazuje: muzyka, schowek na pliki, minutnik, SZkrO i inne.' },
    { cel: 'powiadomienia', tytul: 'Powiadomienia', tekst: 'Krótkie komunikaty na wyspie, np. o ładowarce, baterii i głośności.' },
    { cel: 'system', tytul: 'System', tekst: 'Uruchamianie razem z Windows i automatyczne aktualizacje.' },
    { cel: 'info', tytul: 'O aplikacji', tekst: 'Wersja Atola i sprawdzanie aktualizacji.' },
    { element: '.bok-stopka', tytul: 'To wszystko', tekst: 'Zamknięcie tego okna nie wyłącza Atola. Wrócisz tu przez ikonę Atola przy zegarze.' }
  ];

  function nowy(znacznik, klasa, rodzic, tekst) {
    var e = document.createElement(znacznik);
    e.className = klasa;
    if (tekst) e.textContent = tekst;
    rodzic.appendChild(e);
    return e;
  }

  var tlo = nowy('div', 'sam', document.body);
  var ramka = nowy('div', 'sam-ramka', tlo);
  var dymek = nowy('div', 'sam-dymek', tlo);
  dymek.setAttribute('role', 'dialog');
  dymek.setAttribute('aria-modal', 'true');
  var licznik = nowy('span', 'sam-licznik', dymek);
  var tytul = nowy('strong', 'sam-tytul', dymek);
  var opis = nowy('p', 'sam-opis', dymek);
  var rzad = nowy('div', 'sam-przyciski', dymek);
  var pomin = nowy('button', 'sam-pomin', rzad, 'Pomiń');
  var dalej = nowy('button', 'sam-dalej', rzad, 'Dalej');
  pomin.type = dalej.type = 'button';

  var numer = 0;
  function cel() {
    var k = KROKI[numer];
    return document.querySelector(k.element || '.menu-poz[data-sekcja="' + k.cel + '"]');
  }
  function ustaw() {
    var r = cel().getBoundingClientRect();
    ramka.style.left = (r.left - 4) + 'px';
    ramka.style.top = (r.top - 4) + 'px';
    ramka.style.width = (r.width + 8) + 'px';
    ramka.style.height = (r.height + 8) + 'px';
    var gora = Math.max(56, Math.min(r.top - 14, window.innerHeight - dymek.offsetHeight - 14));
    dymek.style.left = (r.right + 20) + 'px';
    dymek.style.top = gora + 'px';
  }
  function pokaz(n) {
    numer = n;
    var k = KROKI[n];
    if (k.cel) cel().click();
    licznik.textContent = (n + 1) + ' z ' + KROKI.length;
    tytul.textContent = k.tytul;
    opis.textContent = k.tekst;
    var ostatni = n === KROKI.length - 1;
    dalej.textContent = ostatni ? 'Gotowe' : 'Dalej';
    pomin.hidden = ostatni;
    ustaw();
    dalej.focus();
  }
  function koniec() {
    window.removeEventListener('resize', ustaw);
    document.removeEventListener('keydown', klawisz, true);
    tlo.remove();
    document.querySelector('.menu-poz[data-sekcja="wyspa"]').click();
  }
  function klawisz(e) { if (e.key === 'Escape') { e.preventDefault(); koniec(); } }

  dalej.addEventListener('click', function () { if (numer === KROKI.length - 1) koniec(); else pokaz(numer + 1); });
  pomin.addEventListener('click', koniec);
  window.addEventListener('resize', ustaw);
  document.addEventListener('keydown', klawisz, true);
  pokaz(0);
})();
