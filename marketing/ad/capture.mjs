// real screenshots of the packaged Vitrium app for the ad (fake audio, temporary profile, English, 2x pixels)
import { createRequire } from 'module';
import fs from 'fs'; import os from 'os'; import path from 'path';
const REPO = new URL('../../', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'); // gitarovy_amp/
const require = createRequire(REPO + 'tests/test_app.mjs');
const { _electron } = require('playwright');
const OUT = path.resolve(process.argv[2]); fs.mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ud = fs.mkdtempSync(path.join(os.tmpdir(), 'vitrium-ad-ud-'));
const app = await _electron.launch({ executablePath: REPO + 'app/dist/win-unpacked/Vitrium.exe', args: ['--fake-audio', '--force-device-scale-factor=2', '--user-data-dir=' + ud] });
let win = null;
for (let i = 0; i < 100 && !win; i++) { for (const w of app.windows()) if (/\?live/.test(w.url())) win = w; if (!win) await sleep(200); }
const ready = () => win.waitForFunction(() => window.Vitrium && window.Vitrium.liveConnected(), null, { timeout: 20000 });
await ready();
await win.evaluate(() => localStorage.setItem('vitrium.lang', 'en'));
await win.reload(); await ready();
await app.evaluate(({ BrowserWindow }) => { const b = BrowserWindow.getAllWindows().find((x) => /\?live/.test(x.webContents.getURL())); b.setSize(1600, 1000); });
await sleep(1200);
const closeSettings = async () => { if (await win.evaluate(() => !document.querySelector('#settings').hidden)) { await win.click('#setClose'); await sleep(500); } };
await closeSettings();
await win.click('#powerBtn');
await win.waitForFunction(() => window.Vitrium.isRunning(), null, { timeout: 15000 }).catch(() => console.log('power did not start'));
await sleep(1500); await closeSettings();
await win.addStyleTag({ content: '#status { visibility: hidden !important; }' }); // the test-mode status line is not for the ad
const top = () => win.evaluate(() => window.scrollTo(0, 0));
const shot = async (name, clip) => { await win.screenshot({ path: path.join(OUT, name + '.png'), ...(clip ? { clip } : {}) }); console.log('shot', name); };
const box = (sel) => win.locator(sel).first().boundingBox();
// presets: same riff, five sounds (the room tint follows the amp)
const pick = async (start) => { await win.evaluate((s) => window.Vitrium.selectPreset('f:' + window.Vitrium.FACTORY.findIndex((p) => p.name.startsWith(s))), start); await sleep(900); await top(); await sleep(300); };
const P = [['p1', 'John Mayer'], ['p2', 'AC/DC – Back in Black'], ['p3', 'Metallica – Master of Puppets'], ['p4', 'Meshuggah'], ['p5', 'Blade and Bath – Rotten']];
for (const [n, s] of P) { await pick(s); await shot(n); }
// amp close-up material and cabinet
await pick('Metallica – Master of Puppets');
await win.evaluate(() => document.querySelector('.cab, #cab, [class*="cab"]') && 0);
await shot('full', null).catch(() => {});
await win.screenshot({ path: path.join(OUT, 'fullpage.png'), fullPage: true }); console.log('shot fullpage');
// recording look (button state only: no file is written)
await win.evaluate(() => { const b = document.querySelector('#recBtn'); b.classList.add('on'); b.setAttribute('aria-pressed', 'true'); b.disabled = false; document.querySelector('#recTxt').textContent = '0:12'; });
await top(); await sleep(200); await shot('rec');
await win.evaluate(() => { const b = document.querySelector('#recBtn'); b.classList.remove('on'); document.querySelector('#recTxt').textContent = 'Record'; });
// noise reduction in Settings
await win.click('#setBtn'); await sleep(600);
await win.evaluate(() => { const r = document.querySelector('#nrLvl'); r.value = '8'; r.dispatchEvent(new Event('input', { bubbles: true })); r.scrollIntoView({ block: 'center' }); });
await sleep(400);
await shot('nr', await box('#settings'));
await closeSettings();
// tone match with a real result: the "recording" = our own sound through a known EQ
{
  const { loadDsp } = await import(new URL('../../tests/node_dsp.mjs', import.meta.url).href);
  const { Biquad } = loadDsp(['dsp_common.js'], {}, ['Biquad']);
  await win.evaluate(() => document.querySelector('.p-eq .tm-btn').scrollIntoView({ block: 'center' }));
  await win.click('.p-eq .tm-btn'); await sleep(500);
  const cap = await win.evaluate(async () => { const c = await window.Vitrium.captureOutput(4); return { fs: c.fs, x: Array.from(c.x) }; });
  const target = [5, -2, -4, 2, 4, 3, -5], fl = [100, 200, 400, 800, 1600, 3200, 6400].map((f, b) => { const q = new Biquad(); q.set('peak', cap.fs, f, 1.1, target[b]); return q; });
  const one = cap.x; cap.x = []; for (let k = 0; k < 6; k++) for (const v of one) cap.x.push(v); // a ~24 s 'song'
  const n = cap.x.length, w = Buffer.alloc(44 + n * 4);
  w.write('RIFF', 0); w.writeUInt32LE(36 + n * 4, 4); w.write('WAVE', 8); w.write('fmt ', 12); w.writeUInt32LE(16, 16); w.writeUInt16LE(3, 20); w.writeUInt16LE(1, 22);
  w.writeUInt32LE(cap.fs, 24); w.writeUInt32LE(cap.fs * 4, 28); w.writeUInt16LE(4, 32); w.writeUInt16LE(32, 34); w.write('data', 36); w.writeUInt32LE(n * 4, 40);
  for (let i = 0; i < n; i++) { let v = cap.x[i]; for (const q of fl) v = q.run(v); w.writeFloatLE(v * 0.7, 44 + 4 * i); }
  const ref = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'vitrium-ad-')), 'Master of Puppets.wav'); fs.writeFileSync(ref, w);
  await win.setInputFiles('#tmFile', ref); await sleep(1500);
  await win.evaluate((x) => window.Vitrium.toneMatchMine(x, 48000), one);
  await win.evaluate(() => { const r = document.querySelector('#tmStrength'); r.value = '100'; r.dispatchEvent(new Event('input')); document.querySelector('.tm-more').open = true; });
  await sleep(600);
  await shot('tm', await box('#tmDlg'));
  await win.evaluate(() => document.querySelector('#tmStep3').scrollIntoView({ block: 'center' })); await sleep(300);
  await shot('tm3', await box('#tmDlg'));
}
await app.close();
