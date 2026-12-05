// Fast Node checks of the amp DSP (run: node tests/test_amp.mjs)
import { loadDsp } from './node_dsp.mjs';
const D = loadDsp(['dsp_common.js', 'dsp_tube.js', 'dsp_tonestack.js', 'dsp_amp.js', 'worklet.js'], { Function },
  ['TubeStage', 'tmbAnalog', 'tmbEvalMag', 'bilinear', 'AMPS', 'AmpEngine', 'OctaveDivider']);
let fails = 0;
const check = (name, ok, info) => { console.log((ok ? 'OK  ' : 'FAIL') + ' ' + name + (info ? '  (' + info + ')' : '')); if (!ok) fails++; };
const fo = 192000;

// 1) 12AX7 stage: operating point and gain close to textbook values
{
  const st = new D.TubeStage({ Vb: 300, Rp: 100e3, Rk: 1.5e3, Ck: 25e-6, Cc: 22e-9, Rg: 1e6 }, 40e3, fo);
  let pk = 0;
  for (let i = 0; i < fo; i++) { const y = st.run(i > fo / 2 ? 0.01 * Math.sin(2 * Math.PI * 1000 * i / fo) : 0); if (i > fo * 0.75) pk = Math.max(pk, Math.abs(y)); }
  check('12AX7 100k/1.5k: plate current 0.8-1.1 mA', st.T.ip0 > 0.8e-3 && st.T.ip0 < 1.1e-3, (st.T.ip0 * 1e3).toFixed(2) + ' mA');
  check('12AX7 100k/1.5k: voltage gain 50-65', pk / 0.01 > 50 && pk / 0.01 < 65, (pk / 0.01).toFixed(1));
  const cold = new D.TubeStage({ Vb: 300, Rp: 100e3, Rk: 10e3, Ck: 0, Cc: 22e-9, Rg: 1e6 }, 40e3, fo);
  let mx = -1e9, mn = 1e9;
  for (let i = 0; i < fo; i++) { const y = cold.run(20 * Math.sin(2 * Math.PI * 200 * i / fo)); if (i > fo / 2) { mx = Math.max(mx, y); mn = Math.min(mn, y); } }
  check('cold clipper is strongly asymmetric', mx < 40 && mn < -100, `+${mx.toFixed(0)} / ${mn.toFixed(0)} V`);
}
// 2) tone stack: digital filter matches the circuit
{
  const c = { R1: 220e3, R2: 1e6, R3: 25e3, R4: 33e3, C1: 470e-12, C2: 22e-9, C3: 22e-9, Rsrc: 1000, RL: 1e6 };
  let worst = 0;
  for (const [t, l, m] of [[0.5, 0.15, 0.5], [0.05, 0.9, 0.1], [0.95, 0.02, 0.9]]) {
    const an = D.tmbAnalog(c, t, l, m), d = D.bilinear(an.bs, an.as, fo);
    for (const f of [40, 100, 300, 1000, 3000, 10000]) {
      const w = 2 * Math.PI * f / fo; let nr = 0, ni = 0, dr = 0, di = 0;
      for (let k = 0; k < 4; k++) { nr += d.b[k] * Math.cos(w * k); ni -= d.b[k] * Math.sin(w * k); dr += d.a[k] * Math.cos(w * k); di -= d.a[k] * Math.sin(w * k); }
      worst = Math.max(worst, Math.abs(20 * Math.log10(Math.hypot(nr, ni) / Math.hypot(dr, di)) - 20 * Math.log10(D.tmbEvalMag(c, t, l, m, f))));
    }
  }
  check('tone stack digital vs circuit < 0.05 dB', worst < 0.05, worst.toFixed(4) + ' dB');
}
// 3) gain staging of every amp: clean stays clean, high-gain amps really distort
function thd(id, gain) {
  const e = new D.AmpEngine(id, fo); e.setKnobs({ gain, bass: 5, mid: 5, treble: 5, geq: [0, 0, 0, 0, 0] });
  const N = fo / 4 | 0, out = new Float64Array(N); let k = 0;
  for (let i = 0; i < fo / 2; i++) { const y = e.run(0.3 * Math.sin(2 * Math.PI * 220 * i / fo)); if (i >= fo / 4) out[k++] = y; }
  const n = Math.floor(N / (fo / 220)) * (fo / 220) | 0; let p1 = 0, ph = 0;
  for (let h = 1; h <= 15; h++) { const w = 2 * Math.PI * 220 * h / fo; let re = 0, im = 0; for (let i = 0; i < n; i++) { re += out[i] * Math.cos(w * i); im += out[i] * Math.sin(w * i); } if (h === 1) p1 = re * re + im * im; else ph += re * re + im * im; }
  return 100 * Math.sqrt(ph / p1);
}
check('US Clean at gain 5 is clean (THD < 3 %)', thd('usclean', 5) < 3, thd('usclean', 5).toFixed(1) + ' %');
check('US Clean breaks up at gain 10 (THD > 5 %)', thd('usclean', 10) > 5, thd('usclean', 10).toFixed(1) + ' %');
for (const id of ['brit800', 'calimark', 'calirecto', 'modern']) check(`${id} at gain 7 distorts (THD > 20 %)`, thd(id, 7) > 20, thd(id, 7).toFixed(0) + ' %');
// the newer amp families
for (const id of ['tweed', 'chime', 'ods']) {
  check(`${id} at gain 2 is clean (THD < 3 %)`, thd(id, 2) < 3, thd(id, 2).toFixed(1) + ' %');
  check(`${id} breaks up at gain 9 (THD > 8 %)`, thd(id, 9) > 8, thd(id, 9).toFixed(1) + ' %');
}
check('jc (solid-state clean) stays clean at gain 5 even with a hot signal (THD < 1 %)', thd('jc', 5) < 1, thd('jc', 5).toFixed(2) + ' %');
check('jc clips hard when pushed (gain 10)', thd('jc', 10) > 5, thd('jc', 10).toFixed(1) + ' %');
for (const id of ['citrus', 'hotrod', 'slo', 'm51', 'german', 'ssmetal']) check(`${id} at gain 7 distorts (THD > 20 %)`, thd(id, 7) > 20, thd(id, 7).toFixed(0) + ' %');
// the bass amps: clean at low gain, the tube ones and the DI grind when pushed
for (const id of ['b15', 'svt', 'gkbass', 'bassdi', 'britbass']) check(`${id} (bass) at gain 2 is clean (THD < 3 %)`, thd(id, 2) < 3, thd(id, 2).toFixed(1) + ' %');
for (const id of ['svt', 'bassdi', 'britbass']) check(`${id} (bass) grinds at gain 10 (THD > 8 %)`, thd(id, 10) > 8, thd(id, 10).toFixed(1) + ' %');
check('gkbass (solid-state bass) keeps its headroom at gain 6 (THD < 2 %)', thd('gkbass', 6) < 2, thd('gkbass', 6).toFixed(2) + ' %');
// "bass from guitar": the octave divider follows a plucked note exactly one octave down
{
  const fs = 48000;
  for (const f0 of [82.41, 110, 146.83, 196]) {
    const od = new D.OctaveDivider(fs), n = fs, y = new Float64Array(n);
    for (let i = 0; i < n; i++) { const t = i / fs, env = Math.exp(-t * 1.5); let x = 0; for (let h = 1; h <= 8; h++) x += Math.sin(2 * Math.PI * f0 * h * t) / h; y[i] = od.run(0.3 * env * x); }
    // strongest bin between 30 and 400 Hz over the last half second
    let best = 0, bf = 0;
    for (let f = 30; f <= 400; f += 0.5) { const w = 2 * Math.PI * f / fs; let re = 0, im = 0; for (let i = n / 2; i < n; i++) { re += y[i] * Math.cos(w * i); im += y[i] * Math.sin(w * i); } const m = re * re + im * im; if (m > best) { best = m; bf = f; } }
    check(`octave divider: ${f0} Hz -> ${(f0 / 2).toFixed(1)} Hz`, Math.abs(bf - f0 / 2) < 1.5, bf + ' Hz');
  }
}
// 4) processors run without NaN for every amp
{
  const Amp = D.registry['gitamp-amp'];
  let nan = 0;
  for (const id of Object.keys(D.AMPS)) {
    const p = { input: { gain: 6 }, gate: { on: true }, comp: { on: true }, drive: { on: true, mode: 'dist', drive: 10 }, amp: { model: id, gain: 10, bass: 10, mid: 0, treble: 10, presence: 10, depth: 10, master: 10, level: 10, pa: 'auto', geq: [12, -12, 12, -12, 12] } };
    const a = new Amp({ processorOptions: { params: p } });
    for (let b = 0; b < 200; b++) { const inp = new Float32Array(128).map((_, i) => Math.sin((b * 128 + i) * 0.05)), o = new Float32Array(128); a.process([[inp]], [[o]]); for (const v of o) if (!(v === v) || Math.abs(v) > 10) nan++; }
  }
  check('amp processor: no NaN / runaway with everything maxed', nan === 0, nan + ' bad samples');
}
console.log(fails ? `${fails} check(s) failed` : 'all amp checks passed');
process.exit(fails ? 1 : 0);
