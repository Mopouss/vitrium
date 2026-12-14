// Splits a song into its instruments (drums, bass, other, vocals, guitar, piano) with the Hybrid Transformer Demucs
// network ("htdemucs_6s", Meta AI; code MIT). Vitrium does not ship the network: its weights are for research use only,
// so users load the model file themselves (the file `5c90dfd2-34c22ccb.th` that the official Demucs downloads).
// Everything here is our own code: a reader for the PyTorch file (zip + pickle), the network written out layer by
// layer, and one matrix routine (GEMM) that does almost all the work, in plain JavaScript and in our own WebAssembly
// SIMD code (see "WebAssembly" below). Pure JavaScript, no Node APIs: runs in worker threads of the engine.
//
// Layout: every tensor lives in one Float32Array heap (the WebAssembly memory). A "plane" is [channel][freq][time]
// with 4 zero samples on both sides of every time row, so convolutions read shifted rows without bounds checks.
// The GEMM takes its right-hand matrix as a list of row addresses, which turns every convolution into one GEMM.

// ---------- the model file: zip (stored) + pickle ----------
function unzip(u8) {
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength), td = new TextDecoder();
  let e = u8.length - 22;
  while (e >= 0 && dv.getUint32(e, true) !== 0x06054b50) e--;
  if (e < 0) throw new Error('notmodel');
  let cnt = dv.getUint16(e + 10, true), cd = dv.getUint32(e + 16, true);
  if ((cd === 0xffffffff || cnt === 0xffff) && e >= 20 && dv.getUint32(e - 20, true) === 0x07064b50) {
    const z = Number(dv.getBigUint64(e - 12, true));
    cnt = Number(dv.getBigUint64(z + 32, true)); cd = Number(dv.getBigUint64(z + 48, true));
  }
  const files = new Map();
  for (let i = 0, p = cd; i < cnt; i++) {
    if (dv.getUint32(p, true) !== 0x02014b50) throw new Error('notmodel');
    const meth = dv.getUint16(p + 10, true), nl = dv.getUint16(p + 28, true), xl = dv.getUint16(p + 30, true), cl = dv.getUint16(p + 32, true);
    let size = dv.getUint32(p + 20, true), usize = dv.getUint32(p + 24, true), lo = dv.getUint32(p + 42, true);
    const name = td.decode(u8.subarray(p + 46, p + 46 + nl));
    for (let x = p + 46 + nl; x + 4 <= p + 46 + nl + xl;) {
      const id = dv.getUint16(x, true), sz = dv.getUint16(x + 2, true);
      if (id === 1) {
        let q = x + 4;
        if (usize === 0xffffffff) { usize = Number(dv.getBigUint64(q, true)); q += 8; }
        if (size === 0xffffffff) { size = Number(dv.getBigUint64(q, true)); q += 8; }
        if (lo === 0xffffffff) lo = Number(dv.getBigUint64(q, true));
      }
      x += 4 + sz;
    }
    if (meth === 0) {
      const d = lo + 30 + dv.getUint16(lo + 26, true) + dv.getUint16(lo + 28, true);
      files.set(name, u8.subarray(d, d + size));
    }
    p += 46 + nl + xl + cl;
  }
  return files;
}

// a pickle reader for what torch.save writes (protocol 2): dicts, lists, tuples, numbers, strings, class references
// (kept as names), tensors (pointing into the zip's data files)
function unpickle(u8, persistent) {
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength), td = new TextDecoder();
  const stack = [], marks = [], memo = new Map();
  let p = 0;
  const str = (n) => { const s = td.decode(u8.subarray(p, p + n)); p += n; return s; };
  const line = () => { let e = p; while (u8[e] !== 10) e++; const s = td.decode(u8.subarray(p, e)); p = e + 1; return s; };
  const popMark = () => stack.splice(marks.pop());
  const top = () => stack[stack.length - 1];
  const setItem = (d, k, v) => { if (d instanceof Map) d.set(k, v); else if (d.__g || d.__cls) (d.items || (d.items = {}))[k] = v; else d[k] = v; };
  const glob = (mod, name) => ({ __g: mod + '.' + name });
  const call = (f, a) => {
    const g = f && f.__g;
    if (g === 'torch._utils._rebuild_tensor_v2' || g === 'torch._utils._rebuild_tensor') return { tensor: true, storage: a[0], off: a[1], shape: a[2], stride: a[3] };
    if (g === 'torch._utils._rebuild_parameter') return a[0];
    if (g === 'collections.OrderedDict' || g === 'builtins.dict') return {};
    if (g === 'fractions.Fraction') { const s = String(a[0]).split('/'); return s.length === 2 ? +s[0] / +s[1] : +s[0]; }
    if (g === 'builtins.set' || g === 'builtins.frozenset') return new Set(a[0] || []);
    if (g === 'builtins.list') return Array.from(a[0] || []);
    return { __cls: g, args: a };
  };
  for (;;) {
    const op = u8[p++];
    switch (op) {
      case 0x80: p++; break;                                   // PROTO
      case 0x95: p += 8; break;                                // FRAME
      case 0x7d: case 0x29: case 0x5d: stack.push(op === 0x7d ? {} : []); break; // EMPTY_DICT / EMPTY_TUPLE / EMPTY_LIST
      case 0x8f: stack.push(new Set()); break;                 // EMPTY_SET
      case 0x28: marks.push(stack.length); break;              // MARK
      case 0x74: case 0x6c: stack.push(popMark()); break;      // TUPLE / LIST
      case 0x85: stack.push([stack.pop()]); break;             // TUPLE1
      case 0x86: { const b = stack.pop(), a = stack.pop(); stack.push([a, b]); break; }
      case 0x87: { const c = stack.pop(), b = stack.pop(), a = stack.pop(); stack.push([a, b, c]); break; }
      case 0x64: { const it = popMark(), d = {}; for (let i = 0; i < it.length; i += 2) d[it[i]] = it[i + 1]; stack.push(d); break; } // DICT
      case 0x71: memo.set(u8[p++], top()); break;              // BINPUT
      case 0x72: memo.set(dv.getUint32(p, true), top()); p += 4; break; // LONG_BINPUT
      case 0x94: memo.set(memo.size, top()); break;            // MEMOIZE
      case 0x68: stack.push(memo.get(u8[p++])); break;         // BINGET
      case 0x6a: stack.push(memo.get(dv.getUint32(p, true))); p += 4; break; // LONG_BINGET
      case 0x58: { const n = dv.getUint32(p, true); p += 4; stack.push(str(n)); break; } // BINUNICODE
      case 0x8c: case 0x55: { const n = u8[p++]; stack.push(str(n)); break; } // SHORT_BINUNICODE / SHORT_BINSTRING
      case 0x8d: { const n = Number(dv.getBigUint64(p, true)); p += 8; stack.push(str(n)); break; } // BINUNICODE8
      case 0x54: { const n = dv.getInt32(p, true); p += 4; stack.push(str(n)); break; } // BINSTRING
      case 0x43: { const n = u8[p++]; stack.push(new Uint8Array(u8.subarray(p, p + n))); p += n; break; } // SHORT_BINBYTES
      case 0x42: { const n = dv.getUint32(p, true); p += 4; stack.push(new Uint8Array(u8.subarray(p, p + n))); p += n; break; } // BINBYTES
      case 0x4b: stack.push(u8[p++]); break;                   // BININT1
      case 0x4d: stack.push(dv.getUint16(p, true)); p += 2; break; // BININT2
      case 0x4a: stack.push(dv.getInt32(p, true)); p += 4; break;  // BININT
      case 0x8a: {                                             // LONG1
        const n = u8[p++]; let v = 0n;
        for (let i = n - 1; i >= 0; i--) v = (v << 8n) | BigInt(u8[p + i]);
        if (n && (u8[p + n - 1] & 0x80)) v -= 1n << BigInt(8 * n);
        p += n; stack.push(Number(v)); break;
      }
      case 0x47: stack.push(dv.getFloat64(p, false)); p += 8; break; // BINFLOAT
      case 0x88: stack.push(true); break;
      case 0x89: stack.push(false); break;
      case 0x4e: stack.push(null); break;
      case 0x63: { const mod = line(), name = line(); stack.push(glob(mod, name)); break; } // GLOBAL
      case 0x93: { const name = stack.pop(), mod = stack.pop(); stack.push(glob(mod, name)); break; } // STACK_GLOBAL
      case 0x52: case 0x81: { const a = stack.pop(), f = stack.pop(); stack.push(call(f, a)); break; } // REDUCE / NEWOBJ
      case 0x62: { const st = stack.pop(), o = top(); if (o && (o.__cls || o.__g)) o.state = st; break; } // BUILD
      case 0x51: stack.push(persistent(stack.pop())); break;   // BINPERSID
      case 0x73: { const v = stack.pop(), k = stack.pop(); setItem(top(), k, v); break; } // SETITEM
      case 0x75: { const it = popMark(), d = top(); for (let i = 0; i < it.length; i += 2) setItem(d, it[i], it[i + 1]); break; } // SETITEMS
      case 0x61: { const v = stack.pop(), d = top(); if (Array.isArray(d)) d.push(v); else (d.list || (d.list = [])).push(v); break; } // APPEND
      case 0x65: { const it = popMark(), d = top(); if (Array.isArray(d)) d.push(...it); else (d.list || (d.list = [])).push(...it); break; } // APPENDS
      case 0x90: { const it = popMark(), d = top(); for (const v of it) d.add(v); break; } // ADDITEMS
      case 0x91: stack.push(new Set(popMark())); break;        // FROZENSET
      case 0x30: stack.pop(); break;                           // POP
      case 0x31: popMark(); break;                             // POP_MARK
      case 0x32: stack.push(top()); break;                     // DUP
      case 0x2e: return stack.pop();                           // STOP
      default: throw new Error('notmodel');
    }
  }
}

let F16 = null;
function f16table() {
  if (F16) return F16;
  F16 = new Float32Array(65536);
  for (let h = 0; h < 65536; h++) {
    const s = h & 0x8000 ? -1 : 1, e = (h >> 10) & 31, m = h & 1023;
    F16[h] = e === 0 ? s * m * 2 ** -24 : e === 31 ? (m ? NaN : s * Infinity) : s * (1 + m / 1024) * 2 ** (e - 15);
  }
  return F16;
}
const DT = { HalfStorage: 2, BFloat16Storage: 2, FloatStorage: 4, DoubleStorage: 8 };

// reads a model file (Uint8Array) -> { kw (the network's settings), sources, W: name -> Float32Array, shape: name -> [] }
export function dmRead(u8) {
  const files = unzip(u8);
  let pkl = null;
  for (const k of files.keys()) if (k === 'data.pkl' || k.endsWith('/data.pkl')) { pkl = k; break; }
  if (!pkl) throw new Error('notmodel');
  const pre = pkl.slice(0, -8);
  const pk = unpickle(files.get(pkl), (pid) => ({ type: String(pid[1] && pid[1].__g || '').split('.').pop(), key: String(pid[2]), numel: pid[4] }));
  if (!pk || !pk.kwargs || !pk.state) throw new Error('notmodel');
  if (!pk.klass || !/HTDemucs$/.test(pk.klass.__g || '')) throw new Error('notht');
  const W = {}, shape = {};
  for (const [name, t] of Object.entries(pk.state)) {
    if (!t || !t.tensor) continue;
    const st = t.storage, bytes = DT[st.type], raw = files.get(pre + 'data/' + st.key);
    if (!bytes || !raw) throw new Error('notmodel');
    const n = t.shape.reduce((a, b) => a * b, 1), out = new Float32Array(n);
    const nd = t.shape.length, idx = new Array(nd).fill(0);
    let contiguous = true;
    for (let d = nd - 1, s = 1; d >= 0; s *= t.shape[d], d--) if (t.shape[d] > 1 && t.stride[d] !== s) contiguous = false;
    const buf = new Uint8Array(raw).buffer, src = bytes === 2 ? new Uint16Array(buf) : bytes === 4 ? new Float32Array(buf) : new Float64Array(buf);
    const tab = st.type === 'HalfStorage' ? f16table() : null;
    for (let i = 0; i < n; i++) {
      let j = t.off;
      if (contiguous) j += i;
      else { for (let d = 0; d < nd; d++) j += idx[d] * t.stride[d]; for (let d = nd - 1; d >= 0; d--) { if (++idx[d] < t.shape[d]) break; idx[d] = 0; } }
      const v = src[j];
      out[i] = tab ? tab[v] : bytes === 2 ? new Float32Array(new Uint32Array([v << 16]).buffer)[0] : v;
    }
    W[name] = out; shape[name] = t.shape;
  }
  return { kw: pk.kwargs, sources: Array.from(pk.kwargs.sources || []), W, shape };
}

// ---------- small math ----------
// GELU (exact form x * (1 + erf(x / sqrt 2)) / 2) through the Numerical Recipes erfc, relative error < 1.2e-7; the
// SIMD code below computes the same formula
function erfc(z) { // z >= 0
  const t = 1 / (1 + 0.5 * z);
  return t * Math.exp(-z * z - 1.26551223 + t * (1.00002368 + t * (0.37409196 + t * (0.09678418 + t * (-0.18628806 + t * (0.27886807 + t * (-1.13520398 + t * (1.48851587 + t * (-0.82215223 + t * 0.17087277)))))))));
}
const gelu = (x) => { const h = 0.5 * x * erfc(Math.abs(x) * Math.SQRT1_2); return x < 0 ? h : x - h; };

// complex FFT (radix 2, in place, Float64), sign -1 = forward
function fftPlan(n) {
  const rev = new Uint32Array(n), cos = new Float64Array(n / 2), sin = new Float64Array(n / 2);
  for (let i = 0, j = 0; i < n; i++) { rev[i] = j; let b = n >> 1; while (j & b) { j ^= b; b >>= 1; } j |= b; }
  for (let i = 0; i < n / 2; i++) { cos[i] = Math.cos(2 * Math.PI * i / n); sin[i] = Math.sin(2 * Math.PI * i / n); }
  return { n, rev, cos, sin };
}
function fft(P, re, im, sign) {
  const { n, rev, cos, sin } = P;
  for (let i = 0; i < n; i++) { const j = rev[i]; if (j > i) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; } }
  for (let size = 2; size <= n; size <<= 1) {
    const half = size >> 1, step = n / size;
    for (let s = 0; s < n; s += size) {
      for (let k = 0, w = 0; k < half; k++, w += step) {
        const c = cos[w], d = sign * sin[w], a = s + k, b = a + half;
        const tr = re[b] * c - im[b] * d, ti = re[b] * d + im[b] * c;
        re[b] = re[a] - tr; im[b] = im[a] - ti; re[a] += tr; im[a] += ti;
      }
    }
  }
}

// ---------- the network ----------
const ALIGN = 4, PAD = 4, CHUNK = 16384;
export class Demucs {
  // model = dmRead(...); opts.simd: false = plain JavaScript only (the reference the SIMD code is tested against)
  constructor(model, opts = {}) {
    const kw = model.kw;
    const need = (c, msg) => { if (!c) throw new Error('unsupported:' + msg); };
    need(kw.cac !== false && !(kw.wiener_iters > 0), 'cac');
    need(!(kw.multi_freqs && kw.multi_freqs.length), 'multi_freqs');
    need(!kw.bottom_channels, 'bottom');
    need((kw.nfft || 4096) === 4096, 'nfft');
    need((kw.depth || 4) > 0 && (kw.norm_starts ?? 4) >= (kw.depth || 4), 'norm');
    need(!kw.t_cross_first && (kw.t_emb || 'sin') === 'sin' && kw.t_norm_first !== false && kw.t_norm_in !== false, 'transformer');
    need(!kw.t_sparse_self_attn && !kw.t_sparse_cross_attn && !kw.t_norm_in_group && !kw.t_group_norm, 'sparse');
    need((kw.context_enc || 0) === 0 && (kw.context ?? 1) === 1 && kw.rewrite !== false, 'context');
    need((kw.kernel_size || 8) === 8 && (kw.stride || 4) === 4 && (kw.audio_channels || 2) === 2, 'conv');
    this.kw = kw; this.sources = model.sources; this.S = this.sources.length;
    this.depth = kw.depth || 4; this.rate = kw.samplerate || 44100;
    this.seg = Math.floor((kw.segment || 7.8) * this.rate + 1e-6);
    this.dconvMode = kw.dconv_mode ?? 1; this.tLayers = kw.t_layers ?? 5; this.heads = kw.t_heads || 8;
    this.freqEmb = kw.freq_emb ?? 0.2; this.embScale = kw.emb_scale ?? 10;
    this.shape = model.shape;
    // weights into the heap (the transposed convolutions repacked per output phase)
    const list = [];
    let top = 0;
    const take = (n) => { const o = top; top += (n + ALIGN - 1) & ~(ALIGN - 1); return o; };
    this.w = {};
    for (const [name, a] of Object.entries(model.W)) {
      if (/conv_tr\.weight$/.test(name)) continue;
      this.w[name] = take(a.length); list.push([this.w[name], a]);
    }
    this.ctr = {};
    for (const [name, a] of Object.entries(model.W)) {
      if (!/conv_tr\.weight$/.test(name)) continue;
      const [Ci, Co, K] = model.shape[name], ph = [];
      for (let q = 0; q < 4; q++) { // A_q[co][ci*2 + j] = W[ci][co][q + 4j]
        const P = new Float32Array(Co * Ci * 2);
        for (let co = 0; co < Co; co++) for (let ci = 0; ci < Ci; ci++) for (let j = 0; j < 2; j++) { const k = q + 4 * j; if (k < K) P[co * Ci * 2 + ci * 2 + j] = a[(ci * Co + co) * K + k]; }
        const o = take(P.length); list.push([o, P]); ph.push(o);
      }
      this.ctr[name] = ph;
    }
    this.zero = take(1024); this.zr = this.zero + 512;      // a zero row (shifts of a few samples stay inside)
    this.rows = take(16384);                                 // row-address table of the GEMM (int32)
    this.sc = take(16);                                      // constants for the SIMD kernels
    this.base = top;
    // how much memory one segment needs: a dry run that only allocates
    this.dry = true; this.top = top; this.peak = top; this.fl = [];
    this.forward(null, null);
    this.dry = false;
    if (this.top !== this.base) throw new Error('leak');
    this.pan = this.peak; this.peak += this.panNeed || 0;   // the GEMM's packing area
    const bytes = this.peak * 4 + 65536;
    this.mem = new WebAssembly.Memory({ initial: Math.ceil(bytes / 65536) });
    this.H = new Float32Array(this.mem.buffer); this.I = new Int32Array(this.mem.buffer);
    for (const [o, a] of list) this.H.set(a, o);
    this.fftP = fftPlan(4096);
    this.win = new Float64Array(4096); for (let i = 0; i < 4096; i++) this.win[i] = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / 4096);
    this.k = opts.simd === false ? null : wasmKernels(this.mem);
    this.gemmMacs = 0; this.pe = {};
  }
  get bytes() { return this.mem.buffer.byteLength; }

  // ---------- memory: first fit over a free list, zeroed on allocation ----------
  alloc(n) {
    const sz = (n + ALIGN - 1) & ~(ALIGN - 1), fl = this.fl;
    let o = -1;
    for (let i = 0; i < fl.length; i++) {
      const b = fl[i];
      if (b[1] >= sz) { o = b[0]; if (b[1] === sz) fl.splice(i, 1); else { b[0] += sz; b[1] -= sz; } break; }
    }
    if (o < 0) { o = this.top; this.top += sz; if (this.top > this.peak) this.peak = this.top; }
    if (!this.dry) this.H.fill(0, o, o + sz);
    return o;
  }
  free(o, n) {
    const sz = (n + ALIGN - 1) & ~(ALIGN - 1), fl = this.fl;
    let i = 0; while (i < fl.length && fl[i][0] < o) i++;
    fl.splice(i, 0, [o, sz]);
    if (i + 1 < fl.length && fl[i][0] + fl[i][1] === fl[i + 1][0]) { fl[i][1] += fl[i + 1][1]; fl.splice(i + 1, 1); }
    if (i > 0 && fl[i - 1][0] + fl[i - 1][1] === fl[i][0]) { fl[i - 1][1] += fl[i][1]; fl.splice(i, 1); i--; }
    const l = fl[fl.length - 1];
    if (l && l[0] + l[1] === this.top) { this.top = l[0]; fl.pop(); }
  }
  plane(C, F, T) { const S = (T + 2 * PAD + ALIGN - 1) & ~(ALIGN - 1); return { o: this.alloc(C * F * S), n: C * F * S, C, F, T, S }; }
  drop(...ps) { for (const p of ps) this.free(p.o, p.n); }
  row(p, c, f) { return p.o + (c * p.F + f) * p.S + PAD; }
  W(name) { const o = this.w[name]; if (o === undefined) throw new Error('missing:' + name); return o; }

  // C[m][n] = bias[m] + sum_k A[m][k] * H[rows[k] + n]   (rows: this.I[this.rows + k], float offsets)
  gemm(M, N, K, a, lda, c, ldc, bias) {
    if (M <= 0 || N <= 0) return;
    if (this.dry) { this.panNeed = Math.max(this.panNeed || 0, Math.ceil(M / 6) * 6 * K); return; }
    this.gemmMacs += M * N * K;
    let n0 = 0;
    if (this.k) {
      const N8 = N & ~7;
      if (N8) this.k.gemm(M, N8, K, 4 * a, 4 * lda, 4 * c, 4 * ldc, bias >= 0 ? 4 * bias : -1, 4 * this.rows, 4 * this.pan);
      if (N8 === N) return;
      n0 = N8;
    }
    const H = this.H, I = this.I, R = this.rows;
    let m = 0;
    for (; m + 4 <= M; m += 4) {
      const c0 = c + m * ldc, c1 = c0 + ldc, c2 = c1 + ldc, c3 = c2 + ldc;
      const b0 = bias >= 0 ? H[bias + m] : 0, b1 = bias >= 0 ? H[bias + m + 1] : 0, b2 = bias >= 0 ? H[bias + m + 2] : 0, b3 = bias >= 0 ? H[bias + m + 3] : 0;
      for (let n = n0; n < N; n++) { H[c0 + n] = b0; H[c1 + n] = b1; H[c2 + n] = b2; H[c3 + n] = b3; }
      const a0 = a + m * lda, a1 = a0 + lda, a2 = a1 + lda, a3 = a2 + lda;
      for (let k = 0; k < K; k++) {
        const r = I[R + k], w0 = H[a0 + k], w1 = H[a1 + k], w2 = H[a2 + k], w3 = H[a3 + k];
        for (let n = n0; n < N; n++) { const b = H[r + n]; H[c0 + n] += w0 * b; H[c1 + n] += w1 * b; H[c2 + n] += w2 * b; H[c3 + n] += w3 * b; }
      }
    }
    for (; m < M; m++) {
      const c0 = c + m * ldc, b0 = bias >= 0 ? H[bias + m] : 0, a0 = a + m * lda;
      for (let n = n0; n < N; n++) H[c0 + n] = b0;
      for (let k = 0; k < K; k++) { const r = I[R + k], w0 = H[a0 + k]; for (let n = n0; n < N; n++) H[c0 + n] += w0 * H[r + n]; }
    }
  }
  setRows(arr, add = 0) { if (!this.dry) for (let k = 0; k < arr.length; k++) this.I[this.rows + k] = arr[k] + add; }

  // ---------- element-wise kernels on one run of n floats: SIMD on n & ~3 of them, JavaScript on the rest ----------
  kGelu(o, n) {
    if (this.dry) return;
    let i = 0; if (this.k) { i = n & ~3; if (i) this.k.gelu(4 * o, i); }
    const H = this.H; for (; i < n; i++) H[o + i] = gelu(H[o + i]);
  }
  kGlu(d, a, b, n) { // d = a * sigmoid(b)
    if (this.dry) return;
    let i = 0; if (this.k) { i = n & ~3; if (i) this.k.glu(4 * d, 4 * a, 4 * b, i); }
    const H = this.H; for (; i < n; i++) H[d + i] = H[a + i] / (1 + Math.exp(-H[b + i]));
  }
  kGluAdd(y, a, b, n, k) { // y += k * a * sigmoid(b)
    if (this.dry) return;
    let i = 0; const H = this.H;
    if (this.k) { i = n & ~3; H[this.sc] = k; if (i) this.k.gluadd(4 * y, 4 * a, 4 * b, i, 4 * this.sc); }
    for (; i < n; i++) H[y + i] += k * H[a + i] / (1 + Math.exp(-H[b + i]));
  }
  kSums(o, n, acc) { // acc[0] += sum, acc[1] += sum of squares (float64 between chunks)
    const H = this.H;
    for (let p = 0; p < n; p += 4096) {
      const m = Math.min(4096, n - p); let i = 0;
      if (this.k) { i = m & ~3; if (i) { this.k.sums(4 * (o + p), i, 4 * this.sc); acc[0] += H[this.sc]; acc[1] += H[this.sc + 1]; } }
      for (; i < m; i++) { const v = H[o + p + i]; acc[0] += v; acc[1] += v * v; }
    }
  }
  kAffine(o, n, g, b, act) { // x = x * g + b, then GELU if act
    let i = 0; const H = this.H;
    if (this.k) { i = n & ~3; H[this.sc] = g; H[this.sc + 1] = b; if (i) this.k.affine(4 * o, i, 4 * this.sc, act ? 1 : 0); }
    for (; i < n; i++) { const v = H[o + i] * g + b; H[o + i] = act ? gelu(v) : v; }
  }
  gelu(p) { if (!this.dry) for (let c = 0; c < p.C; c++) for (let f = 0; f < p.F; f++) this.kGelu(this.row(p, c, f), p.T); }
  add(p, q) { if (this.dry) return; const H = this.H; for (let c = 0; c < p.C; c++) for (let f = 0; f < p.F; f++) { const r = this.row(p, c, f), s = this.row(q, c, f); for (let t = 0; t < p.T; t++) H[r + t] += H[s + t]; } }
  // GroupNorm with one group: statistics over the given runs, then each run its channel's affine (+ GELU)
  gnRuns(runs, n, wName, bName, act) {
    if (this.dry) return;
    const acc = [0, 0], H = this.H, w = this.W(wName), b = this.W(bName);
    for (const r of runs) this.kSums(r, n, acc);
    const cnt = runs.length * n, mean = acc[0] / cnt, inv = 1 / Math.sqrt(Math.max(0, acc[1] / cnt - mean * mean) + 1e-5);
    runs.forEach((r, c) => { const g = H[w + c] * inv; this.kAffine(r, n, g, H[b + c] - mean * g, act); });
  }

  // ---------- layers ----------
  // residual branch: (conv k3 dilated -> GroupNorm -> GELU -> 1x1 -> GroupNorm -> GLU -> scale) added, per depth
  dconv(pre, y) {
    const C = y.C, F = y.F, S = y.S, T = y.T, span = (F - 1) * S + T;
    for (let d = 0; this.w[`${pre}.layers.${d}.0.weight`] !== undefined; d++) {
      const L = `${pre}.layers.${d}`, dil = 2 ** d, Hn = this.shape[`${L}.0.weight`][0];
      const h = this.plane(Hn, F, T);
      const rows = []; for (let c = 0; c < C; c++) for (let k = 0; k < 3; k++) rows.push(this.row(y, c, 0) + (k - 1) * dil);
      this.setRows(rows); this.gemm(Hn, span, C * 3, this.W(`${L}.0.weight`), C * 3, this.row(h, 0, 0), F * S, this.W(`${L}.0.bias`));
      for (let f = 0; f < F; f++) { const runs = []; for (let c = 0; c < Hn; c++) runs.push(this.row(h, c, f)); this.gnRuns(runs, T, `${L}.1.weight`, `${L}.1.bias`, true); }
      const W3 = this.W(`${L}.3.weight`), B3 = this.W(`${L}.3.bias`), sc = this.W(`${L}.6.scale`), w4 = this.W(`${L}.4.weight`), b4 = this.W(`${L}.4.bias`);
      const hr = (f, n0) => { const r = []; for (let c = 0; c < Hn; c++) r.push(this.row(h, c, f) + n0); return r; };
      if (F > 1) { // one frequency row at a time (its GroupNorm is over that row only)
        const gs = S, g = this.alloc(2 * C * gs);
        for (let f = 0; f < F; f++) {
          this.setRows(hr(f, 0)); this.gemm(2 * C, T, Hn, W3, Hn, g, gs, B3);
          const runs = []; for (let c = 0; c < 2 * C; c++) runs.push(g + c * gs);
          this.gnRuns(runs, T, `${L}.4.weight`, `${L}.4.bias`, false);
          if (!this.dry) for (let c = 0; c < C; c++) this.kGluAdd(this.row(y, c, f), g + c * gs, g + (c + C) * gs, T, this.H[sc + c]);
        }
        this.free(g, 2 * C * gs);
      } else { // a long time row: statistics first, then the same GEMM again chunk by chunk
        const g = this.alloc(2 * C * CHUNK), acc = [0, 0];
        for (let pass = 0; pass < 2; pass++) {
          let mean = 0, inv = 0;
          if (pass && !this.dry) { const cnt = 2 * C * T; mean = acc[0] / cnt; inv = 1 / Math.sqrt(Math.max(0, acc[1] / cnt - mean * mean) + 1e-5); }
          for (let n0 = 0; n0 < T; n0 += CHUNK) {
            const nc = Math.min(CHUNK, T - n0);
            this.setRows(hr(0, n0)); this.gemm(2 * C, nc, Hn, W3, Hn, g, CHUNK, B3);
            if (this.dry) continue;
            const H = this.H;
            if (!pass) { for (let c = 0; c < 2 * C; c++) this.kSums(g + c * CHUNK, nc, acc); continue; }
            for (let c = 0; c < 2 * C; c++) { const k = H[w4 + c] * inv; this.kAffine(g + c * CHUNK, nc, k, H[b4 + c] - mean * k, false); }
            for (let c = 0; c < C; c++) this.kGluAdd(this.row(y, c, 0) + n0, g + c * CHUNK, g + (c + C) * CHUNK, nc, H[sc + c]);
          }
        }
        this.free(g, 2 * C * CHUNK);
      }
      this.drop(h);
    }
  }
  rewriteGlu(pre, y, out) { // 1x1 conv to 2C, GLU into out (a frequency row / a time chunk at a time)
    const C = y.C, Wr = this.W(pre + '.rewrite.weight'), Br = this.W(pre + '.rewrite.bias');
    const cols = y.F > 1 ? y.T : Math.min(CHUNK, y.T), zs = (cols + 3) & ~3, z = this.alloc(2 * C * zs);
    for (let f = 0; f < y.F; f++) for (let n0 = 0; n0 < y.T; n0 += cols) {
      const nc = Math.min(cols, y.T - n0), rows = [];
      for (let c = 0; c < C; c++) rows.push(this.row(y, c, f) + n0);
      this.setRows(rows); this.gemm(2 * C, nc, C, Wr, C, z, zs, Br);
      for (let c = 0; c < C; c++) this.kGlu(this.row(out, c, f) + n0, z + c * zs, z + (c + C) * zs, nc);
    }
    this.free(z, 2 * C * zs);
  }
  encF(i, x) { // frequency encoder: conv 8 / stride 4 over frequency
    const pre = `encoder.${i}`, Ci = x.C, Co = this.shape[pre + '.conv.weight'][0], Fo = x.F / 4;
    const y = this.plane(Co, Fo, x.T);
    for (let fo = 0; fo < Fo; fo++) {
      const rows = [];
      for (let ci = 0; ci < Ci; ci++) for (let k = 0; k < 8; k++) { const fi = 4 * fo + k - 2; rows.push(fi >= 0 && fi < x.F ? this.row(x, ci, fi) : this.zr); }
      this.setRows(rows); this.gemm(Co, x.T, Ci * 8, this.W(pre + '.conv.weight'), Ci * 8, this.row(y, 0, fo), Fo * y.S, this.W(pre + '.conv.bias'));
    }
    this.gelu(y);
    if (this.dconvMode & 1) this.dconv(pre + '.dconv', y);
    const out = this.plane(Co, Fo, x.T);
    this.rewriteGlu(pre, y, out);
    this.drop(y);
    return out;
  }
  encT(i, x) { // time encoder: conv 8 / stride 4 over time, done on the 4 polyphase rows of the input
    const pre = `tencoder.${i}`, Ci = x.C, L = x.T, Lo = Math.ceil(L / 4), Co = this.shape[pre + '.conv.weight'][0];
    const pp = this.plane(4 * Ci, 1, Lo), y = this.plane(Co, 1, Lo);
    if (!this.dry) {
      const H = this.H;
      for (let r = 0; r < 4; r++) for (let ci = 0; ci < Ci; ci++) {
        const d = this.row(pp, r * Ci + ci, 0), s = this.row(x, ci, 0);
        for (let u = 0; u < Lo; u++) { const j = 4 * u + r; H[d + u] = j < L ? H[s + j] : 0; }
      }
    }
    const rows = [];
    for (let ci = 0; ci < Ci; ci++) for (let k = 0; k < 8; k++) { const j = k - 2, s = Math.floor(j / 4), r = j - 4 * s; rows.push(this.row(pp, r * Ci + ci, 0) + s); }
    this.setRows(rows); this.gemm(Co, Lo, Ci * 8, this.W(pre + '.conv.weight'), Ci * 8, this.row(y, 0, 0), y.S, this.W(pre + '.conv.bias'));
    this.drop(pp);
    this.gelu(y);
    if (this.dconvMode & 1) this.dconv(pre + '.dconv', y);
    const out = this.plane(Co, 1, Lo);
    this.rewriteGlu(pre, y, out);
    this.drop(y);
    return out;
  }
  decF(i, x, skip) { // frequency decoder: x += skip, 3x3 conv + GLU, residual branch, transposed conv 8 / 4 over frequency
    const pre = `decoder.${i}`, Ci = x.C, F = x.F, T = x.T, last = i === this.depth - 1;
    const Co = this.shape[pre + '.conv_tr.weight'][1], Fo = 4 * F;
    this.add(x, skip); this.drop(skip);
    const y = this.plane(Ci, F, T), gs = x.S, g = this.alloc(2 * Ci * gs);
    const Wr = this.W(pre + '.rewrite.weight'), Br = this.W(pre + '.rewrite.bias');
    for (let f = 0; f < F; f++) {
      const rows = [];
      for (let ci = 0; ci < Ci; ci++) for (let kf = 0; kf < 3; kf++) for (let kt = 0; kt < 3; kt++) {
        const fi = f + kf - 1; rows.push((fi >= 0 && fi < F ? this.row(x, ci, fi) : this.zr) + kt - 1);
      }
      this.setRows(rows); this.gemm(2 * Ci, T, Ci * 9, Wr, Ci * 9, g, gs, Br);
      for (let c = 0; c < Ci; c++) this.kGlu(this.row(y, c, f), g + c * gs, g + (c + Ci) * gs, T);
    }
    this.free(g, 2 * Ci * gs); this.drop(x);
    if (this.dconvMode & 2) this.dconv(pre + '.dconv', y);
    const out = this.plane(Co, Fo, T), ph = this.ctr[pre + '.conv_tr.weight'];
    for (let fo = 0; fo < Fo; fo++) {
      const q = (fo + 2) & 3, i0 = (fo + 2 - q) >> 2, i1 = i0 - 1, rows = [];
      for (let ci = 0; ci < Ci; ci++) { rows.push(i0 < F ? this.row(y, ci, i0) : this.zr); rows.push(i1 >= 0 ? this.row(y, ci, i1) : this.zr); }
      this.setRows(rows); this.gemm(Co, T, Ci * 2, ph[q], Ci * 2, this.row(out, 0, fo), Fo * out.S, this.W(pre + '.conv_tr.bias'));
    }
    this.drop(y);
    if (!last) this.gelu(out);
    return out;
  }
  decT(i, x, skip, length) {
    const pre = `tdecoder.${i}`, Ci = x.C, Lin = x.T, last = i === this.depth - 1;
    const Co = this.shape[pre + '.conv_tr.weight'][1];
    this.add(x, skip); this.drop(skip);
    const y = this.plane(Ci, 1, Lin), cols = Math.min(CHUNK, Lin), gs = (cols + 3) & ~3, g = this.alloc(2 * Ci * gs);
    const rows = []; for (let ci = 0; ci < Ci; ci++) for (let k = 0; k < 3; k++) rows.push(this.row(x, ci, 0) + k - 1);
    for (let n0 = 0; n0 < Lin; n0 += cols) {
      const nc = Math.min(cols, Lin - n0);
      this.setRows(rows, n0); this.gemm(2 * Ci, nc, Ci * 3, this.W(pre + '.rewrite.weight'), Ci * 3, g, gs, this.W(pre + '.rewrite.bias'));
      for (let c = 0; c < Ci; c++) this.kGlu(this.row(y, c, 0) + n0, g + c * gs, g + (c + Ci) * gs, nc);
    }
    this.free(g, 2 * Ci * gs); this.drop(x);
    if (this.dconvMode & 2) this.dconv(pre + '.dconv', y);
    const out = this.plane(Co, 1, length), ph = this.ctr[pre + '.conv_tr.weight'], Vn = Lin + 1, Vs = (Vn + ALIGN - 1) & ~(ALIGN - 1), tmp = this.alloc(Co * Vs);
    const r2 = []; for (let ci = 0; ci < Ci; ci++) { r2.push(this.row(y, ci, 0)); r2.push(this.row(y, ci, 0) - 1); }
    for (let r = 0; r < 4; r++) {
      this.setRows(r2); this.gemm(Co, Vn, Ci * 2, ph[r], Ci * 2, tmp, Vs, this.W(pre + '.conv_tr.bias'));
      if (!this.dry) {
        const H = this.H;
        for (let co = 0; co < Co; co++) {
          const d = this.row(out, co, 0), s = tmp + co * Vs;
          for (let v = 0; v < Vn; v++) { const to = 4 * v + r - 2; if (to >= 0 && to < length) H[d + to] = H[s + v]; }
        }
      }
    }
    this.free(tmp, Co * Vs); this.drop(y);
    if (!last) this.gelu(out);
    return out;
  }

  // ---------- transformer (feature-major matrices: row = feature, column = token) ----------
  layerNorm(src, dst, N, NS, pre) {
    if (this.dry) return;
    const H = this.H, C = this.dim, w = this.W(pre + '.weight'), b = this.W(pre + '.bias');
    const s = new Float64Array(N), s2 = new Float64Array(N);
    for (let c = 0; c < C; c++) { const r = src + c * NS; for (let n = 0; n < N; n++) { const v = H[r + n]; s[n] += v; s2[n] += v * v; } }
    for (let n = 0; n < N; n++) { const mu = s[n] / C; s[n] = mu; s2[n] = 1 / Math.sqrt(Math.max(0, s2[n] / C - mu * mu) + 1e-5); }
    for (let c = 0; c < C; c++) {
      const r = src + c * NS, d = dst + c * NS, g = H[w + c], o = H[b + c];
      for (let n = 0; n < N; n++) H[d + n] = (H[r + n] - s[n]) * s2[n] * g + o;
    }
  }
  linear(wName, bName, src, Nin, dst, N, NS, Mout, wOff = 0) { // dst (Mout x N) = W[wOff rows] src (Nin x N) + b
    const rows = []; for (let k = 0; k < Nin; k++) rows.push(src + k * NS);
    this.setRows(rows); this.gemm(Mout, N, Nin, this.W(wName) + wOff * Nin, Nin, dst, NS, this.W(bName) + wOff);
  }
  mha(pre, xq, Nq, NqS, xk, Nk, NkS, out) {
    const C = this.dim, Hh = this.heads, D = C / Hh, BQ = 126;
    const Q = this.alloc(C * NqS), K = this.alloc(C * NkS), V = this.alloc(C * NkS);
    const wi = pre + '.in_proj_weight', bi = pre + '.in_proj_bias';
    this.linear(wi, bi, xq, C, Q, Nq, NqS, C, 0);
    this.linear(wi, bi, xk, C, K, Nk, NkS, C, C);
    this.linear(wi, bi, xk, C, V, Nk, NkS, C, 2 * C);
    const At = this.alloc(Nq * C), QT = this.alloc(Nq * D), VT = this.alloc(Nk * D), Sb = this.alloc(BQ * NkS);
    const sc = 1 / Math.sqrt(D);
    for (let h = 0; h < Hh; h++) {
      if (!this.dry) {
        const H = this.H;
        for (let d = 0; d < D; d++) { const r = Q + (h * D + d) * NqS; for (let i = 0; i < Nq; i++) H[QT + i * D + d] = H[r + i] * sc; }
        for (let d = 0; d < D; d++) { const r = V + (h * D + d) * NkS; for (let j = 0; j < Nk; j++) H[VT + j * D + d] = H[r + j]; }
      }
      const rk = [], rv = [];
      for (let d = 0; d < D; d++) rk.push(K + (h * D + d) * NkS);
      for (let j = 0; j < Nk; j++) rv.push(VT + j * D);
      for (let i0 = 0; i0 < Nq; i0 += BQ) {
        const bq = Math.min(BQ, Nq - i0);
        this.setRows(rk); this.gemm(bq, Nk, D, QT + i0 * D, D, Sb, NkS, -1);
        if (!this.dry) {
          if (this.k && !(Nk & 3)) this.k.softmax(4 * Sb, Nk, bq, 4 * NkS);
          else {
            const H = this.H;
            for (let i = 0; i < bq; i++) {
              const r = Sb + i * NkS; let mx = -Infinity;
              for (let j = 0; j < Nk; j++) if (H[r + j] > mx) mx = H[r + j];
              let s = 0; for (let j = 0; j < Nk; j++) { const e = Math.exp(H[r + j] - mx); H[r + j] = e; s += e; }
              const inv = 1 / s; for (let j = 0; j < Nk; j++) H[r + j] *= inv;
            }
          }
        }
        this.setRows(rv); this.gemm(bq, D, Nk, Sb, NkS, At + i0 * C + h * D, C, -1);
      }
    }
    const Af = Q; // reuse Q for the heads' output, feature-major
    if (!this.dry) { const H = this.H; for (let i = 0; i < Nq; i++) for (let c = 0; c < C; c++) H[Af + c * NqS + i] = H[At + i * C + c]; }
    this.linear(pre + '.out_proj.weight', pre + '.out_proj.bias', Af, C, out, Nq, NqS, C);
    this.free(Sb, BQ * NkS); this.free(VT, Nk * D); this.free(QT, Nq * D); this.free(At, Nq * C);
    this.free(V, C * NkS); this.free(K, C * NkS); this.free(Q, C * NqS);
  }
  ffAdd(pre, X, N, NS, t) { // X += gamma_2 * linear2(gelu(linear1(norm(X)))), then the GroupNorm(1) over everything
    const C = this.dim, Hd = this.shape[pre + '.linear1.weight'][0];
    const nIdx = this.w[pre + '.norm3.weight'] !== undefined ? 3 : 2;
    this.layerNorm(X, t, N, NS, `${pre}.norm${nIdx}`);
    const h = this.alloc(Hd * NS);
    this.linear(pre + '.linear1.weight', pre + '.linear1.bias', t, C, h, N, NS, Hd);
    if (!this.dry) for (let r = 0; r < Hd; r++) this.kGelu(h + r * NS, N);
    this.linear(pre + '.linear2.weight', pre + '.linear2.bias', h, Hd, t, N, NS, C);
    this.free(h, Hd * NS);
    this.scaleAdd(X, t, N, NS, pre + '.gamma_2.scale');
    if (this.w[pre + '.norm_out.weight'] !== undefined && !this.dry) {
      const runs = []; for (let c = 0; c < C; c++) runs.push(X + c * NS);
      this.gnRuns(runs, N, pre + '.norm_out.weight', pre + '.norm_out.bias', false);
    }
  }
  scaleAdd(X, Y, N, NS, sName) { if (this.dry) return; const H = this.H, s = this.W(sName); for (let c = 0; c < this.dim; c++) { const k = H[s + c], r = X + c * NS, q = Y + c * NS; for (let n = 0; n < N; n++) H[r + n] += k * H[q + n]; } }
  selfLayer(pre, X, N, NS) {
    const t = this.alloc(this.dim * NS), a = this.alloc(this.dim * NS);
    this.layerNorm(X, t, N, NS, pre + '.norm1');
    this.mha(pre + '.self_attn', t, N, NS, t, N, NS, a);
    this.scaleAdd(X, a, N, NS, pre + '.gamma_1.scale');
    this.ffAdd(pre, X, N, NS, t);
    this.free(a, this.dim * NS); this.free(t, this.dim * NS);
  }
  crossLayer(pre, X, N, NS, K, Nk, NkS) {
    const t = this.alloc(this.dim * NS), tk = this.alloc(this.dim * NkS), a = this.alloc(this.dim * NS);
    this.layerNorm(X, t, N, NS, pre + '.norm1');
    this.layerNorm(K, tk, Nk, NkS, pre + '.norm2');
    this.mha(pre + '.cross_attn', t, N, NS, tk, Nk, NkS, a);
    this.scaleAdd(X, a, N, NS, pre + '.gamma_1.scale');
    this.ffAdd(pre, X, N, NS, t);
    this.free(a, this.dim * NS); this.free(tk, this.dim * NkS); this.free(t, this.dim * NS);
  }
  posEmb(C, Fr, T1, T2) { // the 2-D (frequency branch) and 1-D (time branch) sine embeddings, float32 like PyTorch
    const key = [C, Fr, T1, T2].join(), c0 = this.pe[key];
    if (c0) return c0;
    const f32 = Math.fround, maxP = this.kw.t_max_period || 10000, d2 = C / 2, N = Fr * T1;
    const e2 = new Float32Array(C * N), e1 = new Float32Array(C * T2), k = f32(-(Math.log(maxP) / d2));
    for (let i = 0; i < d2 / 2; i++) {
      const div = f32(Math.exp(f32(2 * i * k)));
      for (let t = 0; t < T1; t++) {
        const pw = f32(t * div), sw = f32(Math.sin(pw)), cw = f32(Math.cos(pw));
        for (let f = 0; f < Fr; f++) {
          const ph = f32(f * div), n = t * Fr + f;
          e2[(2 * i) * N + n] = sw; e2[(2 * i + 1) * N + n] = cw;
          e2[(d2 + 2 * i) * N + n] = f32(Math.sin(ph)); e2[(d2 + 2 * i + 1) * N + n] = f32(Math.cos(ph));
        }
      }
    }
    for (let j = 0; j < d2; j++) {
      const den = f32(Math.pow(maxP, f32(j / (d2 - 1))));
      for (let t = 0; t < T2; t++) { const ph = f32(t / den); e1[j * T2 + t] = f32(Math.cos(ph)); e1[(d2 + j) * T2 + t] = f32(Math.sin(ph)); }
    }
    return (this.pe[key] = [e2, e1]);
  }
  transformer(xp, xtp) {
    const C = xp.C, Fr = xp.F, T1 = xp.T, N = Fr * T1, NS = (N + 3) & ~3, T2 = xtp.T, TS = (T2 + 3) & ~3;
    this.dim = C;
    const X = this.alloc(C * NS), XT = this.alloc(C * TS), old = this.alloc(C * NS);
    if (!this.dry) {
      const H = this.H;
      for (let c = 0; c < C; c++) for (let f = 0; f < Fr; f++) { const r = this.row(xp, c, f); for (let t = 0; t < T1; t++) H[X + c * NS + t * Fr + f] = H[r + t]; }
      for (let c = 0; c < C; c++) { const r = this.row(xtp, c, 0); for (let t = 0; t < T2; t++) H[XT + c * TS + t] = H[r + t]; }
    }
    this.layerNorm(X, X, N, NS, 'crosstransformer.norm_in');
    this.layerNorm(XT, XT, T2, TS, 'crosstransformer.norm_in_t');
    if (!this.dry) {
      const H = this.H, wpe = this.kw.t_weight_pos_embed ?? 1, [e2, e1] = this.posEmb(C, Fr, T1, T2);
      for (let c = 0; c < C; c++) { for (let n = 0; n < N; n++) H[X + c * NS + n] += wpe * e2[c * N + n]; for (let t = 0; t < T2; t++) H[XT + c * TS + t] += wpe * e1[c * T2 + t]; }
    }
    for (let l = 0; l < this.tLayers; l++) {
      if (l % 2 === 0) {
        this.selfLayer(`crosstransformer.layers.${l}`, X, N, NS);
        this.selfLayer(`crosstransformer.layers_t.${l}`, XT, T2, TS);
      } else {
        if (!this.dry) this.H.copyWithin(old, X, X + C * NS);
        this.crossLayer(`crosstransformer.layers.${l}`, X, N, NS, XT, T2, TS);
        this.crossLayer(`crosstransformer.layers_t.${l}`, XT, T2, TS, old, N, NS);
      }
      if (this.debug && !this.dry) { this.debug(`tl${l}`, () => this.tokens(X, N, NS)); this.debug(`tlt${l}`, () => this.tokens(XT, T2, TS)); }
    }
    this.free(old, C * NS);
    const ox = this.plane(C, Fr, T1), ot = this.plane(C, 1, T2);
    if (!this.dry) {
      const H = this.H;
      for (let c = 0; c < C; c++) for (let f = 0; f < Fr; f++) { const r = this.row(ox, c, f); for (let t = 0; t < T1; t++) H[r + t] = H[X + c * NS + t * Fr + f]; }
      for (let c = 0; c < C; c++) { const r = this.row(ot, c, 0); for (let t = 0; t < T2; t++) H[r + t] = H[XT + c * TS + t]; }
    }
    this.free(XT, C * TS); this.free(X, C * NS);
    return [ox, ot];
  }
  tokens(X, N, NS) { const C = this.dim, o = new Float32Array(N * C); for (let n = 0; n < N; n++) for (let c = 0; c < C; c++) o[n * C + c] = this.H[X + c * NS + n]; return o; }
  dump(p) { const o = new Float32Array(p.C * p.F * p.T); let i = 0; for (let c = 0; c < p.C; c++) for (let f = 0; f < p.F; f++) { const r = this.row(p, c, f); for (let t = 0; t < p.T; t++) o[i++] = this.H[r + t]; } return o; }

  // ---------- one segment (this.seg samples per channel) -> Float32Array [source][channel][sample] ----------
  forward(L, R) {
    const len = this.seg, hl = 1024, le = Math.ceil(len / hl), F0 = 2048, D = this.debug && !this.dry ? this.debug : null;
    const x0 = this.plane(4, F0, le), xt0 = this.plane(2, 1, len);
    let mean = 0, std = 1, meant = 0, stdt = 1;
    if (!this.dry) {
      // spectrogram of the reflect-padded segment (as HTDemucs._spec + torch.stft(center=True, normalized=True))
      const H = this.H, P = this.fftP, re = new Float64Array(4096), im = new Float64Array(4096), w = this.win;
      const len1 = len + 1536 + (1536 + le * hl - len);
      const refl = (j, n) => (j < 0 ? -j : j >= n ? 2 * (n - 1) - j : j);
      for (let t = 0; t < le; t++) {
        const k0 = (t + 2) * hl;
        for (let n = 0; n < 4096; n++) { const i1 = refl(k0 + n - 2048, len1), i0 = refl(i1 - 1536, len); re[n] = L[i0] * w[n]; im[n] = R[i0] * w[n]; }
        fft(P, re, im, -1);
        for (let f = 0; f < F0; f++) {
          const g = (4096 - f) & 4095, ar = re[f], ai = im[f], br = re[g], bi = im[g];
          // channel 0 = (Z[f] + conj Z[-f]) / 2, channel 1 = (Z[f] - conj Z[-f]) / 2i; then 1 / sqrt(4096)
          H[this.row(x0, 0, f) + t] = (ar + br) / 128; H[this.row(x0, 1, f) + t] = (ai - bi) / 128;
          H[this.row(x0, 2, f) + t] = (ai + bi) / 128; H[this.row(x0, 3, f) + t] = (br - ar) / 128;
        }
      }
      let s = 0, s2 = 0; const n = 4 * F0 * le;
      for (let c = 0; c < 4; c++) for (let f = 0; f < F0; f++) { const r = this.row(x0, c, f); for (let t = 0; t < le; t++) { const v = H[r + t]; s += v; s2 += v * v; } }
      mean = s / n; std = Math.sqrt(Math.max(0, (s2 - n * mean * mean) / (n - 1)));
      for (let c = 0; c < 4; c++) for (let f = 0; f < F0; f++) { const r = this.row(x0, c, f); for (let t = 0; t < le; t++) H[r + t] = (H[r + t] - mean) / (1e-5 + std); }
      s = 0; s2 = 0;
      for (let i = 0; i < len; i++) { s += L[i] + R[i]; s2 += L[i] * L[i] + R[i] * R[i]; }
      meant = s / (2 * len); stdt = Math.sqrt(Math.max(0, (s2 - 2 * len * meant * meant) / (2 * len - 1)));
      const a = this.row(xt0, 0, 0), b = this.row(xt0, 1, 0);
      for (let i = 0; i < len; i++) { H[a + i] = (L[i] - meant) / (1e-5 + stdt); H[b + i] = (R[i] - meant) / (1e-5 + stdt); }
    }
    const saved = [], savedT = [], lensT = [];
    let x = x0, xt = xt0;
    for (let i = 0; i < this.depth; i++) {
      lensT.push(xt.T);
      const nt = this.encT(i, xt); if (i === 0) this.drop(xt0); xt = nt; savedT.push(xt);
      if (D) D(`tenc${i}`, () => this.dump(xt));
      const nx = this.encF(i, x); if (i === 0) this.drop(x0); x = nx;
      if (D) D(`enc${i}`, () => this.dump(x));
      if (i === 0 && this.freqEmb && !this.dry) { // + freq_emb_scale * embedding(frequency) * emb_scale
        const H = this.H, e = this.W('freq_emb.embedding.weight'), k = this.freqEmb * this.embScale;
        for (let c = 0; c < x.C; c++) for (let f = 0; f < x.F; f++) { const r = this.row(x, c, f), v = k * H[e + f * x.C + c]; for (let t = 0; t < x.T; t++) H[r + t] += v; }
      }
      saved.push(x);
    }
    if (this.tLayers) {
      [x, xt] = this.transformer(x, xt);
      if (D) { D('ct_x', () => this.dump(x)); D('ct_xt', () => this.dump(xt)); }
    } else { // the decoders consume the copies
      const a = this.plane(x.C, x.F, x.T), b = this.plane(xt.C, 1, xt.T);
      if (!this.dry) { this.H.copyWithin(a.o, x.o, x.o + x.n); this.H.copyWithin(b.o, xt.o, xt.o + xt.n); }
      x = a; xt = b;
    }
    for (let i = 0; i < this.depth; i++) {
      x = this.decF(i, x, saved.pop());
      if (D) D(`dec${i}`, () => this.dump(x));
      xt = this.decT(i, xt, savedT.pop(), lensT.pop());
      if (D) D(`tdec${i}`, () => this.dump(xt));
    }
    if (this.dry) { this.drop(x, xt); return null; }
    // back to sound: inverse STFT of the frequency branch + the time branch
    const S = this.S, out = new Float32Array(S * 2 * len), H = this.H, P = this.fftP, w = this.win;
    const K = le + 4, olen = 4096 + hl * (K - 1), acc0 = new Float64Array(olen), acc1 = new Float64Array(olen), env = new Float64Array(olen);
    for (let k = 0; k < K; k++) for (let n = 0; n < 4096; n++) env[k * hl + n] += w[n] * w[n];
    const re = new Float64Array(4096), im = new Float64Array(4096);
    for (let s = 0; s < S; s++) {
      acc0.fill(0); acc1.fill(0);
      for (let t = 0; t < le; t++) {
        re.fill(0); im.fill(0);
        for (let f = 0; f < F0; f++) {
          // Z = X0 + i X1, with X_c[f] = (x * std + mean) * sqrt(4096); X_c[-f] = conj X_c[f]
          const g = (4096 - f) & 4095;
          const a = H[this.row(x, s * 4, f) + t] * std + mean, b = f ? H[this.row(x, s * 4 + 1, f) + t] * std + mean : 0;
          const c = H[this.row(x, s * 4 + 2, f) + t] * std + mean, d = f ? H[this.row(x, s * 4 + 3, f) + t] * std + mean : 0;
          re[f] += 64 * (a - d); im[f] += 64 * (b + c);
          if (f) { re[g] += 64 * (a + d); im[g] += 64 * (c - b); }
        }
        fft(P, re, im, 1);
        const o = (t + 2) * hl;
        for (let n = 0; n < 4096; n++) { acc0[o + n] += re[n] / 4096 * w[n]; acc1[o + n] += im[n] / 4096 * w[n]; }
      }
      const r0 = this.row(xt, s * 2, 0), r1 = this.row(xt, s * 2 + 1, 0), o0 = (s * 2) * len, o1 = (s * 2 + 1) * len;
      for (let i = 0; i < len; i++) {
        const j = i + 1536 + 2048;
        out[o0 + i] = acc0[j] / env[j] + H[r0 + i] * stdt + meant;
        out[o1 + i] = acc1[j] / env[j] + H[r1 + i] * stdt + meant;
      }
    }
    this.drop(x, xt);
    return out;
  }
}

// ---------- a whole song: 7.8 s segments overlapping by a quarter, cross-faded with a triangle (as apply_model) ----------
// dmPlan(len, seg) -> segments [{ off, start (first input sample, may be < 0), len (output samples) }]
export function dmPlan(len, seg) {
  const stride = Math.floor(0.75 * seg), o = [];
  for (let off = 0; off < len; off += stride) { const cl = Math.min(len - off, seg); o.push({ off, start: off - ((seg - cl) >> 1), len: cl, sh: (seg - cl) >> 1 }); }
  return o;
}
// Folds segment results in order into finished samples: add(i, y) in any order, out(from, to, acc, base) is called
// with the finished samples of every source (acc: Float32Array per source and channel, base = sample index of acc[0]).
export class DmFold {
  constructor(len, seg, S, out) {
    this.len = len; this.seg = seg; this.S = S; this.out = out; this.plan = dmPlan(len, seg);
    const half = seg >> 1; this.w = new Float32Array(seg);
    for (let i = 0; i < seg; i++) this.w[i] = (i < half ? i + 1 : seg - i) / half;
    this.size = 2 * seg; this.acc = []; for (let i = 0; i < 2 * S; i++) this.acc.push(new Float32Array(this.size));
    this.ws = new Float32Array(this.size); this.base = 0; this.next = 0; this.wait = new Map();
  }
  add(i, y) {
    this.wait.set(i, y);
    while (this.wait.has(this.next)) {
      const k = this.next, s = this.plan[k], y2 = this.wait.get(k), o = s.off - this.base, seg = this.seg;
      this.wait.delete(k);
      for (let c = 0; c < 2 * this.S; c++) { const a = this.acc[c], yo = c * seg + s.sh; for (let j = 0; j < s.len; j++) a[o + j] += this.w[j] * y2[yo + j]; }
      for (let j = 0; j < s.len; j++) this.ws[o + j] += this.w[j];
      const done = k + 1 < this.plan.length ? this.plan[k + 1].off : this.len, n = done - this.base;
      for (let c = 0; c < 2 * this.S; c++) { const a = this.acc[c]; for (let j = 0; j < n; j++) a[j] /= this.ws[j]; }
      this.out(this.base, done, this.acc);
      for (const a of [...this.acc, this.ws]) { a.copyWithin(0, n); a.fill(0, this.size - n); }
      this.base = done; this.next++;
    }
    return this.next === this.plan.length;
  }
}

// ---------- WebAssembly: our own SIMD code for the GEMM and the element-wise steps ----------
// gemm(M, N, K, a, lda, c, ldc, bias, rows, pan), byte addresses, N a multiple of 8: A is first copied into a panel
// [6-row block][k][6], then every 6 x 8 tile of C is 12 f32x4 sums over k; the k-th row of B starts at
// 4 * rows[k] (+ the column). With relaxed SIMD the multiply-add is one fused instruction.
// The element-wise kernels work on runs whose length is a multiple of 4; exp is the Cephes polynomial.
const uleb = (n) => { const o = []; do { let b = n & 127; n = Math.floor(n / 128); if (n) b |= 128; o.push(b); } while (n); return o; };
const sleb = (n) => { const o = []; for (;;) { const b = n & 127; n >>= 7; if ((n === 0 && !(b & 64)) || (n === -1 && (b & 64))) { o.push(b); return o; } o.push(b | 128); } };
const I32T = 0x7f, V128T = 0x7b, F32T = 0x7d;
class Asm {
  constructor(nParams) { this.c = []; this.types = []; this.np = nParams; }
  local(t) { this.types.push(t); return this.np + this.types.length - 1; }
  op(...b) { for (const x of b) this.c.push(x); return this; }
  v(code) { return this.op(0xfd, ...uleb(code)); }
  get(i) { return this.op(0x20, ...uleb(i)); }
  set(i) { return this.op(0x21, ...uleb(i)); }
  tee(i) { return this.op(0x22, ...uleb(i)); }
  i32(v) { return this.op(0x41, ...sleb(v | 0)); }
  f32(v) { return this.op(0x43, ...new Uint8Array(new Float32Array([v]).buffer)); }
  fc(v) { return this.f32(v).v(0x13); }                       // f32x4 constant
  add() { return this.op(0x6a); } sub() { return this.op(0x6b); } mul() { return this.op(0x6c); } shl() { return this.op(0x74); }
  divu() { return this.op(0x6e); } remu() { return this.op(0x70); } lts() { return this.op(0x48); } gts() { return this.op(0x4a); }
  ld(off = 0) { return this.op(0x28, 2, ...uleb(off)); }
  fld(off = 0) { return this.op(0x2a, 2, ...uleb(off)); } fst(off = 0) { return this.op(0x38, 2, ...uleb(off)); }
  vld(off = 0) { return this.op(0xfd, 0x00, 4, ...uleb(off)); } vst(off = 0) { return this.op(0xfd, 0x0b, 4, ...uleb(off)); }
  splat(off = 0) { return this.op(0xfd, 0x09, 2, ...uleb(off)); }
  vzero() { return this.op(0xfd, 0x0c, ...new Array(16).fill(0)); }
  fadd() { return this.v(0xe4); } fsub() { return this.v(0xe5); } fmul() { return this.v(0xe6); } fdiv() { return this.v(0xe7); }
  fmin() { return this.v(0xe8); } fmax() { return this.v(0xe9); } fabs() { return this.v(0xe0); } nearest() { return this.v(0x6a); }
  flt() { return this.v(0x43); } bitsel() { return this.v(0x52); } fma() { return this.v(0x105); }
  lane(i) { return this.op(0xfd, 0x1f, i); }
  loop() { return this.op(0x03, 0x40); } block() { return this.op(0x02, 0x40); } if_(t = 0x40) { return this.op(0x04, t); } else_() { return this.op(0x05); }
  end() { return this.op(0x0b); } brif(d) { return this.op(0x0d, ...uleb(d)); }
  inc(i, v) { return this.get(i).i32(v).add().set(i); }
  body() {
    const out = [], g = [];
    for (const t of this.types) { const l = g[g.length - 1]; if (l && l[1] === t) l[0]++; else g.push([1, t]); }
    out.push(...uleb(g.length)); for (const [n, t] of g) out.push(...uleb(n), t);
    out.push(...this.c, 0x0b);
    return out;
  }
}
function wasmModule(fns) {
  const out = [0, 0x61, 0x73, 0x6d, 1, 0, 0, 0];
  const sec = (id, b) => { out.push(id, ...uleb(b.length), ...b); };
  const str = (s) => [...uleb(s.length), ...Array.from(s, (ch) => ch.charCodeAt(0))];
  const ty = [...uleb(fns.length)]; for (const f of fns) ty.push(0x60, ...uleb(f.np), ...new Array(f.np).fill(I32T), 0);
  sec(1, ty);
  sec(2, [1, ...str('e'), ...str('m'), 2, 0, 1]);                 // imports the memory
  sec(3, [...uleb(fns.length), ...fns.map((_, i) => i)]);
  const ex = [...uleb(fns.length)]; fns.forEach((_, i) => ex.push(...str('f' + i), 0, ...uleb(i)));
  sec(7, ex);
  const code = [...uleb(fns.length)]; for (const f of fns) { const b = f.body(); code.push(...uleb(b.length), ...b); }
  sec(10, code);
  return new Uint8Array(out);
}
function gemmCode(fused) {
  const MR = 6, f = new Asm(10), [M, N, K, A, LDA, C, LDC, BIAS, ROWS, PAN] = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9];
  const m = f.local(I32T), k = f.local(I32T), src = f.local(I32T), dst = f.local(I32T), Mt = f.local(I32T), n = f.local(I32T);
  const mt = f.local(I32T), pp = f.local(I32T), pr = f.local(I32T), r = f.local(I32T), cp = f.local(I32T), mv = f.local(I32T);
  const acc = []; for (let j = 0; j < 2 * MR; j++) acc.push(f.local(V128T));
  const b0 = f.local(V128T), b1 = f.local(V128T), w = f.local(V128T);
  // Mt = ceil(M / 6); pack A (zero rows up to Mt * 6)
  f.get(M).i32(MR - 1).add().i32(MR).divu().set(Mt);
  f.i32(0).set(m);
  f.loop();
  f.get(PAN).get(m).i32(MR).divu().get(K).mul().i32(MR).mul().get(m).i32(MR).remu().add().i32(2).shl().add().set(dst);
  f.get(A).get(m).get(LDA).mul().add().set(src);
  f.i32(0).set(k);
  f.loop();
  f.get(dst); f.get(m).get(M).lts().if_(F32T); f.get(src).fld(); f.else_(); f.f32(0); f.end(); f.fst();
  f.inc(dst, 4 * MR).inc(src, 4).inc(k, 1).get(k).get(K).lts().brif(0).end();
  f.inc(m, 1).get(m).get(Mt).i32(MR).mul().lts().brif(0).end();
  // tiles
  f.i32(0).set(n);
  f.loop();
  f.i32(0).set(mt);
  f.loop();
  f.get(BIAS).i32(0).lts().if_();
  for (let j = 0; j < 2 * MR; j++) f.vzero().set(acc[j]);
  f.else_();
  for (let j = 0; j < MR; j++) { f.get(BIAS).get(mt).i32(4 * MR).mul().add().splat(4 * j).tee(acc[2 * j]).set(acc[2 * j + 1]); }
  f.end();
  f.get(PAN).get(mt).get(K).mul().i32(4 * MR).mul().add().set(pp);
  f.get(ROWS).set(pr);
  f.get(K).set(k);
  f.loop();
  f.get(pr).ld().i32(2).shl().get(n).i32(2).shl().add().tee(r).vld().set(b0);
  f.get(r).vld(16).set(b1);
  for (let j = 0; j < MR; j++) {
    f.get(pp).splat(4 * j).set(w);
    if (fused) { f.get(w).get(b0).get(acc[2 * j]).fma().set(acc[2 * j]); f.get(w).get(b1).get(acc[2 * j + 1]).fma().set(acc[2 * j + 1]); }
    else { f.get(acc[2 * j]).get(w).get(b0).fmul().fadd().set(acc[2 * j]); f.get(acc[2 * j + 1]).get(w).get(b1).fmul().fadd().set(acc[2 * j + 1]); }
  }
  f.inc(pp, 4 * MR).inc(pr, 4).get(k).i32(1).sub().tee(k).brif(0).end();
  // store the rows that exist
  f.get(C).get(mt).i32(MR).mul().get(LDC).mul().add().get(n).i32(2).shl().add().set(cp);
  f.get(M).get(mt).i32(MR).mul().sub().set(mv);
  for (let j = 0; j < MR; j++) {
    f.get(mv).i32(j).gts().if_();
    f.get(cp).get(acc[2 * j]).vst().get(cp).get(acc[2 * j + 1]).vst(16);
    f.end();
    f.get(cp).get(LDC).add().set(cp);
  }
  f.inc(mt, 1).get(mt).get(Mt).lts().brif(0).end();
  f.inc(n, 8).get(n).get(N).lts().brif(0).end();
  return f;
}
// y = exp(x) for a v128 local x (clobbered); t is a v128 temp
function emitExp(f, x, t, y) {
  f.get(x).fc(-87.33654).fmax().fc(88).fmin().set(x);
  f.get(x).fc(1.44269504088896341).fmul().nearest().set(t);
  f.get(x).get(t).fc(0.693359375).fmul().fsub().get(t).fc(-2.12194440e-4).fmul().fsub().set(x);
  f.fc(1.9875691500e-4).get(x).fmul().fc(1.3981999507e-3).fadd().get(x).fmul().fc(8.3334519073e-3).fadd()
    .get(x).fmul().fc(4.1665795894e-2).fadd().get(x).fmul().fc(1.6666665459e-1).fadd().get(x).fmul().fc(5.0000001201e-1).fadd();
  f.get(x).get(x).fmul().fmul().get(x).fadd().fc(1).fadd();
  f.get(t).v(0xf8).i32(127).v(0x11).v(0xae).i32(23).v(0xab).fmul().set(y);   // * 2^round
}
// r = gelu(x) for a v128 local x; uses temps z, t, e
function emitGelu(f, x, z, t, e, r) {
  f.get(x).fabs().fc(Math.SQRT1_2).fmul().set(z);
  f.fc(1).fc(1).fc(0.5).get(z).fmul().fadd().fdiv().set(t);
  const P = [0.17087277, -0.82215223, 1.48851587, -1.13520398, 0.27886807, -0.18628806, 0.09678418, 0.37409196, 1.00002368, -1.26551223];
  f.fc(P[0]); for (let i = 1; i < P.length; i++) f.get(t).fmul().fc(P[i]).fadd();
  f.get(z).get(z).fmul().fsub().set(e);
  emitExp(f, e, z, e);
  f.get(e).get(t).fmul().get(x).fmul().fc(0.5).fmul().set(e);                // h = x * erfc / 2
  f.get(e).get(x).get(e).fsub().get(x).vzero().flt().bitsel().set(r);       // x < 0 ? h : x - h
}
// for (; n; n -= 4) { body; ptrs += 16 }
function runLoop(f, n, ptrs, body) {
  f.get(n).if_(); f.loop(); body();
  for (const p of ptrs) f.inc(p, 16);
  f.get(n).i32(4).sub().tee(n).brif(0); f.end(); f.end();
}
function kernelCode() {
  const fns = [];
  { // gelu(p, n)
    const f = new Asm(2), x = f.local(V128T), z = f.local(V128T), t = f.local(V128T), e = f.local(V128T);
    runLoop(f, 1, [0], () => { f.get(0).vld().set(x); emitGelu(f, x, z, t, e, x); f.get(0).get(x).vst(); });
    fns.push(f);
  }
  { // glu(d, a, b, n): d = a / (1 + exp(-b))
    const f = new Asm(4), x = f.local(V128T), t = f.local(V128T);
    runLoop(f, 3, [0, 1, 2], () => { f.vzero().get(2).vld().fsub().set(x); emitExp(f, x, t, x); f.get(0).get(1).vld().fc(1).get(x).fadd().fdiv().vst(); });
    fns.push(f);
  }
  { // gluadd(y, a, b, n, kp): y += k * a / (1 + exp(-b))
    const f = new Asm(5), x = f.local(V128T), t = f.local(V128T), k = f.local(V128T);
    f.get(4).splat().set(k);
    runLoop(f, 3, [0, 1, 2], () => { f.vzero().get(2).vld().fsub().set(x); emitExp(f, x, t, x); f.get(0).get(0).vld().get(k).get(1).vld().fmul().fc(1).get(x).fadd().fdiv().fadd().vst(); });
    fns.push(f);
  }
  { // sums(p, n, out): out[0] = sum, out[1] = sum of squares
    const f = new Asm(3), s = f.local(V128T), s2 = f.local(V128T), x = f.local(V128T);
    f.vzero().set(s).vzero().set(s2);
    runLoop(f, 1, [0], () => { f.get(0).vld().tee(x).get(s).fadd().set(s); f.get(x).get(x).fmul().get(s2).fadd().set(s2); });
    for (const [v, off] of [[s, 0], [s2, 4]]) { f.get(2); f.get(v).lane(0).get(v).lane(1).op(0x92).get(v).lane(2).get(v).lane(3).op(0x92).op(0x92); f.fst(off); }
    fns.push(f);
  }
  { // affine(p, n, cp, act): x = x * c[0] + c[1], then GELU if act
    const f = new Asm(4), g = f.local(V128T), o = f.local(V128T), x = f.local(V128T), z = f.local(V128T), t = f.local(V128T), e = f.local(V128T);
    f.get(2).splat().set(g); f.get(2).splat(4).set(o);
    f.get(3).if_();
    runLoop(f, 1, [0], () => { f.get(0).vld().get(g).fmul().get(o).fadd().set(x); emitGelu(f, x, z, t, e, x); f.get(0).get(x).vst(); });
    f.else_();
    runLoop(f, 1, [0], () => { f.get(0).get(0).vld().get(g).fmul().get(o).fadd().vst(); });
    f.end();
    fns.push(f);
  }
  { // softmax(p, n, rows, stride): each row x = exp(x - max) / sum
    const f = new Asm(4), q = f.local(I32T), cnt = f.local(I32T), m = f.local(V128T), x = f.local(V128T), t = f.local(V128T), s = f.local(V128T);
    f.get(2).if_(); f.loop();
    f.get(0).set(q).get(1).set(cnt).f32(-Infinity).v(0x13).set(m);
    runLoop(f, cnt, [q], () => { f.get(q).vld().get(m).fmax().set(m); });
    f.get(m).lane(0).get(m).lane(1).op(0x97).get(m).lane(2).get(m).lane(3).op(0x97).op(0x97).v(0x13).set(m);
    f.get(0).set(q).get(1).set(cnt).vzero().set(s);
    runLoop(f, cnt, [q], () => { f.get(q).vld().get(m).fsub().set(x); emitExp(f, x, t, x); f.get(q).get(x).vst(); f.get(s).get(x).fadd().set(s); });
    f.f32(1).get(s).lane(0).get(s).lane(1).op(0x92).get(s).lane(2).get(s).lane(3).op(0x92).op(0x92).op(0x95).v(0x13).set(s);
    f.get(0).set(q).get(1).set(cnt);
    runLoop(f, cnt, [q], () => { f.get(q).get(q).vld().get(s).fmul().vst(); });
    f.get(0).get(3).add().set(0);
    f.get(2).i32(1).sub().tee(2).brif(0);
    f.end(); f.end();
    fns.push(f);
  }
  return fns;
}
let FUSED = null;
function wasmKernels(mem) {
  if (typeof WebAssembly !== 'object') return null;
  try {
    if (FUSED === null) FUSED = WebAssembly.validate(wasmModule([gemmCode(true)]));
    const e = new WebAssembly.Instance(new WebAssembly.Module(wasmModule([gemmCode(FUSED), ...kernelCode()])), { e: { m: mem } }).exports;
    return { gemm: e.f0, gelu: e.f1, glu: e.f2, gluadd: e.f3, sums: e.f4, affine: e.f5, softmax: e.f6, fused: FUSED };
  } catch (err) { if (typeof process === 'object' && process.env && process.env.DM_DEBUG) console.error(err); return null; }
}

// ---------- resampling (windowed sinc, Blackman, 32 taps a side, kernel table in 1024 phases) ----------
const RS_TABS = new Map(), RW = 32, RT = 64, RP = 1024;
function rsTab(from, to) {
  const tk = from + '>' + to;
  let tab = RS_TABS.get(tk);
  if (tab) return tab;
  const fc = Math.min(1, to / from) * 0.94;
  tab = new Float32Array((RP + 1) * RT);
  for (let ph = 0; ph <= RP; ph++) {
    let sum = 0;
    for (let j = 0; j < RT; j++) {
      const d = ph / RP + (RW - 1 - j), a = Math.PI * d * fc, sinc = Math.abs(d) < 1e-9 ? 1 : Math.sin(a) / a;
      const w = Math.abs(d) >= RW ? 0 : 0.42 + 0.5 * Math.cos(Math.PI * d / RW) + 0.08 * Math.cos(2 * Math.PI * d / RW);
      tab[ph * RT + j] = sinc * w; sum += sinc * w;
    }
    for (let j = 0; j < RT; j++) tab[ph * RT + j] /= sum; // unity gain at DC
  }
  RS_TABS.set(tk, tab);
  return tab;
}
export function dmResample(x, from, to) {
  if (from === to) return x;
  const s = new DmStream(from, to), a = s.push(x), b = s.end(), y = new Float32Array(a.length + b.length);
  y.set(a); y.set(b, a.length);
  return y;
}
// The same, fed in pieces: push(x) returns the output samples whose input is complete, end() the rest
// (end() + all pushes = Math.round(input length * to / from) samples, input outside the song = 0).
export class DmStream {
  constructor(from, to) { this.from = from; this.to = to; this.step = from / to; this.tab = from === to ? null : rsTab(from, to); this.buf = new Float32Array(0); this.b0 = 0; this.nin = 0; this.i = 0; }
  push(x, last = false) {
    if (!this.tab) return Float32Array.from(x);
    if (x.length) { const nb = new Float32Array(this.buf.length + x.length); nb.set(this.buf); nb.set(x, this.buf.length); this.buf = nb; this.nin += x.length; }
    const step = this.step, tab = this.tab, buf = this.buf, b0 = this.b0, nin = this.nin;
    const iEnd = last ? Math.max(1, Math.round(nin * this.to / this.from)) : Math.max(this.i, Math.ceil((nin - RW) / step));
    const y = new Float32Array(Math.max(0, iEnd - this.i));
    let i = this.i, o = 0;
    for (; i < iEnd; i++, o++) {
      const t = i * step, c = Math.floor(t);
      if (!last && c + RW >= nin) break;
      const ph = Math.round((t - c) * RP) * RT, k0 = c - RW + 1 - b0;
      let s = 0;
      if (k0 >= 0 && k0 + RT <= buf.length) for (let j = 0; j < RT; j++) s += buf[k0 + j] * tab[ph + j];
      else for (let j = 0; j < RT; j++) { const k = k0 + j; if (k >= 0 && k < buf.length) s += buf[k] * tab[ph + j]; }
      y[o] = s;
    }
    this.i = i;
    const keep = Math.floor(i * step) - RW + 1 - b0;
    if (keep > 0) { this.buf = buf.slice(Math.min(keep, buf.length)); this.b0 += Math.min(keep, buf.length); }
    return o === y.length ? y : y.slice(0, o);
  }
  end() { return this.push(new Float32Array(0), true); }
}
