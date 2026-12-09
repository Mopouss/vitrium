// ---------------- chords of a song (practice player) ----------------
// Spliced into app.js at //@PLAYER@ before player.js (shares its scope). An estimate, and it says so: major and minor
// chords from a chromagram (FFT, the song's own tuning, chord templates with their overtones, a bass weighting), smoothed
// over time (Viterbi), plus the key. Clean guitar or piano with bass comes out well; dense mixes with distorted guitars,
// 7th / sus chords and lots of passing notes fool it. Runs on its own thread (a worker made from chordAnalyze's text).
// chordAnalyze must stay self-contained (no outside names): its source text is the worker.
function chordAnalyze(x, rate) {
  // 1) mono -> about 11-12 kHz (low-pass FIR, every D-th sample)
  const D = Math.max(1, Math.round(rate / 11025)), fs = rate / D, TAPS = 63, h = new Float32Array(TAPS), fc = 0.45 / D;
  let hs = 0;
  for (let i = 0; i < TAPS; i++) { const m = i - (TAPS - 1) / 2, s = m === 0 ? 2 * fc : Math.sin(2 * Math.PI * fc * m) / (Math.PI * m); h[i] = s * (0.42 - 0.5 * Math.cos(2 * Math.PI * i / (TAPS - 1)) + 0.08 * Math.cos(4 * Math.PI * i / (TAPS - 1))); hs += h[i]; }
  for (let i = 0; i < TAPS; i++) h[i] /= hs;
  const n = Math.floor(x.length / D), y = new Float32Array(n);
  for (let j = 0; j < n; j++) { const c = j * D; let a = 0; for (let i = 0; i < TAPS; i++) { const k = c + i - 31; if (k >= 0 && k < x.length) a += x[k] * h[i]; } y[j] = a; }
  // 2) FFT frames
  const N = 4096, HOP = 1024, win = new Float32Array(N);
  for (let i = 0; i < N; i++) win[i] = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / N);
  const re = new Float64Array(N), im = new Float64Array(N), rev = new Uint32Array(N);
  for (let i = 0, j = 0; i < N; i++) { rev[i] = j; let bit = N >> 1; while (j & bit) { j ^= bit; bit >>= 1; } j |= bit; }
  const fft = () => {
    for (let i = 0; i < N; i++) { const j = rev[i]; if (j > i) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; } }
    for (let len = 2; len <= N; len <<= 1) {
      const ang = -2 * Math.PI / len, wr = Math.cos(ang), wi = Math.sin(ang), half = len >> 1;
      for (let i = 0; i < N; i += len) {
        let cr = 1, ci = 0;
        for (let k = 0; k < half; k++) {
          const a = i + k, b = a + half, xr = re[b] * cr - im[b] * ci, xi = re[b] * ci + im[b] * cr;
          re[b] = re[a] - xr; im[b] = im[a] - xi; re[a] += xr; im[a] += xi;
          const t = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = t;
        }
      }
    }
  };
  const frames = Math.max(0, Math.floor((n - N) / HOP) + 1), K = N >> 1, mags = [], energy = new Float32Array(frames);
  const kMin = Math.floor(38 * N / fs), kMax = Math.min(K - 2, Math.ceil(1100 * N / fs));
  let tuneC = 0, tuneS = 0;
  for (let f = 0; f < frames; f++) {
    for (let i = 0; i < N; i++) { re[i] = y[f * HOP + i] * win[i]; im[i] = 0; }
    fft();
    const m = new Float32Array(kMax + 2); let e = 0;
    for (let k = kMin; k <= kMax + 1; k++) { m[k] = Math.sqrt(re[k] * re[k] + im[k] * im[k]); e += m[k] * m[k]; }
    mags.push(m); energy[f] = e;
    // the song's tuning: where strong peaks sit between the semitones (a circular mean)
    if (f % 2 === 0) {
      let top = 0; for (let k = kMin; k <= kMax; k++) if (m[k] > top) top = m[k];
      for (let k = Math.max(kMin, Math.ceil(80 * N / fs)); k <= Math.min(kMax, 1500 * N / fs); k++) {
        if (m[k] < top * 0.2 || m[k] < m[k - 1] || m[k] < m[k + 1]) continue;
        const a = m[k - 1], b = m[k], c = m[k + 1], p = 0.5 * (a - c) / (a - 2 * b + c || 1e-12);
        const midi = 69 + 12 * Math.log2((k + p) * fs / N / 440), d = midi - Math.round(midi);
        tuneC += b * Math.cos(2 * Math.PI * d); tuneS += b * Math.sin(2 * Math.PI * d);
      }
    }
  }
  const tuning = Math.atan2(tuneS, tuneC) / (2 * Math.PI); // semitones, -0.5 .. 0.5
  // 3) chroma (65-1100 Hz: less of the overtones of distorted guitars and of the voice) and bass chroma (38-250 Hz) per frame
  const pcOf = new Int8Array(kMax + 1).fill(-1), wOf = new Float32Array(kMax + 1), bassK = Math.floor(250 * N / fs), lowK = Math.ceil(65 * N / fs);
  for (let k = kMin; k <= kMax; k++) {
    const midi = 69 + 12 * Math.log2(k * fs / N / 440) - tuning, r = Math.round(midi);
    pcOf[k] = ((r % 12) + 12) % 12; wOf[k] = Math.max(0, 1 - 2 * Math.abs(midi - r));
  }
  let eMax = 0; for (let f = 0; f < frames; f++) if (energy[f] > eMax) eMax = energy[f];
  const chroma = [], bass = [], silent = new Uint8Array(frames);
  for (let f = 0; f < frames; f++) {
    const m = mags[f], c = new Float32Array(12), b = new Float32Array(12);
    for (let k = kMin; k <= kMax; k++) {
      const v = Math.sqrt(m[k]) * wOf[k];
      if (k >= lowK) c[pcOf[k]] += v;
      if (k <= bassK) b[pcOf[k]] += v;
    }
    chroma.push(c); bass.push(b); silent[f] = energy[f] < eMax * 1e-4 ? 1 : 0;
  }
  // 4) chord templates (24 major / minor triads with their first overtones), correlation per frame
  const T = [];
  for (let q = 0; q < 2; q++) for (let r = 0; r < 12; r++) {
    const t = new Float32Array(12), tones = [r, r + (q ? 3 : 4), r + 7];
    tones.forEach((p, i) => { const w = i === 0 ? 1 : 0.9; [[0, 1], [12, 0.6], [19, 0.36], [24, 0.2], [28, 0.12]].forEach(([iv, a]) => { t[(p + iv) % 12] += w * a; }); });
    const mean = t.reduce((s, v) => s + v, 0) / 12; let nn = 0; for (let i = 0; i < 12; i++) { t[i] -= mean; nn += t[i] * t[i]; } nn = Math.sqrt(nn);
    for (let i = 0; i < 12; i++) t[i] /= nn;
    T.push({ root: r, minor: !!q, t });
  }
  const S = T.length + 1; // the last state: no chord
  const score = [];
  for (let f = 0; f < frames; f++) {
    // a little time smoothing of the chroma first (about a third of a second each side)
    const c = new Float32Array(12), b = new Float32Array(12);
    for (let g = Math.max(0, f - 3); g <= Math.min(frames - 1, f + 3); g++) for (let i = 0; i < 12; i++) { c[i] += chroma[g][i]; b[i] += bass[g][i]; }
    const mean = c.reduce((s, v) => s + v, 0) / 12; let nn = 0; for (let i = 0; i < 12; i++) { c[i] -= mean; nn += c[i] * c[i]; } nn = Math.sqrt(nn) || 1;
    const bMax = Math.max(...b) || 1;
    const sc = new Float32Array(S);
    for (let j = 0; j < T.length; j++) { let s = 0; for (let i = 0; i < 12; i++) s += c[i] * T[j].t[i]; sc[j] = s / nn + 0.15 * b[T[j].root] / bMax; }
    sc[S - 1] = silent[f] ? 1.5 : 0.1;
    score.push(sc);
  }
  // 5) Viterbi: a change of chord costs something, so short flickers go away
  const PEN = 0.35, back = [], cur = new Float32Array(S);
  if (frames) cur.set(score[0]);
  for (let f = 1; f < frames; f++) {
    let best = 0; for (let j = 1; j < S; j++) if (cur[j] > cur[best]) best = j;
    const bk = new Uint8Array(S), nx = new Float32Array(S);
    for (let j = 0; j < S; j++) { const stay = cur[j], jump = cur[best] - PEN; if (stay >= jump) { nx[j] = stay + score[f][j]; bk[j] = j; } else { nx[j] = jump + score[f][j]; bk[j] = best; } }
    back.push(bk); cur.set(nx);
  }
  const path = new Uint8Array(frames);
  if (frames) { let j = 0; for (let k = 1; k < S; k++) if (cur[k] > cur[j]) j = k; path[frames - 1] = j; for (let f = frames - 1; f > 0; f--) path[f - 1] = back[f - 1][path[f]]; }
  // 6) segments in seconds (a frame's middle), with how sure each one is (its average score)
  const tOf = (f) => (f * HOP + N / 2) / fs, segs = [];
  for (let f = 0; f < frames; f++) {
    const j = path[f], last = segs[segs.length - 1];
    if (last && last.j === j) { last.f1 = f; last.sum += score[f][j]; last.n++; continue; }
    segs.push({ j, f0: f, f1: f, sum: score[f][j], n: 1 });
  }
  const out = segs.map((s, i) => ({ t0: i ? tOf(s.f0) - HOP / 2 / fs : 0, t1: i < segs.length - 1 ? tOf(s.f1) + HOP / 2 / fs : x.length / rate,
    root: s.j < T.length ? T[s.j].root : -1, minor: s.j < T.length ? T[s.j].minor : false, conf: Math.max(0, Math.min(1, s.sum / s.n)) }));
  // 7) the key: the chroma of the whole song against the Krumhansl-Kessler profiles
  const tot = new Float32Array(12); for (let f = 0; f < frames; f++) if (!silent[f]) for (let i = 0; i < 12; i++) tot[i] += chroma[f][i];
  const MAJ = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88], MIN = [6.33, 2.68, 3.52, 5.38, 2.6, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17];
  const corr = (a, b) => { const ma = a.reduce((s, v) => s + v, 0) / 12, mb = b.reduce((s, v) => s + v, 0) / 12; let s = 0, sa = 0, sb = 0; for (let i = 0; i < 12; i++) { s += (a[i] - ma) * (b[i] - mb); sa += (a[i] - ma) ** 2; sb += (b[i] - mb) ** 2; } return s / Math.sqrt(sa * sb || 1); };
  let key = { root: 0, minor: false, conf: -1 };
  for (let r = 0; r < 12; r++) for (const [prof, minor] of [[MAJ, false], [MIN, true]]) {
    const p = prof.map((_, i) => prof[(i - r + 12) % 12]), c = corr(tot, p);
    if (c > key.conf) key = { root: r, minor, conf: c };
  }
  // the profile mixes a key up with its relative one (A minor / C major) easily: decide between the two by the chords –
  // how long the tonic chord sounds, whether the song starts or ends on it, and in minor a major V (the raised leading tone)
  const voiced = out.filter((s) => s.root >= 0), vt = voiced.reduce((s, q) => s + q.t1 - q.t0, 0);
  if (vt > 0) {
    const share = (root, minor) => voiced.reduce((s, q) => s + (q.root === root && q.minor === minor ? q.t1 - q.t0 : 0), 0) / vt;
    const fit = (root, minor, picked) => {
      const is = (q) => q && q.root === root && q.minor === minor;
      return share(root, minor) + (is(voiced[0]) ? 0.1 : 0) + (is(voiced[voiced.length - 1]) ? 0.1 : 0) + (picked ? 0.05 : 0) + (minor && share((root + 7) % 12, false) > 0.03 ? 0.1 : 0);
    };
    const rel = key.minor ? { root: (key.root + 3) % 12, minor: false } : { root: (key.root + 9) % 12, minor: true };
    if (fit(rel.root, rel.minor, false) > fit(key.root, key.minor, true)) key = { ...rel, conf: key.conf };
  }
  return { tuning: Math.round(tuning * 100), key, segs: out };
}

const CH_NAMES = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];
const chName = (root, minor, shift) => (root < 0 ? 'N.C.' : CH_NAMES[(root + (shift || 0) + 120) % 12] + (minor ? 'm' : ''));
let chWorkerUrl = '';
function chordsOf(L, R, rate) { // -> Promise of chordAnalyze's result (on its own thread)
  const x = new Float32Array(L.length);
  for (let i = 0; i < x.length; i++) x[i] = 0.5 * (L[i] + R[i]);
  if (!chWorkerUrl) chWorkerUrl = URL.createObjectURL(new Blob(['self.onmessage = (e) => { try { self.postMessage({ r: (' + chordAnalyze.toString() + ')(e.data.x, e.data.rate) }); } catch (err) { self.postMessage({ err: String(err && err.message || err) }); } };'], { type: 'application/javascript' }));
  return new Promise((resolve, reject) => {
    const w = new Worker(chWorkerUrl);
    w.onmessage = (e) => { w.terminate(); if (e.data.err) reject(new Error(e.data.err)); else resolve(e.data.r); };
    w.onerror = (e) => { w.terminate(); reject(new Error(e.message || 'worker')); };
    w.postMessage({ x, rate }, [x.buffer]);
  });
}
