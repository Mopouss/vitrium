// Speed trainer of the practice player (src/trainer.js), in Electron with the fake sound card: the ramp button opens the
// card above the player bar, the settings step and stay saved, Štart loops the song from the start at the start speed
// and after each set number of passes the engine plays one step faster (70 -> 80 -> 90 -> 100 %), then keeps looping
// at the target; Stop stops counting; the bar still fits at 1100 px; the helper finds it.
// Run: node tests/test_trainer.mjs [--shot=file.png]
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { _electron } = require('playwright');
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const appDir = path.join(root, 'app'), ud = fs.mkdtempSync(path.join(os.tmpdir(), 'vitrium-test-ud-'));
const errors = [], ok = (c, m, x) => { if (!c) errors.push(m + (x !== undefined ? ' ' + JSON.stringify(x) : '')); };
function wav(seconds, hz, rate = 44100) {
  const n = Math.round(seconds * rate), b = Buffer.alloc(44 + 4 * n);
  b.write('RIFF', 0); b.writeUInt32LE(36 + 4 * n, 4); b.write('WAVE', 8); b.write('fmt ', 12); b.writeUInt32LE(16, 16);
  b.writeUInt16LE(1, 20); b.writeUInt16LE(2, 22); b.writeUInt32LE(rate, 24); b.writeUInt32LE(4 * rate, 28); b.writeUInt16LE(4, 32); b.writeUInt16LE(16, 34);
  b.write('data', 36); b.writeUInt32LE(4 * n, 40);
  for (let i = 0; i < n; i++) { const t = i / rate, v = Math.round(0.3 * 32767 * Math.sin(2 * Math.PI * hz * t)); b.writeInt16LE(v, 44 + 4 * i); b.writeInt16LE(v, 46 + 4 * i); }
  return b;
}
const app = await _electron.launch({ executablePath: require(path.join(appDir, 'node_modules', 'electron')), args: [appDir, '--fake-audio', '--user-data-dir=' + ud] });
let page = null;
for (let i = 0; i < 200 && !page; i++) { page = app.windows().find((x) => /\?live/.test(x.url())); if (!page) await new Promise((r) => setTimeout(r, 100)); }
const perr = []; page.on('pageerror', (e) => perr.push(String(e)));
const size = (w, h) => app.evaluate(({ BrowserWindow }, [w, h]) => { const b = BrowserWindow.getAllWindows().find((x) => /\?live/.test(x.webContents.getURL())); b.setContentSize(w, h); }, [w, h]);
await page.waitForFunction(() => window.Vitrium && window.Vitrium.liveConnected(), null, { timeout: 20000 });
await page.evaluate(() => localStorage.setItem('vitrium.lang', 'sk')); await page.reload();
await page.waitForFunction(() => window.Vitrium && window.Vitrium.liveConnected(), null, { timeout: 20000 });
await page.waitForTimeout(700);
if (await page.evaluate(() => !document.querySelector('#settings').hidden)) { await page.click('#setClose'); await page.waitForTimeout(300); }
const fits = () => page.evaluate(() => { const p = document.querySelector('#player'), w = document.querySelector('.pl-wave').getBoundingClientRect().width; return { fits: p.scrollWidth <= p.clientWidth + 1, wave: Math.round(w) }; });
await size(1100, 860); await page.waitForTimeout(300);
await page.click('#playerBtn'); await page.waitForTimeout(300);
let f = await fits(); ok(f.fits && f.wave >= 120, 'the bar fits at 1100 px with the trainer button', f);
await size(1500, 900); await page.waitForTimeout(300);
await page.click('#plTrain'); await page.waitForTimeout(200);
const pop = await page.evaluate(() => { const r = document.querySelector('#trPop').getBoundingClientRect(), b = document.querySelector('#player').getBoundingClientRect(); return { shown: !document.querySelector('#trPop').hidden, above: r.bottom <= b.top, inside: r.left >= 0 && r.right <= innerWidth, status: document.querySelector('#trStatus').textContent, go: document.querySelector('#trGo').disabled }; });
ok(pop.shown && pop.above && pop.inside, 'the card opens above the bar, inside the window', pop);
ok(/Najprv otvor skladbu/.test(pop.status) && pop.go, 'without a song: says so, Štart disabled', pop);
const out = (k) => page.textContent('#tr_' + k);
ok((await out('start')) === '70 %' && (await out('step')) === '+5 %' && (await out('every')) === '2×' && (await out('target')) === '100 %', 'defaults 70 % / +5 % / 2× / 100 %');
for (let i = 0; i < 5; i++) await page.click('[aria-label="Krok +"]');
await page.click('[aria-label="Zrýchliť po −"]');
for (let i = 0; i < 9; i++) await page.click('[aria-label="Cieľ +"]'); // capped at 125
for (let i = 0; i < 5; i++) await page.click('[aria-label="Cieľ −"]');
ok((await out('step')) === '+10 %' && (await out('every')) === '1×' && (await out('target')) === '100 %', 'steps and limits', [await out('step'), await out('every'), await out('target')]);
ok(JSON.parse(await page.evaluate(() => localStorage.getItem('gitamp.trainer.v1'))).step === 10, 'settings saved');
await page.click('#powerBtn');
await page.waitForFunction(() => window.Vitrium.isRunning(), null, { timeout: 10000 });
await page.setInputFiles('#plFile', { name: 'riff.wav', mimeType: 'audio/wav', buffer: wav(1.4, 220) });
await page.waitForFunction(() => window.Vitrium.player().len > 0, null, { timeout: 10000 });
await page.waitForTimeout(300);
if (await page.evaluate(() => document.querySelector('#trPop').hidden)) await page.click('#plTrain');
await page.click('#trGo');
const seen = [], t0 = Date.now();
let st = null;
while (Date.now() - t0 < 16000) {
  st = await page.evaluate(() => { const p = window.Vitrium.player(); return { sp: Math.round(p.speed * 100), loop: p.loop, play: p.play, status: document.querySelector('#trStatus').textContent }; });
  if (seen[seen.length - 1] !== st.sp) seen.push(st.sp);
  if (/Cieľ/.test(st.status)) break;
  await page.waitForTimeout(100);
}
const took = (Date.now() - t0) / 1000;
ok(JSON.stringify(seen) === JSON.stringify([70, 80, 90, 100]), 'speeds 70 -> 80 -> 90 -> 100 %', seen);
ok(st.loop && st.play && /Cieľ 100 %/.test(st.status), 'reaches the target, keeps looping', st);
const exp = 1.4 / 0.7 + 1.4 / 0.8 + 1.4 / 0.9; // one pass at each speed below the target
ok(took > exp - 1.2 && took < exp + 2.5, `took ${took.toFixed(1)} s for three passes (about ${exp.toFixed(1)} s)`);
const eng = await page.evaluate(() => fetch('/api/player/state').then((r) => r.json()));
ok(eng.play === 1, 'the engine plays', eng);
const shot = process.argv.find((a) => a.startsWith('--shot='));
if (shot) await page.screenshot({ path: shot.slice(7) });
await page.click('#trGo'); await page.waitForTimeout(200);
ok((await page.textContent('#trGo')) === 'Štart' && !(await page.evaluate(() => document.querySelector('#plTrain').classList.contains('on'))), 'Stop: the button offers Štart again');
await page.keyboard.press('Escape'); await page.focus('#trGo').catch(() => {});
await page.evaluate(() => document.querySelector('#trGo').focus()); await page.keyboard.press('Escape'); await page.waitForTimeout(100);
ok(await page.evaluate(() => document.querySelector('#trPop').hidden), 'Esc closes the card');
await page.click('#helpBtn');
await page.fill('.hp-q', 'ako postupne zrýchľovať riff'); await page.keyboard.press('Enter'); await page.waitForTimeout(300);
ok(await page.locator('.hp-msg.last .hp-card').first().getAttribute('data-id') === 'trainer', 'helper: the trainer topic answers');
ok(!perr.length, 'page errors ' + perr.join(' | '));
await app.close();
if (errors.length) { console.log(errors.join('\n')); process.exit(1); }
console.log('ALL OK');
