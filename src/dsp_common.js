// ===================== DSP building blocks (shared) =====================
'use strict';
const TAU = 2 * Math.PI;
const db2g = (db) => Math.pow(10, db / 20);
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const lerp = (a, b, t) => a + (b - a) * t;
const expMap = (lo, hi, t) => lo * Math.pow(hi / lo, t);
const num = (v, d) => (typeof v === 'number' && isFinite(v) ? v : d);
const nextPow2 = (n) => { let p = 1; while (p < n) p <<= 1; return p; };
const knob5 = (v) => (clamp(num(v, 5), 0, 10) - 5) / 5; // 0..10 -> -1..1
// rational tanh approximation (max error ~2%, exact limits); used for soft limiting only
const fastTanh = (x) => (x >= 3 ? 1 : x <= -3 ? -1 : x * (27 + x * x) / (27 + 9 * x * x));
const knob01 = (v, d) => clamp(num(v, d === undefined ? 5 : d), 0, 10) / 10;

// RBJ "Audio EQ Cookbook" biquad, transposed direct form II
class Biquad {
  constructor() { this.b0 = 1; this.b1 = 0; this.b2 = 0; this.a1 = 0; this.a2 = 0; this.z1 = 0; this.z2 = 0; }
  reset() { this.z1 = 0; this.z2 = 0; }
  set(type, fs, f0, Q, gainDb) {
    f0 = clamp(f0, 5, fs * 0.45);
    const w0 = TAU * f0 / fs, cw = Math.cos(w0), sw = Math.sin(w0);
    const alpha = sw / (2 * Q);
    const A = Math.pow(10, (gainDb || 0) / 40);
    let b0, b1, b2, a0, a1, a2;
    if (type === 'lp') { b0 = (1 - cw) / 2; b1 = 1 - cw; b2 = b0; a0 = 1 + alpha; a1 = -2 * cw; a2 = 1 - alpha; }
    else if (type === 'hp') { b0 = (1 + cw) / 2; b1 = -(1 + cw); b2 = b0; a0 = 1 + alpha; a1 = -2 * cw; a2 = 1 - alpha; }
    else if (type === 'peak') { b0 = 1 + alpha * A; b1 = -2 * cw; b2 = 1 - alpha * A; a0 = 1 + alpha / A; a1 = -2 * cw; a2 = 1 - alpha / A; }
    else if (type === 'low') {
      const s = 2 * Math.sqrt(A) * alpha;
      b0 = A * ((A + 1) - (A - 1) * cw + s); b1 = 2 * A * ((A - 1) - (A + 1) * cw); b2 = A * ((A + 1) - (A - 1) * cw - s);
      a0 = (A + 1) + (A - 1) * cw + s; a1 = -2 * ((A - 1) + (A + 1) * cw); a2 = (A + 1) + (A - 1) * cw - s;
    } else if (type === 'high') {
      const s = 2 * Math.sqrt(A) * alpha;
      b0 = A * ((A + 1) + (A - 1) * cw + s); b1 = -2 * A * ((A - 1) + (A + 1) * cw); b2 = A * ((A + 1) + (A - 1) * cw - s);
      a0 = (A + 1) - (A - 1) * cw + s; a1 = 2 * ((A - 1) - (A + 1) * cw); a2 = (A + 1) - (A - 1) * cw - s;
    } else { b0 = 1; b1 = 0; b2 = 0; a0 = 1; a1 = 0; a2 = 0; }
    this.b0 = b0 / a0; this.b1 = b1 / a0; this.b2 = b2 / a0; this.a1 = a1 / a0; this.a2 = a2 / a0;
  }
  run(x) {
    const y = this.b0 * x + this.z1;
    this.z1 = this.b1 * x - this.a1 * y + this.z2;
    this.z2 = this.b2 * x - this.a2 * y;
    return y;
  }
}

// one-pole lowpass; hp() = input minus lowpass (first-order highpass)
// Noise reducer for noisy inputs (a laptop microphone jack, long cables): the input is split into three bands
// (lows / mids / highs, Linkwitz-Riley crossovers like in a speaker, so the bands stay in phase and add back up
// flat) and each band is turned down only while it sits near its own noise floor. The floor is learned all the
// time (it follows quiet moments down fast and creeps up 2 dB/s), so a note opens the bands it really has while the
// hiss in the others stays down - also while playing, which a gate cannot do. No latency (plain IIR filters).
class NoiseReducer {
  constructor(fs) {
    const bq = (t, f) => { const q = new Biquad(); q.set(t, fs, f, Math.SQRT1_2); return q; };
    const F1 = 650, F2 = 3500;
    this.lo = [bq('lp', F1), bq('lp', F1)]; this.r = [bq('hp', F1), bq('hp', F1)];
    this.mid = [bq('lp', F2), bq('lp', F2)]; this.hi = [bq('hp', F2), bq('hp', F2)];
    this.apL = [bq('lp', F2), bq('lp', F2)]; this.apH = [bq('hp', F2), bq('hp', F2)]; // the lows get the same phase turn as the split above them
    this.all = [...this.lo, ...this.r, ...this.mid, ...this.hi, ...this.apL, ...this.apH];
    this.pw = new Float64Array(3); this.flo = new Float64Array(3).fill(1e-6); this.g = new Float64Array(3).fill(1);
    this.pA = 1 - Math.exp(-1 / (0.025 * fs));            // power envelope, ~25 ms
    this.fDown = 1 - Math.exp(-1 / (0.12 * fs));          // the floor follows quiet moments down quickly
    this.fUp = Math.pow(10, 2 / 10 / fs);                  // and creeps up 2 dB/s (power)
    this.gA = 1 - Math.exp(-1 / (0.0015 * fs)); this.gR = 1 - Math.exp(-1 / (0.07 * fs));
    this.depth = 1; this.on = false;
  }
  set(amount) { // 0 … 10 = off … up to 24 dB less noise
    const a = Math.max(0, Math.min(10, Number(amount) || 0));
    this.on = a > 0.05; this.depth = Math.pow(10, -2.4 * a / 20);
  }
  reset() { this.all.forEach((b) => b.reset()); this.pw.fill(0); this.flo.fill(1e-6); this.g.fill(1); }
  band(i, s) {
    const pw = this.pw[i] + this.pA * (s * s - this.pw[i]); this.pw[i] = pw;
    let f = this.flo[i] * this.fUp;
    if (pw < f) f += this.fDown * (pw - f);
    if (f < 1e-14) f = 1e-14;
    this.flo[i] = f;
    // power over the floor: below 6 dB the band is noise, above 15 dB it is playing
    const r = pw / f;
    const t = r <= 3.98 ? 0 : r >= 31.6 ? 1 : Math.log(r / 3.98) / 2.07;
    const target = t >= 1 ? 1 : Math.pow(this.depth, 1 - t);
    let g = this.g[i]; g += (target > g ? this.gA : this.gR) * (target - g); this.g[i] = g;
    return s * g;
  }
  run(x) {
    let lo = this.lo[1].run(this.lo[0].run(x));
    lo = this.apL[1].run(this.apL[0].run(lo)) + this.apH[1].run(this.apH[0].run(lo));
    const r = this.r[1].run(this.r[0].run(x));
    const mid = this.mid[1].run(this.mid[0].run(r)), hi = this.hi[1].run(this.hi[0].run(r));
    return this.band(0, lo) + this.band(1, mid) + this.band(2, hi);
  }
}

class OnePole {
  constructor() { this.a = 1; this.y = 0; }
  set(fc, fs) { this.a = 1 - Math.exp(-TAU * clamp(fc, 0.5, fs * 0.49) / fs); }
  lp(x) { this.y += this.a * (x - this.y); return this.y; }
  hp(x) { this.y += this.a * (x - this.y); return x - this.y; }
}

// ---- analog prototype -> digital (bilinear transform) ----
function polyMul(p, q) {
  const r = new Float64Array(p.length + q.length - 1);
  for (let i = 0; i < p.length; i++) for (let j = 0; j < q.length; j++) r[i + j] += p[i] * q[j];
  return r;
}
// bs, as: analog coefficients in ascending powers of s. Returns digital b, a (a[0] = 1) in powers of z^-1.
function bilinear(bs, as, fs) {
  const N = Math.max(bs.length, as.length) - 1;
  const K = 2 * fs;
  const B = new Float64Array(N + 1), A = new Float64Array(N + 1);
  for (let k = 0; k <= N; k++) {
    let p = new Float64Array([1]);
    for (let i = 0; i < k; i++) p = polyMul(p, [1, -1]);
    for (let i = 0; i < N - k; i++) p = polyMul(p, [1, 1]);
    const kk = Math.pow(K, k), bk = (bs[k] || 0) * kk, ak = (as[k] || 0) * kk;
    for (let i = 0; i <= N; i++) { B[i] += bk * p[i]; A[i] += ak * p[i]; }
  }
  const a0 = A[0];
  for (let i = 0; i <= N; i++) { B[i] /= a0; A[i] /= a0; }
  return { b: B, a: A };
}

// first-order IIR (TDF-II)
class IIR1 {
  constructor() { this.b0 = 1; this.b1 = 0; this.a1 = 0; this.z = 0; }
  setAnalog(bs, as, fs) {
    if (!(as[1] > 0) && !(bs[1] > 0)) { this.b0 = bs[0] / as[0]; this.b1 = 0; this.a1 = 0; return; } // pure gain
    const d = bilinear(bs, as, fs);
    this.b0 = d.b[0]; this.b1 = d.b[1]; this.a1 = d.a[1];
  }
  reset() { this.z = 0; }
  run(x) { const y = this.b0 * x + this.z; this.z = this.b1 * x - this.a1 * y; return y; }
}

// third-order IIR (TDF-II), used for the passive tone stack
class IIR3 {
  constructor() { this.b = new Float64Array([1, 0, 0, 0]); this.a = new Float64Array([1, 0, 0, 0]); this.z0 = 0; this.z1 = 0; this.z2 = 0; }
  setDigital(b, a) { for (let i = 0; i < 4; i++) { this.b[i] = b[i] || 0; this.a[i] = a[i] || 0; } }
  reset() { this.z0 = this.z1 = this.z2 = 0; }
  run(x) {
    const b = this.b, a = this.a;
    const y = b[0] * x + this.z0;
    this.z0 = b[1] * x - a[1] * y + this.z1;
    this.z1 = b[2] * x - a[2] * y + this.z2;
    this.z2 = b[3] * x - a[3] * y;
    return y;
  }
}

// Kaiser-windowed sinc lowpass, unity DC gain
function kaiserLowpass(taps, fc, beta) {
  const i0 = (x) => { let s = 1, t = 1; for (let k = 1; k < 60; k++) { t *= (x / (2 * k)) * (x / (2 * k)); s += t; if (t < 1e-14 * s) break; } return s; };
  const h = new Float64Array(taps), M = taps - 1, den = i0(beta);
  let sum = 0;
  for (let n = 0; n < taps; n++) {
    const m = n - M / 2;
    const sinc = m === 0 ? 2 * fc : Math.sin(TAU * fc * m) / (Math.PI * m);
    const r = 2 * n / M - 1;
    h[n] = sinc * i0(beta * Math.sqrt(Math.max(0, 1 - r * r))) / den;
    sum += h[n];
  }
  for (let n = 0; n < taps; n++) h[n] /= sum;
  return h;
}

// polyphase FIR up/down sampler (factor L) so distortion does not alias as much
class Oversampler {
  constructor(L, taps) {
    this.L = L; this.N = taps; this.K = taps / L;
    const h = kaiserLowpass(taps, 0.45 / L, 8);
    this.h = h;
    this.ph = [];
    for (let p = 0; p < L; p++) {
      const a = new Float64Array(this.K);
      for (let k = 0; k < this.K; k++) a[k] = h[k * L + p] * L;
      this.ph.push(a);
    }
    this.xh = new Float64Array(this.K);
    this.vh = new Float64Array(taps);
    this.out = new Float64Array(L);
  }
  up(x) {
    const xh = this.xh, K = this.K;
    for (let k = K - 1; k > 0; k--) xh[k] = xh[k - 1];
    xh[0] = x;
    for (let p = 0; p < this.L; p++) {
      const a = this.ph[p]; let s = 0;
      for (let k = 0; k < K; k++) s += a[k] * xh[k];
      this.out[p] = s;
    }
    return this.out;
  }
  down(buf) {
    const vh = this.vh, N = this.N, L = this.L, h = this.h;
    for (let k = N - 1; k >= L; k--) vh[k] = vh[k - L];
    for (let p = 0; p < L; p++) vh[L - 1 - p] = buf[p];
    let s = 0;
    for (let j = 0; j < N; j++) s += h[j] * vh[j];
    return s;
  }
  reset() { this.xh.fill(0); this.vh.fill(0); }
}

// circular delay line, power-of-two size
class Delay {
  constructor(size) { this.n = nextPow2(size); this.mask = this.n - 1; this.buf = new Float32Array(this.n); this.w = 0; }
  write(x) { this.buf[this.w] = x; this.w = (this.w + 1) & this.mask; }
  // d = samples behind the last written sample (fractional, linear interpolation)
  read(d) {
    const pos = this.w - 1 - d, i = Math.floor(pos), f = pos - i;
    const a = this.buf[i & this.mask], b = this.buf[(i + 1) & this.mask];
    return a + f * (b - a);
  }
  readInt(d) { return this.buf[(this.w - 1 - d) & this.mask]; }
}

// small dense linear solver (Gaussian elimination, partial pivoting); A is array of rows, modified in place
function solveLinear(A, b) {
  const n = b.length;
  for (let c = 0; c < n; c++) {
    let p = c, best = Math.abs(A[c][c]);
    for (let r = c + 1; r < n; r++) { const v = Math.abs(A[r][c]); if (v > best) { best = v; p = r; } }
    if (best === 0) return null;
    if (p !== c) { const t = A[p]; A[p] = A[c]; A[c] = t; const tb = b[p]; b[p] = b[c]; b[c] = tb; }
    const inv = 1 / A[c][c];
    for (let r = c + 1; r < n; r++) {
      const f = A[r][c] * inv;
      if (f === 0) continue;
      for (let k = c; k < n; k++) A[r][k] -= f * A[c][k];
      b[r] -= f * b[c];
    }
  }
  const x = new Float64Array(n);
  for (let r = n - 1; r >= 0; r--) {
    let s = b[r];
    for (let k = r + 1; k < n; k++) s -= A[r][k] * x[k];
    x[r] = s / A[r][r];
  }
  return x;
}

// ---------------- building blocks for the effects ----------------

// state-variable filter (topology-preserving transform): low-pass, band-pass and high-pass at once.
// The cutoff may change every sample (wah, auto filter) without zipper noise.
class SVF {
  constructor() { this.ic1 = 0; this.ic2 = 0; this.a1 = 1; this.a2 = 0; this.a3 = 0; this.k = 1; this.lp = 0; this.bp = 0; this.hp = 0; }
  set(fc, fs, q) {
    const g = Math.tan(Math.PI * clamp(fc, 10, fs * 0.45) / fs), k = 1 / Math.max(0.05, q);
    this.k = k; this.a1 = 1 / (1 + g * (g + k)); this.a2 = g * this.a1; this.a3 = g * this.a2;
  }
  reset() { this.ic1 = 0; this.ic2 = 0; }
  // returns the band-pass normalised to 0 dB at the centre frequency
  run(x) {
    const v3 = x - this.ic2;
    const v1 = this.a1 * this.ic1 + this.a2 * v3;
    const v2 = this.ic2 + this.a2 * this.ic1 + this.a3 * v3;
    this.ic1 = 2 * v1 - this.ic1; this.ic2 = 2 * v2 - this.ic2;
    this.lp = v2; this.bp = v1; this.hp = x - this.k * v1 - v2;
    return this.k * v1;
  }
}

// first-order all-pass: y = a·x + x[n-1] - a·y[n-1]
class Allpass1 {
  constructor(a) { this.a = a || 0; this.x1 = 0; this.y1 = 0; }
  reset() { this.x1 = 0; this.y1 = 0; }
  run(x) { const y = this.a * x + this.x1 - this.a * this.y1; this.x1 = x; this.y1 = y; return y; }
}

// delay-line pitch shifter: two read taps sweep through a short window and cross-fade (sin^2 windows
// add up to exactly 1), so any signal – also chords – is shifted by `ratio`. Like classic pitch pedals it
// leaves a little "grain"; a longer window is smoother for low notes, a shorter one tighter.
class PitchShifter {
  constructor(fs, winMs) {
    this.W = Math.max(64, Math.round((winMs || 46) * 0.001 * fs));
    this.n = nextPow2(this.W + 8); this.mask = this.n - 1;
    this.buf = new Float32Array(this.n); this.w = 0; this.ph = 0; this.ratio = 1;
  }
  reset() { this.buf.fill(0); this.ph = 0; }
  read(d) {
    const pos = this.w - d, i = Math.floor(pos), f = pos - i, b = this.buf, m = this.mask;
    const a = b[i & m]; return a + f * (b[(i + 1) & m] - a);
  }
  run(x) {
    this.buf[this.w] = x;
    let ph = this.ph + (1 - this.ratio) / this.W;
    ph -= Math.floor(ph);
    this.ph = ph;
    const ph2 = ph < 0.5 ? ph + 0.5 : ph - 0.5;
    const s1 = Math.sin(Math.PI * ph), s2 = Math.sin(Math.PI * ph2);
    const y = this.read(ph * this.W + 1) * s1 * s1 + this.read(ph2 * this.W + 1) * s2 * s2;
    this.w = (this.w + 1) & this.mask;
    return y;
  }
}

// Harmonizer: a real-time monophonic pitch tracker – YIN on a copy decimated to about 12 kHz, a new estimate every
// 6 ms over a 32 ms window – and the interval in a key. The harmony voice follows the played note along the scale
// (a third above C in C major is E, above D it is F), so it stays in key instead of moving by a fixed number of
// semitones. Notes outside the scale keep their offset from the scale note below them. Chords confuse it (one note).
const HARM_SCALES = [[0, 2, 4, 5, 7, 9, 11], [0, 2, 3, 5, 7, 8, 10]]; // major, natural minor
const HARM_STEPS = [0, 1, 1, 2, 2, 3, 4, 4, 5, 5, 6, 6, 7]; // the Interval knob (semitones) -> steps along the scale
const harmSteps = (iv) => { iv = Math.round(clamp(iv, -12, 12)); return (iv < 0 ? -1 : 1) * HARM_STEPS[Math.abs(iv)]; };
function harmonySemis(note, key, steps) { // key 0-11 = C-B major, 12-23 = C-B minor; the semitones to the harmony note
  const root = key % 12, sc = HARM_SCALES[key >= 12 ? 1 : 0], pc = (((Math.round(note) - root) % 12) + 12) % 12;
  let deg = 6; while (deg > 0 && sc[deg] > pc) deg--;
  const t = deg + steps, oct = Math.floor(t / 7);
  return sc[t - oct * 7] + 12 * oct - sc[deg];
}
class PitchTrack {
  constructor(fs) {
    this.D = Math.max(1, Math.round(fs / 12000)); const fd = this.fd = fs / this.D;
    const fc = Math.min(2500, fd * 0.4);
    this.l1 = new Biquad(); this.l2 = new Biquad(); this.l1.set('lp', fs, fc, 0.5412); this.l2.set('lp', fs, fc, 1.3066);
    this.W = Math.round(0.032 * fd); this.tMax = Math.floor(fd / 62); this.tMin = Math.max(2, Math.floor(fd / 1400));
    this.N = nextPow2(this.W + this.tMax + 2); this.buf = new Float32Array(this.N); this.lin = new Float32Array(this.W + this.tMax + 2);
    this.d = new Float32Array(this.tMax + 2); this.hop = Math.round(0.006 * fd);
    this.reset();
  }
  reset() { this.l1.reset(); this.l2.reset(); this.buf.fill(0); this.w = 0; this.c = 0; this.h = 0; this.f = 0; }
  run(x) { // feed one sample at the full rate; this.f = the latest estimate in Hz (0 = no clear note)
    const y = this.l2.run(this.l1.run(x));
    if (++this.c < this.D) return this.f;
    this.c = 0; this.buf[this.w] = y; this.w = (this.w + 1) & (this.N - 1);
    if (++this.h >= this.hop) { this.h = 0; this.f = this.estimate(); }
    return this.f;
  }
  estimate() {
    const W = this.W, tMax = this.tMax, L = W + tMax + 1, b = this.lin, d = this.d, m = this.N - 1;
    let e = 0;
    for (let i = 0; i < L; i++) { const v = this.buf[(this.w - L + i) & m]; b[i] = v; if (i < W) e += v * v; }
    if (e / W < 1e-6) return 0; // about -60 dBFS: silence
    let run = 0;
    for (let t = 1; t <= tMax + 1; t++) {
      let s = 0; for (let j = 0; j < W; j++) { const q = b[j] - b[j + t]; s += q * q; }
      run += s; d[t] = run > 0 ? s * t / run : 1;
    }
    for (let t = this.tMin; t <= tMax; t++) {
      if (d[t] < 0.2) {
        while (t < tMax && d[t + 1] < d[t]) t++;
        const a = d[t - 1], c = d[t + 1], den = a + c - 2 * d[t], sh = Math.abs(den) > 1e-9 ? clamp(0.5 * (a - c) / den, -1, 1) : 0;
        return this.fd / (t + sh);
      }
    }
    return 0;
  }
}

// "bass from guitar": an analog-style octave divider (like the classic octave pedals). Monophonic and with no
// added latency, so single-note bass lines stay tight. A steep low-pass isolates the note's fundamental, a
// comparator with hysteresis drives a flip-flop, and the flip-flop turns that filtered note upside down on every
// other cycle: the result sits one octave lower and keeps the note's envelope. The flips happen at zero
// crossings, so they do not click. Chords confuse it (one note at a time, like on a real bass).
class OctaveDivider {
  constructor(fs) {
    this.hp = new OnePole(); this.hp.set(45, fs);
    this.l1 = new Biquad(); this.l2 = new Biquad(); // 4th-order Butterworth low-pass at 110 Hz
    this.l1.set('lp', fs, 110, 0.5412); this.l2.set('lp', fs, 110, 1.3066);
    this.tone = new Biquad(); this.tone.set('lp', fs, 1200, 0.6);
    this.atk = 1 - Math.exp(-1 / (0.003 * fs)); this.rel = 1 - Math.exp(-1 / (0.08 * fs));
    this.sAl = 1 - Math.exp(-1 / (0.0006 * fs)); // the polarity flip is smoothed over well under a millisecond
    this.gAl = 1 - Math.exp(-1 / (0.025 * fs));
    this.reset();
  }
  reset() {
    this.hp.y = 0; this.l1.reset(); this.l2.reset(); this.tone.reset();
    this.eIn = 0; this.eF = 0; this.prev = 0; this.arm = false; this.sgn = 1; this.s = 1; this.g = 1;
  }
  run(x) {
    const h = this.hp.hp(x);
    const f = this.l2.run(this.l1.run(h));
    const ah = h < 0 ? -h : h, af = f < 0 ? -f : f;
    this.eIn += (ah > this.eIn ? this.atk : this.rel) * (ah - this.eIn);
    this.eF += (af > this.eF ? this.atk : this.rel) * (af - this.eF);
    // arm once the wave has clearly gone negative, flip at the next upward zero crossing (one flip per cycle)
    if (f < -0.25 * this.eF) this.arm = true;
    else if (this.arm && this.prev <= 0 && f > 0) { this.arm = false; this.sgn = -this.sgn; }
    this.prev = f;
    this.s += this.sAl * (this.sgn - this.s);
    // the low-pass weakens higher notes: bring the octave back up to the level of the note itself
    const gT = Math.min(40, this.eIn / (this.eF + 1e-7));
    this.g += this.gAl * (gT - this.g);
    return this.tone.run(f * this.s * this.g);
  }
}

// guitar synth (pitch pedal modes 'synth' / 'synthbass'): the analog "square-up" way – the note, low-passed just above
// its pitch (PitchTrack only steers that filter), drives a comparator with hysteresis, so the square follows the string
// with no latency and no wrong notes; a flip-flop gives the octave below. Steps are band-limited (polyBLEP, one sample
// late). The squares take the string's envelope, then a resonant low-pass opens on every pick and closes as it decays.
class GuitarSynth {
  constructor(fs) {
    this.fs = fs;
    this.hp = new OnePole(); this.hp.set(60, fs);
    this.l1 = new Biquad(); this.l2 = new Biquad(); this.setLp(700);
    this.svf = new SVF();
    const c = (t) => 1 - Math.exp(-1 / (t * fs));
    this.eA = c(0.002); this.eR = c(0.07); this.yR = c(0.03); this.swA = c(0.004); this.swR = c(0.35);
    this.pkDec = Math.exp(-1 / (2.5 * fs)); this.gA = c(0.003);
    this.set(false, 5, 5);
    this.reset();
  }
  setLp(fc) { this.fc = fc; this.l1.set('lp', this.fs, fc, 0.5412); this.l2.set('lp', this.fs, fc, 1.3066); }
  set(bass, filter, sweep) {
    this.aSq = bass ? 0.35 : 1; this.aSub = bass ? 1 : 0.4; this.out = bass ? 0.37 : 0.48; // about the dry guitar's level
    this.base = 160 * Math.pow(25, clamp(filter, 0, 10) / 10); // Filter 0-10: 160 Hz .. 4 kHz
    this.oct = clamp(sweep, 0, 10) * 0.45; // Sweep: how far each pick opens the filter, up to 4.5 octaves
  }
  reset() {
    this.hp.y = 0; this.l1.reset(); this.l2.reset(); this.svf.reset();
    this.env = 0; this.eY = 0; this.py = 0; this.s = 1; this.sub = 1; this.held = 0; this.sw = 0; this.pk = 0; this.g = 0; this.cnt = 0; this.cf = 0;
  }
  run(x, f) {
    if (++this.cnt >= 64) { // the pre-filter rides just above the played note (so one flip per period)
      this.cnt = 0;
      const want = f > 0 ? clamp(1.3 * f, 90, 1500) : 700;
      if (Math.abs(want - this.fc) > 0.04 * this.fc) this.setLp(this.fc + 0.6 * (want - this.fc));
    }
    const h = this.hp.hp(x), y = this.l2.run(this.l1.run(h));
    const a = h < 0 ? -h : h, ay = y < 0 ? -y : y;
    this.env += (a > this.env ? this.eA : this.eR) * (a - this.env);
    this.eY += (ay > this.eY ? this.eA : this.yR) * (ay - this.eY);
    const th = 0.2 * this.eY + 1e-5;
    let J = 0, frac = 0, JS = 0;
    if (this.s < 0 && y > th) { J = 2 * this.aSq; frac = (th - this.py) / (y - this.py + 1e-12); this.s = 1; this.sub = -this.sub; JS = 2 * this.aSub * this.sub; }
    else if (this.s > 0 && y < -th) { J = -2 * this.aSq; frac = (-th - this.py) / (y - this.py - 1e-12); this.s = -1; }
    this.py = y;
    let cur = this.s * this.aSq + this.sub * this.aSub, prev = this.held;
    const jj = J + JS;
    if (jj !== 0) { const d = 1 - clamp(frac, 0, 1); prev += 0.5 * jj * d * d; cur -= 0.5 * jj * (1 - d) * (1 - d); }
    this.held = cur;
    // silence below about -66 dB (no chatter on hiss); the squares follow the string's level
    const gT = this.env > 5e-4 ? 1 : 0;
    this.g += this.gA * (gT - this.g);
    let v = prev * this.env * this.g;
    // the filter: opens with each pick (fast level against its recent peak), closes as the note dies
    this.sw += (a > this.sw ? this.swA : this.swR) * (a - this.sw);
    this.pk = this.sw > this.pk ? this.sw : this.pk * this.pkDec;
    if (++this.cf >= 16) { this.cf = 0; this.svf.set(this.base * Math.pow(2, this.oct * this.sw / (this.pk + 1e-9)), this.fs, 3.2); }
    this.svf.run(v);
    return this.out * this.svf.lp;
  }
}
