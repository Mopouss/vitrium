// Checks the Vitrium desktop app (Electron) with the test sound card.
// run: node tests/test_app.mjs [screenshot_dir] [--exe path\to\Vitrium.exe]
//   without --exe the app is started from the source (app/ folder with its node_modules)
import path from 'path';
import fs from 'fs';
import { createRequire } from 'module';
import { fileURLToPath } from 'url';
const require = createRequire(import.meta.url);
const { _electron } = require('playwright');
const here = path.dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const exeIdx = args.indexOf('--exe');
const exe = exeIdx >= 0 ? path.resolve(args[exeIdx + 1]) : null;
const outDir = args.find((a, i) => !a.startsWith('--') && (exeIdx < 0 || i !== exeIdx + 1)) || path.resolve(here, 'out');
let fails = 0;
const check = (name, ok, info) => { console.log((ok ? 'OK  ' : 'FAIL') + ' ' + name + (info ? '  (' + info + ')' : '')); if (!ok) fails++; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const appDir = path.resolve(here, '..', 'app');
// the first window is the splash screen; the control panel is the one showing ?live
const mainWindow = async (app) => { for (let i = 0; i < 200; i++) { const w = app.windows().find((x) => /\?live/.test(x.url())); if (w) return w; await new Promise((r) => setTimeout(r, 100)); } throw new Error('main window did not open'); };
// a packaged build must contain every engine file the engine imports (or it fails to start)
if (exe) {
  const live = path.join(path.dirname(exe), 'resources', 'live'), packed = fs.existsSync(live) ? fs.readdirSync(live) : [];
  const missing = [];
  for (const f of packed.filter((x) => x.endsWith('.mjs'))) for (const m of fs.readFileSync(path.join(live, f), 'utf8').matchAll(/(?:import\s*\(|from\s*|new URL\()\s*'\.\/([^']+)'/g)) if (!packed.includes(m[1])) missing.push(`${f} -> ${m[1]}`);
  check('packaged engine has all its files', packed.length > 0 && missing.length === 0, missing.join(', ') || packed.join(', '));
}
// its own temporary profile: never touches your settings and works while your Vitrium is open
const ud = fs.mkdtempSync(path.join((await import('os')).tmpdir(), 'vitrium-test-ud-'));
const app = await _electron.launch(exe ? { executablePath: exe, args: ['--fake-audio', '--user-data-dir=' + ud] }
  : { executablePath: require(path.join(appDir, 'node_modules', 'electron')), args: [appDir, '--fake-audio', '--user-data-dir=' + ud] });
try {
  const win = await mainWindow(app);
  await win.waitForFunction(() => window.Vitrium && window.Vitrium.liveConnected(), null, { timeout: 20000 });
  await new Promise((r) => setTimeout(r, 700)); // a first start opens the settings: close them
  if (await win.evaluate(() => !document.querySelector('#settings').hidden)) { await win.click('#setClose'); await win.waitForFunction(() => document.querySelector('#settings').hidden); }
  const title = await app.evaluate(({ BrowserWindow }) => { const w = BrowserWindow.getAllWindows().find((x) => /\?live/.test(x.webContents.getURL())); return w ? w.getTitle() : ''; });
  const info = await win.evaluate(() => ({ live: window.Vitrium.isLive(), app: window.Vitrium.isApp(), url: location.href, tag: !!document.querySelector('.livetag') }));
  const bar = await win.evaluate(() => { const t = document.querySelector('.titlebar'); return t && getComputedStyle(t).display !== 'none'; });
  check('own window "Vitrium" with the control panel in app mode and a glass title bar', title === 'Vitrium' && info.live && info.app && info.tag && bar, `${title} • ${info.url}`);
  await win.click('#powerBtn');
  await win.waitForFunction(() => window.Vitrium.isRunning() && window.Vitrium.liveInfo(), null, { timeout: 10000 });
  await sleep(2500);
  const st = await win.evaluate(() => ({ stats: window.Vitrium.liveStats(), irLoads: window.Vitrium.irLoads(), m: window.Vitrium.meters(), lat: document.querySelector('#latency').textContent }));
  check('Power on plays sound through the built-in engine', st.stats && st.stats.outPk > 0.01 && st.irLoads > 0, st.stats && `out peak ${st.stats.outPk.toFixed(3)}, cpu ${st.stats.cpu.toFixed(1)} %, ${st.lat}`);
  const nav = await win.evaluate(() => { try { window.open('https://example.com'); } catch (e) { /* ignore */ } return window.length; });
  await new Promise((r) => setTimeout(r, 600)); // the splash has faded out by now
  const wins = await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().length);
  check('the window cannot open other web pages', wins === 1, `windows ${wins}, frames ${nav}`);
  fs.mkdirSync(outDir, { recursive: true });
  await win.screenshot({ path: path.join(outDir, exe ? 'vitrium_exe.png' : 'vitrium_app.png') });
  await win.click('#powerBtn');
  await win.waitForFunction(() => !window.Vitrium.isRunning(), null, { timeout: 5000 });
  check('Power off stops the sound', true);
} catch (e) {
  check('app run', false, e.message);
} finally {
  await app.close();
}
console.log(fails ? `${fails} app check(s) FAILED` : 'all app checks passed');
process.exit(fails ? 1 : 0);
