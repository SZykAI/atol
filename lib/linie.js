// Atol — studio SZykAI
// Która linijka tekstu piosenki właśnie trwa. Czysta logika — używa jej wyspa i ekran muzyki (zwykły <script>,
// bo strony nie mają require) oraz testy (require).
(function (cel) {
  'use strict';

  // linie: [{ czas }] rosnąco po czasie; wynik: indeks trwającej linii, -1 = przed pierwszą
  function indeks(linie, pozycja) {
    var i = -1;
    while (i + 1 < linie.length && linie[i + 1].czas <= pozycja) i++;
    return i;
  }

  var api = { indeks: indeks };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else cel.AtolLinie = api;
})(this);
