// Guitar synth (pitch pedal modes 'synth' / 'synthbass', GuitarSynth in src/dsp_common.js): the square follows the played
// note over the whole neck (the bass mode an octave lower), starts with no latency, stays silent on hiss, the filter opens
// on each pick, little aliasing, about the dry level through the amp, cheap. Run: node tests/test_synth.mjs
import { loadDsp } from './node_dsp.mjs';
const D = loadDsp(['dsp_common.js', 'dsp_tube.js', 'dsp_tonestack.js', 'dsp_amp.js', 'dsp_nam.js', 'worklet.js'], { Function }, ['GuitarSynth', 'PitchTrack']);
const AmpP = D.registry['gitamp-amp'], FS = 48000;
let seed = 9; const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296 * 2 - 1; };
let fails = 0;
const check = (name, ok, info) => { console.log((ok ? 'OK  ' : 'FAIL') + ' ' + name + (info !== undefined ? '  ' + JSON.stringify(info) : '')); if (!ok) fails++; };
const r1 = (v) => +v.toFixed(1);
// a plucked note with a strong 2nd harmonic (the hard case for a square-up) and a little hiss before it
function note(f, len = 1.2, start = 0.1, amp = 0.3) {
  const n = Math.round((start + len) * FS), x = new Float32Array(n), s = Math.round(start * FS);
  for (let i = 0; i < n; i++) x[i] = 0.0002 * rnd();
  for (let i = s; i < n; i++) {
    const t = (i - s) / FS, e = Math.min(1, t / 0.002) * Math.exp(-t / 0.8);
    x[i] += amp * e * (Math.sin(2 * Math.PI * f * t) + 0.8 * Math.sin(4 * Math.PI * f * t + 0.7) + 0.4 * Math.sin(6 * Math.PI * f * t) + 0.25 * Math.sin(8 * Math.PI * f * t + 1.1));
  }
  return x;
}
function synth(x, bass = false, filter = 5, sweep = 5) {
  const s = new D.GuitarSynth(FS), tr = new D.PitchTrack(FS); s.set(bass, filter, sweep);
  const y = new Float32Array(x.length); for (let i = 0; i < x.length; i++) y[i] = s.run(x[i], tr.run(x[i])); return y;
}
function period(y, a, b, fmin = 30, fmax = 1500) { // the fundamental by autocorrelation (normalised), first strong peak
  const A = Math.round(a * FS), N = Math.round((b - a) * FS), lo = Math.floor(FS / fmax), hi = Math.ceil(FS / fmin);
  const c = []; for (let l = lo; l <= hi; l++) { let s = 0, e1 = 0, e2 = 0; for (let i = 0; i < N; i++) { const p = y[A + i], q = y[A + i + l]; s += p * q; e1 += p * p; e2 += q * q; } c.push(s / Math.sqrt(e1 * e2 + 1e-20)); }
  const mx = Math.max(...c); for (let k = 1; k < c.length - 1; k++) if (c[k] > 0.9 * mx && c[k] >= c[k - 1] && c[k] >= c[k + 1]) return FS / (lo + k);
  return 0;
}
const rms = (y, a, b) => { let s = 0; const A = Math.round(a * FS), B = Math.round(b * FS); for (let i = A; i < B; i++) s += y[i] * y[i]; return Math.sqrt(s / (B - A)); };
const db = (v) => 20 * Math.log10(v + 1e-12);

const NOTES = [82.41, 110, 146.8, 196, 246.9, 329.6, 440, 659.3, 880];
const lead = [], bass = [];
for (const f of NOTES) {
  const x = note(f);
  const yl = synth(x), g = (fr) => { let re = 0, im = 0; for (let i = Math.round(0.3 * FS); i < Math.round(0.6 * FS); i++) { re += yl[i] * Math.cos(2 * Math.PI * fr * i / FS); im += yl[i] * Math.sin(2 * Math.PI * fr * i / FS); } return Math.hypot(re, im); };
  lead.push([f, period(yl, 0.3, 0.5), db(g(f) / g(f / 2))]); bass.push([f, period(synth(x, true), 0.3, 0.5)]);
}
const cents = (a, b) => 1200 * Math.log2(a / b);
check('lead: tracks every note (low E to A5), the note itself louder than the octave below it', lead.every(([f, g, l]) => g > 0 && Math.abs(cents(g, f / 2)) < 30 && l > 3), lead.map(([f, g, l]) => r1(l)));
check('bass: an octave below the note', bass.every(([f, g]) => g > 0 && Math.abs(cents(g, f / 2)) < 30), bass.map(([f, g]) => r1(g)));

{ // no latency: sound within 4 ms of the pick
  const x = note(196), y = synth(x); const s = Math.round(0.1 * FS); let k = s; while (k < y.length && Math.abs(y[k]) < 0.01) k++;
  check('starts within 4 ms of the pick', (k - s) / FS < 0.004, r1((k - s) / FS * 1000) + ' ms');
  check('silent on hiss before the note', db(rms(y, 0.02, 0.09)) < -70, r1(db(rms(y, 0.02, 0.09))));
}
{ // the filter opens on the pick and closes as the note decays (Sweep 10), stays put at Sweep 0
  const bright = (y, t) => { const A = Math.round(t * FS), N = 2400; let hi = 0, all = 0, p = 0; for (let i = A; i < A + N; i++) { const d = y[i] - p; p = y[i]; hi += d * d; all += y[i] * y[i]; } return hi / (all + 1e-20); };
  const x = note(110, 2), s10 = synth(x, false, 3, 10), s0 = synth(x, false, 3, 0);
  const r10 = bright(s10, 0.13) / bright(s10, 1.6), r0 = bright(s0, 0.13) / bright(s0, 1.6);
  check('Sweep opens the filter on each pick (brighter at the attack than in the tail)', r10 > 4 && r0 < 2, { sweep10: r1(r10), sweep0: r1(r0) });
  const f2 = synth(x, false, 9, 0), f0 = synth(x, false, 1, 0);
  check('Filter knob: higher = brighter', bright(f2, 0.5) > 3 * bright(f0, 0.5), { f9: +bright(f2, 0.5).toFixed(4), f1: +bright(f0, 0.5).toFixed(4) });
}
{ // aliasing: energy away from the harmonics of a high note, filter wide open
  const f = 659.3, x = note(f, 1), y = synth(x, false, 10, 0), A = Math.round(0.3 * FS), N = 9600;
  let harm = 0, other = 0;
  for (let b = 1; b < N / 2; b += 1) {
    const fr = b * FS / N; if (fr > 20000) break;
    let re = 0, im = 0; for (let i = 0; i < N; i++) { const w = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / N), v = y[A + i] * w, ph = 2 * Math.PI * b * i / N; re += v * Math.cos(ph); im -= v * Math.sin(ph); }
    const e = re * re + im * im, hn = fr / (f / 2); // harmonics of the octave below too (the sub square)
    if (Math.abs(hn - Math.round(hn)) * (f / 2) < 15) harm += e; else other += e;
    if (b > 400) b += 3; // coarser above ~2 kHz, enough to see aliases
  }
  check('little aliasing on a high note (inharmonic energy)', db(Math.sqrt(other / harm)) < -30, r1(db(Math.sqrt(other / harm))) + ' dB');
}
{ // through the amp: about the dry level at Mix 100; a chord stays finite
  const AMP = { model: 'jc', gain: 2, bass: 5, mid: 5, treble: 5, presence: 5, depth: 2, master: 5, level: 5, pa: 'auto', geq: [0, 0, 0, 0, 0] };
  const P = (pitch) => ({ input: { gain: 0 }, gate: { on: false }, comp: { on: false }, wah: { on: false }, drive: { on: false }, pitch, amp: AMP });
  const run = (p, x) => { const pr = new AmpP({ processorOptions: { params: p } }), out = new Float32Array(x.length); for (let i = 0; i + 128 <= x.length; i += 128) pr.process([[x.subarray(i, i + 128)]], [[out.subarray(i, i + 128)]], {}); return out; };
  const x = note(146.8, 1.5), dry = run(P({ on: false }), x);
  for (const m of ['synth', 'synthbass']) {
    const w = run(P({ on: true, mode: m, mix: 100, filter: 5, sweep: 5 }), x), d = db(rms(w, 0.15, 1.4)) - db(rms(dry, 0.15, 1.4));
    check(`${m}: level through the amp within ±4 dB of the dry guitar`, Math.abs(d) < 4, r1(d));
  }
  const ch = new Float32Array(note(110).length); const a = note(110), b = note(164.8), c = note(220); for (let i = 0; i < ch.length; i++) ch[i] = 0.6 * (a[i] + b[i] + c[i]);
  const w = run(P({ on: true, mode: 'synth', mix: 100 }), ch); let pk = 0; for (const v of w) pk = Math.max(pk, Math.abs(v));
  check('a chord: finite, no blow-up', Number.isFinite(pk) && pk < 4, +pk.toFixed(2));
  const t0 = performance.now(); run(P({ on: true, mode: 'synth', mix: 100 }), x); const ts = performance.now() - t0;
  const t1 = performance.now(); run(P({ on: false }), x); const to = performance.now() - t1;
  check('cheap next to the amp', ts < to * 1.3 + 40, { synth: Math.round(ts), off: Math.round(to) });
}
console.log(fails ? fails + ' FAILED' : 'ALL OK');
process.exit(fails ? 1 : 0);
