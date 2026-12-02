const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('tv', {
  setStreamHeaders: (headers) => ipcRenderer.invoke('set-stream-headers', headers),
  readCache: () => ipcRenderer.invoke('read-cache'),
  writeCache: (data) => ipcRenderer.invoke('write-cache', data),
  openExternal: (url) => ipcRenderer.invoke('open-external', url),
});
