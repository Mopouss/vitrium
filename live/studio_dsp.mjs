// ===================== Vitrium Studio – DSP for the audio thread =====================
// Small allocation-free building blocks used by studio_mix.mjs: filters, the track compressor, the shared
// reverb and delay, the master limiter, the live pitch corrector ("autotune") and the instrument voices
// (recorded instruments, synths, the sampled piano, a plucked string for guitar and tabs, drum one-shots).
// Recorded instruments and kits: CC0 recordings in sounds/ (tools/studio_bank.mjs, loaded by live/studio_rec.mjs);
// without them the synthesized sounds made here or in studio_sounds.mjs play.

const TAU = 2 * Math.PI;
const SIN_N = 4096, SIN = new Float32Array(SIN_N + 1);
for (let i = 0; i <= SIN_N; i++) SIN[i] = Math.sin(TAU * i / SIN_N);
const sinT = (ph) => { ph -= Math.floor(ph); const x = ph * SIN_N, i = x | 0; return SIN[i] + (x - i) * (SIN[i + 1] - SIN[i]); };
export const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);
export const MAX_BLOCK = 8192;

// ---------------- filters ----------------
export class Biquad { // RBJ cookbook, transposed direct form II
  constructor() { this.b0 = 1; this.b1 = 0; this.b2 = 0; this.a1 = 0; this.a2 = 0; this.z1 = 0; this.z2 = 0; }
  reset() { this.z1 = 0; this.z2 = 0; }
  set(type, f, q, db, rate) {
    f = Math.max(10, Math.min(f, rate * 0.45));
    const w = TAU * f / rate, c = Math.cos(w), s = Math.sin(w), A = Math.pow(10, (db || 0) / 40), al = s / (2 * q);
    let b0 = 1, b1 = 0, b2 = 0, a0 = 1, a1 = 0, a2 = 0;
    if (type === 'lp') { b1 = 1 - c; b0 = b2 = b1 / 2; a0 = 1 + al; a1 = -2 * c; a2 = 1 - al; }
    else if (type === 'hp') { b1 = -(1 + c); b0 = b2 = (1 + c) / 2; a0 = 1 + al; a1 = -2 * c; a2 = 1 - al; }
    else if (type === 'bp') { b0 = al; b2 = -al; a0 = 1 + al; a1 = -2 * c; a2 = 1 - al; }
    else if (type === 'pk') { b0 = 1 + al * A; b1 = -2 * c; b2 = 1 - al * A; a0 = 1 + al / A; a1 = -2 * c; a2 = 1 - al / A; }
    else if (type === 'ls' || type === 'hs') {
      const sq = 2 * Math.sqrt(A) * al, sg = type === 'ls' ? 1 : -1;
      b0 = A * ((A + 1) - sg * (A - 1) * c + sq); b1 = 2 * sg * A * ((A - 1) - sg * (A + 1) * c); b2 = A * ((A + 1) - sg * (A - 1) * c - sq);
      a0 = (A + 1) + sg * (A - 1) * c + sq; a1 = -2 * sg * ((A - 1) + sg * (A + 1) * c); a2 = (A + 1) + sg * (A - 1) * c - sq;
    }
    this.b0 = b0 / a0; this.b1 = b1 / a0; this.b2 = b2 / a0; this.a1 = a1 / a0; this.a2 = a2 / a0;
  }
  run(x) { const y = this.b0 * x + this.z1; this.z1 = this.b1 * x - this.a1 * y + this.z2; this.z2 = this.b2 * x - this.a2 * y; return y; }
}

// ---------------- per-track inserts: EQ (high-pass, low shelf, mid bell, high shelf) + compressor ----------------
export class TrackFX {
  constructor(rate) {
    this.rate = rate;
    const two = () => [new Biquad(), new Biquad()];
    this.hp = two(); this.lo = two(); this.mid = two(); this.hi = two();
    this.eqOn = false; this.hpOn = false; this.compOn = false;
    this.env = 0; this.g = 1; this.gr = 0;
    this.key = '';
  }
  configure(eq, comp) {
    const key = eq ? `${eq.on}|${eq.hp}|${eq.lo}|${eq.mid}|${eq.mf}|${eq.hi}|${comp && comp.on}|${comp && comp.amt}` : '';
    if (key === this.key) return;
    this.key = key;
    const r = this.rate;
    this.eqOn = !!(eq && eq.on && (eq.lo || eq.mid || eq.hi));
    this.hpOn = !!(eq && eq.on && eq.hp > 0);
    if (this.hpOn) for (const f of this.hp) f.set('hp', eq.hp, 0.707, 0, r);
    if (this.eqOn) {
      for (const f of this.lo) f.set('ls', 110, 0.707, eq.lo || 0, r);
      for (const f of this.mid) f.set('pk', eq.mf || 1000, 0.9, eq.mid || 0, r);
      for (const f of this.hi) f.set('hs', 7500, 0.707, eq.hi || 0, r);
    }
    this.compOn = !!(comp && comp.on);
    const amt = comp ? Math.max(0, Math.min(1, comp.amt)) : 0;
    this.thr = -6 - 28 * amt; this.ratio = 1.6 + 6 * amt;
    this.makeup = Math.pow(10, (-this.thr * (1 - 1 / this.ratio) * 0.45) / 20);
    this.atk = 1 - Math.exp(-1 / (0.004 * r)); this.rel = 1 - Math.exp(-1 / (0.14 * r)); this.gs = 1 - Math.exp(-1 / (0.002 * r));
  }
  process(L, R, n) {
    if (this.hpOn) { const [a, b] = this.hp; for (let i = 0; i < n; i++) { L[i] = a.run(L[i]); R[i] = b.run(R[i]); } }
    if (this.eqOn) {
      const [l0, l1] = this.lo, [m0, m1] = this.mid, [h0, h1] = this.hi;
      for (let i = 0; i < n; i++) { L[i] = h0.run(m0.run(l0.run(L[i]))); R[i] = h1.run(m1.run(l1.run(R[i]))); }
    }
    if (this.compOn) {
      let env = this.env, g = this.g, grMax = 0;
      const thr = this.thr, ir = 1 - 1 / this.ratio, mk = this.makeup, atk = this.atk, rel = this.rel, gs = this.gs;
      for (let i = 0; i < n; i++) {
        const a = Math.max(L[i] < 0 ? -L[i] : L[i], R[i] < 0 ? -R[i] : R[i]);
        env += (a > env ? atk : rel) * (a - env);
        const db = 20 * Math.log10(env + 1e-9), over = db - thr;
        // soft knee 6 dB
        const red = over <= -3 ? 0 : over >= 3 ? over * ir : ir * (over + 3) * (over + 3) / 12;
        const tg = Math.pow(10, -red / 20) * mk;
        g += gs * (tg - g);
        if (red > grMax) grMax = red;
        L[i] *= g; R[i] *= g;
      }
      this.env = env; this.g = g; this.gr = grMax;
    }
  }
}

// ---------------- per-track chorus (two modulated delays, opposite phase: wide and soft) ----------------
export class Chorus {
  constructor(rate) { this.rate = rate; this.n = 4096; this.L = new Float32Array(this.n); this.R = new Float32Array(this.n); this.w = 0; this.ph = 0; this.mix = 0; this.set(0); }
  set(amt) { amt = Math.max(0, Math.min(1, amt || 0)); this.mix = amt * 0.55; this.depth = (0.0012 + 0.0035 * amt) * this.rate; this.base = 0.011 * this.rate; this.inc = (0.45 + 0.5 * amt) / this.rate; }
  process(L, R, n) {
    if (this.mix <= 0) return;
    const bL = this.L, bR = this.R, M = this.n - 1, mix = this.mix, dry = 1 - mix * 0.45;
    for (let i = 0; i < n; i++) {
      bL[this.w] = L[i]; bR[this.w] = R[i];
      const lfo = sinT(this.ph); this.ph += this.inc; if (this.ph >= 1) this.ph -= 1;
      const dl = this.base + this.depth * (0.5 + 0.5 * lfo), dr = this.base + this.depth * (0.5 - 0.5 * lfo);
      const rl = this.w - dl, rr = this.w - dr, il = Math.floor(rl), ir = Math.floor(rr), fl = rl - il, fr = rr - ir;
      const wl = bL[il & M] + fl * (bL[(il + 1) & M] - bL[il & M]), wr = bR[ir & M] + fr * (bR[(ir + 1) & M] - bR[ir & M]);
      L[i] = L[i] * dry + wl * mix; R[i] = R[i] * dry + wr * mix;
      this.w = (this.w + 1) & M;
    }
  }
}

// ---------------- shared reverb (Freeverb-style, stereo, wet only) ----------------
const COMBS = [1116, 1188, 1277, 1356, 1422, 1491, 1557, 1617], APS = [556, 441, 341, 225];
export class Reverb {
  constructor(rate) {
    const k = rate / 44100;
    const mk = (len) => ({ b: new Float32Array(Math.max(8, Math.round(len * k))), i: 0, f: 0 });
    this.cL = COMBS.map((c) => mk(c)); this.cR = COMBS.map((c) => mk(c + 23));
    this.aL = APS.map((a) => mk(a)); this.aR = APS.map((a) => mk(a + 23));
    this.pre = new Float32Array(Math.round(0.025 * rate) + 1); this.pi = 0;
    this.hp = new Biquad(); this.hp.set('hp', 220, 0.7, 0, rate);
    this.lp = new Biquad(); this.lp.set('lp', 7000, 0.7, 0, rate);
    this.set(0.84, 0.35);
  }
  set(room, damp) { this.fb = room * 0.28 + 0.7; this.d1 = damp * 0.4; this.d2 = 1 - this.d1; }
  // adds the reverb of (inL + inR) / 2 into outL / outR
  process(inL, inR, outL, outR, n) {
    const cL = this.cL, cR = this.cR, aL = this.aL, aR = this.aR, fb = this.fb, d1 = this.d1, d2 = this.d2, pre = this.pre, pn = pre.length;
    for (let s = 0; s < n; s++) {
      let x = this.lp.run(this.hp.run((inL[s] + inR[s]) * 0.5));
      const y = pre[this.pi]; pre[this.pi] = x; this.pi = (this.pi + 1) % pn; x = y * 0.03 + 1e-18;
      let l = 0, r = 0;
      for (let j = 0; j < 8; j++) {
        let c = cL[j], o = c.b[c.i]; c.f = o * d2 + c.f * d1; c.b[c.i] = x + c.f * fb; if (++c.i >= c.b.length) c.i = 0; l += o;
        c = cR[j]; o = c.b[c.i]; c.f = o * d2 + c.f * d1; c.b[c.i] = x + c.f * fb; if (++c.i >= c.b.length) c.i = 0; r += o;
      }
      for (let j = 0; j < 4; j++) {
        let a = aL[j], o = a.b[a.i]; a.b[a.i] = l + o * 0.5; if (++a.i >= a.b.length) a.i = 0; l = o - l;
        a = aR[j]; o = a.b[a.i]; a.b[a.i] = r + o * 0.5; if (++a.i >= a.b.length) a.i = 0; r = o - r;
      }
      outL[s] += l; outR[s] += r;
    }
  }
}

// ---------------- shared delay (tempo-synced ping-pong, wet only) ----------------
export class StereoDelay {
  constructor(rate) {
    this.rate = rate; this.n = 1 << 18; // 5.4 s at 48 kHz
    this.L = new Float32Array(this.n); this.R = new Float32Array(this.n); this.w = 0;
    this.d = Math.round(0.375 * rate); this.fb = 0.35; this.lpL = 0; this.lpR = 0; this.lpK = 0.35;
  }
  set(sec, fb) { this.d = Math.max(1, Math.min(this.n - 2, Math.round(sec * this.rate))); this.fb = Math.max(0, Math.min(0.85, fb)); }
  process(inL, inR, outL, outR, n) {
    const L = this.L, R = this.R, m = this.n - 1, d = this.d, fb = this.fb, k = this.lpK;
    for (let s = 0; s < n; s++) {
      const r = (this.w - d) & m, dl = L[r], dr = R[r];
      this.lpL += k * (dr - this.lpL); this.lpR += k * (dl - this.lpR);
      L[this.w] = (inL[s] + inR[s]) * 0.5 + this.lpL * fb + 1e-18; // ping…
      R[this.w] = this.lpR * fb;                                    // …pong
      this.w = (this.w + 1) & m;
      outL[s] += dl; outR[s] += dr;
    }
  }
}

// ---------------- master: gain + a safety limiter (never clips the output) ----------------
export class Limiter {
  constructor(rate) { this.g = 1; this.rel = 1 - Math.exp(-1 / (0.12 * rate)); this.red = 0; }
  process(L, R, n, gain) {
    let g = this.g, red = 0;
    const rel = this.rel;
    for (let i = 0; i < n; i++) {
      const l = L[i] * gain, r = R[i] * gain, a = Math.max(l < 0 ? -l : l, r < 0 ? -r : r);
      const t = a > 0.94 ? 0.94 / a : 1;
      g = t < g ? t : g + rel * (t - g);
      if (1 - g > red) red = 1 - g;
      L[i] = l * g; R[i] = r * g;
    }
    this.g = g; this.red = red;
  }
}

// ---------------- live pitch corrector ("autotune") ----------------
// Pitch: YIN on a decimated copy (cheap). Shift: a delay line read at a different speed; when the read point
// drifts by half a period it jumps by one whole period (the signal repeats there, so the jump is seamless) and a
// short cross-fade hides the rest. Fixed latency LAT, which the mixer makes up for on recorded clips.
export const SCALES = { chromatic: [1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1], major: [1, 0, 1, 0, 1, 1, 0, 1, 0, 1, 0, 1], minor: [1, 0, 1, 1, 0, 1, 0, 1, 1, 0, 1, 0],
  pentatonic: [1, 0, 1, 0, 1, 0, 0, 1, 0, 1, 0, 0], blues: [1, 0, 0, 1, 0, 1, 1, 1, 0, 0, 1, 0] };
export const tuneLatency = (rate) => Math.round(0.016 * rate);
export class AutoTune {
  constructor(rate) {
    this.rate = rate; this.N = 8192; this.buf = new Float32Array(this.N); this.w = 0;
    this.LAT = tuneLatency(rate);
    this.dec = Math.max(1, Math.round(rate / 12000)); this.fd = rate / this.dec;
    this.DN = 1024; this.db = new Float32Array(this.DN); this.dw = 0; this.dc = 0;
    this.lp1 = new Biquad(); this.lp1.set('lp', 2600, 0.7, 0, rate); this.lp2 = new Biquad(); this.lp2.set('lp', 2600, 0.7, 0, rate);
    this.tmin = Math.floor(this.fd / 1100); this.tmax = Math.ceil(this.fd / 65); this.W = 160;
    this.yin = new Float32Array(this.tmax + 2);
    this.hop = 128; this.hc = 0;
    this.T = 0; this.ratio = 1; this.target = 1; this.d = this.LAT; this.xf = 0; this.xd = 0; this.XF = Math.round(0.004 * rate);
    this.rms = 0; this.lastNote = -1;
    this.set('C', 'chromatic', 0.2, 1);
  }
  set(key, scale, speed, amount) {
    const k = typeof key === 'number' ? key : Math.max(0, ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'].indexOf(key));
    const s = SCALES[scale] || SCALES.chromatic;
    this.mask = new Uint8Array(12); for (let i = 0; i < 12; i++) this.mask[(i + k) % 12] = s[i];
    this.amount = Math.max(0, Math.min(1, amount));
    this.glide = 1 - Math.exp(-1 / (Math.max(0.001, 0.003 + 0.25 * speed * speed) * this.rate)); // speed 0 = hard, 1 = slow and natural
  }
  detect() {
    const db = this.db, M = this.DN - 1, W = this.W, tmin = this.tmin, tmax = this.tmax, y = this.yin, base = this.dw - W - tmax;
    let e = 0; for (let j = 0; j < W; j++) { const v = db[(base + j) & M]; e += v * v; }
    if (e / W < 1e-6) { this.T = 0; return; }
    y[0] = 1; let run = 0, best = -1, stop = tmax;
    for (let t = 1; t <= stop; t++) {
      let s = 0;
      for (let j = 0; j < W; j++) { const a = db[(base + j) & M] - db[(base + j + t) & M]; s += a * a; }
      run += s; y[t] = run > 0 ? s * t / run : 1;
      if (t >= tmin + 1 && best < 0 && y[t - 1] < 0.18 && y[t - 1] <= y[t]) { best = t - 1; stop = Math.min(tmax, 2 * best + 2); }
    }
    if (best < 0) { this.T = 0; return; }
    if (2 * best + 1 <= tmax) { // a much deeper dip at twice the lag: the real period (no octave-up mistakes)
      let k = 2 * best; if (y[k + 1] < y[k]) k++; if (y[k - 1] < y[k]) k--;
      if (y[best] > 0.08 && y[k] < y[best] * 0.5) best = k;
    }
    const a = y[best - 1], b = y[best], c = y[best + 1], den = a - 2 * b + c;
    const tf = best + (den > 0 ? 0.5 * (a - c) / den : 0);
    this.T = tf * this.dec;
    const f = this.rate / this.T, m = 69 + 12 * Math.log2(f / 440);
    // nearest note of the scale (keep the last note when it is within a hair, so it does not flicker)
    let bestN = Math.round(m), bd = 99;
    for (let q = Math.floor(m) - 2; q <= Math.ceil(m) + 2; q++) { if (!this.mask[((q % 12) + 12) % 12]) continue; const dd = Math.abs(q - m) - (q === this.lastNote ? 0.15 : 0); if (dd < bd) { bd = dd; bestN = q; } }
    this.lastNote = bestN;
    this.target = Math.pow(2, ((bestN - m) * this.amount) / 12);
  }
  // x: mono samples, processed in place (output is LAT samples late)
  process(x, n) {
    const B = this.buf, N = this.N - 1, M = this.DN - 1;
    for (let i = 0; i < n; i++) {
      const v = x[i];
      B[this.w] = v; this.w = (this.w + 1) & N;
      const lp = this.lp2.run(this.lp1.run(v));
      if (++this.dc >= this.dec) { this.dc = 0; this.db[this.dw & M] = lp; this.dw = (this.dw + 1) | 0; }
      if (++this.hc >= this.hop) { this.hc = 0; this.detect(); }
      const T = this.T;
      const tgt = T > 0 ? this.target : 1;
      this.ratio += this.glide * (tgt - this.ratio);
      let d = this.d + 1 - this.ratio; // the read point moves `ratio` samples per sample, the write point one
      if (T > 0) {
        if (d > this.LAT + T * 0.5 && this.xf <= 0) { this.xd = d; d -= T; this.xf = this.XF; }
        else if (d < this.LAT - T * 0.5 && this.xf <= 0) { this.xd = d; d += T; this.xf = this.XF; }
      } else d += (this.LAT - d) * 0.002;
      d = Math.max(4, Math.min(this.N - 4, d));
      this.d = d;
      const rd = (p) => { const r = this.w - 1 - p, ri = Math.floor(r), f = r - ri; const a = B[ri & N], b = B[(ri + 1) & N]; return a + f * (b - a); };
      let out = rd(d);
      if (this.xf > 0) { this.xd += 1 - this.ratio; const k = this.xf / this.XF; out = out * (1 - k) + rd(this.xd) * k; this.xf--; }
      x[i] = out;
    }
  }
}

// ---------------- instruments ----------------
// type: 'sample' (piano, rendered by studio_sounds.mjs), 'fm' (electric piano, bells), 'organ' (drawbars),
// 'va' (analog-style synth: saws/squares + filter), 'ks' (plucked string: guitar, for the keyboard and for tabs)
export const INSTRUMENTS = {
  piano:   { type: 'sample', gain: 0.9, rel: 0.18 },
  epiano:  { type: 'fm', gain: 0.55, ratio: 1, idx: 1.6, bell: 0.22, bellRatio: 14, dec: 2.4, rel: 0.25, trem: 0 },
  organ:   { type: 'organ', gain: 0.24, bars: [0, 8, 6, 5, 0, 3, 0, 0, 0], perc: 0.45, click: 0.25, vib: 6.2, rel: 0.04 },   // drawbars 16' 8' 5 1/3' 4' 2 2/3' 2' …
  rockorgan: { type: 'organ', gain: 0.21, bars: [0, 8, 8, 8, 0, 4, 0, 3, 6], perc: 0, click: 0.35, vib: 6.6, rel: 0.05 },
  lead:    { type: 'va', gain: 0.32, osc: 2, det: 0.08, sub: 0, cut: 1800, res: 0.45, envAmt: 4200, a: 0.004, d: 0.25, s: 0.75, r: 0.18, fa: 0.002, fd: 0.35, fs: 0.3, vib: 5.5, vibAmt: 0.12 },
  synbass: { type: 'va', gain: 0.42, osc: 1, det: 0, sub: 0.6, cut: 280, res: 0.55, envAmt: 2600, a: 0.002, d: 0.22, s: 0.55, r: 0.08, fa: 0.001, fd: 0.18, fs: 0.15, vib: 0, vibAmt: 0 },
  pad:     { type: 'va', gain: 0.2, osc: 3, det: 0.16, sub: 0, cut: 1400, res: 0.12, envAmt: 900, a: 0.7, d: 1.2, s: 0.85, r: 1.6, fa: 0.9, fd: 1.5, fs: 0.6, vib: 4.5, vibAmt: 0.06 },
  strings: { type: 'va', gain: 0.22, osc: 3, det: 0.1, sub: 0, cut: 2800, res: 0.08, envAmt: 1500, a: 0.28, d: 0.6, s: 0.9, r: 0.7, fa: 0.3, fd: 0.8, fs: 0.8, vib: 5.4, vibAmt: 0.14 },
  bells:   { type: 'fm', gain: 0.4, ratio: 3.5, idx: 2.2, bell: 0, bellRatio: 1, dec: 3.2, rel: 0.9, trem: 0 },
  guitar:  { type: 'ks', gain: 0.75, bright: 0.65, t60: 4.5, rel: 0.12, body: true },  // acoustic
  eguitar: { type: 'ks', gain: 0.9, bright: 0.8, t60: 6, rel: 0.1 },                    // electric (for the amp's input)
  // recorded only; without sounds/ they fall back to a synth (fb)
  bass:    { type: 'va', fb: 'synbass' }, brass: { type: 'va', fb: 'lead' }, stabs: { type: 'va', fb: 'lead' }, sax: { type: 'va', fb: 'lead' },
};
// recorded versions (sounds/<name>.flac): level next to the synths, release (s); rel 0 = the bank's own
export const REC_INST = {
  // (gain = the synth's level: the mean of the RMS and peak ratios measured on chords and lines, so old mixes keep their balance)
  piano: { gain: 0.71, rel: 0 }, epiano: { gain: 2.29, rel: 0 }, organ: { gain: 2.36, rel: 0 }, rockorgan: { gain: 3.1, rel: 0 },
  strings: { gain: 0.83, rel: 0 }, bells: { gain: 1.07, rel: 0 }, guitar: { gain: 1.33, rel: 0 }, eguitar: { gain: 1.25, rel: 0 },
  bass: { gain: 1.27, rel: 0 }, brass: { gain: 1.08, rel: 0 }, stabs: { gain: 1.27, rel: 0 }, sax: { gain: 1.34, rel: 0 },
};
const MAXV = 16;
const KS_N = 8192;
export class Synth {
  constructor(rate) {
    this.rate = rate;
    this.on = new Uint8Array(MAXV); this.src = new Uint8Array(MAXV); this.rel = new Uint8Array(MAXV); this.sus = new Uint8Array(MAXV);
    this.note = new Float64Array(MAXV); this.vel = new Float64Array(MAXV); this.age = new Float64Array(MAXV); this.relAge = new Float64Array(MAXV);
    this.order = new Float64Array(MAXV); this.ord = 0;
    this.env = new Float64Array(MAXV); this.fenv = new Float64Array(MAXV); this.stage = new Uint8Array(MAXV);
    this.ph = new Float64Array(MAXV * 10); this.ic1 = new Float64Array(MAXV); this.ic2 = new Float64Array(MAXV); this.g = new Float64Array(MAXV); this.k = new Float64Array(MAXV);
    this.freq = new Float64Array(MAXV); this.glideTo = new Float64Array(MAXV); this.lpz = new Float64Array(MAXV);
    this.spos = new Float64Array(MAXV); this.sidx = new Int16Array(MAXV); this.relLvl = new Float64Array(MAXV);
    this.ks = []; for (let v = 0; v < MAXV; v++) this.ks.push(new Float32Array(KS_N));
    this.kw = new Int32Array(MAXV); this.kd = new Float64Array(MAXV); this.kprev = new Float64Array(MAXV); this.kap = new Float64Array(MAXV); this.krho = new Float64Array(MAXV); this.kmute = new Uint8Array(MAXV);
    this.bendTo = new Float64Array(MAXV); this.bendRate = new Float64Array(MAXV);
    this.sustain = false;
    this.samples = null; this.R = null; this.rrc = 0; this.cand = new Int16Array(256);
    this.bsem = new Float64Array(MAXV); this.btar = new Float64Array(MAXV); this.lpz2 = new Float64Array(MAXV);
    this.body1 = new Biquad(); this.body2 = new Biquad(); this.bodyOn = false;
    this.setInstrument('piano');
  }
  setInstrument(name, samples, rec) {
    if (samples !== undefined) this.samples = samples;
    const R = (REC_INST[name] && rec) || null;
    if (this.name === name && this.inst && this.R === R) return;
    this.name = name; this.R = R;
    let I = INSTRUMENTS[name] || INSTRUMENTS.piano;
    if (R) I = { type: 'rec', gain: REC_INST[name].gain, rel: REC_INST[name].rel || R.rel || 0.2 };
    else if (I.fb) I = INSTRUMENTS[I.fb];
    this.inst = I;
    this.allOff(255, true);
    this.bodyOn = !!this.inst.body;
    if (this.bodyOn) { this.body1.set('pk', 110, 1.2, 5, this.rate); this.body2.set('pk', 2400, 1.0, 2.5, this.rate); }
  }
  active() { for (let v = 0; v < MAXV; v++) if (this.on[v]) return true; return false; }
  alloc() {
    let best = -1, bo = Infinity;
    for (let v = 0; v < MAXV; v++) if (!this.on[v]) return v;
    for (let v = 0; v < MAXV; v++) { const o = this.order[v] - (this.rel[v] ? 1e9 : 0); if (o < bo) { bo = o; best = v; } }
    return best;
  }
  // tech: 0 pluck, 1 legato (hammer-on/pull-off: same string, no new pluck), 2 palm mute; string: tabs (-1 = none)
  noteOn(note, vel, src = 0, tech = 0, string = -1) {
    const I = this.inst;
    let v = -1;
    if (string >= 0) for (let q = 0; q < MAXV; q++) if (this.on[q] && this.kmute[q] >> 1 === string + 1 && this.src[q] === src) { v = q; break; }
    if (v >= 0 && tech === 1 && I.type === 'ks') { // legato: retune the ringing string
      this.note[v] = note; this.freq[v] = mtof(note); this.bendTo[v] = 0; this.setKs(v, false, vel * 0.25); this.rel[v] = 0; this.relAge[v] = 0;
      return;
    }
    if (v >= 0 && tech === 1 && I.type === 'rec') { // legato on a recorded string: the ringing note slides to the new pitch
      this.freq[v] *= Math.pow(2, (note - this.note[v]) / 12); this.note[v] = note; this.bsem[v] = 0; this.btar[v] = 0; this.rel[v] = 0; this.relAge[v] = 0;
      return;
    }
    if (v < 0) v = this.alloc();
    this.on[v] = 1; this.src[v] = src; this.rel[v] = 0; this.sus[v] = 0; this.note[v] = note; this.vel[v] = Math.max(0.05, Math.min(1, vel));
    this.age[v] = 0; this.relAge[v] = 0; this.order[v] = ++this.ord; this.stage[v] = 0;
    const f = mtof(note);
    this.glideTo[v] = f;
    if (!(I.type === 'va' && this.freq[v] > 0 && I.glide)) this.freq[v] = f;
    this.env[v] = 0; this.fenv[v] = 0; this.ic1[v] = 0; this.ic2[v] = 0; this.lpz[v] = 0; this.bendTo[v] = 0; this.bendRate[v] = 0;
    for (let j = 0; j < 10; j++) this.ph[v * 10 + j] = Math.random();
    this.kmute[v] = ((string + 1) << 1) | (tech === 2 ? 1 : 0);
    if (I.type === 'sample') {
      const S = this.samples;
      if (!S || !S.roots.length) { this.on[v] = 0; return; }
      let bi = 0, bd = 999; for (let i = 0; i < S.roots.length; i++) { const d = Math.abs(S.roots[i] - note); if (d < bd) { bd = d; bi = i; } }
      this.sidx[v] = bi; this.spos[v] = 0;
      this.freq[v] = Math.pow(2, (note - S.roots[bi]) / 12) * (S.rate / this.rate);
      this.g[v] = 1 - Math.exp(-TAU * (1200 + 11000 * this.vel[v] * this.vel[v]) / this.rate); // brightness by velocity
    } else if (I.type === 'ks') this.setKs(v, true, this.vel[v]);
    else if (I.type === 'rec') {
      const R = this.R, Z = R.zones, vv = Math.round(this.vel[v] * 127), cand = this.cand;
      let nc = 0, bd = 1e9;
      for (let i = 0; i < Z.length && nc < cand.length; i++) { const z = Z[i]; if (z[0] <= note && note <= z[1] && z[3] <= vv && vv <= z[4]) cand[nc++] = i; }
      if (!nc) { // outside the recorded range: the nearest note of this layer
        for (let i = 0; i < Z.length; i++) { const z = Z[i]; if (z[3] <= vv && vv <= z[4]) bd = Math.min(bd, Math.abs(z[2] - note)); }
        for (let i = 0; i < Z.length && nc < cand.length; i++) { const z = Z[i]; if (z[3] <= vv && vv <= z[4] && Math.abs(z[2] - note) === bd) cand[nc++] = i; }
      }
      if (!nc) { this.on[v] = 0; return; }
      const zi = cand[(this.rrc++) % nc], z = Z[zi];
      this.sidx[v] = zi; this.spos[v] = z[6];
      this.freq[v] = Math.pow(2, (note - z[2]) / 12) * (R.rate / this.rate);
      this.g[v] = R.g * (z[10] || 1) * I.gain * Math.pow(this.vel[v], R.layers > 1 ? 0.9 : 1.6);
      this.env[v] = 1; this.bsem[v] = 0; this.btar[v] = 0; this.lpz[v] = 0; this.lpz2[v] = 0;
    }
  }
  setKs(v, excite, vel) {
    const I = this.inst, f = this.freq[v], P = this.rate / f, b = this.ks[v];
    this.kd[v] = P;
    const mute = this.kmute[v] & 1;
    const t60 = mute ? 0.22 : I.t60 * Math.max(0.35, Math.min(1.4, 220 / f + 0.3));
    this.krho[v] = Math.pow(10, -3 / (f * t60));
    if (!excite) { // hammer-on / pull-off: a small tap so the new note speaks
      const Pi = Math.max(2, Math.floor(P)), w = this.kw[v];
      for (let i = 0; i < Pi; i++) b[(w - i + KS_N) % KS_N] += (Math.random() * 2 - 1) * vel * 0.25 * (1 - i / Pi);
      return;
    }
    // pluck: noise burst, darker when soft or muted, with a pick-position notch
    const Pi = Math.max(2, Math.floor(P)), bright = (I.bright || 0.6) * (0.45 + 0.55 * vel) * (mute ? 0.45 : 1);
    let lp = 0;
    const tmp = this.ks[v];
    tmp.fill(0);
    for (let i = 0; i < Pi; i++) { lp += bright * ((Math.random() * 2 - 1) - lp); tmp[i] = lp; }
    const pick = Math.max(1, Math.round(Pi * 0.13));
    for (let i = Pi - 1; i >= pick; i--) tmp[i] -= 0.9 * tmp[i - pick];
    let pk = 0; for (let i = 0; i < Pi; i++) pk = Math.max(pk, Math.abs(tmp[i]));
    const g = vel / (pk || 1);
    for (let i = 0; i < Pi; i++) tmp[i] *= g;
    this.kw[v] = Pi; this.kprev[v] = 0; this.kap[v] = 0;
  }
  bend(string, src, semis, sec) { // tabs: bend the ringing string
    for (let v = 0; v < MAXV; v++) if (this.on[v] && this.kmute[v] >> 1 === string + 1 && this.src[v] === src) {
      this.bendTo[v] = mtof(this.note[v] + semis); this.btar[v] = semis; this.bendRate[v] = 1 - Math.exp(-1 / (Math.max(0.01, sec) * this.rate));
    }
  }
  noteOff(note, src = 0) {
    for (let v = 0; v < MAXV; v++) if (this.on[v] && !this.rel[v] && this.src[v] === src && this.note[v] === note) {
      if (this.sustain && src === 0) this.sus[v] = 1; else { this.rel[v] = 1; this.relAge[v] = 0; this.relLvl[v] = this.env[v]; }
    }
  }
  stringOff(string, src) { for (let v = 0; v < MAXV; v++) if (this.on[v] && !this.rel[v] && this.src[v] === src && this.kmute[v] >> 1 === string + 1) { this.rel[v] = 1; this.relAge[v] = 0; } }
  setSustain(on) {
    this.sustain = on;
    if (!on) for (let v = 0; v < MAXV; v++) if (this.sus[v]) { this.sus[v] = 0; this.rel[v] = 1; this.relAge[v] = 0; this.relLvl[v] = this.env[v]; }
  }
  allOff(src, hard) { // src 255 = all
    for (let v = 0; v < MAXV; v++) if (this.on[v] && (src === 255 || this.src[v] === src)) { if (hard) this.on[v] = 0; else { this.rel[v] = 1; this.relAge[v] = 0; this.relLvl[v] = this.env[v]; } }
  }
  // adds the voices into L / R at [off, off + n)
  render(L, R, off, n) {
    const I = this.inst, rate = this.rate, dt = 1 / rate;
    for (let v = 0; v < MAXV; v++) {
      if (!this.on[v]) continue;
      const vel = this.vel[v], note = this.note[v], pan = Math.max(-0.6, Math.min(0.6, (note - 60) / 50));
      const gl = Math.cos((pan + 1) * Math.PI / 4) * Math.SQRT2 * I.gain, gr = Math.sin((pan + 1) * Math.PI / 4) * Math.SQRT2 * I.gain;
      let age = this.age[v], relAge = this.relAge[v], env = this.env[v], dead = false;
      const rel = this.rel[v];
      if (I.type === 'rec') {
        const RB = this.R, A = RB.L, B = RB.R, z = RB.zones[this.sidx[v]], end = z[6] + z[7] - 2;
        const ls = z[8] >= 0 ? z[6] + z[8] : -1, le = z[9] >= 0 ? z[6] + z[9] : -1, two = A !== B;
        let p = this.spos[v], bs = this.bsem[v], inc = this.freq[v] * Math.pow(2, bs / 12), z1 = this.lpz[v], z2 = this.lpz2[v];
        const bt = this.btar[v], br = this.bendRate[v], mute = this.kmute[v] & 1, amp = this.g[v];
        const relK = Math.exp(-dt / Math.max(0.01, I.rel * (note < 48 ? 1.6 : 1))), mk = Math.exp(-dt / 0.16), lpa = mute ? 1 - Math.exp(-TAU * 900 / rate) : 1;
        for (let i = 0; i < n; i++) {
          if ((i & 15) === 0 && bs !== bt) { bs += Math.min(1, br * 16) * (bt - bs); if (Math.abs(bt - bs) < 1e-4) bs = bt; inc = this.freq[v] * Math.pow(2, bs / 12); }
          if (le > 0) { if (p >= le) p -= le - ls; } else if (p >= end) { dead = true; break; }
          const pi = p | 0, f = p - pi;
          // 4-point Hermite interpolation (in a loop the points after its end come from its start)
          const i2 = le > 0 && pi + 1 >= le ? pi + 1 - le + ls : pi + 1, i3 = le > 0 && pi + 2 >= le ? pi + 2 - le + ls : pi + 2;
          let x0 = A[pi > 0 ? pi - 1 : 0], x1 = A[pi], x2 = A[i2], x3 = A[i3];
          let c1 = 0.5 * (x2 - x0), c2 = x0 - 2.5 * x1 + 2 * x2 - 0.5 * x3, c3 = 0.5 * (x3 - x0) + 1.5 * (x1 - x2);
          let yl = ((c3 * f + c2) * f + c1) * f + x1, yr = yl;
          if (two) {
            x0 = B[pi > 0 ? pi - 1 : 0]; x1 = B[pi]; x2 = B[i2]; x3 = B[i3];
            c1 = 0.5 * (x2 - x0); c2 = x0 - 2.5 * x1 + 2 * x2 - 0.5 * x3; c3 = 0.5 * (x3 - x0) + 1.5 * (x1 - x2);
            yr = ((c3 * f + c2) * f + c1) * f + x1;
          }
          if (mute) { z1 += lpa * (yl - z1); z2 += lpa * (yr - z2); yl = z1; yr = z2; if (!rel) env *= mk; }
          if (rel) { env *= relK; if (env < 1e-4) { dead = true; break; } }
          const g = amp * env;
          L[off + i] += yl * g * gl; R[off + i] += yr * g * gr;
          p += inc;
        }
        this.spos[v] = p; this.bsem[v] = bs; this.lpz[v] = z1; this.lpz2[v] = z2;
      } else if (I.type === 'sample') {
        const S = this.samples, buf = S.bufs[this.sidx[v]], len = buf.length - 1, inc = this.freq[v], a = this.g[v];
        let p = this.spos[v], z = this.lpz[v];
        const relK = Math.exp(-dt / Math.max(0.02, I.rel * (note < 48 ? 1.8 : 1)));
        const amp = Math.pow(vel, 1.5) * 1.1;
        for (let i = 0; i < n; i++) {
          const pi = p | 0;
          if (pi >= len) { dead = true; break; }
          const x = buf[pi] + (p - pi) * (buf[pi + 1] - buf[pi]);
          z += a * (x - z);
          let g = amp;
          if (rel) { env *= relK; g *= env; if (env < 1e-4) { dead = true; break; } } else env = 1;
          const y = z * g;
          L[off + i] += y * gl; R[off + i] += y * gr;
          p += inc;
        }
        this.spos[v] = p; this.lpz[v] = z;
      } else if (I.type === 'fm') {
        const f = this.freq[v], base = v * 10;
        let pc = this.ph[base], pm = this.ph[base + 1], pb = this.ph[base + 2];
        const dec = I.dec * (1 + Math.max(-0.6, (60 - note) / 40)), dk = Math.exp(-dt / dec), ik = Math.exp(-dt / (dec * 0.22)), bk = Math.exp(-dt / 0.06);
        const relK = Math.exp(-dt / I.rel);
        let ienv = this.fenv[v] || (age === 0 ? 1 : 0), benv = this.ic1[v] || (age === 0 ? 1 : 0);
        if (age === 0) env = 1;
        const idx = I.idx * (0.35 + 0.9 * vel), amp = Math.pow(vel, 1.2);
        for (let i = 0; i < n; i++) {
          const mod = sinT(pm) * idx * ienv;
          let y = sinT(pc + mod) ;
          if (I.bell) y += I.bell * sinT(pb * I.bellRatio + 0.0) * benv * vel;
          y *= env * amp;
          L[off + i] += y * gl; R[off + i] += y * gr;
          pc += f * dt; pm += f * I.ratio * dt; pb += f * dt;
          env *= rel ? relK : dk; ienv *= ik; benv *= bk;
        }
        if (env < 1e-4) dead = true;
        this.ph[base] = pc - Math.floor(pc); this.ph[base + 1] = pm - Math.floor(pm); this.ph[base + 2] = pb - Math.floor(pb);
        this.fenv[v] = ienv; this.ic1[v] = benv;
      } else if (I.type === 'organ') {
        const f = this.freq[v], base = v * 10, H = [0.5, 1, 1.5, 2, 3, 4, 5, 6, 8], bars = I.bars;
        const atk = 1 - Math.exp(-dt / 0.004), relK = Math.exp(-dt / I.rel), pk = Math.exp(-dt / 0.22);
        let perc = this.fenv[v] || (age === 0 ? 1 : 0);
        const vibR = I.vib, vibA = 0.0035;
        for (let i = 0; i < n; i++) {
          const vib = 1 + vibA * sinT(this.ph[base + 9]);
          let y = 0;
          for (let h = 0; h < 9; h++) {
            const amp = bars[h] / 8;
            const p = this.ph[base + h];
            if (amp > 0) y += amp * sinT(p);
            this.ph[base + h] = p + f * H[h] * vib * dt;
          }
          if (I.perc) y += I.perc * 1.4 * perc * sinT(this.ph[base + 4]); // percussion on the 3rd harmonic
          if (I.click && age + i < 0.004 * rate) y += I.click * (Math.random() * 2 - 1) * (1 - (age + i) / (0.004 * rate));
          this.ph[base + 9] += vibR * dt;
          env = rel ? env * relK : env + atk * (1 - env);
          perc *= pk;
          y *= env * (0.6 + 0.4 * vel);
          L[off + i] += y * gl; R[off + i] += y * gr;
        }
        for (let h = 0; h < 10; h++) this.ph[base + h] -= Math.floor(this.ph[base + h]);
        this.fenv[v] = perc;
        if (rel && env < 1e-4) dead = true;
      } else if (I.type === 'va') {
        const base = v * 10, nOsc = I.osc;
        let f = this.freq[v];
        const gTo = this.glideTo[v], gk = I.glide ? 1 - Math.exp(-dt / I.glide) : 1;
        const A = I.a, D = I.d, Sus = I.s, Rr = I.r;
        let stage = this.stage[v], fenv = this.fenv[v], ic1 = this.ic1[v], ic2 = this.ic2[v];
        const relK = Math.exp(-dt / Rr), dK = Math.exp(-dt / D), fdK = Math.exp(-dt / I.fd);
        const amp = 0.4 + 0.6 * vel;
        let gC = 0, a1 = 0, a2 = 0, a3 = 0;
        const k = 2 - 2 * I.res * 0.98;
        for (let i = 0; i < n; i++) {
          if ((i & 15) === 0) { // control rate: pitch, filter
            f += gk * (gTo - f);
            const vib = I.vibAmt ? 1 + I.vibAmt * 0.06 * Math.min(1, (age + i) * dt / 0.4) * sinT(this.ph[base + 9]) : 1;
            this.curF = f * vib;
            const fc = Math.max(30, Math.min(rate * 0.42, I.cut * (0.6 + 0.6 * vel) + I.envAmt * fenv * (0.5 + 0.5 * vel) + f * 0.5));
            gC = Math.tan(Math.PI * fc / rate); a1 = 1 / (1 + gC * (gC + k)); a2 = gC * a1; a3 = gC * a2;
          }
          const ff = this.curF, ph0 = ff * dt;
          let x = 0;
          for (let o = 0; o < nOsc; o++) {
            const det = o === 0 ? 1 : o === 1 ? 1 + I.det * 0.06 : 1 - I.det * 0.06;
            const dtt = ph0 * det;
            let t = this.ph[base + o];
            let s = 2 * t - 1;
            if (t < dtt) { const q = t / dtt; s -= q + q - q * q - 1; } else if (t > 1 - dtt) { const q = (t - 1) / dtt; s -= q * q + q + q + 1; }
            x += s;
            t += dtt; if (t >= 1) t -= 1; this.ph[base + o] = t;
          }
          x /= Math.sqrt(nOsc);
          if (I.sub) { let t = this.ph[base + 5]; x += I.sub * (t < 0.5 ? 1 : -1); t += ph0; if (t >= 1) t -= 1; this.ph[base + 5] = t; } // square layer, same pitch
          this.ph[base + 9] += I.vib * dt;
          // state variable filter (TPT)
          const v3 = x - ic2, v1 = a1 * ic1 + a2 * v3, v2 = ic2 + a2 * ic1 + a3 * v3;
          ic1 = 2 * v1 - ic1; ic2 = 2 * v2 - ic2;
          // envelopes
          if (rel) env *= relK;
          else if (stage === 0) { env += dt / A; if (env >= 1) { env = 1; stage = 1; } }
          else env = Sus + (env - Sus) * dK;
          if (!rel && age + i < I.fa * rate) fenv = Math.min(1, fenv + dt / Math.max(I.fa, 0.0005)); else fenv = I.fs + (fenv - I.fs) * fdK;
          const y = v2 * env * amp;
          L[off + i] += y * gl; R[off + i] += y * gr;
        }
        this.freq[v] = f; this.stage[v] = stage; this.fenv[v] = fenv; this.ic1[v] = ic1; this.ic2[v] = ic2;
        if (rel && env < 1e-4) dead = true;
      } else if (I.type === 'ks') {
        const b = this.ks[v];
        let w = this.kw[v], prev = this.kprev[v], ap = this.kap[v];
        const rho = this.krho[v], relK = rel ? Math.exp(-dt / (this.kmute[v] & 1 ? 0.03 : I.rel)) : 1;
        let P = this.kd[v];
        const bt = this.bendTo[v], br = this.bendRate[v];
        if (!rel) env = 1;
        for (let i = 0; i < n; i++) {
          if (bt > 0 && (i & 7) === 0) { const fNow = rate / P, fN = fNow + br * 8 * (bt - fNow); P = rate / fN; }
          const D = P - 0.5, Pi = Math.floor(D - 0.1), fr = D - Pi, c = (1 - fr) / (1 + fr); // the loop filter adds half a sample; all-pass for the fraction
          const x0 = b[(w - Pi + KS_N) % KS_N];
          const y0 = c * x0 + ap; ap = x0 - c * y0; // ap holds the all-pass state
          const out = rho * 0.5 * (y0 + prev); prev = y0;
          b[w] = out; w = (w + 1) % KS_N;
          if (rel) env *= relK;
          const y = out * env;
          L[off + i] += y * gl; R[off + i] += y * gr;
        }
        this.kw[v] = w; this.kprev[v] = prev; this.kap[v] = ap; this.kd[v] = P;
        if ((rel && env < 1e-4) || age > rate * 12) dead = true;
      }
      if (rel) relAge += n;
      age += n;
      if (rel && I.type !== 'sample' && I.type !== 'ks' && I.type !== 'rec' && relAge > rate * (I.r || I.rel || 0.3) * 8) dead = true;
      this.age[v] = age; this.relAge[v] = relAge; this.env[v] = env;
      if (dead) this.on[v] = 0;
    }
  }
  // the plucked string's body (acoustic guitar colour), applied to the synth's own bus
  post(L, R, n) {
    if (!this.bodyOn) return;
    for (let i = 0; i < n; i++) { const m = this.body2.run(this.body1.run((L[i] + R[i]) * 0.5)); const s = (L[i] - R[i]) * 0.5; L[i] = m + s; R[i] = m - s; }
  }
}

// ---------------- drums: one-shot sample voices with hi-hat choke ----------------
export const DRUM_LANES = ['kick', 'snare', 'clap', 'hhc', 'hho', 'tom1', 'tom2', 'tom3', 'crash', 'ride'];
const DRUM_PAN = [0, 0.02, -0.05, 0.28, 0.3, 0.22, -0.08, -0.32, -0.35, 0.38];
const DV = 32;
export class Drums {
  constructor() {
    this.kit = null;
    this.lane = new Int16Array(DV).fill(-1); this.pos = new Float64Array(DV); this.gain = new Float64Array(DV); this.delay = new Int32Array(DV); this.fade = new Float64Array(DV);
    this.ord = new Float64Array(DV); this.o = 0;
    this.bl = new Array(DV).fill(null); this.br = new Array(DV).fill(null); this.rr = 0; // recorded kit: the hit's L / R
  }
  setKit(kit) { this.kit = kit; }
  active() { for (let v = 0; v < DV; v++) if (this.lane[v] >= 0) return true; return false; }
  trigger(lane, vel, delay = 0) {
    const K = this.kit, rec = K && K.rec && K.rec[lane];
    if (!K || (!rec && !K.bufs[lane])) return;
    if (lane === 3) for (let v = 0; v < DV; v++) if (this.lane[v] === 4 && this.fade[v] === 0) this.fade[v] = 1; // closed hat chokes the open one
    let v = -1, bo = Infinity;
    for (let q = 0; q < DV; q++) { if (this.lane[q] < 0) { v = q; break; } if (this.ord[q] < bo) { bo = this.ord[q]; v = q; } }
    vel = Math.max(0.05, Math.min(1, vel));
    this.lane[v] = lane; this.pos[v] = 0; this.gain[v] = Math.pow(vel, 1.3); this.delay[v] = delay; this.fade[v] = 0; this.ord[v] = ++this.o;
    this.bl[v] = null; this.br[v] = null;
    if (rec) { // the softest recorded layer at least this loud; within a layer the level follows the velocity a little
      let k = 0; while (k < rec.length - 1 && rec[k].v < vel) k++;
      const L = rec[k], h = L.rr[(this.rr++) % L.rr.length];
      this.bl[v] = h[0]; this.br[v] = h[1]; this.gain[v] = Math.max(0.35, Math.min(1, Math.pow(vel / L.v, 0.8))) * (K.recGain || 1);
    }
  }
  stop() { for (let v = 0; v < DV; v++) if (this.lane[v] >= 0 && this.fade[v] === 0) this.fade[v] = 1; }
  render(L, R, n) {
    const K = this.kit;
    if (!K) return;
    for (let v = 0; v < DV; v++) {
      const ln = this.lane[v];
      if (ln < 0) continue;
      if (this.bl[v]) { // recorded hit: stereo, the kit position is in the recording
        const A = this.bl[v], B = this.br[v], len = A.length, g = this.gain[v];
        let i = this.delay[v], p = this.pos[v] | 0, fade = this.fade[v];
        this.delay[v] = Math.max(0, i - n);
        for (; i < n; i++) {
          if (p >= len) { this.lane[v] = -1; break; }
          let a = A[p] * g, b = B[p] * g; p++;
          if (fade > 0) { a *= fade; b *= fade; fade -= 0.005; if (fade <= 0) { this.lane[v] = -1; break; } }
          L[i] += a; R[i] += b;
        }
        this.pos[v] = p; this.fade[v] = fade;
        continue;
      }
      const buf = K.bufs[ln], len = buf.length, p0 = DRUM_PAN[ln], gl = Math.cos((p0 + 1) * Math.PI / 4) * Math.SQRT2 * this.gain[v], gr = Math.sin((p0 + 1) * Math.PI / 4) * Math.SQRT2 * this.gain[v];
      let i = this.delay[v], p = this.pos[v] | 0, fade = this.fade[v];
      this.delay[v] = Math.max(0, i - n);
      for (; i < n; i++) {
        if (p >= len) { this.lane[v] = -1; break; }
        let x = buf[p++];
        if (fade > 0) { x *= fade; fade -= 0.005; if (fade <= 0) { this.lane[v] = -1; break; } }
        L[i] += x * gl; R[i] += x * gr;
      }
      this.pos[v] = p; this.fade[v] = fade;
    }
  }
}
