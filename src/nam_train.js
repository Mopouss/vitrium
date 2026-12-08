// ===================== NAM training: our own capture of an amp (WaveNet, on the CPU, offline) =====================
// Learns a NAM WaveNet from a recording: the test signal that went into the amp (x) and what came out of it (y).
// The model has the structure, weight order and "fast tanh" of the WaveNets src/dsp_nam.js plays, so it plays exactly
// as it was trained, in Vitrium and in the NAM plugin. Sizes like NAM's own: standard, lite, feather, nano.
// Training: back-propagation written out by hand through the dilated convolutions, Adam, loss = ESR (error-to-signal
// ratio, NAM's measure: 0.01 is very close). Each training segment is computed only where it is complete ("valid"
// convolutions), so the result equals the streaming model wherever the loss looks.
// Plain JavaScript without dependencies: the page runs it in workers, the tests in Node.
const NAMTrain = (() => {
  const K = 3, p4 = (n) => (n + 3) & ~3;
  const D10 = [1, 2, 4, 8, 16, 32, 64, 128, 256, 512], D7 = [1, 2, 4, 8, 16, 32, 64], D13 = [128, 256, 512, 1, 2, 4, 8, 16, 32, 64, 128, 256, 512];
  // channels of the two layer arrays and their dilations
  const SIZES = { standard: [16, 8, D10, D10], lite: [12, 6, D7, D13], feather: [8, 4, D7, D13], nano: [4, 2, D7, D13] };
  function config(size) {
    const s = SIZES[size]; if (!s) throw new Error('NAMTrain: unknown size ' + size);
    const L = (inp, C, head, dil, bias) => ({ input_size: inp, condition_size: 1, head_size: head, channels: C, kernel_size: K,
      dilations: dil.slice(), activation: 'Tanh', gated: false, head_bias: bias });
    return { layers: [L(1, s[0], s[1], s[2], false), L(s[0], s[1], 1, s[3], true)], head: null, head_scale: 0.02 };
  }
  // where every weight block sits (NAM's order) and from which frame every layer's output is complete
  function plan(cfg) {
    let p = 0, start = 0;
    const arrays = cfg.layers.map((lc) => {
      const C = lc.channels, ins = lc.input_size, H = lc.head_size;
      if (lc.kernel_size !== K || lc.gated || lc.activation !== 'Tanh') throw new Error('NAMTrain: only kernel 3, Tanh, not gated');
      const a = { C, ins, H, bias: !!lc.head_bias, inStart: start, wr: p, layers: [] };
      p += C * ins;
      let s = start;
      for (const d of lc.dilations) {
        const L = { d, hs: s, zs: s + d * (K - 1) };
        L.wc = p; p += C * C * K; L.bc = p; p += C; L.wm = p; p += C; L.w1 = p; p += C * C; L.b1 = p; p += C;
        a.layers.push(L); s = L.zs;
      }
      a.end = s; // its output and its head are complete from this frame on
      a.wh = p; p += H * C; if (a.bias) { a.bh = p; p += H; }
      start = s;
      return a;
    });
    arrays.forEach((a, i) => { if (i > 0 && (a.ins !== arrays[i - 1].C || a.C !== arrays[i - 1].H)) throw new Error('NAMTrain: arrays do not chain'); });
    // n weights, the last one is the head scale (fixed, as in NAM); S = first complete output frame; R = receptive field
    return { arrays, n: p + 1, hs: p, S: start, R: start + 1, scale: cfg.head_scale };
  }
  // PyTorch's default initialisation (uniform +-1/sqrt(fan in)), from a seed
  function init(pl, seed = 1) {
    let r = seed >>> 0;
    const rnd = () => { r = (r + 0x6D2B79F5) >>> 0; let t = r; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    const W = new Float32Array(pl.n);
    const U = (o, n, fan) => { const b = 1 / Math.sqrt(fan); for (let i = 0; i < n; i++) W[o + i] = (2 * rnd() - 1) * b; };
    for (const a of pl.arrays) {
      U(a.wr, a.C * a.ins, a.ins);
      for (const L of a.layers) { U(L.wc, a.C * a.C * K, a.C * K); U(L.bc, a.C, a.C * K); U(L.wm, a.C, 1); U(L.w1, a.C * a.C, a.C); U(L.b1, a.C, a.C); }
      U(a.wh, a.H * a.C, a.C); if (a.bias) U(a.bh, a.H, a.C);
    }
    W[pl.hs] = pl.scale;
    return W;
  }

  // NAM's fast tanh (the same numbers as NAM.applyAct, so training and playing agree) and its exact slope: an odd rational
  // function f = x N / D with N, D in |x| and x^2, so f' = (N + |x| N') / D - |x| N D' / D^2 (1 - f^2 is not close enough:
  // through many layers its error added up to 10 % and more in single weights)
  const A1 = 0.814642734961073, N0 = 2.45550750702956, N2 = 0.893229853513558, N3 = 0.821226666969744, D0 = 2.44506634652299;

  // one training segment of T input frames: the forward pass keeps what the backward pass needs
  class Net {
    constructor(pl, T, F = Float32Array) {
      this.pl = pl; this.T = T;
      this.A = pl.arrays.map((a) => ({
        h: Array.from({ length: a.layers.length + 1 }, () => new F(a.C * T)), // the residual stream h_0 .. h_L
        z: a.layers.map(() => new F(a.C * T)), // each layer's activation
        dz: a.layers.map(() => new F(a.C * T)), // and the slope of the activation there
        hin: new F(a.C * T), hout: new F(a.H * T),
      }));
      const C = Math.max(...pl.arrays.map((a) => Math.max(a.C, a.H)));
      this.y = new F(T); this.gA = new F(C * T); this.gB = new F(C * T); this.gz = new F(C * T); this.gh1 = new F(C * T); this.gh2 = new F(C * T);
    }
    forward(W, x) {
      const pl = this.pl, T = this.T;
      let inp = x, inC = 1, prev = null;
      for (let ai = 0; ai < pl.arrays.length; ai++) {
        const a = pl.arrays[ai], B = this.A[ai], C = a.C, t0 = a.inStart;
        { // rechannel (1x1, no bias)
          const h0 = B.h[0];
          for (let c = 0; c < C; c++) {
            const o = c * T;
            for (let i = 0; i < inC; i++) {
              const w = W[a.wr + c * inC + i], ii = i * T;
              if (i === 0) for (let t = t0; t < T; t++) h0[o + t] = w * inp[ii + t];
              else for (let t = t0; t < T; t++) h0[o + t] += w * inp[ii + t];
            }
          }
        }
        for (let l = 0; l < a.layers.length; l++) {
          const L = a.layers[l], h = B.h[l], z = B.z[l], dz = B.dz[l], hn = B.h[l + 1], d = L.d, zs = L.zs;
          for (let o = 0; o < C; o++) { // dilated convolution + bias + input mixin, then fast tanh
            const zo = o * T, b = W[L.bc + o], m = W[L.wm + o];
            for (let t = zs; t < T; t++) z[zo + t] = b + m * x[t];
            for (let i = 0; i < C; i++) {
              const wb = L.wc + (o * C + i) * K, w0 = W[wb], w1 = W[wb + 1], w2 = W[wb + 2], hi = i * T, s0 = hi - 2 * d, s1 = hi - d;
              for (let t = zs; t < T; t++) z[zo + t] += w0 * h[s0 + t] + w1 * h[s1 + t] + w2 * h[hi + t];
            }
            for (let t = zs; t < T; t++) {
              const v = z[zo + t], av = v < 0 ? -v : v, v2 = v * v, p = av + A1 * v2;
              const Nn = N0 + N0 * av + (N2 + N3 * av) * v2, Dd = D0 + (D0 + v2) * p, r = 1 / Dd;
              z[zo + t] = v * Nn * r;
              dz[zo + t] = (Nn + av * (N0 + 2 * N2 * av + 3 * N3 * v2)) * r - av * Nn * (2 * av * p + (D0 + v2) * (1 + 2 * A1 * av)) * r * r;
            }
          }
          for (let o = 0; o < C; o++) { // 1x1 + bias + the residual
            const oo = o * T, b = W[L.b1 + o];
            for (let t = zs; t < T; t++) hn[oo + t] = h[oo + t] + b;
            for (let i = 0; i < C; i++) { const w = W[L.w1 + o * C + i], zi = i * T; for (let t = zs; t < T; t++) hn[oo + t] += w * z[zi + t]; }
          }
        }
        const hin = B.hin, hout = B.hout, E = a.end; // the head: the previous array's head + every activation
        for (let c = 0; c < C; c++) {
          const o = c * T;
          if (prev) for (let t = E; t < T; t++) hin[o + t] = prev[o + t]; else hin.fill(0, o + E, o + T);
          for (const z of B.z) for (let t = E; t < T; t++) hin[o + t] += z[o + t];
        }
        for (let hh = 0; hh < a.H; hh++) {
          const o = hh * T, b = a.bias ? W[a.bh + hh] : 0;
          for (let t = E; t < T; t++) hout[o + t] = b;
          for (let c = 0; c < C; c++) { const w = W[a.wh + hh * C + c], ci = c * T; for (let t = E; t < T; t++) hout[o + t] += w * hin[ci + t]; }
        }
        prev = hout; inp = B.h[a.layers.length]; inC = C;
      }
      const s = W[pl.hs], y = this.y;
      for (let t = pl.S; t < T; t++) y[t] = s * prev[t];
      return y;
    }
    // gy = dLoss/dy on [S, T) (after forward(W, x)); adds dLoss/dW to G (G[head scale] stays 0: it is fixed)
    backward(W, x, gy, G) {
      const pl = this.pl, T = this.T, S = pl.S, s = W[pl.hs];
      let ghout = this.gh1, ghin = this.gh2, gn = null, free = this.gA, other = this.gB;
      for (let t = S; t < T; t++) ghout[t] = s * gy[t];
      for (let ai = pl.arrays.length - 1; ai >= 0; ai--) {
        const a = pl.arrays[ai], B = this.A[ai], C = a.C, E = a.end, nl = a.layers.length;
        // head: hout = bh + Wh hin  ->  ghin (also the gradient of every activation and of the previous head)
        for (let c = 0; c < C; c++) ghin.fill(0, c * T + S, c * T + T);
        for (let hh = 0; hh < a.H; hh++) {
          const o = hh * T;
          if (a.bias) { let sb = 0; for (let t = S; t < T; t++) sb += ghout[o + t]; G[a.bh + hh] += sb; }
          for (let c = 0; c < C; c++) {
            const w = W[a.wh + hh * C + c], ci = c * T, hin = B.hin; let sw = 0;
            for (let t = S; t < T; t++) { const g = ghout[o + t]; sw += g * hin[ci + t]; ghin[ci + t] += w * g; }
            G[a.wh + hh * C + c] += sw;
          }
        }
        // the residual stream from the top layer down; gn = dLoss/dh_{l+1}
        if (!gn) { gn = free; for (let c = 0; c < C; c++) gn.fill(0, c * T + E, c * T + T); free = other; } // the last array's output is unused
        let gh = free;
        const gz = this.gz;
        for (let l = nl - 1; l >= 0; l--) {
          const L = a.layers[l], d = L.d, zs = L.zs, hs = L.hs, h = B.h[l], z = B.z[l], dz = B.dz[l];
          for (let i = 0; i < C; i++) { const r = i * T; gz.fill(0, r + zs, r + S); for (let t = S; t < T; t++) gz[r + t] = ghin[r + t]; }
          for (let o = 0; o < C; o++) { // 1x1 (+ bias): weights, and back to the activation
            const oo = o * T; let sb = 0;
            for (let t = zs; t < T; t++) sb += gn[oo + t];
            G[L.b1 + o] += sb;
            for (let i = 0; i < C; i++) {
              const w = W[L.w1 + o * C + i], ii = i * T; let sw = 0;
              for (let t = zs; t < T; t++) { const g = gn[oo + t]; sw += g * z[ii + t]; gz[ii + t] += w * g; }
              G[L.w1 + o * C + i] += sw;
            }
          }
          for (let i = 0; i < C; i++) { const r = i * T; for (let t = zs; t < T; t++) gz[r + t] *= dz[r + t]; }
          for (let i = 0; i < C; i++) { const r = i * T; gh.fill(0, r + hs, r + zs); for (let t = zs; t < T; t++) gh[r + t] = gn[r + t]; } // residual
          for (let o = 0; o < C; o++) { // convolution: bias, mixin, weights, and back to h_l
            const oo = o * T; let sb = 0, sm = 0;
            for (let t = zs; t < T; t++) { const g = gz[oo + t]; sb += g; sm += g * x[t]; }
            G[L.bc + o] += sb; G[L.wm + o] += sm;
            for (let i = 0; i < C; i++) {
              const wb = L.wc + (o * C + i) * K, w0 = W[wb], w1 = W[wb + 1], w2 = W[wb + 2], hi = i * T, s0 = hi - 2 * d, s1 = hi - d;
              let a0 = 0, a1 = 0, a2 = 0;
              for (let t = zs; t < T; t++) {
                const g = gz[oo + t];
                a0 += g * h[s0 + t]; a1 += g * h[s1 + t]; a2 += g * h[hi + t];
                gh[s0 + t] += w0 * g; gh[s1 + t] += w1 * g; gh[hi + t] += w2 * g;
              }
              G[wb] += a0; G[wb + 1] += a1; G[wb + 2] += a2;
            }
          }
          const tmp = gn; gn = gh; gh = tmp;
        }
        // rechannel: h_0 = Wr inp  ->  weights, and (not the first array) the previous array's output
        const inp = ai === 0 ? x : this.A[ai - 1].h[pl.arrays[ai - 1].layers.length], ins = a.ins, t0 = a.inStart;
        for (let c = 0; c < C; c++) {
          const cc = c * T;
          for (let i = 0; i < ins; i++) { const ii = i * T; let sw = 0; for (let t = t0; t < T; t++) sw += gn[cc + t] * inp[ii + t]; G[a.wr + c * ins + i] += sw; }
        }
        if (ai > 0) {
          const gp = gh; // free now
          for (let i = 0; i < ins; i++) {
            const ii = i * T; gp.fill(0, ii + t0, ii + T);
            for (let c = 0; c < C; c++) { const w = W[a.wr + c * ins + i], cc = c * T; for (let t = t0; t < T; t++) gp[ii + t] += w * gn[cc + t]; }
          }
          free = gn; gn = gp; other = free;
          const tmp = ghout; ghout = ghin; ghin = tmp; // this array's ghin is the previous array's ghout
        }
      }
    }
  }

  // ---------- the same in WebAssembly SIMD (4 frames per instruction), about ten times faster ----------
  // Our own small code writer (like the one in src/dsp_nam.js). Every buffer row holds one channel over the segment,
  // with 8 zero frames in front and 2 x the largest dilation + 8 behind, so the shifted reads never leave the row.
  // Kernels: conv (4 output rows x 8 frames per pass; forward with the fast tanh and its slope, or a transposed
  // convolution for the backward pass), dot (weight gradients: sums over time of row x shifted row) and rowsum (bias
  // and input-mixin gradients). Ranges start at a multiple of 8 frames; what lands before a layer's first complete
  // frame is cleared, so the result equals the JavaScript Net.
  const uleb = (n) => { const o = []; do { let b = n & 127; n = Math.floor(n / 128); if (n) b |= 128; o.push(b); } while (n); return o; };
  const sleb = (n) => { const o = []; for (;;) { const b = n & 127; n >>= 7; if ((n === 0 && !(b & 64)) || (n === -1 && (b & 64))) { o.push(b); return o; } o.push(b | 128); } };
  const cat = (dst, src) => { for (let i = 0; i < src.length; i++) dst.push(src[i]); return dst; };
  const I32 = 0x7f, V128 = 0x7b, NP = 14; // every kernel takes 14 i32 parameters
  const ADD = 0x6a, MUL = 0x6c, LTU = 0x49, NE = 0x47, FABS = 224, FADD = 228, FSUB = 229, FMUL = 230, FDIV = 231;
  class Fn {
    constructor() { this.code = []; this.types = []; }
    local(t) { this.types.push(t); return NP + this.types.length - 1; }
    op(...b) { cat(this.code, b); return this; }
    get(i) { return this.op(0x20, ...uleb(i)); }
    set(i) { return this.op(0x21, ...uleb(i)); }
    tee(i) { return this.op(0x22, ...uleb(i)); }
    i32(v) { return this.op(0x41, ...sleb(v | 0)); }
    f32x4(v) { return this.op(0x43, ...new Uint8Array(new Float32Array([v]).buffer), 0xfd, 0x13); }
    zero() { return this.op(0xfd, 0x0c, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0); }
    simd(c) { return this.op(0xfd, ...uleb(c)); }
    load(off) { return this.op(0xfd, 0x00, 0, ...uleb(off)); }
    splat(off) { return this.op(0xfd, 0x09, 0, ...uleb(off)); }
    store(off) { return this.op(0xfd, 0x0b, 0, ...uleb(off)); }
    hsum() { // v128 on the stack -> f32 sum of its lanes (uses a scratch local)
      const v = this._hv || (this._hv = this.local(V128));
      this.set(v);
      return this.get(v).simd(0x1f).op(0).get(v).simd(0x1f).op(1).op(0x92).get(v).simd(0x1f).op(2).op(0x92).get(v).simd(0x1f).op(3).op(0x92);
    }
    loop() { return this.op(0x03, 0x40); }
    if_() { return this.op(0x04, 0x40); }
    end() { return this.op(0x0b); }
    bytes() {
      const out = [], groups = [];
      for (const t of this.types) { const g = groups[groups.length - 1]; if (g && g[1] === t) g[0]++; else groups.push([1, t]); }
      cat(out, uleb(groups.length));
      for (const g of groups) { cat(out, uleb(g[0])); out.push(g[1]); }
      cat(out, this.code); out.push(0x0b);
      return out;
    }
  }
  function wasmModule(fns, pages) {
    const out = [0, 0x61, 0x73, 0x6d, 1, 0, 0, 0];
    const sec = (id, b) => { out.push(id); cat(out, uleb(b.length)); cat(out, b); };
    const name = (s) => cat(uleb(s.length), Array.from(s, (c) => c.charCodeAt(0)));
    sec(1, cat([1, 0x60, NP], new Array(NP).fill(I32).concat([0])));
    sec(3, cat(uleb(fns.length), fns.map(() => 0)));
    sec(5, cat([1, 0], uleb(pages)));
    const ex = cat(uleb(fns.length + 1), cat(name('m'), [2, 0]));
    fns.forEach((f, i) => { cat(ex, name('f' + i)); ex.push(0); cat(ex, uleb(i)); });
    sec(7, ex);
    const code = uleb(fns.length);
    for (const f of fns) { const by = f.bytes(); cat(code, uleb(by.length)); cat(code, by); }
    sec(10, code);
    return new Uint8Array(out);
  }
  // parameters: 0 dst, 1 src, 2 W, 3 row blocks (of 4), 4 Cin, 5 dilation, 6 t0, 7 t1 (frames), 8 bias, 9 mix, 10 x,
  // 11 res, 12 aux, 13 head accumulator. Addresses point at frame 0 of row 0; RB = bytes per row.
  // dst[o][t] = (bias[o] + mix[o] x[t] + res[o][t] + sum_i sum_q W[o][i][q] src[i][t + sgn (K-1-q) d]), then by mode:
  // 'store', 'tanh' (dst = f, aux = f', head += f) or 'muldz' (dst = value * aux). W packed [block][i][q][4 rows].
  function convFn(RB, K, sgn, mode, mix) {
    const f = new Fn(), DST = 0, SRC = 1, W = 2, M4 = 3, CIN = 4, D = 5, T0 = 6, T1 = 7, BIAS = 8, MIX = 9, X = 10, RES = 11, AUX = 12, HACC = 13;
    const ob = f.local(I32), t = f.local(I32), i = f.local(I32), s = f.local(I32), w = f.local(I32), wb = f.local(I32), bo = f.local(I32);
    const rD = f.local(I32), rR = f.local(I32), rA = f.local(I32), rH = f.local(I32), tE = f.local(I32);
    const oq = []; for (let q = 0; q < K; q++) oq.push(f.local(I32));
    const acc = []; for (let j = 0; j < 8; j++) acc.push(f.local(V128));
    const xa = f.local(V128), xb = f.local(V128), wv = f.local(V128), v = f.local(V128);
    let c = null, tv = null;
    if (mode === 'tanh') { c = [A1, N0, N2, N3, D0].map(() => f.local(V128)); tv = Array.from({ length: 6 }, () => f.local(V128)); [A1, N0, N2, N3, D0].forEach((k, j) => f.f32x4(k).set(c[j])); }
    for (let q = 0; q < K; q++) f.get(D).i32(4 * sgn * (K - 1 - q)).op(MUL).set(oq[q]);
    f.get(T1).i32(4).op(MUL).set(tE);
    f.i32(0).set(ob).loop();
    f.get(ob).i32(4 * RB).op(MUL).set(bo); // byte offset of this block's first row
    f.get(DST).get(bo).op(ADD).set(rD);
    if (mode !== 'tanh') f.get(RES).get(bo).op(ADD).set(rR);
    if (mode !== 'store') f.get(AUX).get(bo).op(ADD).set(rA);
    if (mode === 'tanh') f.get(HACC).get(bo).op(ADD).set(rH);
    f.get(ob).get(CIN).op(MUL).i32(16 * K).op(MUL).get(W).op(ADD).set(wb);
    f.get(T0).i32(4).op(MUL).set(t).loop();
    for (let j = 0; j < 4; j++) for (let h = 0; h < 2; h++) {
      if (mode === 'muldz') f.zero(); else f.get(BIAS).get(ob).i32(16).op(MUL).op(ADD).splat(4 * j);
      if (mix) f.get(MIX).get(ob).i32(16).op(MUL).op(ADD).splat(4 * j).get(X).get(t).op(ADD).load(16 * h).simd(FMUL).simd(FADD);
      f.set(acc[2 * j + h]);
    }
    if (mode !== 'tanh') { // + res (a pointer of 0 = none)
      f.get(RES).op(0x45).op(0x45).if_();
      for (let j = 0; j < 4; j++) for (let h = 0; h < 2; h++) f.get(acc[2 * j + h]).get(rR).get(t).op(ADD).load(j * RB + 16 * h).simd(FADD).set(acc[2 * j + h]);
      f.end();
    }
    f.get(SRC).get(t).op(ADD).set(s).get(wb).set(w).get(CIN).set(i).loop();
    for (let q = 0; q < K; q++) {
      f.get(s).get(oq[q]).op(ADD).load(0).set(xa).get(s).get(oq[q]).op(ADD).load(16).set(xb);
      for (let j = 0; j < 4; j++) {
        f.get(w).splat(16 * q + 4 * j).set(wv);
        f.get(acc[2 * j]).get(wv).get(xa).simd(FMUL).simd(FADD).set(acc[2 * j]);
        f.get(acc[2 * j + 1]).get(wv).get(xb).simd(FMUL).simd(FADD).set(acc[2 * j + 1]);
      }
    }
    f.get(s).i32(RB).op(ADD).set(s).get(w).i32(16 * K).op(ADD).set(w);
    f.get(i).i32(1).op(0x6b).tee(i).op(0x0d, 0).end();
    for (let j = 0; j < 4; j++) for (let h = 0; h < 2; h++) {
      const o = j * RB + 16 * h, a = acc[2 * j + h];
      if (mode === 'store') f.get(rD).get(t).op(ADD).get(a).store(o);
      else if (mode === 'muldz') f.get(rD).get(t).op(ADD).get(a).get(rA).get(t).op(ADD).load(o).simd(FMUL).store(o);
      else { // fast tanh and its exact slope (see Net.forward)
        const [av, v2, p, nn, dd, r] = tv, [kA1, kN0, kN2, kN3, kD0] = c;
        f.get(a).simd(FABS).set(av).get(a).get(a).simd(FMUL).set(v2);
        f.get(av).get(kA1).get(v2).simd(FMUL).simd(FADD).set(p);
        f.get(kN0).get(kN0).get(av).simd(FMUL).simd(FADD).get(kN2).get(kN3).get(av).simd(FMUL).simd(FADD).get(v2).simd(FMUL).simd(FADD).set(nn);
        f.get(kD0).get(kD0).get(v2).simd(FADD).get(p).simd(FMUL).simd(FADD).set(dd);
        f.f32x4(1).get(dd).simd(FDIV).set(r);
        f.get(a).get(nn).simd(FMUL).get(r).simd(FMUL).set(v);
        f.get(rD).get(t).op(ADD).get(v).store(o);
        f.get(rH).get(t).op(ADD).get(rH).get(t).op(ADD).load(o).get(v).simd(FADD).store(o);
        // slope = (N + |x| (N0 + 2 N2 |x| + 3 N3 x^2)) r - |x| N (2 |x| p + (D0 + x^2)(1 + 2 A1 |x|)) r^2
        f.get(rA).get(t).op(ADD);
        f.get(nn).get(av).get(kN0).f32x4(2 * N2).get(av).simd(FMUL).simd(FADD).f32x4(3 * N3).get(v2).simd(FMUL).simd(FADD).simd(FMUL).simd(FADD).get(r).simd(FMUL);
        f.get(av).get(nn).simd(FMUL).f32x4(2).get(av).simd(FMUL).get(p).simd(FMUL).get(kD0).get(v2).simd(FADD).f32x4(1).f32x4(2 * A1).get(av).simd(FMUL).simd(FADD).simd(FMUL).simd(FADD).simd(FMUL)
          .get(r).simd(FMUL).get(r).simd(FMUL).simd(FSUB);
        f.store(o);
      }
    }
    f.get(t).i32(32).op(ADD).tee(t).get(tE).op(LTU).op(0x0d, 0).end();
    f.get(ob).i32(1).op(ADD).tee(ob).get(M4).op(LTU).op(0x0d, 0).end();
    return f;
  }
  // dst[((4 ob + j) Cin + i) K + q] = sum_t A[4 ob + j][t] B[i][t - (K-1-q) d]   (0 dst, 1 A, 3 blocks, 4 Cin, 5 d, 6/7 t, 8 B)
  function dotFn(RB, K) {
    const f = new Fn(), DST = 0, SRC = 1, M4 = 3, CIN = 4, D = 5, T0 = 6, T1 = 7, B = 8;
    const ob = f.local(I32), i = f.local(I32), t = f.local(I32), rA = f.local(I32), rB = f.local(I32), g = f.local(I32), tE = f.local(I32);
    const oq = []; for (let q = 0; q < K; q++) oq.push(f.local(I32));
    const acc = []; for (let j = 0; j < 4 * K; j++) acc.push(f.local(V128));
    const av = [0, 1, 2, 3].map(() => f.local(V128)), bv = f.local(V128);
    for (let q = 0; q < K; q++) f.get(D).i32(-4 * (K - 1 - q)).op(MUL).set(oq[q]);
    f.get(T1).i32(4).op(MUL).set(tE);
    f.i32(0).set(ob).loop();
    f.get(SRC).get(ob).i32(4 * RB).op(MUL).op(ADD).set(rA);
    f.i32(0).set(i).loop();
    for (const a of acc) f.zero().set(a);
    f.get(B).get(i).i32(RB).op(MUL).op(ADD).set(rB);
    f.get(T0).i32(4).op(MUL).set(t).loop();
    for (let j = 0; j < 4; j++) f.get(rA).get(t).op(ADD).load(j * RB).set(av[j]);
    for (let q = 0; q < K; q++) {
      f.get(rB).get(t).op(ADD).get(oq[q]).op(ADD).load(0).set(bv);
      for (let j = 0; j < 4; j++) f.get(acc[j * K + q]).get(av[j]).get(bv).simd(FMUL).simd(FADD).set(acc[j * K + q]);
    }
    f.get(t).i32(16).op(ADD).tee(t).get(tE).op(LTU).op(0x0d, 0).end();
    for (let j = 0; j < 4; j++) {
      // g = dst + 4 (((4 ob + j) Cin + i) K)
      f.get(ob).i32(4).op(MUL).i32(j).op(ADD).get(CIN).op(MUL).get(i).op(ADD).i32(4 * K).op(MUL).get(DST).op(ADD).set(g);
      for (let q = 0; q < K; q++) { f.get(g); f.get(acc[j * K + q]).hsum(); f.op(0x38, 2, ...uleb(4 * q)); }
    }
    f.get(i).i32(1).op(ADD).tee(i).get(CIN).op(LTU).op(0x0d, 0).end();
    f.get(ob).i32(1).op(ADD).tee(ob).get(M4).op(LTU).op(0x0d, 0).end();
    return f;
  }
  // dst[o] = sum_t A[o][t], dst[4 M4 + o] = sum_t A[o][t] x[t] (x = 0: only the sums)   (0 dst, 1 A, 3 blocks, 6/7 t, 10 x)
  function rowsumFn(RB) {
    const f = new Fn(), DST = 0, SRC = 1, M4 = 3, T0 = 6, T1 = 7, X = 10;
    const o = f.local(I32), t = f.local(I32), r = f.local(I32), tE = f.local(I32), sb = f.local(V128), sm = f.local(V128), a = f.local(V128);
    f.get(T1).i32(4).op(MUL).set(tE);
    f.i32(0).set(o).loop();
    f.zero().set(sb).zero().set(sm).get(SRC).get(o).i32(RB).op(MUL).op(ADD).set(r);
    f.get(T0).i32(4).op(MUL).set(t).loop();
    f.get(r).get(t).op(ADD).load(0).tee(a).get(sb).simd(FADD).set(sb);
    f.get(X).op(0x45).op(0x45).if_().get(a).get(X).get(t).op(ADD).load(0).simd(FMUL).get(sm).simd(FADD).set(sm).end();
    f.get(t).i32(16).op(ADD).tee(t).get(tE).op(LTU).op(0x0d, 0).end();
    f.get(DST).get(o).i32(4).op(MUL).op(ADD); f.get(sb).hsum(); f.op(0x38, 2, 0);
    f.get(DST).get(o).i32(4).op(MUL).op(ADD).get(M4).i32(16).op(MUL).op(ADD); f.get(sm).hsum(); f.op(0x38, 2, 0);
    f.get(o).i32(1).op(ADD).tee(o).get(M4).i32(4).op(MUL).op(LTU).op(0x0d, 0).end();
    return f;
  }
  let simd = null;
  function simdOk() {
    if (simd === null) {
      try { const b = new Fn(), x = b.local(V128); b.f32x4(1).get(x).simd(FADD).set(x); simd = typeof WebAssembly === 'object' && WebAssembly.validate(wasmModule([b], 1)); } catch (e) { simd = false; }
    }
    return simd;
  }

  // the training segment in WebAssembly: the same interface and results as Net
  class NetW {
    constructor(pl, T) {
      if (T % 8) throw new Error('NAMTrain: T must be a multiple of 8');
      this.pl = pl; this.T = T;
      const dmax = Math.max(...pl.arrays.map((a) => Math.max(...a.layers.map((L) => L.d))));
      const FP = 8, RS = FP + T + 2 * dmax + 8, RB = 4 * RS; this.RS = RS; this.FP = FP;
      let top = 256;
      const alloc = (floats) => { const at = top; top += Math.ceil(floats / 4) * 16; return at; };
      const rows = (n) => alloc(p4(n) * RS) + 4 * FP; // address of frame 0 of row 0
      this.zeros = alloc(64);
      const conv = (M, Cin, K) => ({ M, Cin, K, at: alloc(p4(M) * Cin * K) });
      this.A = pl.arrays.map((a, ai) => {
        const C = a.C;
        return {
          wr: conv(C, a.ins, 1), wrT: ai > 0 ? conv(a.ins, C, 1) : null,
          L: a.layers.map(() => ({ wc: conv(C, C, K), wcT: conv(C, C, K), bc: alloc(p4(C)), wm: alloc(p4(C)), w1: conv(C, C, 1), w1T: conv(C, C, 1), b1: alloc(p4(C)) })),
          wh: conv(a.H, C, 1), whT: conv(C, a.H, 1), bh: alloc(p4(a.H)),
          h: a.layers.map(() => rows(C)).concat([rows(C)]), z: a.layers.map(() => rows(C)), dz: a.layers.map(() => rows(C)),
          hin: rows(C), hout: rows(a.H),
        };
      });
      const Cm = Math.max(...pl.arrays.map((a) => Math.max(a.C, a.H, a.ins)));
      this.x = rows(1); this.gA = rows(Cm); this.gB = rows(Cm); this.gz = rows(Cm); this.gh1 = rows(Cm); this.gh2 = rows(Cm);
      this.st = alloc(p4(Cm) * Cm * K + 2 * p4(Cm)); // gradient staging
      const fns = [convFn(RB, 1, -1, 'store', false), convFn(RB, K, -1, 'tanh', true), convFn(RB, 1, 1, 'muldz', false),
        convFn(RB, K, 1, 'store', false), dotFn(RB, 1), dotFn(RB, K), rowsumFn(RB)];
      const inst = new WebAssembly.Instance(new WebAssembly.Module(wasmModule(fns, Math.ceil(top / 65536) + 1)), {});
      const e = inst.exports; this.f32 = new Float32Array(e.m.buffer); this.bytes = top;
      this.k = { conv1: e.f0, tanh3: e.f1, muldz1: e.f2, convT3: e.f3, dot1: e.f4, dot3: e.f5, rowsum: e.f6 };
      this.y = new Float32Array(T);
    }
    _pack(c, get) { // W packed [block][i][q][4 rows], zero rows beyond M
      const f = this.f32, b = c.at >> 2, M = c.M, Cin = c.Cin, Kc = c.K;
      for (let ob = 0; ob < p4(M) >> 2; ob++) for (let i = 0; i < Cin; i++) for (let q = 0; q < Kc; q++) for (let j = 0; j < 4; j++) {
        const o = 4 * ob + j; f[b + (((ob * Cin + i) * Kc + q) << 2) + j] = o < M ? get(o, i, q) : 0;
      }
    }
    _vec(at, n, get) { const f = this.f32, b = at >> 2; for (let o = 0; o < p4(n); o++) f[b + o] = o < n ? get(o) : 0; }
    _load(W) {
      for (let ai = 0; ai < this.pl.arrays.length; ai++) {
        const a = this.pl.arrays[ai], B = this.A[ai], C = a.C, ins = a.ins;
        this._pack(B.wr, (o, i) => W[a.wr + o * ins + i]);
        if (B.wrT) this._pack(B.wrT, (i, c) => W[a.wr + c * ins + i]);
        a.layers.forEach((L, l) => {
          const S = B.L[l];
          this._pack(S.wc, (o, i, q) => W[L.wc + (o * C + i) * K + q]);
          this._pack(S.wcT, (i, o, q) => W[L.wc + (o * C + i) * K + q]);
          this._vec(S.bc, C, (o) => W[L.bc + o]); this._vec(S.wm, C, (o) => W[L.wm + o]);
          this._pack(S.w1, (o, i) => W[L.w1 + o * C + i]); this._pack(S.w1T, (i, o) => W[L.w1 + o * C + i]);
          this._vec(S.b1, C, (o) => W[L.b1 + o]);
        });
        this._pack(B.wh, (h, c) => W[a.wh + h * C + c]); this._pack(B.whT, (c, h) => W[a.wh + h * C + c]);
        this._vec(B.bh, a.H, (h) => (a.bias ? W[a.bh + h] : 0));
      }
    }
    _row(at, r) { return (at >> 2) + r * this.RS; } // float index of frame 0 of row r
    _clear(at, n, from, to) { const f = this.f32; for (let r = 0; r < p4(n); r++) { const b = this._row(at, r); f.fill(0, b + from, b + to); } }
    _clearRows(at, n) { const f = this.f32; for (let r = 0; r < p4(n); r++) { const b = this._row(at, r); f.fill(0, b - this.FP, b - this.FP + this.RS); } }
    forward(W, x) {
      const pl = this.pl, T = this.T, f = this.f32, k = this.k, Z = this.zeros, f8 = (v) => v & ~7;
      this._load(W);
      f.set(x.subarray(0, T), this.x >> 2);
      let inp = this.x, inC = 1, prev = null;
      for (let ai = 0; ai < pl.arrays.length; ai++) {
        const a = pl.arrays[ai], B = this.A[ai], C = a.C, M4 = p4(C) >> 2;
        k.conv1(B.h[0], inp, B.wr.at, M4, inC, 0, f8(a.inStart), T, Z, 0, 0, 0, 0, 0); // rechannel
        // the head input starts as the previous array's head (or 0); the layers add their activations
        if (prev) for (let r = 0; r < p4(C); r++) f.copyWithin(this._row(B.hin, r), this._row(prev, r), this._row(prev, r) + T);
        else this._clear(B.hin, C, 0, T);
        a.layers.forEach((L, l) => {
          const S = B.L[l], t0 = f8(L.zs);
          k.tanh3(B.z[l], B.h[l], S.wc.at, M4, C, L.d, t0, T, S.bc, S.wm, this.x, 0, B.dz[l], B.hin);
          k.conv1(B.h[l + 1], B.z[l], S.w1.at, M4, C, 0, t0, T, S.b1, 0, 0, B.h[l], 0, 0);
        });
        k.conv1(B.hout, B.hin, B.wh.at, p4(a.H) >> 2, C, 0, f8(a.end), T, B.bh, 0, 0, 0, 0, 0);
        prev = B.hout; inp = B.h[a.layers.length]; inC = C;
      }
      const s = W[pl.hs], y = this.y, o = this._row(prev, 0);
      for (let t = pl.S; t < T; t++) y[t] = s * f[o + t];
      return y;
    }
    backward(W, x, gy, G) {
      const pl = this.pl, T = this.T, S = pl.S, f = this.f32, k = this.k, Z = this.zeros, st = this.st, sf = st >> 2, f8 = (v) => v & ~7;
      const s = W[pl.hs];
      let ghout = this.gh1, ghin = this.gh2, gn = null, free = this.gA, other = this.gB;
      this._clearRows(ghout, 4);
      { const o = this._row(ghout, 0); for (let t = S; t < T; t++) f[o + t] = s * gy[t]; }
      const S8 = f8(S);
      for (let ai = pl.arrays.length - 1; ai >= 0; ai--) {
        const a = pl.arrays[ai], B = this.A[ai], C = a.C, M4 = p4(C) >> 2, H4 = p4(a.H) >> 2, nl = a.layers.length;
        // head: ghin = Wh^T ghout; dWh = ghout x hin; dbh = sum ghout
        this._clearRows(ghin, C);
        k.conv1(ghin, ghout, B.whT.at, M4, a.H, 0, S8, T, Z, 0, 0, 0, 0, 0);
        k.dot1(st, ghout, 0, H4, C, 0, S8, T, B.hin, 0, 0, 0, 0, 0);
        for (let h = 0; h < a.H; h++) for (let c = 0; c < C; c++) G[a.wh + h * C + c] += f[sf + h * C + c];
        if (a.bias) { k.rowsum(st, ghout, 0, H4, 0, 0, S8, T, 0, 0, 0, 0, 0, 0); for (let h = 0; h < a.H; h++) G[a.bh + h] += f[sf + h]; }
        if (!gn) { gn = free; this._clearRows(gn, C); free = other; }
        let gh = free;
        for (let l = nl - 1; l >= 0; l--) {
          const L = a.layers[l], Sx = B.L[l], zs = L.zs, hs = L.hs, z0 = f8(zs), h0 = f8(hs);
          // gz = (ghin + W1^T gn) * slope, zero before the layer's first complete frame
          this._clearRows(this.gz, C);
          k.muldz1(this.gz, gn, Sx.w1T.at, M4, C, 0, z0, T, Z, 0, 0, ghin, B.dz[l], 0);
          this._clear(this.gz, C, z0, zs);
          // dW1 = gn x z; db1 = sum gn
          k.dot1(st, gn, 0, M4, C, 0, z0, T, B.z[l], 0, 0, 0, 0, 0);
          for (let o = 0; o < C; o++) for (let i = 0; i < C; i++) G[L.w1 + o * C + i] += f[sf + o * C + i];
          k.rowsum(st, gn, 0, M4, 0, 0, z0, T, 0, 0, 0, 0, 0, 0);
          for (let o = 0; o < C; o++) G[L.b1 + o] += f[sf + o];
          // dWc = gz x shifted h; dbc = sum gz; dWm = sum gz x
          k.dot3(st, this.gz, 0, M4, C, L.d, z0, T, B.h[l], 0, 0, 0, 0, 0);
          for (let o = 0; o < C; o++) for (let i = 0; i < C; i++) for (let q = 0; q < K; q++) G[L.wc + (o * C + i) * K + q] += f[sf + (o * C + i) * K + q];
          k.rowsum(st, this.gz, 0, M4, 0, 0, z0, T, 0, 0, this.x, 0, 0, 0);
          for (let o = 0; o < C; o++) { G[L.bc + o] += f[sf + o]; G[L.wm + o] += f[sf + 4 * M4 + o]; }
          // gh = gn + transposed convolution of gz; zero before hs
          this._clearRows(gh, C);
          k.convT3(gh, this.gz, Sx.wcT.at, M4, C, L.d, h0, T, Z, 0, 0, gn, 0, 0);
          this._clear(gh, C, h0, hs);
          const tmp = gn; gn = gh; gh = tmp;
        }
        // rechannel: dWr = gn x inp; the previous array's output gradient gp = Wr^T gn
        const inp = ai === 0 ? this.x : this.A[ai - 1].h[pl.arrays[ai - 1].layers.length], i0 = f8(a.inStart);
        k.dot1(st, gn, 0, M4, a.ins, 0, i0, T, inp, 0, 0, 0, 0, 0);
        for (let c = 0; c < C; c++) for (let i = 0; i < a.ins; i++) G[a.wr + c * a.ins + i] += f[sf + c * a.ins + i];
        if (ai > 0) {
          const gp = gh;
          this._clearRows(gp, a.ins);
          k.conv1(gp, gn, B.wrT.at, p4(a.ins) >> 2, C, 0, i0, T, Z, 0, 0, 0, 0, 0);
          this._clear(gp, a.ins, i0, a.inStart);
          free = gn; gn = gp; other = free;
          const tmp = ghout; ghout = ghin; ghin = tmp;
        }
      }
    }
  }

  // ESR of one output against its target on [S, T) and the gradient for it; den = the batch's target energy
  function esrGrad(y, tgt, S, T, den, gy) {
    let num = 0; const k = 2 / den;
    for (let t = S; t < T; t++) { const e = y[t] - tgt[t]; num += e * e; gy[t] = k * e; }
    return num;
  }
  class Adam {
    constructor(n, lr = 0.004) { this.m = new Float64Array(n); this.v = new Float64Array(n); this.t = 0; this.lr = lr; }
    step(W, G, skip) {
      const b1 = 0.9, b2 = 0.999, m = this.m, v = this.v; this.t++;
      const c1 = 1 - Math.pow(b1, this.t), c2 = 1 - Math.pow(b2, this.t), lr = this.lr;
      for (let i = 0; i < W.length; i++) {
        if (i === skip) continue;
        const g = G[i]; m[i] = b1 * m[i] + (1 - b1) * g; v[i] = b2 * v[i] + (1 - b2) * g * g;
        W[i] -= lr * (m[i] / c1) / (Math.sqrt(v[i] / c2) + 1e-8);
      }
    }
  }

  // a .nam file (NAM's A1 WaveNet format, which the NAM plugin and Vitrium play)
  function toNam(cfg, W, rate, meta) {
    const d = new Date();
    return {
      version: '0.5.4', architecture: 'WaveNet', config: JSON.parse(JSON.stringify(cfg)),
      weights: Array.from(W, (v) => +v.toPrecision(9)), sample_rate: rate,
      metadata: Object.assign({ date: { year: d.getFullYear(), month: d.getMonth() + 1, day: d.getDate(), hour: d.getHours(), minute: d.getMinutes(), second: d.getSeconds() },
        name: null, modeled_by: null, gear_type: 'amp', gear_make: null, gear_model: null, tone_type: null, loudness: null, gain: null }, meta || {}),
    };
  }

  // ---------- the capture signal: what goes into the amp (our own, synthesised; about 2.5 minutes) ----------
  // A sync chirp, sine sweeps at three levels, noise at rising levels, then two minutes of plucked-string "playing"
  // (single notes, power chords, strummed chords, palm mutes, from soft to hard, with pauses), 12 s more of it with
  // another seed that is only used to check the model (never trained on), and a closing sync chirp: the two chirps
  // find the delay of the round trip and any drift between the sound card's output and input clocks.
  function signal(fs, seed = 2026, o = {}) { // o.play / o.val: seconds of playing (tests use less)
    let r = seed >>> 0;
    const rnd = () => { r = (r + 0x6D2B79F5) >>> 0; let t = r; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    const out = [], marks = {};
    let len = 0;
    const push = (a) => { out.push(a); len += a.length; };
    const quiet = (s) => push(new Float32Array(Math.round(s * fs)));
    const chirp = () => { // 0.25 s, 200 Hz - 4 kHz, Hann window
      const n = Math.round(0.25 * fs), a = new Float32Array(n), f0 = 200, f1 = 4000, k = Math.log(f1 / f0);
      for (let i = 0; i < n; i++) { const t = i / n, ph = 2 * Math.PI * f0 * (n / fs) * (Math.exp(k * t) - 1) / k; a[i] = 0.25 * Math.sin(ph) * Math.sin(Math.PI * t) ** 2; }
      return a;
    };
    const sweep = (amp) => { // 4 s log sweep 30 Hz - 16 kHz with 20 ms fades
      const n = 4 * fs, a = new Float32Array(n), f0 = 30, f1 = 16000, k = Math.log(f1 / f0), fd = Math.round(0.02 * fs);
      for (let i = 0; i < n; i++) { const t = i / n, ph = 2 * Math.PI * f0 * (n / fs) * (Math.exp(k * t) - 1) / k; a[i] = amp * Math.sin(ph) * Math.min(1, i / fd, (n - 1 - i) / fd); }
      return a;
    };
    const play = (secs) => { // plucked strings (Karplus-Strong) through a pickup-like low-pass
      const n = Math.round(secs * fs), a = new Float32Array(n), voices = [];
      let next = 0, lp1 = 0, lp2 = 0;
      const pluck = (midi, amp, mute, delay) => {
        const f = 440 * Math.pow(2, (midi - 69) / 12), L = Math.max(2, Math.round(fs / f)), b = new Float64Array(L);
        const bright = 0.35 + 0.6 * rnd(); let prev = 0;
        for (let k = 0; k < L; k++) { const w = 2 * rnd() - 1; prev = bright * w + (1 - bright) * prev; b[k] = prev; } // pick position / brightness
        voices.push({ b, i: 0, amp, damp: mute ? 0.47 : 0.4985 + 0.0013 * rnd(), wait: delay, life: Math.round((mute ? 0.25 : 2.5 + 2 * rnd()) * fs) });
      };
      for (let i = 0; i < n; i++) {
        if (i >= next) { // the next event
          const kind = rnd(), amp = 0.03 + 0.45 * Math.pow(rnd(), 1.4), mute = rnd() < 0.25;
          if (kind < 0.12) next = i + Math.round((0.4 + 0.8 * rnd()) * fs); // a pause
          else {
            if (voices.length > 8 || rnd() < 0.5) for (const v of voices) v.life = Math.min(v.life, Math.round(0.03 * fs)); // stop what rings
            const root = 40 + Math.floor(rnd() * 22);
            if (kind < 0.5) pluck(root + Math.floor(rnd() * 14), amp, mute, 0); // a single note
            else if (kind < 0.75) { pluck(root, amp, mute, 0); pluck(root + 7, amp * 0.9, mute, Math.round(0.004 * fs)); pluck(root + 12, amp * 0.8, mute, Math.round(0.008 * fs)); }
            else { // a strummed chord, down or up
              const shape = [0, 7, 12, 16, 19, 24], dn = rnd() < 0.6, gap = Math.round((0.006 + 0.012 * rnd()) * fs);
              shape.forEach((s, k) => pluck(root + s - (rnd() < 0.3 && k > 2 ? 1 : 0), amp * (0.75 + 0.25 * rnd()), mute, (dn ? k : 5 - k) * gap));
            }
            next = i + Math.round((mute ? 0.12 + 0.25 * rnd() : 0.2 + 0.9 * rnd()) * fs);
          }
        }
        let s = 0;
        for (let k = voices.length - 1; k >= 0; k--) {
          const v = voices[k];
          if (v.wait > 0) { v.wait--; continue; }
          const L = v.b.length, j = v.i + 1 === L ? 0 : v.i + 1, x = v.b[v.i];
          v.b[v.i] = v.damp * (x + v.b[j]); v.i = j;
          const fade = v.life < 1440 ? v.life / 1440 : 1;
          s += v.amp * x * fade;
          if (--v.life <= 0) voices.splice(k, 1);
        }
        lp1 += 0.55 * (s - lp1); lp2 += 0.55 * (lp1 - lp2); // two gentle poles (~5 kHz at 48 kHz): a pickup's top end
        a[i] = Math.max(-0.95, Math.min(0.95, lp2 + 0.0005 * (2 * rnd() - 1)));
      }
      return a;
    };
    quiet(1); marks.sync0 = len; push(chirp()); quiet(1);
    marks.trainStart = len;
    for (const amp of [0.03, 0.12, 0.45]) { if (amp === 0.45) marks.loud = len; push(sweep(amp)); if (amp === 0.45) marks.loudEnd = len; quiet(0.3); } // loud..loudEnd: the level check loops it
    for (let db = -42; db <= -6; db += 6) { // white noise, 0.75 s bursts
      const amp = Math.pow(10, db / 20) * Math.sqrt(3), m = Math.round(0.75 * fs), a = new Float32Array(m), fd = Math.round(0.01 * fs);
      for (let i = 0; i < m; i++) a[i] = amp * (2 * rnd() - 1) * Math.min(1, i / fd, (m - 1 - i) / fd);
      push(a); quiet(0.25);
    }
    push(play(o.play || 120));
    marks.trainEnd = len; quiet(0.5);
    r = (seed ^ 0x5bd1e995) >>> 0; marks.valStart = len; push(play(o.val || 12)); marks.valEnd = len;
    quiet(1); marks.sync1 = len; push(chirp()); quiet(1);
    const x = new Float32Array(len); let p = 0;
    for (const a of out) { x.set(a, p); p += a.length; }
    return Object.assign({ x, fs, chirpLen: Math.round(0.25 * fs) }, marks);
  }

  // ---------- training on several cores: workers each hold a share of the segments, the page sums their gradients ----------
  // A worker runs workerMain(port) with this file's code; port = { postMessage, onmessage } (a Web Worker's self, or a
  // small adapter around Node's worker_threads in the tests).
  function workerMain(port) {
    let pl = null, net = null, T = 0, trX = [], trY = [], vaX = [], vaY = [], gy = null;
    const esrOf = (W, X, Y, idx, G) => { // sums of squared error and of target energy; with G: the gradient too
      let num = 0, den = 0;
      for (const k of idx) {
        const x = X[k], y = Y[k], out = net.forward(W, x);
        for (let t = pl.S; t < T; t++) den += y[t] * y[t];
        if (G) { num += esrGrad(out, y, pl.S, T, 1, gy); net.backward(W, x, gy, G); } // gy = 2 e: G = d(num)/dW
        else for (let t = pl.S; t < T; t++) { const e = out[t] - y[t]; num += e * e; }
      }
      return { num, den };
    };
    port.onmessage = (e) => {
      const d = e.data;
      try {
        if (d.type === 'init') {
          pl = plan(d.cfg); T = d.T; gy = new Float32Array(T);
          net = simdOk() ? new NetW(pl, T) : new Net(pl, T);
          trX = d.trX; trY = d.trY; vaX = d.vaX; vaY = d.vaY;
          port.postMessage({ type: 'ready', kind: net instanceof NetW ? 'wasm' : 'js', n: trX.length });
        } else if (d.type === 'step') {
          const G = new Float64Array(pl.n), r = esrOf(d.W, trX, trY, d.idx, G);
          port.postMessage({ type: 'grad', G, num: r.num, den: r.den }, [G.buffer]);
        } else if (d.type === 'val') {
          const r = esrOf(d.W, vaX, vaY, vaX.map((_, i) => i), null);
          port.postMessage({ type: 'val', num: r.num, den: r.den });
        }
      } catch (err) { port.postMessage({ type: 'error', message: String(err && err.message || err) }); }
    };
  }

  // o: { x, y (Float32Array, aligned, same rate), fs, size, train: [a, b), val: [a, b) (output frames), epochs, workers,
  //      spawn() -> worker, onProgress(info), lr, gamma, batch, seed, ny }
  // run() resolves with { W, cfg, esr (best validation ESR), epochs, ms, kind }; stop() ends it early with the best so far.
  class Trainer {
    constructor(o) {
      this.o = Object.assign({ size: 'standard', epochs: 100, workers: 4, lr: 0.004, gamma: 0.993, batch: 16, seed: 1, ny: 8192 }, o);
      this.cfg = config(this.o.size); this.pl = plan(this.cfg); this.stopped = false; this.ws = [];
    }
    stop() { this.stopped = true; }
    _cut(from, to) { // segments whose outputs cover [from, to)
      const S = this.pl.S, T = this.T, ny = T - S, xs = [], ys = [];
      for (let s = from - S; s >= 0 && s + T <= to; s += ny) { xs.push(this.o.x.slice(s, s + T)); ys.push(this.o.y.slice(s, s + T)); }
      return { xs, ys };
    }
    async run() {
      const o = this.o, pl = this.pl, t0 = Date.now();
      this.T = (pl.S + o.ny + 7) & ~7;
      const tr = this._cut(o.train[0], o.train[1]), va = this._cut(o.val[0], o.val[1]);
      if (!tr.xs.length || !va.xs.length) throw new Error('NAMTrain: the recording is too short');
      let r = o.seed >>> 0;
      const rnd = () => { r = (r + 0x6D2B79F5) >>> 0; let t = r; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
      const nW = Math.max(1, Math.min(o.workers, tr.xs.length));
      // shuffle the segments onto the workers; the validation segments too
      const order = tr.xs.map((_, i) => i);
      for (let i = order.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; }
      const share = Array.from({ length: nW }, () => ({ trX: [], trY: [], vaX: [], vaY: [] }));
      order.forEach((k, i) => { share[i % nW].trX.push(tr.xs[k]); share[i % nW].trY.push(tr.ys[k]); });
      va.xs.forEach((x, i) => { share[i % nW].vaX.push(x); share[i % nW].vaY.push(va.ys[i]); });
      const ask = (w, msg, tf) => new Promise((res, rej) => {
        w.onmessage = (e) => { const d = e.data; if (d.type === 'error') rej(new Error(d.message)); else res(d); };
        w.postMessage(msg, tf || []);
      });
      try {
        for (let i = 0; i < nW; i++) this.ws.push(o.spawn());
        const ready = await Promise.all(this.ws.map((w, i) => {
          const s = share[i], tf = [...s.trX, ...s.trY, ...s.vaX, ...s.vaY].map((a) => a.buffer);
          return ask(w, { type: 'init', cfg: this.cfg, T: this.T, trX: s.trX, trY: s.trY, vaX: s.vaX, vaY: s.vaY }, tf);
        }));
        const kind = ready[0].kind, per = Math.max(1, Math.round(o.batch / nW)), steps = Math.max(1, Math.ceil(tr.xs.length / (per * nW)));
        let W = init(pl, o.seed);
        const opt = new Adam(pl.n, o.lr), val = async (Wv) => {
          const rs = await Promise.all(this.ws.map((w) => ask(w, { type: 'val', W: Wv })));
          return rs.reduce((a, b) => a + b.num, 0) / Math.max(1e-30, rs.reduce((a, b) => a + b.den, 0));
        };
        let best = await val(W), bestW = W.slice(), ep = 0;
        const hist = [best];
        for (ep = 0; ep < o.epochs && !this.stopped; ep++) {
          let num = 0, den = 0;
          for (let st = 0; st < steps && !this.stopped; st++) {
            const rs = await Promise.all(this.ws.map((w, i) => {
              const n = share[i].trX.length, idx = Array.from({ length: per }, () => Math.floor(rnd() * n));
              return ask(w, { type: 'step', W, idx });
            }));
            const G = new Float64Array(pl.n); let dn = 0;
            for (const q of rs) { for (let i = 0; i < pl.n; i++) G[i] += q.G[i]; num += q.num; dn += q.den; }
            den += dn;
            for (let i = 0; i < pl.n; i++) G[i] /= dn;
            opt.step(W, G, pl.hs);
            if (o.onProgress && (st & 7) === 7) o.onProgress({ epoch: ep, epochs: o.epochs, step: st + 1, steps, train: num / den, val: hist[hist.length - 1], best, ms: Date.now() - t0 });
          }
          opt.lr *= o.gamma;
          const v = await val(W);
          hist.push(v);
          if (v < best) { best = v; bestW = W.slice(); }
          if (o.onProgress) o.onProgress({ epoch: ep + 1, epochs: o.epochs, step: steps, steps, train: num / den, val: v, best, ms: Date.now() - t0 });
        }
        return { W: bestW, cfg: this.cfg, esr: best, history: hist, epochs: ep, ms: Date.now() - t0, kind, workers: nW, segments: tr.xs.length };
      } finally { for (const w of this.ws) { try { w.terminate(); } catch (e) { /* gone */ } } this.ws = []; }
    }
  }

  // The recording of the amp starts late by the sound card's round trip, and when input and output run on different
  // clocks it also slowly drifts. Find both sync chirps in the recording (coarse search at a quarter of the rate, then
  // sample-exact with a parabola through the peak) and line the recording up with the signal: a whole-sample shift, or
  // with drift a windowed-sinc resampling (Lanczos, 16 lobes). q0 / q1 = how clearly each chirp was found (0..1).
  function align(sig, y) {
    const fs = sig.fs, cl = sig.chirpLen, x = sig.x, maxLag = Math.round(0.9 * fs);
    const dec = (a) => { const n = a.length >> 2, o = new Float32Array(n); for (let i = 0; i < n; i++) o[i] = a[4 * i] + a[4 * i + 1] + a[4 * i + 2] + a[4 * i + 3]; return o; };
    const find = (at) => {
      const c = x.subarray(at, at + cl), seg = y.subarray(Math.min(y.length, at), Math.min(y.length, at + maxLag + cl));
      if (seg.length < cl + 8) return { d: 0, q: 0 };
      const cd = dec(c), yd = dec(seg), m = cd.length;
      let bl = 0, bv = -1;
      for (let L = 0; L + m <= yd.length; L++) { let s = 0; for (let i = 0; i < m; i++) s += cd[i] * yd[L + i]; const a = s < 0 ? -s : s; if (a > bv) { bv = a; bl = L; } }
      const dot = (L) => { let s = 0; if (L < 0 || L + cl > seg.length) return 0; for (let i = 0; i < cl; i++) s += c[i] * seg[L + i]; return s; };
      let L = 0, v = 0;
      for (let k = Math.max(0, 4 * bl - 8); k <= 4 * bl + 8; k++) { const s = dot(k); if (Math.abs(s) > Math.abs(v)) { v = s; L = k; } }
      const vm = dot(L - 1), vp = dot(L + 1), den = vm - 2 * v + vp, frac = den !== 0 ? Math.max(-0.5, Math.min(0.5, 0.5 * (vm - vp) / den)) : 0;
      let ec = 0, ey = 0; for (let i = 0; i < cl; i++) { ec += c[i] * c[i]; const w = L + i < seg.length ? seg[L + i] : 0; ey += w * w; }
      return { d: L + frac, q: Math.abs(v) / Math.sqrt(ec * ey + 1e-30), sign: v < 0 ? -1 : 1 };
    };
    const a = find(sig.sync0), b = find(sig.sync1);
    // a chirp's peak marks the delay at its middle; the amp's own delay (a fraction of a sample) is left to the model, as in NAM
    const slope = (b.d - a.d) / (sig.sync1 - sig.sync0), ref = sig.sync0 + 0.5 * cl, shift = Math.round(a.d), res = { delay: a.d, latencyMs: 1000 * a.d / fs, driftPpm: 1e6 * slope, q0: a.q, q1: b.q, invert: a.sign < 0 };
    if (!(a.q > 0.3 && b.q > 0.3) || Math.abs(slope) > 1e-3) return { ok: false, ...res };
    const n = x.length, out = new Float32Array(n);
    if (Math.abs(b.d - a.d) < 0.1) { // same clock: one whole-sample shift
      const d = Math.round(0.5 * (a.d + b.d));
      for (let t = 0; t < n; t++) out[t] = t + d < y.length ? y[t + d] : 0;
      return { ok: true, y: out, ...res };
    }
    const A = 16, P = 1024, K = new Float32Array((P + 1) * 2 * A); // Lanczos taps for P fractional phases
    for (let p = 0; p <= P; p++) {
      const f = p / P; let sum = 0;
      for (let k = 0; k < 2 * A; k++) { const u = k - (A - 1) - f, w = u === 0 ? 1 : Math.abs(u) >= A ? 0 : (A * Math.sin(Math.PI * u) * Math.sin(Math.PI * u / A)) / (Math.PI * Math.PI * u * u); K[p * 2 * A + k] = w; sum += w; }
      for (let k = 0; k < 2 * A; k++) K[p * 2 * A + k] /= sum;
    }
    for (let t = 0; t < n; t++) {
      const pos = t + shift + slope * (t - ref), i0 = Math.floor(pos), ph = Math.round((pos - i0) * P), base = i0 - (A - 1);
      if (base < 0 || base + 2 * A > y.length) continue;
      let s = 0; const ko = ph * 2 * A;
      for (let k = 0; k < 2 * A; k++) s += K[ko + k] * y[base + k];
      out[t] = s;
    }
    return { ok: true, y: out, ...res };
  }

  return { config, plan, init, Net, NetW, simdOk, esrGrad, Adam, toNam, signal, align, workerMain, Trainer, SIZES };
})();
