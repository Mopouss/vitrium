// ===================== Amplifier models =====================
// Each amp is a "recipe": a chain of circuit blocks with approximate, typical component values.
// They are inspired by well-known amp families; they are NOT exact replicas of any product.

// ---- push-pull power amplifier (phase inverter + 2 output tubes, supply sag) ----
const PA_TUBES = {
  EL34: { u0: 0.30, knee: 2.0, mism: 0.94, vfull: 26, vpi: 42, col: [1700, 0.9, 1.2] },
  '6L6': { u0: 0.40, knee: 3.0, mism: 0.97, vfull: 32, vpi: 52, col: [110, 0.8, 0.8] },
  KT88: { u0: 0.42, knee: 3.8, mism: 0.98, vfull: 38, vpi: 60, col: [75, 0.7, 0.8] },
};
const PP_CACHE = {};
function ppTable(name) {
  if (PP_CACHE[name]) return PP_CACHE[name];
  const tb = PA_TUBES[name];
  const g = (u) => { if (u <= 0) return 0; const y = Math.pow(u, 1.5); return y / Math.pow(1 + Math.pow(y, tb.knee), 1 / tb.knee); };
  const pp = (x) => g(tb.u0 + x) - tb.mism * g(tb.u0 - x);
  const h = 1e-5, s0 = (pp(h) - pp(-h)) / (2 * h), p0 = pp(0);
  const n = 4097, X = 5, tab = new Float64Array(n);
  for (let i = 0; i < n; i++) tab[i] = (pp(-X + 2 * X * i / (n - 1)) - p0) / s0;
  return (PP_CACHE[name] = { tab, n, X, inv: (n - 1) / (2 * X) });
}

class PowerAmp {
  constructor(fo) {
    this.fo = fo; this.env = 0; this.h = 1;
    this.atk = 1 - Math.exp(-1 / (0.012 * fo));
    this.rel = 1 - Math.exp(-1 / (0.15 * fo));
    this.setTube('6L6', 0.3);
  }
  setTube(name, sag) {
    const tb = PA_TUBES[name] || PA_TUBES['6L6'];
    this.T = ppTable(PA_TUBES[name] ? name : '6L6');
    this.ivf = 1 / tb.vfull; this.vpi = tb.vpi; this.ivpi = 1 / tb.vpi; this.sag = sag;
  }
  reset() { this.env = 0; this.h = 1; }
  run(v) {
    v = this.vpi * fastTanh(v * this.ivpi);               // phase inverter clipping
    const h = this.h, T = this.T;
    const x = ((v * this.ivf) / h + T.X) * T.inv;          // supply sag lowers the clipping point
    let y;
    if (x <= 0) y = T.tab[0];
    else if (x >= T.n - 1) y = T.tab[T.n - 1];
    else { const i = x | 0, f = x - i; y = T.tab[i] + f * (T.tab[i + 1] - T.tab[i]); }
    y *= h;
    const a = y < 0 ? -y : y;
    this.env += (a > this.env ? this.atk : this.rel) * (a - this.env);
    this.h = 1 / (1 + this.sag * 2 * this.env);
    return y;
  }
}

// ---- amp recipes ----
// stage: 12AX7 common cathode   { Vb, Rp, Rk, Ck, Cc, Rg, Rgs, Cp }
// pot:   gain potentiometer     { R, Cb (bright cap), range (dB at knob 0), Cm (load capacitance) }
// rc:    passive network         { Rs, Cs, Rp, Cp }
// cf:    cathode follower
// ts:    tone stack              { R1..R4, C1..C3, RL }
// geq:   5-band graphic EQ (Mark style)
const AMPS = {
  usclean: {
    name: 'US Clean', pa: '6L6', sag: 0.25, inRs: 34e3,
    master: [-12, 12], gc: 0.55, trim: 8, res: [100, 1.0], depth0: 3, presF: 4500,
    chain: [
      { t: 'stage', Vb: 250, Rp: 100e3, Rk: 1.5e3, Ck: 25e-6, Cc: 1, Rg: 1e6, Rgs: 0 },
      { t: 'ts', R1: 250e3, R2: 250e3, R3: 10e3, R4: 100e3, C1: 250e-12, C2: 100e-9, C3: 47e-9, RL: 1e6 },
      { t: 'pot', R: 1e6, Cb: 0, range: 40, Cm: 100e-12 },
      { t: 'stage', Vb: 250, Rp: 100e3, Rk: 1.5e3, Ck: 25e-6, Cc: 22e-9, Rg: 1e6, Rgs: 0 },
    ],
  },
  britcrunch: {
    name: 'Brit Crunch', pa: 'EL34', sag: 0.35, inRs: 34e3,
    master: [-21, 3], gc: 0.35, trim: 0, res: [110, 1.5], depth0: 4, presF: 3500,
    chain: [
      { t: 'stage', Vb: 290, Rp: 100e3, Rk: 820, Ck: 0.68e-6, Cc: 1, Rg: 1e6, Rgs: 34e3 },
      { t: 'pot', R: 1e6, Cb: 2200e-12, range: 40, Cm: 30e-12 },
      { t: 'rc', Rs: 470e3, Cs: 0, Rp: 1e6, Cp: 100e-12 },
      { t: 'stage', Vb: 300, Rp: 100e3, Rk: 820, Ck: 2.2e-6, Cc: 22e-9, Rg: 1e6, Rgs: 0 },
      { t: 'cf', vpos: 90, vneg: 160 },
      { t: 'ts', R1: 220e3, R2: 1e6, R3: 25e3, R4: 33e3, C1: 470e-12, C2: 22e-9, C3: 22e-9, RL: 1e6 },
    ],
  },
  brit800: {
    name: 'Brit 800', pa: 'EL34', sag: 0.3, inRs: 68e3,
    master: [-21, 3], gc: 0.25, trim: 0, res: [105, 2.0], depth0: 4, presF: 3800,
    chain: [
      { t: 'stage', Vb: 300, Rp: 100e3, Rk: 2.7e3, Ck: 0.68e-6, Cc: 1, Rg: 1e6, Rgs: 68e3 },
      { t: 'rc', Rs: 470e3, Cs: 470e-12, Rp: 1e6, Cp: 20e-12 },
      { t: 'pot', R: 1e6, Cb: 0, range: 40, Cm: 30e-12 },
      { t: 'stage', Vb: 300, Rp: 100e3, Rk: 10e3, Ck: 0, Cc: 22e-9, Rg: 1e6, Rgs: 0 },
      { t: 'stage', Vb: 300, Rp: 100e3, Rk: 820, Ck: 0.68e-6, Cc: 22e-9, Rg: 470e3, Rgs: 0 },
      { t: 'cf', vpos: 85, vneg: 150 },
      { t: 'ts', R1: 220e3, R2: 1e6, R3: 25e3, R4: 33e3, C1: 470e-12, C2: 22e-9, C3: 22e-9, RL: 1e6 },
    ],
  },
  calimark: {
    name: 'Cali Mark', pa: '6L6', sag: 0.3, inRs: 34e3,
    master: [-29, -5], gc: 0.2, trim: 0, res: [95, 1.5], depth0: 3, presF: 4000, geq: true,
    chain: [
      { t: 'stage', Vb: 300, Rp: 150e3, Rk: 1.5e3, Ck: 22e-6, Cc: 1, Rg: 1e6, Rgs: 0 },
      { t: 'ts', R1: 250e3, R2: 250e3, R3: 10e3, R4: 100e3, C1: 750e-12, C2: 47e-9, C3: 22e-9, RL: 1e6 },
      { t: 'pot', R: 1e6, Cb: 0, range: 40, Cm: 30e-12 },
      { t: 'stage', Vb: 300, Rp: 100e3, Rk: 1.5e3, Ck: 0.47e-6, Cc: 22e-9, Rg: 1e6, Rgs: 0 },
      { t: 'rc', Rs: 680e3, Cs: 0, Rp: 220e3, Cp: 0 },
      { t: 'stage', Vb: 300, Rp: 100e3, Rk: 10e3, Ck: 0, Cc: 22e-9, Rg: 1e6, Rgs: 0, Cp: 500e-12 },
      { t: 'stage', Vb: 300, Rp: 100e3, Rk: 2.2e3, Ck: 0.47e-6, Cc: 22e-9, Rg: 470e3, Rgs: 0, Cp: 250e-12 },
      { t: 'geq' },
    ],
  },
  calirecto: {
    name: 'Cali Recto', pa: '6L6', sag: 0.6, inRs: 34e3,
    master: [-18, 6], gc: 0.2, trim: 0, res: [85, 3.0], depth0: 6, presF: 4500,
    chain: [
      { t: 'stage', Vb: 280, Rp: 100e3, Rk: 1.5e3, Ck: 1e-6, Cc: 1, Rg: 1e6, Rgs: 0 },
      { t: 'pot', R: 1e6, Cb: 180e-12, range: 40, Cm: 30e-12 },
      { t: 'stage', Vb: 300, Rp: 100e3, Rk: 1.5e3, Ck: 0.68e-6, Cc: 22e-9, Rg: 1e6, Rgs: 0 },
      { t: 'rc', Rs: 470e3, Cs: 0, Rp: 100e3, Cp: 0 },
      { t: 'stage', Vb: 300, Rp: 100e3, Rk: 10e3, Ck: 0, Cc: 22e-9, Rg: 1e6, Rgs: 0 },
      { t: 'rc', Rs: 220e3, Cs: 0, Rp: 220e3, Cp: 0 },
      { t: 'stage', Vb: 300, Rp: 100e3, Rk: 1.5e3, Ck: 0.47e-6, Cc: 22e-9, Rg: 470e3, Rgs: 0, Cp: 220e-12 },
      { t: 'cf', vpos: 85, vneg: 150 },
      { t: 'ts', R1: 250e3, R2: 250e3, R3: 25e3, R4: 47e3, C1: 500e-12, C2: 22e-9, C3: 22e-9, RL: 1e6 },
    ],
  },
  modern: {
    name: 'Modern', pa: '6L6', sag: 0.2, inRs: 34e3,
    master: [-20, 4], gc: 0.15, trim: 0, res: [90, 2.0], depth0: 4, presF: 5000,
    chain: [
      { t: 'stage', Vb: 300, Rp: 100e3, Rk: 1.8e3, Ck: 0.68e-6, Cc: 1, Rg: 1e6, Rgs: 0 },
      { t: 'pot', R: 1e6, Cb: 0, range: 42, Cm: 30e-12 },
      { t: 'stage', Vb: 300, Rp: 100e3, Rk: 1.5e3, Ck: 0.47e-6, Cc: 4.7e-9, Rg: 1e6, Rgs: 0 },
      { t: 'rc', Rs: 470e3, Cs: 0, Rp: 150e3, Cp: 0 },
      { t: 'stage', Vb: 300, Rp: 100e3, Rk: 10e3, Ck: 0, Cc: 22e-9, Rg: 1e6, Rgs: 0 },
      { t: 'rc', Rs: 220e3, Cs: 0, Rp: 220e3, Cp: 0 },
      { t: 'stage', Vb: 300, Rp: 100e3, Rk: 2.2e3, Ck: 0.68e-6, Cc: 10e-9, Rg: 470e3, Rgs: 0, Cp: 470e-12 },
      { t: 'cf', vpos: 85, vneg: 150 },
      { t: 'ts', R1: 250e3, R2: 1e6, R3: 25e3, R4: 47e3, C1: 470e-12, C2: 22e-9, C3: 22e-9, RL: 1e6 },
    ],
  },
};
const GEQ_F = [80, 240, 750, 2200, 6600];
const potTaper = (p, decades) => (Math.pow(10, decades * p) - 1) / (Math.pow(10, decades) - 1);

// gain potentiometer with optional bright capacitor across its upper part
class GainPot {
  constructor(cfg, Rsrc, fo) { this.c = cfg; this.Rsrc = Rsrc; this.fo = fo; this.f = new IIR1(); this.zout = 1e5; this.set(0.5); }
  set(p) {
    const c = this.c;
    const a = clamp(db2g(-c.range * (1 - p)), 1e-5, 1 - 1e-5);
    const Ru = (1 - a) * c.R + this.Rsrc, Rl = a * c.R;
    this.f.setAnalog([1 / Ru, c.Cb || 0], [1 / Ru + 1 / Rl, (c.Cb || 0) + (c.Cm || 0)], this.fo);
    this.zout = Ru * Rl / (Ru + Rl);
    this.a = a;
  }
  reset() { this.f.reset(); }
  run(x) { return this.f.run(x); }
}
class GraphicEQ {
  constructor(fo) { this.fo = fo; this.b = GEQ_F.map(() => new Biquad()); }
  set(vals) { this.b.forEach((bq, i) => bq.set('peak', this.fo, GEQ_F[i], 0.9, clamp(num(vals && vals[i], 0), -12, 12))); }
  reset() { this.b.forEach((bq) => bq.reset()); }
  run(x) { const b = this.b; return b[4].run(b[3].run(b[2].run(b[1].run(b[0].run(x))))); }
}

class AmpEngine {
  constructor(id, fo) {
    const r = AMPS[id] || AMPS.brit800;
    this.r = r; this.fo = fo;
    this.blocks = []; this.pot = null; this.ts = null; this.geq = null;
    let zout = r.inRs;
    for (const b of r.chain) {
      let blk;
      if (b.t === 'stage') blk = new TubeStage(b, zout, fo);
      else if (b.t === 'pot') { blk = new GainPot(b, zout, fo); this.pot = blk; }
      else if (b.t === 'rc') { blk = new RCNetwork(); blk.set(b.Rs + zout, b.Cs, b.Rp, b.Cp, fo); }
      else if (b.t === 'cf') blk = new CathodeFollower(b);
      else if (b.t === 'ts') { blk = new ToneStack({ ...b, Rsrc: zout }, fo); this.ts = blk; blk.zout = 40e3; }
      else if (b.t === 'geq') { blk = new GraphicEQ(fo); this.geq = blk; blk.zout = zout; }
      this.blocks.push(blk);
      zout = blk.zout || zout;
    }
    this.n = this.blocks.length;
    this.compile();
  }
  setKnobs(a) {
    if (this.pot) this.pot.set(knob01(a.gain));
    if (this.ts) this.ts.set(potTaper(knob01(a.treble), 1.5), potTaper(knob01(a.bass), 1.5), knob01(a.mid));
    if (this.geq) this.geq.set(a.geq);
  }
  // loudness compensation for the gain knob (the pot attenuation), so low gain is not much quieter
  gainComp() { return this.pot ? Math.min(2.5, Math.pow(this.pot.a, -this.r.gc)) : 1; }
  reset() { this.blocks.forEach((b) => b.reset && b.reset()); }
  // the chain is compiled into straight-line code so every call site stays monomorphic (much faster in V8)
  compile() {
    const names = this.blocks.map((_, i) => 'b' + i);
    const body = 'return function(v){' + names.map((nm) => 'v=' + nm + '.run(v);').join('') + 'return v;};';
    try { this.run = new Function(...names, body)(...this.blocks); } catch (e) { /* keep generic loop */ }
  }
  run(v) {
    const B = this.blocks, n = this.n;
    for (let i = 0; i < n; i++) v = B[i].run(v);
    return v;
  }
}
