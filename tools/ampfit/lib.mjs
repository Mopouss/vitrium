// shared helpers for comparing Vitrium's circuit amps with NAM captures of real amps (analysis only)
import fs from 'fs';
import vm from 'vm';
import { fileURLToPath } from 'url';
export const SRC = fileURLToPath(new URL('../../src/', import.meta.url));
export const FS = 48000;
export const NAM = new Function(fs.readFileSync(SRC + 'dsp_nam.js', 'utf8') + '\nreturn NAM;')();
export function loadAmps(srcDir = SRC) {
  const code = ['dsp_common.js', 'dsp_tube.js', 'dsp_tonestack.js', 'dsp_amp.js', 'dsp_nam.js', 'worklet.js'].map((f) => fs.readFileSync(srcDir + f, 'utf8')).join('\n');
  const registry = {};
  const ctx = { sampleRate: FS, console, Math, Float32Array, Float64Array, Int32Array, Uint8Array, Array, Map, Object, JSON, Number, isFinite, WebAssembly,
    AudioWorkletProcessor: class { constructor() { this.port = { postMessage() {}, onmessage: null }; } }, registerProcessor: (n, c) => { registry[n] = c; }, Function };
  ctx.globalThis = ctx; vm.createContext(ctx); vm.runInContext(code, ctx);
  return { Amp: registry['gitamp-amp'], AMPS: vm.runInContext('AMPS', ctx) };
}
// our amp alone (no pedals, no cab): knobs k = { model, gain, bass, mid, treble, presence, depth, master, inDb }
export function runAmp(Amp, k, x) {
  const p = { input: { gain: k.inDb || 0, nr: 0 }, gate: { on: false }, comp: { on: false }, wah: { on: false }, pitch: { on: false }, drive: { on: false },
    amp: { model: k.model, gain: k.gain, bass: k.bass, mid: k.mid, treble: k.treble, presence: k.presence, depth: k.depth ?? 4, master: k.master ?? 5, level: 5, pa: 'auto', geq: [k.g0 || 0, k.g1 || 0, k.g2 || 0, k.g3 || 0, k.g4 || 0] } };
  const a = new Amp({ processorOptions: { params: p } }), y = new Float32Array(x.length);
  for (let i = 0; i < x.length; i += 128) a.process([[x.subarray(i, i + 128)]], [[y.subarray(i, i + 128)]]);
  return y;
}
export function loadCapture(file) {
  const { spec } = NAM.parse(fs.readFileSync(file, 'utf8'));
  return spec;
}
export function runNam(spec, x, inDb = 0) {
  const m = NAM.create(spec, 512), y = new Float32Array(x.length), z = new Float32Array(512), g = Math.pow(10, inDb / 20), xb = new Float32Array(512);
  for (let s = 0; s < m.prewarm; s += 512) { z.fill(0); m.process(z, z, Math.min(512, m.prewarm - s)); }
  for (let s = 0; s < x.length; s += 512) { const k = Math.min(512, x.length - s); for (let i = 0; i < k; i++) xb[i] = x[s + i] * g; m.process(xb, y.subarray(s, s + k), k); }
  return y;
}
// a multi-sine: integer-Hz tones, log spaced 50 Hz - 9 kHz, fixed random phases; each tone at amplitude a
export const TONES = (() => { const t = []; for (let i = 0; i < 28; i++) { let f = Math.round(50 * Math.pow(9000 / 50, i / 27)); while (t.includes(f)) f++; t.push(f); } return t; })();
export function multiSine(a, sec = 1.5) {
  const n = Math.round(FS * sec), x = new Float32Array(n); let s = 11;
  const ph = TONES.map(() => { s = (s * 16807) % 2147483647; return 2 * Math.PI * s / 2147483647; });
  for (let i = 0; i < n; i++) { let v = 0; for (let k = 0; k < TONES.length; k++) v += Math.sin(2 * Math.PI * TONES[k] * i / FS + ph[k]); x[i] = a * v * Math.min(1, i / 2400); }
  return x;
}
// magnitude (dB) at each tone over the last second (exactly 1 s = whole cycles of every integer-Hz tone)
export function toneDb(y, x) {
  const n0 = y.length - FS, out = [];
  for (const f of TONES) {
    let yr = 0, yi = 0, xr = 0, xi = 0;
    for (let i = n0; i < y.length; i++) { const c = Math.cos(2 * Math.PI * f * i / FS), s = Math.sin(2 * Math.PI * f * i / FS); yr += y[i] * c; yi += y[i] * s; xr += x[i] * c; xi += x[i] * s; }
    out.push(20 * Math.log10(Math.hypot(yr, yi) / Math.hypot(xr, xi) + 1e-12));
  }
  return out;
}
export const center = (v) => { const m = v.reduce((s, a) => s + a, 0) / v.length; return v.map((a) => a - m); };
// a plucked chord (E2 B2 E3 G#3), Karplus-Strong, peak about 'a'
export function pluck(a = 0.3, sec = 2) {
  const n = Math.round(FS * sec), x = new Float32Array(n);
  for (const [f, t0] of [[82.4, 0], [123.5, 0.01], [164.8, 0.02], [207.7, 0.03]]) { const L = Math.round(FS / f), buf = new Float32Array(L); let s = 7 + L; for (let i = 0; i < L; i++) { s = (s * 16807) % 2147483647; buf[i] = s / 2147483647 - 0.5; }
    const o = Math.round(t0 * FS); for (let i = o; i < n; i++) { const j = (i - o) % L, k = (j + 1) % L, v = buf[j]; buf[j] = 0.997 * 0.5 * (buf[j] + buf[k]); x[i] += v; } }
  let pk = 0; for (const v of x) pk = Math.max(pk, Math.abs(v)); for (let i = 0; i < n; i++) x[i] *= a / pk;
  return x;
}
// long-term spectrum in 1/3-octave bands 63 Hz - 10 kHz (dB), from a Hann-windowed 4096 FFT average
const BANDS = []; for (let b = 0; b < 23; b++) BANDS.push(63 * Math.pow(2, b / 3));
export { BANDS };
function fft(re, im) { const n = re.length; for (let i = 1, j = 0; i < n; i++) { let b = n >> 1; for (; j & b; b >>= 1) j ^= b; j ^= b; if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; } }
  for (let len = 2; len <= n; len <<= 1) { const a = -2 * Math.PI / len, wr = Math.cos(a), wi = Math.sin(a); for (let i = 0; i < n; i += len) { let cr = 1, ci = 0; for (let j = 0; j < len / 2; j++) { const ur = re[i + j], ui = im[i + j], vr = re[i + j + len / 2] * cr - im[i + j + len / 2] * ci, vi = re[i + j + len / 2] * ci + im[i + j + len / 2] * cr; re[i + j] = ur + vr; im[i + j] = ui + vi; re[i + j + len / 2] = ur - vr; im[i + j + len / 2] = ui - vi; const t = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = t; } } } }
export function ltas(y, from = 4800) {
  const N = 4096, P = new Float64Array(N / 2); let cnt = 0;
  for (let s = from; s + N <= y.length; s += N / 2) { const re = new Float64Array(N), im = new Float64Array(N); for (let i = 0; i < N; i++) re[i] = y[s + i] * (0.5 - 0.5 * Math.cos(2 * Math.PI * i / N)); fft(re, im); for (let k = 0; k < N / 2; k++) P[k] += re[k] * re[k] + im[k] * im[k]; cnt++; }
  return BANDS.map((fc) => { const lo = fc / Math.pow(2, 1 / 6), hi = fc * Math.pow(2, 1 / 6); let e = 0; for (let k = Math.ceil(lo * N / FS); k <= Math.floor(hi * N / FS); k++) e += P[k]; return 10 * Math.log10(e / cnt + 1e-20); });
}
export const rms = (y, from = 4800) => { let s = 0; for (let i = from; i < y.length; i++) s += y[i] * y[i]; return Math.sqrt(s / (y.length - from)); };
// harmonics of a 220 Hz sine: H2..H6 in dB against H1
export function harm(y) {
  const n0 = y.length - FS, H = [];
  for (let h = 1; h <= 6; h++) { const f = 220 * h; let r = 0, i2 = 0; for (let i = n0; i < y.length; i++) { r += y[i] * Math.cos(2 * Math.PI * f * i / FS); i2 += y[i] * Math.sin(2 * Math.PI * f * i / FS); } H.push(Math.hypot(r, i2)); }
  return H.slice(1).map((v) => 20 * Math.log10(v / H[0] + 1e-12));
}
export function sine(a, f = 220, sec = 1.5) { const n = Math.round(FS * sec), x = new Float32Array(n); for (let i = 0; i < n; i++) x[i] = a * Math.sin(2 * Math.PI * f * i / FS) * Math.min(1, i / 2400); return x; }
