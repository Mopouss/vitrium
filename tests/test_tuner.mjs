// The tuner modes (src/tuner.js): all strings at once (polyTune) on synthesized strums – detuned strings, a string
// left out, other tunings, 44.1 kHz, a strum fading out – then the tuner in the app (Electron, the fake sound card
// plucks an A2): needle, strobe and all strings, A4 reference, the tuner box keeps its size in every mode, English texts.
// Run: node tests/test_tuner.mjs [screenshot dir]
import { createRequire } from 'module';
import path from 'path';
import fs from 'fs';
import os from 'os';
import { fileURLToPath } from 'url';
const require = createRequire(import.meta.url);
const { _electron } = require('playwright');
const here = path.dirname(fileURLToPath(import.meta.url));
const shots = process.argv[2] || path.join(here, 'out');
fs.mkdirSync(shots, { recursive: true });
let fails = 0;
const ok = (cond, what, extra) => { console.log((cond ? 'ok   ' : 'FAIL ') + what + (extra !== undefined ? '  ' + JSON.stringify(extra) : '')); if (!cond) fails++; };
const { polyTune, TUNINGS } = new Function('NOTES', fs.readFileSync(path.join(here, '..', 'src', 'tuner.js'), 'utf8') + ';return { polyTune, TUNINGS };')(['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B']);

let seed = 5; const rnd = () => ((seed = seed * 16807 % 2147483647) / 2147483647 - 0.5);
// a strum: each string with 12 slightly sharp overtones (real strings are a little stiff), its own decay and pick position
function strum(notes, cents, { rate = 48000, sec = 0.68, age = 0.2, a4 = 440, noise = 0.002 } = {}) {
  const n = Math.round(sec * rate), x = new Float32Array(n);
  notes.forEach((m, s) => {
    if (cents[s] === null) return;
    const f0 = a4 * Math.pow(2, (m - 69 + cents[s] / 100) / 12), B = 0.00012 * Math.pow(2, -(m - 40) / 12), pick = 0.13 + 0.03 * s, dec = 1.2 + 0.25 * s;
    for (let h = 1; h <= 12; h++) {
      const fh = h * f0 * Math.sqrt(1 + B * h * h); if (fh > rate / 2.2) break;
      const amp = 0.08 * Math.abs(Math.sin(Math.PI * h * pick)) / h * (1 + 0.6 * rnd()), ph = (rnd() + 0.5) * 6.283, dh = dec * (1 + 0.3 * h);
      for (let i = 0; i < n; i++) { const t = i / rate; x[i] += amp * Math.exp(-(t + age) * dh) * Math.sin(2 * Math.PI * fh * t + ph); }
    }
  });
  for (let i = 0; i < n; i++) x[i] += noise * rnd();
  return x;
}
const STD = TUNINGS.find((t) => t[0] === 'std')[2];
const err = (r, want) => r.map((s, i) => (want[i] === null ? (s.cents === null ? 0 : 99) : s.cents === null ? 99 : Math.abs(s.cents - want[i])));
const fmt = (r) => r.map((s) => (s.cents === null ? null : (s.sure ? '' : '≈') + s.cents.toFixed(1)));
// ---- all strings at once ----
let worstBE = 0, worstLow = 0, lowSure = true;
for (const trial of [[-20, 8, 0, -5, 12, -3], [0, 0, 0, 0, 0, 0], [15, -12, 25, 9, -18, 30], [-35, 4, -9, 20, -7, 14], [3, -3, 6, -6, 2, -2]]) {
  const r = polyTune(strum(STD, trial), 48000, STD), e = err(r, trial);
  worstLow = Math.max(worstLow, ...e.slice(0, 4)); worstBE = Math.max(worstBE, ...e.slice(4)); lowSure = lowSure && r.slice(0, 4).every((q) => q.sure);
}
ok(worstLow < 1.5 && lowSure, 'standard tuning, five strums: E A D G within 1.5 cents, all sure', +worstLow.toFixed(2));
ok(worstBE < 6, "B and high E (the low strings' overtones sit on them) within 6 cents (marked ≈ when they sit right on one)", +worstBE.toFixed(2));
// a string left out: never a sure reading where no string sounds (an overtone of a lower one is marked ≈ or dropped)
for (const want of [[-10, 5, null, 7, -4, 2], [3, -4, 6, -2, null, 5], [3, -4, 6, -2, 4, null], [3, -4, 6, -2, null, null]]) {
  const r = polyTune(strum(STD, want), 48000, STD), e = err(r, want);
  const fake = r.some((q, i) => want[i] === null && q.cents !== null && q.sure), low = want.every((w, i) => i > 3 || w === null || e[i] < 2);
  const wrong = r.some((q, i) => want[i] !== null && (q.sure ? e[i] > 3 : e[i] > 8));
  ok(!fake && low && !wrong, `strings ${want.map((w, i) => (w === null ? 'EADGBE'[i] : '')).join('')} left out: not heard or marked ≈, the rest right`, fmt(r));
}
{
  const dd = TUNINGS.find((t) => t[0] === 'dropd')[2], want = [6, -9, 3, 0, -5, 11], r = polyTune(strum(dd, want, { rate: 44100, sec: 0.74 }), 44100, dd), e = err(r, want);
  ok(e.every((v, i) => v < (r[i].sure ? 2 : 4)), "Drop D at 44.1 kHz (the D string is the low D's octave: marked ≈)", fmt(r));
}
{
  const bass = TUNINGS.find((t) => t[0] === 'bass')[2], want = [-14, 7, 0, 18], r = polyTune(strum(bass, want), 48000, bass), e = err(r, want);
  ok(Math.max(...e) < 2, 'a bass, E A D G', fmt(r));
}
{
  const want = [8, -6, 4, -10, 5, -3], r = polyTune(strum(STD, want, { age: 1.2 }), 48000, STD), e = err(r, want);
  ok(e.every((v, i) => v < (r[i].sure ? 2 : 8)), 'a strum 1.2 s old (quieter, the high strings fading): sure readings within 2 cents, marked ones within 8', fmt(r));
}
{
  const want = [5, 5, 5, 5, 5, 5], r = polyTune(strum(STD, want, { a4: 432 }), 48000, STD, 432), e = err(r, want);
  ok(e.slice(0, 4).every((v) => v < 1.5) && e.slice(4).every((v) => v < 4), 'A4 = 432 Hz: read against 432', fmt(r));
}
{
  const r = polyTune(strum(STD, [null, null, null, null, null, null], { noise: 0.01 }), 48000, STD);
  ok(r.every((s) => s.cents === null), 'only noise: no string heard', r.map((s) => s.cents));
}
{
  const t0 = Date.now(); for (let i = 0; i < 5; i++) polyTune(strum(STD, [0, 0, 0, 0, 0, 0]), 48000, STD); const ms = (Date.now() - t0) / 5;
  ok(ms < 150, 'fast enough to run 5 times a second (with making the test strum)', Math.round(ms) + ' ms');
}

// ---- the app ----
const appDir = path.resolve(here, '..', 'app'), ud = fs.mkdtempSync(path.join(os.tmpdir(), 'vitrium-test-ud-'));
fs.writeFileSync(path.join(ud, 'language.txt'), 'en');
const app = await _electron.launch({ executablePath: require(path.join(appDir, 'node_modules', 'electron')), args: [appDir, '--fake-audio', '--user-data-dir=' + ud] });
const aerr = [];
try {
  let win = null;
  for (let i = 0; i < 200 && !win; i++) { win = app.windows().find((x) => /\?live/.test(x.url())); if (!win) await new Promise((r) => setTimeout(r, 100)); }
  win.on('pageerror', (e) => aerr.push(String(e)));
  await win.waitForFunction(() => window.Vitrium && window.Vitrium.liveConnected(), null, { timeout: 20000 });
  await new Promise((r) => setTimeout(r, 700));
  if (await win.evaluate(() => !document.querySelector('#settings').hidden)) { await win.click('#setClose'); await win.waitForFunction(() => document.querySelector('#settings').hidden); }
  await app.evaluate(({ BrowserWindow }) => { const b = BrowserWindow.getAllWindows().find((x) => /\?live/.test(x.webContents.getURL())); b.setContentSize(1400, 880); });
  await win.click('#powerBtn');
  await win.waitForFunction(() => window.Vitrium.isRunning(), null, { timeout: 10000 });
  await win.click('#tunerBtn');
  const box = () => win.evaluate(() => { const r = document.querySelector('#tuner').getBoundingClientRect(), v = document.querySelector('.tview').getBoundingClientRect(); return [Math.round(r.height), Math.round(v.width), Math.round(v.height)]; });
  await win.click('[data-tm="needle"]');
  await win.waitForFunction(() => /^A/.test(document.querySelector('#tNote').textContent), null, { timeout: 8000 });
  const needle = await win.evaluate(() => [document.querySelector('#tNote').textContent, document.querySelector('#tCents').textContent, document.querySelector('#tModes').textContent]);
  const b0 = await box();
  ok(needle[0] === 'A2' && /cents/.test(needle[1]) && needle[2] === 'NeedleStrobeAll strings', 'needle: the fake card\'s A2 is found, English texts', needle);
  await win.screenshot({ path: path.join(shots, 'tuner_needle.png') });
  // strobe: the bands drift (the fake pluck is a few cents off), the reading is the needle's
  await win.click('[data-tm="strobe"]');
  await new Promise((r) => setTimeout(r, 900));
  const st = await win.evaluate(async () => { const c = document.querySelector('#tCanvas'), g = c.getContext('2d'); const a = g.getImageData(0, 0, c.width, c.height).data.join(); await new Promise((r) => setTimeout(r, 300)); const b = g.getImageData(0, 0, c.width, c.height).data.join(); return { moved: a !== b, w: c.width, bar: document.querySelector('#tBar').hidden, canvas: !document.querySelector('#tCanvas').hidden }; });
  const b1 = await box();
  ok(st.moved && st.bar && st.canvas && st.w > 100, 'strobe: the canvas replaces the bar and its bands move', st);
  await win.screenshot({ path: path.join(shots, 'tuner_strobe.png') });
  // all strings: only the A string is heard
  await win.click('[data-tm="poly"]');
  await win.waitForFunction(() => /strings in tune/.test(document.querySelector('#tHz').textContent), null, { timeout: 8000 });
  await new Promise((r) => setTimeout(r, 600));
  const po = await win.evaluate(() => [document.querySelector('#tNote').textContent, document.querySelector('#tHz').textContent, document.querySelector('#tTune').selectedOptions[0].textContent]);
  const b2 = await box();
  ok(/^[01]\/6$/.test(po[0]) && /of 6 strings in tune/.test(po[1]) && po[2] === 'Standard E A D G B E', 'all strings: the A is heard, the count shows, the tuning list is English', po);
  ok(b0.join() === b1.join() && b1.join() === b2.join(), 'the tuner keeps its size in every mode', { needle: b0, strobe: b1, poly: b2 });
  await win.screenshot({ path: path.join(shots, 'tuner_poly.png') });
  // the harmonizer on the pitch pedal (its DSP is checked in test_harmony): the pedal in the app
  await win.selectOption('.pedal.p-pitch select', 'harmony');
  const hk = await win.evaluate(() => [...document.querySelectorAll('.pedal.p-pitch .knob:not(.dim) .k-v')].map((e) => e.textContent));
  ok(hk.join() === '+5th,C major,50 %', 'app: the pitch pedal in Harmony in key', hk);
  await (await win.$('.pedal.p-pitch')).screenshot({ path: path.join(shots, 'harmony_pedal_app.png') });
  await win.click('[data-a4="1"]'); await win.click('[data-a4="1"]');
  const a4 = await win.textContent('#tA4');
  await win.selectOption('#tTune', 'dropd');
  await win.reload(); await win.waitForFunction(() => window.Vitrium && window.Vitrium.liveConnected(), null, { timeout: 20000 });
  const kept = await win.evaluate(() => [document.querySelector('#tA4').textContent, document.querySelector('#tTune').value, document.querySelector('[data-tm].on').dataset.tm]);
  ok(a4 === 'A4 = 442 Hz' && kept.join() === 'A4 = 442 Hz,dropd,poly', 'A4 and the tuning and the mode are remembered', { a4, kept });
  ok(aerr.length === 0, 'app: no page errors', aerr.slice(0, 5));
} catch (e) { ok(false, 'app part', e.message); }
await app.close();
fs.rmSync(ud, { recursive: true, force: true });
console.log(fails ? `${fails} tuner check(s) failed` : 'ALL OK');
process.exit(fails ? 1 : 0);
