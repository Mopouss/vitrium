// Checks of the Vitrium sound engine DSP host (run: node tests/test_live.mjs) – no sound card needed.
// 1) the zero-latency convolver equals direct convolution for any IR length / host block size
// 2) cross-fading to a new IR keeps the input history (no dropout)
// 3) the whole chain gives identical output for different buffer sizes and never produces NaN
// 4) speed: share of real time used per block (must stay far below 100 %)
import fs from 'fs';
import vm from 'vm';
import path from 'path';
import { fileURLToPath } from 'url';
import { Convolver, LiveChain, FFT, extractWorkletSource } from '../live/dsp_host.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const FS = 48000;
let fails = 0;
const check = (name, ok, info) => { console.log((ok ? 'OK  ' : 'FAIL') + ' ' + name + (info ? '  (' + info + ')' : '')); if (!ok) fails++; };

let seed = 1;
const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296 * 2 - 1; };
const noise = (n) => { const x = new Float32Array(n); for (let i = 0; i < n; i++) x[i] = rnd(); return x; };
function direct(x, h) {
  const y = new Float64Array(x.length);
  for (let t = 0; t < x.length; t++) { let s = 0; for (let m = 0; m < h.length && m <= t; m++) s += h[m] * x[t - m]; y[t] = s; }
  return y;
}
function runConv(conv, x, block) {
  const y = new Float32Array(x.length), yb = new Float32Array(block);
  for (let i = 0; i < x.length; i += block) {
    const n = Math.min(block, x.length - i);
    conv.process(x.subarray(i, i + n), yb, n);
    y.set(yb.subarray(0, n), i);
  }
  return y;
}
const relErr = (a, b) => { let e = 0, r = 0; for (let i = 0; i < a.length; i++) { e = Math.max(e, Math.abs(a[i] - b[i])); r = Math.max(r, Math.abs(b[i])); } return e / (r || 1); };
function fftConv(x, h) { // reference for long IRs: one big FFT (different code path than the partitioned one)
  let N = 1; while (N < x.length + h.length) N <<= 1;
  const f = new FFT(N), ar = new Float64Array(N), ai = new Float64Array(N), br = new Float64Array(N), bi = new Float64Array(N);
  ar.set(x); br.set(h); f.run(ar, ai, false); f.run(br, bi, false);
  for (let k = 0; k < N; k++) { const r = ar[k] * br[k] - ai[k] * bi[k], i = ar[k] * bi[k] + ai[k] * br[k]; ar[k] = r / N; ai[k] = i / N; }
  f.run(ar, ai, true);
  return ar.subarray(0, x.length);
}

// 1) exactness and zero latency
{
  let worst = 0, cases = 0;
  for (const L of [1, 50, 64, 65, 500, 512, 513, 2160, 9000]) {
    const h = noise(L).map((v, i) => v * Math.exp(-i / Math.max(8, L / 4)));
    const x = noise(Math.min(24000, L * 3 + 3000));
    const ref = direct(x, h);
    for (const block of [1, 37, 64, 128, 480, 1000]) {
      const c = new Convolver(FS, 1); c.setIRSync(h);
      worst = Math.max(worst, relErr(runConv(c, x, block), ref)); cases++;
    }
  }
  check('partitioned convolution = direct convolution (all IR lengths and block sizes)', worst < 1e-5, `${cases} cases, worst rel. error ${worst.toExponential(1)}`);
  let worstL = 0, casesL = 0;
  for (const L of [4097, 5000, 20000, 61000]) { // room-mic lengths: all three FFT stages incl. the spread-out ones
    const h = noise(L).map((v, i) => v * Math.exp(-i / (L / 5)));
    const x = noise(L + 12000), ref = fftConv(x, h);
    for (const block of [64, 100, 128, 480, 1024]) {
      const c = new Convolver(FS, 2.3); c.setIRSync(h);
      worstL = Math.max(worstL, relErr(runConv(c, x, block), ref)); casesL++;
    }
  }
  check('long IRs (up to 1.3 s, room mic) = one-big-FFT convolution', worstL < 1e-5, `${casesL} cases, worst rel. error ${worstL.toExponential(1)}`);
  const h = noise(3000), imp = new Float32Array(4000); imp[0] = 1;
  const c = new Convolver(FS, 1); c.setIRSync(h);
  const y = runConv(c, imp, 128);
  check('impulse comes out at sample 0 (no added latency)', relErr(y.subarray(0, 3000), h) < 1e-6 && Math.abs(y[3500]) < 1e-9);
}
// 2) switching IR: after the 40 ms fade the output is exactly the new IR applied to the whole history
{
  const h1 = noise(2160).map((v, i) => v * Math.exp(-i / 300)), h2 = noise(2160).map((v, i) => v * Math.exp(-i / 500));
  const x = noise(20000), c = new Convolver(FS, 1); c.setIRSync(h1);
  const y = new Float32Array(x.length), yb = new Float32Array(100);
  let W = 0;
  for (let i = 0; i < x.length; i += 100) { if (i === 8000) { c.setIRSync(h2); W = c.sets[c.sets.length - 1].warm; } c.process(x.subarray(i, i + 100), yb, 100); y.set(yb, i); }
  const r1 = direct(x, h1), r2 = direct(x, h2), done = 8000 + W + 100 + 1921;
  check('IR change: old IR until the new one has warmed up', relErr(y.subarray(1000, 8000 + W), r1.subarray(1000, 8000 + W)) < 1e-5, `warm-up ${W} samples`);
  check('IR change: after warm-up + 40 ms fade = new IR incl. history (no gap)', relErr(y.subarray(done, 20000), r2.subarray(done, 20000)) < 1e-5);
  let worstMid = 0; // during the fade the output is a blend of the two exact results
  for (let i = 8000; i < done; i++) { const lo = Math.min(r1[i], r2[i]), hi = Math.max(r1[i], r2[i]); worstMid = Math.max(worstMid, Math.max(0, lo - y[i], y[i] - hi)); }
  check('IR change: smooth blend in between', worstMid < 1e-5, `max outside the blend ${worstMid.toExponential(1)}`);
  // long IRs: switch while the spread-out FFT jobs are half done (new IR must join them)
  const g1 = noise(30000).map((v, i) => v * Math.exp(-i / 6000)), g2 = noise(40000).map((v, i) => v * Math.exp(-i / 9000));
  const xl = noise(80000), cl = new Convolver(FS, 2.3); cl.setIRSync(g1);
  const yl = new Float32Array(xl.length), ybl = new Float32Array(128);
  let WL = 0;
  for (let i = 0; i < xl.length; i += 128) { if (i === 30080) { cl.setIRSync(g2); WL = cl.sets[cl.sets.length - 1].warm; } cl.process(xl.subarray(i, i + 128), ybl, 128); yl.set(ybl, i); }
  const q1 = fftConv(xl, g1), q2 = fftConv(xl, g2), doneL = 30080 + WL + 128 + 1921;
  let worstL = 0;
  for (let i = 30080; i < doneL; i++) { const lo = Math.min(q1[i], q2[i]), hi = Math.max(q1[i], q2[i]); worstL = Math.max(worstL, Math.max(0, lo - yl[i], yl[i] - hi)); }
  check('IR change with long IRs (spread FFT jobs): clean blend, then exact new IR', worstL < 1e-5 && relErr(yl.subarray(doneL), q2.subarray(doneL)) < 1e-5, `warm-up ${WL} samples`);
}

// shared setup: worklet code from the built page + a realistic cabinet IR from CabSim
const html = fs.readFileSync(path.join(here, '..', 'Vitrium.html'), 'utf8');
const src = extractWorkletSource(html);
const cabCode = fs.readFileSync(path.join(here, '..', 'src', 'cabsim.js'), 'utf8') + ';globalThis.CabSim=CabSim;';
const vctx = { console, Math, Float64Array, Float32Array, Uint32Array, Array, Object, performance };
vm.createContext(vctx); vm.runInContext(cabCode, vctx);
const MIC = { on: true, type: 'd57', x: 0.25, y: 0.08, dist: 0.01, tilt: 0, back: false, spk: 0, level: 0, invert: false };
const cab = (room) => ({ mode: 'sim', cab: '4x12', speaker: 'v30', align: true, lowCut: 80, highCut: 9000, irLevel: 0, micA: { ...MIC },
  micB: { ...MIC, on: false }, room: { on: room, level: -12, size: 'large', dist: 3 } });
const params = (over) => {
  const p = { io: { channel: 'L' }, input: { gain: 0 }, gate: { on: true, thresh: -58, release: 60 }, comp: { on: false, sustain: 4, attack: 10, level: 0 },
    drive: { on: true, mode: 'od', drive: 1, tone: 6, level: 8 },
    amp: { model: 'brit800', pa: 'auto', gain: 7.5, bass: 5, mid: 6.5, treble: 6.5, presence: 6.5, depth: 5, master: 5, level: 5, geq: [0, 0, 0, 0, 0] },
    cab: cab(false), eq: { on: false, bands: [0, 0, 0, 0, 0, 0, 0], level: 0 }, doubler: { on: true, width: 80, time: 19 },
    mod: { on: false, mode: 'chorus', rate: 0.8, depth: 5, mix: 5 }, delay: { on: false, mode: 'stereo', time: 380, feedback: 30, mix: 25, tone: 6 },
    reverb: { on: true, decay: 1.3, predelay: 15, tone: 6, mix: 8 }, master: { volume: -8 } };
  return Object.assign(p, over || {});
};
function guitar(n) { // plucked strings (Karplus-Strong), stereo interleaved, guitar on the left input; same every call
  let s = 12345;
  const r = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296 * 2 - 1; };
  const x = new Float32Array(n * 2), notes = [82.41, 110, 146.83, 196, 246.94, 329.63];
  let buf = null, bi = 0;
  for (let i = 0; i < n; i++) {
    if (i % 24000 === 0) { const f = notes[(i / 24000) % notes.length]; buf = new Float64Array(Math.round(FS / f)); for (let k = 0; k < buf.length; k++) buf[k] = r(); bi = 0; }
    const j2 = (bi + 1) % buf.length, v = buf[bi]; buf[bi] = 0.498 * (buf[bi] + buf[j2]); bi = j2;
    x[2 * i] = 0.3 * v; x[2 * i + 1] = 0.01 * r();
  }
  return x;
}
function render(p, irRoom, block, n, timing) {
  const ch = new LiveChain(src, FS);
  ch.setParams(p);
  const ir = vctx.CabSim.build(p.cab, FS).ir;
  ch.sim.setIRSync(ir); ch.route();
  const x = guitar(n), out = new Float32Array(n * 2), ob = new Float32Array(block * 2);
  const times = [];
  for (let i = 0; i < n; i += block) {
    const m = Math.min(block, n - i);
    const t0 = performance.now();
    ch.process(x.subarray(2 * i, 2 * (i + m)), 2, ob, 2, m);
    if (timing) times.push(performance.now() - t0);
    out.set(ob.subarray(0, 2 * m), 2 * i);
  }
  return { out, times, irLen: ir.length };
}
// 3) chain
{
  const n = FS * 3;
  const a = render(params(), false, 128, n).out, b = render(params(), false, 37, n).out, c = render(params(), false, 480, n).out;
  let d1 = 0, d2 = 0, pk = 0, bad = 0;
  for (let i = 0; i < a.length; i++) { d1 = Math.max(d1, Math.abs(a[i] - b[i])); d2 = Math.max(d2, Math.abs(a[i] - c[i])); pk = Math.max(pk, Math.abs(a[i])); if (!Number.isFinite(a[i])) bad++; }
  check('chain: same sound for buffer 128 / 37 / 480', d1 < 1e-6 && d2 < 1e-6, `max diff ${Math.max(d1, d2).toExponential(1)}`);
  check('chain: no NaN, sensible level', bad === 0 && pk > 0.02 && pk <= 1, `peak ${(20 * Math.log10(pk)).toFixed(1)} dBFS`);
  for (const model of ['usclean', 'britcrunch', 'calimark', 'calirecto', 'modern']) {
    const p = params(); p.amp = { ...p.amp, model, gain: 10, master: 10, bass: 10, treble: 10 };
    const o = render(p, false, 128, FS).out;
    let nb = 0, mx = 0; for (let i = 0; i < o.length; i++) { if (!Number.isFinite(o[i])) nb++; mx = Math.max(mx, Math.abs(o[i])); }
    check(`chain: ${model} maxed out stays finite and limited`, nb === 0 && mx <= 1.0001, `peak ${mx.toFixed(3)}`);
  }
  const p = params(); p.cab = { ...p.cab, mode: 'off' };
  const ch = new LiveChain(src, FS); ch.setParams(p);
  const x = guitar(FS), ob = new Float32Array(256); let pk2 = 0;
  for (let i = 0; i < FS; i += 128) { ch.process(x.subarray(2 * i, 2 * i + 256), 2, ob, 2, 128); for (const v of ob) pk2 = Math.max(pk2, Math.abs(v)); }
  check('chain: cabinet off (direct signal) passes sound', pk2 > 0.01);
}
// 4) speed
for (const [room, block] of [[false, 128], [true, 128], [true, 64]]) {
  const p = params(); p.cab = cab(room);
  const r = render(p, room, block, FS * 6, true);
  const t = r.times.slice(20).sort((a, b) => a - b), period = 1000 * block / FS;
  const avg = t.reduce((s, v) => s + v, 0) / t.length, p99 = t[Math.floor(t.length * 0.99)], max = t[t.length - 1];
  check(`speed: buffer ${block}${room ? ', room mic (IR ' + (r.irLen / FS).toFixed(2) + ' s)' : ''}: avg < 35 % of real time`, avg / period < 0.35,
    `avg ${(100 * avg / period).toFixed(1)} %, p99 ${(100 * p99 / period).toFixed(0)} %, max ${(100 * max / period).toFixed(0)} % of ${period.toFixed(2)} ms`);
}

console.log(fails ? `${fails} live check(s) FAILED` : 'all live checks passed');
process.exit(fails ? 1 : 0);
