// ===================== Vitrium desktop app (Electron) =====================
// Vitrium.exe: starts the low-latency sound engine (live/engine.mjs: ASIO / WASAPI) inside this program
// and shows the Vitrium control panel in its own window – no browser needed.
//   Vitrium.exe [--fake-audio]   (--fake-audio: no sound card, a synthetic guitar – for tests)
import { app, BrowserWindow, Menu, dialog, screen, powerSaveBlocker, powerMonitor } from 'electron';
import path from 'path';
import { fileURLToPath, pathToFileURL } from 'url';
import { createRequire } from 'module';

const here = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const FAKE = process.argv.includes('--fake-audio');
// packaged: resources/app.asar/main.mjs next to resources/live/*.mjs and resources/Vitrium.html;
// in the repository the same files sit at app/main.mjs, live/*.mjs and Vitrium.html
const root = app.isPackaged ? process.resourcesPath : path.resolve(here, '..');

let win = null, engine = null, awakeId = -1;
// while you play, Windows must not go to sleep or turn the screen off (sleep stops the sound card)
function keepAwake(on) {
  if (on && awakeId < 0) awakeId = powerSaveBlocker.start('prevent-display-sleep');
  else if (!on && awakeId >= 0) { powerSaveBlocker.stop(awakeId); awakeId = -1; }
}

async function start() {
  Menu.setApplicationMenu(null);
  const { startEngine } = await import(pathToFileURL(path.join(root, 'live', 'engine.mjs')).href);
  const audify = FAKE ? null : require('audify');
  // Vitrium Direct (own WASAPI exclusive backend): koffi's native part lives outside the asar archive
  let koffi = null, koffiPath = null;
  if (!FAKE) { try { koffiPath = require.resolve('koffi').replace(/app\.asar([\\/])/, 'app.asar.unpacked$1'); koffi = require(koffiPath); } catch (e) { koffi = null; } }
  engine = await startEngine({ port: 8737, fake: FAKE, audify, htmlPath: path.join(root, 'Vitrium.html'), onActive: keepAwake, koffi, koffiPath });
  // if the PC slept anyway (lid closed, power button): open the sound card again right away
  powerMonitor.on('resume', () => setTimeout(() => engine && engine.recover && engine.recover(), 1500));
  const wa = screen.getPrimaryDisplay().workAreaSize;
  win = new BrowserWindow({
    width: Math.min(1500, Math.round(wa.width * 0.94)), height: Math.min(1000, Math.round(wa.height * 0.94)), minWidth: 900, minHeight: 600,
    title: 'Vitrium', backgroundColor: '#07080b', show: false, icon: path.join(here, 'icon.png'),
    // no system title bar: the page draws a glass one, Windows draws only its min/max/close buttons over it
    titleBarStyle: 'hidden', titleBarOverlay: { color: '#00000000', symbolColor: '#e9e9ef', height: 38 },
    webPreferences: { contextIsolation: true, sandbox: true, nodeIntegration: false, spellcheck: false },
  });
  win.on('page-title-updated', (e) => e.preventDefault());
  // the window only ever shows Vitrium's own page
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (e, url) => { if (!url.startsWith(engine.origin + '/')) e.preventDefault(); });
  win.webContents.on('before-input-event', (e, input) => {
    if (input.type === 'keyDown' && input.key === 'F11') { win.setFullScreen(!win.isFullScreen()); e.preventDefault(); }
  });
  win.once('ready-to-show', () => win.show());
  win.on('closed', () => { win = null; });
  await win.loadURL(engine.url + '&app');
}

if (!app.requestSingleInstanceLock()) app.quit(); // Vitrium is already open: that window gets focused
else {
  app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });
  app.whenReady().then(start).catch((e) => {
    dialog.showErrorBox('Vitrium', 'Vitrium could not start / Vitrium sa nepodarilo spustiť:\n\n' + (e && e.message ? e.message : String(e)));
    app.quit();
  });
  app.on('window-all-closed', () => { if (engine) engine.close(); app.quit(); });
}
