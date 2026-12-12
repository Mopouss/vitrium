// The freeze pedal (src/worklet.js Freeze, after the cab): switching it on holds the sound of that moment at the same
// loudness, the player keeps playing over it, Attack / Release shape it, Mix 0 adds nothing, the pick attack is left
// out, L and R differ (wide), and it stays finite and cheap. Run: node tests/test_freeze.mjs
import { loadDsp } from './node_dsp.mjs';

const D = loadDsp(['dsp_common.js', 'dsp_tube.js', 'dsp_tonestack.js', 'dsp_amp.js', 'dsp_nam.js', 'worklet.js'], { Function }, ['AMPS']);
const FxP = D.registry['gitamp-fx'], FS = 48000;
let fails = 0;
const check = (name, ok, info) => { console.log((ok ? 'OK  ' : 'FAIL') + ' ' + name + (info !== undefined ? '  ' + JSON.stringify(info) : '')); if (!ok) fails++; };
const params = (freeze) => ({ cab: { lowCut: 20, highCut: 20000 }, eq: { on: false }, doubler: { on: false }, mod: { on: false }, delay: { on: false },
  reverb: { on: false }, looper: { level: 100, cmd: 0, act: '' }, master: { volume: 0 }, freeze });
const rms = (x, a = 0, b = x.length) => { let s = 0; for (let i = a; i < b; i++) s += x[i] * x[i]; return Math.sqrt(s / Math.max(1, b - a)); };
const dB = (v) => 20 * Math.log10(v + 1e-12);
// a strummed chord: 3 decaying partial groups after a sharp attack
const chord = (n, a = 0.25) => Float32Array.from({ length: n }, (_, i) => { const t = i / FS; const env = Math.exp(-t * 0.6) * (1 + 3 * Math.exp(-t * 40));
  return a * env * (Math.sin(2 * Math.PI * 196 * t) + 0.7 * Math.sin(2 * Math.PI * 247 * t) + 0.5 * Math.sin(2 * Math.PI * 294 * t)) / 2.2; });
// run x; at sample 'at' switch the freeze on with fz, at 'off' switch it off
function run(x, fz, at, off = Infinity) {
  const pr = new FxP({ processorOptions: { params: params({ on: false, ...fz }) } });
  const L = new Float32Array(x.length), R = new Float32Array(x.length);
  for (let i = 0; i < x.length; i += 128) {
    if (i === at) { pr.p = params({ ...fz, on: true }); pr.dirty = true; }
    if (i === off) { pr.p = params({ ...fz, on: false }); pr.dirty = true; }
    pr.process([[x.subarray(i, i + 128)]], [[L.subarray(i, i + 128), R.subarray(i, i + 128)]]);
  }
  return { L, R };
}
const N = 6 * FS, at = 128 * Math.round(1.0 * FS / 128), s1 = 128 * Math.round(2.0 * FS / 128);
const x = new Float32Array(N); x.set(chord(1.2 * FS), 0); // the chord rings ~1.2 s, then silence
const FZ = { mix: 100, attack: 50, release: 1500 };
const held = run(x, FZ, at), dry = run(x, { on: false }, 1e9);
const before = rms(x, at - 0.3 * FS, at), late = rms(held.L, 4 * FS, 6 * FS);
check('the chord is held long after it stopped, about as loud as when frozen (±3 dB)', Math.abs(dB(late) - dB(before)) < 3, { before: +dB(before).toFixed(1), held: +dB(late).toFixed(1) });
// steady: no big swells (the pick attack was left out)
const seg = []; for (let k = 0; k < 20; k++) seg.push(dB(rms(held.L, 3 * FS + k * 0.1 * FS, 3 * FS + (k + 1) * 0.1 * FS)));
const sp = Math.max(...seg) - Math.min(...seg);
check('steady: 100 ms windows within 4 dB of each other', sp < 4, seg.map((v) => +v.toFixed(1)).join(' '));
// it is the chord (energy at 196 Hz) and wide (L and R not the same)
const corr = (() => { let a = 0, b = 0, c = 0; for (let i = 4 * FS; i < 5 * FS; i++) { a += held.L[i] * held.R[i]; b += held.L[i] ** 2; c += held.R[i] ** 2; } return a / Math.sqrt(b * c); })();
check('wide: left and right are not the same sound (correlation < 0.9)', corr < 0.9, +corr.toFixed(2));
const tone = (y, f) => { let re = 0, im = 0; for (let i = 4 * FS; i < 5 * FS; i++) { re += y[i] * Math.cos(2 * Math.PI * f * i / FS); im += y[i] * Math.sin(2 * Math.PI * f * i / FS); } return Math.hypot(re, im) / FS; };
check('the held sound keeps the chord notes (196 Hz far above 150 Hz)', tone(held.L, 196) > 10 * tone(held.L, 150), { at196: +tone(held.L, 196).toFixed(4), at150: +tone(held.L, 150).toFixed(4) });
// attack: slow fade-in
const slow = run(x, { ...FZ, attack: 2000 }, at);
// (the analysis is spread over ~110 ms of 128-sample steps, so the held sound starts about then)
const r100 = rms(slow.L, at + 0.2 * FS, at + 0.3 * FS) / rms(held.L, at + 0.2 * FS, at + 0.3 * FS);
check('Attack 2 s fades in: 0.2-0.3 s after switching it is much quieter than with 50 ms', r100 < 0.5, +r100.toFixed(2));
let onset = 0; for (let i = at; i < at + FS; i++) if (Math.abs(held.L[i] - dry.L[i]) > 1e-3) { onset = (i - at) / FS * 1000; break; }
check('the held sound starts within 200 ms of switching', onset > 0 && onset < 200, Math.round(onset) + ' ms');
// release: off -> fades out
const rel = run(x, { ...FZ, release: 300 }, at, s1), relL = run(x, { ...FZ, release: 4000 }, at, s1);
const a1 = dB(rms(rel.L, s1 + 0.6 * FS, s1 + 0.8 * FS)), a2 = dB(rms(relL.L, s1 + 0.6 * FS, s1 + 0.8 * FS));
check('switched off: Release 300 ms is gone in 0.7 s, 4 s is still there', a1 < -60 && a2 > a1 + 30, { r300: +a1.toFixed(1), r4000: +a2.toFixed(1) });
// mix 0 = nothing added; the dry still passes while frozen
const m0 = run(x, { ...FZ, mix: 0 }, at);
check('Mix 0 adds nothing', Math.abs(dB(rms(m0.L, 0, 2 * FS)) - dB(rms(dry.L, 0, 2 * FS))) < 0.01 && rms(m0.L, 4 * FS, 6 * FS) < 1e-6);
const both = run(x, FZ, at);
check('playing goes on over it: before the switch the output equals the dry', Math.abs(dB(rms(both.L, 0, at)) - dB(rms(dry.L, 0, at))) < 0.01);
// switching on in silence holds silence, finite with loud input, CPU
const sil = run(new Float32Array(2 * FS), FZ, 0);
check('frozen silence stays silent and finite', sil.L.every(Number.isFinite) && rms(sil.L) < 1e-6);
const loud = Float32Array.from({ length: 3 * FS }, (_, i) => 0.95 * Math.sign(Math.sin(2 * Math.PI * 82 * i / FS)));
const lr = run(loud, FZ, FS);
check('a loud square stays finite and under the safety limiter', lr.L.every(Number.isFinite) && lr.L.reduce((m, v) => Math.max(m, Math.abs(v)), 0) <= 1.0001);
{
  const pr = new FxP({ processorOptions: { params: params({ on: true, ...FZ }) } }), b = x.subarray(0, 128), o1 = new Float32Array(128), o2 = new Float32Array(128);
  const off = new FxP({ processorOptions: { params: params({ on: false }) } });
  const t = (p) => { const t0 = performance.now(); for (let k = 0; k < 3000; k++) p.process([[b]], [[o1, o2]]); return performance.now() - t0; };
  t(pr); t(off); const extra = (t(pr) - t(off)) / (3000 * 128 / FS * 1000) * 100;
  check('cheap: under 3 % of real time on top of the rest', extra < 3, +extra.toFixed(2) + ' %');
}
console.log(fails ? fails + ' FAILED' : 'ALL OK');
process.exit(fails ? 1 : 0);
