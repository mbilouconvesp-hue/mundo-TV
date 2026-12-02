// TV Mundo para PC (Electron)
// Ao contrário de um browser, a app pode desligar as restrições CORS e enviar os
// cabeçalhos Referer/User-Agent que alguns canais exigem.
const { app, BrowserWindow, ipcMain, session, shell, Menu } = require('electron');
const path = require('path');
const fs = require('fs');

const CHROME_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36';

// Cabeçalhos da emissão que está a tocar (definidos pelo leitor)
let streamHeaders = { referrer: null, userAgent: null };

const cacheFile = () => path.join(app.getPath('userData'), 'canais_cache.json');

function createWindow() {
  const win = new BrowserWindow({
    width: 1400,
    height: 860,
    minWidth: 900,
    minHeight: 560,
    backgroundColor: '#101418',
    title: 'TV Mundo',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      webSecurity: false, // permite ler emissões sem cabeçalhos CORS e em HTTP
    },
  });
  Menu.setApplicationMenu(null);
  win.loadFile('index.html');

  // Links externos (site oficial do canal) abrem no browser normal
  win.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url);
    return { action: 'deny' };
  });
}

app.whenReady().then(() => {
  const ses = session.defaultSession;
  ses.setUserAgent(CHROME_UA);

  ses.webRequest.onBeforeSendHeaders({ urls: ['http://*/*', 'https://*/*'] }, (details, callback) => {
    const h = details.requestHeaders;
    const isData = /iptv-org\.github\.io|flagcdn\.com/.test(details.url);
    if (!isData && (details.resourceType === 'xhr' || details.resourceType === 'media' || details.resourceType === 'other')) {
      if (streamHeaders.referrer) {
        h['Referer'] = streamHeaders.referrer;
        try {
          const u = new URL(streamHeaders.referrer);
          h['Origin'] = `${u.protocol}//${u.host}`;
        } catch (_) {}
      }
      if (streamHeaders.userAgent) h['User-Agent'] = streamHeaders.userAgent;
    }
    callback({ requestHeaders: h });
  });

  ipcMain.handle('set-stream-headers', (_e, headers) => {
    streamHeaders = { referrer: headers?.referrer || null, userAgent: headers?.userAgent || null };
  });
  ipcMain.handle('read-cache', () => {
    try {
      return JSON.parse(fs.readFileSync(cacheFile(), 'utf8'));
    } catch (_) {
      return null;
    }
  });
  ipcMain.handle('write-cache', (_e, data) => {
    try {
      fs.writeFileSync(cacheFile(), JSON.stringify(data));
      return true;
    } catch (_) {
      return false;
    }
  });
  ipcMain.handle('open-external', (_e, url) => shell.openExternal(url));

  createWindow();
});

app.on('window-all-closed', () => app.quit());
