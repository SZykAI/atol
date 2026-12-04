// Język interfejsu: polski jest w plikach, przy „en” podmieniamy napisy ze słownika (okna/en.js).
// W oknach działa sam (obserwuje stronę); proces główny bierze z niego tylko funkcję tlumacz().
(function () {
  const S = typeof module === 'object' ? require('./en') : window.EN;

  const WZORY = [
    [/^wersja (.+)$/, 'version $1'],
    [/^Wersja (.+) jest gotowa do instalacji\.$/, 'Version $1 is ready to install.'],
    [/^Pobieram wersję (.*) — (\d+%)$/, 'Downloading version $1 — $2'],
    [/^Atol (.+) jest już pobrany$/, 'Atol $1 is already downloaded'],
    [/^Głośność (\d+%)$/, 'Volume $1'],
    [/^(\d+) z (\d+)$/, '$1 of $2'],
    [/^1 plik$/, '1 file'],
    [/^(\d+) plik(?:i|ów)$/, '$1 files'],
    [/^Wstrzymane na (\d+%)\. Pobrana część zostaje na dysku\.$/, 'Paused at $1. The downloaded part stays on disk.'],
    [/^Pobieram \((.+)\): (.+) z (.+) GB — (\d+%)\. Można zamknąć to okno\.$/, 'Downloading ($1): $2 of $3 GB — $4. You can close this window.'],
    [/^(?:Sprawdzam pobrany plik) \((.+)\)…$/, 'Checking the downloaded file ($1)…'],
    [/^Rozpakowuję \((.+)\)…$/, 'Unpacking ($1)…'],
    [/^Pobieram: (\d+%)\. Idź dalej.*$/, 'Downloading: $1. Carry on, it continues in the background and SZkrO turns on by itself.'],
    [/^Bywa „trochę głupi”.*Do pobrania ok\. (.+) GB\..*$/, 'It can be “a bit silly”, as it is a small model (only 4.5 B), and it understands Polish only. Runs on your computer. About $1 GB to download. Based on Bielik 4.5B v3.0 Instruct (SpeakLeash, ACK Cyfronet AGH), Apache 2.0 license.'],
    [/^Ustawiony: (.+?)\. (Stuknij.*)$/, 'Set: $1. Tap to type; hold to talk. The key is not blocked for other programs.'],
    [/^Nie ustawiony\. (Stuknij.*)$/, 'Not set. Tap to type; hold to talk. The key is not blocked for other programs.']
  ];

  function tlumacz(s) {
    if (typeof s !== 'string') return s;
    const k = s.replace(/\s+/g, ' ').trim();
    let en = Object.hasOwn(S, k) ? S[k] : null;
    if (en === null) {
      const m = k.match(/^([^:]+:) (.+)$/);          // „Pobieram: 40%” → przetłumaczony początek + reszta
      if (m && Object.hasOwn(S, m[1])) en = S[m[1]] + ' ' + tlumacz(m[2]);
    }
    if (en === null && typeof module !== 'object') {
      for (const [wzor, na] of WZORY) {
        const m = k.match(wzor);
        if (m) { en = na.replace(/\$(\d)/g, (_, n) => tlumacz(m[+n])); break; }
      }
    }
    return en === null ? s : s.match(/^\s*/)[0] + en + s.match(/\s*$/)[0];
  }

  if (typeof module === 'object') { module.exports = { tlumacz }; return; }
  if (!window.jezykAtola || window.jezykAtola() !== 'en') return;

  const ATRYBUTY = ['title', 'placeholder', 'aria-label', 'alt'];
  const pomin = (e) => !e || e.closest('script,style,textarea,[data-bez-tlumaczenia]');
  function przejdz(n) {
    if (n.nodeType === 3) {
      if (pomin(n.parentElement)) return;
      const v = tlumacz(n.data);
      if (v !== n.data) n.data = v;
      return;
    }
    if (n.nodeType !== 1) return;
    for (const a of ATRYBUTY) {
      const s = n.getAttribute(a);
      if (s && tlumacz(s) !== s) n.setAttribute(a, tlumacz(s));
    }
    n.childNodes.forEach(przejdz);
  }
  new MutationObserver((zmiany) => {
    for (const z of zmiany) {
      if (z.type === 'childList') z.addedNodes.forEach(przejdz);
      else if (z.type === 'characterData') przejdz(z.target);
      else {
        const s = z.target.getAttribute(z.attributeName);
        if (s && tlumacz(s) !== s) z.target.setAttribute(z.attributeName, tlumacz(s));
      }
    }
  }).observe(document, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATRYBUTY });
  document.documentElement.lang = 'en';
  przejdz(document.documentElement);
})();
