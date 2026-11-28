// Atol — studio SZykAI
// SZkrO: własny klawisz lub przycisk myszy — dozwolone kody (Windows „virtual key”), ich nazwy i rozróżnienie
// stuknięcia od przytrzymania. Czysta logika: używa jej proces główny i testy (require) oraz okna (<script>).
(function (cel) {
  'use strict';

  var PROG_MS = 350;      // puszczenie wcześniej = stuknięcie, później = przytrzymanie

  // tylko klawisze, których przypadkowe „podsłuchiwanie” nie przeszkadza w pisaniu
  var NAZWY = {
    4: 'środkowy przycisk', 5: 'boczny „wstecz”', 6: 'boczny „dalej”', 19: 'Pause', 45: 'Insert',
    93: 'klawisz Menu', 145: 'ScrollLock', 161: 'prawy Shift', 163: 'prawy Ctrl'
  };
  for (var n = 1; n <= 24; n++) NAZWY[111 + n] = 'F' + n;

  // KeyboardEvent.code → kod
  var Z_KLAWIATURY = { ControlRight: 163, ShiftRight: 161, Pause: 19, ScrollLock: 145, Insert: 45, ContextMenu: 93 };
  // MouseEvent.button → kod (lewy 0 i prawy 2 celowo pominięte)
  var Z_MYSZY = { 1: 4, 3: 5, 4: 6 };

  function dozwolony(kod) { return Number.isInteger(kod) && Object.prototype.hasOwnProperty.call(NAZWY, kod); }
  function nazwa(kod) { return dozwolony(kod) ? NAZWY[kod] : ''; }

  function zKlawiatury(code) {
    var f = /^F([1-9]|1\d|2[0-4])$/.exec(code);
    if (f) return 111 + Number(f[1]);
    return Object.prototype.hasOwnProperty.call(Z_KLAWIATURY, code) ? Z_KLAWIATURY[code] : 0;
  }
  function zMyszy(button) { return Z_MYSZY[button] || 0; }

  // o: { stukniecie, przytrzymanie, puszczenie, anulowanie, ustaw?, usun? } (ustaw / usun = zegar do testów)
  function utworzPrzycisk(o) {
    var ustaw = o.ustaw || function (f, ms) { return setTimeout(f, ms); };
    var usun = o.usun || function (t) { clearTimeout(t); };
    var wcisniety = false, trzymany = false, t = null;

    function pusc() {
      var byl = trzymany;
      wcisniety = trzymany = false;
      usun(t);
      return byl;
    }

    return {
      dol: function () {
        if (wcisniety) return;
        wcisniety = true;
        t = ustaw(function () { trzymany = true; o.przytrzymanie(); }, PROG_MS);
      },
      gora: function () {
        if (!wcisniety) return;
        if (pusc()) o.puszczenie();
        else o.stukniecie();
      },
      // pilnowanie przerwane w trakcie naciśnięcia — niczego nie wysyłamy
      anuluj: function () { if (wcisniety && pusc()) o.anulowanie(); }
    };
  }

  var api = {
    PROG_MS: PROG_MS, KODY: Object.keys(NAZWY).map(Number), dozwolony: dozwolony, nazwa: nazwa,
    zKlawiatury: zKlawiatury, zMyszy: zMyszy, utworzPrzycisk: utworzPrzycisk
  };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else cel.AtolKlawisze = api;
})(this);
