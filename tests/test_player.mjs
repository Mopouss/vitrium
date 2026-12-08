// Practice player DSP (PracticePlayer in src/worklet.js): unchanged at 100 %, slower without a change of key, key
// without a change of speed, the A-B loop, pause / resume without clicks, the end of the song, CPU.
// run: node tests/test_player.mjs
import { loadDsp } from './node_dsp.mjs';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { LiveChain, extractWorkletSource } from '../live/dsp_host.mjs';
const D = loadDsp(['dsp_common.js', 'dsp_tube.js', 'dsp_tonestack.js', 'dsp_amp.js', 'dsp_nam.js', 'worklet.js'], { Function, WebAssembly, Uint8Array },
  ['PracticePlayer', 'PL']);
const { PracticePlayer, PL } = D;
let fails = 0;
const check = (name, ok, info) => { console.log((ok ? 'OK  ' : 'FAIL') + ' ' + name + (info !== undefined ? '  (' + info + ')' : '')); if (!ok) fails++; };
const FS = 48000;

function song(sec, fn) { const n = Math.round(sec * FS), L = new Float32Array(n), R = new Float32Array(n); for (let i = 0; i < n; i++) { const v = fn(i / FS, i); L[i] = v[0]; R[i] = v[1]; } return { L, R }; }
function player(s, ctl = {}) {
  const p = new PracticePlayer(FS);
  p.setSong(s.L, s.R, PracticePlayer.decimate(s.L, s.R));
  Object.entries(ctl).forEach(([k, v]) => { p.c[PL[k]] = v; });
  return p;
}
function render(p, sec, B = 128, each) {
  const n = Math.round(sec * FS), L = new Float32Array(n), R = new Float32Array(n);
  for (let s = 0; s < n; s += B) { const k = Math.min(B, n - s); if (each) each(s, p); p.mix(L.subarray(s, s + k), R.subarray(s, s + k), k); }
  return { L, R };
}
// frequency of the strongest component between f0 and f1 (DFT scan, 0.5 Hz steps) over [a, b) seconds
function peakHz(x, a, b, f0, f1) {
  const i0 = Math.round(a * FS), i1 = Math.round(b * FS); let best = 0, bm = -1;
  for (let f = f0; f <= f1; f += 0.5) { let re = 0, im = 0; for (let i = i0; i < i1; i += 2) { const w = 2 * Math.PI * f * i / FS; re += x[i] * Math.cos(w); im += x[i] * Math.sin(w); } const m = re * re + im * im; if (m > bm) { bm = m; best = f; } }
  return best;
}
const rms = (x, a, b) => { let s = 0; const i0 = Math.round(a * FS), i1 = Math.round(b * FS); for (let i = i0; i < i1; i++) s += x[i] * x[i]; return Math.sqrt(s / (i1 - i0)); };
const maxStep = (x, a = 0, b = x.length) => { let m = 0; for (let i = Math.max(1, a); i < b; i++) m = Math.max(m, Math.abs(x[i] - x[i - 1])); return m; };

// a "song": 220 Hz + 330 Hz (stereo, different mix per side), and a plucked tone for the transient test
const tone = song(3, (t) => [0.3 * Math.sin(2 * Math.PI * 220 * t) + 0.15 * Math.sin(2 * Math.PI * 330 * t), 0.2 * Math.sin(2 * Math.PI * 220 * t + 1)]);

// 1) 100 %, key 0: the song itself (after the first half grain, which fades in)
{
  const p = player(tone, { PLAY: 1 }), o = render(p, 2);
  let d = 0; for (let i = 0.1 * FS; i < o.L.length; i++) d = Math.max(d, Math.abs(o.L[i] - tone.L[i]), Math.abs(o.R[i] - tone.R[i]));
  check('100 %, key 0: the song unchanged, sample for sample (after the 0.1 s fade-in)', d < 1e-6, d.toExponential(1));
}
// 2) 60 %: three seconds last five; the key stays (220 Hz)
{
  const p = player(tone, { PLAY: 1, SPEED: 0.6 }), o = render(p, 4.6);
  const pos = p.c[PL.POS] / FS, f = peakHz(o.L, 1, 3, 200, 240);
  check('60 %: after 4.6 s the song is at 2.76 s', Math.abs(pos - 2.76) < 0.05, pos.toFixed(3) + ' s');
  check('60 %: the key stays (220 Hz)', Math.abs(f - 220) <= 0.5, f + ' Hz');
  const lv = rms(o.L, 1, 3) / rms(tone.L, 1, 2);
  check('60 %: the level stays (no cancelling between grains)', lv > 0.9 && lv < 1.1, lv.toFixed(3));
  check('60 %: no clicks (largest sample step like the song\'s)', maxStep(o.L, FS, 4 * FS) < 1.5 * maxStep(tone.L), maxStep(o.L, FS, 4 * FS).toFixed(4) + ' vs ' + maxStep(tone.L).toFixed(4));
}
// 3) key +12 and -5 at 100 %: the pitch moves, the speed does not
{
  let p = player(tone, { PLAY: 1, PITCH: 12 }); let o = render(p, 2);
  check('key +12: 220 Hz -> 440 Hz', Math.abs(peakHz(o.L, 0.5, 1.5, 420, 460) - 440) <= 0.5, peakHz(o.L, 0.5, 1.5, 420, 460) + ' Hz');
  check('key +12: speed unchanged', Math.abs(p.c[PL.POS] / FS - 2) < 0.03, (p.c[PL.POS] / FS).toFixed(3) + ' s');
  p = player(tone, { PLAY: 1, PITCH: -5 }); o = render(p, 2);
  const want = 220 * Math.pow(2, -5 / 12);
  check('key -5: 220 Hz -> 164.8 Hz', Math.abs(peakHz(o.L, 0.5, 1.5, 150, 180) - want) <= 0.6, peakHz(o.L, 0.5, 1.5, 150, 180) + ' Hz');
}
// 4) the A-B loop: the position stays inside, the seam is smooth
{
  const p = player(tone, { PLAY: 1, LOOP: 1, A: 0.5 * FS, B: 1.25 * FS, POS: 0.5 * FS, SEEK: 1 });
  let lo = Infinity, hi = -Infinity;
  const o = render(p, 4, 128, (s, q) => { if (s > 0.1 * FS) { lo = Math.min(lo, q.c[PL.POS]); hi = Math.max(hi, q.c[PL.POS]); } });
  check('loop A-B: the song stays between A and B', lo >= 0.5 * FS - 1 && hi <= 1.25 * FS + p.N, (lo / FS).toFixed(3) + '-' + (hi / FS).toFixed(3) + ' s');
  check('loop A-B: no click at the seam', maxStep(o.L) < 1.5 * maxStep(tone.L), maxStep(o.L).toFixed(4));
}
// 5) pause and play: a fade, no click; it goes on where it stopped
{
  const p = player(tone, { PLAY: 1 }); let posP = 0;
  const o = render(p, 3, 128, (s, q) => { if (s === 128 * 375) { q.c[PL.PLAY] = 0; } if (s === 128 * 600) { posP = q.c[PL.POS]; q.c[PL.PLAY] = 1; } });
  check('pause / play: no clicks', maxStep(o.L) < 1.5 * maxStep(tone.L), maxStep(o.L).toFixed(4));
  const quiet = rms(o.L, 1.2, 1.55);
  check('pause: silent', quiet < 1e-4, quiet.toExponential(1));
  check('play again: from where it was paused (1.0 s)', Math.abs(posP / FS - 1.0) < 0.05, (posP / FS).toFixed(3) + ' s');
}
// 6) the end of the song: it stops by itself and says so
{
  const short = song(0.5, (t) => [0.2 * Math.sin(2 * Math.PI * 220 * t), 0.2 * Math.sin(2 * Math.PI * 220 * t)]);
  const p = player(short, { PLAY: 1 }), o = render(p, 1);
  check('the end: playback stops, END is bumped, back to the start', p.c[PL.PLAY] === 0 && p.c[PL.END] === 1 && p.c[PL.POS] === 0);
  check('the end: silence after it', rms(o.L, 0.6, 1) < 1e-4);
  check('the end: no click', maxStep(o.L) < 1.5 * maxStep(short.L), maxStep(o.L).toFixed(4));
}
// 7) seeking jumps there (with a fade-in)
{
  const p = player(tone, { PLAY: 1 }); render(p, 0.3);
  p.c[PL.POS] = 2 * FS; p.c[PL.SEEK]++; render(p, 0.2);
  check('seek: the song goes on from 2 s', Math.abs(p.c[PL.POS] / FS - 2.2) < 0.05, (p.c[PL.POS] / FS).toFixed(3) + ' s');
}
// 8) a song at 44.1 kHz on a 48 kHz output: right speed and key
{
  const s44 = { L: new Float32Array(44100 * 2), R: new Float32Array(44100 * 2) };
  for (let i = 0; i < s44.L.length; i++) s44.L[i] = s44.R[i] = 0.3 * Math.sin(2 * Math.PI * 220 * i / 44100);
  const p = player(s44, { PLAY: 1, RATE: 44100 }), o = render(p, 1.5);
  check('a 44.1 kHz song: 220 Hz and 1 s of song per second', Math.abs(peakHz(o.L, 0.4, 1.2, 200, 240) - 220) <= 0.5 && Math.abs(p.c[PL.POS] / 44100 - 1.5) < 0.05, peakHz(o.L, 0.4, 1.2, 200, 240) + ' Hz, ' + (p.c[PL.POS] / 44100).toFixed(3) + ' s');
}
// 9) a busy signal (pluck + noise) at 75 % and key -1: CPU well below real time
{
  let seed = 3; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647 - 0.5; };
  const busy = song(10, (t, i) => { const e = Math.exp(-((t % 0.5) * 6)); const v = e * Math.sin(2 * Math.PI * 196 * t) * 0.3 + 0.05 * rnd(); return [v, v * 0.8]; });
  const p = player(busy, { PLAY: 1, SPEED: 0.75, PITCH: -1 });
  const t0 = performance.now(); render(p, 10); const ms = performance.now() - t0;
  check('75 %, key -1: CPU', ms < 1000, (ms / 100).toFixed(1) + ' % of real time');
}
// 10) the app's engine (LiveChain from the built Vitrium.html): the song from shared memory is added after the amp
{
  const here = path.dirname(fileURLToPath(import.meta.url));
  const chain = new LiveChain(extractWorkletSource(fs.readFileSync(path.join(here, '..', 'Vitrium.html'), 'utf8')), FS);
  const n = tone.L.length, sh = { ctl: new SharedArrayBuffer(8 * 16), L: new SharedArrayBuffer(4 * n), R: new SharedArrayBuffer(4 * n), D: new SharedArrayBuffer(4 * (n >> 2)) };
  new Float32Array(sh.L).set(tone.L); new Float32Array(sh.R).set(tone.R); new Float32Array(sh.D).set(PracticePlayer.decimate(tone.L, tone.R));
  const c = new Float64Array(sh.ctl); c[PL.SPEED] = 1; c[PL.VOL] = 1; c[PL.RATE] = FS;
  chain.setPlayer(sh);
  const B = 128, out = new Float32Array(2 * B), got = new Float32Array(FS);
  for (let s = 0; s < FS; s += B) { out.fill(0); if (s === 0) c[PL.PLAY] = 1; chain.mixPlayer(out, B, 2); for (let i = 0; i < B; i++) got[s + i] = out[2 * i]; }
  let d = 0; for (let i = 0.1 * FS; i < FS; i++) d = Math.max(d, Math.abs(got[i] - tone.L[i]));
  check('engine: the song from shared memory plays into the output', d < 1e-6 && c[PL.POS] > 0.9 * FS, d.toExponential(1));
  chain.setPlayer(null); out.fill(0); chain.mixPlayer(out, B, 2);
  check('engine: no song, nothing added', out.every((v) => v === 0));
}
console.log(fails ? `${fails} player check(s) failed` : 'all player checks passed');
process.exit(fails ? 1 : 0);
