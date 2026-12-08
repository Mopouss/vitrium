// Checks of the effects and pedals (run: node tests/test_fx.mjs) – the real worklet code in Node, no browser.
// Every effect is measured: pitch lands on the right note, the wah sweeps, echoes come at the right time,
// the reverse delay plays backwards, shimmer adds the octave, the looper records and plays, nothing produces NaN.
import { loadDsp } from './node_dsp.mjs';

const D = loadDsp(['dsp_common.js', 'dsp_tube.js', 'dsp_tonestack.js', 'dsp_amp.js', 'dsp_nam.js', 'worklet.js'], { Function }, ['AMPS', 'DRIVE_MODES', 'MOD_MODES', 'DELAY_MODES', 'REVERB_MODES']);
const AmpP = D.registry['gitamp-amp'], FxP = D.registry['gitamp-fx'];
const FS = 48000;
let fails = 0;
const check = (name, ok, info) => { console.log((ok ? 'OK  ' : 'FAIL') + ' ' + name + (info ? '  (' + info + ')' : '')); if (!ok) fails++; };

let seed = 3;
const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296 * 2 - 1; };
const sine = (n, f, a = 0.05) => Float32Array.from({ length: n }, (_, i) => a * Math.sin(2 * Math.PI * f * i / FS));
const noise = (n, a = 0.05) => Float32Array.from({ length: n }, () => a * rnd());
function guitar(n) {
  const x = new Float32Array(n), notes = [82.41, 110, 146.83, 196, 246.94]; let buf, bi = 0;
  for (let i = 0; i < n; i++) {
    if (i % 24000 === 0) { buf = new Float64Array(Math.round(FS / notes[(i / 24000) % notes.length])); for (let k = 0; k < buf.length; k++) buf[k] = rnd(); bi = 0; }
    const j2 = (bi + 1) % buf.length, v = buf[bi]; buf[bi] = 0.498 * (buf[bi] + buf[j2]); bi = j2; x[i] = 0.3 * v;
  }
  return x;
}
const ampParams = (over = {}) => ({ input: { gain: 0 }, gate: { on: false }, comp: { on: false }, drive: { on: false }, wah: { on: false }, pitch: { on: false },
  amp: { model: 'jc', gain: 2, bass: 5, mid: 5, treble: 5, presence: 5, depth: 2, master: 5, level: 5, pa: 'auto', geq: [0, 0, 0, 0, 0] }, ...over });
const fxParams = (over = {}) => ({ cab: { lowCut: 20, highCut: 20000 }, eq: { on: false }, doubler: { on: false }, mod: { on: false }, delay: { on: false },
  reverb: { on: false }, looper: { level: 100, cmd: 0, act: '' }, master: { volume: 0 }, ...over });
function runAmp(p, x) {
  const pr = new AmpP({ processorOptions: { params: p } }), out = new Float32Array(x.length);
  for (let i = 0; i < x.length; i += 128) pr.process([[x.subarray(i, i + 128)]], [[out.subarray(i, i + 128)]]);
  return out;
}
function runFx(p, x, pr) {
  pr = pr || new FxP({ processorOptions: { params: p } });
  const L = new Float32Array(x.length), R = new Float32Array(x.length);
  for (let i = 0; i < x.length; i += 128) pr.process([[x.subarray(i, i + 128)]], [[L.subarray(i, i + 128), R.subarray(i, i + 128)]]);
  return { L, R, pr };
}
const energyAt = (x, f, a = 0, b = x.length) => { let re = 0, im = 0; for (let i = a; i < b; i++) { re += x[i] * Math.cos(2 * Math.PI * f * i / FS); im += x[i] * Math.sin(2 * Math.PI * f * i / FS); } return (re * re + im * im) / (b - a); };
const rms = (x, a = 0, b = x.length) => { let s = 0; for (let i = a; i < b; i++) s += x[i] * x[i]; return Math.sqrt(s / Math.max(1, b - a)); };
const finite = (...arrs) => arrs.every((x) => x.every(Number.isFinite));
const db = (v) => (20 * Math.log10(v + 1e-12)).toFixed(1);

// ---- pitch ----
{
  const x = sine(FS * 1.5, 440, 0.05), a = FS / 2;
  for (const [mode, f, extra] of [['octdown', 220], ['octup', 880], ['fifth', 659.26], ['shift', 523.25, { interval: 3 }], ['shift', 349.23, { interval: -4 }]]) {
    const y = runAmp(ampParams({ pitch: { on: true, mode, mix: 100, interval: 7, ...extra } }), x);
    const eT = energyAt(y, f, a), e0 = energyAt(y, 440, a);
    check(`pitch ${mode}${extra ? ' ' + extra.interval : ''}: 440 Hz -> ${f.toFixed(0)} Hz`, eT > 8 * e0, `target/original ${db(Math.sqrt(eT / Math.max(e0, 1e-20)))} dB`);
  }
  const y = runAmp(ampParams({ pitch: { on: true, mode: 'dual', mix: 100 } }), x);
  check('pitch dual: both octaves present', energyAt(y, 220, a) > 4 * energyAt(y, 440, a) && energyAt(y, 880, a) > 4 * energyAt(y, 440, a));
}
// ---- wah ----
{
  const x = noise(FS, 0.05), cen = (y) => { let num = 0, den = 0; for (let f = 200; f <= 4000; f *= 1.15) { const e = energyAt(y, f, 4800); num += f * e; den += e; } return num / den; };
  const lo = cen(runAmp(ampParams({ wah: { on: true, mode: 'wah', pedal: 0, q: 6, mix: 100 } }), x));
  const hi = cen(runAmp(ampParams({ wah: { on: true, mode: 'wah', pedal: 10, q: 6, mix: 100 } }), x));
  check('wah: pedal down = dark, pedal up = bright', hi > lo * 1.6, `centroid ${lo.toFixed(0)} Hz -> ${hi.toFixed(0)} Hz`);
  const g = guitar(FS * 2);
  for (const mode of ['autowah', 'autofilter']) {
    const y = runAmp(ampParams({ wah: { on: true, mode, pedal: 6, q: 6, rate: 2, mix: 100 } }), g);
    check(`wah ${mode}: sound, no NaN`, finite(y) && rms(y, 4800) > 1e-3, `${db(rms(y, 4800))} dBFS`);
  }
}
// ---- drive modes ----
{
  const g = guitar(FS * 2);
  for (const mode of Object.keys(D.DRIVE_MODES)) {
    const y = runAmp(ampParams({ drive: { on: true, mode, drive: 7, tone: 5, level: 5 }, amp: { ...ampParams().amp, model: 'usclean', gain: 4 } }), g);
    const r = rms(y, 4800);
    check(`drive ${mode}: finite, sensible level`, finite(y) && r > 0.005 && r < 1, `${db(r)} dBFS`);
  }
  // octave fuzz really adds the octave above
  const s = sine(FS, 220, 0.2);
  const yo = runAmp(ampParams({ drive: { on: true, mode: 'octfuzz', drive: 6, tone: 7, level: 5 } }), s), yf = runAmp(ampParams({ drive: { on: true, mode: 'fuzz', drive: 6, tone: 7, level: 5 } }), s);
  check('octave fuzz: stronger 2nd harmonic than plain fuzz', energyAt(yo, 440, 4800) / energyAt(yo, 220, 4800) > 3 * energyAt(yf, 440, 4800) / energyAt(yf, 220, 4800));
}
// ---- modulation ----
{
  const s = sine(FS * 2, 440, 0.2);
  for (const mode of Object.keys(D.MOD_MODES)) {
    const { L, R } = runFx(fxParams({ mod: { on: true, mode, rate: 2, depth: 7, mix: 8 } }), s);
    check(`mod ${mode}: finite, not silent`, finite(L, R) && rms(L, 4800) > 0.02, `L ${db(rms(L, 4800))} dB`);
  }
  const ro = runFx(fxParams({ mod: { on: true, mode: 'rotary', rate: 6, depth: 8, mix: 10 } }), s);
  let diff = 0; for (let i = FS; i < 2 * FS; i++) diff += (ro.L[i] - ro.R[i]) ** 2;
  check('rotary: the two mics differ (stereo movement)', Math.sqrt(diff / FS) > 0.01);
  const ri = runFx(fxParams({ mod: { on: true, mode: 'ring', rate: 0.05 * Math.pow(160, 0.5), depth: 5, mix: 10 } }), s);
  const fc = 30 * Math.pow(2000 / 30, 0.5);
  // killswitch: 4 Hz, full depth, open half the time -> gaps of near silence between bursts of full level
  const st = runFx(fxParams({ mod: { on: true, mode: 'stutter', rate: 4, depth: 10, mix: 5 } }), s);
  const win = 480, lv = []; for (let i = FS; i + win <= 2 * FS; i += win) lv.push(rms(st.L, i, i + win));
  const hi = Math.max(...lv), lo = Math.min(...lv);
  check('killswitch: cuts the sound in rhythm', hi > 0.05 && lo < hi * 0.01, `open ${db(hi)} dB, cut ${db(lo)} dB`);
  check('ring mod: sum and difference tones appear', energyAt(ri.L, 440 + fc, FS) > 20 * energyAt(ri.L, 440, FS), `carrier ${fc.toFixed(0)} Hz`);
}
// ---- delay ----
{
  const T0 = FS / 2; // let the knobs settle first (delay time and levels glide smoothly)
  const imp = new Float32Array(FS * 2); imp[T0] = 0.5;
  for (const mode of ['stereo', 'analog', 'tape']) {
    const { L } = runFx(fxParams({ delay: { on: true, mode, time: 300, feedback: 30, mix: 100, tone: 10 } }), imp);
    let pk = 0, at = 0; for (let i = T0 + 100; i < T0 + FS * 0.6; i++) if (Math.abs(L[i]) > pk) { pk = Math.abs(L[i]); at = i; }
    const ms = (at - T0) / FS * 1000;
    check(`delay ${mode}: first echo after 300 ms`, Math.abs(ms - 300) < (mode === 'stereo' ? 1 : 4), `${ms.toFixed(1)} ms`);
  }
  // reverse: a decaying burst comes back rising
  const burst = new Float32Array(FS * 3); for (let i = 0; i < 0.2 * FS; i++) burst[T0 + i] = 0.3 * rnd() * Math.exp(-i / (0.04 * FS));
  const { L } = runFx(fxParams({ delay: { on: true, mode: 'reverse', time: 400, feedback: 0, mix: 100, tone: 10 } }), burst);
  // look only after the dry hit (the delay adds the echo to the dry signal)
  let best = 0, bestAt = 0; for (let i = T0 + 0.25 * FS; i < T0 + 1.2 * FS; i += 240) { const r = rms(L, i, i + 480); if (r > best) { best = r; bestAt = i; } }
  const before = rms(L, Math.max(0, bestAt - 2400), bestAt), after = rms(L, bestAt + 480, bestAt + 2880);
  check('reverse delay: the decaying hit swells up instead (rises into its peak)', finite(L) && before > 2 * after, `before peak ${db(before)} dB, after ${db(after)} dB`);
}
// ---- reverb ----
{
  const T0 = FS / 2, imp = new Float32Array(FS * 3); imp[T0] = 0.5;
  const tail = {};
  for (const mode of Object.keys(D.REVERB_MODES)) {
    const { L } = runFx(fxParams({ reverb: { on: true, mode, decay: 2, predelay: 0, tone: 6, mix: 100 } }), imp);
    tail[mode] = rms(L, T0 + FS * 0.3, T0 + FS * 0.6);
    check(`reverb ${mode}: finite with a tail`, finite(L) && tail[mode] > 1e-4, `tail ${db(tail[mode])} dB`);
  }
  const s = sine(FS * 2, 440, 0.2);
  const sh = runFx(fxParams({ reverb: { on: true, mode: 'shimmer', decay: 4, predelay: 0, tone: 8, mix: 100 } }), s).L;
  const ha = runFx(fxParams({ reverb: { on: true, mode: 'hall', decay: 4, predelay: 0, tone: 8, mix: 100 } }), s).L;
  const oct = (y) => energyAt(y, 880, FS) / energyAt(y, 440, FS);
  check('shimmer adds the octave above', oct(sh) > 10 * oct(ha), `880/440 shimmer ${db(Math.sqrt(oct(sh)))} dB vs hall ${db(Math.sqrt(oct(ha)))} dB`);
}
// ---- looper ----
{
  const p = fxParams();
  const pr = new FxP({ processorOptions: { params: p } });
  const step = (cmd, act) => { pr.port.onmessage({ data: { type: 'params', params: fxParams({ looper: { level: 100, cmd, act } }) } }); };
  runFx(p, new Float32Array(1280), pr);                        // first params seen
  step(1, 'main');                                              // record
  runFx(p, sine(FS / 2, 330, 0.2), pr);
  step(2, 'main');                                              // close the loop -> play
  const play = runFx(p, new Float32Array(FS), pr);
  check('looper: the recorded phrase plays back on its own', energyAt(play.L, 330, 0, FS) > 1e-4 && rms(play.L) > 0.05, `${db(rms(play.L))} dBFS`);
  step(3, 'stop');
  const stopped = runFx(p, new Float32Array(FS / 4), pr);
  check('looper: stop = silence', rms(stopped.L) < 1e-4);
  step(4, 'main'); step(5, 'clear');
  const cleared = runFx(p, new Float32Array(FS / 4), pr);
  check('looper: clear = silence', rms(cleared.L) < 1e-4);
  const fresh = new FxP({ processorOptions: { params: fxParams({ looper: { level: 100, cmd: 9, act: 'main' } }) } });
  const f2 = runFx(null, sine(FS / 4, 330, 0.2), fresh); runFx(null, new Float32Array(FS / 2), fresh);
  check('looper: a new processor does not replay the last command', fresh.lMode === 0, `mode ${fresh.lMode}`);
}
// ---- everything at once, maxed ----
{
  const g = guitar(FS * 3);
  const a = runAmp(ampParams({ gate: { on: true, thresh: -50 }, comp: { on: true, sustain: 10, attack: 1, level: 12 }, wah: { on: true, mode: 'autowah', pedal: 10, q: 10, mix: 100 },
    pitch: { on: true, mode: 'dual', mix: 100 }, drive: { on: true, mode: 'metal', drive: 10, tone: 10, level: 10 }, amp: { ...ampParams().amp, model: 'm51', gain: 10, bass: 10, mid: 10, treble: 10, master: 10, level: 10 } }), g);
  const { L, R } = runFx(fxParams({ eq: { on: true, bands: [12, 12, 12, 12, 12, 12, 12], level: 12 }, doubler: { on: true, width: 100, time: 40 }, mod: { on: true, mode: 'rotary', rate: 8, depth: 10, mix: 10 },
    delay: { on: true, mode: 'tape', time: 1500, feedback: 95, mix: 100, tone: 10 }, reverb: { on: true, mode: 'shimmer', decay: 10, predelay: 200, tone: 10, mix: 100 }, master: { volume: 12 } }), a);
  let pk = 0; for (let i = 0; i < L.length; i++) pk = Math.max(pk, Math.abs(L[i]), Math.abs(R[i]));
  check('everything maxed: no NaN, the limiter holds', finite(a, L, R) && pk <= 1.0001, `peak ${pk.toFixed(3)}`);
}
// ---- pedal order (state.order) ----
{
  const g = guitar(FS * 2);
  const corr = (a, b, from = 4800, lag = 0) => { let ab = 0, aa = 0, bb = 0; for (let i = from; i < a.length - lag; i++) { ab += a[i] * b[i + lag]; aa += a[i] * a[i]; bb += b[i + lag] * b[i + lag]; } return ab / Math.sqrt(aa * bb + 1e-30); };
  const bestLag = (a, b) => { let best = { c: -2, lag: 0 }; for (let lag = 0; lag <= 64; lag++) { const c = corr(a, b, 4800, lag); if (c > best.c) best = { c, lag }; } return best; };
  // before the amp: a drive moved to the front (nothing else on) still sounds like the drive (own oversampling)
  const drv = { drive: { on: true, mode: 'od', drive: 6, tone: 5, level: 5 } };
  const last = runAmp(ampParams(drv), g), first = runAmp(ampParams({ ...drv, order: { pre: ['drive', 'comp', 'wah', 'pitch'] } }), g);
  const bl = bestLag(last, first);
  check('order: a drive moved to the front alone sounds the same (only its own oversampling delay)', bl.c > 0.99 && bl.lag <= 24 && finite(first), `correlation ${bl.c.toFixed(4)} at ${bl.lag} samples`);
  // wah before / after a fuzz: both work, and they really differ
  const wf = { wah: { on: true, mode: 'autowah', pedal: 7, q: 7, mix: 100 }, drive: { on: true, mode: 'fuzz', drive: 7, tone: 5, level: 5 } };
  const wahFirst = runAmp(ampParams({ ...wf, order: { pre: ['wah', 'drive', 'comp', 'pitch'] } }), g);
  const fuzzFirst = runAmp(ampParams({ ...wf, order: { pre: ['drive', 'wah', 'comp', 'pitch'] } }), g);
  const c1 = corr(wahFirst, fuzzFirst);
  check('order: wah -> fuzz and fuzz -> wah sound different', finite(wahFirst, fuzzFirst) && c1 < 0.95, `correlation ${c1.toFixed(3)}`);
  // unknown / incomplete orders fall back to the standard places
  const junk = runAmp(ampParams({ ...wf, order: { pre: ['bogus', 'wah', 'wah'] } }), g), std = runAmp(ampParams({ ...wf, order: { pre: ['wah', 'comp', 'pitch', 'drive'] } }), g);
  check('order: a broken list is cleaned up (duplicates, unknown ids)', corr(junk, std) > 0.99999, `correlation ${corr(junk, std).toFixed(6)}`);
  // after the cab: delay and reverb alone are linear, so their order matters little; a killswitch after the reverb
  // chops its tail too, before the reverb the tail stays smooth
  const burst = new Float32Array(FS * 2); for (let i = FS * 0.3; i < FS * 0.6; i++) burst[i] = 0.2 * rnd();
  const ks = { mod: { on: true, mode: 'stutter', rate: 6, depth: 10, mix: 5 }, reverb: { on: true, mode: 'hall', decay: 3, predelay: 0, tone: 6, mix: 80 } };
  const env = (x) => { const w = 240, v = []; for (let i = FS * 0.7; i + w < FS * 1.3; i += w) v.push(rms(x, i, i + w)); return Math.min(...v) / Math.max(...v); };
  const ksFirst = runFx(fxParams({ ...ks, order: { post: ['eq', 'doubler', 'mod', 'delay', 'reverb'] } }), burst);
  const ksLast = runFx(fxParams({ ...ks, order: { post: ['eq', 'doubler', 'delay', 'reverb', 'mod'] } }), burst);
  check('order: killswitch after the reverb chops the tail, before it does not', env(ksLast.L) < 0.01 && env(ksFirst.L) > 0.05, `tail min/max ${env(ksLast.L).toFixed(3)} vs ${env(ksFirst.L).toFixed(3)}`);
  // modulation after a ping-pong delay keeps the stereo picture (left and right stay different)
  const pp = { delay: { on: true, mode: 'pingpong', time: 200, feedback: 50, mix: 50, tone: 8 }, mod: { on: true, mode: 'chorus', rate: 1, depth: 5, mix: 5 } };
  const mAfter = runFx(fxParams({ ...pp, order: { post: ['eq', 'doubler', 'delay', 'mod', 'reverb'] } }), g);
  const lr = corr(mAfter.L, mAfter.R);
  check('order: chorus after a ping-pong delay stays stereo', finite(mAfter.L, mAfter.R) && lr < 0.9, `L/R correlation ${lr.toFixed(3)}`);
  // EQ after the doubler works on both sides (the right channel gets its own filters)
  const bands = [12, 0, 0, 0, 0, 0, 0], lowTone = sine(FS, 100, 0.05);
  const eqAfter = runFx(fxParams({ eq: { on: true, bands, level: 0 }, doubler: { on: true, width: 100, time: 18 }, order: { post: ['doubler', 'eq', 'mod', 'delay', 'reverb'] } }), lowTone);
  const eqOff = runFx(fxParams({ eq: { on: false, bands, level: 0 }, doubler: { on: true, width: 100, time: 18 }, order: { post: ['doubler', 'eq', 'mod', 'delay', 'reverb'] } }), lowTone);
  const boostR = rms(eqAfter.R, 9600) / rms(eqOff.R, 9600), boostL = rms(eqAfter.L, 9600) / rms(eqOff.L, 9600);
  check('order: EQ after the doubler boosts both sides', boostL > 3 && boostR > 3, `L x${boostL.toFixed(2)}, R x${boostR.toFixed(2)}`);
}
// ---- spillover: a switched-off delay / reverb rings out (default) or stops at once and never comes back ----
for (const kind of ['delay', 'reverb']) {
  for (const spill of [true, false]) {
    const on = kind === 'delay' ? { delay: { on: true, mode: 'stereo', time: 250, feedback: 50, mix: 50, tone: 6 } } : { reverb: { on: true, mode: 'hall', decay: 3, predelay: 15, tone: 6, mix: 50 } };
    const off = { [kind]: { ...on[kind], on: false } };
    const pr = new FxP({ processorOptions: { params: fxParams({ ...on, spill }) } });
    runFx(null, noise(FS * 0.3, 0.2), pr);
    pr.port.onmessage({ data: { type: 'params', params: fxParams({ ...off, spill }) } });
    const t = runFx(null, new Float32Array(FS), pr), tail = rms(t.L, FS * 0.1, FS * 0.6);
    pr.port.onmessage({ data: { type: 'params', params: fxParams({ ...on, spill }) } });
    const back = runFx(null, new Float32Array(FS / 2), pr), ghost = rms(back.L);
    if (spill) check(`spillover: ${kind} switched off rings out`, tail > 0.005 && finite(t.L, t.R), `tail ${db(tail)} dB`);
    else check(`no spillover: ${kind} stops at once and its old tail never comes back`, tail < 1e-4 && ghost < 1e-6, `tail ${db(tail)} dB, after switching on again ${db(ghost)} dB`);
  }
}
// ---- speed with all effects on ----
{
  const g = guitar(FS * 4), block = 128;
  const ap = new AmpP({ processorOptions: { params: ampParams({ wah: { on: true, mode: 'autowah', pedal: 6, mix: 100 }, pitch: { on: true, mode: 'dual', mix: 50 },
    drive: { on: true, mode: 'muff', drive: 6, tone: 5, level: 5 }, amp: { ...ampParams().amp, model: 'm51', gain: 7 } }) } });
  const fp = new FxP({ processorOptions: { params: fxParams({ mod: { on: true, mode: 'rotary', rate: 6, depth: 7, mix: 8 }, delay: { on: true, mode: 'tape', time: 400, feedback: 40, mix: 30 },
    reverb: { on: true, mode: 'shimmer', decay: 3, mix: 30 } }) } });
  const a = new Float32Array(block), L = new Float32Array(block), R = new Float32Array(block);
  const t0 = performance.now();
  for (let i = 0; i < g.length; i += block) { ap.process([[g.subarray(i, i + block)]], [[a]]); fp.process([[a]], [[L, R]]); }
  const share = (performance.now() - t0) / (g.length / FS * 1000);
  check('speed: all effects on stays well below real time', share < 0.5, `${(100 * share).toFixed(1)} % of real time`);
}

console.log(fails ? `${fails} effect check(s) FAILED` : 'all effect checks passed');
process.exit(fails ? 1 : 0);
