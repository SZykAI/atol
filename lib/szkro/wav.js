// Atol — studio SZykAI
// SZkrO: próbki dźwięku (-1…1) → plik WAV 16 bit mono. Czysta logika: wyspa (<script>) i testy (require).
(function (cel) {
  'use strict';

  var CZESTOTLIWOSC = 16000;     // tego oczekuje whisper
  var MAKS_S = 30;               // najdłuższe nagranie

  function zloz(probki) {
    var n = Math.min(probki.length, MAKS_S * CZESTOTLIWOSC);
    var bufor = new ArrayBuffer(44 + n * 2);
    var w = new DataView(bufor);
    function napis(gdzie, s) { for (var i = 0; i < s.length; i++) w.setUint8(gdzie + i, s.charCodeAt(i)); }
    napis(0, 'RIFF'); w.setUint32(4, 36 + n * 2, true); napis(8, 'WAVE');
    napis(12, 'fmt '); w.setUint32(16, 16, true);
    w.setUint16(20, 1, true);                       // PCM
    w.setUint16(22, 1, true);                       // mono
    w.setUint32(24, CZESTOTLIWOSC, true);
    w.setUint32(28, CZESTOTLIWOSC * 2, true);       // bajtów na sekundę
    w.setUint16(32, 2, true); w.setUint16(34, 16, true);
    napis(36, 'data'); w.setUint32(40, n * 2, true);
    for (var i = 0; i < n; i++) {
      var p = Math.max(-1, Math.min(1, probki[i] || 0));
      w.setInt16(44 + i * 2, Math.round(p * 32767), true);
    }
    return bufor;
  }

  var api = { CZESTOTLIWOSC: CZESTOTLIWOSC, MAKS_S: MAKS_S, zloz: zloz };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else cel.AtolWav = api;
})(this);
