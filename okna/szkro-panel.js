/*
 * Atol (studio SZykAI) — strona asystenta SZkrO na rozwiniętej wyspie: pole tekstowe, mikrofon, ostatnie
 * wymiany, stan, karty z przyciskami i (opcjonalnie) czytanie odpowiedzi na głos.
 * Odpowiedzi (także z modelu i z rozpoznanej mowy) wstawiamy wyłącznie przez textContent.
 */
(function () {
  'use strict';

  var MAKS_WYMIAN = 3;

  // poNagraniu: wyspa może znów przyjąć fokus (klik obok w trakcie nagrywania jej nie zwija)
  function utworz(api, poNagraniu) {
    var pole = document.getElementById('sk-pole');
    var lista = document.getElementById('sk-lista');
    var stanEl = document.getElementById('sk-stan');
    var kropka = document.getElementById('sk-kropka');
    var mik = document.getElementById('sk-mik');
    var czeka = false;                  // na odpowiedź albo na rozpoznanie mowy
    var rozpoznaje = false;
    var biezaca = null;                 // akapit odpowiedzi, na którą czekamy
    var stanSilnika = '', komunikat = '';
    var glos = false, bezGlosu = false; // bezGlosu: przerwano (Esc), tej odpowiedzi nie czytamy

    /* ---------- stan i wskaźnik nagrywania ---------- */

    function pokazStan() {
      var nagrywa = nagranie.aktywne();
      stanEl.textContent = nagrywa ? (nagranie.slucha() ? 'Słucham…' : 'Włączam mikrofon…')
        : rozpoznaje ? 'Rozpoznaję…' : stanSilnika || komunikat;
      kropka.hidden = !nagrywa;
      mik.classList.toggle('nagrywa', nagrywa);
      mik.setAttribute('aria-pressed', String(nagrywa));
    }

    function powiedz(tekst) { komunikat = tekst; pokazStan(); }

    function koniecRozpoznawania(tekst) {
      czeka = rozpoznaje = false;
      powiedz(tekst || '');
    }

    /* ---------- czytanie na głos (głos Windows; głośności systemu nie ruszamy) ---------- */

    function ucisz() { if (window.speechSynthesis) window.speechSynthesis.cancel(); }

    function czytaj(tekst) {
      if (!glos || bezGlosu || nagranie.aktywne() || !window.speechSynthesis) return;
      var polski = window.speechSynthesis.getVoices().filter(function (v) { return /^pl/i.test(v.lang); })[0];
      var w = new SpeechSynthesisUtterance(tekst);
      w.lang = 'pl-PL';
      if (polski) w.voice = polski;
      ucisz();
      window.speechSynthesis.speak(w);
    }
    if (window.speechSynthesis) window.speechSynthesis.getVoices();      // lista głosów wczytuje się z opóźnieniem

    /* ---------- wymiany ---------- */

    // zmiana treści: zostajemy na dole listy, chyba że ktoś przewinął ją wyżej
    function zmien(co) {
      var naDole = lista.scrollTop + lista.clientHeight >= lista.scrollHeight - 12;
      co();
      if (naDole) lista.scrollTop = lista.scrollHeight;
    }

    function element(znacznik, klasa, tekst) {
      var e = document.createElement(znacznik);
      e.className = klasa;
      if (tekst !== undefined) e.textContent = tekst;
      return e;
    }

    function dodajKarte(wymiana, odpowiedz, karta) {
      var pasek = element('div', 'sk-karta');
      karta.przyciski.forEach(function (p, i) {
        var b = element('button', 'chip' + (i === 0 ? ' glowny' : ''), p.napis);
        b.type = 'button';
        b.addEventListener('click', function () {
          pasek.remove();
          bezGlosu = false;
          api.szkroDecyzja(karta.id, p.tak).then(function (w) {
            var tekst = w ? w.odpowiedz : 'SZkrO jest wyłączony.';
            zmien(function () { odpowiedz.textContent += '\n' + tekst; });
            czytaj(tekst);
          }).catch(function () { odpowiedz.textContent += '\nNie udało się.'; });
          pole.focus({ preventScroll: true });
        });
        pasek.appendChild(b);
      });
      wymiana.appendChild(pasek);
    }

    // wpisane i powiedziane idzie tą samą drogą
    function wyslij(tekst) {
      ucisz();
      bezGlosu = false;
      czeka = true;
      powiedz('');
      var wymiana = element('div', 'sk-wymiana');
      var odpowiedz = element('p', 'sk-odp', '');
      wymiana.append(element('p', 'sk-ty', tekst), odpowiedz);
      lista.appendChild(wymiana);
      while (lista.children.length > MAKS_WYMIAN) lista.firstElementChild.remove();
      lista.scrollTop = lista.scrollHeight;
      biezaca = odpowiedz;

      function koniec(w) {
        czeka = false;
        biezaca = null;
        zmien(function () {
          odpowiedz.textContent = w ? w.odpowiedz : 'SZkrO jest wyłączony.';
          if (w && w.karta) dodajKarte(wymiana, odpowiedz, w.karta);
        });
        lista.scrollTop = lista.scrollHeight;
        if (w) czytaj(w.odpowiedz);
      }
      api.szkroWyslij(tekst).then(koniec).catch(function () { koniec({ odpowiedz: 'Coś poszło nie tak.' }); });
    }

    /* ---------- mowa ---------- */

    var nagranie = window.AtolMowa.utworz({
      naZmiane: function () { pokazStan(); },
      naKoniec: function () {
        czeka = rozpoznaje = true;
        pokazStan();
        poNagraniu();
      },
      naNagranie: function (wav) {
        if (!wav) { koniecRozpoznawania('Nic nie słyszę.'); return; }
        api.szkroMowa(wav).then(function (w) {
          if (!w) koniecRozpoznawania('SZkrO jest wyłączony.');
          else if (w.blad) koniecRozpoznawania(w.blad);
          else if (!w.tekst) koniecRozpoznawania('Nic nie słyszę.');
          else { rozpoznaje = false; wyslij(w.tekst); }
        }).catch(function () { koniecRozpoznawania('Nie udało się rozpoznać mowy.'); });
      },
      naBlad: function (tekst) { koniecRozpoznawania(tekst); poNagraniu(); }
    });

    function zacznijMowic() {
      if (nagranie.aktywne()) return;
      if (czeka) { powiedz('Chwila — jeszcze odpowiadam.'); return; }
      ucisz();
      komunikat = '';
      nagranie.start();
      pokazStan();
    }

    function anulujMowienie() {
      if (!nagranie.anuluj()) return;
      czeka = rozpoznaje = false;
      powiedz('');
    }

    mik.addEventListener('click', function () {
      if (nagranie.aktywne()) nagranie.stop();
      else zacznijMowic();
      pole.focus({ preventScroll: true });
    });

    // Esc obsługuje wyspa (zwija się)
    pole.addEventListener('keydown', function (e) {
      if (e.key !== 'Enter' || e.isComposing) return;
      e.preventDefault();
      var tekst = pole.value.trim();
      if (!tekst || czeka || nagranie.aktywne()) return;      // jedno pytanie naraz — tekst zostaje w polu
      pole.value = '';
      wyslij(tekst);
    });

    api.naSzkro(function (z) {
      if (!z) return;
      if (z.typ === 'stan') { stanSilnika = z.tekst || ''; pokazStan(); }
      else if (z.typ === 'fragment' && biezaca) zmien(function () { biezaca.textContent = z.tekst; });
    });

    return {
      // strona stała się widoczna: kursor do pola, model startuje w tle
      otwarto: function () {
        pole.focus({ preventScroll: true });
        lista.scrollTop = lista.scrollHeight;
        api.szkroObudz();
      },
      zostaw: function () { pole.blur(); },
      // czekamy, nagrywamy albo coś jest wpisane — wyspa nie powinna sama się zwijać ani zmieniać strony
      zajety: function () { return czeka || nagranie.aktywne() || pole.value.trim() !== ''; },
      nagrywa: function () { return nagranie.aktywne(); },
      zacznijMowic: zacznijMowic,
      koniecMowienia: function () { nagranie.stop(); },
      anulujMowienie: anulujMowienie,
      // wymuszone (Esc, pełny ekran, wyłączenie): nagranie do kosza, cisza
      przerwij: function () {
        bezGlosu = czeka;
        anulujMowienie();
        ucisz();
      },
      // u: całe ustawienia
      ustawienia: function (u) {
        var s = u.szkro || {};
        glos = !!s.glos;
        if (!glos) ucisz();
        var klawisz = window.AtolKlawisze.nazwa(s.klawisz);
        pole.placeholder = klawisz ? 'Przytrzymaj ' + klawisz + ', żeby mówić' : 'Kliknij mikrofon, żeby mówić';
        if (!u.moduly.szkro) this.przerwij();
      }
    };
  }

  window.AtolSzkro = { utworz: utworz };
})();
