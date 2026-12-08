// the factory presets of one amp model: old recipe vs a patched one, on Vitrium's reference guitar (amp + pedals, no cab)
import fs from 'fs';
import { SRC, loadAmps, NAM, FS, ltas, BANDS, rms } from './lib.mjs';
const [model, patchS] = process.argv.slice(2);
const src = fs.readFileSync(SRC + 'presets.js', 'utf8');
const FACTORY = new Function('const MIC_DEF = {};\n' + src + '\nreturn FACTORY;')();
const list = FACTORY.filter((p) => p.p.amp && p.p.amp.model === model);
const x = NAM.refGuitar(4 * FS, FS);
function render(Amp, p) {
  const q = JSON.parse(JSON.stringify(p)); q.input = q.input || { gain: 0, nr: 0 };
  const a = new Amp({ processorOptions: { params: q } }), y = new Float32Array(x.length);
  for (let i = 0; i < x.length; i += 128) a.process([[x.subarray(i, i + 128)]], [[y.subarray(i, i + 128)]]);
  return y;
}
const old = loadAmps(), neu = loadAmps();
const patch = JSON.parse(patchS);
for (const [path, v] of Object.entries(patch)) { const ks = path.split('.'); let o = neu.AMPS[model]; for (const kk of ks.slice(0, -1)) o = o[kk]; o[ks[ks.length - 1]] = v; }
const sel = [125, 250, 500, 1000, 2000, 3150, 5000, 8000].map((f) => BANDS.findIndex((b) => b >= f * 0.99));
console.log('band Hz:'.padEnd(46), sel.map((i) => String(Math.round(BANDS[i])).padStart(6)).join(''));
let dl = [];
for (const pr of list) {
  const yo = render(old.Amp, pr.p), yn = render(neu.Amp, pr.p);
  const lo = ltas(yo), ln = ltas(yn), d = 20 * Math.log10(rms(yn) / rms(yo));
  dl.push(d);
  const a = pr.p.amp;
  console.log((pr.name.slice(0, 30) + ' g' + a.gain + ' t' + a.treble + ' p' + a.presence).padEnd(46), sel.map((i) => (ln[i] - lo[i] - d).toFixed(1).padStart(6)).join(''), '  level', d.toFixed(1), 'dB');
}
console.log('mean level change', (dl.reduce((s, v) => s + v, 0) / dl.length).toFixed(2), 'dB (band numbers are after removing it)');
