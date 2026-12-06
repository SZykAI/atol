// node build/napisy-en.mjs — dopisuje brakujące tłumaczenia do okna/en.js (wynik przejrzeć ręcznie).
// Do OpenAI idą tylko napisy interfejsu z kodu (klucz: %LOCALAPPDATA%\Iskra\openai.txt).
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const HTML = ['okna/wyspa.html', 'okna/ustawienia.html', 'okna/start.html', 'okna/ekran.html'];
const JS = ['main.js', 'okna/wyspa.js', 'okna/ustawienia.js', 'okna/start.js', 'okna/ekran.js', 'okna/samouczek.js', 'okna/dzwiek.js',
  'okna/szkro-panel.js', 'okna/szkro-mowa.js', 'lib/aktualizacje.js', 'lib/oferta.js', 'lib/marka.js', 'lib/schowek.js', 'lib/szkro/pobieranie.js', 'lib/szkro/silnik.js', 'lib/szkro/mowa.js'];

const zbior = new Set();
const dodaj = (s) => {
  s = s.replace(/\s+/g, ' ').trim();
  if (s.length > 1 && s.length < 600 && /\p{L}{2}/u.test(s) && !/[{}<>=]|;$|\);|^https?:|^[a-z0-9_.:#/\\*-]+$/.test(s)) zbior.add(s);
};
const odkoduj = (s) => s.replace(/\\(.)/g, (_, z) => (z === 'n' || z === 't' ? ' ' : z));
for (const f of HTML) {
  const h = readFileSync(f, 'utf8').replace(/<(script|style|svg)\b[\s\S]*?<\/\1>/g, '<x>').replace(/<!--[\s\S]*?-->/g, '');
  for (const m of h.matchAll(/>([^<>]+)</g)) dodaj(m[1]);
  for (const m of h.matchAll(/(?:title|placeholder|aria-label|alt)="([^"]+)"/g)) dodaj(m[1]);
}
for (const f of JS) {
  const js = readFileSync(f, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '').replace(/\s\/\/ .*$/gm, '');
  for (const m of js.matchAll(/'((?:\\.|[^'\\\n])*)'|"((?:\\.|[^"\\\n])*)"/g)) {
    const t = odkoduj(m[1] ?? m[2]);
    if (/[ąćęłńóśźż]|^\p{Lu}\p{Ll}+|\p{L} \p{L}/iu.test(t)) dodaj(t);
  }
}

const PLIK = 'okna/en.js';
const NAGLOWEK = '// Słownik polski -> angielski (build/napisy-en.mjs; poprawki można wpisywać ręcznie).\n(function () {\nconst S = ';
const KONIEC = ";\nif (typeof module === 'object') module.exports = S; else window.EN = S;\n})();\n";
const slownik = existsSync(PLIK) ? JSON.parse(readFileSync(PLIK, 'utf8').slice(NAGLOWEK.length, -KONIEC.length)) : {};
const nowe = [...zbior].filter((s) => !(s in slownik));
console.log('napisów', zbior.size, 'nowych', nowe.length);
const klucz = nowe.length ? readFileSync(join(process.env.LOCALAPPDATA, 'Iskra', 'openai.txt'), 'utf8').trim() : '';
for (let i = 0; i < nowe.length; i += 50) {
  const paczka = nowe.slice(i, i + 50);
  const r = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST', headers: { Authorization: 'Bearer ' + klucz, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: 'gpt-4.1', temperature: 0.1, response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: 'Translate UI strings of Atol, a Windows "dynamic island" app, from Polish to short natural English (sentence case). Input: JSON object; answer with a JSON object with the same keys. If a value is not Polish human-readable text (code, identifier, product name, CSS selector, already English), return it unchanged. Keep product names (Atol, SZkrO, SZykAI), shortcuts, numbers, trailing punctuation, colons and spaces. "wyspa" = island, "schowek" = file shelf, "minutnik" = timer.' },
        { role: 'user', content: JSON.stringify(Object.fromEntries(paczka.map((t, n) => [n, t]))) }
      ]
    })
  });
  if (!r.ok) throw new Error('OpenAI ' + r.status);
  const o = JSON.parse((await r.json()).choices[0].message.content);
  paczka.forEach((t, n) => { if (typeof o[n] === 'string') slownik[t] = o[n]; });
}
const gotowe = Object.fromEntries(Object.entries(slownik).filter(([a, b]) => a !== b));
writeFileSync(PLIK, NAGLOWEK + JSON.stringify(gotowe, null, 1) + KONIEC);
console.log('w słowniku', Object.keys(gotowe).length);
