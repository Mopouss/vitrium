// ===================== NAM: Neural Amp Modeler captures (.nam files) =====================
// Plays models made with Neural Amp Modeler (neuralampmodeler.com; thousands are shared on TONE3000). This is our own
// JavaScript code, written from the MIT-licensed NeuralAmpModelerCore by Steven Atkinson: the same weight order, the
// same processing and the same "fast tanh" as the NAM plugin (NAM/wavenet, NAM/lstm.cpp, NAM/dsp.cpp, NAM/activations).
// Supported: WaveNet (standard, lite, feather, nano and other sizes, gated or not), LSTM, Linear and the newer A2 files
// (NAM 0.7): a "SlimmableContainer" holding the same capture as A2-Full and A2-Lite WaveNets, like example_models/A2.nam
// of NeuralAmpModelerCore. We play the full one, as the NAM plugin does by default. An A2 WaveNet is a classic one with
// per-layer kernel sizes, LeakyReLU and a head that is a convolution over time (kernel 16) instead of a 1x1.
// Not yet: the other A2 options (bottleneck, FiLM, head1x1, grouped convolutions, slimmable layers, post-stack head) and
// the old ConvNet. Such files are refused with a clear error instead of sounding wrong.
// measure() tells how loud a model plays Vitrium's reference guitar: the amp brings every capture to one level with it.
// At another sample rate than its own (a 48 kHz model on a 44.1 kHz sound card) a model runs between two resamplers.
// A WaveNet runs as WebAssembly SIMD code that this file writes for each model (see "WebAssembly" below): about ten
// times faster than plain JavaScript. Without WebAssembly SIMD the plain JavaScript version plays it.
// Shared by the audio thread (worklet / live engine) and the page (to check a file and show what is in it).
const NAM = (() => {
  const err = (code, a, b) => { const e = new Error('NAM ' + code + (a !== undefined ? ' ' + a : '') + (b !== undefined ? ' / ' + b : '')); e.code = code; e.a = a; e.b = b; return e; };
  const isNum = (v) => typeof v === 'number' && isFinite(v);
  const int = (v, what) => { if (!Number.isInteger(v) || v < 0) throw err('bad', what); return v; };
  const p4 = (n) => (n + 3) & ~3;

  // ---------- activations (NAM/activations: names and parameters as in the .nam file) ----------
  const ACT = { Tanh: 0, Fasttanh: 0, Hardtanh: 1, ReLU: 2, LeakyReLU: 3, Sigmoid: 4, SiLU: 5, Hardswish: 6, LeakyHardtanh: 7, LeakyHardTanh: 7, Softsign: 8, PReLU: 9 };
  function act(j) {
    const name = typeof j === 'string' ? j : j && typeof j === 'object' ? j.type : null;
    if (!(name in ACT)) throw err('act', name);
    const f = { t: ACT[name], s: 0.01, lo: -1, hi: 1, ls: 0.01, hs: 0.01, slopes: null };
    if (j && typeof j === 'object') {
      if (f.t === 3 && isNum(j.negative_slope)) f.s = j.negative_slope;
      if (f.t === 9) {
        if (isNum(j.negative_slope)) f.s = j.negative_slope;
        else if (Array.isArray(j.negative_slopes)) f.slopes = Float64Array.from(j.negative_slopes);
        else f.s = 0.25; // PyTorch's PReLU default
      }
      if (f.t === 7) {
        if (isNum(j.min_val)) f.lo = j.min_val; if (isNum(j.max_val)) f.hi = j.max_val;
        if (isNum(j.min_slope)) f.ls = j.min_slope; if (isNum(j.max_slope)) f.hs = j.max_slope;
      }
    } else if (f.t === 9) f.s = 0.25;
    return f;
  }
  // in place on a[o .. o+n); row = channel (PReLU can have one slope per channel)
  function applyAct(f, a, o, n, row) {
    const e = o + n;
    switch (f.t) {
      case 0: // NAM's fast_tanh (the plugin's default for "Tanh")
        for (let i = o; i < e; i++) {
          const x = a[i], ax = x < 0 ? -x : x, x2 = x * x, d = x + 0.814642734961073 * x * ax;
          a[i] = x * (2.45550750702956 + 2.45550750702956 * ax + (0.893229853513558 + 0.821226666969744 * ax) * x2)
            / (2.44506634652299 + (2.44506634652299 + x2) * (d < 0 ? -d : d));
        }
        break;
      case 1: for (let i = o; i < e; i++) { const x = a[i]; a[i] = x < -1 ? -1 : x > 1 ? 1 : x; } break;
      case 2: for (let i = o; i < e; i++) if (a[i] < 0) a[i] = 0; break;
      case 3: { const s = f.s; for (let i = o; i < e; i++) if (a[i] < 0) a[i] *= s; break; }
      case 4: for (let i = o; i < e; i++) a[i] = 1 / (1 + Math.exp(-a[i])); break;
      case 5: for (let i = o; i < e; i++) { const x = a[i]; a[i] = x / (1 + Math.exp(-x)); } break;
      case 6: for (let i = o; i < e; i++) { const x = a[i], r = x + 3; a[i] = x * (r < 0 ? 0 : r > 6 ? 6 : r) / 6; } break;
      case 7: {
        const lo = f.lo, hi = f.hi, ls = f.ls, hs = f.hs;
        for (let i = o; i < e; i++) { const x = a[i]; a[i] = x < lo ? lo + ls * (x - lo) : x > hi ? hi + hs * (x - hi) : x; }
        break;
      }
      case 8: for (let i = o; i < e; i++) { const x = a[i]; a[i] = x / (1 + (x < 0 ? -x : x)); } break;
      case 9: {
        const s = f.slopes ? f.slopes[Math.min(row, f.slopes.length - 1)] : f.s;
        for (let i = o; i < e; i++) if (a[i] < 0) a[i] *= s;
        break;
      }
    }
  }
  const fTanh = (x) => {
    const ax = x < 0 ? -x : x, x2 = x * x, d = x + 0.814642734961073 * x * ax;
    return x * (2.45550750702956 + 2.45550750702956 * ax + (0.893229853513558 + 0.821226666969744 * ax) * x2)
      / (2.44506634652299 + (2.44506634652299 + x2) * (d < 0 ? -d : d));
  };
  const fSigm = (x) => 0.5 * (fTanh(0.5 * x) + 1);

  // ---------- WaveNet structure (NAM/wavenet: layer arrays of dilated convolutions, summed into a head) ----------
  const FILM = ['conv_pre_film', 'conv_post_film', 'input_mixin_pre_film', 'input_mixin_post_film', 'activation_pre_film',
    'activation_post_film', 'layer1x1_post_film', 'head1x1_post_film'];
  function parseArray(lc, ai) {
    if (!lc || typeof lc !== 'object') throw err('bad', 'layer array ' + ai);
    // the newer options, only accepted when they leave the classic structure as it is
    if ((lc.groups_input ?? 1) !== 1 || (lc.groups_input_mixin ?? 1) !== 1) throw err('a2', 'groups');
    const C = int(lc.channels, 'channels');
    if ((lc.bottleneck ?? C) !== C) throw err('a2', 'bottleneck');
    if (lc.layer1x1 && (lc.layer1x1.active === false || (lc.layer1x1.groups ?? 1) !== 1)) throw err('a2', 'layer1x1');
    if (lc.head1x1 && lc.head1x1.active) throw err('a2', 'head1x1');
    for (const k of FILM) if (lc[k] && lc[k] !== false && lc[k].active !== false) throw err('a2', 'FiLM');
    if (lc.slimmable && typeof lc.slimmable === 'object') throw err('a2', 'slimmable');
    // the head ("head rechannel"): a 1x1 in classic files; in A2 files a causal convolution over time
    let head, bias, hk = 1, hd = 1;
    if (lc.head && typeof lc.head === 'object') {
      head = int(lc.head.out_channels, 'head'); bias = !!lc.head.bias;
      hk = int(lc.head.kernel_size ?? 1, 'head kernel'); hd = int(lc.head.head_dilation ?? 1, 'head dilation');
      if (hk < 1 || hd < 1) throw err('bad', 'head kernel');
    } else { head = int(lc.head_size, 'head_size'); bias = !!lc.head_bias; }
    const dil = lc.dilations;
    if (!Array.isArray(dil) || !dil.length) throw err('bad', 'dilations');
    const nl = dil.length;
    let ks;
    if (Array.isArray(lc.kernel_sizes)) ks = lc.kernel_sizes; else ks = new Array(nl).fill(lc.kernel_size);
    if (ks.length !== nl) throw err('bad', 'kernel_sizes');
    const acts = Array.isArray(lc.activation) ? lc.activation : new Array(nl).fill(lc.activation);
    if (acts.length !== nl) throw err('bad', 'activation');
    let gm;
    if (lc.gating_mode !== undefined) gm = Array.isArray(lc.gating_mode) ? lc.gating_mode : new Array(nl).fill(lc.gating_mode);
    else gm = new Array(nl).fill(lc.gated ? 'gated' : 'none');
    if (gm.length !== nl) throw err('bad', 'gating_mode');
    const sec = lc.secondary_activation;
    const layers = dil.map((d, l) => {
      const g = gm[l];
      if (g !== 'none' && g !== 'gated') throw err('a2', 'gating ' + g);
      const gated = g === 'gated';
      const s = !gated ? null : sec === undefined ? act('Sigmoid') : act(Array.isArray(sec) ? sec[l] : sec);
      return { d: int(d, 'dilation'), k: int(ks[l], 'kernel'), act: act(acts[l]), gated, sec: s };
    });
    for (const L of layers) if (L.d < 1 || L.k < 1) throw err('bad', 'kernel');
    if (C < 1 || head < 1) throw err('bad', 'channels');
    return { inSize: int(lc.input_size, 'input_size'), cond: int(lc.condition_size, 'condition_size'), C, head, bias, hk, hd, layers };
  }
  function planWaveNet(cfg) {
    if (cfg.condition_dsp != null) throw err('a2', 'condition_dsp');
    if (cfg.head != null) throw err('a2', 'head');
    if ((cfg.in_channels ?? 1) !== 1) throw err('a2', 'in_channels');
    if (!Array.isArray(cfg.layers) || !cfg.layers.length) throw err('bad', 'layers');
    const A = cfg.layers.map(parseArray);
    A.forEach((a, i) => {
      if (a.cond !== 1) throw err('a2', 'condition_size');
      if (i === 0 ? a.inSize !== 1 : a.inSize !== A[i - 1].C) throw err('bad', 'input_size');
      if (i > 0 && a.C !== A[i - 1].head) throw err('bad', 'head_size');
    });
    if (A[A.length - 1].head !== 1) throw err('bad', 'output');
    let need = 1, macs = 0, hist = 0, maxHist = 0;
    for (const a of A) {
      need += a.C * a.inSize + a.head * a.C * a.hk + (a.bias ? a.head : 0);
      macs += a.C * a.inSize + a.head * a.C * a.hk;
      { const h = a.hd * (a.hk - 1); hist += h; maxHist = Math.max(maxHist, h); }
      for (const L of a.layers) {
        const Z = L.gated ? 2 * a.C : a.C, h = L.d * (L.k - 1);
        need += Z * a.C * L.k + Z + Z * a.cond + a.C * a.C + a.C;
        macs += Z * a.C * L.k + Z + a.C * a.C + a.C;
        hist += h; maxHist = Math.max(maxHist, h);
      }
    }
    return { A, need, macs, prewarm: 1 + hist, maxHist };
  }
  // the weights in NAM's order: per array rechannel, per layer (dilated conv + bias, input mixin, 1x1 + bias), head (+ bias);
  // head scale. A convolution's weights go [out][in][tap], the last tap on the newest frame.
  function readWaveNet(pl, w) {
    let p = 0;
    const take = (n) => { const r = new Float64Array(n); for (let i = 0; i < n; i++) r[i] = w[p + i]; p += n; return r; };
    const arrays = pl.A.map((a) => {
      const r = { wr: take(a.C * a.inSize), layers: [] };
      for (const L of a.layers) {
        const Z = L.gated ? 2 * a.C : a.C;
        r.layers.push({ wc: take(Z * a.C * L.k), bc: take(Z), wm: take(Z * a.cond), w1: take(a.C * a.C), b1: take(a.C) });
      }
      r.wh = take(a.head * a.C * a.hk); r.bh = a.bias ? take(a.head) : null;
      return r;
    });
    return { arrays, headScale: w[p] };
  }

  // ---------- WaveNet in plain JavaScript (also the reference the WebAssembly version is tested against) ----------
  class WaveNet {
    constructor(pl, w, maxBlock) {
      const W = readWaveNet(pl, w), MB = this.MB = maxBlock, R = Math.max(4 * MB, 2048);
      let maxZ = 1;
      this.arrays = pl.A.map((pa, ai) => {
        const wa = W.arrays[ai];
        const a = { C: pa.C, inSize: pa.inSize, head: pa.head, hk: pa.hk, hd: pa.hd, wr: wa.wr, wh: wa.wh, bh: wa.bh, buf: [], len: [], pos: [], hist: [] };
        if (pa.hk > 1) { // an A2 head convolves the head inputs over time: keep their past frames
          a.hh = pa.hd * (pa.hk - 1); a.hlen = a.hh + R; a.hpos = a.hh; a.hb = new Float64Array(pa.C * a.hlen);
        }
        a.layers = pa.layers.map((L, l) => {
          const Z = L.gated ? 2 * pa.C : pa.C, h = L.d * (L.k - 1);
          maxZ = Math.max(maxZ, Z);
          a.hist.push(h); a.len.push(h + R); a.pos.push(h); a.buf.push(new Float64Array(pa.C * (h + R)));
          return Object.assign({}, L, wa.layers[l]);
        });
        a.out = new Float64Array(pa.C * MB);
        return a;
      });
      this.headScale = W.headScale;
      this.z = new Float64Array(maxZ * MB);
      this.heads = [new Float64Array(pl.A[0].C * MB)];
      for (const a of pl.A) this.heads.push(new Float64Array(a.head * MB));
      this.macs = pl.macs; this.prewarm = pl.prewarm; this.kind = 'js';
    }
    reset() {
      for (const a of this.arrays) {
        a.buf.forEach((b) => b.fill(0)); a.hist.forEach((h, l) => { a.pos[l] = h; });
        if (a.hb) { a.hb.fill(0); a.hpos = a.hh; }
      }
    }
    // x -> y; x and y may be the same array
    process(x, y, n) {
      const A = this.arrays, MB = this.MB, H = this.heads, s = this.headScale, out = H[A.length];
      for (let off = 0; off < n; off += MB) {
        const m = Math.min(MB, n - off), xs = off ? x.subarray(off, off + m) : x;
        { const h0 = H[0]; for (let c = 0; c < A[0].C; c++) h0.fill(0, c * MB, c * MB + m); }
        for (let i = 0; i < A.length; i++) this._array(A[i], i === 0 ? xs : A[i - 1].out, i === 0 ? 0 : MB, xs, H[i], H[i + 1], m);
        for (let t = 0; t < m; t++) y[off + t] = s * out[t];
      }
    }
    _array(a, inp, inStride, cond, hIn, hOut, n) {
      const C = a.C, MB = this.MB, z = this.z, nl = a.layers.length;
      for (let l = 0; l < nl; l++) { // keep room for n new frames after each layer's history
        if (a.pos[l] + n > a.len[l]) {
          const B = a.buf[l], h = a.hist[l], len = a.len[l], p = a.pos[l];
          for (let c = 0; c < C; c++) B.copyWithin(c * len, c * len + p - h, c * len + p);
          a.pos[l] = h;
        }
      }
      { // rechannel (1x1, no bias) into the first layer's buffer
        const B = a.buf[0], len = a.len[0], p = a.pos[0], wr = a.wr, ins = a.inSize;
        for (let c = 0; c < C; c++) {
          const o = c * len + p;
          for (let i = 0; i < ins; i++) {
            const w = wr[c * ins + i], s = i * inStride;
            if (i === 0) for (let t = 0; t < n; t++) B[o + t] = w * inp[s + t];
            else for (let t = 0; t < n; t++) B[o + t] += w * inp[s + t];
          }
        }
      }
      for (let l = 0; l < nl; l++) {
        const L = a.layers[l], B = a.buf[l], len = a.len[l], p = a.pos[l], K = L.k, d = L.d;
        const Z = L.gated ? 2 * C : C, wc = L.wc, bc = L.bc, wm = L.wm;
        // dilated convolution + bias + input mixin (the condition is the model input)
        for (let o = 0; o < Z; o++) {
          const zo = o * MB, b = bc[o], m = wm[o];
          for (let t = 0; t < n; t++) z[zo + t] = b + m * cond[t];
          for (let i = 0; i < C; i++) {
            const wb = (o * C + i) * K, s = i * len + p;
            if (K === 3) {
              const w0 = wc[wb], w1 = wc[wb + 1], w2 = wc[wb + 2], s0 = s - 2 * d, s1 = s - d;
              for (let t = 0; t < n; t++) z[zo + t] += w0 * B[s0 + t] + w1 * B[s1 + t] + w2 * B[s + t];
            } else {
              for (let k = 0; k < K; k++) {
                const w = wc[wb + k], sk = s - d * (K - 1 - k);
                for (let t = 0; t < n; t++) z[zo + t] += w * B[sk + t];
              }
            }
          }
        }
        if (!L.gated) for (let o = 0; o < C; o++) applyAct(L.act, z, o * MB, n, o);
        else {
          for (let o = 0; o < C; o++) { applyAct(L.act, z, o * MB, n, o); applyAct(L.sec, z, (C + o) * MB, n, o); }
          for (let o = 0; o < C; o++) { const a0 = o * MB, b0 = (C + o) * MB; for (let t = 0; t < n; t++) z[a0 + t] *= z[b0 + t]; }
        }
        for (let o = 0; o < C; o++) { const r = o * MB; for (let t = 0; t < n; t++) hIn[r + t] += z[r + t]; }
        // 1x1 + bias + the residual -> next layer's buffer (or the array output)
        const last = l === nl - 1, D = last ? a.out : a.buf[l + 1], dl = last ? MB : a.len[l + 1], dp = last ? 0 : a.pos[l + 1];
        const w1 = L.w1, b1 = L.b1;
        for (let o = 0; o < C; o++) {
          const dst = o * dl + dp, src = o * len + p, b = b1[o];
          for (let t = 0; t < n; t++) D[dst + t] = B[src + t] + b;
          for (let i = 0; i < C; i++) {
            const w = w1[o * C + i], zi = i * MB;
            for (let t = 0; t < n; t++) D[dst + t] += w * z[zi + t];
          }
        }
      }
      for (let l = 0; l < nl; l++) a.pos[l] += n;
      // head rechannel: a 1x1, or (A2) a causal convolution over the head inputs' past frames
      const wh = a.wh, bh = a.bh, K = a.hk;
      let src = hIn, sl = MB, sp = 0;
      if (a.hb) {
        const hb = a.hb, len = a.hlen, h0 = a.hh;
        if (a.hpos + n > len) { for (let c = 0; c < C; c++) hb.copyWithin(c * len, c * len + a.hpos - h0, c * len + a.hpos); a.hpos = h0; }
        for (let c = 0; c < C; c++) for (let t = 0; t < n; t++) hb[c * len + a.hpos + t] = hIn[c * MB + t];
        src = hb; sl = len; sp = a.hpos; a.hpos += n;
      }
      for (let h = 0; h < a.head; h++) {
        const r = h * MB, b = bh ? bh[h] : 0;
        for (let t = 0; t < n; t++) hOut[r + t] = b;
        for (let o = 0; o < C; o++) {
          for (let k = 0; k < K; k++) {
            const w = wh[(h * C + o) * K + k], s = o * sl + sp - a.hd * (K - 1 - k);
            for (let t = 0; t < n; t++) hOut[r + t] += w * src[s + t];
          }
        }
      }
    }
  }

  // ---------- WebAssembly: our own small code writer, enough to compile a WaveNet into SIMD code ----------
  // Every matrix step of the model becomes one function (i32 pos, i32 frames): 4 output rows x 8 frames per pass,
  // two f32x4 vectors per row, 32-bit floats like the NAM plugin. The weights and all buffers live in one memory.
  const uleb = (n) => { const o = []; do { let b = n & 127; n = Math.floor(n / 128); if (n) b |= 128; o.push(b); } while (n); return o; };
  const sleb = (n) => { const o = []; for (;;) { const b = n & 127; n >>= 7; if ((n === 0 && !(b & 64)) || (n === -1 && (b & 64))) { o.push(b); return o; } o.push(b | 128); } };
  const cat = (dst, src) => { for (let i = 0; i < src.length; i++) dst.push(src[i]); return dst; };
  const I32 = 0x7f, V128 = 0x7b, SHL = 0x74, ADDI = 0x6a, SUBI = 0x6b, MULI = 0x6c, LTU = 0x49, BRIF = 0x0d;
  const FABS = 224, FADD = 228, FMUL = 230, FDIV = 231, FMIN = 232, FMAX = 233;
  class Body {
    constructor() { this.code = []; this.types = []; }
    local(t) { this.types.push(t); return 1 + this.types.length; } // after the two parameters
    op(...b) { cat(this.code, b); return this; }
    get(i) { return this.op(0x20, ...uleb(i)); }
    set(i) { return this.op(0x21, ...uleb(i)); }
    tee(i) { return this.op(0x22, ...uleb(i)); }
    i32(v) { return this.op(0x41, ...sleb(v | 0)); }
    f32x4(v) { return this.op(0x43, ...new Uint8Array(new Float32Array([v]).buffer), 0xfd, 0x13); } // f32.const + f32x4.splat
    zero() { return this.op(0xfd, 0x0c, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0); }
    simd(c) { return this.op(0xfd, ...uleb(c)); }
    load(off) { return this.op(0xfd, 0x00, 0, ...uleb(off)); }   // v128.load
    splat(off) { return this.op(0xfd, 0x09, 0, ...uleb(off)); }  // v128.load32_splat
    store(off) { return this.op(0xfd, 0x0b, 0, ...uleb(off)); }  // v128.store
    loop() { return this.op(0x03, 0x40); }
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
  function wasmModule(bodies, pages) {
    const out = [0, 0x61, 0x73, 0x6d, 1, 0, 0, 0];
    const sec = (id, b) => { out.push(id); cat(out, uleb(b.length)); cat(out, b); };
    const name = (s) => cat(uleb(s.length), Array.from(s, (c) => c.charCodeAt(0)));
    sec(1, [1, 0x60, 2, I32, I32, 0]);                        // one type: (i32, i32) -> ()
    sec(3, cat(uleb(bodies.length), bodies.map(() => 0)));
    sec(5, cat([1, 0], uleb(pages)));                          // memory
    const ex = cat(uleb(bodies.length + 1), cat(name('m'), [2, 0]));
    bodies.forEach((b, i) => { cat(ex, name('f' + i)); ex.push(0); cat(ex, uleb(i)); });
    sec(7, ex);
    const code = uleb(bodies.length);
    for (const b of bodies) { const by = b.bytes(); cat(code, uleb(by.length)); cat(code, by); }
    sec(10, code);
    return new Uint8Array(out);
  }
  const TANH = [2.45550750702956, 0.893229853513558, 0.821226666969744, 2.44506634652299, 0.814642734961073];
  // activations done inside the SIMD code; the others run in JavaScript between the steps
  function simdAct(L) {
    if (L.gated) return null;
    const f = L.act;
    if (f.t === 0) return { kind: 'tanh' };
    if (f.t === 2) return { kind: 'relu' };
    if (f.t === 1) return { kind: 'clip', lo: -1, hi: 1 };
    if ((f.t === 3 || (f.t === 9 && !f.slopes)) && f.s >= 0 && f.s <= 1) return { kind: 'leaky', s: f.s };
    return null;
  }
  function emitAct(f, act, a, v, ax, x2, k) {
    if (!act) f.get(a).set(v);
    else if (act.kind === 'tanh') { // x (A + A|x| + (B + C|x|) x^2) / (D + (D + x^2) |x + E x |x||)
      f.get(a).simd(FABS).set(ax).get(a).get(a).simd(FMUL).set(x2);
      f.get(a).get(k[0]).get(k[0]).get(ax).simd(FMUL).simd(FADD).get(k[1]).get(k[2]).get(ax).simd(FMUL).simd(FADD)
        .get(x2).simd(FMUL).simd(FADD).simd(FMUL);
      f.get(k[3]).get(k[3]).get(x2).simd(FADD).get(a).get(k[4]).get(a).simd(FMUL).get(ax).simd(FMUL).simd(FADD).simd(FABS)
        .simd(FMUL).simd(FADD).simd(FDIV).set(v);
    } else if (act.kind === 'relu') f.get(a).zero().simd(FMAX).set(v);
    else if (act.kind === 'clip') f.get(a).f32x4(act.lo).simd(FMAX).f32x4(act.hi).simd(FMIN).set(v);
    else f.get(a).get(a).f32x4(act.s).simd(FMUL).simd(FMAX).set(v); // leaky, slope 0..1
  }
  // dst[o][t] = act(bias[o] + mix[o] in[t] + res[o][t] + sum_i sum_k W[o][i][k] src[i][t - (K-1-k) d]), optionally head[o][t] += dst[o][t].
  // Rows are padded to a multiple of 4 (zero weights), W packed as [row block][i][k][4 rows]. A ring buffer is addressed
  // from the current frame position (the pos parameter), a flat one from frame 0.
  function gemm(g) {
    const f = new Body(), POS = 0, N8 = 1, Mp = p4(g.M);
    const ob = f.local(I32), t4 = f.local(I32), i = f.local(I32), s = f.local(I32), w = f.local(I32);
    const rD = f.local(I32), rR = f.local(I32), rH = f.local(I32), pB = f.local(I32), nB = f.local(I32);
    const acc = []; for (let j = 0; j < 8; j++) acc.push(f.local(V128));
    const xa = f.local(V128), xb = f.local(V128), wv = f.local(V128), v = f.local(V128), ax = f.local(V128), x2 = f.local(V128);
    const k = g.act && g.act.kind === 'tanh' ? TANH.map(() => f.local(V128)) : null;
    const rowBase = (r, to) => { f.get(ob).i32(4 * r.stride).op(MULI).i32(r.addr).op(ADDI); if (r.ring) f.get(pB).op(ADDI); f.set(to); };
    f.get(POS).i32(2).op(SHL).set(pB).get(N8).i32(2).op(SHL).set(nB);
    if (k) TANH.forEach((c, j) => f.f32x4(c).set(k[j]));
    f.i32(0).set(ob).loop();
    rowBase(g.dst, rD);
    if (g.res) rowBase(g.res, rR);
    if (g.head) rowBase(g.head, rH);
    f.i32(0).set(t4).loop();
    for (let j = 0; j < 4; j++) for (let h = 0; h < 2; h++) {
      if (g.bias != null) f.get(ob).i32(2).op(SHL).splat(g.bias + 4 * j); else f.zero();
      if (g.mix != null) f.get(ob).i32(2).op(SHL).splat(g.mix + 4 * j).get(t4).load(g.IN + 16 * h).simd(FMUL).simd(FADD);
      if (g.res) f.get(rR).get(t4).op(ADDI).load(4 * j * g.res.stride + 16 * h).simd(FADD);
      f.set(acc[2 * j + h]);
    }
    f.get(t4).i32(g.src.addr - (g.src.ring ? 4 * (g.K - 1) * g.d : 0)).op(ADDI);
    if (g.src.ring) f.get(pB).op(ADDI);
    f.set(s);
    f.get(ob).i32(4 * g.Cin * g.K).op(MULI).i32(g.W).op(ADDI).set(w);
    f.i32(g.Cin).set(i).loop();
    for (let q = 0; q < g.K; q++) {
      f.get(s).load(4 * q * g.d).set(xa).get(s).load(4 * q * g.d + 16).set(xb);
      for (let j = 0; j < 4; j++) {
        f.get(w).splat(16 * q + 4 * j).set(wv);
        f.get(acc[2 * j]).get(wv).get(xa).simd(FMUL).simd(FADD).set(acc[2 * j]);
        f.get(acc[2 * j + 1]).get(wv).get(xb).simd(FMUL).simd(FADD).set(acc[2 * j + 1]);
      }
    }
    f.get(s).i32(4 * g.src.stride).op(ADDI).set(s).get(w).i32(16 * g.K).op(ADDI).set(w);
    f.get(i).i32(1).op(SUBI).tee(i).op(BRIF, 0).end();
    for (let j = 0; j < 4; j++) for (let h = 0; h < 2; h++) {
      emitAct(f, g.act, acc[2 * j + h], v, ax, x2, k);
      f.get(rD).get(t4).op(ADDI).get(v).store(4 * j * g.dst.stride + 16 * h);
      if (g.head) {
        const o = 4 * j * g.head.stride + 16 * h;
        f.get(rH).get(t4).op(ADDI).get(rH).get(t4).op(ADDI).load(o).get(v).simd(FADD).store(o);
      }
    }
    f.get(t4).i32(32).op(ADDI).tee(t4).get(nB).op(LTU).op(BRIF, 0).end();
    f.get(ob).i32(4).op(ADDI).tee(ob).i32(Mp).op(LTU).op(BRIF, 0).end();
    return f;
  }
  let simd = null;
  function simdOk() {
    if (simd === null) {
      try {
        const b = new Body(), x = b.local(V128);
        b.f32x4(1).get(x).simd(FADD).set(x);
        simd = typeof WebAssembly === 'object' && WebAssembly.validate(wasmModule([b], 1));
      } catch (e) { simd = false; }
    }
    return simd;
  }

  class WaveNetWasm {
    constructor(pl, wts, maxBlock) {
      const Wt = readWaveNet(pl, wts), A = pl.A, N = A.length;
      const MB = this.MB = maxBlock, MBp = this.MBp8 = (MB + 7) & ~7;
      // every layer buffer keeps (K-1) d past frames; they all share one frame position, moved back now and then
      const maxHist = this.maxHist = pl.maxHist, L = this.L = maxHist + Math.max(4096, 4 * MBp);
      let top = 0;
      const alloc = (floats) => { const at = top; top += p4(floats) * 4; return at; };
      const data = [];
      const pack = (M, Cin, K, get) => {
        const a = new Float32Array(p4(M) * Cin * K);
        for (let o = 0; o < M; o++) for (let i = 0; i < Cin; i++) for (let q = 0; q < K; q++) a[(((o >> 2) * Cin + i) * K + q) * 4 + (o & 3)] = get(o, i, q);
        const at = alloc(a.length); data.push([at, a]); return at;
      };
      const vec = (M, get) => { const a = new Float32Array(p4(M)); for (let o = 0; o < M; o++) a[o] = get(o); const at = alloc(a.length); data.push([at, a]); return at; };
      // weights first (the head scale goes into the last head) ...
      const WA = A.map((a, ai) => {
        const wa = Wt.arrays[ai], C = a.C, sc = ai === N - 1 ? Wt.headScale : 1;
        return {
          wr: pack(C, a.inSize, 1, (o, i) => wa.wr[o * a.inSize + i]),
          layers: a.layers.map((Lp, l) => {
            const lw = wa.layers[l], Z = Lp.gated ? 2 * C : C, K = Lp.k;
            return { wc: pack(Z, C, K, (o, i, q) => lw.wc[(o * C + i) * K + q]), bc: vec(Z, (o) => lw.bc[o]), wm: vec(Z, (o) => lw.wm[o]),
              w1: pack(C, C, 1, (o, i) => lw.w1[o * C + i]), b1: vec(C, (o) => lw.b1[o]) };
          }),
          wh: pack(a.head, C, a.hk, (o, i, q) => sc * wa.wh[(o * C + i) * a.hk + q]),
          bh: wa.bh ? vec(a.head, (o) => sc * wa.bh[o]) : null,
        };
      });
      // ... then the state, which reset() clears
      const S = top, IN = alloc(MBp);
      let maxZp = 4;
      for (const a of A) for (const Lp of a.layers) maxZp = Math.max(maxZp, p4(Lp.gated ? 2 * a.C : a.C));
      const Zb = alloc(maxZp * MBp);
      // each array's head inputs (the layers add into them): flat, or a ring when an A2 head convolves them over time
      const HD = A.map((a) => (a.hk > 1 ? { addr: alloc(p4(a.C) * L), stride: L, ring: true } : { addr: alloc(p4(a.C) * MBp), stride: MBp, ring: false }));
      const OUT = { addr: alloc(p4(A[N - 1].head) * MBp), stride: MBp, ring: false };
      const SA = A.map((a) => ({ bufs: a.layers.map(() => alloc(p4(a.C) * L)), out: alloc(p4(a.C) * MBp) }));
      // the steps, in order: WebAssembly functions (by number) and JavaScript activations
      const bodies = [], steps = [], rings = [];
      const call = (g) => { steps.push(bodies.length); bodies.push(gemm(Object.assign({ IN, MBp, K: 1, d: 0, bias: null, mix: null, res: null, act: null, head: null }, g))); };
      HD.forEach((h, ai) => { if (h.ring) rings.push({ at: h.addr >> 2, rows: A[ai].C, hist: A[ai].hd * (A[ai].hk - 1) }); });
      const ring = (addr) => ({ addr, stride: L, ring: true }), flat = (addr) => ({ addr, stride: MBp, ring: false });
      A.forEach((a, ai) => {
        const C = a.C, wa = WA[ai], sa = SA[ai];
        call({ M: C, Cin: a.inSize, W: wa.wr, src: ai ? flat(SA[ai - 1].out) : flat(IN), dst: ring(sa.bufs[0]) });
        a.layers.forEach((Lp, l) => {
          const lw = wa.layers[l], Z = Lp.gated ? 2 * C : C, sa2 = simdAct(Lp);
          rings.push({ at: sa.bufs[l] >> 2, rows: C, hist: Lp.d * (Lp.k - 1) });
          call({ M: Z, Cin: C, K: Lp.k, d: Lp.d, W: lw.wc, src: ring(sa.bufs[l]), dst: flat(Zb), bias: lw.bc, mix: lw.wm, act: sa2, head: sa2 ? HD[ai] : null });
          if (!sa2) steps.push(this._jsAct(Lp, C, Zb >> 2, HD[ai], MBp));
          const last = l === a.layers.length - 1;
          call({ M: C, Cin: C, W: lw.w1, src: flat(Zb), dst: last ? flat(sa.out) : ring(sa.bufs[l + 1]), bias: lw.b1, res: ring(sa.bufs[l]) });
        });
        call({ M: a.head, Cin: C, K: a.hk, d: a.hd, W: wa.wh, src: HD[ai], dst: ai < N - 1 ? HD[ai + 1] : OUT, bias: wa.bh });
      });
      const inst = new WebAssembly.Instance(new WebAssembly.Module(wasmModule(bodies, Math.ceil(top / 65536) + 1)), {});
      const f32 = this.f32 = new Float32Array(inst.exports.m.buffer);
      for (const [at, a] of data) f32.set(a, at >> 2);
      this.steps = steps.map((s) => (typeof s === 'number' ? inst.exports['f' + s] : s));
      this.S = S >> 2; this.IN = IN >> 2; this.OUT = OUT.addr >> 2; this.H0 = HD[0].addr >> 2; this.h0ring = HD[0].ring; this.h0rows = p4(A[0].C);
      this.rings = rings; this.macs = pl.macs; this.prewarm = pl.prewarm; this.kind = 'wasm'; this.bytes = top;
      this.reset();
    }
    // activations the SIMD code does not do (gated layers, Sigmoid, SiLU, ...), on the same memory
    _jsAct(Lp, C, z0, hd, MBp) {
      return (pos, n8) => {
        const f = this.f32, h0 = (hd.addr >> 2) + (hd.ring ? pos : 0), hs = hd.stride;
        for (let o = 0; o < C; o++) applyAct(Lp.act, f, z0 + o * MBp, n8, o);
        if (Lp.gated) {
          for (let o = 0; o < C; o++) applyAct(Lp.sec, f, z0 + (C + o) * MBp, n8, o);
          for (let o = 0; o < C; o++) { const ta = z0 + o * MBp, tb = z0 + (C + o) * MBp; for (let t = 0; t < n8; t++) f[ta + t] *= f[tb + t]; }
        }
        for (let o = 0; o < C; o++) { const r = o * MBp, q = h0 + o * hs; for (let t = 0; t < n8; t++) f[q + t] += f[z0 + r + t]; }
      };
    }
    reset() { this.f32.fill(0, this.S); this.pos = this.maxHist; }
    _rewind() { // move each layer's history to just before maxHist
      const f = this.f32, p = this.pos, M = this.maxHist, L = this.L;
      for (const r of this.rings) for (let c = 0; c < r.rows; c++) { const b = r.at + c * L; f.copyWithin(b + M - r.hist, b + p - r.hist, b + p); }
      this.pos = M;
    }
    // x -> y; x and y may be the same array
    process(x, y, n) {
      const f = this.f32, MB = this.MB, IN = this.IN, OUT = this.OUT, steps = this.steps;
      for (let off = 0; off < n;) {
        const m = Math.min(n - off, MB), n8 = (m + 7) & ~7;
        if (this.pos + n8 > this.L) this._rewind();
        for (let t = 0; t < m; t++) f[IN + t] = x[off + t];
        for (let t = m; t < n8; t++) f[IN + t] = 0;
        const pos = this.pos;
        if (this.h0ring) for (let c = 0; c < this.h0rows; c++) { const b = this.H0 + c * this.L + pos; f.fill(0, b, b + n8); }
        else f.fill(0, this.H0, this.H0 + this.h0rows * this.MBp8);
        for (let i = 0; i < steps.length; i++) steps[i](pos, n8);
        for (let t = 0; t < m; t++) y[off + t] = f[OUT + t];
        this.pos += m; off += m;
      }
    }
  }

  // ---------- LSTM (NAM/lstm.cpp; PyTorch order i, f, g, o; fast tanh / sigmoid like the plugin) ----------
  function planLSTM(cfg, sr) {
    const nl = int(cfg.num_layers, 'num_layers'), ins = int(cfg.input_size, 'input_size'), H = int(cfg.hidden_size, 'hidden_size');
    if (ins !== 1 || nl < 1 || H < 1) throw err('bad', 'input_size');
    let need = H + 1, macs = H;
    for (let l = 0; l < nl; l++) { const cols = (l ? H : ins) + H; need += 4 * H * cols + 4 * H + 2 * H; macs += 4 * H * cols; }
    return { nl, ins, H, need, macs, prewarm: Math.max(1, Math.round(0.5 * sr)) };
  }
  class LSTM {
    constructor(pl, w) {
      let p = 0;
      const take = (n) => { const r = new Float64Array(n); for (let i = 0; i < n; i++) r[i] = w[p + i]; p += n; return r; };
      const H = this.H = pl.H;
      this.layers = [];
      for (let l = 0; l < pl.nl; l++) {
        const inN = l ? H : pl.ins, cols = inN + H;
        const W = take(4 * H * cols), b = take(4 * H), h0 = take(H), c0 = take(H);
        this.layers.push({ inN, cols, W, b, h0, c0, xh: new Float64Array(cols), c: new Float64Array(H), g: new Float64Array(4 * H) });
      }
      this.hw = take(H); this.hb = w[p++];
      this.macs = pl.macs; this.prewarm = pl.prewarm; this.kind = 'js';
      this.reset();
    }
    reset() { for (const L of this.layers) { L.xh.fill(0); L.xh.set(L.h0, L.inN); L.c.set(L.c0); } }
    process(x, y, n) {
      const Ls = this.layers, H = this.H, hw = this.hw, hb = this.hb, nl = Ls.length;
      for (let t = 0; t < n; t++) {
        let src = null, so = 0;
        for (let l = 0; l < nl; l++) {
          const L = Ls[l], xh = L.xh, W = L.W, b = L.b, g = L.g, c = L.c, cols = L.cols, inN = L.inN;
          if (l === 0) xh[0] = x[t]; else for (let i = 0; i < inN; i++) xh[i] = src[so + i];
          for (let r = 0; r < 4 * H; r++) { let s = b[r]; const o = r * cols; for (let j = 0; j < cols; j++) s += W[o + j] * xh[j]; g[r] = s; }
          for (let i = 0; i < H; i++) c[i] = fSigm(g[H + i]) * c[i] + fSigm(g[i]) * fTanh(g[2 * H + i]);
          for (let i = 0; i < H; i++) xh[inN + i] = fSigm(g[3 * H + i]) * fTanh(c[i]);
          src = xh; so = inN;
        }
        const L = Ls[nl - 1]; let s = hb;
        for (let i = 0; i < H; i++) s += hw[i] * L.xh[L.inN + i];
        y[t] = s;
      }
    }
  }

  // ---------- Linear (an FIR filter; weight 0 is the newest sample) ----------
  function planLinear(cfg) {
    const rf = int(cfg.receptive_field, 'receptive_field'), bias = !!cfg.bias;
    if (rf < 1) throw err('bad', 'receptive_field');
    return { rf, bias, need: rf + (bias ? 1 : 0), macs: rf, prewarm: 0 };
  }
  class Linear {
    constructor(pl, w) {
      const rf = this.rf = pl.rf;
      this.w = Float64Array.from(w.slice(0, rf)); this.b = pl.bias ? w[rf] : 0;
      this.h = new Float64Array(rf); this.p = 0; this.macs = pl.macs; this.prewarm = 0; this.kind = 'js';
    }
    reset() { this.h.fill(0); this.p = 0; }
    process(x, y, n) {
      const w = this.w, h = this.h, rf = this.rf;
      for (let t = 0; t < n; t++) {
        this.p = (this.p + 1) % rf; h[this.p] = x[t];
        let s = this.b, q = this.p;
        for (let j = 0; j < rf; j++) { s += w[j] * h[q]; q = q === 0 ? rf - 1 : q - 1; }
        y[t] = s;
      }
    }
  }

  // ---------- another sample rate: the model runs at its own rate, between two resamplers ----------
  // A model only sounds right at the rate it was trained at (almost always 48 kHz). When the sound card runs at another
  // rate (44.1 kHz, 96 kHz, ...) the input is resampled to the model's rate and its output back, like the NAM plugin
  // does. Windowed sinc (Kaiser, 16 taps a side at the lower rate, cutoff 0.45 of the lower rate), any ratio, streaming;
  // about 0.7 ms of extra delay at 44.1 kHz. Each output sample j sits at input position j * step; it is made once the
  // input reaches H samples past it.
  const RS_HALF = 16, RS_PH = 512, RS_BETA = 8;
  function besselI0(x) { let s = 1, t = 1; for (let k = 1; k < 40; k++) { t *= (x / (2 * k)) * (x / (2 * k)); s += t; if (t < 1e-12 * s) break; } return s; }
  class Resampler {
    constructor(fsIn, fsOut, maxIn) {
      const step = this.step = fsIn / fsOut, H = this.H = Math.ceil(RS_HALF * Math.max(1, step)), T = 2 * H;
      const fc = 0.45 * Math.min(fsIn, fsOut) / fsIn, i0b = besselI0(RS_BETA);
      // kernel table: RS_PH + 1 phases (fraction of the output position), tap i reads input floor(t) - H + 1 + i
      const kt = this.kt = new Float64Array((RS_PH + 1) * T);
      for (let p = 0; p <= RS_PH; p++) {
        let sum = 0;
        for (let i = 0; i < T; i++) {
          const u = i - H + 1 - p / RS_PH, r = u / H;
          const w = Math.abs(r) >= 1 ? 0 : besselI0(RS_BETA * Math.sqrt(1 - r * r)) / i0b;
          const a = 2 * fc * u, sinc = Math.abs(a) < 1e-12 ? 1 : Math.sin(Math.PI * a) / (Math.PI * a);
          sum += (kt[p * T + i] = 2 * fc * sinc * w);
        }
        for (let i = 0; i < T; i++) kt[p * T + i] /= sum; // unity gain at DC in every phase
      }
      this.buf = new Float64Array(T + maxIn + 8);
      this.reset();
    }
    reset() { this.buf.fill(0); this.base = -this.H; this.have = 0; this.j = 0; } // buf[0] holds input index base
    // append n samples of x (from off); call pull() before pushing more than maxIn
    push(x, off, n) {
      const H = this.H, b = this.buf;
      let need = Math.floor(this.j * this.step) - H + 1; // the oldest input the next output reads
      if (need > this.base) { const d = need - this.base, len = this.have - this.base; b.copyWithin(0, d, len); this.base = need; }
      if (this.have - this.base + n > b.length) throw new Error('NAM resampler overflow');
      const o = this.have - this.base;
      for (let i = 0; i < n; i++) b[o + i] = x[off + i];
      this.have += n;
    }
    // writes every output that is ready into y from index off; returns how many
    pull(y, off, max) {
      const H = this.H, T = 2 * H, b = this.buf, kt = this.kt, step = this.step;
      let k = 0;
      for (;;) {
        const t = this.j * step, n0 = Math.floor(t);
        if (n0 + H > this.have - 1 || k >= max) break;
        const q = (t - n0) * RS_PH, p = Math.floor(q), a = q - p, r0 = p * T, r1 = r0 + T, s0 = n0 - H + 1 - this.base;
        let acc = 0;
        for (let i = 0; i < T; i++) { const c = kt[r0 + i]; acc += (c + a * (kt[r1 + i] - c)) * b[s0 + i]; }
        y[off + k++] = acc; this.j++;
      }
      return k;
    }
  }
  // a model built for fsModel, played at fsHost: same interface as the models (process, reset, prewarm, kind)
  class AtRate {
    constructor(model, fsModel, fsHost) {
      const CH = this.CH = 256, r = fsModel / fsHost, mMax = Math.ceil(CH * r) + 8;
      this.m = model; this.up = new Resampler(fsHost, fsModel, CH); this.dn = new Resampler(fsModel, fsHost, mMax);
      this.mb = new Float32Array(mMax); this.ob = new Float32Array(Math.ceil(mMax / r) + 8);
      // the output waits D host samples, so every block has its samples ready (the two resamplers' look-ahead + rounding)
      this.D = Math.ceil(1 + this.up.H + (1 + this.dn.H) / r) + 1;
      this.fifo = new Float32Array(this.D + 2 * CH + 64);
      this.kind = model.kind; this.macs = model.macs; this.rate = fsModel; this.latency = this.D;
      this.prewarm = Math.ceil(model.prewarm / r) + this.D + 64;
      this.reset();
    }
    reset() { this.m.reset(); this.up.reset(); this.dn.reset(); this.fifo.fill(0); this.fr = 0; this.fw = this.D; }
    process(x, y, n) { // x and y may be the same array
      const f = this.fifo;
      for (let off = 0; off < n;) {
        const c = Math.min(this.CH, n - off);
        this.up.push(x, off, c);
        const k = this.up.pull(this.mb, 0, this.mb.length);
        if (k) this.m.process(this.mb, this.mb, k);
        this.dn.push(this.mb, 0, k);
        const g = this.dn.pull(this.ob, 0, this.ob.length);
        if (this.fw + g > f.length) { f.copyWithin(0, this.fr, this.fw); this.fw -= this.fr; this.fr = 0; }
        for (let i = 0; i < g && this.fw < f.length; i++) f[this.fw++] = this.ob[i];
        for (let i = 0; i < c; i++) y[off + i] = this.fr < this.fw ? f[this.fr++] : 0;
        off += c;
      }
    }
  }

  // checks the parts of a .nam file { architecture, config, weights, sampleRate } without building the model
  function plan(spec) {
    const cfg = spec.config || {}, w = spec.weights;
    if (!w || typeof w.length !== 'number') throw err('bad', 'weights');
    let pl;
    switch (spec.architecture) {
      case 'WaveNet': pl = planWaveNet(cfg); break;
      case 'LSTM': pl = planLSTM(cfg, spec.sampleRate || 48000); break;
      case 'Linear': pl = planLinear(cfg); break;
      case 'SlimmableContainer': throw err('bad', 'container'); // parse() takes the model out of it
      default: throw err('arch', spec.architecture);
    }
    if (w.length !== pl.need) throw err('count', w.length, pl.need);
    for (let i = 0; i < w.length; i++) if (!isNum(w[i])) throw err('bad', 'weights');
    return pl;
  }
  // a model that plays blocks of any length: process(x, y, n), reset(), prewarm (samples of silence to settle).
  // opts.rate: the rate it will be played at; when that is not the model's own rate it runs between resamplers.
  function create(spec, maxBlock, opts) {
    const pl = plan(spec), mb = maxBlock || 512, w = spec.weights;
    let m;
    if (spec.architecture === 'WaveNet') {
      if (!(opts && opts.js) && simdOk()) { try { m = new WaveNetWasm(pl, w, mb); } catch (e) { m = null; } }
      if (!m) m = new WaveNet(pl, w, mb);
    } else m = spec.architecture === 'LSTM' ? new LSTM(pl, w) : new Linear(pl, w);
    const fsM = spec.sampleRate || 48000, fsH = opts && opts.rate;
    return fsH && Math.abs(fsH - fsM) > 0.5 ? new AtRate(m, fsM, fsH) : m;
  }

  // An A2 file (NAM 0.7) is a "SlimmableContainer": the same capture in several sizes ("max_value" up to 1 = A2-Full,
  // 0.5 = A2-Lite), each a complete model. The NAM plugin plays the full one unless told to save CPU; so do we.
  // Returns that model as a file of its own; the container's metadata (name, author, ...) goes with it.
  function unwrap(j) {
    const subs = j.config && Array.isArray(j.config.submodels) ? j.config.submodels : null;
    if (!subs || !subs.length) throw err('bad', 'submodels');
    let best = null;
    for (const s of subs) {
      if (!s || typeof s !== 'object' || !s.model || typeof s.model !== 'object' || !isNum(s.max_value)) throw err('bad', 'submodels');
      if (!best || s.max_value > best.max_value) best = s;
    }
    const m = best.model;
    if (m.architecture === 'SlimmableContainer') throw err('bad', 'submodels');
    const md = Object.assign({}, m.metadata && typeof m.metadata === 'object' ? m.metadata : {}, j.metadata && typeof j.metadata === 'object' ? j.metadata : {});
    return Object.assign({}, m, { metadata: md, sample_rate: isNum(m.sample_rate) ? m.sample_rate : j.sample_rate, version: j.version || m.version, sizes: subs.length });
  }

  // read a .nam file (text): checks it and returns what the audio side needs plus what to show
  function parse(text) {
    let j;
    try { j = JSON.parse(text); } catch (e) { throw err('json'); }
    if (!j || typeof j !== 'object' || !j.architecture) throw err('json');
    const a2 = j.architecture === 'SlimmableContainer';
    if (a2) j = unwrap(j);
    const md = j.metadata && typeof j.metadata === 'object' ? j.metadata : {};
    const sr = isNum(j.sample_rate) && j.sample_rate > 0 ? j.sample_rate : 48000;
    const spec = { architecture: j.architecture, config: j.config || {}, weights: Float32Array.from(Array.isArray(j.weights) ? j.weights : []),
      sampleRate: sr, loudness: isNum(md.loudness) ? md.loudness : null, inputDbu: isNum(md.input_level_dbu) ? md.input_level_dbu : null };
    const pl = plan(spec);
    const str = (v) => (typeof v === 'string' ? v.trim().slice(0, 120) : '');
    const tr = md.training && typeof md.training === 'object' ? md.training : {};
    const info = {
      name: str(md.name), author: str(md.modeled_by), make: str(md.gear_make), model: str(md.gear_model),
      gearType: str(md.gear_type), toneType: str(md.tone_type), arch: a2 ? 'A2 (WaveNet)' : spec.architecture, weights: spec.weights.length,
      rate: sr, loudness: spec.loudness, esr: isNum(tr.validation_esr) ? tr.validation_esr : null, macs: pl.macs, version: str(j.version),
    };
    return { spec, info };
  }

  // Vitrium's reference playing: plucked strings E2 A2 D3 G3 B3 E4, half a second each, the hardest strum at 0.3 (about
  // -10 dBFS, where the input calibration puts a player's hardest strum). The tests drive the circuit amps with it too.
  function refGuitar(n, fs) {
    let s = 12345; const r = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296 * 2 - 1; };
    const x = new Float32Array(n), notes = [82.41, 110, 146.83, 196, 246.94, 329.63], per = Math.round(fs / 2);
    let buf = null, bi = 0;
    for (let i = 0; i < n; i++) {
      if (i % per === 0) { const f = notes[(i / per) % notes.length]; buf = new Float64Array(Math.round(fs / f)); for (let k = 0; k < buf.length; k++) buf[k] = r(); bi = 0; }
      const j = (bi + 1) % buf.length, v = buf[bi]; buf[bi] = 0.498 * (buf[bi] + buf[j]); bi = j;
      x[i] = 0.3 * v;
    }
    return x;
  }
  // how loud a model plays the reference guitar: dB RMS of its output without DC, over all six strings (3 s, ~0.15 s
  // of work for a standard WaveNet). The page measures each model once when it is loaded and the amp brings it to the
  // level of the circuit amps with it. The file's own "loudness" is measured on NAM's much louder test signal: with
  // it alone, clean captures came out 6-12 dB quieter than high-gain ones.
  function measure(spec) {
    const fs = spec.sampleRate || 48000, m = create(spec, 512), n = 3 * fs, x = refGuitar(n, fs), y = new Float32Array(512);
    for (let s = 0; s < m.prewarm; s += 512) { y.fill(0); m.process(y, y, Math.min(512, m.prewarm - s)); }
    let s1 = 0, s2 = 0;
    for (let s = 0; s < n; s += 512) {
      const k = Math.min(512, n - s);
      m.process(x.subarray(s, s + k), y, k);
      for (let i = 0; i < k; i++) { s1 += y[i]; s2 += y[i] * y[i]; }
    }
    const mean = s1 / n;
    return 10 * Math.log10(Math.max(s2 / n - mean * mean, 1e-20));
  }

  return { create, parse, plan, simdOk, applyAct, act, refGuitar, measure, Resampler };
})();
