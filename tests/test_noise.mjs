// Noise reducer: hiss goes down a lot between and under the notes, the notes themselves stay as they are.
// usage: node tests/test_noise.mjs
import { loadDsp } from './node_dsp.mjs';

const { NoiseReducer, Biquad } = loadDsp(['dsp_common.js'], {}, ['NoiseReducer', 'Biquad']);
let failed = 0;
const check = (name, ok, info = '') => { console.log(`${ok ? 'OK  ' : 'FAIL'} ${name}${info ? `  (${info})` : ''}`); if (!ok) failed++; };
const FS = 48000, db = (x) => (20 * Math.log10(x + 1e-12)).toFixed(1);
let seed = 7; const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296 - 0.5; };
const rms = (x, a, b) => { let s = 0; for (let i = a; i < b; i++) s += x[i] * x[i]; return Math.sqrt(s / (b - a)); };
// what is above 5 kHz (8th order, so the note's harmonics up to 1.3 kHz do not leak into the measurement)
const highs = (x, a, b) => { const f = [0.51, 0.6, 0.9, 2.56].map((q) => { const z = new Biquad(); z.set('hp', FS, 5000, q); return z; }); let s = 0; for (let i = 0; i < b; i++) { let y = x[i]; for (const z of f) y = z.run(y); if (i >= a) s += y * y; } return Math.sqrt(s / (b - a)); };

// 6 s: hiss at about -64 dBFS all the time (like a laptop mic input), a picked A3 note with harmonics from 2 s to 4 s
const n = 6 * FS, noise = new Float32Array(n), note = new Float32Array(n);
for (let i = 0; i < n; i++) noise[i] = 0.0011 * rnd() * 3.46;
for (let i = 2 * FS; i < 4 * FS; i++) { const t = (i - 2 * FS) / FS; let v = 0; for (let h = 1; h <= 6; h++) v += Math.sin(2 * Math.PI * 220 * h * t) / h; note[i] = 0.12 * v * Math.exp(-t * 1.2); }
const run = (amount) => { const nr = new NoiseReducer(FS); nr.set(amount); const y = new Float32Array(n); for (let i = 0; i < n; i++) y[i] = nr.on ? nr.run(noise[i] + note[i]) : noise[i] + note[i]; return { y, on: nr.on }; };

const off = run(0), mid = run(5), full = run(10);
check('amount 0 switches it off', !off.on);
const quietIn = rms(noise, FS, 2 * FS), quiet5 = rms(mid.y, FS, 2 * FS), quiet10 = rms(full.y, FS, 2 * FS);
check('between notes the hiss goes down (amount 5 / 10)', quiet5 < quietIn * 0.35 && quiet10 < quietIn * 0.12, `${db(quietIn)} → ${db(quiet5)} / ${db(quiet10)} dB`);
const hiIn = highs(Float32Array.from(noise, (v, i) => v + note[i]), 2.2 * FS, 3.5 * FS), hiOut = highs(full.y, 2.2 * FS, 3.5 * FS);
check('while the note plays, the hiss above 5 kHz still goes down', hiOut < 0.2 * hiIn, `${db(hiIn)} → ${db(hiOut)} dB`);
const sig = rms(note, 2 * FS, 2.5 * FS), outSig = rms(full.y, 2 * FS, 2.5 * FS);
check('the note itself keeps its level', Math.abs(20 * Math.log10(outSig / sig)) < 0.5, `${db(sig)} → ${db(outSig)} dB`);
const att = rms(note, 2 * FS, 2 * FS + 480), attOut = rms(full.y, 2 * FS, 2 * FS + 480);
check('the pick attack is not swallowed (first 10 ms)', attOut > 0.8 * att, `${db(att)} → ${db(attOut)} dB`);
// loud, full playing (every band open): the bands add back up flat - same level at every frequency
{
  let worst = 0;
  for (const f of [80, 200, 500, 650, 1000, 2000, 3500, 6000, 10000]) {
    const nr = new NoiseReducer(FS); nr.set(10); let si = 0, so = 0;
    for (let i = 0; i < FS; i++) { const x = 0.3 * Math.sin(2 * Math.PI * f * i / FS) + 0.2 * Math.sin(2 * Math.PI * 150 * i / FS) + 0.1 * Math.sin(2 * Math.PI * 1200 * i / FS) + 0.05 * Math.sin(2 * Math.PI * 7000 * i / FS); const y = nr.run(x); if (i > FS / 2) { si += x * x; so += y * y; } }
    worst = Math.max(worst, Math.abs(10 * Math.log10(so / si)));
  }
  check('loud playing passes at the same level (flat crossovers)', worst < 0.3, `worst ${worst.toFixed(2)} dB`);
}
// speed: a second of audio well below a millisecond budget per block
{
  const nr = new NoiseReducer(FS); nr.set(6);
  const t0 = performance.now(); for (let k = 0; k < 10; k++) for (let i = 0; i < FS; i++) nr.run(noise[i] + note[i]);
  const ms = (performance.now() - t0) / 10;
  check('speed: under 5 % of real time', ms < 50, `${ms.toFixed(1)} ms per second of audio`);
}
console.log(failed ? `${failed} noise check(s) FAILED` : 'all noise checks passed');
process.exit(failed ? 1 : 0);
