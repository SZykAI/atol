/*
 * Atol (studio SZykAI) — nagrywanie dla SZkrO. Mikrofon jest otwarty TYLKO między start() a stop() / anuluj();
 * ścieżki zatrzymujemy od razu po. Nagranie istnieje w pamięci, a do procesu głównego idzie jako WAV 16 kHz mono.
 */
(function () {
  'use strict';

  // o: { naZmiane(), naKoniec() — mikrofon zamknięty, trwa składanie, naNagranie(ArrayBuffer | null), naBlad(tekst) }
  function utworz(o) {
    var sesja = null;      // { koniec, wyrzucona, gra, strumien, rejestrator, t }

    function zwolnij(s) {
      clearTimeout(s.t);
      if (s.ac) { s.ac.close(); s.ac = s.an = null; }
      if (s.strumien) s.strumien.getTracks().forEach(function (t) { t.stop(); });
      s.strumien = null;
    }

    function blad(s, tekst) {
      zwolnij(s);
      if (s !== sesja) return;
      sesja = null;
      o.naBlad(tekst);
    }

    function oddaj(s, wav) {
      if (s !== sesja) return;          // w międzyczasie anulowane — dźwięk wyrzucamy
      sesja = null;
      o.naNagranie(wav);
    }

    function zloz(s, kawalki) {
      if (s !== sesja) return;
      if (!kawalki.length) { oddaj(s, null); return; }
      new Blob(kawalki).arrayBuffer().then(function (dane) {
        // dekoder od razu przelicza dźwięk na 16 kHz
        return new OfflineAudioContext(1, 1, window.AtolWav.CZESTOTLIWOSC).decodeAudioData(dane);
      }).then(function (bufor) {
        var mono = new Float32Array(bufor.length);
        for (var k = 0; k < bufor.numberOfChannels; k++) {
          var kanal = bufor.getChannelData(k);
          for (var i = 0; i < mono.length; i++) mono[i] += kanal[i] / bufor.numberOfChannels;
        }
        oddaj(s, window.AtolWav.zloz(mono));
      }).catch(function () { blad(s, 'Nie udało się odczytać nagrania.'); });
    }

    function nagrywaj(s, strumien) {
      s.strumien = strumien;
      if (s !== sesja || s.koniec) {           // puszczone, zanim mikrofon się otworzył
        zwolnij(s);
        oddaj(s, null);
        return;
      }
      var kawalki = [];
      var r = s.rejestrator = new MediaRecorder(strumien);
      r.ondataavailable = function (e) { if (e.data.size && s === sesja) kawalki.push(e.data); };
      r.onstop = function () {
        if (s === sesja && !s.koniec) {         // skończyło się samo (np. odłączony mikrofon)
          s.koniec = true;
          zwolnij(s);
          o.naKoniec();
        }
        zloz(s, kawalki);
      };
      r.onerror = function () { blad(s, 'Nagrywanie się nie udało.'); };
      r.start();
      s.gra = true;
      try {                                   // sam poziom głośności, dla poświaty i fali
        s.ac = new AudioContext();
        s.an = s.ac.createAnalyser();
        s.an.fftSize = 1024;
        s.probki = new Float32Array(s.an.fftSize);
        s.ac.createMediaStreamSource(strumien).connect(s.an);
      } catch (e) { s.an = null; }
      s.t = setTimeout(stop, window.AtolWav.MAKS_S * 1000);
      o.naZmiane();
    }

    function start() {
      if (sesja) return false;
      var s = sesja = { koniec: false, gra: false };
      navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1 }, video: false })
        .then(function (strumien) {
          try { nagrywaj(s, strumien); } catch (e) { blad(s, 'Nagrywanie się nie udało.'); }
        })
        .catch(function (e) {
          blad(s, e && e.name === 'NotFoundError' ? 'Nie widzę mikrofonu.'
            : 'Mikrofon jest niedostępny. Sprawdź w Windows: Prywatność → Mikrofon.');
        });
      return true;
    }

    // koniec nagrywania — dźwięk idzie dalej
    function stop() {
      var s = sesja;
      if (!s || s.koniec) return;
      s.koniec = true;
      if (s.rejestrator && s.rejestrator.state !== 'inactive') s.rejestrator.stop();
      zwolnij(s);
      o.naKoniec();
    }

    // przerwanie — dźwięk wyrzucamy; true, gdy było co przerywać
    function anuluj() {
      var s = sesja;
      if (!s) return false;
      sesja = null;
      s.koniec = true;
      if (s.rejestrator && s.rejestrator.state !== 'inactive') s.rejestrator.stop();
      zwolnij(s);
      return true;
    }

    // głośność w tej chwili, 0..1
    function poziom() {
      var s = sesja;
      if (!s || !s.an) return 0;
      s.an.getFloatTimeDomainData(s.probki);
      for (var i = 0, suma = 0; i < s.probki.length; i++) suma += s.probki[i] * s.probki[i];
      return Math.min(1, Math.sqrt(suma / s.probki.length) * 8);
    }

    return {
      start: start, stop: stop, anuluj: anuluj, poziom: poziom,
      aktywne: function () { return !!sesja && !sesja.koniec; },       // mikrofon otwierany albo otwarty
      slucha: function () { return !!sesja && !sesja.koniec && sesja.gra; }
    };
  }

  window.AtolMowa = { utworz: utworz };
})();
