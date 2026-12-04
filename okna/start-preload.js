// Most dla konfiguratora pierwszego uruchomienia — tylko te funkcje (window.start).
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('jezykAtola', () => ipcRenderer.sendSync('jezyk'));
contextBridge.exposeInMainWorld('start', {
  jezyk: (jezyk) => ipcRenderer.send('start:jezyk', String(jezyk)),
  stan: () => ipcRenderer.invoke('start:stan'),
  styl: (styl) => ipcRenderer.invoke('start:styl', String(styl)),
  modul: (klucz, wartosc) => ipcRenderer.invoke('start:modul', String(klucz), !!wartosc),
  wlaczSzkro: () => ipcRenderer.invoke('start:szkro'),
  pobierz: () => ipcRenderer.invoke('start:pobierz'),
  naZmiane: (funkcja) => ipcRenderer.on('start:zmiana', (_e, stan) => funkcja(stan)),
  internet: (wartosc) => ipcRenderer.invoke('start:internet', !!wartosc),
  zakoncz: (zacznij) => ipcRenderer.invoke('start:zakoncz', !!zacznij)
});
