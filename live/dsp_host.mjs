// ===================== Vitrium – DSP host for the sound engine =====================
// Runs exactly the same DSP code as the browser version (it is read out of Vitrium.html), so the
// sound is identical. The browser uses ConvolverNode for the cabinet IR; Node has none, so this file
// adds a zero-latency partitioned convolver (direct FIR head + two FFT stages, Gardner-style).

export function extractWorkletSource(html) {
  const m = /<script type="text\/plain" id="worklet-src">([\s\S]*?)<\/script>/.exec(html);
  if (!m) throw new Error('Vitrium.html: the sound code (worklet-src) was not found.');
  return m[1];
}

// Evaluates the worklet code inside a function scope (fast in V8, unlike a vm context) and returns
// the registered AudioWorkletProcessor classes.
export function loadProcessors(src, fs) {
  const registry = {};
  class AudioWorkletProcessorShim { constructor() { this.port = { postMessage() {}, onmessage: null }; } }
  const factory = new Function('sampleRate', 'AudioWorkletProcessor', 'registerProcessor', '"use strict";\n' + src);
  factory(fs, AudioWorkletProcessorShim, (name, cls) => { registry[name] = cls; });
  if (!registry['gitamp-amp'] || !registry['gitamp-fx']) throw new Error('The sound code lacks the gitamp-amp / gitamp-fx processors.');
  return registry;
}

// ---------------- FFT (radix-2, complex, in place) ----------------
export class FFT {
  constructor(n) {
    this.n = n;
    const bits = Math.round(Math.log2(n));
    if (1 << bits !== n) throw new Error('FFT size must be a power of two');
    this.rev = new Uint32Array(n);
    for (let i = 0; i < n; i++) { let r = 0; for (let b = 0; b < bits; b++) r |= ((i >> b) & 1) << (bits - 1 - b); this.rev[i] = r; }
    this.cos = new Float64Array(n >> 1); this.sin = new Float64Array(n >> 1);
    for (let i = 0; i < n >> 1; i++) { this.cos[i] = Math.cos(2 * Math.PI * i / n); this.sin[i] = Math.sin(2 * Math.PI * i / n); }
  }
  // forward: X[k] = sum x[t] e^{-j2pi kt/n}; inverse without 1/n scaling
  run(re, im, inverse) {
    const n = this.n, rev = this.rev, cs = this.cos, sn = this.sin;
    for (let i = 0; i < n; i++) {
      const j = rev[i];
      if (j > i) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; }
    }
    const sg = inverse ? 1 : -1;
    for (let size = 2; size <= n; size <<= 1) {
      const half = size >> 1, step = n / size;
      for (let i = 0; i < n; i += size) {
        for (let k = 0, t = 0; k < half; k++, t += step) {
          const c = cs[t], s = sg * sn[t], a = i + k, b = a + half;
          const xr = re[b] * c - im[b] * s, xi = re[b] * s + im[b] * c;
          re[b] = re[a] - xr; im[b] = im[a] - xi;
          re[a] += xr; im[a] += xi;
        }
      }
    }
  }
}

// ---------------- zero-latency partitioned convolver ----------------
// IR taps [0, 64) are done directly in the time domain; the rest in three FFT stages
// (64-sample blocks for taps 64..511, 256-sample blocks for 512..4095, 2048-sample blocks after that).
// A stage with block B that starts at tap offset >= B adds no delay: its block is complete exactly when
// its first output sample is due, so the whole convolver has zero latency for any host block size.
// Stages that start later than their block size have spare time ("slack"); their work is spread over
// that time in small chunks, so no single audio block gets a big spike (matters for the room mic IR).
const P0 = 64, CH = 32;
const STAGE_DEFS = [[64, 64, 512], [256, 512, 4096], [2048, 4096, Infinity]]; // [block, first tap, end tap]
const RSIZE = 8192, RMASK = RSIZE - 1; // output accumulator ring (> largest tap offset + 1)

class Stage {
  constructor(B, off, end, maxTaps) {
    this.B = B; this.N = 2 * B; this.off = off; this.end = end; this.slack = off - B;
    this.Kmax = Math.max(1, Math.ceil(Math.max(0, Math.min(maxTaps, end) - off) / B));
    this.fft = new FFT(this.N);
    this.fifo = new Float64Array(B); this.fp = 0;
    this.win = new Float64Array(this.N);
    this.fdlRe = []; this.fdlIm = [];
    for (let k = 0; k < this.Kmax; k++) { this.fdlRe.push(new Float64Array(this.N)); this.fdlIm.push(new Float64Array(this.N)); }
    this.pos = 0;
    this.yr = new Float64Array(this.N); this.yi = new Float64Array(this.N);
    this.job = null; this.cd = CH;
  }
  reset() {
    this.fifo.fill(0); this.fp = 0; this.win.fill(0); this.pos = 0; this.job = null; this.cd = CH;
    for (let k = 0; k < this.Kmax; k++) { this.fdlRe[k].fill(0); this.fdlIm[k].fill(0); }
  }
  // spectra of the IR segment [off, end), each partition scaled by 1/N (so the inverse FFT needs no scaling)
  * partitions(h, out) {
    const B = this.B, N = this.N, stop = Math.min(h.length, this.end);
    const K = Math.min(this.Kmax, Math.max(0, Math.ceil((stop - this.off) / B)));
    out.K = 0;
    for (let k = 0; k < K; k++) {
      const re = new Float64Array(N), im = new Float64Array(N), s = this.off + k * B;
      for (let j = 0; j < B && s + j < stop; j++) re[j] = h[s + j] / N;
      this.fft.run(re, im, false);
      out.re.push(re); out.im.push(im); out.K = k + 1;
      yield;
    }
  }
  // y += sum over partitions k0..k1-1 of X(block pos-k) * H_k (bins 0..N/2 only, the input is real)
  mac(part, k0, k1, pos, yr, yi) {
    const half = this.N >> 1, Kmax = this.Kmax;
    let p = pos - k0; if (p < 0) p += Kmax;
    for (let k = k0; k < k1; k++) {
      const Hr = part.re[k], Hi = part.im[k], Xr = this.fdlRe[p], Xi = this.fdlIm[p];
      for (let b = 0; b <= half; b++) {
        const xr = Xr[b], xi = Xi[b], hr = Hr[b], hi = Hi[b];
        yr[b] += xr * hr - xi * hi;
        yi[b] += xr * hi + xi * hr;
      }
      p = p === 0 ? Kmax - 1 : p - 1;
    }
  }
  // inverse FFT of a half spectrum and overlap-save: add the valid last B samples to the output ring
  emit(yr, yi, acc, tDone) {
    const B = this.B, N = this.N;
    for (let b = (N >> 1) + 1; b < N; b++) { yr[b] = yr[N - b]; yi[b] = -yi[N - b]; }
    this.fft.run(yr, yi, true);
    const start = tDone + 1 - B + this.off;
    for (let i = 0; i < B; i++) acc[(start + i) & RMASK] += yr[B + i];
  }
}

export class Convolver {
  constructor(fs, maxSeconds) {
    this.fs = fs;
    this.maxTaps = Math.ceil(fs * maxSeconds);
    this.stages = STAGE_DEFS.map(([B, off, end]) => new Stage(B, off, end, this.maxTaps));
    this.dh = new Float64Array(2 * P0); this.di = 0;
    this.t = 0; // samples processed
    this.sets = []; // active IRs (more than one only while cross-fading)
    this.fadeStep = 1 / Math.max(1, Math.round(0.04 * fs));
    this.pendingJob = 0;
  }
  get hasIR() { return this.sets.some((s) => s.gT > 0 || s.warm > 0); }
  reset() {
    for (const st of this.stages) st.reset();
    this.dh.fill(0); this.di = 0;
    for (const s of this.sets) s.acc.fill(0);
  }
  // Prepares the IR in small slices (so the audio callback is never blocked for long), lets it run
  // silently until its FFT stages hold the full input history ("warm-up", 64..4096 samples), then
  // cross-fades to it over 40 ms. h = null fades the current IR out.
  setIR(h, onReady) {
    const job = ++this.pendingJob;
    if (!h || !h.length) {
      for (let i = this.sets.length - 1; i >= 0; i--) { if (this.sets[i].warm > 0) this.sets.splice(i, 1); else this.sets[i].gT = 0; }
      if (onReady) onReady();
      return;
    }
    if (h.length > this.maxTaps) h = h.subarray(0, this.maxTaps);
    const set = { len: h.length, h0: new Float64Array(P0), acc: new Float64Array(RSIZE), g: 0, gT: 0, warm: 0,
      parts: this.stages.map(() => ({ K: 0, re: [], im: [] })), yr: this.stages.map((st) => new Float64Array(st.N)), yi: this.stages.map((st) => new Float64Array(st.N)) };
    for (let i = 0; i < P0 && i < h.length; i++) set.h0[i] = h[i];
    const gens = this.stages.map((st, s) => st.partitions(h, set.parts[s]));
    const step = () => {
      if (job !== this.pendingJob) return; // a newer IR arrived
      const t0 = performance.now();
      while (gens.length) {
        if (gens[0].next().done) gens.shift();
        if (performance.now() - t0 > 0.6) { setImmediate(step); return; }
      }
      // an older IR that is still warming up was never heard: replace it
      for (let i = this.sets.length - 1; i >= 0; i--) if (this.sets[i].warm > 0) this.sets.splice(i, 1);
      if (!this.sets.some((s) => s.g > 0 || s.gT > 0)) { this.sets.length = 0; set.g = 1; set.gT = 1; } // first IR: nothing to fade from
      else set.warm = Math.max(1, ...this.stages.map((st, s) => (set.parts[s].K ? st.off : 0)));
      // join stage jobs that are already running (catch up on the partitions they have done)
      this.stages.forEach((st, s) => {
        const jb = st.job, part = set.parts[s];
        if (!jb) return;
        set.yr[s].fill(0); set.yi[s].fill(0);
        if (part.K && jb.k > 0) st.mac(part, 0, Math.min(jb.k, part.K), jb.pos, set.yr[s], set.yi[s]);
        jb.sets.push(set);
        if (part.K > jb.K) { jb.K = part.K; jb.per = Math.max(1, Math.ceil(jb.K / Math.max(1, (st.B / CH) - 1))); }
      });
      this.sets.push(set);
      if (onReady) onReady();
    };
    step();
  }
  setIRSync(h) { // for tests
    let done = false;
    const save = globalThis.setImmediate;
    globalThis.setImmediate = (f) => f();
    try { this.setIR(h, () => { done = true; }); } finally { globalThis.setImmediate = save; }
    return done;
  }

  // the stage's input block just filled up (its last sample is time t)
  _complete(st, s, t) {
    if (st.job) this._finish(st, s);
    const B = st.B, N = st.N, win = st.win, sets = this.sets;
    win.copyWithin(0, B, N);
    win.set(st.fifo, B);
    st.fp = 0;
    st.pos = st.pos + 1 === st.Kmax ? 0 : st.pos + 1;
    let K = 0;
    for (let i = 0; i < sets.length; i++) if (sets[i].parts[s].K > K) K = sets[i].parts[s].K;
    const Xr = st.fdlRe[st.pos], Xi = st.fdlIm[st.pos];
    if (!K) { Xr.fill(0); Xi.fill(0); return; } // no IR reaches this far: skip the FFT
    Xr.set(win); Xi.fill(0);
    st.fft.run(Xr, Xi, false);
    if (st.slack === 0) { // due right away
      const yr = st.yr, yi = st.yi;
      for (let i = 0; i < sets.length; i++) {
        const set = sets[i], part = set.parts[s];
        if (!part.K) continue;
        yr.fill(0); yi.fill(0);
        st.mac(part, 0, part.K, st.pos, yr, yi);
        st.emit(yr, yi, set.acc, t);
      }
      return;
    }
    // spread over the next B samples (finished at the latest when the next block completes)
    const job = { t, pos: st.pos, k: 0, K, sets: sets.slice(), per: Math.max(1, Math.ceil(K / Math.max(1, (B / CH) - 1))) };
    for (const set of job.sets) { set.yr[s].fill(0); set.yi[s].fill(0); }
    st.job = job; st.cd = CH;
  }
  _work(st, s) {
    const job = st.job, k1 = Math.min(job.K, job.k + job.per);
    for (const set of job.sets) { const part = set.parts[s]; if (job.k < part.K) st.mac(part, job.k, Math.min(k1, part.K), job.pos, set.yr[s], set.yi[s]); }
    job.k = k1;
    if (job.k >= job.K) this._finish(st, s);
  }
  _finish(st, s) {
    const job = st.job;
    st.job = null;
    for (const set of job.sets) {
      const part = set.parts[s];
      if (!part.K) continue;
      if (job.k < part.K) st.mac(part, job.k, part.K, job.pos, set.yr[s], set.yi[s]);
      st.emit(set.yr[s], set.yi[s], set.acc, job.t);
    }
  }

  // y[i] = (x * h)[i] for i < n; adds nothing if no IR is set
  process(x, y, n) {
    const sets = this.sets, stages = this.stages, ns = stages.length, dh = this.dh, fstep = this.fadeStep;
    let di = this.di, t = this.t;
    for (let i = 0; i < n; i++) {
      const v = x[i];
      dh[di] = v; dh[di + P0] = v;
      for (let s = 0; s < ns; s++) {
        const st = stages[s];
        st.fifo[st.fp++] = v;
        if (st.fp === st.B) this._complete(st, s, t);
        else if (st.job !== null && --st.cd === 0) { st.cd = CH; this._work(st, s); }
      }
      const ri = t & RMASK, base = di + P0;
      let out = 0;
      for (let s = 0; s < sets.length; s++) {
        const set = sets[s], acc = set.acc, h0 = set.h0;
        let sum = acc[ri]; acc[ri] = 0;
        for (let m = 0; m < P0; m++) sum += h0[m] * dh[base - m];
        if (set.g !== set.gT) set.g = set.g < set.gT ? Math.min(set.gT, set.g + fstep) : Math.max(set.gT, set.g - fstep);
        out += sum * set.g;
      }
      y[i] = out;
      di = (di + 1) & (P0 - 1);
      t++;
    }
    this.di = di; this.t = t;
    for (let s = 0; s < sets.length; s++) {
      const set = sets[s];
      if (set.warm > 0 && (set.warm -= n) <= 0) { // history complete: cross-fade to this IR
        set.warm = 0; set.gT = 1;
        for (const o of sets) if (o !== set) o.gT = 0;
        while (sets.length > 2) { let lo = -1; for (let i = 0; i < sets.length; i++) if (sets[i] !== set && (lo < 0 || sets[i].g < sets[lo].g)) lo = i; sets.splice(lo, 1); }
        break;
      }
    }
    for (let s = sets.length - 1; s >= 0; s--) if (sets[s].g === 0 && sets[s].gT === 0 && !sets[s].warm) sets.splice(s, 1);
  }
}

// ---------------- the whole signal chain ----------------
// input (interleaved) -> channel select -> amp worklet -> cabinet (sim IR / user IR / direct) -> fx worklet -> output
export class LiveChain {
  constructor(src, fs) {
    this.fs = fs;
    const reg = loadProcessors(src, fs);
    this.amp = new reg['gitamp-amp']({ processorOptions: {} });
    this.fx = new reg['gitamp-fx']({ processorOptions: {} });
    this.player = reg['gitamp-player'] ? new reg['gitamp-player']({ processorOptions: {} }).pl : null; // practice player (song after the amp)
    this.pL = new Float32Array(0); this.pR = new Float32Array(0);
    this.onMeter = null;
    this.amp.port.postMessage = (m) => { if (this.onMeter) this.onMeter('amp', m); };
    this.plPk = 0; // the practice player's peak since the last meter: the Output meter shows the song too (it is mixed after the FX)
    this.fx.port.postMessage = (m) => {
      if (m && m.type === 'meter' && this.plPk) { if (this.plPk > m.pkL) m.pkL = this.plPk; if (this.plPk > m.pkR) m.pkR = this.plPk; this.plPk = 0; }
      if (this.onMeter) this.onMeter('fx', m);
    };
    this.sim = new Convolver(fs, 2.3);
    this.user = new Convolver(fs, 1.1);
    this.k = 1 - Math.exp(-1 / (0.01 * fs)); // like setTargetAtTime(…, 0.01)
    this.gl = 1; this.gr = 0; this.glT = 1; this.grT = 0;
    this.gS = 0; this.gU = 0; this.gD = 0; this.gST = 0; this.gUT = 0; this.gDT = 0;
    this.simOn = false; this.userOn = false;
    this.p = null; this.hasUser = false;
    this.tun = new Float32Array(32768); this.tp = 0; // the tuner's input history (all strings at once needs ~0.7 s)
    this.n = 0;
  }
  ensure(n) {
    if (this.n >= n) return;
    this.n = n;
    this.x = new Float32Array(n); this.a = new Float32Array(n); this.c = new Float32Array(n);
    this.cs = new Float32Array(n); this.cu = new Float32Array(n);
    this.L = new Float32Array(n); this.R = new Float32Array(n);
    this.views = {};
  }
  _views(n) { // processors read the block length from the arrays, so hand them exact-size views
    let v = this.views[n];
    if (!v) {
      v = this.views[n] = {
        ampIn: [[this.x.subarray(0, n)]], ampOut: [[this.a.subarray(0, n)]],
        fxIn: [[this.c.subarray(0, n)]], fxOut: [[this.L.subarray(0, n), this.R.subarray(0, n)]],
      };
    }
    return v;
  }
  setParams(p) {
    this.p = p;
    this.amp.port.onmessage({ data: { type: 'params', params: p } });
    this.fx.port.onmessage({ data: { type: 'params', params: p } });
    const ch = p.io && p.io.channel;
    [this.glT, this.grT] = ch === 'R' ? [0, 1] : ch === 'LR' ? [0.5, 0.5] : [1, 0];
    this.route();
  }
  route() {
    const cab = (this.p && this.p.cab) || {};
    const mode = cab.mode || 'sim', hasU = this.hasUser, hasS = this.sim.hasIR;
    const lvl = typeof cab.irLevel === 'number' && isFinite(cab.irLevel) ? Math.max(-18, Math.min(18, cab.irLevel)) : 0;
    this.gDT = mode === 'off' || (mode === 'ir' && !hasU) ? 1 : 0;
    this.gUT = mode === 'ir' && hasU ? Math.pow(10, lvl / 20) : 0;
    this.gST = mode === 'sim' && hasS ? 1 : 0;
  }
  setSimIR(h, onReady) { this.sim.setIR(h, () => { this.route(); if (onReady) onReady(); }); }
  setUserIR(h, onReady) { this.hasUser = !!(h && h.length); this.user.setIR(h, () => { this.route(); if (onReady) onReady(); }); }
  // the practice player's song and controls, shared with the engine's main thread: { ctl, L, R, D } (SharedArrayBuffers) or null
  setPlayer(sh) { if (this.player) this.player.setSong(sh ? new Float32Array(sh.L) : null, sh ? new Float32Array(sh.R) : null, sh ? new Float32Array(sh.D) : null, sh ? new Float64Array(sh.ctl) : null); }
  mixPlayer(out, n, outCh) { // adds the song to the interleaved output (first two channels)
    const p = this.player; if (!p || !p.len) return;
    if (this.pL.length < n) { this.pL = new Float32Array(n); this.pR = new Float32Array(n); }
    const L = this.pL, R = this.pR; L.fill(0, 0, n); R.fill(0, 0, n);
    p.mix(L, R, n);
    if (!p.running) return;
    let pk = this.plPk;
    for (let i = 0; i < n; i++) { const l = L[i], r = R[i]; out[i * outCh] += l; if (outCh > 1) out[i * outCh + 1] += r; const a = Math.max(l < 0 ? -l : l, r < 0 ? -r : r); if (a > pk) pk = a; }
    this.plPk = pk;
  }
  // own amp capture (reamp): the capture signal goes out of the sound card into the user's amp and the amp's answer is
  // recorded at the same sample index, so the two line up with a fixed delay (the round trip). sh = { ctl, x, y }
  // SharedArrayBuffers or null. ctl: Int32 [0 state, 1 pos, 2 len (recording, signal + tail), 3 input channel, 4 loop a,
  // 5 loop b, 6 clipped samples, 7 signal length], Float32 from byte 32 [0 gain, 1 input peak, 2 output peak].
  // state 0 = off (normal sound), 1 = recording, 2 = done, 3 = level check (loops a..b, records nothing), 4 = aborted.
  setReamp(sh) { this.rp = sh ? { I: new Int32Array(sh.ctl, 0, 8), F: new Float32Array(sh.ctl, 32, 8), x: new Float32Array(sh.x), y: new Float32Array(sh.y) } : null; }
  reamp(input, inCh, out, outCh, n) { // last thing in the audio callback: replaces the whole output while a capture is on
    const r = this.rp; if (!r) return;
    const I = r.I, st = I[0]; if (st === 0) return;
    const x = r.x, y = r.y, g = r.F[0], sel = Math.max(0, Math.min(I[3], inCh - 1)), xl = Math.min(I[7], x.length), len = Math.min(I[2], y.length);
    let pos = I[1], pk = r.F[1], po = r.F[2], clip = I[6];
    for (let k = 0; k < n; k++) {
      let s = 0;
      if (st === 1) { if (pos < len) { s = pos < xl ? g * x[pos] : 0; y[pos] = inCh > 0 ? input[k * inCh + sel] : 0; } pos++; }
      else if (st === 3) { if (pos < I[4] || pos >= I[5] || pos >= xl) pos = I[4]; s = g * x[pos++]; }
      if (st === 1 || st === 3) {
        const v = inCh > 0 ? input[k * inCh + sel] : 0, a = v < 0 ? -v : v; if (a > pk) pk = a; if (a >= 0.999) clip++;
        const ao = s < 0 ? -s : s; if (ao > po) po = ao;
      }
      const o = k * outCh; out[o] = s; if (outCh > 1) out[o + 1] = s; for (let c = 2; c < outCh; c++) out[o + c] = 0; // muted when done / aborted
    }
    I[1] = pos; r.F[1] = pk; r.F[2] = po; I[6] = clip;
    if (st === 1 && pos >= len) I[0] = 2;
  }
  setNam(model) { this.amp.port.onmessage({ data: { type: 'nam', model: model || null } }); } // a NAM capture for amp 'nam'
  tunerSamples(out) { // the newest out.length (≤ 32768) input samples, oldest first
    const N = this.tun.length, n = Math.min(out.length, N), s = this.tp + N - n;
    for (let i = 0; i < n; i++) out[i] = this.tun[(s + i) & (N - 1)];
    return out;
  }
  // input: interleaved Float32Array (n * inCh), output: interleaved Float32Array (n * outCh)
  process(input, inCh, output, outCh, n) {
    this.ensure(n);
    const x = this.x, a = this.a, c = this.c, cs = this.cs, cu = this.cu, L = this.L, R = this.R, k = this.k;
    const tun = this.tun, tm = tun.length - 1;
    let gl = this.gl, gr = this.gr, tp = this.tp;
    for (let i = 0; i < n; i++) {
      gl += k * (this.glT - gl); gr += k * (this.grT - gr);
      const v = inCh > 1 ? gl * input[i * inCh] + gr * input[i * inCh + 1] : (inCh === 1 ? gl * input[i] : 0);
      x[i] = v; tun[tp] = v; tp = (tp + 1) & tm;
    }
    this.gl = gl; this.gr = gr; this.tp = tp;
    const v = this._views(n);
    this.amp.process(v.ampIn, v.ampOut);
    // cabinet: run a convolver only while it is (or is becoming) audible; restart it clean when it comes back
    const simOn = this.gST > 0 || this.gS > 1e-5, userOn = this.gUT > 0 || this.gU > 1e-5;
    if (simOn) { if (!this.simOn) this.sim.reset(); this.sim.process(a, cs, n); }
    if (userOn) { if (!this.userOn) this.user.reset(); this.user.process(a, cu, n); }
    this.simOn = simOn; this.userOn = userOn;
    let gS = this.gS, gU = this.gU, gD = this.gD;
    for (let i = 0; i < n; i++) {
      gS += k * (this.gST - gS); gU += k * (this.gUT - gU); gD += k * (this.gDT - gD);
      c[i] = (simOn ? gS * cs[i] : 0) + (userOn ? gU * cu[i] : 0) + gD * a[i];
    }
    this.gS = gS < 1e-6 && this.gST === 0 ? 0 : gS; this.gU = gU < 1e-6 && this.gUT === 0 ? 0 : gU; this.gD = gD;
    this.fx.process(v.fxIn, v.fxOut);
    if (outCh === 2) for (let i = 0; i < n; i++) { output[2 * i] = L[i]; output[2 * i + 1] = R[i]; }
    else if (outCh === 1) for (let i = 0; i < n; i++) output[i] = 0.5 * (L[i] + R[i]);
    else for (let i = 0; i < n; i++) { const o = i * outCh; output[o] = L[i]; output[o + 1] = R[i]; for (let ch = 2; ch < outCh; ch++) output[o + ch] = 0; }
  }
}
