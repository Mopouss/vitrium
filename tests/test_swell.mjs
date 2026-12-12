// Swell (gate pedal mode 'swell', src/worklet.js AmpProcessor): every new pick attack starts quiet and rises over the
// Swell time, also on a high-gain amp (the gain rides after the amp); a ringing note does not retrigger it; no click when a
// new note cuts the old one; the plain gate is unchanged. Run: node tests/test_swell.mjs
import { loadDsp } from './node_dsp.mjs';
const D = loadDsp(['dsp_common.js', 'dsp_tube.js', 'dsp_tonestack.js', 'dsp_amp.js', 'dsp_nam.js', 'worklet.js'], { Function }, ['AMPS']);
const AmpP = D.registry['gitamp-amp'], FS = 48000;
let seed = 5; const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296 * 2 - 1; };
const n = FS * 6, ON = [0.5, 2.2, 3.4, 3.9], FREQ = [110, 147, 196, 165];
const x = new Float32Array(n);
for (let i = 0; i < n; i++) x[i] = 0.0002 * rnd(); // a little hiss (about -74 dB)
ON.forEach((t, j) => { // a plucked note: harmonics with a fast attack and a slow decay, cut by the next note
  const s = Math.round(t * FS), e = j + 1 < ON.length ? Math.round(ON[j + 1] * FS) : n;
  for (let i = s; i < e; i++) {
    const tt = (i - s) / FS, env = Math.min(1, tt / 0.002) * Math.exp(-tt / 0.9);
    let v = 0; for (let h = 1; h <= 6; h++) v += Math.sin(2 * Math.PI * FREQ[j] * h * tt) / h;
    x[i] = (j + 1 < ON.length && i < s + 48 ? x[i] : 0) + 0.25 * env * v;
  }
});
const AMP = (model, gain) => ({ model, gain, bass: 5, mid: 5, treble: 5, presence: 5, depth: 2, master: 5, level: 5, pa: 'auto', geq: [0, 0, 0, 0, 0] });
const P = (gate, amp) => ({ input: { gain: 0 }, gate, comp: { on: false }, wah: { on: false }, pitch: { on: false }, drive: { on: false }, amp });
function run(p) {
  const pr = new AmpP({ processorOptions: { params: p } }), out = new Float32Array(n);
  for (let i = 0; i < n; i += 128) pr.process([[x.subarray(i, i + 128)]], [[out.subarray(i, i + 128)]], {});
  return out;
}
const lev = (y, t, w = 0.02) => { const a = Math.round(t * FS), b = a + Math.round(w * FS); let s = 0; for (let i = a; i < b; i++) s += y[i] * y[i]; return 10 * Math.log10(s / (b - a) + 1e-20); };
const pk = (y, a, b) => { let m = 0; for (let i = Math.round(a * FS); i < Math.round(b * FS); i++) m = Math.max(m, Math.abs(y[i])); return m; };
let fails = 0;
const check = (name, ok, info) => { console.log((ok ? 'OK  ' : 'FAIL') + ' ' + name + (info !== undefined ? '  ' + JSON.stringify(info) : '')); if (!ok) fails++; };
const G = (extra) => ({ on: true, thresh: -62, release: 80, ...extra });
const r = (v) => +v.toFixed(1);

for (const [name, amp] of [['clean amp', AMP('jc', 2)], ['high-gain amp', AMP('5150', 8)]]) {
  const g = run(P(G({ mode: 'gate' }), amp)), s = run(P(G({ mode: 'swell', swell: 600 }), amp));
  for (const t of ON.slice(0, 3)) {
    const d = [0.01, 0.2, 0.4, 0.7].map((dt) => lev(s, t + dt) - lev(g, t + dt));
    check(`${name}, note at ${t} s: quiet at the attack, rising, full after the swell`, d[0] < -20 && d[1] > d[0] + 5 && d[2] > d[1] + 5 && d[2] < -2 && (t > 3 || Math.abs(d[3]) < 1.5), d.map(r)); // the note at 3.4 s lasts only 0.5 s
  }
  const steps = [0.1, 0.25, 0.4, 0.55].map((dt) => lev(s, ON[0] + dt) - lev(g, ON[0] + dt));
  check(`${name}: the swell rises steadily (no retrigger while the note rings)`, steps.every((v, i) => i === 0 || v > steps[i - 1]), steps.map(r));
  const before = pk(s, ON[2] - 0.01, ON[2]), after = pk(s, ON[2], ON[2] + 0.01);
  check(`${name}: a new note fades the old one out, no click (at most ~1 ms of the new attack slips through)`, after <= before * 1.25 + 1e-4, { before: +before.toFixed(3), after: +after.toFixed(3) });
  check(`${name}: notes 0.5 s apart both swell`, lev(s, ON[3] + 0.01) - lev(g, ON[3] + 0.01) < -15, r(lev(s, ON[3] + 0.01) - lev(g, ON[3] + 0.01)));
}
const off = run(P({ on: false, mode: 'swell', swell: 600 }, AMP('jc', 2))), plain = run(P({ on: false }, AMP('jc', 2)));
let same = true; for (let i = 0; i < n; i++) if (off[i] !== plain[i]) { same = false; break; }
check('pedal off in swell mode = no swell, untouched', same);
const gOld = run(P(G({}), AMP('jc', 2))), gNew = run(P(G({ mode: 'gate', swell: 600 }), AMP('jc', 2)));
let same2 = true; for (let i = 0; i < n; i++) if (gOld[i] !== gNew[i]) { same2 = false; break; }
check('gate mode is the old gate, sample for sample', same2);
const fast = run(P(G({ mode: 'swell', swell: 200 }), AMP('jc', 2))), slow = run(P(G({ mode: 'swell', swell: 2000 }), AMP('jc', 2))), ref = run(P(G({ mode: 'gate' }), AMP('jc', 2)));
const f3 = lev(fast, ON[0] + 0.3) - lev(ref, ON[0] + 0.3), s3 = lev(slow, ON[0] + 0.3) - lev(ref, ON[0] + 0.3);
check('the Swell knob sets the time (200 ms full at 0.3 s, 2 s still quiet)', Math.abs(f3) < 1.5 && s3 < -15, { f3: r(f3), s3: r(s3) });
const t0 = performance.now(); run(P(G({ mode: 'swell', swell: 600 }), AMP('jc', 2))); const tSw = performance.now() - t0;
const t1 = performance.now(); run(P(G({ mode: 'gate' }), AMP('jc', 2))); const tGt = performance.now() - t1;
check('costs next to nothing', tSw < tGt * 1.15 + 30, { swell: Math.round(tSw), gate: Math.round(tGt) });
console.log(fails ? fails + ' FAILED' : 'ALL OK');
process.exit(fails ? 1 : 0);
