// ===================== Vacuum tube preamp stages =====================
// 12AX7 triode: Norman Koren's phenomenological model (MU=100 EX=1.4 KG1=1060 KP=600 KVB=300 RGI=2000)
const TUBE_12AX7 = { mu: 100, ex: 1.4, kg1: 1060, kp: 600, kvb: 300, rgi: 2000, rp: 62500 };

function korenIp(t, vgk, vpk) {
  if (vpk <= 0) return 0;
  const x = t.kp * (1 / t.mu + vgk / Math.sqrt(t.kvb + vpk * vpk));
  const sp = x > 40 ? x : (x < -40 ? Math.exp(x) : Math.log1p(Math.exp(x)));
  const e1 = vpk / t.kp * sp;
  return e1 > 0 ? 2 * Math.pow(e1, t.ex) / t.kg1 : 0; // amperes
}

// plate current solved along the load line, tabulated against grid voltage
//  bypassed:   index = grid-cathode voltage (cathode held at its operating point by the bypass cap)
//  unbypassed: index = grid-ground voltage (cathode resistor feedback solved exactly)
const TUBE_TABLES = new Map();
function tubeTable(Vb, Rp, Rk, bypassed) {
  const key = Vb + '|' + Rp + '|' + Rk + '|' + (bypassed ? 1 : 0);
  if (TUBE_TABLES.has(key)) return TUBE_TABLES.get(key);
  const t = TUBE_12AX7;
  const solve = (f) => { // root of ip - f(ip) (monotonic increasing) on [0, ipMax]
    let lo = 0, hi = Vb / Rp;
    for (let i = 0; i < 34; i++) { const m = 0.5 * (lo + hi); if (m - f(m) > 0) hi = m; else lo = m; }
    return 0.5 * (lo + hi);
  };
  const ip0 = solve((ip) => korenIp(t, -ip * Rk, Vb - ip * (Rp + Rk)));
  const vk0 = ip0 * Rk;
  const n = 1024;
  const lo = bypassed ? -16 : -60, hi = bypassed ? 2 : 14;
  const tab = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const v = lo + (hi - lo) * i / (n - 1);
    tab[i] = bypassed
      ? solve((ip) => korenIp(t, v, Vb - vk0 - ip * Rp))
      : solve((ip) => korenIp(t, v - ip * Rk, Vb - ip * (Rp + Rk)));
  }
  const T = { lo, hi, n, inv: (n - 1) / (hi - lo), tab, ip0, vk0, vp0: Vb - ip0 * Rp };
  TUBE_TABLES.set(key, T);
  return T;
}
function tubeLookup(T, v) {
  const x = (v - T.lo) * T.inv;
  if (x <= 0) return T.tab[0];
  const n1 = T.n - 1;
  if (x >= n1) return T.tab[n1] + (x - n1) * (T.tab[n1] - T.tab[n1 - 1]); // linear extrapolation
  const i = x | 0, f = x - i;
  return T.tab[i] + f * (T.tab[i + 1] - T.tab[i]);
}

// One common-cathode 12AX7 stage, including:
//  - input coupling capacitor that charges through grid current (blocking / bias shift)
//  - grid conduction with source impedance and grid stopper
//  - cathode resistor with (partial) bypass capacitor, cathode voltage follows the current
//  - optional plate capacitor (treble roll-off)
// cfg: { Vb, Rp, Rk, Ck (F, 0 = unbypassed), Cc (F, coupling cap at input), Rg (grid leak), Rgs (grid stopper), Cp (F) }
// Rs: source impedance seen by this stage (output impedance of the previous block)
class TubeStage {
  constructor(cfg, Rs, fo) {
    const t = TUBE_12AX7;
    this.byp = cfg.Ck > 0;
    this.T = tubeTable(cfg.Vb, cfg.Rp, cfg.Rk, this.byp);
    const dt = 1 / fo;
    const Rg = cfg.Rg || 1e6, Cc = cfg.Cc || 1;
    this.kc = dt / (Rs * Cc);
    this.gG = Rg / (Rs + Rg);
    const Rd = (cfg.Rgs || 0) + t.rgi;
    this.invRs = 1 / Rs; this.invRd = 1 / Rd;
    this.invDen = 1 / (1 / Rs + 1 / Rg + 1 / Rd);
    this.rgiFrac = t.rgi / Rd;
    this.ak = this.byp ? Math.min(0.5, dt / (cfg.Rk * cfg.Ck)) : 0;
    this.Rk = cfg.Rk; this.Rp = cfg.Rp;
    this.ip0 = this.T.ip0;
    const rpEff = this.byp ? t.rp : t.rp + (t.mu + 1) * cfg.Rk;
    this.zout = cfg.Rp * rpEff / (cfg.Rp + rpEff);
    // output low-pass: plate capacitor (if any) plus the Miller input capacitance of the next stage (~120 pF)
    this.lp = new OnePole();
    this.lp.set(1 / (TAU * this.zout * ((cfg.Cp || 0) + 120e-12)), fo);
    // small-signal gain (for information / tests)
    this.gain = t.mu * cfg.Rp / (cfg.Rp + rpEff);
    this.reset();
  }
  reset() { this.vc = 0; this.vk = this.T.vk0; this.lp.y = 0; }
  run(vin) {
    const e = vin - this.vc;
    const vk = this.vk;
    let vG = e * this.gG, vgk, ig = 0;
    if (vG > vk) { // grid conducts: the source impedance and grid stopper limit the grid voltage
      vG = (e * this.invRs + vk * this.invRd) * this.invDen;
      const ex = vG - vk;
      if (ex > 0) { ig = ex * this.invRd; vgk = ex * this.rgiFrac; } else vgk = ex;
    } else vgk = vG - vk;
    this.vc += this.kc * (e - vG); // coupling capacitor current (also charged by grid current)
    let ip;
    if (this.byp) {
      ip = tubeLookup(this.T, vgk);
      this.vk += this.ak * ((ip + ig) * this.Rk - vk);
    } else {
      ip = tubeLookup(this.T, vk + vgk);
      this.vk = (ip + ig) * this.Rk;
    }
    const out = this.Rp * (this.ip0 - ip); // AC plate voltage (inverting)
    return this.lp.lp(out);
  }
}

// cathode follower: near-unity gain buffer with soft limits (saturation upward, cut-off downward)
class CathodeFollower {
  constructor(cfg) { this.vp = cfg.vpos || 80; this.vn = cfg.vneg || 150; this.zout = cfg.zout || 1200; }
  reset() {}
  run(x) { return x > 0 ? this.vp * fastTanh(x / this.vp) : -this.vn * fastTanh(-x / this.vn); }
}

// passive RC network between stages: series element (Rs || Cs) into shunt element (Rp || Cp)
// H(s) = (1/Rs + s Cs) / (1/Rs + 1/Rp + s (Cs + Cp))
class RCNetwork {
  constructor() { this.f = new IIR1(); this.zout = 1e5; }
  set(Rs, Cs, Rp, Cp, fo) {
    const gs = 1 / Rs, gp = Rp > 0 ? 1 / Rp : 0;
    this.f.setAnalog([gs, Cs || 0], [gs + gp, (Cs || 0) + (Cp || 0)], fo);
    this.zout = 1 / (gs + gp);
  }
  reset() { this.f.reset(); }
  run(x) { return this.f.run(x); }
}
