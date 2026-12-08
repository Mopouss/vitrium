// NAM captures (src/dsp_nam.js): the plain JS and the WebAssembly SIMD WaveNet against a plain per-sample reference written
// straight from the NAM core semantics (NeuralAmpModelerCore, MIT), LSTM / Linear, file parsing and errors, the CPU cost,
// and the NAM amp inside the real amp processor (built Vitrium.html): silence without a model, loading while playing,
// the level (measured once with NAM.measure, or the file's loudness), knobs. run: node tests/test_nam.mjs   (after python build.py)
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { extractWorkletSource, loadProcessors, LiveChain } from '../live/dsp_host.mjs';
const here = path.dirname(fileURLToPath(import.meta.url));
const NAM = new Function(fs.readFileSync(path.join(here, '..', 'src', 'dsp_nam.js'), 'utf8') + '\nreturn NAM;')();
let fails = 0;
const ok = (c, msg) => { console.log((c ? 'OK  ' : 'FAIL') + ' ' + msg); if (!c) fails++; };
let seed = 7;
const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff * 2 - 1; };
ok(NAM.simdOk(), 'WebAssembly SIMD is available here');
const ft = (x) => { const ax = Math.abs(x), x2 = x * x; return x * (2.45550750702956 + 2.45550750702956 * ax + (0.893229853513558 + 0.821226666969744 * ax) * x2) / (2.44506634652299 + (2.44506634652299 + x2) * Math.abs(x + 0.814642734961073 * x * ax)); };
const actRef = (j, v) => { const name = typeof j === 'string' ? j : j.type; return name === 'LeakyReLU' && typeof j === 'object' && j.negative_slope !== undefined ? (v < 0 ? j.negative_slope * v : v) : actName(name, v); };
const actName = (name, v) => name === 'Tanh' ? ft(v) : name === 'ReLU' ? Math.max(0, v) : name === 'Hardtanh' ? Math.max(-1, Math.min(1, v))
  : name === 'Sigmoid' ? 1 / (1 + Math.exp(-v)) : name === 'LeakyReLU' ? (v < 0 ? 0.01 * v : v) : name === 'SiLU' ? v / (1 + Math.exp(-v)) : NaN;

// ---- plain reference: whole signal at once, layer by layer, sample by sample ----
// classic keys (kernel_size, head_size, head_bias) or the A2 ones (kernel_sizes, activation per layer, head: { out_channels,
// kernel_size, bias, head_dilation } = a causal convolution over the head inputs, NAM's Conv1D like the layers')
const headOf = (lc) => (lc.head ? { n: lc.head.out_channels, bias: !!lc.head.bias, K: lc.head.kernel_size ?? 1, d: lc.head.head_dilation ?? 1 } : { n: lc.head_size, bias: !!lc.head_bias, K: 1, d: 1 });
function refWaveNet(cfg, w, x) {
  const N = x.length; let p = 0; const nx = () => w[p++];
  const arrays = cfg.layers.map((lc) => {
    const C = lc.channels, ins = lc.input_size, g = !!lc.gated, Z = g ? 2 * C : C, hd = headOf(lc);
    const a = { C, ins, head: hd.n, bias: hd.bias, hK: hd.K, hD: hd.d, gated: g, layers: [] };
    a.wr = []; for (let c = 0; c < C; c++) { a.wr.push([]); for (let i = 0; i < ins; i++) a.wr[c].push(nx()); }
    for (const [l, d] of lc.dilations.entries()) {
      const Kk = lc.kernel_sizes ? lc.kernel_sizes[l] : lc.kernel_size;
      const L = { d, K: Kk, act: Array.isArray(lc.activation) ? lc.activation[l] : lc.activation, wc: [], bc: [], wm: [], w1: [], b1: [] };
      for (let o = 0; o < Z; o++) { L.wc.push([]); for (let i = 0; i < C; i++) { L.wc[o].push([]); for (let k = 0; k < Kk; k++) L.wc[o][i].push(nx()); } }
      for (let o = 0; o < Z; o++) L.bc.push(nx());
      for (let o = 0; o < Z; o++) L.wm.push(nx());
      for (let o = 0; o < C; o++) { L.w1.push([]); for (let i = 0; i < C; i++) L.w1[o].push(nx()); }
      for (let o = 0; o < C; o++) L.b1.push(nx());
      a.layers.push(L);
    }
    a.wh = []; for (let h = 0; h < a.head; h++) { a.wh.push([]); for (let o = 0; o < C; o++) { a.wh[h].push([]); for (let k = 0; k < a.hK; k++) a.wh[h][o].push(nx()); } }
    a.bh = []; if (a.bias) for (let h = 0; h < a.head; h++) a.bh.push(nx());
    return a;
  });
  const scale = nx();
  if (p !== w.length) throw new Error('ref weight count ' + p + ' vs ' + w.length);
  let inp = [Array.from(x)], headIn = null;
  for (const a of arrays) {
    const C = a.C;
    if (!headIn) headIn = Array.from({ length: C }, () => new Array(N).fill(0));
    let Lin = Array.from({ length: C }, (_, c) => { const r = new Array(N); for (let t = 0; t < N; t++) { let s = 0; for (let i = 0; i < a.ins; i++) s += a.wr[c][i] * inp[i][t]; r[t] = s; } return r; });
    for (const L of a.layers) {
      const Z = a.gated ? 2 * C : C, z = Array.from({ length: Z }, () => new Array(N).fill(0));
      for (let o = 0; o < Z; o++) for (let t = 0; t < N; t++) {
        let s = L.bc[o] + L.wm[o] * x[t];
        for (let i = 0; i < C; i++) for (let k = 0; k < L.K; k++) { const tt = t - L.d * (L.K - 1 - k); if (tt >= 0) s += L.wc[o][i][k] * Lin[i][tt]; }
        z[o][t] = s;
      }
      for (let o = 0; o < C; o++) for (let t = 0; t < N; t++) z[o][t] = actRef(L.act, z[o][t]);
      if (a.gated) for (let o = 0; o < C; o++) for (let t = 0; t < N; t++) z[o][t] *= 1 / (1 + Math.exp(-z[C + o][t]));
      for (let o = 0; o < C; o++) for (let t = 0; t < N; t++) headIn[o][t] += z[o][t];
      Lin = Array.from({ length: C }, (_, o) => { const r = new Array(N); for (let t = 0; t < N; t++) { let s = Lin[o][t] + L.b1[o]; for (let i = 0; i < C; i++) s += L.w1[o][i] * z[i][t]; r[t] = s; } return r; });
    }
    const hOut = Array.from({ length: a.head }, (_, h) => {
      const r = new Array(N);
      for (let t = 0; t < N; t++) {
        let s = a.bias ? a.bh[h] : 0;
        for (let o = 0; o < C; o++) for (let k = 0; k < a.hK; k++) { const tt = t - a.hD * (a.hK - 1 - k); if (tt >= 0) s += a.wh[h][o][k] * headIn[o][tt]; }
        r[t] = s;
      }
      return r;
    });
    inp = Lin; headIn = hOut;
  }
  return headIn[0].map((v) => scale * v);
}
function refLSTM(cfg, w, x) {
  const H = cfg.hidden_size, nl = cfg.num_layers; let p = 0; const nx = () => w[p++];
  const sg = (v) => 0.5 * (ft(0.5 * v) + 1);
  const Ls = [];
  for (let l = 0; l < nl; l++) {
    const inN = l ? H : 1, cols = inN + H, W = [];
    for (let r = 0; r < 4 * H; r++) { W.push([]); for (let j = 0; j < cols; j++) W[r].push(nx()); }
    const b = []; for (let r = 0; r < 4 * H; r++) b.push(nx());
    const h = []; for (let i = 0; i < H; i++) h.push(nx());
    const c = []; for (let i = 0; i < H; i++) c.push(nx());
    Ls.push({ inN, W, b, h, c });
  }
  const hw = []; for (let i = 0; i < H; i++) hw.push(nx()); const hb = nx();
  return Array.from(x, (v) => {
    let inp = [v];
    for (const L of Ls) {
      const xh = inp.concat(L.h), g = L.W.map((row, r) => row.reduce((s, wv, j) => s + wv * xh[j], L.b[r]));
      for (let i = 0; i < H; i++) L.c[i] = sg(g[H + i]) * L.c[i] + sg(g[i]) * ft(g[2 * H + i]);
      L.h = L.h.map((_, i) => sg(g[3 * H + i]) * ft(L.c[i]));
      inp = L.h;
    }
    return inp.reduce((s, hv, i) => s + hw[i] * hv, hb);
  });
}

function runBlocks(model, x, B) { // float32 in and out, like the audio thread
  const y = new Float64Array(x.length), xb = new Float32Array(B), yb = new Float32Array(B);
  for (let s = 0; s < x.length; s += B) {
    const n = Math.min(B, x.length - s);
    for (let t = 0; t < n; t++) xb[t] = x[s + t];
    model.process(xb, yb, n);
    for (let t = 0; t < n; t++) y[s + t] = yb[t];
  }
  return y;
}
const maxDiff = (a, b) => { let m = 0; for (let i = 0; i < a.length; i++) m = Math.max(m, Math.abs(a[i] - b[i])); return m; };
const peak = (a) => { let m = 0; for (const v of a) m = Math.max(m, Math.abs(v)); return m; };
function wnCount(cfg) {
  let n = 1;
  for (const lc of cfg.layers) {
    const C = lc.channels, Z = lc.gated ? 2 * C : C, hd = headOf(lc);
    n += C * lc.input_size + hd.n * C * hd.K + (hd.bias ? hd.n : 0);
    lc.dilations.forEach((d, l) => { n += Z * C * (lc.kernel_sizes ? lc.kernel_sizes[l] : lc.kernel_size) + Z + Z * lc.condition_size + C * C + C; });
  }
  return n;
}
const f32 = (a) => Array.from(Float32Array.from(a)); // what a .nam file gives after loading

// 1) analytic: one channel, kernel 2, dilation 3 -> y = s*wh*(w0*x[t-3] + w1*x[t] + b + wm*x[t])
for (const js of [true, false]) {
  const cfg = { layers: [{ input_size: 1, condition_size: 1, head_size: 1, channels: 1, kernel_size: 2, dilations: [3], activation: 'Hardtanh', gated: false, head_bias: false }], head: null, head_scale: 1 };
  const w = [1, 0.2, 0.5, 0.01, 0.3, 0.7, 0.05, 2, 0.5]; // wr, conv k0 k1, conv bias, mixin, 1x1 w b, head w, head scale
  const m = NAM.create({ architecture: 'WaveNet', config: cfg, weights: w }, 16, { js });
  const y = runBlocks(m, Array.from({ length: 8 }, (_, i) => (i ? 0 : 0.1)), 8);
  const want = [1 * (0.5 * 0.1 + 0.01 + 0.3 * 0.1), 1 * 0.01, 0.01, 0.2 * 0.1 + 0.01, 0.01, 0.01, 0.01, 0.01].map((v) => v * 2 * 0.5);
  ok(maxDiff(y, want) < 1e-6, `${m.kind}: analytic kernel order and dilation ` + Array.from(y, (v) => v.toFixed(4)).join(' '));
}
// 1b) analytic A2 head: one channel, 1x1 layer, head kernel 2 with dilation 2 -> y = s*(h0*z[t-2] + h1*z[t] + hb)
for (const js of [true, false]) {
  const cfg = { layers: [{ input_size: 1, condition_size: 1, channels: 1, kernel_sizes: [1], dilations: [1], activation: [{ type: 'LeakyReLU', negative_slope: 0.01 }],
    gating_mode: ['none'], head: { out_channels: 1, kernel_size: 2, bias: true, head_dilation: 2 } }], head: null, head_scale: 2 };
  const w = [1, 1, 0, 0, 0, 0, 0.25, 1, 0.05, 2]; // wr, conv, conv bias, mixin, 1x1 w b, head k0 k1, head bias, head scale
  const m = NAM.create({ architecture: 'WaveNet', config: cfg, weights: w }, 16, { js });
  const y = runBlocks(m, [0.1, 0, 0, 0, -0.2, 0, 0, 0], 3);
  const z = [0.1, 0, 0, 0, -0.002, 0, 0, 0], want = z.map((v, t) => 2 * (0.25 * (t >= 2 ? z[t - 2] : 0) + v + 0.05));
  ok(maxDiff(y, want) < 1e-6, `${m.kind}: A2 head kernel order and dilation ` + Array.from(y, (v) => v.toFixed(4)).join(' '));
}
// 2) random models vs the reference, several block sizes (maxBlock 256, so 1000 is played in pieces)
const L1 = (o) => Object.assign({ input_size: 1, condition_size: 1, kernel_size: 3, gated: false, head_bias: false }, o);
const cases = [
  { name: '2 arrays, tanh', layers: [L1({ head_size: 3, channels: 4, dilations: [1, 2, 4, 8], activation: 'Tanh' }), L1({ input_size: 4, head_size: 1, channels: 3, dilations: [1, 2, 4], activation: 'Tanh', head_bias: true })] },
  { name: 'gated, kernel 2', layers: [L1({ head_size: 2, channels: 3, kernel_size: 2, dilations: [1, 3, 9], activation: 'Tanh', gated: true, head_bias: true }), L1({ input_size: 3, head_size: 1, channels: 2, kernel_size: 2, dilations: [2, 5], activation: 'ReLU' })] },
  { name: 'odd sizes, hardtanh/leaky, kernel 4/1', layers: [L1({ head_size: 5, channels: 6, kernel_size: 4, dilations: [1, 7, 33], activation: 'Hardtanh' }), L1({ input_size: 6, head_size: 1, channels: 5, kernel_size: 1, dilations: [1, 1], activation: 'LeakyReLU', head_bias: true })] },
  { name: 'A2: kernels per layer, leaky 0.01, head kernel 16', layers: [{ input_size: 1, condition_size: 1, channels: 4, kernel_sizes: [6, 6, 15, 6], dilations: [1, 7, 13, 41],
    activation: Array(4).fill({ type: 'LeakyReLU', negative_slope: 0.01 }), gating_mode: Array(4).fill('none'), head: { out_channels: 1, kernel_size: 16, bias: true } }] },
  { name: 'A2 heads in 2 arrays (kernel 3 dil 2, kernel 4 dil 3), slope 0.2', layers: [
    { input_size: 1, condition_size: 1, channels: 3, kernel_sizes: [3, 5], dilations: [1, 4], activation: { type: 'LeakyReLU', negative_slope: 0.2 }, head: { out_channels: 2, kernel_size: 3, bias: false, head_dilation: 2 } },
    { input_size: 3, condition_size: 1, channels: 2, kernel_sizes: [2, 2], dilations: [3, 9], activation: 'Tanh', head: { out_channels: 1, kernel_size: 4, bias: true, head_dilation: 3 } }] },
  { name: '3 arrays, sigmoid/silu in JS', layers: [L1({ head_size: 2, channels: 5, dilations: [1, 2], activation: 'Sigmoid' }), L1({ input_size: 5, head_size: 3, channels: 2, dilations: [4, 8], activation: 'SiLU' }), L1({ input_size: 2, head_size: 1, channels: 3, dilations: [16, 1], activation: 'Tanh', head_bias: true })] },
];
for (const c of cases) {
  const cfg = { layers: c.layers, head: null, head_scale: 0.02 };
  const w = f32(Array.from({ length: wnCount(cfg) }, () => rnd() * 0.6));
  const x = f32(Array.from({ length: 9000 }, (_, i) => 0.5 * Math.sin(i * 0.05) + 0.2 * rnd()));
  const ref = refWaveNet(cfg, w, x), pk = peak(ref);
  for (const js of [true, false]) for (const B of [1, 7, 128, 1000]) {
    const m = NAM.create({ architecture: 'WaveNet', config: cfg, weights: w }, 256, { js });
    const d = maxDiff(runBlocks(m, x, B), ref) / pk;
    ok(d < (js ? 1e-6 : 2e-5), `${c.name}, ${m.kind}, blocks of ${B}: max diff ${d.toExponential(2)} of peak ${pk.toFixed(3)}`);
  }
}
// 3) the new-style keys with classic values load the same model; A2 features are refused
{
  const lc = { input_size: 1, condition_size: 1, channels: 3, kernel_sizes: [3, 3], dilations: [1, 2], activation: { type: 'Tanh' }, gating_mode: 'none', head: { out_channels: 1, kernel_size: 1, bias: true }, bottleneck: 3, groups_input: 1, layer1x1: { active: true, groups: 1 }, head1x1: { active: false, out_channels: 3, groups: 1 }, conv_pre_film: false };
  const legacy = { input_size: 1, condition_size: 1, channels: 3, kernel_size: 3, dilations: [1, 2], activation: 'Tanh', gated: false, head_size: 1, head_bias: true };
  const n = wnCount({ layers: [legacy] }), w = Array.from({ length: n }, () => rnd() * 0.5), x = Array.from({ length: 500 }, () => rnd() * 0.5);
  const a = runBlocks(NAM.create({ architecture: 'WaveNet', config: { layers: [lc], head: null, head_scale: 1 }, weights: w }, 64), x, 64);
  const b = runBlocks(NAM.create({ architecture: 'WaveNet', config: { layers: [legacy], head: null, head_scale: 1 }, weights: w }, 64), x, 64);
  ok(maxDiff(a, b) === 0, 'new-style keys with classic values');
  for (const [k, v] of [['bottleneck', 2], ['head1x1', { active: true, out_channels: 2, groups: 1 }], ['activation_post_film', { active: true }], ['gating_mode', 'blended'], ['slimmable', { method: 'slice_channels_uniform' }]]) {
    let code = null;
    try { NAM.create({ architecture: 'WaveNet', config: { layers: [{ ...lc, [k]: v }], head: null, head_scale: 1 }, weights: w }, 64); } catch (e) { code = e.code; }
    ok(code === 'a2', `refuses ${k} -> ${code}`);
  }
  // a NAM 0.7 "A2" file is a SlimmableContainer of A2 WaveNets (like example_models/A2.nam of NeuralAmpModelerCore):
  // the full-size one plays (the highest max_value, whatever the order), the container's name goes with it
  const lcA2 = { ...lc, head: { out_channels: 1, kernel_size: 16, bias: true } }, nA2 = wnCount({ layers: [lcA2] });
  const wFull = f32(Array.from({ length: nA2 }, () => rnd() * 0.5)), wLite = f32(Array.from({ length: nA2 }, () => rnd() * 0.5));
  const sub = (wts, md) => ({ version: '0.7.0', architecture: 'WaveNet', sample_rate: 48000, metadata: md, config: { layers: [lcA2], head: null, head_scale: 0.01 }, weights: wts });
  const { spec: cs, info: ci } = NAM.parse(JSON.stringify({ version: '0.7.0', architecture: 'SlimmableContainer', sample_rate: 48000, weights: [], metadata: { name: 'A2 test', loudness: -26 },
    config: { submodels: [{ max_value: 1, model: sub(wFull, { loudness: -26 }) }, { max_value: 0.5, model: sub(wLite, { loudness: -24 }) }] } }));
  ok(cs.architecture === 'WaveNet' && maxDiff(cs.weights, wFull) === 0 && ci.name === 'A2 test' && cs.loudness === -26 && /A2/.test(ci.arch),
    `an A2 SlimmableContainer file loads its full-size model (${ci.arch}, ${ci.weights} parameters, "${ci.name}")`);
  let cc = null;
  try { NAM.parse(JSON.stringify({ version: '0.7.0', architecture: 'SlimmableContainer', config: { submodels: [] } })); } catch (e) { cc = e.code; }
  ok(cc === 'bad', 'an empty container is refused -> ' + cc);
  let code = null; try { NAM.create({ architecture: 'WaveNet', config: { layers: [legacy], head: null, head_scale: 1 }, weights: w.slice(1) }, 64); } catch (e) { code = e.code + ' ' + e.a + '/' + e.b; }
  ok(/^count/.test(code), 'wrong weight count -> ' + code);
  code = null; try { NAM.create({ architecture: 'ConvNet', config: {}, weights: [] }, 64); } catch (e) { code = e.code; }
  ok(code === 'arch', 'ConvNet -> ' + code);
}
// 4) LSTM and Linear vs reference
{
  const cfg = { num_layers: 2, input_size: 1, hidden_size: 5 };
  let n = 5 + 1; for (let l = 0; l < 2; l++) n += 4 * 5 * ((l ? 5 : 1) + 5) + 4 * 5 + 2 * 5;
  const w = Array.from({ length: n }, () => rnd() * 0.5), x = f32(Array.from({ length: 400 }, (_, i) => 0.4 * Math.sin(i * 0.1)));
  const ref = refLSTM(cfg, w, x), d = maxDiff(runBlocks(NAM.create({ architecture: 'LSTM', config: cfg, weights: w }, 64), x, 37), ref) / peak(ref);
  ok(d < 1e-6, 'LSTM vs reference: ' + d.toExponential(2));
  const lw = [0.5, -0.25, 0.125, 0.01], ly = runBlocks(NAM.create({ architecture: 'Linear', config: { receptive_field: 3, bias: true }, weights: lw }, 64), [1, 0, 0, 0, 2], 2);
  ok(maxDiff(ly, [0.51, -0.24, 0.135, 0.01, 1.01]) < 1e-7, 'Linear: ' + Array.from(ly, (v) => v.toFixed(3)).join(' '));
}
// 5) parse(): a whole .nam file, its info and its errors
{
  const cfg = { layers: [L1({ head_size: 1, channels: 2, dilations: [1, 2], activation: 'Tanh', head_bias: true })], head: null, head_scale: 0.5 };
  const file = { version: '0.5.4', architecture: 'WaveNet', config: cfg, weights: Array.from({ length: wnCount(cfg) }, () => 0.1), sample_rate: 48000,
    metadata: { name: 'Test amp', modeled_by: 'me', gear_make: 'Brand', gear_model: 'Model 1', gear_type: 'amp', tone_type: 'hi_gain', loudness: -21.5, input_level_dbu: 12, training: { validation_esr: 0.0123 } } };
  const { spec, info } = NAM.parse(JSON.stringify(file));
  ok(info.name === 'Test amp' && info.make === 'Brand' && info.loudness === -21.5 && info.esr === 0.0123 && info.rate === 48000 && spec.weights instanceof Float32Array && spec.inputDbu === 12, 'parse info ' + JSON.stringify(info));
  for (const [t, want] of [['not json', 'json'], ['{}', 'json'], [JSON.stringify({ ...file, weights: file.weights.slice(2) }), 'count'], [JSON.stringify({ ...file, architecture: 'Foo' }), 'arch'], [JSON.stringify({ ...file, config: { ...cfg, layers: [{ ...cfg.layers[0], activation: 'Swish9' }] } }), 'act']]) {
    let code = null; try { NAM.parse(t); } catch (e) { code = e.code; }
    ok(code === want, `parse error ${want} -> ${code}`);
  }
}
// 6) the standard NAM WaveNet: weight count, JS vs WebAssembly on real-size data, and CPU
const DIL = [1, 2, 4, 8, 16, 32, 64, 128, 256, 512];
const STD = { layers: [
  L1({ head_size: 8, channels: 16, dilations: DIL, activation: 'Tanh' }),
  L1({ input_size: 16, head_size: 1, channels: 8, dilations: DIL, activation: 'Tanh', head_bias: true })], head: null, head_scale: 0.02 };
ok(wnCount(STD) === 13802, 'standard WaveNet has 13802 weights: ' + wnCount(STD));
const SW = f32(Array.from({ length: 13802 }, () => rnd() * 0.15));
{
  const x = Array.from({ length: 30000 }, (_, i) => 0.4 * Math.sin(i * 0.0144) * (1 + 0.5 * Math.sin(i * 0.0003)));
  const a = runBlocks(NAM.create({ architecture: 'WaveNet', config: STD, weights: SW }, 512, { js: true }), x, 144);
  const b = runBlocks(NAM.create({ architecture: 'WaveNet', config: STD, weights: SW }, 512), x, 144);
  const d = maxDiff(a, b) / peak(a);
  ok(d < 1e-4, `standard: JS vs WebAssembly over 30000 samples, max diff ${d.toExponential(2)} of peak ${peak(a).toFixed(3)}`);
}
{ // CPU: the WebAssembly code must stay far below real time (about 5 % of one core on the PC it was written on)
  const m = NAM.create({ architecture: 'WaveNet', config: STD, weights: SW }, 512), B = 144, xb = new Float32Array(B), secs = 5;
  let ph = 0; for (let i = 0; i < 300; i++) m.process(xb, xb, B);
  const t0 = performance.now();
  for (let b = 0; b < secs * 48000 / B; b++) { for (let i = 0; i < B; i++) { xb[i] = 0.3 * Math.sin(ph); ph += 0.0144; } m.process(xb, xb, B); }
  const pct = (performance.now() - t0) / (secs * 10);
  ok(m.kind === 'wasm' && pct < 25, `standard WaveNet (13802 weights) at 48 kHz, blocks of 144: ${pct.toFixed(1)} % of one core, ${(m.bytes / 1048576).toFixed(1)} MB`);
  const t1 = performance.now(), m2 = NAM.create({ architecture: 'WaveNet', config: STD, weights: SW }, 512), t2 = performance.now();
  const z = new Float32Array(512); for (let s = 0; s < m2.prewarm; s += 512) m2.process(z, z, Math.min(512, m2.prewarm - s));
  ok(t2 - t1 < 100, `build ${(t2 - t1).toFixed(1)} ms, prewarm ${m2.prewarm} samples ${(performance.now() - t2).toFixed(1)} ms`);
}
// 7) another sample rate (a 48 kHz model on a 44.1 / 96 kHz sound card): the model runs between two resamplers.
//    An FIR model keeps its own response (the 48 kHz one) through the chain; any block size gives the same output; the
//    delay stays under a millisecond; a model with memory plays the same harmonics as at its own rate.
{
  const sineAt = (f, fs, n) => Float32Array.from({ length: n }, (_, i) => 0.3 * Math.sin(2 * Math.PI * f * i / fs));
  const ampOf = (y, f, fs, from) => { const n = Math.floor(Math.floor((y.length - from) * f / fs) * fs / f); let re = 0, im = 0; for (let i = 0; i < n; i++) { const p = 2 * Math.PI * f * i / fs; re += y[from + i] * Math.cos(p); im += y[from + i] * Math.sin(p); } return 2 * Math.hypot(re, im) / n; };
  const taps = [0.05, 0.2, 0.35, 0.25, 0.1, 0.05];
  const lin = { architecture: 'Linear', config: { receptive_field: taps.length, bias: false }, weights: Float32Array.from(taps), sampleRate: 48000 };
  const H48 = (f) => { let re = 0, im = 0; taps.forEach((t, k) => { re += t * Math.cos(2 * Math.PI * f * k / 48000); im -= t * Math.sin(2 * Math.PI * f * k / 48000); }); return Math.hypot(re, im); };
  for (const fsH of [44100, 96000]) {
    const m = NAM.create(lin, 512, { rate: fsH });
    let worst = 0;
    for (const f of [60, 440, 2000, 6000, 12000, 16000]) { m.reset(); const y = runBlocks(m, sineAt(f, fsH, fsH / 4), 128); worst = Math.max(worst, Math.abs(20 * Math.log10(ampOf(y, f, fsH, 2000) / 0.3 / H48(f)))); }
    const xx = Float32Array.from({ length: 12000 }, (_, i) => 0.3 * Math.sin(i * 0.03) + 0.1 * Math.sin(i * 0.31));
    const outs = [1, 7, 128, 1000].map((B) => { m.reset(); return runBlocks(m, xx, B); });
    let d = 0; for (const o of outs) d = Math.max(d, maxDiff(o, outs[2]));
    ok(worst < 0.05 && d === 0 && m.latency / fsH < 0.001, `48 kHz FIR model played at ${fsH} Hz: response off by ${worst.toFixed(3)} dB up to 16 kHz, blocks 1/7/128/1000 same (${d}), delay ${(1000 * m.latency / fsH).toFixed(2)} ms`);
  }
  // a model with memory (a 3-layer WaveNet, random weights): the harmonics of 220 Hz at 44.1 kHz match those at 48 kHz
  const wcfg = { layers: [L1({ head_size: 1, channels: 4, kernel_size: 3, dilations: [1, 4, 16], activation: 'Tanh', head_bias: true })], head: null, head_scale: 0.3 };
  seed = 99; const ws = { architecture: 'WaveNet', config: wcfg, weights: f32(Array.from({ length: wnCount(wcfg) }, () => rnd() * 0.5)), sampleRate: 48000 };
  const harm = (m, fs) => { const y = runBlocks(m, sineAt(220, fs, fs), 128); return Array.from({ length: 8 }, (_, h) => 20 * Math.log10(ampOf(y, 220 * (h + 1), fs, fs / 4) + 1e-9)); };
  const h48 = harm(NAM.create(ws, 512), 48000), h44 = harm(NAM.create(ws, 512, { rate: 44100 }), 44100), hOld = harm(NAM.create(ws, 512), 44100);
  const off = (h) => Math.max(...h.map((v, i) => (h48[i] > h48[0] - 60 ? Math.abs(v - h48[i]) : 0)));
  ok(off(h44) < 0.1, `a WaveNet with memory at 44.1 kHz plays the harmonics it plays at 48 kHz: off by ${off(h44).toFixed(3)} dB (run straight at 44.1 kHz it would be ${off(hOld).toFixed(2)} dB)`);
}

// ---------------- the NAM amp in the amp processor of the built page ----------------
const FS = 48000;
const src = extractWorkletSource(fs.readFileSync(path.join(here, '..', 'Vitrium.html'), 'utf8'));
const guitar = (n) => NAM.refGuitar(n, FS); // Vitrium's reference playing: plucked strings, hardest strum ~0.3 like a DI
const base = (amp) => ({ io: { channel: 'L' }, input: { gain: 0 }, gate: { on: false, thresh: -70, release: 60 }, comp: { on: false },
  drive: { on: false, mode: 'od', drive: 5, tone: 5, level: 5 }, wah: { on: false }, pitch: { on: false },
  amp: Object.assign({ model: 'brit800', pa: 'auto', gain: 5, bass: 5, mid: 5, treble: 5, presence: 5, depth: 5, master: 5, level: 5, geq: [0, 0, 0, 0, 0] }, amp) });
const rmsDb = (a, from, to) => { let s = 0; for (let i = from; i < to; i++) s += a[i] * a[i]; return 10 * Math.log10(s / (to - from) + 1e-30); };

function run(amp, x, B, hook, fs = FS) {
  const reg = loadProcessors(src, fs), msgs = [];
  const p = new reg['gitamp-amp']({ processorOptions: {} });
  p.port.postMessage = (m) => { if (m.type !== 'meter') msgs.push(m); };
  p.port.onmessage({ data: { type: 'params', params: base(amp) } });
  const y = new Float32Array(x.length);
  for (let i = 0; i < x.length; i += B) {
    if (hook) hook(i, p);
    const n = Math.min(B, x.length - i);
    p.process([[x.subarray(i, i + n)]], [[y.subarray(i, i + n)]]);
  }
  return { y, msgs, p };
}

// an amp-like model in the NAM format: y = tanh(10 x) (one channel, kernel 1), its "loudness" measured on the test guitar
const cfg = { layers: [{ input_size: 1, condition_size: 1, head_size: 1, channels: 1, kernel_size: 1, dilations: [1], activation: 'Tanh', gated: false, head_bias: false }], head: null, head_scale: 1 };
const weights = Float32Array.from([1, 10, 0, 0, 0, 0, 1, 1]); // rechannel, conv, conv bias, mixin, 1x1 w, 1x1 b, head, head scale
const x = guitar(FS * 6);
const m0 = NAM.create({ architecture: 'WaveNet', config: cfg, weights }, 512), yr = new Float32Array(x.length);
m0.process(x, yr, x.length);
const loud = rmsDb(yr, FS, x.length);
const spec = { architecture: 'WaveNet', config: cfg, weights, sampleRate: 48000, loudness: loud };
console.log('test model loudness on the guitar signal', loud.toFixed(1), 'dB');

// 1) the circuit amps' level on the reference guitar (their median): NAM captures are brought there
let median;
{
  const lv = ['jc', 'usclean', 'tweed', 'chime', 'britcrunch', 'ods', 'citrus', 'brit800', 'hotrod', 'slo', 'calimark', 'calirecto', 'modern', 'm51', 'german']
    .map((id) => rmsDb(run({ model: id }, x, 128).y, FS, x.length)).sort((a, b) => a - b);
  median = lv[lv.length >> 1];
}

// 2) NAM selected, no model: silence; then the model arrives while playing; then a new model; then back to brit800
{
  const r = run({ model: 'nam' }, x, 128, (i, p) => {
    if (i === FS) p.port.onmessage({ data: { type: 'nam', model: spec } });
    if (i === 3 * FS) p.port.onmessage({ data: { type: 'nam', model: Object.assign({}, spec, { loudness: loud + 6 }) } });
    if (i === 5 * FS) p.port.onmessage({ data: { type: 'params', params: base({ model: 'brit800' }) } });
  });
  const y = r.y;
  let bad = 0; for (const v of y) if (!Number.isFinite(v)) bad++;
  ok(bad === 0, 'no NaN / Inf');
  ok(rmsDb(y, 0.1 * FS, FS) < -90, 'NAM without a model is silent: ' + rmsDb(y, 0.1 * FS, FS).toFixed(1) + ' dB');
  const a = rmsDb(y, 1.2 * FS, 3 * FS), b = rmsDb(y, 3.2 * FS, 5 * FS), c = rmsDb(y, 5.2 * FS, 6 * FS);
  ok(Math.abs(a - b - 6) < 1.5, `a model loaded while playing; a second file 6 dB louder is brought down: ${a.toFixed(1)} vs ${b.toFixed(1)} dB`);
  ok(Math.abs(a - median) < 3, `without a measurement the file's loudness brought to -18 dB: ${a.toFixed(1)} dB vs the circuit amps' median ${median.toFixed(1)} dB`);
  ok(r.msgs.filter((m) => m.type === 'nam' && m.ok && m.kind === 'wasm').length === 2, 'both models built as WebAssembly: ' + JSON.stringify(r.msgs));
  ok(c > -60, 'back on brit800 it plays: ' + c.toFixed(1) + ' dB');
  let dip = 0; for (let i = 3 * FS; i < 3 * FS + 1200; i += 16) dip = Math.min(dip, rmsDb(y, i, i + 32));
  ok(dip < -60, 'the old model fades out to silence before the new one fades in (no click): dip ' + dip.toFixed(0) + ' dB');
}
// 2b) measured once (NAM.measure, as the page does when a file is loaded), every model plays at the circuit amps' level:
//     high-gain, a quiet clean one (like a DI-level preamp capture), the same with a DC offset, a hot clean one
{
  const lin = (g, bias) => ({ architecture: 'Linear', config: { receptive_field: 1, bias: bias !== undefined }, weights: Float32Array.from(bias !== undefined ? [g, bias] : [g]), sampleRate: 48000 });
  const models = { 'high-gain': Object.assign({}, spec), 'quiet clean': lin(0.05), 'quiet clean + DC': lin(0.05, 0.5), 'hot clean': lin(3) };
  const got = [];
  let worst = 0;
  for (const [name, s] of Object.entries(models)) {
    s.level = NAM.measure(s);
    const l = rmsDb(run({ model: 'nam' }, x, 128, (i, p) => { if (i === 0) p.port.onmessage({ data: { type: 'nam', model: s } }); }).y, FS, x.length);
    worst = Math.max(worst, Math.abs(l - median));
    got.push(`${name} ${s.level.toFixed(1)} → ${l.toFixed(1)}`);
  }
  ok(worst < 1.5, `measured models play at the circuit amps' level (median ${median.toFixed(1)} dB, worst ${worst.toFixed(1)} dB off): ${got.join(', ')}`);
  ok(NAM.measure(models['hot clean']) === models['hot clean'].level, 'the measurement gives the same number every time');
  // the same high-gain model in an amp running at 44.1 kHz (resampled to its 48 kHz): the same level
  const x44 = NAM.refGuitar(44100 * 6, 44100), s44 = models['high-gain'];
  const r44 = run({ model: 'nam' }, x44, 128, (i, p) => { if (i === 0) p.port.onmessage({ data: { type: 'nam', model: s44 } }); }, 44100);
  const l44 = rmsDb(r44.y, 44100, x44.length), l48 = rmsDb(run({ model: 'nam' }, x, 128, (i, p) => { if (i === 0) p.port.onmessage({ data: { type: 'nam', model: s44 } }); }).y, FS, x.length);
  ok(Math.abs(l44 - l48) < 0.5 && r44.msgs.some((m) => m.type === 'nam' && m.ok), `the amp at 44.1 kHz plays a 48 kHz model at its level: ${l44.toFixed(1)} dB vs ${l48.toFixed(1)} dB at 48 kHz`);
  const std = { architecture: 'WaveNet', config: STD, weights: SW, sampleRate: 48000 }, t0 = performance.now(), lv = NAM.measure(std), ms = performance.now() - t0;
  ok(Number.isFinite(lv) && ms < 1000, `measuring a standard WaveNet takes ${ms.toFixed(0)} ms (${lv.toFixed(1)} dB)`);
}
// 3) knobs: Level is the output, Bass an EQ after the model (checked on a low E), Gain drives the model harder
{
  const lowE = Float32Array.from({ length: FS * 2 }, (_, i) => 0.3 * Math.sin(2 * Math.PI * 82.41 * i / FS));
  const L = (amp, sig) => rmsDb(run(amp, sig, 128, (i, p) => { if (i === 0) p.port.onmessage({ data: { type: 'nam', model: spec } }); }).y, FS, sig.length);
  const l0 = L({ model: 'nam' }, x), lup = L({ model: 'nam', level: 10 }, x);
  ok(Math.abs(lup - l0 - 15) < 0.5, `Level 10 = +15 dB: ${(lup - l0).toFixed(2)}`);
  const b0 = L({ model: 'nam', bass: 0 }, lowE), b5 = L({ model: 'nam' }, lowE), b10 = L({ model: 'nam', bass: 10 }, lowE);
  ok(b10 > b5 + 5 && b0 < b5 - 5, `Bass 0 / 5 / 10 on a low E: ${b0.toFixed(1)} / ${b5.toFixed(1)} / ${b10.toFixed(1)} dB`);
  const quiet = Float32Array.from(x, (v) => v * 0.05), g0 = L({ model: 'nam', gain: 0 }, quiet), g10 = L({ model: 'nam', gain: 10 }, quiet);
  ok(g10 > g0 + 10, `Gain 0 / 10 on a soft signal: ${g0.toFixed(1)} / ${g10.toFixed(1)} dB`);
}
// 4) the live engine's chain: setNam reaches the amp processor
{
  const ch = new LiveChain(src, FS), n = 256, inp = new Float32Array(n), outp = new Float32Array(2 * n);
  ch.setParams(Object.assign(base({ model: 'nam' }), { cab: { mode: 'off' }, eq: { on: false }, doubler: { on: false }, mod: { on: false }, delay: { on: false }, reverb: { on: false }, master: { volume: 0 } }));
  ch.setNam(spec);
  let pk = 0;
  for (let b = 0; b < 200; b++) { for (let i = 0; i < n; i++) inp[i] = 0.2 * Math.sin((b * n + i) * 0.03); ch.process(inp, 1, outp, 2, n); if (b > 20) for (const v of outp) pk = Math.max(pk, Math.abs(v)); }
  ok(pk > 0.01 && Number.isFinite(pk), 'LiveChain.setNam: the engine plays the model, peak ' + pk.toFixed(3));
}
console.log(fails ? `${fails} FAILED` : 'ALL OK');
process.exit(fails ? 1 : 0);
