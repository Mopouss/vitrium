// ===================== Vitrium desktop app (Electron) =====================
// Vitrium.exe: starts the low-latency sound engine (live/engine.mjs: ASIO / WASAPI) inside this program
// and shows the Vitrium control panel in its own window – no browser needed.
//   Vitrium.exe [--fake-audio]   (--fake-audio: no sound card, a synthetic guitar – for tests)
import { app, BrowserWindow, Menu, dialog, screen, powerSaveBlocker, powerMonitor, shell } from 'electron';
import path from 'path';
import fs from 'fs';
import { fileURLToPath, pathToFileURL } from 'url';
import { createRequire } from 'module';
import { spawn } from 'child_process';

const here = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const FAKE = process.argv.includes('--fake-audio');
// packaged: resources/app.asar/main.mjs next to resources/live/*.mjs and resources/Vitrium.html;
// in the repository the same files sit at app/main.mjs, live/*.mjs and Vitrium.html
const root = app.isPackaged ? process.resourcesPath : path.resolve(here, '..');
// updates without the installer (live/updater.mjs): newer Vitrium.html + live/*.mjs saved under <user data>/updates,
// used only if their signature (public key: app/update-key.pem) and hashes are right. In the repository (npm start)
// the files of the repository are always used; tests can give their own key and "GitHub" with --fake-audio.
const argVal = (k) => { const a = process.argv.find((x) => x.startsWith(k + '=')); return a ? a.slice(k.length + 1) : null; };
const TEST_KEY = FAKE ? argVal('--update-key') : null, TEST_API = FAKE ? argVal('--update-api') : null;
function updatePubKey() {
  if (!app.isPackaged && !TEST_KEY) return null;
  try { return fs.readFileSync(TEST_KEY || path.join(here, 'update-key.pem'), 'utf8'); } catch (e) { return null; }
}

let win = null, engine = null, awakeId = -1;
const ICON = path.join(here, process.platform === 'win32' ? 'icon.ico' : 'icon.png');
const LANG_FILE = () => path.join(app.getPath('userData'), 'language.txt');
// the language the user chose last time (English until they switch to Slovak)
const LANG_OK = ['sk', 'en', 'cs', 'de', 'es', 'pl', 'pt'];
// until the user picks a language, Windows' own (its first one Vitrium speaks); the test mode (--fake-audio) keeps English
const sysLang = () => {
  if (FAKE) return 'en';
  try { for (const t of app.getPreferredSystemLanguages().concat(app.getLocale())) { const l = String(t).slice(0, 2).toLowerCase(); if (LANG_OK.includes(l)) return l; } } catch (e) { /* none known */ }
  return 'en';
};
const savedLang = () => { try { const l = fs.readFileSync(LANG_FILE(), 'utf8').trim(); return LANG_OK.includes(l) ? l : sysLang(); } catch (e) { return sysLang(); } };
// while you play, Windows must not go to sleep or turn the screen off (sleep stops the sound card)
function keepAwake(on) {
  if (on && awakeId < 0) awakeId = powerSaveBlocker.start('prevent-display-sleep');
  else if (!on && awakeId >= 0) { powerSaveBlocker.stop(awakeId); awakeId = -1; }
}

// a small window right away, so starting is visible (the engine and the page need a moment)
let splash = null, splashT = 0;
const SPLASH_MIN_MS = 1900; // long enough to see the V pour in and the drop land
function showSplash() {
  splashT = Date.now();
  splash = new BrowserWindow({ width: 420, height: 420, frame: false, resizable: false, movable: true, show: false, center: true,
    transparent: true, backgroundColor: '#00000000', hasShadow: false, icon: ICON, skipTaskbar: false, title: 'Vitrium',
    webPreferences: { contextIsolation: true, sandbox: true, nodeIntegration: false } });
  splash.once('ready-to-show', () => splash && splash.show());
  splash.on('closed', () => { splash = null; });
  splash.loadFile(path.join(here, 'splash.html'), { query: { lang: savedLang() === 'sk' ? 'sk' : 'en' } }).catch(() => {});
}
// the main window fades in over the splash (after the intro has played), then the splash goes away
function revealMain() {
  const wait = splash && !splash.isDestroyed() ? Math.max(0, splashT + SPLASH_MIN_MS - Date.now()) : 0;
  if (wait > 0) { setTimeout(revealMain, wait); return; }
  if (!win) return;
  win.setOpacity(0); win.show(); win.focus();
  let o = 0;
  const t = setInterval(() => {
    o = Math.min(1, o + 0.12);
    if (win && !win.isDestroyed()) win.setOpacity(o);
    if (o >= 1) { clearInterval(t); if (splash && !splash.isDestroyed()) splash.close(); }
  }, 16);
}

async function start() {
  Menu.setApplicationMenu(null);
  showSplash();
  const appVer = app.getVersion(), pub = updatePubKey(), updDir = path.join(app.getPath('userData'), 'updates');
  let picked = null;
  if (pub) { try { const { pickUpdate } = await import(pathToFileURL(path.join(root, 'live', 'updater.mjs')).href); picked = pickUpdate(updDir, pub, appVer, appVer); } catch (e) { picked = null; } }
  let runRoot = picked ? picked.root : root, startEngine;
  try { ({ startEngine } = await import(pathToFileURL(path.join(runRoot, 'live', 'engine.mjs')).href)); } catch (e) {
    if (!picked) throw e;
    // the update's engine does not load: forget it and run the installed one
    try { fs.renameSync(path.join(updDir, 'current.json'), path.join(updDir, 'current.bad.json')); } catch (e2) { /* ignore */ }
    picked = null; runRoot = root;
    ({ startEngine } = await import(pathToFileURL(path.join(root, 'live', 'engine.mjs')).href));
  }
  if (pub) setTimeout(() => cleanUpdates(updDir, picked && picked.version), 20000);
  const audify = FAKE ? null : require('audify');
  // Vitrium Direct (own WASAPI exclusive backend): koffi's native part lives outside the asar archive
  let koffi = null, koffiPath = null;
  if (!FAKE) { try { koffiPath = require.resolve('koffi').replace(/app\.asar([\\/])/, 'app.asar.unpacked$1'); koffi = require(koffiPath); } catch (e) { koffi = null; } }
  engine = await startEngine({ port: 8737, fake: FAKE, audify, htmlPath: path.join(runRoot, 'Vitrium.html'), onActive: keepAwake, koffi, koffiPath,
    lang: savedLang(), // so the first studio project gets its names in the user's language before the page reports it
    // tests (--fake-audio) keep their recordings and studio projects in their own temporary profile and open no folders
    recordDir: FAKE ? path.join(app.getPath('userData'), 'Music') : path.join(app.getPath('music'), 'Vitrium'),
    reveal: FAKE ? () => {} : (p) => (p.endsWith('.wav') ? shell.showItemInFolder(p) : shell.openPath(p)),
    update: pub ? { dir: updDir, shell: appVer, current: picked ? picked.version : appVer, pubPem: pub, api: TEST_API || undefined, restart, runInstaller } : undefined,
    // a tab as PDF: printed by a hidden window that runs no scripts
    pdf: async (html, file) => {
      const w = new BrowserWindow({ show: false, width: 800, height: 1100, webPreferences: { javascript: false, sandbox: true, contextIsolation: true, nodeIntegration: false } });
      try {
        await w.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(html));
        fs.writeFileSync(file, await w.webContents.printToPDF({ pageSize: 'A4', printBackground: true, margins: { top: 0.5, bottom: 0.5, left: 0.55, right: 0.55 } }));
      } finally { w.destroy(); }
    },
    openExternal: (u) => shell.openExternal(u), onLang: (l) => { try { fs.writeFileSync(LANG_FILE(), l); } catch (e) { /* ignore */ } } });
  // if the PC slept anyway (lid closed, power button): open the sound card again right away
  powerMonitor.on('resume', () => setTimeout(() => engine && engine.recover && engine.recover(), 1500));
  const wa = screen.getPrimaryDisplay().workAreaSize;
  win = new BrowserWindow({
    width: Math.min(1500, Math.round(wa.width * 0.94)), height: Math.min(1000, Math.round(wa.height * 0.94)), minWidth: 900, minHeight: 600,
    title: 'Vitrium', backgroundColor: '#07080b', show: false, icon: ICON,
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
  win.once('ready-to-show', revealMain);
  win.on('closed', () => { win = null; });
  await win.loadURL(engine.url + '&app&sys=' + savedLang()); // sys: the language the page starts in when none is chosen yet
}

// after an update: start again with the same arguments (the sound card is let go first)
function restart() { try { if (engine) engine.close(); } catch (e) { /* ignore */ } app.relaunch(); app.exit(0); }
// a new whole program (checked by live/updater.mjs): run its installer silently and quit; the installer replaces
// the old Vitrium, keeps the settings and opens the new one (/S = no wizard, --force-run = open Vitrium afterwards)
function runInstaller(file) {
  try { if (engine) engine.close(); } catch (e) { /* ignore */ }
  if (FAKE) { try { fs.writeFileSync(path.join(app.getPath('userData'), 'installer-run.json'), JSON.stringify({ file, args: ['/S', '--updated', '--force-run'] })); } catch (e) { /* ignore */ } app.exit(0); return; }
  spawn(file, ['/S', '--updated', '--force-run'], { detached: true, stdio: 'ignore' }).unref();
  app.exit(0);
}
// old update folders: everything except the one in use (and current.json, the downloaded installer)
function cleanUpdates(dir, keep) {
  try {
    for (const n of fs.readdirSync(dir)) {
      if (n === keep || n === 'current.json' || n === 'current.bad.json' || n === 'setup') continue;
      if (/^\d+\.\d+\.\d+(\.tmp-\d+)?$/.test(n)) fs.rmSync(path.join(dir, n), { recursive: true, force: true });
    }
  } catch (e) { /* no updates folder yet */ }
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
