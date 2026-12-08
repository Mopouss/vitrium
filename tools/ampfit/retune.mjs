// keep a factory preset's sound after an amp recipe change: search treble / presence / bass / mid / depth / level
// so the new recipe gives the old spectrum and loudness. node retune.mjs <model> <patch> <preset index in that model's list> <out.json>
import fs from 'fs';
import { SRC, loadAmps, NAM, FS, ltas, BANDS, rms, center } from './lib.mjs';
const [model, patchS, idxS, outF] = process.argv.slice(2);
const src = fs.readFileSync(SRC + 'presets.js', 'utf8');
const FACTORY = new Function('const MIC_DEF = {};\n' + src + '\nreturn FACTORY;')();
const list = FACTORY.filter((p) => p.p.amp && p.p.amp.model === model), pr = list[+idxS];
const x = NAM.refGuitar(2.5 * FS, FS);
function render(Amp, p) {
  const q = JSON.parse(JSON.stringify(p)); q.input = q.input || { gain: 0, nr: 0 };
  const a = new Amp({ processorOptions: { params: q } }), y = new Float32Array(x.length);
  for (let i = 0; i < x.length; i += 128) a.process([[x.subarray(i, i + 128)]], [[y.subarray(i, i + 128)]]);
  return y;
}
const old = loadAmps(), neu = loadAmps(), patch = JSON.parse(patchS);
for (const [path, v] of Object.entries(patch)) { const ks = path.split('.'); let o = neu.AMPS[model]; for (const kk of ks.slice(0, -1)) o = o[kk]; o[ks[ks.length - 1]] = v; }
const B0 = BANDS.findIndex((b) => b >= 79), B1 = BANDS.findIndex((b) => b >= 6300);
const yo = render(old.Amp, pr.p), lo = ltas(yo).slice(B0, B1 + 1), ro = rms(yo);
const P = [['treble', 2], ['presence', 2], ['bass', 2], ['mid', 2], ['depth', 2], ['level', 1]];
let k = Object.fromEntries(P.map(([n]) => [n, pr.p.amp[n]])), evals = 0;
const evalK = (kk) => { evals++; const p = JSON.parse(JSON.stringify(pr.p)); Object.assign(p.amp, kk); const y = render(neu.Amp, p), l = ltas(y).slice(B0, B1 + 1);
  const dL = 20 * Math.log10(rms(y) / ro), c = center(l.map((v, i) => v - lo[i])); return { e: c.reduce((s, v) => s + Math.abs(v), 0) / c.length + 0.5 * Math.abs(dL), tone: c.reduce((s, v) => s + Math.abs(v), 0) / c.length, dL, c }; };
let best = evalK(k); const start = best; const step = Object.fromEntries(P);
while (evals < 160) {
  let moved = false;
  for (const [n] of P) for (const dir of [1, -1]) { const v = Math.round(Math.min(10, Math.max(0, k[n] + dir * step[n])) * 4) / 4; if (v === k[n]) continue; const kk = { ...k, [n]: v }, r = evalK(kk); if (r.e < best.e - 1e-4) { k = kk; best = r; moved = true; break; } }
  if (!moved) { let small = true; for (const [n] of P) { step[n] /= 2; if (step[n] >= 0.25) small = false; } if (small) break; }
}
const res = { name: pr.name, was: Object.fromEntries(P.map(([n]) => [n, pr.p.amp[n]])), now: k, start: { tone: +start.tone.toFixed(2), dL: +start.dL.toFixed(1) }, best: { tone: +best.tone.toFixed(2), dL: +best.dL.toFixed(1) }, evals, bands: best.c.map((v) => +v.toFixed(1)) };
fs.writeFileSync(outF, JSON.stringify(res));
console.log(pr.name.slice(0, 34).padEnd(35), 'tone err', start.tone.toFixed(2), '->', best.tone.toFixed(2), 'dB | level', start.dL.toFixed(1), '->', best.dL.toFixed(1), '|', JSON.stringify(res.was), '->', JSON.stringify(k));
