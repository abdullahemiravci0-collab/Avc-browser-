const { app, BrowserWindow, WebContentsView, ipcMain } = require('electron');
const path = require('path');

let mainWindow;
let activeView = null;
const views = new Map(); // sekme id -> view
let activeTabId = null;
let tabCounter = 0;

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1200,
    height: 800,
    backgroundColor: '#121212',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  mainWindow.loadFile('index.html');

  mainWindow.webContents.on('did-finish-load', () => {
    // Arayüz hazır, ilk sekmeyi aç
    createNewTab('https://www.bing.com');
  });

  mainWindow.on('resize', () => {
    if (activeView) {
      const b = mainWindow.getContentBounds();
      activeView.setBounds({ x: 0, y: 120, width: b.width, height: b.height - 120 });
    }
  });
}

function createNewTab(url = 'https://www.bing.com') {
  const id = ++tabCounter;
  const view = new WebContentsView({
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  mainWindow.contentView.addChildView(view);
  view.setBounds({ x: 0, y: 120, width: mainWindow.getContentBounds().width, height: mainWindow.getContentBounds().height - 120 });
  view.webContents.loadURL(url);

  views.set(id, view);

  // Sekme başlığı güncellendi
  view.webContents.on('page-title-updated', (e, title) => {
    mainWindow.webContents.send('tab-updated', { id, title, url: view.webContents.getURL() });
  });

  // URL değişti
  view.webContents.on('did-navigate', (e, url) => {
    mainWindow.webContents.send('tab-updated', { id, title: view.webContents.getTitle(), url });
  });

  switchTab(id);
  mainWindow.webContents.send('tab-created', { id, title: 'Yeni Sekme', url });
  return id;
}

function switchTab(id) {
  if (!views.has(id)) return;
  if (activeView) {
    mainWindow.contentView.removeChildView(activeView);
  }
  activeView = views.get(id);
  activeTabId = id;
  mainWindow.contentView.addChildView(activeView);
  const b = mainWindow.getContentBounds();
  activeView.setBounds({ x: 0, y: 120, width: b.width, height: b.height - 120 });
}

function closeTab(id) {
  if (!views.has(id)) return;
  const v = views.get(id);
  mainWindow.contentView.removeChildView(v);
  v.webContents.close();
  views.delete(id);
  if (activeTabId === id) {
    const first = views.keys().next().value;
    if (first) switchTab(first);
    else activeView = null;
  }
}

/* IPC olayları */
ipcMain.on('navigate', (e, url) => {
  if (activeView) {
    activeView.webContents.loadURL(url);
  } else {
    createNewTab(url);
  }
});

ipcMain.on('new-tab', (e, url) => {
  createNewTab(url || 'https://www.bing.com');
});

ipcMain.on('switch-tab', (e, id) => switchTab(id));
ipcMain.on('close-tab', (e, id) => closeTab(id));

ipcMain.on('go-back', () => {
  if (activeView && activeView.webContents.canGoBack()) activeView.webContents.goBack();
});
ipcMain.on('go-forward', () => {
  if (activeView && activeView.webContents.canGoForward()) activeView.webContents.goForward();
});
ipcMain.on('reload', () => {
  if (activeView) activeView.webContents.reload();
});

/* 🟨 "Premium" reklam engelleyici — reklamları filtrele */
// (Şaka değil, gerçekten çalışır!)
const adBlockList = [
  'doubleclick.net', 'googlesyndication.com', 'google-analytics.com',
  'adservice.google.com', 'ads.yahoo.com', 'adnxs.com',
  'facebook.com/tr', 'amazon-adsystem.com'
];
app.on('web-contents-created', (e, contents) => {
  contents.session.webRequest.onBeforeRequest({ urls: ['*://*/*'] }, (details, cb) => {
    const block = adBlockList.some(d => details.url.includes(d));
    cb({ cancel: block });
  });
});

app.whenReady().then(createWindow);

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
