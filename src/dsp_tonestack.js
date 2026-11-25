// ===================== Passive Treble/Middle/Bass tone stack =====================
// Circuit ("FMV" / TMB topology used by Fender, Marshall and Mesa style amps):
//   in --Rsrc-- S ; S --C1-- N1 ; N1 --R1(1-t)-- OUT --R1*t-- N2 ; N2 --R2*l-- N3 ; N3 --R3*m-- gnd
//   S --R4-- P ; P --C2-- N2 ; P --C3-- N3 ; OUT --RL-- gnd
// t = treble, l = bass, m = middle (fraction of each pot's resistance).
// The transfer function is computed by nodal analysis and is exactly 3rd order (3 capacitors),
// so its coefficients are recovered from 7 evaluations, then discretized with the bilinear transform.

function tmbEvalReal(c, t, l, m, s) {
  // node order: 0 S, 1 N1, 2 OUT, 3 N2, 4 N3, 5 P
  const Y = [];
  for (let i = 0; i < 6; i++) Y.push(new Float64Array(6));
  const I = new Float64Array(6);
  const add = (i, j, y) => { Y[i][i] += y; if (j >= 0) { Y[j][j] += y; Y[i][j] -= y; Y[j][i] -= y; } };
  const R = (r) => 1 / Math.max(r, 1);
  const gsrc = R(c.Rsrc || 1);
  add(0, -1, gsrc); I[0] += gsrc; // source 1 V through Rsrc
  add(0, 1, s * c.C1);
  add(1, 2, R(c.R1 * (1 - t)));
  add(2, 3, R(c.R1 * t));
  add(3, 4, R(c.R2 * l));
  add(4, -1, R(c.R3 * m));
  add(0, 5, R(c.R4));
  add(5, 3, s * c.C2);
  add(5, 4, s * c.C3);
  add(2, -1, R(c.RL || 1e9));
  const v = solveLinear(Y.map((r) => Array.from(r)), Array.from(I));
  return v ? v[2] : 0;
}

// complex evaluation (for tests / plotting): returns |H(j w)|
function tmbEvalMag(c, t, l, m, f) {
  // build 12x12 real system for complex unknowns
  const n = 6, w = TAU * f;
  const G = [], B = [];
  for (let i = 0; i < n; i++) { G.push(new Float64Array(n)); B.push(new Float64Array(n)); }
  const Ir = new Float64Array(n);
  const addG = (i, j, g) => { G[i][i] += g; if (j >= 0) { G[j][j] += g; G[i][j] -= g; G[j][i] -= g; } };
  const addB = (i, j, b) => { B[i][i] += b; if (j >= 0) { B[j][j] += b; B[i][j] -= b; B[j][i] -= b; } };
  const R = (r) => 1 / Math.max(r, 1);
  const gsrc = R(c.Rsrc || 1);
  addG(0, -1, gsrc); Ir[0] += gsrc;
  addB(0, 1, w * c.C1);
  addG(1, 2, R(c.R1 * (1 - t)));
  addG(2, 3, R(c.R1 * t));
  addG(3, 4, R(c.R2 * l));
  addG(4, -1, R(c.R3 * m));
  addG(0, 5, R(c.R4));
  addB(5, 3, w * c.C2);
  addB(5, 4, w * c.C3);
  addG(2, -1, R(c.RL || 1e9));
  // (G + jB)(x + jy) = Ir  ->  [G -B; B G][x; y] = [Ir; 0]
  const A = [], rhs = [];
  for (let i = 0; i < n; i++) { A.push([...G[i], ...Array.from(B[i], (v) => -v)]); rhs.push(Ir[i]); }
  for (let i = 0; i < n; i++) { A.push([...B[i], ...G[i]]); rhs.push(0); }
  const v = solveLinear(A, rhs);
  return v ? Math.hypot(v[2], v[2 + n]) : 0;
}

// returns analog coefficients (ascending powers of s) { bs: [b0..b3], as: [1, a1..a3] }
function tmbAnalog(c, t, l, m) {
  t = clamp(t, 0.001, 0.999); l = clamp(l, 0.001, 1); m = clamp(m, 0.001, 1);
  const w0 = TAU * 1000;
  const sig = [0.01, 0.04, 0.15, 0.5, 1.6, 5, 16];
  const A = [], rhs = [];
  for (const sg of sig) {
    const H = tmbEvalReal(c, t, l, m, sg * w0);
    A.push([1, sg, sg * sg, sg * sg * sg, -H * sg, -H * sg * sg, -H * sg * sg * sg]);
    rhs.push(H);
  }
  const x = solveLinear(A, rhs);
  if (!x) return { bs: [1, 0, 0, 0], as: [1, 0, 0, 0] };
  const bs = [x[0], x[1] / w0, x[2] / (w0 * w0), x[3] / (w0 * w0 * w0)];
  const as = [1, x[4] / w0, x[5] / (w0 * w0), x[6] / (w0 * w0 * w0)];
  return { bs, as };
}

class ToneStack {
  constructor(comps, fo) { this.c = comps; this.fo = fo; this.f = new IIR3(); this.zout = 1e5; }
  set(t, l, m) {
    const an = tmbAnalog(this.c, t, l, m);
    const d = bilinear(an.bs, an.as, this.fo);
    this.f.setDigital(d.b, d.a);
  }
  reset() { this.f.reset(); }
  run(x) { return this.f.run(x); }
}
