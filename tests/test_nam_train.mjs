// Our own NAM training (src/nam_train.js): the gradient equals the numeric one, a trained model exported as .nam plays
// the same in Vitrium's NAM engine (JS and WebAssembly), training learns an amp-like curve, and how fast it runs.
// Run: node tests/test_nam_train.mjs [--speed]
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { Worker } from 'worker_threads';
const here = path.dirname(fileURLToPath(import.meta.url));
const src = (f) => fs.readFileSync(path.join(here, '..', 'src', f), 'utf8');
const NAM = new Function(src('dsp_nam.js') + '\nreturn NAM;')();
const NT = new Function(src('nam_train.js') + '\nreturn NAMTrain;')();
let fails = 0;
const ok = (c, msg, info) => { console.log((c ? 'OK  ' : 'FAIL') + ' ' + msg + (info !== undefined ? '  (' + info + ')' : '')); if (!c) fails++; };
let seed = 11;
const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff * 2 - 1; };
const noise = (n, a) => Float32Array.from({ length: n }, () => a * rnd());

// 1) the plan matches the NAM engine's idea of the file (weights count, receptive field)
for (const size of Object.keys(NT.SIZES)) {
  const cfg = NT.config(size), pl = NT.plan(cfg), W = NT.init(pl, 3);
  let info = null;
  try { info = NAM.parse(JSON.stringify(NT.toNam(cfg, W, 48000, { name: 'test' }))).info; } catch (e) { info = { err: e.message }; }
  ok(info && !info.err && info.weights === pl.n, `${size}: a .nam file the engine accepts, ${pl.n} weights, receptive field ${pl.R}`, info && info.err);
}

// 2) gradient = numeric gradient (64-bit, nano, random weights made a bit larger so the tanh bends)
{
  const cfg = NT.config('nano'), pl = NT.plan(cfg), W64 = Float64Array.from(NT.init(pl, 5), (v, i) => (i === pl.hs ? 1 : 2.5 * v));
  const T = pl.S + 96, x = Float64Array.from(noise(T, 0.5)), tgt = Float64Array.from(noise(T, 0.3));
  const net = new NT.Net(pl, T, Float64Array), gy = new Float64Array(T), G = new Float64Array(pl.n);
  let den = 0; for (let t = pl.S; t < T; t++) den += tgt[t] * tgt[t];
  const loss = (w) => { const y = net.forward(w, x); let s = 0; for (let t = pl.S; t < T; t++) s += (y[t] - tgt[t]) ** 2; return s / den; };
  const y = net.forward(W64, x); NT.esrGrad(y, tgt, pl.S, T, den, gy); net.backward(W64, x, gy, G);
  // weights from every block: both arrays' rechannel, convs, mixins, 1x1s, biases, heads
  const idx = [];
  for (const a of pl.arrays) {
    idx.push(a.wr, a.wh, a.wh + a.H * a.C - 1); if (a.bias) idx.push(a.bh);
    for (const l of [0, Math.floor(a.layers.length / 2), a.layers.length - 1]) { const L = a.layers[l]; idx.push(L.wc, L.wc + 4, L.bc + 1, L.wm, L.w1 + 1, L.b1); }
  }
  let worst = 0, dot = 0, na = 0, nn = 0;
  for (const i of idx) {
    const e = 1e-6, w0 = W64[i]; W64[i] = w0 + e; const lp = loss(W64); W64[i] = w0 - e; const lm = loss(W64); W64[i] = w0;
    const num = (lp - lm) / (2 * e), an = G[i];
    worst = Math.max(worst, Math.abs(num - an) / Math.max(Math.abs(num), 1e-3)); dot += num * an; na += an * an; nn += num * num;
  }
  const cos = dot / Math.sqrt(na * nn);

  ok(cos > 0.999999 && worst < 1e-3, `gradient = numeric gradient at ${idx.length} weights in every block`, `cos ${cos.toFixed(6)}, worst ${(100 * worst).toFixed(2)} %`);
  ok(G[pl.hs] === 0, 'the head scale stays fixed (as in NAM)');
}

// 3) forward pass = Vitrium's NAM engine playing the exported file, sample for sample
for (const size of ['standard', 'feather']) {
  const cfg = NT.config(size), pl = NT.plan(cfg), W = NT.init(pl, 9);
  for (let i = 0; i < pl.n - 1; i++) W[i] *= 2;
  const T = pl.S + 3000, x = noise(T, 0.4), net = new NT.Net(pl, T), y = Float32Array.from(net.forward(W, x));
  const { spec } = NAM.parse(JSON.stringify(NT.toNam(cfg, W, 48000)));
  for (const js of [true, false]) {
    const m = NAM.create(spec, 256, { js }), out = new Float32Array(T);
    for (let s = 0; s < T; s += 256) m.process(x.subarray(s, Math.min(T, s + 256)), out.subarray(s, Math.min(T, s + 256)), Math.min(256, T - s));
    let d = 0, pk = 0; for (let t = pl.S; t < T; t++) { d = Math.max(d, Math.abs(out[t] - y[t])); pk = Math.max(pk, Math.abs(y[t])); }
    ok(d < 2e-5 * Math.max(1, pk) * (js ? 1 : 20), `${size}: the exported model plays what training computed (${js ? 'JavaScript' : 'WebAssembly'})`, `max diff ${d.toExponential(1)}, peak ${pk.toFixed(3)}`);
  }
}

// 3b) the WebAssembly SIMD version computes the same as the JavaScript one (forward and gradient)
for (const size of ['nano', 'lite', 'standard']) {
  const cfg = NT.config(size), pl = NT.plan(cfg), W = NT.init(pl, 4); for (let i = 0; i < pl.n - 1; i++) W[i] *= 1.5;
  const T = (pl.S + 1000 + 7) & ~7, x = noise(T, 0.4), tg = noise(T, 0.3), a = new NT.Net(pl, T), b = new NT.NetW(pl, T);
  const ya = Float32Array.from(a.forward(W, x)), yb = b.forward(W, x);
  let d = 0, pk = 0; for (let t = pl.S; t < T; t++) { d = Math.max(d, Math.abs(ya[t] - yb[t])); pk = Math.max(pk, Math.abs(ya[t])); }
  const gy = new Float32Array(T); let den = 0; for (let t = pl.S; t < T; t++) den += tg[t] ** 2;
  NT.esrGrad(ya, tg, pl.S, T, den, gy);
  const Ga = new Float64Array(pl.n), Gb = new Float64Array(pl.n); a.backward(W, x, gy, Ga); b.backward(W, x, gy, Gb);
  let gd = 0, gm = 0; for (let i = 0; i < pl.n; i++) { gd = Math.max(gd, Math.abs(Ga[i] - Gb[i])); gm = Math.max(gm, Math.abs(Ga[i])); }
  ok(d < 1e-5 * pk && gd < 1e-4 * gm, `${size}: WebAssembly = JavaScript (output and gradient)`, `output ${d.toExponential(1)}, gradient ${gd.toExponential(1)} of ${gm.toExponential(1)}`);
}

// 4) it learns: a feather model on an amp-like target (pre-emphasis, asymmetric clipping, a low-pass)
{
  const fs_ = 48000, n = 6 * fs_;
  const x = new Float32Array(n);
  { // plucked notes at several strengths + a little noise
    let buf = null, bi = 0, amp = 0.3;
    for (let i = 0; i < n; i++) {
      if (i % 12000 === 0) { const f = 82 * Math.pow(2, Math.floor((rnd() + 1) * 12) / 12); buf = new Float64Array(Math.round(fs_ / f)); for (let k = 0; k < buf.length; k++) buf[k] = rnd(); bi = 0; amp = 0.05 + 0.4 * Math.abs(rnd()); }
      const j = (bi + 1) % buf.length, v = buf[bi]; buf[bi] = 0.497 * (buf[bi] + buf[j]); bi = j; x[i] = amp * v + 0.002 * rnd();
    }
  }
  const y = new Float32Array(n);
  { let px = 0, lp = 0; for (let i = 0; i < n; i++) { const e = x[i] - 0.6 * px; px = x[i]; const c = Math.tanh(4 * e + 0.3) - Math.tanh(0.3); lp += 0.35 * (c - lp); y[i] = 0.5 * lp; } }
  const cfg = NT.config('feather'), pl = NT.plan(cfg), W = NT.init(pl, 1), ny = 2048, T = (pl.S + ny + 7) & ~7;
  const net = new NT.NetW(pl, T), gy = new Float32Array(T), G = new Float64Array(pl.n), opt = new NT.Adam(pl.n, 0.004);
  const valStart = 5 * fs_; // the last second is never trained on
  const starts = []; for (let s = 0; s + T <= valStart; s += ny) starts.push(s);
  const esrOn = (s0, cnt) => { // ESR over cnt segments from s0 on
    let num = 0, den = 0;
    for (let k = 0; k < cnt; k++) { const s = s0 + k * ny, out = net.forward(W, x.subarray(s, s + T)); for (let t = pl.S; t < T; t++) { const e = out[t] - y[s + t]; num += e * e; den += y[s + t] ** 2; } }
    return num / den;
  };
  const before = esrOn(valStart - pl.S, 15);
  const t0 = Date.now(); let steps = 0;
  while (Date.now() - t0 < 25000) {
    G.fill(0);
    const batch = Array.from({ length: 8 }, () => starts[Math.floor((rnd() + 1) / 2 * starts.length) % starts.length]);
    let den = 0; for (const s of batch) for (let t = pl.S; t < T; t++) den += y[s + t] ** 2;
    for (const s of batch) { const xs = x.subarray(s, s + T), out = net.forward(W, xs); NT.esrGrad(out, y.subarray(s, s + T), pl.S, T, den, gy); net.backward(W, xs, gy, G); }
    opt.step(W, G, pl.hs); steps++;
  }
  const after = esrOn(valStart - pl.S, 15);
  ok(after < 0.05 && after < before / 10, `it learns: ESR on unseen audio ${before.toFixed(3)} -> ${after.toFixed(4)} in 25 s (${steps} steps of 8 x ${ny})`);
}

// 5) the recording lines up with the signal: a fixed round trip (whole samples), and two clocks that drift apart
{
  const fs_ = 48000, sig = NT.signal(fs_, 7, { play: 4, val: 2 }), x = sig.x, n = x.length;
  const amp = new Float32Array(n); { let px = 0, lp = 0; for (let i = 0; i < n; i++) { const e = x[i] - 0.6 * px; px = x[i]; lp += 0.35 * (Math.tanh(4 * e + 0.3) - Math.tanh(0.3) - lp); amp[i] = -0.5 * lp; } } // an inverting "amp"
  const err = (r, from = sig.trainStart) => { let a = 0, b = 0; for (let t = from; t < sig.valEnd; t++) { a += (r.y[t] - amp[t]) ** 2; b += amp[t] ** 2; } return a / b; };
  { // same clock: 1234 samples late, plus a little hiss
    const y = new Float32Array(n + 4000); for (let t = 0; t < n; t++) y[t + 1234] = amp[t] + 1e-4 * rnd();
    const r = NT.align(sig, y);
    ok(r.ok && Math.abs(r.delay - 1234) < 0.5 && Math.abs(r.driftPpm) < 0.1 && r.invert && err(r) < 1e-6, 'align: finds the round trip to the sample and lines the recording up exactly',
      `delay ${r.delay.toFixed(2)}, drift ${r.driftPpm.toFixed(2)} ppm, chirps ${r.q0.toFixed(2)} / ${r.q1.toFixed(2)}, error ${r.ok ? err(r).toExponential(1) : '-'}`);
  }
  { // input clock 80 ppm fast: the recording slowly runs ahead (band-limited resampling of a 4x oversampled amp)
    const slope = 80e-6, d0 = 517, y = new Float32Array(n + 4000);
    for (let t = 0; t < y.length; t++) { // y(t) = amp(u), t = u + d0 + slope (u - middle of the first chirp), Lanczos
      const u = (t - d0 + slope * (sig.sync0 + sig.chirpLen / 2)) / (1 + slope), i0 = Math.floor(u), f = u - i0; let s = 0;
      for (let k = -15; k <= 16; k++) { const j = i0 + k; if (j < 0 || j >= n) continue; const v = k - f; s += amp[j] * (v === 0 ? 1 : (16 * Math.sin(Math.PI * v) * Math.sin(Math.PI * v / 16)) / (Math.PI * Math.PI * v * v)); }
      y[t] = s;
    }
    const r = NT.align(sig, y);
    const play = sig.trainEnd - 4 * fs_; // the playing part (sweeps and white noise reach up to the top of the band, where any resampler loses a little)
    ok(r.ok && Math.abs(r.driftPpm - 80) < 1 && err(r, play) < 1e-4 && err(r) < 3e-3, 'align: measures clock drift between output and input and resamples it away',
      `delay ${r.delay.toFixed(2)}, drift ${r.driftPpm.toFixed(2)} ppm, error on playing ${r.ok ? err(r, play).toExponential(1) : '-'}, on all ${r.ok ? err(r).toExponential(1) : '-'}`);
  }
  { // nothing came back (cable not connected)
    const r = NT.align(sig, Float32Array.from({ length: n + 4000 }, () => 1e-3 * rnd()));
    ok(!r.ok, 'align: silence / noise is reported as "the signal did not come back"', `chirps ${r.q0.toFixed(2)} / ${r.q1.toFixed(2)}`);
  }
}

// 6) training on several cores (node worker threads, as Web Workers in the page): learns, keeps the best, can be stopped
{
  const fs_ = 48000, sig = NT.signal(fs_, 3, { play: 6, val: 2 }), x = sig.x, y = new Float32Array(x.length);
  { let px = 0, lp = 0; for (let i = 0; i < x.length; i++) { const e = x[i] - 0.6 * px; px = x[i]; lp += 0.35 * (Math.tanh(4 * e + 0.3) - Math.tanh(0.3) - lp); y[i] = 0.5 * lp; } }
  const wcode = `const { parentPort } = require('worker_threads');\n${src('nam_train.js')}\nconst port = { postMessage: (m, t) => parentPort.postMessage(m, t) };\nparentPort.on('message', (d) => port.onmessage({ data: d }));\nNAMTrain.workerMain(port);`;
  const spawn = () => { const w = new Worker(wcode, { eval: true }), a = { onmessage: null, postMessage: (m, t) => w.postMessage(m, t), terminate: () => w.terminate() }; w.on('message', (d) => a.onmessage && a.onmessage({ data: d })); return a; };
  const prog = [];
  const tr = new NT.Trainer({ x, y, fs: fs_, size: 'feather', epochs: 6, workers: 2, spawn, train: [sig.trainStart, sig.trainEnd], val: [sig.valStart, sig.valEnd], onProgress: (i) => prog.push(i) });
  const r = await tr.run();
  const ends = prog.filter((i) => i.step === i.steps), first = ends[0], last = ends[ends.length - 1];
  let info = null; try { info = NAM.parse(JSON.stringify(NT.toNam(r.cfg, r.W, fs_, { name: 'trainer test', training: { validation_esr: r.esr } }))).info; } catch (e) { info = { err: e.message }; }
  ok(ends.length === 6 && last.val < first.val && r.esr <= Math.min(...ends.map((i) => i.val)) + 1e-9 && r.workers === 2, `Trainer: 2 workers, ${r.segments} segments, val ESR ${first.val.toFixed(3)} -> ${r.esr.toFixed(4)} in ${(r.ms / 1000).toFixed(0)} s, keeps the best epoch`);
  ok(info && !info.err && info.weights === NT.plan(r.cfg).n, 'Trainer: the result is a .nam file the engine accepts', info && info.err);
  const tr2 = new NT.Trainer({ x, y, fs: fs_, size: 'feather', epochs: 50, workers: 2, spawn, train: [sig.trainStart, sig.trainEnd], val: [sig.valStart, sig.valEnd],
    onProgress: (i) => { if (i.epoch === 2 && i.step === i.steps) tr2.stop(); } });
  const t0 = Date.now(), r2 = await tr2.run();
  ok(r2.epochs <= 3 && r2.W && Date.now() - t0 < 60000, 'Trainer: Stop ends early and still gives the best model so far', `${r2.epochs} epochs, ESR ${r2.esr.toFixed(4)}`);
}

// 7) speed: training throughput of each size on one core, and what that means for a 3-minute capture
if (process.argv.includes('--speed')) {
  for (const [size, Cls] of [['feather', NT.Net], ['nano', NT.NetW], ['feather', NT.NetW], ['lite', NT.NetW], ['standard', NT.NetW]]) {
    const cfg = NT.config(size), pl = NT.plan(cfg), W = NT.init(pl, 2), T = (pl.S + 8192 + 7) & ~7, ny = T - pl.S;
    const net = new Cls(pl, T), x = noise(T, 0.3), tgt = noise(T, 0.2), gy = new Float32Array(T), G = new Float64Array(pl.n);
    net.forward(W, x); NT.esrGrad(net.y, tgt, pl.S, T, 1, gy); net.backward(W, x, gy, G); // warm up
    const t0 = performance.now(); let k = 0;
    while (performance.now() - t0 < 4000) { net.forward(W, x); NT.esrGrad(net.y, tgt, pl.S, T, 1, gy); net.backward(W, x, gy, G); k++; }
    const perSample = (performance.now() - t0) / 1000 / (k * ny), epoch = perSample * 180 * 48000;
    console.log(`SPEED ${(Cls === NT.NetW ? 'wasm ' : 'js   ') + size.padEnd(8)} ${(1e9 * perSample).toFixed(0).padStart(6)} ns per sample; one epoch of 3 min = ${epoch.toFixed(0)} s on 1 core, 100 epochs on 6 cores = ${(100 * epoch / 6 / 60).toFixed(0)} min`);
  }
}

console.log(fails ? `${fails} training check(s) failed` : 'ALL OK');
process.exit(fails ? 1 : 0);
