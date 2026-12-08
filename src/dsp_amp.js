// ===================== Amplifier models =====================
// Each amp is a "recipe": a chain of circuit blocks with approximate, typical component values.
// They are inspired by well-known amp families; they are NOT exact replicas of any product.

// ---- push-pull power amplifier (phase inverter + 2 output tubes, supply sag) ----
const PA_TUBES = {
  EL34: { u0: 0.30, knee: 2.0, mism: 0.94, vfull: 26, vpi: 42, col: [1700, 0.9, 1.2] },
  '6L6': { u0: 0.40, knee: 3.0, mism: 0.97, vfull: 32, vpi: 52, col: [110, 0.8, 0.8] },
  KT88: { u0: 0.42, knee: 3.8, mism: 0.98, vfull: 38, vpi: 60, col: [75, 0.7, 0.8] },
  // EL84 (small British combos): run hot, compress early and sound bright
  EL84: { u0: 0.46, knee: 1.6, mism: 0.93, vfull: 22, vpi: 38, col: [2600, 0.9, 1.5] },
  // 6V6 (small American combos): little headroom, soft early break-up
  '6V6': { u0: 0.36, knee: 1.8, mism: 0.92, vfull: 19, vpi: 36, col: [1400, 0.8, 1.2] },
  // 6550 (big tight power stage)
  6550: { u0: 0.42, knee: 3.6, mism: 0.98, vfull: 40, vpi: 62, col: [90, 0.7, 1.0] },
  // solid-state power amp: linear up to the rails, then a hard knee, no supply sag
  SS: { ss: true, vfull: 12, vpi: 90, col: [1000, 0.7, 0] },
};
const PP_CACHE = {};
function ppTable(name) {
  if (PP_CACHE[name]) return PP_CACHE[name];
  const tb = PA_TUBES[name];
  const g = (u) => { if (u <= 0) return 0; const y = Math.pow(u, 1.5); return y / Math.pow(1 + Math.pow(y, tb.knee), 1 / tb.knee); };
  const pp = tb.ss ? (x) => x / Math.pow(1 + Math.pow(Math.abs(x), 8), 1 / 8) : (x) => g(tb.u0 + x) - tb.mism * g(tb.u0 - x);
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
// stage: triode common cathode   { Vb, Rp, Rk, Ck, Cc, Rg, Rgs, Cp, tube ('12AX7' default, '12AT7', '12AY7') }
// ss:    solid-state gain stage { gain (dB), rail (V) }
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
  // ---- more amp families (same building blocks, typical values; approximations, not replicas) ----
  tweed: { // small 1950s American combo: 12AY7 input, cathode-biased 6V6, lots of sag, early break-up
    name: 'Tweed', pa: '6V6', sag: 0.55, inRs: 34e3,
    master: [-14, 10], gc: 0.45, trim: 0, res: [110, 0.8], depth0: 3, presF: 3800,
    chain: [
      { t: 'stage', tube: '12AY7', Vb: 260, Rp: 100e3, Rk: 1.5e3, Ck: 25e-6, Cc: 1, Rg: 1e6, Rgs: 0 },
      { t: 'pot', R: 1e6, Cb: 500e-12, range: 40, Cm: 100e-12 },
      { t: 'stage', Vb: 250, Rp: 100e3, Rk: 1.5e3, Ck: 25e-6, Cc: 22e-9, Rg: 1e6, Rgs: 0 },
      { t: 'ts', R1: 100e3, R2: 1e6, R3: 10e3, R4: 100e3, C1: 500e-12, C2: 22e-9, C3: 22e-9, RL: 1e6 },
    ],
  },
  chime: { // British 2x12 "top boost" combo: bright tone stack, EL84 power stage that breaks up early
    name: 'Brit Chime', pa: 'EL84', sag: 0.45, inRs: 34e3,
    master: [-18, 6], gc: 0.35, trim: 9, res: [120, 1.0], depth0: 2, presF: 5200,
    chain: [
      { t: 'stage', Vb: 270, Rp: 220e3, Rk: 1.5e3, Ck: 25e-6, Cc: 1, Rg: 1e6, Rgs: 0 },
      { t: 'pot', R: 1e6, Cb: 0, range: 40, Cm: 30e-12 },
      { t: 'stage', Vb: 270, Rp: 100e3, Rk: 1.5e3, Ck: 25e-6, Cc: 22e-9, Rg: 1e6, Rgs: 0 },
      { t: 'cf', vpos: 80, vneg: 140 },
      { t: 'ts', R1: 100e3, R2: 1e6, R3: 10e3, R4: 100e3, C1: 50e-12, C2: 22e-9, C3: 22e-9, RL: 1e6 },
    ],
  },
  ods: { // boutique "overdrive special" style: tone stack first, then a smooth, compressed overdrive
    name: 'Boutique OD', pa: '6L6', sag: 0.3, inRs: 34e3,
    master: [-20, 4], gc: 0.25, trim: 5, res: [100, 1.2], depth0: 3, presF: 3600,
    chain: [
      { t: 'stage', Vb: 280, Rp: 100e3, Rk: 1.5e3, Ck: 25e-6, Cc: 1, Rg: 1e6, Rgs: 0 },
      { t: 'ts', R1: 100e3, R2: 250e3, R3: 10e3, R4: 100e3, C1: 470e-12, C2: 22e-9, C3: 22e-9, RL: 1e6 },
      { t: 'pot', R: 1e6, Cb: 0, range: 40, Cm: 30e-12 },
      { t: 'stage', Vb: 300, Rp: 100e3, Rk: 1.5e3, Ck: 0.68e-6, Cc: 22e-9, Rg: 1e6, Rgs: 0 },
      { t: 'rc', Rs: 470e3, Cs: 0, Rp: 470e3, Cp: 100e-12 },
      { t: 'stage', Vb: 300, Rp: 100e3, Rk: 3.3e3, Ck: 0, Cc: 22e-9, Rg: 1e6, Rgs: 0, Cp: 470e-12 },
      { t: 'cf', vpos: 90, vneg: 160 },
    ],
  },
  citrus: { // British "orange" style: fat, mid-forward, hairy EL34 crunch
    name: 'Citrus', pa: 'EL34', sag: 0.4, inRs: 34e3,
    master: [-20, 4], gc: 0.25, trim: 0, res: [100, 2.0], depth0: 4, presF: 3200,
    chain: [
      { t: 'stage', Vb: 300, Rp: 100e3, Rk: 1.5e3, Ck: 22e-6, Cc: 1, Rg: 1e6, Rgs: 0 },
      { t: 'pot', R: 1e6, Cb: 0, range: 40, Cm: 47e-12 },
      { t: 'stage', Vb: 300, Rp: 100e3, Rk: 1.5e3, Ck: 22e-6, Cc: 47e-9, Rg: 1e6, Rgs: 0 },
      { t: 'rc', Rs: 470e3, Cs: 0, Rp: 470e3, Cp: 100e-12 },
      { t: 'stage', Vb: 300, Rp: 100e3, Rk: 2.7e3, Ck: 0, Cc: 22e-9, Rg: 1e6, Rgs: 0 },
      { t: 'cf', vpos: 85, vneg: 150 },
      { t: 'ts', R1: 56e3, R2: 1e6, R3: 25e3, R4: 33e3, C1: 1e-9, C2: 47e-9, C3: 22e-9, RL: 1e6 },
    ],
  },
  hotrod: { // hot-rodded British lead: an extra cascaded stage and a tighter low end
    name: 'Brit Hot Rod', pa: 'EL34', sag: 0.25, inRs: 68e3,
    master: [-22, 2], gc: 0.2, trim: 0, res: [100, 2.5], depth0: 5, presF: 4200,
    chain: [
      { t: 'stage', Vb: 300, Rp: 100e3, Rk: 2.7e3, Ck: 0.68e-6, Cc: 1, Rg: 1e6, Rgs: 68e3 },
      { t: 'rc', Rs: 470e3, Cs: 470e-12, Rp: 1e6, Cp: 20e-12 },
      { t: 'pot', R: 1e6, Cb: 120e-12, range: 42, Cm: 30e-12 },
      { t: 'stage', Vb: 300, Rp: 100e3, Rk: 10e3, Ck: 0, Cc: 6.8e-9, Rg: 1e6, Rgs: 0 },
      { t: 'stage', Vb: 300, Rp: 100e3, Rk: 1.5e3, Ck: 0.68e-6, Cc: 22e-9, Rg: 470e3, Rgs: 0, Cp: 220e-12 },
      { t: 'rc', Rs: 220e3, Cs: 0, Rp: 220e3, Cp: 0 },
      { t: 'stage', Vb: 300, Rp: 100e3, Rk: 820, Ck: 0.68e-6, Cc: 22e-9, Rg: 470e3, Rgs: 0 },
      { t: 'cf', vpos: 85, vneg: 150 },
      { t: 'ts', R1: 220e3, R2: 1e6, R3: 25e3, R4: 33e3, C1: 470e-12, C2: 22e-9, C3: 22e-9, RL: 1e6 },
    ],
  },
  slo: { // American "super lead" style: smooth, singing cascaded preamp, 6L6
    name: 'Super Lead', pa: '6L6', sag: 0.3, inRs: 68e3,
    master: [-22, 2], gc: 0.2, trim: 0, res: [95, 2.0], depth0: 4, presF: 4400,
    chain: [
      { t: 'stage', Vb: 300, Rp: 220e3, Rk: 1.5e3, Ck: 1e-6, Cc: 1, Rg: 1e6, Rgs: 68e3 },
      { t: 'pot', R: 1e6, Cb: 180e-12, range: 42, Cm: 30e-12 },
      { t: 'stage', Vb: 300, Rp: 100e3, Rk: 1.5e3, Ck: 0.68e-6, Cc: 22e-9, Rg: 1e6, Rgs: 0 },
      { t: 'rc', Rs: 470e3, Cs: 470e-12, Rp: 470e3, Cp: 0 },
      { t: 'stage', Vb: 300, Rp: 100e3, Rk: 10e3, Ck: 0, Cc: 22e-9, Rg: 1e6, Rgs: 0 },
      { t: 'rc', Rs: 470e3, Cs: 0, Rp: 470e3, Cp: 0 },
      { t: 'stage', Vb: 300, Rp: 100e3, Rk: 1.5e3, Ck: 0, Cc: 22e-9, Rg: 470e3, Rgs: 0, Cp: 220e-12 },
      { t: 'cf', vpos: 85, vneg: 150 },
      { t: 'ts', R1: 47e3, R2: 1e6, R3: 25e3, R4: 33e3, C1: 470e-12, C2: 22e-9, C3: 22e-9, RL: 1e6 },
    ],
  },
  m51: { // modern American high gain: five cascaded stages, very tight low end
    name: 'Modern 51', pa: '6L6', sag: 0.15, inRs: 34e3,
    master: [-24, 0], gc: 0.12, trim: 4, res: [80, 3.0], depth0: 6, presF: 5500,
    chain: [
      { t: 'stage', Vb: 300, Rp: 100e3, Rk: 1.8e3, Ck: 0.68e-6, Cc: 1, Rg: 1e6, Rgs: 0 },
      { t: 'pot', R: 1e6, Cb: 0, range: 44, Cm: 30e-12 },
      { t: 'stage', Vb: 300, Rp: 100e3, Rk: 1.5e3, Ck: 0.47e-6, Cc: 2.2e-9, Rg: 1e6, Rgs: 0 },
      { t: 'rc', Rs: 470e3, Cs: 0, Rp: 150e3, Cp: 0 },
      { t: 'stage', Vb: 300, Rp: 100e3, Rk: 10e3, Ck: 0, Cc: 22e-9, Rg: 1e6, Rgs: 0 },
      { t: 'rc', Rs: 220e3, Cs: 0, Rp: 220e3, Cp: 0 },
      { t: 'stage', Vb: 300, Rp: 100e3, Rk: 1.5e3, Ck: 0.47e-6, Cc: 22e-9, Rg: 470e3, Rgs: 0, Cp: 220e-12 },
      { t: 'rc', Rs: 220e3, Cs: 0, Rp: 220e3, Cp: 0 },
      { t: 'stage', Vb: 300, Rp: 100e3, Rk: 10e3, Ck: 0, Cc: 22e-9, Rg: 470e3, Rgs: 0 },
      { t: 'cf', vpos: 85, vneg: 150 },
      { t: 'ts', R1: 250e3, R2: 1e6, R3: 25e3, R4: 47e3, C1: 470e-12, C2: 47e-9, C3: 22e-9, RL: 1e6 },
    ],
  },
  german: { // German high gain style: tight, mid-focused, big power stage
    name: 'German HG', pa: '6550', sag: 0.15, inRs: 34e3,
    master: [-24, 0], gc: 0.15, trim: 0, res: [90, 2.5], depth0: 5, presF: 4800,
    chain: [
      { t: 'stage', Vb: 300, Rp: 100e3, Rk: 1.5e3, Ck: 1e-6, Cc: 1, Rg: 1e6, Rgs: 0 },
      { t: 'pot', R: 1e6, Cb: 100e-12, range: 52, Cm: 30e-12 },
      { t: 'stage', Vb: 300, Rp: 100e3, Rk: 1.2e3, Ck: 0.68e-6, Cc: 4.7e-9, Rg: 1e6, Rgs: 0 },
      { t: 'rc', Rs: 470e3, Cs: 1e-9, Rp: 220e3, Cp: 0 },
      { t: 'stage', Vb: 300, Rp: 100e3, Rk: 10e3, Ck: 0, Cc: 10e-9, Rg: 1e6, Rgs: 0 },
      { t: 'stage', Vb: 300, Rp: 100e3, Rk: 2.2e3, Ck: 2.2e-6, Cc: 22e-9, Rg: 470e3, Rgs: 0, Cp: 330e-12 },
      { t: 'cf', vpos: 85, vneg: 150 },
      { t: 'ts', R1: 100e3, R2: 1e6, R3: 50e3, R4: 47e3, C1: 680e-12, C2: 22e-9, C3: 47e-9, RL: 1e6 },
    ],
  },
  jc: { // solid-state "jazz" clean: transistor stages, huge clean headroom, harsh when pushed hard
    name: 'Jazz Clean', pa: 'SS', sag: 0, inRs: 34e3,
    master: [-14, 10], gc: 0.5, trim: 12, res: [100, 0.5], depth0: 2, presF: 6000,
    chain: [
      { t: 'ss', gain: 20, rail: 13 },
      { t: 'ts', R1: 100e3, R2: 1e6, R3: 10e3, R4: 47e3, C1: 220e-12, C2: 47e-9, C3: 47e-9, RL: 1e6 },
      { t: 'pot', R: 50e3, Cb: 0, range: 40, Cm: 0 },
      { t: 'ss', gain: 40, rail: 13 },
    ],
  },
  ssmetal: { // solid-state metal head (Randall RG100ES style): op-amp gain stages into hard diode clipping,
    // tight low end cut before the clippers, aggressive upper mids and fizz, no tube sag or compression
    name: 'Solid Metal', pa: 'SS', sag: 0, inRs: 34e3,
    master: [-24, 0], gc: 0.12, trim: 4, res: [90, 2.5], depth0: 5, presF: 5500, // trim: at every Gain within ~0.5 dB of the other amps' median (12 put it 8 dB above)
    chain: [
      { t: 'ss', gain: 14, rail: 13, hp: 90 },
      { t: 'pot', R: 50e3, Cb: 0, range: 46, Cm: 0 },
      { t: 'ss', gain: 36, rail: 1.4, hp: 260, lp: 9000 },
      { t: 'ss', gain: 22, rail: 1.6, hp: 140, lp: 6500 },
      { t: 'ts', R1: 100e3, R2: 1e6, R3: 25e3, R4: 47e3, C1: 470e-12, C2: 47e-9, C3: 22e-9, RL: 1e6 },
      { t: 'ss', gain: 26, rail: 13 },
    ],
  },
  // ---- bass amps: the same blocks with a full low end (big coupling and cathode capacitors, tone stacks
  // voiced lower, depth resonance around 60-80 Hz). Approximations of the amp families, not replicas. ----
  b15: { // 1960s "flip-top" bass combo: low-gain preamp, warm and round, soft and saggy when cranked
    name: 'Flip Top', pa: '6L6', sag: 0.45, inRs: 34e3,
    master: [-14, 10], gc: 0.45, trim: 5, res: [75, 1.0], depth0: 3, presF: 2500,
    chain: [
      { t: 'stage', tube: '12AT7', Vb: 270, Rp: 100e3, Rk: 1.5e3, Ck: 100e-6, Cc: 1, Rg: 1e6, Rgs: 0 },
      { t: 'ts', R1: 250e3, R2: 250e3, R3: 25e3, R4: 100e3, C1: 1e-9, C2: 100e-9, C3: 22e-9, RL: 1e6 },
      { t: 'pot', R: 1e6, Cb: 0, range: 40, Cm: 100e-12 },
      { t: 'stage', tube: '12AT7', Vb: 270, Rp: 100e3, Rk: 1.5e3, Ck: 100e-6, Cc: 47e-9, Rg: 1e6, Rgs: 0, Cp: 470e-12 },
    ],
  },
  svt: { // big all-tube bass head (300 W, six 6550): deep and solid, grinds when the preamp is pushed
    name: 'Bass 300', pa: '6550', sag: 0.2, inRs: 34e3,
    master: [-20, 4], gc: 0.35, trim: 17, res: [65, 1.5], depth0: 4, presF: 3200,
    chain: [
      { t: 'stage', Vb: 250, Rp: 100e3, Rk: 1.5e3, Ck: 100e-6, Cc: 1, Rg: 1e6, Rgs: 0 },
      { t: 'ts', R1: 250e3, R2: 500e3, R3: 10e3, R4: 56e3, C1: 680e-12, C2: 22e-9, C3: 100e-9, RL: 1e6 },
      { t: 'pot', R: 1e6, Cb: 0, range: 40, Cm: 30e-12 },
      { t: 'stage', Vb: 280, Rp: 100e3, Rk: 1.5e3, Ck: 100e-6, Cc: 47e-9, Rg: 1e6, Rgs: 0, Cp: 100e-12 },
      { t: 'cf', vpos: 90, vneg: 160 },
    ],
  },
  gkbass: { // solid-state bass head: clean, punchy and bright with a huge headroom; graphic EQ
    name: 'Bass Punch', pa: 'SS', sag: 0, inRs: 34e3, geq: true,
    master: [-14, 10], gc: 0.5, trim: 11.5, res: [60, 1.0], depth0: 3, presF: 4000,
    chain: [
      { t: 'ss', gain: 14, rail: 13 },
      { t: 'ts', R1: 250e3, R2: 500e3, R3: 25e3, R4: 100e3, C1: 680e-12, C2: 22e-9, C3: 47e-9, RL: 1e6 },
      { t: 'pot', R: 50e3, Cb: 0, range: 40, Cm: 0 },
      { t: 'ss', gain: 44, rail: 13 },
      { t: 'geq' },
    ],
  },
  bassdi: { // bass preamp / DI box with a tube amp emulation: from deep clean to edgy crunch, voiced so it can
    // go straight to the desk (the output stage already rolls the fizz off like a speaker would)
    name: 'Bass DI', pa: 'SS', sag: 0, inRs: 34e3,
    master: [-14, 10], gc: 0.45, trim: 3, res: [80, 0.5], depth0: 3, presF: 3500,
    chain: [
      { t: 'ss', gain: 16, rail: 13, hp: 25 },
      { t: 'pot', R: 50e3, Cb: 0, range: 40, Cm: 0 },
      { t: 'stage', Vb: 250, Rp: 100e3, Rk: 2.7e3, Ck: 0, Cc: 47e-9, Rg: 1e6, Rgs: 0 },
      { t: 'ts', R1: 250e3, R2: 500e3, R3: 25e3, R4: 56e3, C1: 1e-9, C2: 22e-9, C3: 47e-9, RL: 1e6 },
      { t: 'ss', gain: 20, rail: 13, lp: 6000 },
    ],
  },
  britbass: { // British 100 W bass head of the 70s (EL34): mid-heavy, hairy grind when turned up
    name: 'Brit Bass', pa: 'EL34', sag: 0.35, inRs: 34e3,
    master: [-21, 3], gc: 0.35, trim: 9, res: [70, 1.5], depth0: 4, presF: 3000,
    chain: [
      { t: 'stage', Vb: 290, Rp: 100e3, Rk: 820, Ck: 250e-6, Cc: 1, Rg: 1e6, Rgs: 34e3 },
      { t: 'pot', R: 1e6, Cb: 0, range: 40, Cm: 30e-12 },
      { t: 'rc', Rs: 470e3, Cs: 0, Rp: 1e6, Cp: 100e-12 },
      { t: 'stage', Vb: 300, Rp: 100e3, Rk: 820, Ck: 250e-6, Cc: 47e-9, Rg: 1e6, Rgs: 0 },
      { t: 'cf', vpos: 90, vneg: 160 },
      { t: 'ts', R1: 250e3, R2: 250e3, R3: 25e3, R4: 82e3, C1: 1e-9, C2: 220e-9, C3: 22e-9, RL: 1e6 },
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
      else if (b.t === 'ss') blk = new SolidStateStage(b, fo);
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
