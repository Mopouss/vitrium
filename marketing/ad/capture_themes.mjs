// shots for the "three looks" ad: the Electron app from the repository, fake audio, own profile, English, 2x pixels
//   node capture_themes.mjs  -> shots/themes/*.png (then python prep_themes.py)
import { createRequire } from 'module';
import fs from 'fs'; import os from 'os'; import path from 'path'; import { fileURLToPath } from 'url';
const HERE = path.dirname(fileURLToPath(import.meta.url)), REPO = path.resolve(HERE, '..', '..');
const require = createRequire(path.join(REPO, 'tests', 'test_app.mjs'));
const { _electron } = require('playwright');
const OUT = path.join(HERE, 'shots', 'themes'); fs.mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ud = fs.mkdtempSync(path.join(os.tmpdir(), 'vitrium-themes-ud-'));
const app = await _electron.launch({ executablePath: path.join(REPO, 'app', 'node_modules', 'electron', 'dist', 'electron.exe'),
  args: [path.join(REPO, 'app'), '--fake-audio', '--force-device-scale-factor=2', '--user-data-dir=' + ud] });
let win = null;
for (let i = 0; i < 150 && !win; i++) { for (const w of app.windows()) if (/\?live/.test(w.url())) win = w; if (!win) await sleep(200); }
const ready = () => win.waitForFunction(() => window.Vitrium && window.Vitrium.liveConnected(), null, { timeout: 20000 });
await ready();
await win.evaluate(() => localStorage.setItem('vitrium.lang', 'en'));
await win.reload(); await ready();
await app.evaluate(({ BrowserWindow }) => { const b = BrowserWindow.getAllWindows().find((x) => /\?live/.test(x.webContents.getURL())); b.setSize(1600, 1000); });
await sleep(1000);
const isOpen = () => win.evaluate(() => document.querySelector('#settings').classList.contains('open'));
if (await isOpen()) { await win.click('#setClose'); await sleep(500); }
await win.click('#powerBtn'); await sleep(1500);
if (await isOpen()) { await win.click('#setClose'); await sleep(500); }
await win.addStyleTag({ content: '#status { visibility: hidden !important; }' }); // the test-mode status line is not for the ad
const theme = async (t) => { await win.evaluate((t) => { const s = document.querySelector('#themeSel'); s.value = t; s.dispatchEvent(new Event('change', { bubbles: true })); }, t); await sleep(1800); };
const preset = async (p) => { await win.evaluate((p) => { window.Vitrium.selectPreset('f:' + window.Vitrium.FACTORY.findIndex((x) => x.name.startsWith(p))); window.scrollTo(0, 0); }, p); await sleep(1900); };
const shot = async (name) => { await win.evaluate(() => window.scrollTo(0, 0)); await sleep(250); await win.screenshot({ path: path.join(OUT, name + '.png') }); console.log('shot', name); };

for (const t of ['glass', 'dark', 'gothic']) { await theme(t); await preset('Metallica – Master of Puppets'); await shot('t_' + t); }
// gothic with other amps (its light follows the amp)
const AMPS = [['g1', 'John Mayer'], ['g2', 'AC/DC – Back in Black'], ['g3', 'Meshuggah'], ['g4', 'Blade and Bath – Rotten']];
for (const [n, p] of AMPS) { await preset(p); await shot(n); }
// glass with the same amps, for the "before" of the switch
await theme('glass');
for (const [n, p] of AMPS) { await preset(p); await shot('s' + n.slice(1)); }
// the Look setting itself (only the App part of Settings: no paths of this PC)
for (const t of ['glass', 'gothic']) {
  await theme(t);
  await win.click('#setBtn'); await sleep(700);
  await win.evaluate(() => document.querySelector('#themeSel').scrollIntoView({ block: 'center' })); await sleep(400);
  const box = await win.evaluate(() => { const r = document.querySelector('#themeSel').closest('section').getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height }; });
  await win.screenshot({ path: path.join(OUT, 'look_' + t + '.png'), clip: box }); console.log('shot look_' + t);
  await win.click('#setClose'); await sleep(500);
}
await app.close();
