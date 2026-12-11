// The acoustic simulator (drive pedal mode 'acoustic', src/worklet.js): its response against the drive pedal off on a
// clean amp, and that switching it on keeps the level. Run: node tests/test_acoustic.mjs
import { loadDsp } from './node_dsp.mjs';
const D = loadDsp(['dsp_common.js', 'dsp_tube.js', 'dsp_tonestack.js', 'dsp_amp.js', 'dsp_nam.js', 'worklet.js'], { Function }, ['AMPS']);
const AmpP = D.registry['gitamp-amp'], FS = 48000;
let seed = 3; const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296 * 2 - 1; };
// pink-ish noise for response, and a strum for level
const n = FS * 4, x = new Float32Array(n); let b0 = 0, b1 = 0, b2 = 0;
for (let i = 0; i < n; i++) { const w = rnd(); b0 = 0.99765 * b0 + w * 0.099; b1 = 0.963 * b1 + w * 0.2965; b2 = 0.57 * b2 + w * 1.0527; x[i] = 0.05 * (b0 + b1 + b2 + w * 0.1848); }
const P = (drive) => ({ input: { gain: 0 }, gate: { on: false }, comp: { on: false }, wah: { on: false }, pitch: { on: false }, drive,
  amp: { model: 'jc', gain: 2, bass: 5, mid: 5, treble: 5, presence: 5, depth: 2, master: 5, level: 5, pa: 'auto', geq: [0, 0, 0, 0, 0] } });
function run(p) { const pr = new AmpP({ processorOptions: { params: p } }), out = new Float32Array(n); for (let i = 0; i < n; i += 128) pr.process([[x.subarray(i, i + 128)]], [[out.subarray(i, i + 128)]]); return out; }
function band(y, f) { // energy in a third-octave band via Goertzel sweep of 5 points
  let e = 0; for (const k of [-0.1, -0.05, 0, 0.05, 0.1]) { const ff = f * Math.pow(2, k); let re = 0, im = 0; for (let i = FS; i < n; i += 1) { re += y[i] * Math.cos(2 * Math.PI * ff * i / FS); im += y[i] * Math.sin(2 * Math.PI * ff * i / FS); } e += re * re + im * im; } return e; }
const rms = (y) => { let s = 0; for (let i = FS; i < n; i++) s += y[i] * y[i]; return Math.sqrt(s / (n - FS)); };
const off = run(P({ on: false })), fr = [80, 100, 200, 400, 620, 1000, 2600, 5000, 8000, 12000];
const eo = fr.map((f) => band(off, f));
let fails = 0;
const check = (name, ok, info) => { console.log((ok ? 'OK  ' : 'FAIL') + ' ' + name + (info !== undefined ? '  ' + JSON.stringify(info) : '')); if (!ok) fails++; };
const resp = (dr, tn) => { const y = run(P({ on: true, mode: 'acoustic', drive: dr, tone: tn, level: 6 })); const r = { level: +(20 * Math.log10(rms(y) / rms(off))).toFixed(1) }; fr.forEach((f, i) => { r[f] = +(10 * Math.log10(band(y, f) / eo[i])).toFixed(1); }); return r; };
const a = resp(3, 5), b = resp(8, 5), c = resp(3, 9);
check('the same level as the pedal off (±2 dB) at the default knobs', Math.abs(a.level) < 2, a.level);
check('body resonances up (100 / 200 Hz), boxy mids down (620 Hz), string zing up (8 kHz)', a[100] > 2 && a[200] > 1 && a[620] < -4 && a[8000] > 5, a);
check('Body raises the low resonances, not the top', b[100] - a[100] > 3 && Math.abs(b[8000] - a[8000]) < 0.5, { a100: a[100], b100: b[100] });
check('Tone raises the top, not the body', c[8000] - a[8000] > 2.5 && Math.abs(c[100] - a[100]) < 0.5, { a8k: a[8000], c8k: c[8000] });
const y = run(P({ on: true, mode: 'acoustic', drive: 10, tone: 10, level: 10 }));
let pk = 0; for (const v of y) pk = Math.max(pk, Math.abs(v)); check('all knobs up: finite output', Number.isFinite(pk) && pk < 4, +pk.toFixed(2));
console.log(fails ? fails + ' FAILED' : 'ALL OK');
process.exit(fails ? 1 : 0);
