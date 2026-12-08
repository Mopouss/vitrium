// fit the knobs of one of our amps to a NAM capture of the real amp; print where it still differs
// node tools/ampfit/fit.mjs <capture.nam> <model> <out.json> [recipe patch JSON]
// env: HW = weight of the harmonics (0.6), DEPTH=1 also fits Depth, MAXE = max evaluations, RFIT="name:lo:hi:step,..." fits scalar recipe fields
import fs from 'fs';
import { loadAmps, runAmp, loadCapture, runNam, multiSine, toneDb, TONES, sine, rms, pluck, ltas, BANDS, center, FS } from './lib.mjs';
const [file, model, outF, patchS] = process.argv.slice(2);
const { Amp, AMPS } = loadAmps();
// optional recipe patch for experiments: {"chain.4.R1": 1e6, "master": [-18, 14]}
const patch = patchS ? JSON.parse(patchS) : {};
for (const [path, v] of Object.entries(patch)) { const ks = path.split('.'); let o = AMPS[model]; for (const kk of ks.slice(0, -1)) o = o[kk]; o[ks[ks.length - 1]] = v; }
const HW = +(process.env.HW || 0.6), GEQ = AMPS[model].geq;
const spec = loadCapture(file);
// the test signals (short, so one evaluation of our amp takes about a second)
const MS = multiSine(0.0002, 1.25), PL = pluck(0.25, 1.2), LV = [-40, -26, -14, -6];
const SN = LV.map((d) => sine(Math.pow(10, d / 20), 220, 0.6));
function harm6(y) { const n0 = y.length - Math.round(0.4 * FS), H = []; for (let h = 1; h <= 6; h++) { let r = 0, q = 0; for (let i = n0; i < y.length; i++) { const w = 2 * Math.PI * 220 * h * i / FS; r += y[i] * Math.cos(w); q += y[i] * Math.sin(w); } H.push(Math.hypot(r, q)); }
  return H.slice(1).map((v) => Math.max(-60, 20 * Math.log10(v / H[0] + 1e-12))); }
function feats(run) {
  const tone = center(toneDb(run(MS), MS));
  const lt = center(ltas(run(PL)));
  const ys = SN.map((x) => run(x)), g = ys.map((y, i) => 20 * Math.log10(rms(y, y.length - 19200) / rms(SN[i], SN[i].length - 19200)));
  return { tone, lt, curve: g.map((v) => v - g[0]), harm: harm6(ys[2]) };
}
const ref = feats((x) => runNam(spec, x));
const mad = (a, b) => a.reduce((s, v, i) => s + Math.abs(v - b[i]), 0) / a.length;
function loss(f) { return { tone: mad(f.tone, ref.tone), lt: mad(f.lt, ref.lt), curve: mad(f.curve, ref.curve), harm: mad(f.harm, ref.harm) }; }
const total = (l) => l.tone + l.lt + l.curve + HW * l.harm;
const P = [['inDb', -12, 24, 6], ['gain', 0, 10, 2.5], ['bass', 0, 10, 2.5], ['mid', 0, 10, 2.5], ['treble', 0, 10, 2.5], ['presence', 0, 10, 2.5], ['master', 0, 10, 2.5]].concat(process.env.DEPTH ? [['depth', 0, 10, 2.5]] : []).concat(GEQ ? [0, 1, 2, 3, 4].map((i) => ['g' + i, -12, 12, 6]) : []);
const RF = (process.env.RFIT || '').split(',').filter(Boolean).map((s) => { const [n, lo, hi, st] = s.split(':'); return ['r:' + n, +lo, +hi, +st]; });
P.push(...RF);
let k = { model, inDb: 0, gain: 5, bass: 5, mid: 5, treble: 5, presence: 5, depth: 4, master: 5, ...Object.fromEntries(RF.map(([n, lo, hi]) => [n, n === 'r:otF' ? hi : (n === 'r:hresDb' || n === 'r:otHP') ? lo : (lo + hi) / 2])), g0: 0, g1: 0, g2: 0, g3: 0, g4: 0 }, evals = 0;
const evalK = (kk) => { evals++; for (const [n] of RF) AMPS[model][n.slice(2)] = kk[n]; const f = feats((x) => runAmp(Amp, kk, x)); const l = loss(f); return { l, t: total(l), f }; };
let best = evalK(k); const start = best;
const step = Object.fromEntries(P.map((p) => [p[0], p[3]]));
while (evals < (+process.env.MAXE || (GEQ ? 260 : 170))) {
  let moved = false;
  for (const [n, lo, hi] of P) for (const dir of [1, -1]) {
    const v = Math.min(hi, Math.max(lo, k[n] + dir * step[n])); if (v === k[n]) continue;
    const kk = { ...k, [n]: v }, r = evalK(kk);
    if (r.t < best.t - 1e-4) { k = kk; best = r; moved = true; break; }
  }
  if (!moved) { let small = true; for (const [n] of P) { step[n] /= 2; if (step[n] > (n === 'inDb' ? 0.7 : n.startsWith('r:') ? Math.abs(RF.find((r) => r[0] === n)[3]) / 8 : 0.3)) small = false; } if (small) break; }
}
const res = { model, patch, capture: file.split(/[\/]/).pop(), evals, knobs: k, start: start.l, best: best.l,
  toneDiff: best.f.tone.map((v, i) => [TONES[i], +(v - ref.tone[i]).toFixed(1)]), ltDiff: best.f.lt.map((v, i) => [Math.round(BANDS[i]), +(v - ref.lt[i]).toFixed(1)]),
  curve: { ours: best.f.curve.map((v) => +v.toFixed(1)), real: ref.curve.map((v) => +v.toFixed(1)) }, harm: { ours: best.f.harm.map((v) => +v.toFixed(0)), real: ref.harm.map((v) => +v.toFixed(0)) } };
fs.writeFileSync(outF, JSON.stringify(res, null, 1));
const fx = (l) => Object.entries(l).map(([a, b]) => a + ' ' + b.toFixed(2)).join(', ');
console.log(model, '<-', res.capture, '| evals', evals, '\n  start dB err:', fx(start.l), '\n  best  dB err:', fx(best.l), '\n  knobs', JSON.stringify(k));
