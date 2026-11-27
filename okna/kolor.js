// Atol — studio SZykAI
// Kolor okładki (jak w iPhonie): uśredniony, nasycony i rozjaśniony. Używa go wyspa (słupki)
// i ekran muzyki (tło).
(function (cel) {
  'use strict';

  // gotowe([r, g, b]) albo gotowe(null), gdy obrazka nie da się odczytać
  function zOkladki(url, gotowe) {
    var img = new Image();
    img.onload = function () {
      var k = null;
      try {
        var c = document.createElement('canvas'); c.width = c.height = 16;
        var g = c.getContext('2d', { willReadFrequently: true });
        g.drawImage(img, 0, 0, 16, 16);
        var d = g.getImageData(0, 0, 16, 16).data;
        var r = 0, gr = 0, b = 0, waga = 0;
        for (var i = 0; i < d.length; i += 4) {
          var mx = Math.max(d[i], d[i + 1], d[i + 2]), mn = Math.min(d[i], d[i + 1], d[i + 2]);
          var wg = (mx - mn) / 255 + 0.05;                      // piksele nasycone ważą więcej
          if (mx < 40) wg *= 0.2;                               // prawie czarne prawie się nie liczą
          r += d[i] * wg; gr += d[i + 1] * wg; b += d[i + 2] * wg; waga += wg;
        }
        r /= waga; gr /= waga; b /= waga;
        // rozjaśnij, żeby słupki były dobrze widoczne na czarnym tle
        var max = Math.max(r, gr, b, 1), skala = Math.max(1, 210 / max);
        k = [r, gr, b].map(function (x) { return Math.min(255, Math.round(x * skala)); });
      } catch (e) { k = null; }
      gotowe(k);
    };
    img.onerror = function () { gotowe(null); };
    img.src = url;
  }

  cel.AtolKolor = { zOkladki: zOkladki };
})(this);
