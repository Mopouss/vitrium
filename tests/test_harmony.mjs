// The harmonizer of the pitch pedal (mode 'harmony', src/dsp_common.js PitchTrack + harmonySemis, src/worklet.js):
// the pitch tracker on plucked strings, the scale arithmetic, and the real worklet playing scales in a key – the
// harmony note lands on the scale note, not a fixed number of semitones away, and follows a new note quickly.
// Run: node tests/test_harmony.mjs
import { loadDsp } from './node_dsp.mjs';

const D = loadDsp(['dsp_common.js', 'dsp_tube.js', 'dsp_tonestack.js', 'dsp_amp.js', 'dsp_nam.js', 'worklet.js'], { Function }, ['AMPS', 'PitchTrack', 'harmonySemis', 'harmSteps']);
const AmpP = D.registry['gitamp-amp'];
const FS = 48000;
let fails = 0;
const check = (name, ok, info) => { console.log((ok ? 'OK  ' : 'FAIL') + ' ' + name + (info !== undefined ? '  ' + JSON.stringify(info) : '')); if (!ok) fails++; };
let seed = 7;
const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296 * 2 - 1; };
const hz = (m) => 440 * Math.pow(2, (m - 69) / 12);
function pluck(notes, dur, fs = FS) { // Karplus-Strong strings, one note after another
  const n = Math.round(notes.length * dur * fs), x = new Float32Array(n);
  for (let k = 0; k < notes.length; k++) {
    const L = fs / hz(notes[k]), buf = new Float64Array(Math.floor(L)); for (let i = 0; i < buf.length; i++) buf[i] = rnd();
    const fr = L - buf.length; let bi = 0, prev = 0;
    for (let i = 0, st = Math.round(k * dur * fs); i < dur * fs && st + i < n; i++) {
      const j = (bi + 1) % buf.length, v = buf[bi]; buf[bi] = 0.4985 * (buf[bi] + buf[j]) * (1 - fr) + fr * prev * 0.997; prev = v; bi = j;
      x[st + i] = 0.25 * v;
    }
  }
  return x;
}
const energyAt = (x, f, a, b) => { let re = 0, im = 0; for (let i = a; i < b; i++) { re += x[i] * Math.cos(2 * Math.PI * f * i / FS); im += x[i] * Math.sin(2 * Math.PI * f * i / FS); } return (re * re + im * im) / (b - a); };
const ampParams = (pitch) => ({ input: { gain: 0 }, gate: { on: false }, comp: { on: false }, drive: { on: false }, wah: { on: false }, pitch,
  amp: { model: 'jc', gain: 2, bass: 5, mid: 5, treble: 5, presence: 5, depth: 2, master: 5, level: 5, pa: 'auto', geq: [0, 0, 0, 0, 0] } });
function runAmp(p, x) {
  const pr = new AmpP({ processorOptions: { params: p } }), out = new Float32Array(x.length);
  for (let i = 0; i < x.length; i += 128) pr.process([[x.subarray(i, i + 128)]], [[out.subarray(i, i + 128)]]);
  return out;
}

// ---- the scale arithmetic ----
const C = 60;
const up3 = [0, 2, 4, 5, 7, 9, 11].map((s) => D.harmonySemis(C + s, 0, 2));
check('C major, a third up: C→E D→F E→G F→A G→B A→C B→D', up3.join() === '4,3,3,4,4,3,3', up3);
const am = [9, 11, 0, 2, 4, 5, 7].map((s) => D.harmonySemis(C + s, 21, -2));
check('A minor, a third down: A→F B→G C→A D→B E→C F→D G→E', am.join() === '-4,-4,-3,-3,-4,-3,-3', am);
check('outside the scale: C# in C major a third up → F (keeps its offset from C)', D.harmonySemis(61, 0, 2) === 4);
check('the Interval knob: +3/+4 = third, +7 = fifth, -5 = fourth down, 12 = octave', [3, 4, 7, -5, 12].map(D.harmSteps).join() === '2,2,4,-3,7');

// ---- the tracker on plucked strings, E2 to E5, at 48 and 44.1 kHz ----
for (const fs of [48000, 44100]) {
  const notes = [40, 45, 50, 55, 59, 64, 69, 76], x = pluck(notes, 0.5, fs), tr = new D.PitchTrack(fs);
  let worst = 0, lock = 0, missed = 0;
  for (let i = 0, k = -1, onset = 0, locked = false; i < x.length; i++) {
    const f = tr.run(x[i]), kk = Math.floor(i / (0.5 * fs));
    if (kk !== k) { k = kk; onset = i; locked = false; }
    const t = (i - onset) / fs;
    const err = f > 0 ? 1200 * Math.log2(f / hz(notes[k])) : 1e9;
    if (!locked && Math.abs(err) < 30) { locked = true; lock = Math.max(lock, t); }
    if (t > 0.1 && i % 480 === 0) { if (f > 0) worst = Math.max(worst, Math.abs(err)); else missed++; }
    if (i === x.length - 1 && !locked) lock = 1;
  }
  check(`tracker at ${fs} Hz: every string E2–E5 found within 15 cents, in under 50 ms`, worst < 15 && lock < 0.05 && missed === 0, { worstCents: +worst.toFixed(1), lockMs: Math.round(lock * 1000), missed });
}
{
  const tr = new D.PitchTrack(FS); let any = 0;
  for (let i = 0; i < FS / 2; i++) if (tr.run(1e-4 * rnd()) > 0) any++;
  check('tracker: quiet noise gives no note', any === 0, any);
}

// ---- the worklet: a scale in C major, a third up, harmony only (mix 100 %) ----
{
  const scale = [60, 62, 64, 65, 67, 69, 71, 72, 61], dur = 0.5, x = pluck(scale, dur);
  const y = runAmp(ampParams({ on: true, mode: 'harmony', key: 0, interval: 4, mix: 100 }), x);
  const res = scale.map((m) => {
    const st = D.harmonySemis(m, 0, 2), k = scale.indexOf(m), a = Math.round((k * dur + 0.12) * FS), b = Math.round((k * dur + 0.45) * FS);
    const want = energyAt(y, hz(m + st), a, b), fixed = st === 4 ? energyAt(y, hz(m + 3), a, b) : energyAt(y, hz(m + 4), a, b);
    return { m, st, ratioDb: +(10 * Math.log10(want / Math.max(fixed, 1e-20))).toFixed(1) };
  });
  check('C major, +3rd: every note gets its scale third (not a fixed major or minor third), 12+ dB clearer (the C# outside the scale 6+ dB)', res.every((r, i) => r.ratioDb > (i === 8 ? 6 : 12)), res.map((r) => r.ratioDb));
  // how fast the harmony moves to a new note: D4 (harmony F4) right after C4 (harmony E4)
  const k = 1, on = Math.round(k * dur * FS); let t = -1;
  for (let a = on; a < on + 0.2 * FS; a += 96) { const b = a + 960; if (energyAt(y, hz(65), a, b) > 4 * energyAt(y, hz(64), a, b)) { t = (a + 480 - on) / FS; break; } }
  check('the harmony follows a new note within 60 ms', t >= 0 && t < 0.06, Math.round(t * 1000) + ' ms');
}
// ---- A minor, a third down, harmony mixed with the dry note: nothing wild, no NaN ----
{
  const x = pluck([69, 71, 72, 74, 76], 0.5), y = runAmp(ampParams({ on: true, mode: 'harmony', key: 21, interval: -3, mix: 50 }), x);
  let ok = true, pk = 0; for (const v of y) { if (!isFinite(v)) ok = false; pk = Math.max(pk, Math.abs(v)); }
  const a = Math.round(2.12 * FS), b = Math.round(2.45 * FS); // E5 → C5 below it
  check('A minor, −3rd: E gets C below it, the dry E stays; finite output', ok && pk < 4 && energyAt(y, hz(72), a, b) > 4 * energyAt(y, hz(73), a, b) && energyAt(y, hz(76), a, b) > 4 * energyAt(y, hz(75), a, b), { peak: +pk.toFixed(2) });
}
// ---- the pedal in the page (Chromium, English): the mode, the key knob, the interval shown as a step in the key ----
{
  const { createRequire } = await import('module'); const require = createRequire(import.meta.url);
  const { chromium } = require('playwright'); const path = await import('path'); const { pathToFileURL, fileURLToPath } = await import('url');
  const here = path.dirname(fileURLToPath(import.meta.url));
  const browser = await chromium.launch(); const pg = await browser.newPage({ viewport: { width: 1400, height: 900 } });
  const errors = []; pg.on('pageerror', (e) => errors.push(String(e)));
  await pg.goto(pathToFileURL(path.join(here, '..', 'Vitrium.html')).href); await pg.waitForFunction(() => !!window.Vitrium);
  await pg.evaluate(() => { localStorage.clear(); localStorage.setItem('vitrium.lang', 'en'); }); await pg.reload(); await pg.waitForFunction(() => !!window.Vitrium);
  const knobs = () => pg.evaluate(() => [...document.querySelectorAll('.pedal.p-pitch .knob')].map((k) => [k.querySelector('.k-lbl').textContent, k.querySelector('.k-v').textContent, k.classList.contains('dim')]));
  const w0 = await pg.evaluate(() => [...document.querySelectorAll('.pedal')].map((p) => Math.round(p.getBoundingClientRect().width)).join());
  await pg.selectOption('.pedal.p-pitch select', 'harmony');
  const k1 = await knobs(), opt = await pg.evaluate(() => document.querySelector('.pedal.p-pitch select').selectedOptions[0].textContent);
  ok1(opt === 'Harmony in key' && JSON.stringify(k1) === JSON.stringify([['Interval', '+5th', false], ['Key', 'C major', false], ['Pedal', '10.0', true], ['Filter', '5.0', true], ['Sweep', '5.0', true], ['Mix', '50 %', false]]), 'page: Harmony in key – the interval reads as a step in the key, the key knob is live', { opt, k1 });
  await pg.evaluate(() => { const s = window.Vitrium.getState(); s.pitch.interval = -3; s.pitch.key = 21; }); await pg.selectOption('.pedal.p-pitch select', 'shift'); await pg.selectOption('.pedal.p-pitch select', 'harmony');
  const k2 = await knobs();
  ok1(k2[0][1] === '−3rd' && k2[1][1] === 'A minor', 'page: −3 semitones = a third down, key 21 = A minor', k2);
  await pg.selectOption('.pedal.p-pitch select', 'shift');
  const k3 = await knobs(), w1 = await pg.evaluate(() => [...document.querySelectorAll('.pedal')].map((p) => Math.round(p.getBoundingClientRect().width)).join());
  ok1(k3[0][1] === '-3 st' && k3[1][2] === true, 'page: back in Custom shift the interval is semitones again, the key knob fades', k3);
  await pg.selectOption('.pedal.p-pitch select', 'whammy');
  const k4 = await knobs(), vis4 = await pg.evaluate(() => [...document.querySelectorAll('.pedal.p-pitch .knob')].filter((k) => k.offsetParent).map((k) => k.querySelector('.k-lbl').textContent));
  const w2 = await pg.evaluate(() => [...document.querySelectorAll('.pedal')].map((p) => Math.round(p.getBoundingClientRect().width)).join());
  ok1(vis4.join() === 'Interval,Pedal,Mix' && k4[2][1] === '10.0', 'page: Whammy shows Interval, the foot position and Mix', { vis4, k4 });
  ok1(w0 === w1 && w1 === w2, 'page: the pedals keep their widths whatever the mode', { w0, w1, w2 });
  ok1(errors.length === 0, 'page: no errors', errors.slice(0, 3));
  await browser.close();
}
// ---- whammy: the foot position sweeps the shift from none (heel) to the Interval (toe) ----
{
  const n = Math.round(0.6 * FS), x = new Float32Array(n);
  for (let i = 0; i < n; i++) x[i] = 0.25 * Math.sin(2 * Math.PI * 220 * i / FS);
  const res = [];
  for (const [iv, pos, want] of [[12, 0, 220], [12, 5, 220 * Math.SQRT2], [12, 10, 440], [24, 10, 880], [-12, 10, 110]]) {
    const y = runAmp(ampParams({ on: true, mode: 'whammy', interval: iv, pos, mix: 100 }), x);
    const a = Math.round(0.2 * FS), b = n, eW = energyAt(y, want, a, b), eDry = iv && pos ? energyAt(y, 220, a, b) : 0;
    res.push({ iv, pos, want: Math.round(want), ratioDb: eDry ? +(10 * Math.log10(eW / eDry)).toFixed(1) : null, ok: !eDry || eW > 8 * eDry });
  }
  check('whammy: heel = no shift, half way = half the interval, toe = the interval (±1 and 2 octaves)', res.every((r) => r.ok), res);
}
function ok1(c, what, info) { check(what, c, info); }
console.log(fails ? `${fails} harmony check(s) failed` : 'ALL OK');
process.exit(fails ? 1 : 0);
