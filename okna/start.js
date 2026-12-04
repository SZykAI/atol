// Konfigurator pierwszego uruchomienia: przejścia między krokami; każda zmiana zapisuje się od razu.
(function () {
  const OPISY = {
    muzyka: ['Muzyka i filmy', 'Okładka i wizualizator, gdy coś gra'],
    schowek: ['Schowek na pliki', 'Przeciągnij plik na wyspę, poczeka tam'],
    timer: ['Minutnik', 'Odliczanie widoczne na wyspie'],
    bateria: ['Bateria', 'Poziom i ładowanie w rozwiniętej wyspie'],
    glosnosc: ['Głośność', 'Poziom głośności w rozwiniętej wyspie']
  };
  const kroki = Array.from(document.querySelectorAll('.krok'));
  const kropki = kroki.map(() => document.querySelector('.kropki').appendChild(document.createElement('i')));
  const el = (id) => document.getElementById(id);
  let numer = 0;

  function idz(n) {
    numer = Math.max(0, Math.min(kroki.length - 1, n));
    kroki.forEach((k, i) => {
      k.classList.toggle('aktywny', i === numer);
      k.classList.toggle('miniony', i < numer);
      k.inert = i !== numer;
    });
    kropki.forEach((k, i) => k.classList.toggle('tu', i === numer));
    kroki[numer].querySelector('h1').focus({ preventScroll: true });
  }

  function przelacznik(klucz) {
    const wiersz = document.createElement('label');
    wiersz.className = 'modul';
    const opis = document.createElement('span');
    OPISY[klucz].forEach((tekst, i) => { opis.appendChild(document.createElement(i ? 'small' : 'strong')).textContent = tekst; });
    const pole = document.createElement('input');
    pole.type = 'checkbox';
    pole.setAttribute('role', 'switch');
    pole.dataset.modul = klucz;
    pole.addEventListener('change', async () => pokaz(await window.start.modul(klucz, pole.checked)));
    wiersz.append(opis, pole);
    return wiersz;
  }

  function pokaz(stan) {
    if (!stan) return;
    const lista = el('moduly');
    if (!lista.children.length) lista.append(...stan.przelaczniki.filter((k) => OPISY[k]).map(przelacznik));
    lista.querySelectorAll('input').forEach((p) => { p.checked = !!stan.moduly[p.dataset.modul]; });
    document.querySelectorAll('.styl').forEach((s) => s.setAttribute('aria-checked', String(s.dataset.styl === stan.styl)));
    el('szkro-internet').checked = !!stan.internet;
    const wlaczony = !!stan.moduly.szkro;
    const p = stan.pobieranie;
    const trwa = ['pobieranie', 'sprawdzam', 'rozpakowuje'].includes(p.etap);
    const procent = p.razem ? Math.floor(100 * p.pobrane / p.razem) : 0;
    el('szkro-wlacz').hidden = !stan.szkroPliki || wlaczony || trwa;
    el('szkro-pobierz').hidden = stan.szkroPliki || wlaczony || trwa;
    el('szkro-pobierz').textContent = p.etap === 'blad' || p.etap === 'przerwane' ? 'Wznów pobieranie' : 'Pobierz SZkrO';
    el('szkro-pozniej').textContent = wlaczony || trwa ? 'Dalej' : 'Zrób to później';
    el('szkro-pozniej').classList.toggle('glowny', wlaczony || trwa);
    el('szkro-opis').textContent = wlaczony ? 'SZkrO jest włączony. Skrót: Ctrl+Shift+Spacja.'
      : trwa ? (p.etap === 'pobieranie' ? 'Pobieram: ' + procent + '%. ' : 'Sprawdzam pliki… ') + 'Idź dalej, pobieranie trwa w tle, a SZkrO włączy się sam.'
        : p.etap === 'blad' ? p.blad
          : stan.szkroPliki ? 'Pliki modelu są już na tym komputerze.'
            : 'Beta. Bazuje na Bielik 4.5B v3.0 Instruct (SpeakLeash, ACK Cyfronet AGH), Apache 2.0. Możesz pobrać też później w ustawieniach.';
  }

  document.querySelectorAll('[data-dalej]').forEach((b) => b.addEventListener('click', () => idz(numer + 1)));
  document.querySelectorAll('[data-wstecz]').forEach((b) => b.addEventListener('click', () => idz(numer - 1)));
  document.querySelectorAll('.styl').forEach((s) =>
    s.addEventListener('click', async () => pokaz(await window.start.styl(s.dataset.styl))));
  el('szkro-internet').addEventListener('change', async (e) => pokaz(await window.start.internet(e.target.checked)));
  el('szkro-wlacz').addEventListener('click', async () => {
    const stan = await window.start.wlaczSzkro();
    pokaz(stan);
    if (stan && stan.moduly.szkro) idz(numer + 1);
  });
  el('szkro-pobierz').addEventListener('click', async () => pokaz(await window.start.pobierz()));
  el('koniec').addEventListener('click', () => window.start.zakoncz(true));
  document.querySelectorAll('[data-jezyk]').forEach((b) => {
    const wybrany = b.dataset.jezyk === window.jezykAtola();
    b.setAttribute('aria-checked', String(wybrany));
    b.classList.toggle('glowny', wybrany);
    b.addEventListener('click', () => window.start.jezyk(b.dataset.jezyk));
  });
  window.start.naZmiane(pokaz);

  window.start.stan().then(pokaz);
  // klatka przerwy, żeby pierwszy krok też wjechał z animacją
  kroki[0].classList.remove('aktywny');
  requestAnimationFrame(() => requestAnimationFrame(() => idz(0)));
})();
