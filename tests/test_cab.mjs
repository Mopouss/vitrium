// Physics sanity checks for the cabinet / microphone IR synthesizer (run: node tests/test_cab.mjs)
import fs from 'fs';
import vm from 'vm';
import path from 'path';
import { fileURLToPath } from 'url';
const here = path.dirname(fileURLToPath(import.meta.url));
const code = fs.readFileSync(path.join(here, '..', 'src', 'cabsim.js'), 'utf8') + ';globalThis.CabSim=CabSim;';
const ctx = { console, Math, Float64Array, Float32Array, Uint32Array, Array, Object, performance };
vm.createContext(ctx); vm.runInContext(code, ctx);
const C = ctx.CabSim, FS = 48000;
let fails = 0;
const check = (name, ok, info) => { console.log((ok ? 'OK  ' : 'FAIL') + ' ' + name + (info ? '  (' + info + ')' : '')); if (!ok) fails++; };
function spectrum(ir, N = 8192) {
  const re = new Float64Array(N), im = new Float64Array(N);
  for (let i = 0; i < Math.min(N, ir.length); i++) re[i] = ir[i];
  C.fft(re, im, false);
  return (f) => { const k = Math.round(f * N / FS); return 10 * Math.log10(re[k] * re[k] + im[k] * im[k] + 1e-30); };
}
const band = (S, a, b) => { let s = 0, n = 0; for (let f = a; f <= b; f *= 1.05) { s += S(f); n++; } return s / n; };
const mic = (o) => ({ on: true, type: 'd57', x: 0, y: 0, dist: 0.01, tilt: 0, spk: 0, level: 0, ...o });
const cfg = (a, b, extra) => ({ cab: '4x12', speaker: 'v30', align: true, micA: a, micB: b || { on: false }, room: { on: false }, ...extra });
const tone = (o, extra) => { const r = C.build(cfg(mic(o), null, extra), FS); const S = spectrum(r.ir); return { S, hi: band(S, 3000, 6000) - band(S, 300, 1000), lo: band(S, 80, 200) - band(S, 300, 1000), air: band(S, 8000, 12000) - band(S, 300, 1000), r }; };

const center = tone({ x: 0 }), capEdge = tone({ x: 0.25 }), mid = tone({ x: 0.55 }), edge = tone({ x: 0.95 }), off = tone({ x: 1.4 });
console.log('3-6 kHz vs mids (dB): center', center.hi.toFixed(1), '| cap edge', capEdge.hi.toFixed(1), '| mid cone', mid.hi.toFixed(1), '| edge', edge.hi.toFixed(1), '| off speaker', off.hi.toFixed(1));
check('brightness falls from center to edge', center.hi > capEdge.hi && capEdge.hi > mid.hi && mid.hi > edge.hi, '');
check('center vs edge difference 6..25 dB', center.hi - edge.hi > 6 && center.hi - edge.hi < 25, (center.hi - edge.hi).toFixed(1) + ' dB');

// proximity effect on a single speaker (multi-speaker cabs add comb filtering between speakers, which is real)
const one = { cab: '1x12o', speaker: 'greenback' };
const d1 = tone({ x: 0.25, dist: 0.01 }, one), d10 = tone({ x: 0.25, dist: 0.10 }, one), d30 = tone({ x: 0.25, dist: 0.30 }, one);
console.log('1x12: 80-200 Hz vs mids (dB): 1 cm', d1.lo.toFixed(1), '| 10 cm', d10.lo.toFixed(1), '| 30 cm', d30.lo.toFixed(1));
check('bass (proximity) falls with distance', d1.lo > d10.lo && d10.lo > d30.lo, '');

const t0 = tone({ x: 0.25, tilt: 0 }), t45 = tone({ x: 0.25, tilt: 45 });
check('tilted mic is less bright at 8-12 kHz', t45.air < t0.air, (t0.air - t45.air).toFixed(1) + ' dB');

const types = {};
for (const ty of ['d57', 'd421', 'r121', 'c414']) types[ty] = tone({ x: 0.25, type: ty });
console.log('8-12 kHz vs mids per mic:', Object.entries(types).map(([k, v]) => k + ' ' + v.air.toFixed(1)).join(' | '));
check('ribbon darker than 57 above 3 kHz', types.r121.hi < types.d57.hi, '');
check('condenser has most air (8-12 kHz)', types.c414.air > types.d57.air && types.c414.air > types.r121.air, '');

const back = tone({ x: 0, back: true }, { cab: '2x12o', speaker: 'jensen' });
const front = tone({ x: 0.25 }, { cab: '2x12o', speaker: 'jensen' });
check('open back: behind is much darker', front.hi - back.hi > 12, (front.hi - back.hi).toFixed(1) + ' dB');
let pkI = 0; for (let i = 0; i < back.r.ir.length; i++) if (Math.abs(back.r.ir[i]) > Math.abs(back.r.ir[pkI])) pkI = i;
check('open back: polarity inverted', back.r.ir[pkI] < 0, 'peak ' + back.r.ir[pkI].toFixed(3));

const L = tone({ x: -0.45, y: 0 }), Rr = tone({ x: 0.45, y: 0 });
let diff = 0; for (let f = 1500; f < 6000; f *= 1.03) diff = Math.max(diff, Math.abs(L.S(f) - Rr.S(f)));
check('left vs right sound slightly different (1-10 dB somewhere 1.5-6 kHz)', diff > 1 && diff < 10, diff.toFixed(1) + ' dB');
const up = tone({ x: 0.25, y: 0.5, dist: 0.3 }), dn = tone({ x: 0.25, y: -0.5, dist: 0.3 });
let diff2 = 0; for (let f = 200; f < 3000; f *= 1.03) diff2 = Math.max(diff2, Math.abs(up.S(f) - dn.S(f)));
check('up vs down at 30 cm differ (floor reflection, neighbours)', diff2 > 0.5, diff2.toFixed(1) + ' dB');

// two mics: alignment
function xcorrLag(a, b) { let best = -1e9, lag = 0; for (let l = -60; l <= 60; l++) { let s = 0; for (let i = 0; i < 1500; i++) { const j = i + l; if (j >= 0 && j < b.length) s += a[i] * b[j]; } if (s > best) { best = s; lag = l; } } return lag; }
const mA = mic({ x: 0.25, dist: 0.01 }), mB = mic({ x: 0.25, dist: 0.20, type: 'd421' });
const onlyA = C.build(cfg(mA), FS).ir;
const alignedB = C.build(cfg({ ...mA, on: false }, mB, { align: true }), FS).ir;
const naturalAB = C.build(cfg(mA, { ...mB, level: 12 }, { align: false }), FS).ir;
console.log('lag A vs B (aligned):', xcorrLag(onlyA, alignedB), 'samples; natural mix lag of B vs A expected ~', Math.round(0.19 / 343 * FS));
check('align puts both mics at the same time', Math.abs(xcorrLag(onlyA, alignedB)) <= 3, '');

// room mic adds a tail
const withRoom = C.build({ ...cfg(mic({ x: 0.25 })), room: { on: true, level: -6, size: 'medium', dist: 2 } }, FS);
check('room mic makes the IR longer (> 0.3 s)', withRoom.ir.length > 0.3 * FS, (withRoom.ir.length / FS).toFixed(2) + ' s, built in ' + withRoom.ms.toFixed(0) + ' ms');

// level normalisation: passband (200 Hz - 3 kHz) of every configuration ~ 0 dB
const lv = [center, edge, d30, back, types.r121].map((t) => band(t.S, 200, 3000));
check('passband level normalised (all within 0 +-2.5 dB)', lv.every((v) => Math.abs(v) < 2.5), lv.map((v) => v.toFixed(1)).join(', '));

// timing
let worst = 0; for (let i = 0; i < 5; i++) worst = Math.max(worst, C.build(cfg(mic({ x: 0.1 * i }), mic({ x: 0.5, type: 'r121', dist: 0.05 })), FS).ms);
check('two-mic 4x12 build < 150 ms (sandboxed Node is slower than a browser)', worst < 150, worst.toFixed(1) + ' ms');
for (const v of [center, edge, back, withRoom]) { const ir = v.r ? v.r.ir : v.ir; if (ir.some((x) => !(x === x))) { check('no NaN', false); break; } }
console.log(fails ? `${fails} check(s) failed` : 'all cab checks passed');
process.exit(fails ? 1 : 0);
