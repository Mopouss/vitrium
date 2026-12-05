// ===================== Vitrium Studio – sounds made from scratch =====================
// Drum kits, the piano and the one-shot effects library are synthesized here (no samples from anyone else,
// so everything stays GPL-clean). Made once per sample rate, in the engine's main thread, and handed to the
// audio thread as SharedArrayBuffers.
import { Biquad, Reverb, mtof } from './studio_dsp.mjs';

const TAU = 2 * Math.PI;
const sharedF32 = (n) => new Float32Array(new SharedArrayBuffer(4 * Math.max(1, n)));
function rng(seed) { let s = seed >>> 0 || 1; return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296 * 2 - 1; }; }
function normalize(b, peak) { let m = 0; for (let i = 0; i < b.length; i++) m = Math.max(m, Math.abs(b[i])); if (m > 0) { const g = peak / m; for (let i = 0; i < b.length; i++) b[i] *= g; } return b; }
function trimTail(b, rate) { // cut the silent end, with a short fade
  let e = b.length; while (e > 1 && Math.abs(b[e - 1]) < 2e-4) e--;
  e = Math.min(b.length, e + Math.round(0.005 * rate));
  const out = sharedF32(e); out.set(b.subarray(0, e));
  const f = Math.min(e, Math.round(0.004 * rate)); for (let i = 0; i < f; i++) out[e - 1 - i] *= i / f;
  return out;
}
const filt = (type, f, q, db, rate) => { const b = new Biquad(); b.set(type, f, q, db, rate); return b; };

// ---------------- drums ----------------
// voice recipes; every kit sets its own numbers. Lanes: kick, snare, clap, hhc, hho, tom1, tom2, tom3, crash, ride
function kick(rate, o, R) {
  const n = Math.round(o.len * rate), b = new Float32Array(n);
  const click = filt('bp', o.clickF, 0.8, 0, rate), lp = filt('lp', o.tone, 0.7, 0, rate);
  let ph = 0, ph2 = 0;
  for (let i = 0; i < n; i++) {
    const t = i / rate;
    const f = o.f1 + (o.f0 - o.f1) * Math.exp(-t / o.sweep);
    ph += f / rate; ph2 += f * 1.6 / rate;
    const body = Math.sin(TAU * ph) * Math.exp(-t / o.dec) + o.mode2 * Math.sin(TAU * ph2) * Math.exp(-t / (o.dec * 0.3));
    const beater = click.run(R()) * o.click * Math.exp(-t / 0.004);
    b[i] = lp.run(body * (o.drive ? Math.tanh(body * o.drive) / Math.tanh(o.drive) : 1) + beater);
  }
  return b;
}
function snare(rate, o, R) {
  const n = Math.round(o.len * rate), b = new Float32Array(n);
  const wires = filt('bp', o.wireF, 0.55, 0, rate), wires2 = filt('hp', 1800, 0.7, 0, rate), stick = filt('bp', 3500, 1.2, 0, rate);
  let p1 = 0, p2 = 0;
  for (let i = 0; i < n; i++) {
    const t = i / rate, drop = 1 + 0.25 * Math.exp(-t / 0.01);
    p1 += o.f * drop / rate; p2 += o.f * 1.84 * drop / rate;
    const head = (Math.sin(TAU * p1) + 0.55 * Math.sin(TAU * p2)) * Math.exp(-t / o.headDec);
    const wn = wires2.run(wires.run(R())) * Math.exp(-t / o.wireDec) * (1 - Math.exp(-t / 0.0015));
    const st = stick.run(R()) * Math.exp(-t / 0.003);
    b[i] = o.head * head + o.wire * wn * 2.2 + o.stick * st;
  }
  return b;
}
function clap(rate, o, R) {
  const n = Math.round(o.len * rate), b = new Float32Array(n), bp = filt('bp', o.f, 1.1, 0, rate);
  const bursts = [0, 0.011, 0.021, 0.034];
  for (let i = 0; i < n; i++) {
    const t = i / rate;
    let e = 0;
    for (const s of bursts) if (t >= s) e += (t - s < 0.012 ? Math.exp(-(t - s) / 0.004) : 0);
    e += Math.exp(-Math.max(0, t - 0.034) / o.tail) * (t >= 0.034 ? 0.55 : 0);
    b[i] = bp.run(R()) * e;
  }
  return b;
}
const METAL = [205.3, 304.4, 369.6, 522.7, 540.0, 800.0];
function hat(rate, o, R) {
  const n = Math.round(o.len * rate), b = new Float32Array(n);
  const bp = filt('bp', o.f, 0.9, 0, rate), hp = filt('hp', o.hp, 0.7, 0, rate), hp2 = filt('hp', o.hp, 0.7, 0, rate);
  const ph = METAL.map(() => Math.random());
  for (let i = 0; i < n; i++) {
    const t = i / rate;
    let m = 0;
    for (let k = 0; k < 6; k++) { ph[k] += METAL[k] * o.k / rate; m += ph[k] % 1 < 0.5 ? 1 : -1; }
    const x = (m / 6) * (1 - o.noise) + R() * o.noise;
    const env = Math.exp(-t / o.dec) * (1 - Math.exp(-t / 0.0006));
    b[i] = hp2.run(hp.run(bp.run(x))) * env;
  }
  return b;
}
function tom(rate, o, R) {
  const n = Math.round(o.len * rate), b = new Float32Array(n), st = filt('bp', 2200, 1, 0, rate);
  const modes = [[1, 1, 1], [1.59, 0.35, 0.55], [2.14, 0.18, 0.35]];
  const ph = [0, 0, 0];
  for (let i = 0; i < n; i++) {
    const t = i / rate, drop = 1 + o.bend * Math.exp(-t / 0.05);
    let y = 0;
    for (let k = 0; k < 3; k++) { ph[k] += o.f * modes[k][0] * drop / rate; y += modes[k][1] * Math.sin(TAU * ph[k]) * Math.exp(-t / (o.dec * modes[k][2])); }
    b[i] = y + 0.25 * st.run(R()) * Math.exp(-t / 0.004);
  }
  return b;
}
function cymbal(rate, o, R) { // many inharmonic partials + noise: crash (wash) or ride (bell + ping)
  const n = Math.round(o.len * rate), b = new Float32Array(n);
  const P = o.partials, fr = [], am = [], dc = [], ph = [];
  for (let k = 0; k < P; k++) {
    const f = o.fLo * Math.pow(o.fHi / o.fLo, Math.pow((k + 0.5 * (R() + 1)) / P, 1.1));
    fr.push(f); am.push((0.4 + 0.6 * Math.abs(R())) / Math.sqrt(1 + f / 4000)); dc.push(o.dec * (0.35 + 0.65 * Math.abs(R())) * Math.pow(2000 / f, 0.35)); ph.push(Math.random());
  }
  const hp = filt('hp', o.hp, 0.7, 0, rate), nbp = filt('hp', 5000, 0.7, 0, rate);
  const step = 16; // partial amplitudes move slowly: update every 16 samples
  const env = new Float64Array(P), mul = dc.map((d) => Math.exp(-step / (d * rate)));
  for (let k = 0; k < P; k++) env[k] = am[k];
  const rot = fr.map((f) => [Math.cos(TAU * f / rate), Math.sin(TAU * f / rate)]);
  const re = ph.map((p) => Math.cos(TAU * p)), im = ph.map((p) => Math.sin(TAU * p));
  for (let i = 0; i < n; i++) {
    const t = i / rate;
    if (i % step === 0 && i) for (let k = 0; k < P; k++) env[k] *= mul[k];
    let y = 0;
    for (let k = 0; k < P; k++) { const c = rot[k][0], s = rot[k][1], r = re[k] * c - im[k] * s; im[k] = re[k] * s + im[k] * c; re[k] = r; y += r * env[k]; }
    const att = 1 - Math.exp(-t / o.attack);
    const ns = nbp.run(R()) * o.noise * Math.exp(-t / (o.dec * 0.5));
    b[i] = hp.run(y * 0.12 + ns) * att + (o.ping ? o.ping * Math.sin(TAU * o.pingF * t) * Math.exp(-t / 0.6) * 0.3 : 0);
  }
  return b;
}
function room(b, rate, amt, size) { // a little room on acoustic kits
  if (!amt) return b;
  const rv = new Reverb(rate); rv.set(size, 0.5);
  const n = b.length + Math.round(0.45 * rate), out = new Float32Array(n), L = new Float32Array(n), Rr = new Float32Array(n), inp = new Float32Array(n);
  inp.set(b);
  for (let i = 0; i < n; i += 2048) { const m = Math.min(2048, n - i); rv.process(inp.subarray(i, i + m), inp.subarray(i, i + m), L.subarray(i, i + m), Rr.subarray(i, i + m), m); }
  for (let i = 0; i < n; i++) out[i] = inp[i] + amt * 0.5 * (L[i] + Rr[i]);
  return out;
}

// kit name -> recipes. Lanes: kick, snare, clap, hhc, hho, tom1, tom2, tom3, crash, ride
export const KITS = {
  rock: {
    room: 0.28, size: 0.55,
    kick: { len: 0.55, f0: 155, f1: 52, sweep: 0.03, dec: 0.22, mode2: 0.25, click: 0.55, clickF: 2800, tone: 6000, drive: 1.2 },
    snare: { len: 0.4, f: 185, headDec: 0.07, head: 0.8, wireF: 5200, wireDec: 0.16, wire: 0.75, stick: 0.5 },
    clap: { len: 0.4, f: 1300, tail: 0.11 },
    hhc: { len: 0.12, f: 8600, hp: 6500, k: 1.6, dec: 0.035, noise: 0.35 },
    hho: { len: 0.9, f: 8200, hp: 6000, k: 1.6, dec: 0.32, noise: 0.35 },
    tom1: { len: 0.8, f: 210, dec: 0.3, bend: 0.12 }, tom2: { len: 0.9, f: 150, dec: 0.36, bend: 0.12 }, tom3: { len: 1.1, f: 98, dec: 0.45, bend: 0.12 },
    crash: { len: 2.6, partials: 70, fLo: 320, fHi: 11000, dec: 1.1, hp: 380, noise: 0.35, attack: 0.002 },
    ride: { len: 2.4, partials: 46, fLo: 420, fHi: 9000, dec: 1.4, hp: 350, noise: 0.12, attack: 0.001, ping: 0.6, pingF: 2350 },
  },
  metal: {
    room: 0.16, size: 0.45,
    kick: { len: 0.4, f0: 190, f1: 58, sweep: 0.018, dec: 0.13, mode2: 0.15, click: 1.15, clickF: 4200, tone: 9000, drive: 2 },
    snare: { len: 0.35, f: 205, headDec: 0.06, head: 0.85, wireF: 6000, wireDec: 0.12, wire: 0.6, stick: 0.85 },
    clap: { len: 0.35, f: 1500, tail: 0.09 },
    hhc: { len: 0.1, f: 9500, hp: 7500, k: 1.8, dec: 0.028, noise: 0.4 },
    hho: { len: 0.8, f: 9000, hp: 7000, k: 1.8, dec: 0.26, noise: 0.4 },
    tom1: { len: 0.7, f: 230, dec: 0.25, bend: 0.15 }, tom2: { len: 0.8, f: 165, dec: 0.3, bend: 0.15 }, tom3: { len: 1, f: 105, dec: 0.38, bend: 0.15 },
    crash: { len: 2.4, partials: 70, fLo: 400, fHi: 12500, dec: 0.95, hp: 450, noise: 0.45, attack: 0.0015 },
    ride: { len: 2.2, partials: 46, fLo: 480, fHi: 10000, dec: 1.2, hp: 400, noise: 0.15, attack: 0.001, ping: 0.8, pingF: 2600 },
  },
  funk: {
    room: 0.1, size: 0.4,
    kick: { len: 0.35, f0: 140, f1: 60, sweep: 0.022, dec: 0.12, mode2: 0.2, click: 0.6, clickF: 2500, tone: 5000, drive: 0.8 },
    snare: { len: 0.3, f: 240, headDec: 0.05, head: 0.9, wireF: 4800, wireDec: 0.1, wire: 0.55, stick: 0.65 },
    clap: { len: 0.3, f: 1400, tail: 0.07 },
    hhc: { len: 0.09, f: 8000, hp: 6000, k: 1.5, dec: 0.025, noise: 0.3 },
    hho: { len: 0.6, f: 7800, hp: 5800, k: 1.5, dec: 0.2, noise: 0.3 },
    tom1: { len: 0.6, f: 250, dec: 0.22, bend: 0.08 }, tom2: { len: 0.7, f: 185, dec: 0.26, bend: 0.08 }, tom3: { len: 0.8, f: 130, dec: 0.3, bend: 0.08 },
    crash: { len: 2, partials: 60, fLo: 380, fHi: 10500, dec: 0.85, hp: 400, noise: 0.3, attack: 0.002 },
    ride: { len: 2, partials: 40, fLo: 450, fHi: 9000, dec: 1.1, hp: 380, noise: 0.1, attack: 0.001, ping: 0.7, pingF: 2500 },
  },
  jazz: {
    room: 0.35, size: 0.6,
    kick: { len: 0.6, f0: 110, f1: 62, sweep: 0.035, dec: 0.28, mode2: 0.35, click: 0.25, clickF: 1800, tone: 3500, drive: 0 },
    snare: { len: 0.45, f: 260, headDec: 0.12, head: 0.7, wireF: 3800, wireDec: 0.22, wire: 0.5, stick: 0.25 },
    clap: { len: 0.35, f: 1100, tail: 0.1 },
    hhc: { len: 0.14, f: 7200, hp: 5200, k: 1.3, dec: 0.045, noise: 0.25 },
    hho: { len: 1, f: 7000, hp: 5000, k: 1.3, dec: 0.4, noise: 0.25 },
    tom1: { len: 0.9, f: 260, dec: 0.38, bend: 0.06 }, tom2: { len: 1, f: 190, dec: 0.44, bend: 0.06 }, tom3: { len: 1.2, f: 120, dec: 0.55, bend: 0.06 },
    crash: { len: 3, partials: 70, fLo: 260, fHi: 9500, dec: 1.5, hp: 300, noise: 0.25, attack: 0.003 },
    ride: { len: 3, partials: 52, fLo: 300, fHi: 8500, dec: 2, hp: 280, noise: 0.18, attack: 0.001, ping: 0.9, pingF: 2100 },
  },
  electro: {
    room: 0, size: 0,
    kick: { len: 1.1, f0: 140, f1: 46, sweep: 0.05, dec: 0.5, mode2: 0, click: 0.3, clickF: 3000, tone: 2500, drive: 1.6 },
    snare: { len: 0.35, f: 220, headDec: 0.05, head: 0.55, wireF: 6500, wireDec: 0.13, wire: 0.95, stick: 0.2 },
    clap: { len: 0.45, f: 1200, tail: 0.15 },
    hhc: { len: 0.08, f: 10000, hp: 8000, k: 2, dec: 0.02, noise: 0.2 },
    hho: { len: 0.5, f: 9500, hp: 7500, k: 2, dec: 0.17, noise: 0.2 },
    tom1: { len: 0.6, f: 280, dec: 0.25, bend: 0.4 }, tom2: { len: 0.7, f: 200, dec: 0.3, bend: 0.4 }, tom3: { len: 0.8, f: 135, dec: 0.36, bend: 0.4 },
    crash: { len: 1.8, partials: 50, fLo: 500, fHi: 13000, dec: 0.7, hp: 600, noise: 0.6, attack: 0.001 },
    ride: { len: 1.6, partials: 36, fLo: 600, fHi: 11000, dec: 0.9, hp: 500, noise: 0.2, attack: 0.001, ping: 0.6, pingF: 3000 },
  },
};
export const KIT_NAMES = Object.keys(KITS);
const LANE_FN = [['kick', kick, 0.95], ['snare', snare, 0.8], ['clap', clap, 0.7], ['hhc', hat, 0.42], ['hho', hat, 0.45], ['tom1', tom, 0.75], ['tom2', tom, 0.78], ['tom3', tom, 0.82], ['crash', cymbal, 0.55], ['ride', cymbal, 0.5]];
const kitCache = new Map();
export function makeKit(name, rate) {
  const key = name + '@' + rate;
  if (kitCache.has(key)) return kitCache.get(key);
  const K = KITS[name] || KITS.rock;
  const bufs = LANE_FN.map(([lane, fn, peak], i) => {
    let b = fn(rate, K[lane], rng(99 + i * 31 + name.charCodeAt(0)));
    if (lane !== 'crash' && lane !== 'ride') b = room(b, rate, K.room, K.size);
    return trimTail(normalize(b, peak), rate);
  });
  const kit = { name, bufs };
  kitCache.set(key, kit);
  return kit;
}

// ---------------- piano (additive, inharmonic strings, two-stage decay, hammer) ----------------
const pianoCache = new Map();
const PIANO_ROOTS = []; for (let m = 23; m <= 107; m += 5) PIANO_ROOTS.push(m);
function pianoNote(midi, rate) {
  const f0 = mtof(midi);
  const secs = midi < 45 ? 5.5 : midi < 72 ? 4.2 : midi < 90 ? 2.8 : 1.8;
  const n = Math.round(secs * rate), b = new Float32Array(n);
  const B = Math.max(3e-5, Math.min(8e-3, 1.4e-4 * Math.pow(2, (midi - 48) / 14)));
  const T60 = Math.max(1.2, 14 * Math.pow(2, -(midi - 21) / 22)); // low notes ring long
  const strings = midi < 32 ? 1 : midi < 45 ? 2 : 3;
  const det = [0, 0.9, -0.7]; // cents
  const R = rng(midi * 7919);
  const parts = [];
  for (let k = 1; k <= 48; k++) {
    const fk = k * f0 * Math.sqrt(1 + B * k * k);
    if (fk > Math.min(rate * 0.45, 14000)) break;
    const strike = Math.abs(Math.sin(Math.PI * k / 7.3)) * 0.85 + 0.15; // hammer at ~1/7 of the string
    const amp = strike / Math.pow(k, 0.85) * (k === 1 && midi < 40 ? 0.55 : 1);
    const t60 = T60 / (1 + 0.00055 * fk * Math.sqrt(k));
    parts.push({ fk, amp, t60 });
  }
  for (const p of parts) {
    for (let s = 0; s < strings; s++) {
      const f = p.fk * Math.pow(2, det[s] / 1200), w = TAU * f / rate, c = Math.cos(w), sn = Math.sin(w);
      let re = Math.cos(R() * Math.PI), im = Math.sin(R() * Math.PI);
      const a = p.amp / strings;
      // two polarizations: a fast first decay and a slow aftersound
      const k1 = Math.exp(-6.9 / (p.t60 * 0.32 * rate)), k2 = Math.exp(-6.9 / (p.t60 * 1.25 * rate));
      let e1 = a * 0.72, e2 = a * 0.28;
      for (let i = 0; i < n; i++) {
        const r = re * c - im * sn; im = re * sn + im * c; re = r;
        b[i] += r * (e1 + e2);
        e1 *= k1; e2 *= k2;
        if (e1 + e2 < 1e-6) break;
      }
    }
  }
  // hammer thump and a short soundboard knock
  const lp = filt('lp', 900 + f0 * 2, 0.7, 0, rate), bp = filt('bp', 180, 1.5, 0, rate);
  for (let i = 0; i < Math.min(n, Math.round(0.03 * rate)); i++) { const t = i / rate; b[i] += 0.12 * lp.run(R()) * Math.exp(-t / 0.004) + 0.1 * bp.run(R()) * Math.exp(-t / 0.012); }
  // soft attack (a few samples) and end fade
  const at = Math.round(0.0015 * rate); for (let i = 0; i < at; i++) b[i] *= i / at;
  const fe = Math.round(0.3 * rate); for (let i = 0; i < fe; i++) b[n - 1 - i] *= i / fe;
  // equal loudness across the keyboard (a little softer at the top)
  return normalize(b, 0.55 * (midi > 84 ? 0.8 : 1));
}
export function makePiano(rate) {
  if (pianoCache.has(rate)) return pianoCache.get(rate);
  const bufs = PIANO_ROOTS.map((m) => { const b = pianoNote(m, rate), s = sharedF32(b.length + 2); s.set(b); return s; });
  const p = { roots: PIANO_ROOTS.slice(), bufs, rate };
  pianoCache.set(rate, p);
  return p;
}

// ---------------- the one-shot effects library ----------------
// Each makes stereo interleaved audio; some follow the project's tempo (a riser lasts exactly 2 bars).
// sync: length in bars (follows the tempo); lead: it builds up to its end (placed so that it ends at the cursor)
export const FX_LIST = [
  { id: 'crash', sync: 0 }, { id: 'revcrash', sync: 1, lead: true }, { id: 'whooshup', sync: 0 }, { id: 'whooshdown', sync: 0 },
  { id: 'riser', sync: 2, lead: true }, { id: 'downlifter', sync: 1 }, { id: 'impact', sync: 0 }, { id: 'subdrop', sync: 0 },
  { id: 'snareroll', sync: 2, lead: true }, { id: 'laser', sync: 0 }, { id: 'chime', sync: 0 }, { id: 'gong', sync: 0 },
];
function stereoVerb(L, R, rate, wet, size, tail = 2.5) {
  const n = L.length + Math.round(tail * rate), oL = new Float32Array(n), oR = new Float32Array(n), iL = new Float32Array(n), iR = new Float32Array(n);
  iL.set(L); iR.set(R);
  const rv = new Reverb(rate); rv.set(size, 0.4);
  for (let i = 0; i < n; i += 2048) { const m = Math.min(2048, n - i); rv.process(iL.subarray(i, i + m), iR.subarray(i, i + m), oL.subarray(i, i + m), oR.subarray(i, i + m), m); }
  for (let i = 0; i < n; i++) { oL[i] = iL[i] + wet * oL[i]; oR[i] = iR[i] + wet * oR[i]; }
  return [oL, oR];
}
function inter(L, R, peak = 0.8) {
  let e = L.length; while (e > 1 && Math.abs(L[e - 1]) < 2e-4 && Math.abs(R[e - 1]) < 2e-4) e--;
  const d = new Float32Array(2 * e);
  let m = 0; for (let i = 0; i < e; i++) m = Math.max(m, Math.abs(L[i]), Math.abs(R[i]));
  const g = m > 0 ? peak / m : 1, f = Math.min(e, 256);
  for (let i = 0; i < e; i++) { const w = i >= e - f ? (e - i) / f : 1; d[2 * i] = L[i] * g * w; d[2 * i + 1] = R[i] * g * w; }
  return d;
}
export function makeFx(id, rate, bpm, beats = 4) {
  const bar = beats * 60 / bpm, R = rng(4242 + id.length * 13);
  const mk = (sec) => { const n = Math.round(sec * rate); return [new Float32Array(n), new Float32Array(n)]; };
  if (id === 'crash' || id === 'revcrash') {
    const k = makeKit('rock', rate).bufs[8], k2 = cymbal(rate, { ...KITS.metal.crash, len: 2.6 }, rng(77));
    const n = Math.max(k.length, k2.length), L = new Float32Array(n), Rr = new Float32Array(n);
    for (let i = 0; i < n; i++) { const a = k[i] || 0, b = k2[i] || 0; L[i] = a * 0.8 + b * 0.35; Rr[i] = a * 0.35 + b * 0.8; }
    if (id === 'crash') return inter(L, Rr, 0.85);
    // reversed, one bar long so that its peak lands on the next downbeat
    const len = Math.round(bar * rate), oL = new Float32Array(len), oR = new Float32Array(len);
    for (let i = 0; i < len; i++) { const j = len - 1 - i; if (j < n) { oL[i] = L[j]; oR[i] = Rr[j]; } }
    const fi = Math.round(0.2 * len); for (let i = 0; i < fi; i++) { oL[i] *= i / fi; oR[i] *= i / fi; }
    return inter(oL, oR, 0.85);
  }
  if (id === 'whooshup' || id === 'whooshdown') {
    const sec = 1.4, [L, Rr] = mk(sec), up = id === 'whooshup', bL = new Biquad(), bR = new Biquad();
    for (let i = 0; i < L.length; i++) {
      const x = i / L.length, f = up ? 250 * Math.pow(40, x) : 10000 * Math.pow(1 / 40, x);
      if (i % 32 === 0) { bL.set('bp', f, 2.2, 0, rate); bR.set('bp', f * 1.06, 2.2, 0, rate); }
      const env = Math.sin(Math.PI * Math.pow(x, up ? 1.3 : 0.7)), pan = up ? x : 1 - x;
      L[i] = bL.run(R()) * env * (1.2 - pan); Rr[i] = bR.run(R()) * env * (0.2 + pan);
    }
    const [oL, oR] = stereoVerb(L, Rr, rate, 0.35, 0.7, 1.2);
    return inter(oL, oR, 0.8);
  }
  if (id === 'riser') {
    const sec = 2 * bar, [L, Rr] = mk(sec), bL = new Biquad(), bR = new Biquad();
    const ph = [0, 0, 0, 0];
    for (let i = 0; i < L.length; i++) {
      const x = i / L.length, f = 300 * Math.pow(30, x);
      if (i % 32 === 0) { bL.set('hp', f, 0.9, 0, rate); bR.set('hp', f * 1.1, 0.9, 0, rate); }
      const pitch = 110 * Math.pow(2, 2 * x * x), env = Math.pow(x, 1.6);
      let saw = 0; [1, 1.5, 2, 1.005].forEach((m, k) => { ph[k] += pitch * m / rate; saw += 2 * (ph[k] % 1) - 1; });
      const tone = saw * 0.12 * env;
      L[i] = bL.run(R()) * env * 0.9 + tone; Rr[i] = bR.run(R()) * env * 0.9 + tone;
    }
    const [oL, oR] = stereoVerb(L, Rr, rate, 0.3, 0.75, 1.5);
    return inter(oL, oR, 0.75);
  }
  if (id === 'downlifter') {
    const sec = bar, [L, Rr] = mk(sec), bL = new Biquad(), bR = new Biquad();
    let ph = 0;
    for (let i = 0; i < L.length; i++) {
      const x = i / L.length, f = 9000 * Math.pow(1 / 60, x);
      if (i % 32 === 0) { bL.set('lp', f, 1.2, 0, rate); bR.set('lp', f * 0.95, 1.2, 0, rate); }
      ph += 400 * Math.pow(1 / 8, x) / rate;
      const env = Math.pow(1 - x, 1.4), s = Math.sin(TAU * ph) * 0.3;
      L[i] = (bL.run(R()) + s) * env; Rr[i] = (bR.run(R()) + s) * env;
    }
    const [oL, oR] = stereoVerb(L, Rr, rate, 0.4, 0.8, 1.5);
    return inter(oL, oR, 0.75);
  }
  if (id === 'impact' || id === 'subdrop') {
    const sec = id === 'impact' ? 2.2 : 1.8, [L, Rr] = mk(sec), lp = filt('lp', 2500, 0.7, 0, rate);
    let ph = 0;
    for (let i = 0; i < L.length; i++) {
      const t = i / rate;
      const f = id === 'impact' ? 30 + 60 * Math.exp(-t / 0.08) : 25 + 60 * Math.exp(-t / 0.5);
      ph += f / rate;
      const sub = Math.sin(TAU * ph) * Math.exp(-t / (id === 'impact' ? 0.7 : 0.9));
      const hit = id === 'impact' ? lp.run(R()) * Math.exp(-t / 0.05) * 0.8 : 0;
      L[i] = Rr[i] = Math.tanh(1.5 * sub) + hit;
    }
    if (id === 'subdrop') return inter(L, Rr, 0.9);
    const [oL, oR] = stereoVerb(L, Rr, rate, 0.55, 0.85, 2);
    return inter(oL, oR, 0.9);
  }
  if (id === 'snareroll') {
    const sec = 2 * bar, n = Math.round(sec * rate), L = new Float32Array(n), Rr = new Float32Array(n), s = makeKit('rock', rate).bufs[1];
    const beat = 60 / bpm, hits = [];
    const half = Math.max(1, beats / 2);
    for (let e = 0; e < 2 * beats; e++) hits.push([e * beat / 2, 0.3 + e * 0.02]);                      // a bar of eighths,
    for (let q = 0; q < 4 * half; q++) hits.push([bar + q * beat / 4, 0.5 + q * 0.02]);                 // half a bar of sixteenths,
    for (let q = 0; q < 8 * (beats - half); q++) hits.push([bar + half * beat + q * beat / 8, 0.68 + q * 0.015]); // the rest in 32nds
    hits.sort((a, b) => a[0] - b[0]);
    for (const [t, v] of hits) { const o = Math.round(t * rate); for (let i = 0; i < s.length && o + i < n; i++) { L[o + i] += s[i] * v; Rr[o + i] += s[i] * v * 0.9; } }
    const [oL, oR] = stereoVerb(L, Rr, rate, 0.25, 0.6, 1);
    return inter(oL, oR, 0.8);
  }
  if (id === 'laser') {
    const sec = 0.6, [L, Rr] = mk(sec);
    let ph = 0;
    for (let i = 0; i < L.length; i++) {
      const t = i / rate, f = 2600 * Math.exp(-t / 0.09) + 120;
      ph += f / rate;
      const v = (ph % 1 < 0.5 ? 1 : -1) * Math.exp(-t / 0.18) * 0.5;
      L[i] = v; Rr[i] = v * 0.8;
    }
    const lp = filt('lp', 6000, 0.7, 0, rate), lp2 = filt('lp', 6000, 0.7, 0, rate);
    for (let i = 0; i < L.length; i++) { L[i] = lp.run(L[i]); Rr[i] = lp2.run(Rr[i]); }
    const [oL, oR] = stereoVerb(L, Rr, rate, 0.3, 0.6, 1);
    return inter(oL, oR, 0.7);
  }
  if (id === 'chime') {
    const sec = 3, [L, Rr] = mk(sec), notes = [84, 88, 91, 96, 100];
    notes.forEach((m, k) => {
      const f = mtof(m), o = Math.round(k * 0.09 * rate), pan = k / (notes.length - 1);
      for (let i = 0; o + i < L.length; i++) {
        const t = i / rate, v = (Math.sin(TAU * f * t + 1.4 * Math.sin(TAU * f * 3.5 * t) * Math.exp(-t / 0.4))) * Math.exp(-t / 1.1) * 0.3;
        L[o + i] += v * (1 - pan * 0.7); Rr[o + i] += v * (0.3 + pan * 0.7);
      }
    });
    const [oL, oR] = stereoVerb(L, Rr, rate, 0.4, 0.8, 1.5);
    return inter(oL, oR, 0.7);
  }
  if (id === 'gong') {
    const sec = 6, [L, Rr] = mk(sec), modes = [1, 1.47, 1.98, 2.43, 2.91, 3.39, 4.12, 5.01, 6.2], f0 = 82;
    modes.forEach((m, k) => {
      const f = f0 * m * (1 + 0.003 * R()), dec = 4.5 / (1 + k * 0.35), a = 0.5 / (1 + k * 0.4);
      for (let i = 0; i < L.length; i++) {
        const t = i / rate, sw = 1 + 0.012 * Math.exp(-t / 0.8); // a gong's pitch glides a little
        const v = Math.sin(TAU * f * sw * t) * Math.exp(-t / dec) * a * (1 - Math.exp(-t / (0.02 + k * 0.03)));
        L[i] += v * (k % 2 ? 0.7 : 1); Rr[i] += v * (k % 2 ? 1 : 0.7);
      }
    });
    const lp = filt('lp', 3000, 0.7, 0, rate);
    for (let i = 0; i < Math.round(0.02 * rate); i++) { const t = i / rate; const h = lp.run(R()) * Math.exp(-t / 0.006) * 0.4; L[i] += h; Rr[i] += h; }
    const [oL, oR] = stereoVerb(L, Rr, rate, 0.3, 0.85, 2);
    return inter(oL, oR, 0.8);
  }
  throw new Error('unknown effect ' + id);
}
