// The studio compressor (FET style, after the reverb; src/worklet.js FxProcessor, page src/rack.js). The real
// worklet code in Node: off = untouched, the static curve follows Ratio, Input changes how hard it works but not
// how loud it is, the fast attack, Release, parallel Mix, and nothing blows up. Run: node tests/test_scomp.mjs
import { loadDsp } from './node_dsp.mjs';

const D = loadDsp(['dsp_common.js', 'dsp_tube.js', 'dsp_tonestack.js', 'dsp_amp.js', 'dsp_nam.js', 'worklet.js'], { Function }, ['AMPS']);
const FxP = D.registry['gitamp-fx'], FS = 48000;
let fails = 0;
const check = (name, ok, info) => { console.log((ok ? 'OK  ' : 'FAIL') + ' ' + name + (info !== undefined ? '  ' + JSON.stringify(info) : '')); if (!ok) fails++; };
const sine = (n, a, f = 220) => Float32Array.from({ length: n }, (_, i) => a * Math.sin(2 * Math.PI * f * i / FS));
const fxParams = (scomp) => ({ cab: { lowCut: 20, highCut: 20000 }, eq: { on: false }, doubler: { on: false }, mod: { on: false }, delay: { on: false },
  reverb: { on: false }, looper: { level: 100, cmd: 0, act: '' }, master: { volume: 0 }, scomp });
function run(sc, x, pr) {
  pr = pr || new FxP({ processorOptions: { params: fxParams(sc) } });
  const L = new Float32Array(x.length), R = new Float32Array(x.length), gr = [];
  for (let i = 0; i < x.length; i += 128) { pr.process([[x.subarray(i, i + 128)]], [[L.subarray(i, i + 128), R.subarray(i, i + 128)]]); gr.push(pr.scGr); }
  return { L, R, gr, pr };
}
const rms = (x, a = 0, b = x.length) => { let s = 0; for (let i = a; i < b; i++) s += x[i] * x[i]; return Math.sqrt(s / Math.max(1, b - a)); };
const dB = (v) => 20 * Math.log10(v + 1e-12);
const N = 3 * FS, tail = [2.5 * FS, 3 * FS]; // long enough for the automatic makeup (about 1 s) to settle
const SC = (o) => ({ on: true, input: 4, output: 0, attack: 0.2, release: 300, ratio: '4', mix: 100, ...o });

// off: the signal passes untouched
{
  const x = sine(N, 0.2), a = run({ on: false }, x), b = run(undefined, x);
  check('off: the same as without the compressor', Math.abs(dB(rms(a.L, ...tail)) - dB(rms(b.L, ...tail))) < 0.01);
}
// the static curve: of 10 dB more above the threshold, the reduction takes 10 × (1 − 1 / ratio)
const out = (sc, a) => dB(rms(run(sc, sine(N, a)).L, ...tail));
const grOf = (sc, a) => { const g = run(sc, sine(FS, a)).gr; return g[g.length - 1]; };
const dgr = {};
for (const r of ['4', '8', '20', 'all']) dgr[r] = +(grOf(SC({ ratio: r }), 0.5) - grOf(SC({ ratio: r }), 0.158)).toFixed(2);
check('Ratio 4:1: of +10 dB in, about 7.5 dB is taken away (above the threshold)', dgr['4'] > 6.5 && dgr['4'] < 8.5, dgr);
check('8:1 and 20:1 take more, All the most', dgr['8'] > dgr['4'] && dgr['20'] > dgr['8'] && dgr['20'] > 9 && dgr.all >= dgr['20'] - 0.3, dgr);
const quiet = out(SC({}), 0.02) - dB(rms(run({ on: false }, sine(N, 0.02)).L, ...tail));
check('below the threshold it only gives the Input back (level within 1 dB)', Math.abs(quiet) < 1, +quiet.toFixed(2));
// Input: harder, not louder
{
  const a = run(SC({ input: 2 }), sine(N, 0.158)), b = run(SC({ input: 8 }), sine(N, 0.158));
  const grA = a.gr[a.gr.length - 1], grB = b.gr[b.gr.length - 1], lv = dB(rms(b.L, ...tail)) - dB(rms(a.L, ...tail));
  check('more Input = more reduction, about the same loudness (±4 dB)', grB > grA + 6 && Math.abs(lv) < 4, { grA: +grA.toFixed(1), grB: +grB.toFixed(1), level: +lv.toFixed(1) });
}
// attack and release
{
  const x = new Float32Array(N); x.set(sine(N / 2, 0.5), N / 4);
  const fast = run(SC({ release: 50 }), x), slow = run(SC({ release: 1100 }), x);
  const on = N / 4 / 128, fin = fast.gr[Math.floor(on + 60)];
  check('attack: 90 % of the reduction within 3 ms', fast.gr[Math.ceil(on) + 1] > 0.9 * fin, { at3ms: +fast.gr[Math.ceil(on) + 1].toFixed(1), final: +fin.toFixed(1) });
  const off = 3 * N / 4 / 128, t = (g) => { for (let k = Math.ceil(off); k < g.length; k++) if (g[k] < 1) return (k - off) * 128 / FS * 1000; return 9999; };
  check('Release 50 ms lets go much faster than 1100 ms', t(fast.gr) < 200 && t(slow.gr) > 3 * t(fast.gr), { fastMs: Math.round(t(fast.gr)), slowMs: Math.round(t(slow.gr)) });
}
// parallel mix
{
  const x = sine(N, 0.3), dry = run({ on: false }, x), m0 = run(SC({ mix: 0, input: 9 }), x), m50 = run(SC({ mix: 50, input: 9 }), x), m100 = run(SC({ mix: 100, input: 9 }), x);
  const d = (a) => +(dB(rms(a.L, ...tail)) - dB(rms(dry.L, ...tail))).toFixed(2);
  check('Mix 0 = dry, 50 sits between dry and fully compressed', Math.abs(d(m0)) < 0.05 && (d(m50) - d(m0)) * (d(m50) - d(m100)) <= 0, { m0: d(m0), m50: d(m50), m100: d(m100) });
}
// extremes
{
  const x = Float32Array.from({ length: N }, (_, i) => 0.9 * Math.sin(2 * Math.PI * 80 * i / FS) * (i % 9600 < 4800 ? 1 : 0.01));
  const r = run(SC({ ratio: 'all', input: 10, output: 20, attack: 0.02, release: 50 }), x);
  check('all knobs to the limits: finite, the safety limiter holds it', r.L.every(Number.isFinite) && r.L.reduce((m, v) => Math.max(m, Math.abs(v)), 0) <= 1.0001);
}
console.log(fails ? fails + ' FAILED' : 'ALL OK');
process.exit(fails ? 1 : 0);
