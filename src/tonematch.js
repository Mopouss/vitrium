// ---------------- tone match ----------------
// Compares the long-term average spectrum of a reference recording with the player's own sound and finds the gains
// of Vitrium's 7-band EQ (peaking filters at 100 … 6400 Hz, Q 1.1, ±12 dB) that move one towards the other.
// Pure functions: no DOM, no audio graph (also loaded by tests/test_tonematch.mjs).
const ToneMatch = (() => {
  const EQ_F = [100, 200, 400, 800, 1600, 3200, 6400], EQ_Q = 1.1, EQ_MAX = 12;
  const N = 8192, HOP = N / 2;
  const POINTS = (() => { const p = []; for (let i = 0; i < 44; i++) p.push(70 * Math.pow(10000 / 70, i / 43)); return p; })();

  // in-place radix-2 FFT (re/im of length N)
  const rev = new Uint32Array(N), cosT = new Float64Array(N / 2), sinT = new Float64Array(N / 2);
  for (let i = 0, bits = Math.log2(N); i < N; i++) { let r = 0; for (let b = 0; b < bits; b++) r |= ((i >> b) & 1) << (bits - 1 - b); rev[i] = r; }
  for (let i = 0; i < N / 2; i++) { cosT[i] = Math.cos(2 * Math.PI * i / N); sinT[i] = -Math.sin(2 * Math.PI * i / N); }
  function fft(re, im) {
    for (let i = 0; i < N; i++) { const j = rev[i]; if (j > i) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; } }
    for (let size = 2; size <= N; size <<= 1) {
      const half = size >> 1, step = N / size;
      for (let s = 0; s < N; s += size) {
        for (let k = 0; k < half; k++) {
          const c = cosT[k * step], si = sinT[k * step], a = s + k, b = a + half;
          const tr = re[b] * c - im[b] * si, ti = re[b] * si + im[b] * c;
          re[b] = re[a] - tr; im[b] = im[a] - ti; re[a] += tr; im[a] += ti;
        }
      }
    }
  }
  const HANN = (() => { const w = new Float64Array(N); for (let i = 0; i < N; i++) w[i] = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / N); return w; })();

  // average power spectrum of a mono signal; frames more than 40 dB below the loudest one (pauses, silence) are skipped
  function averageSpectrum(x, fs) {
    const frames = [];
    for (let s = 0; s + N <= x.length; s += HOP) { let e = 0; for (let i = s; i < s + N; i += 4) e += x[i] * x[i]; frames.push([s, e]); }
    if (!frames.length) return null;
    const top = Math.max(...frames.map((f) => f[1]));
    if (!(top > 0)) return null;
    const pow = new Float64Array(N / 2 + 1), re = new Float64Array(N), im = new Float64Array(N);
    let used = 0;
    for (const [s, e] of frames) {
      if (e < top * 1e-4) continue;
      for (let i = 0; i < N; i++) { re[i] = x[s + i] * HANN[i]; im[i] = 0; }
      fft(re, im);
      for (let k = 0; k <= N / 2; k++) pow[k] += re[k] * re[k] + im[k] * im[k];
      used++;
    }
    for (let k = 0; k <= N / 2; k++) pow[k] /= Math.max(1, used);
    return { fs, pow, frames: used, seconds: x.length / fs };
  }
  // the spectrum in dB at the analysis points, each averaged over 1/3 octave but never narrower than 160 Hz, so a
  // single held note (harmonics far apart in the lows) still lands on a harmonic; deep gaps are floored at -80 dB
  const HALF = (f) => Math.max(f * (Math.pow(2, 1 / 6) - 1), 80);
  function pointsDb(spec) {
    const binHz = spec.fs / N;
    const db = POINTS.map((f) => {
      const half = HALF(f);
      const lo = Math.max(1, Math.floor((f - half) / binHz)), hi = Math.min(N / 2, Math.max(lo, Math.ceil((f + half) / binHz)));
      let s = 0; for (let k = lo; k <= hi; k++) s += spec.pow[k];
      return 10 * Math.log10(s / (hi - lo + 1) + 1e-30);
    });
    const top = Math.max(...db);
    return db.map((v) => Math.max(v, top - 80));
  }
  // magnitude (dB) of the RBJ peaking filter Vitrium's EQ uses, at frequency f
  function peakDb(f0, gain, f, fs = 48000) {
    const A = Math.pow(10, gain / 40), w0 = 2 * Math.PI * f0 / fs, alpha = Math.sin(w0) / (2 * EQ_Q), cw = Math.cos(w0);
    const b0 = 1 + alpha * A, b1 = -2 * cw, b2 = 1 - alpha * A, a0 = 1 + alpha / A, a1 = -2 * cw, a2 = 1 - alpha / A;
    const w = 2 * Math.PI * f / fs, c1 = Math.cos(w), s1 = Math.sin(w), c2 = Math.cos(2 * w), s2 = Math.sin(2 * w);
    const nr = b0 + b1 * c1 + b2 * c2, ni = -(b1 * s1 + b2 * s2), dr = a0 + a1 * c1 + a2 * c2, di = -(a1 * s1 + a2 * s2);
    return 10 * Math.log10((nr * nr + ni * ni) / (dr * dr + di * di));
  }
  // how much each point matters: a full mix also has bass guitar, kick and cymbals, so the far ends count less
  const WEIGHT = POINTS.map((f) => (f < 140 ? 0.25 + 0.75 * Math.max(0, (f - 70) / 70) : f > 5500 ? Math.max(0.2, 1 - (f - 5500) / 4500) : 1));
  // fallback for empty windows: the EQ's response averaged evenly over the window (dB)
  const smoothDb = (f, fn) => { const h = HALF(f); let s = 0; for (let i = 0; i < 24; i++) s += Math.pow(10, fn(Math.max(5, f - h + 2 * h * (i + 0.5) / 24)) / 10); return 10 * Math.log10(s / 24); };
  const WIN = (fs) => POINTS.map((f) => { const binHz = fs / N, half = HALF(f), lo = Math.max(1, Math.floor((f - half) / binHz)); return [lo, Math.min(N / 2, Math.max(lo, Math.ceil((f + half) / binHz)))]; });
  // how EQ gains change the player's own sound at each point: the EQ's response weighted by what is really in each
  // window (a single held note has a few harmonics there, not a flat spectrum)
  function eqEffect(mine, gains) {
    const binHz = mine.fs / N;
    return WIN(mine.fs).map(([lo, hi], i) => {
      let s = 0, w = 0;
      for (let k = lo; k <= hi; k++) {
        const p = mine.pow[k]; if (!(p > 0)) continue;
        let db = 0; for (let b = 0; b < EQ_F.length; b++) if (gains[b]) db += peakDb(EQ_F[b], gains[b], k * binHz, mine.fs);
        s += p * Math.pow(10, db / 10); w += p;
      }
      return w > 0 ? 10 * Math.log10(s / w) : smoothDb(POINTS[i], (x) => EQ_F.reduce((a, f0, b) => a + (gains[b] ? peakDb(f0, gains[b], x, mine.fs) : 0), 0));
    });
  }

  function solve(M, v) { // Gaussian elimination with partial pivoting, M is n x n
    const n = v.length, a = M.map((r, i) => [...r, v[i]]);
    for (let c = 0; c < n; c++) {
      let p = c; for (let r = c + 1; r < n; r++) if (Math.abs(a[r][c]) > Math.abs(a[p][c])) p = r;
      [a[c], a[p]] = [a[p], a[c]];
      for (let r = c + 1; r < n; r++) { const k = a[r][c] / a[c][c]; for (let j = c; j <= n; j++) a[r][j] -= k * a[c][j]; }
    }
    const x = new Array(n).fill(0);
    for (let r = n - 1; r >= 0; r--) { let s = a[r][n]; for (let j = r + 1; j < n; j++) s -= a[r][j] * x[j]; x[r] = s / a[r][r]; }
    return x;
  }
  // ref, mine: results of averageSpectrum. current: the EQ bands the player's sound was captured with.
  // strength 0…1 scales the correction. Returns the new EQ bands, the change and curves for drawing.
  function match(ref, mine, { current = [0, 0, 0, 0, 0, 0, 0], strength = 1 } = {}) {
    const r = pointsDb(ref), m = pointsDb(mine), n = EQ_F.length;
    const diff = r.map((v, i) => Math.max(-30, Math.min(30, v - m[i])));
    // least squares for the 7 gains plus a free level (loudness is not the EQ's job), then one refinement step
    // because a peaking filter's dB response is only nearly linear in its gain
    const basis = EQ_F.map((f0, b) => eqEffect(mine, EQ_F.map((x, j) => (j === b ? 6 : 0))).map((v) => v / 6));
    const fit = (target) => {
      const cols = [...basis, POINTS.map(() => 1)], k = cols.length, M = [...Array(k)].map(() => new Array(k).fill(0)), v = new Array(k).fill(0);
      POINTS.forEach((f, i) => { for (let a = 0; a < k; a++) { v[a] += WEIGHT[i] * cols[a][i] * target[i]; for (let b = 0; b < k; b++) M[a][b] += WEIGHT[i] * cols[a][i] * cols[b][i]; } });
      const lam = 0.03 * M.slice(0, n).reduce((s, row, i) => s + row[i], 0) / n; // keeps neighbouring bands from fighting each other
      for (let a = 0; a < n; a++) M[a][a] += lam;
      return solve(M, v);
    };
    let x = fit(diff);
    const g1 = x.slice(0, n), eff = eqEffect(mine, g1);
    const dx = fit(diff.map((d, i) => d - eff[i] - x[n]));
    const g = g1.map((v, i) => (v + dx[i]) * strength);
    const bands = current.map((c, i) => Math.round(2 * Math.max(-EQ_MAX, Math.min(EQ_MAX, (Number(c) || 0) + g[i]))) / 2);
    const change = bands.map((b, i) => b - (Number(current[i]) || 0));
    const eqCurve = eqEffect(mine, change);
    const wsum = WEIGHT.reduce((a, b) => a + b, 0);
    const centre = (arr) => { const k = arr.reduce((a, v, i) => a + v * WEIGHT[i], 0) / wsum; return arr.map((v) => v - k); };
    return { bands, change, freqs: POINTS.slice(), refDb: centre(r), mineDb: centre(m), afterDb: centre(m.map((v, i) => v + eqCurve[i])), eqCurve, frames: [ref.frames, mine.frames] };
  }
  // how far apart two sounds are (weighted RMS of the dB difference after level matching), for a "closer by" number
  function distance(aDb, bDb) {
    const wsum = WEIGHT.reduce((a, b) => a + b, 0);
    const d = aDb.map((v, i) => v - bDb[i]), mean = d.reduce((a, x, i) => a + x * WEIGHT[i], 0) / wsum;
    return Math.sqrt(d.reduce((a, x, i) => a + WEIGHT[i] * (x - mean) * (x - mean), 0) / wsum);
  }
  return { EQ_F, POINTS, averageSpectrum, pointsDb, peakDb, match, distance };
})();
