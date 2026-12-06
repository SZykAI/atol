/*
 * Wyspa — most między stronami a procesem głównym.
 * Strony nie mają dostępu do Node.js; mogą wywołać tylko te funkcje.
 *   window.wyspa — dla okna wyspy
 *   window.panel — dla okna ustawień
 *   window.ekran — dla ekranu muzyki (cały ekran)
 */
const { contextBridge, ipcRenderer, webUtils } = require('electron');

contextBridge.exposeInMainWorld('jezykAtola', () => ipcRenderer.sendSync('jezyk'));

const nasluch = (kanal) => (callback) => ipcRenderer.on(kanal, (_e, dane) => callback(dane));

contextBridge.exposeInMainWorld('wyspa', {
  start: () => ipcRenderer.invoke('wyspa:start'),            // ustawienia + ostatnie dane + multimedia
  naUstawienia: nasluch('wyspa:ustawienia'),
  naZmaks: nasluch('wyspa:zmaks'),
  naWidocznosc: nasluch('wyspa:widocznosc'),                 // true = pokaż (wysuń), false = schowaj
  naZwin: nasluch('wyspa:zwin'),                             // klik poza rozwiniętą wyspą
  ignorujMysz: (ignoruj) => ipcRenderer.send('wyspa:ignoruj-mysz', !!ignoruj),
  ustawRozwiniecie: (rozwinieta) => ipcRenderer.send('wyspa:rozwiniecie', !!rozwinieta),

  naDane: nasluch('wyspa:dane'),
  naPowiadomienie: nasluch('wyspa:powiadomienie'),
  naAktualizacje: nasluch('wyspa:aktualizacja'),             // { wersja } = pobrana i czeka; null = schowaj
  aktualizacja: (akcja) => ipcRenderer.send('wyspa:aktualizacja', String(akcja)),   // 'zainstaluj' | 'pozniej'
  naMedia: nasluch('wyspa:media'),
  mediaKomenda: (komenda) => ipcRenderer.send('wyspa:media-komenda', String(komenda)),
  mediaPrzewin: (sekundy, klucz) => ipcRenderer.send('wyspa:media-przewin', Number(sekundy), String(klucz)),
  naTekst: nasluch('wyspa:tekst'),                           // tekst piosenki (albo „szukam” / null)
  naPoziom: nasluch('wyspa:poziom'),                         // poziom dźwięku 0..1 dla słupków (~15 razy/s)

  // minutnik: proces główny budzi wyspę o godzinie końca (timery ukrytego okna są spowalniane)
  minutnik: (koniec) => ipcRenderer.send('wyspa:minutnik', Number(koniec)),       // 0 = zatrzymany
  naMinutnikTik: nasluch('wyspa:minutnik-tik'),
  minutnikWlasny: (minuty) => ipcRenderer.send('wyspa:minutnik-wlasny', Number(minuty)),

  // schowek na pliki
  naSchowek: nasluch('wyspa:schowek'),
  // ścieżka upuszczonego pliku (od Electrona 32 nie ma już File.path — trzeba zapytać webUtils)
  sciezkaPliku: (plik) => { try { return webUtils.getPathForFile(plik) || ''; } catch (e) { return ''; } },
  schowekDodaj: (sciezki) => ipcRenderer.send('wyspa:schowek-dodaj', Array.from(sciezki || [], String)),
  schowekUsun: (sciezka) => ipcRenderer.send('wyspa:schowek-usun', String(sciezka)),
  schowekOtworz: (sciezka) => ipcRenderer.send('wyspa:schowek-otworz', String(sciezka)),
  schowekPokaz: (sciezka) => ipcRenderer.send('wyspa:schowek-pokaz', String(sciezka)),
  schowekPrzeciagnij: (sciezka) => ipcRenderer.send('wyspa:schowek-przeciagnij', String(sciezka)),

  // klik w okładkę: ekran muzyki na cały ekran; ksztalt = skąd ma „wyrosnąć”
  otworzEkran: (ksztalt) => ipcRenderer.send('wyspa:ekran', ksztalt),
  naEkran: nasluch('wyspa:ekran-etap'),                      // 'oddaj' | 'ukryj' | 'wroc'

  // asystent SZkrO (lokalny model; tylko przy włączonym module)
  szkroObudz: () => ipcRenderer.invoke('szkro:obudz'),       // otwarto panel → start modelu w tle
  szkroWyslij: (tekst) => ipcRenderer.invoke('szkro:wyslij', String(tekst)),       // → { akcja, odpowiedz, karta? }
  szkroDecyzja: (id, tak) => ipcRenderer.invoke('szkro:decyzja', Number(id), !!tak),   // przycisk na karcie
  naSzkro: nasluch('wyspa:szkro'),                           // { typ: 'stan' | 'fragment', tekst }
  szkroMowa: (wav) => ipcRenderer.invoke('szkro:mowa', wav),  // nagranie WAV → { tekst } | { blad }
  naSzkroKlawisz: nasluch('wyspa:szkro-klawisz'),            // 'stukniecie' | 'przytrzymanie' | 'puszczenie' | 'anuluj'
  naSzkroMinutnik: nasluch('wyspa:szkro-minutnik')           // minuty
});

contextBridge.exposeInMainWorld('ekran', {
  start: () => ipcRenderer.invoke('ekran:start'),            // multimedia, tekst, głośność i kształt wyspy
  pokaz: () => ipcRenderer.invoke('ekran:pokaz'),            // strona gotowa → pokaż okno
  zamknij: () => ipcRenderer.send('ekran:zamknij'),
  naMedia: nasluch('ekran:media'),
  naOkladke: nasluch('ekran:okladka'),                       // { klucz, url } — większy obrazek z internetu
  naTekst: nasluch('ekran:tekst'),
  naGlosnosc: nasluch('ekran:glosnosc-stan'),
  glosnosc: (poziom) => ipcRenderer.send('ekran:glosnosc', Number(poziom)),
  // sterowanie i przewijanie: te same kanały co wyspa
  mediaKomenda: (komenda) => ipcRenderer.send('wyspa:media-komenda', String(komenda)),
  mediaPrzewin: (sekundy, klucz) => ipcRenderer.send('wyspa:media-przewin', Number(sekundy), String(klucz))
});

contextBridge.exposeInMainWorld('panel', {
  stan: () => ipcRenderer.invoke('panel:stan'),
  ustawJezyk: (jezyk) => ipcRenderer.send('panel:jezyk', String(jezyk)),
  naStan: nasluch('panel:stan'),
  ustawModul: (klucz, wartosc) => ipcRenderer.send('panel:modul', String(klucz), !!wartosc),
  ustawPowiadomienie: (klucz, wartosc) => ipcRenderer.send('panel:powiadomienie', String(klucz), !!wartosc),
  ustawAutostart: (wartosc) => ipcRenderer.send('panel:autostart', !!wartosc),
  ustawWyglad: (styl) => ipcRenderer.send('panel:wyglad', String(styl)),     // 'pastylka' | 'notch'
  ustawDodatek: (klucz, wartosc) => ipcRenderer.send('panel:dodatek', String(klucz), !!wartosc),
  ustawMaterial: (m) => ipcRenderer.send('panel:material', String(m)),       // 'czarny' | 'szklo'
  wrocDoStabilnej: () => ipcRenderer.invoke('beta:wroc'),                    // tylko w becie
  naBetaPostep: nasluch('beta:postep'),
  ustawAktualizacje: (wartosc) => ipcRenderer.send('panel:aktualizacje', !!wartosc),
  ustawDzwiekMinutnika: (wartosc) => ipcRenderer.send('panel:dzwiek-minutnika', !!wartosc),
  aktualizuj: (akcja) => ipcRenderer.send('panel:aktualizuj', String(akcja)),   // 'sprawdz' | 'zainstaluj'
  wyspa: (akcja) => ipcRenderer.send('panel:wyspa', String(akcja)),
  ustawSzkroKlawisz: (kod) => ipcRenderer.send('panel:szkro-klawisz', Number(kod)),   // 0 = usuń
  lapSzkroKlawisz: (trwa) => ipcRenderer.send('panel:szkro-lapanie', !!trwa),
  ustawSzkroGlos: (wartosc) => ipcRenderer.send('panel:szkro-glos', !!wartosc),
  ustawSzkroInternet: (wartosc) => ipcRenderer.send('panel:szkro-internet', !!wartosc),
  pobierzSzkro: (akcja) => ipcRenderer.send('panel:szkro-pobierz', String(akcja)),   // 'start' | 'przerwij'
  naSekcje: nasluch('panel:sekcja')
});
