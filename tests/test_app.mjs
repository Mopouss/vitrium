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
const app = await _electron.launch(exe ? { executablePath: exe, args: ['--fake-audio'] }
  : { executablePath: require(path.join(appDir, 'node_modules', 'electron')), args: [appDir, '--fake-audio'] });
try {
  const win = await app.firstWindow();
  await win.waitForFunction(() => window.Vitrium && window.Vitrium.liveConnected(), null, { timeout: 20000 });
  const title = await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].getTitle());
  const info = await win.evaluate(() => ({ live: window.Vitrium.isLive(), app: window.Vitrium.isApp(), url: location.href, tag: !!document.querySelector('.livetag') }));
  const bar = await win.evaluate(() => { const t = document.querySelector('.titlebar'); return t && getComputedStyle(t).display !== 'none'; });
  check('own window "Vitrium" with the control panel in app mode and a glass title bar', title === 'Vitrium' && info.live && info.app && info.tag && bar, `${title} • ${info.url}`);
  await win.click('#powerBtn');
  await win.waitForFunction(() => window.Vitrium.isRunning() && window.Vitrium.liveInfo(), null, { timeout: 10000 });
  await sleep(2500);
  const st = await win.evaluate(() => ({ stats: window.Vitrium.liveStats(), irLoads: window.Vitrium.irLoads(), m: window.Vitrium.meters(), lat: document.querySelector('#latency').textContent }));
  check('POWER ON plays sound through the built-in engine', st.stats && st.stats.outPk > 0.01 && st.irLoads > 0, st.stats && `out peak ${st.stats.outPk.toFixed(3)}, cpu ${st.stats.cpu.toFixed(1)} %, ${st.lat}`);
  const nav = await win.evaluate(() => { try { window.open('https://example.com'); } catch (e) { /* ignore */ } return window.length; });
  const wins = await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().length);
  check('the window cannot open other web pages', wins === 1, `windows ${wins}, frames ${nav}`);
  fs.mkdirSync(outDir, { recursive: true });
  await win.screenshot({ path: path.join(outDir, exe ? 'vitrium_exe.png' : 'vitrium_app.png') });
  await win.click('#powerBtn');
  await win.waitForFunction(() => !window.Vitrium.isRunning(), null, { timeout: 5000 });
  check('POWER OFF stops the sound', true);
} catch (e) {
  check('app run', false, e.message);
} finally {
  await app.close();
}
console.log(fails ? `${fails} app check(s) FAILED` : 'all app checks passed');
process.exit(fails ? 1 : 0);
