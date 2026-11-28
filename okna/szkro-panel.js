/*
 * Atol (studio SZykAI) — strona asystenta SZkrO na rozwiniętej wyspie: pole tekstowe, ostatnie wymiany,
 * stan i karty z przyciskami. Odpowiedzi (także z modelu) wstawiamy wyłącznie przez textContent.
 */
(function () {
  'use strict';

  var MAKS_WYMIAN = 3;

  function utworz(api) {
    var pole = document.getElementById('sk-pole');
    var lista = document.getElementById('sk-lista');
    var stanEl = document.getElementById('sk-stan');
    var czeka = false;
    var biezaca = null;                 // akapit odpowiedzi, na którą czekamy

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
          api.szkroDecyzja(karta.id, p.tak).then(function (w) {
            zmien(function () { odpowiedz.textContent += '\n' + (w ? w.odpowiedz : 'SZkrO jest wyłączony.'); });
          }).catch(function () { odpowiedz.textContent += '\nNie udało się.'; });
          pole.focus({ preventScroll: true });
        });
        pasek.appendChild(b);
      });
      wymiana.appendChild(pasek);
    }

    function wyslij() {
      var tekst = pole.value.trim();
      if (!tekst || czeka) return;             // jedno pytanie naraz — tekst zostaje w polu
      pole.value = '';
      czeka = true;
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
      }
      api.szkroWyslij(tekst).then(koniec).catch(function () { koniec({ odpowiedz: 'Coś poszło nie tak.' }); });
    }

    // Esc obsługuje wyspa (zwija się)
    pole.addEventListener('keydown', function (e) {
      if (e.key !== 'Enter' || e.isComposing) return;
      e.preventDefault();
      wyslij();
    });

    api.naSzkro(function (z) {
      if (!z) return;
      if (z.typ === 'stan') stanEl.textContent = z.tekst || '';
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
      // czekamy na odpowiedź albo coś jest wpisane — wyspa nie powinna sama się zwijać ani zmieniać strony
      zajety: function () { return czeka || pole.value.trim() !== ''; }
    };
  }

  window.AtolSzkro = { utworz: utworz };
})();
