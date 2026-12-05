// ===================== Speaker cabinet + microphone simulator =====================
// Builds an impulse response (IR) from a physical-ish model, so the microphone can be moved
// anywhere on the speaker (center, edge, up/down/left/right), farther away, tilted, or behind the cab.
// This is a model, not a recording of real hardware.
'use strict';
const CabSim = (() => {
  const C = 343;          // speed of sound, m/s
  const TAU2 = 2 * Math.PI;

  // ---------- FFT (radix-2, in place) ----------
  const plans = {};
  function plan(n) {
    if (plans[n]) return plans[n];
    const cos = new Float64Array(n / 2), sin = new Float64Array(n / 2);
    for (let i = 0; i < n / 2; i++) { cos[i] = Math.cos(TAU2 * i / n); sin[i] = Math.sin(TAU2 * i / n); }
    const rev = new Uint32Array(n);
    for (let i = 0, j = 0; i < n; i++) {
      rev[i] = j;
      let bit = n >> 1;
      while (j & bit) { j ^= bit; bit >>= 1; }
      j |= bit;
    }
    return (plans[n] = { cos, sin, rev });
  }
  function fft(re, im, inverse) {
    const n = re.length, P = plan(n), rev = P.rev;
    for (let i = 0; i < n; i++) {
      const j = rev[i];
      if (i < j) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; }
    }
    const sgn = inverse ? 1 : -1;
    for (let size = 2; size <= n; size <<= 1) {
      const half = size >> 1, step = n / size;
      for (let i = 0; i < n; i += size) {
        for (let j = 0, k = 0; j < half; j++, k += step) {
          const wr = P.cos[k], wi = sgn * P.sin[k];
          const a = i + j, b = a + half;
          const tr = re[b] * wr - im[b] * wi, ti = re[b] * wi + im[b] * wr;
          re[b] = re[a] - tr; im[b] = im[a] - ti; re[a] += tr; im[a] += ti;
        }
      }
    }
    if (inverse) { const s = 1 / n; for (let i = 0; i < n; i++) { re[i] *= s; im[i] *= s; } }
  }

  // ---------- Bessel functions (integral form, tabulated) ----------
  function besselJ(nOrd, x) {
    const M = 64; let s = 0;
    for (let i = 0; i < M; i++) { const t = Math.PI * (i + 0.5) / M; s += Math.cos(nOrd * t - x * Math.sin(t)); }
    return s / M;
  }
  const JT_MAX = 40, JT_STEP = 0.01;
  const jinc = new Float64Array(JT_MAX / JT_STEP + 2); // 2 J1(v)/v
  for (let i = 0; i < jinc.length; i++) { const v = i * JT_STEP; jinc[i] = v < 1e-6 ? 1 : 2 * besselJ(1, v) / v; }
  function jincAt(v) {
    if (v >= JT_MAX) return 0;
    const x = v / JT_STEP, i = x | 0, f = x - i;
    return jinc[i] + f * (jinc[i + 1] - jinc[i]);
  }

  // ---------- analog filter magnitudes ----------
  const lp2 = (f, fc, Q) => { const x = f / fc; return 1 / Math.sqrt((1 - x * x) * (1 - x * x) + (x / Q) * (x / Q)); };
  const hp2 = (f, fc, Q) => { const x = f / fc; return x * x / Math.sqrt((1 - x * x) * (1 - x * x) + (x / Q) * (x / Q)); };
  const hp1 = (f, fc) => { const x = f / fc; return x / Math.sqrt(1 + x * x); };
  const lp1 = (f, fc) => 1 / Math.sqrt(1 + (f / fc) * (f / fc));
  const lp4 = (f, fc) => { const x = f / fc, x2 = x * x; return 1 / Math.sqrt(1 + x2 * x2 * x2 * x2); };
  const pk = (f, f0, Q, dB) => {
    if (!dB) return 1;
    const A = Math.pow(10, dB / 40), x = f / f0, d = 1 - x * x;
    return Math.sqrt((d * d + (x * A / Q) * (x * A / Q)) / (d * d + (x / (A * Q)) * (x / (A * Q))));
  };
  const pkA = (f, p) => { const x = f / p.f0, d = 1 - x * x, a = x * p.A / p.Q, b = x / (p.A * p.Q); return Math.sqrt((d * d + a * a) / (d * d + b * b)); };
  const peaks = (list, wts) => list.map((m, i) => ({ f0: m[0], Q: m[1], A: Math.pow(10, m[2] * (wts ? wts[i] : 1) / 40) }));
  const shelf = (f, fc, dB) => Math.pow(10, dB * 0.5 * (1 + Math.tanh(1.5 * Math.log2(f / fc))) / 20);
  function applyList(f, list) {
    let g = 1;
    for (const e of list) {
      if (e[0] === 'hp') g *= hp2(f, e[1], e[2]);
      else if (e[0] === 'lp') g *= lp2(f, e[1], e[2]);
      else if (e[0] === 'hp1') g *= hp1(f, e[1]);
      else if (e[0] === 'lp1') g *= lp1(f, e[1]);
      else if (e[0] === 'pk') g *= pk(f, e[1], e[2], e[3]);
      else if (e[0] === 'hs') g *= shelf(f, e[1], e[2]);
      else if (e[0] === 'ls') g *= shelf(f, e[1], -e[2]) * Math.pow(10, e[2] / 20); // low shelf: dB below fc
    }
    return g;
  }

  // ---------- speakers ----------
  // modes: [freq, Q, dB at the cone centre, radial shape: 0 = whole cone, 1..3 = Bessel J0 shapes]
  // asym:  non-symmetric modes [freq, Q, dB] that differ left/right/up/down
  const SPEAKERS = {
    v30: {
      name: 'V30 štýl – agresívne stredy', fb: 1100, hf: 5300, rise: [900, 2600, 5],
      modes: [[1350, 4, 1.5, 1], [2550, 3.2, 5, 0], [3300, 6, -6, 1], [4100, 5, 4, 2], [5200, 6, -5, 2], [6400, 7, 2.5, 3], [7800, 8, -8, 3]],
      asym: [[2900, 5, 2.5], [4600, 6, -3]], cap: [4200, 3, 4],
    },
    greenback: {
      name: 'Greenback štýl – teplý vintage', fb: 950, hf: 4600, rise: [800, 2000, 3],
      modes: [[1150, 3, 1.5, 1], [1850, 2.5, 3, 0], [2800, 4, -4, 1], [3600, 4, 2.5, 2], [4500, 5, -4, 2], [5600, 6, 1.5, 3]],
      asym: [[2400, 4, 2], [3900, 5, -2.5]], cap: [3500, 2.5, 2.5],
    },
    t75: {
      name: 'T75 štýl – vyhĺbené stredy, ostré výšky', fb: 1200, hf: 5900, rise: [1500, 4500, 5],
      modes: [[750, 1.2, -3, 0], [1600, 3, 1, 1], [2700, 4, 2, 1], [3500, 5, -4, 2], [5000, 4, 4.5, 2], [6500, 6, -5, 3]],
      asym: [[3100, 5, 2], [5600, 6, -3]], cap: [5000, 3, 4],
    },
    jensen: {
      name: 'Jensen štýl – americký čistý, iskrivý', fb: 1300, hf: 6600, rise: [1000, 3500, 3],
      modes: [[1400, 3, 1, 1], [3000, 2.5, 3, 0], [3900, 5, -3, 1], [5500, 4, 2.5, 2], [7000, 6, -4, 3]],
      asym: [[2600, 4, 1.5], [4800, 5, -2]], cap: [3800, 2, 2],
    },
    blue: {
      name: 'Alnico Blue štýl – zvonivý, jasný', fb: 1000, hf: 5600, rise: [1200, 3200, 6],
      modes: [[1500, 3, 2, 1], [2700, 3, 5.5, 0], [3600, 5, -4, 1], [4700, 5, 4, 2], [6200, 6, -4, 3]],
      asym: [[3200, 5, 2], [5200, 6, -2.5]], cap: [4500, 2.5, 3.5],
    },
    creamback: {
      name: 'Creamback štýl – plný, hladký', fb: 1050, hf: 5000, rise: [850, 2300, 4],
      modes: [[1250, 3.5, 1.5, 1], [2200, 3, 4, 0], [3000, 5, -5, 1], [3900, 4.5, 3, 2], [4900, 5.5, -4.5, 2], [6000, 6.5, 2, 3]],
      asym: [[2700, 4.5, 2], [4300, 5.5, -2.5]], cap: [3900, 2.8, 3],
    },
    // bass speakers: stiffer, heavier cones – fewer and milder break-up modes, the highs end much lower
    b10: {
      name: 'Basový 10" – úderný, jasný', bass: true, fb: 1500, hf: 4800, rise: [700, 2200, 3],
      modes: [[1700, 3, 1.5, 1], [2600, 2.8, 3.5, 0], [3400, 5, -4, 1], [4300, 5, 3, 2], [5400, 6, -5, 3]],
      asym: [[2900, 5, 1.5], [4100, 6, -2]], cap: [3600, 2.5, 2.5],
    },
    b15: {
      name: 'Basový 15" – hlboký, okrúhly', bass: true, fb: 750, hf: 2800, rise: [400, 1500, 2],
      modes: [[900, 2.5, 1.5, 1], [1450, 2.5, 3, 0], [2000, 4, -3.5, 1], [2600, 4, 2.5, 2], [3300, 5, -4, 3]],
      asym: [[1700, 4, 1.5], [2400, 5, -2]], cap: [2200, 2, 2],
    },
  };
  const BETA = [0, 2.405, 5.520, 8.654];
  const R_CONE = 0.12, PISTON_A = 0.11; // 12" speaker; other sizes scale both (cab.rc = cone radius)

  // ---------- cabinets ----------
  const CABINETS = {
    '4x12': { name: '4x12 uzavretý', closed: true, h0: 0.40, w: 0.76, h: 0.76, spk: [[-0.165, 0.17], [0.165, 0.17], [-0.165, -0.17], [0.165, -0.17]],
      labels: ['ľavý horný', 'pravý horný', 'ľavý dolný', 'pravý dolný'], lf: [['hp', 88, 1.15], ['pk', 175, 4, 1], ['pk', 320, 5, 0.8], ['pk', 450, 2, -1.5]], speaker: 'v30' },
    '2x12c': { name: '2x12 uzavretý', closed: true, h0: 0.28, w: 0.76, h: 0.48, spk: [[-0.165, 0], [0.165, 0]],
      labels: ['ľavý', 'pravý'], lf: [['hp', 100, 1.0], ['pk', 210, 4, 1]], speaker: 'v30' },
    '2x12o': { name: '2x12 otvorený (combo)', closed: false, h0: 0.30, w: 0.76, h: 0.48, spk: [[-0.165, 0], [0.165, 0]],
      labels: ['ľavý', 'pravý'], lf: [['hp', 82, 0.7], ['hp1', 135], ['pk', 220, 1.5, 1.5], ['pk', 380, 2, -2]], speaker: 'jensen' },
    '1x12o': { name: '1x12 combo otvorený', closed: false, h0: 0.28, w: 0.48, h: 0.48, spk: [[0, 0]],
      labels: ['reproduktor'], lf: [['hp', 90, 0.7], ['hp1', 165], ['pk', 260, 1.5, 1]], speaker: 'greenback' },
    // bass cabinets: 10" and 15" speakers (rs = frame radius for the drawing, rc = cone radius), reach much lower.
    // The low shelf calibrates the close-miked low end (all cones summing + proximity effect) to what typical
    // bass cab recordings show: about +4..+5 dB at 80-200 Hz over 1 kHz with a 421-type mic a few cm away
    // (the far-field spec of an SVT-810E-type 8x10 is 58 Hz-5 kHz +/-3 dB, -10 dB at 40 Hz).
    '8x10': { name: '8x10 uzavretý (basový)', bass: true, closed: true, h0: 0.66, w: 0.62, h: 1.22, rs: 0.125, rc: 0.1,
      spk: [[-0.14, 0.435], [0.14, 0.435], [-0.14, 0.145], [0.14, 0.145], [-0.14, -0.145], [0.14, -0.145], [-0.14, -0.435], [0.14, -0.435]],
      labels: ['ľavý horný', 'pravý horný', 'ľavý stredný horný', 'pravý stredný horný', 'ľavý stredný dolný', 'pravý stredný dolný', 'ľavý dolný', 'pravý dolný'],
      lf: [['hp', 55, 0.8], ['ls', 170, -9.5], ['pk', 500, 1.2, 1.5]], speaker: 'b10' },
    '4x10': { name: '4x10 uzavretý (basový)', bass: true, closed: true, h0: 0.38, w: 0.62, h: 0.64, rs: 0.125, rc: 0.1,
      spk: [[-0.145, 0.145], [0.145, 0.145], [-0.145, -0.145], [0.145, -0.145]],
      labels: ['ľavý horný', 'pravý horný', 'ľavý dolný', 'pravý dolný'], lf: [['hp', 55, 0.85], ['ls', 170, -8.5], ['pk', 110, 1.8, 1], ['pk', 500, 1.2, 1]], speaker: 'b10' },
    '1x15': { name: '1x15 uzavretý (basový)', bass: true, closed: true, h0: 0.34, w: 0.56, h: 0.6, rs: 0.19, rc: 0.16, spk: [[0, 0]],
      labels: ['reproduktor'], lf: [['hp', 48, 0.9], ['ls', 150, -4], ['pk', 90, 1.5, 2], ['pk', 300, 2, -1]], speaker: 'b15' },
    '4x15': { name: '4x15 uzavretý (basový)', bass: true, closed: true, h0: 0.52, w: 0.96, h: 0.96, rs: 0.19, rc: 0.16,
      spk: [[-0.215, 0.215], [0.215, 0.215], [-0.215, -0.215], [0.215, -0.215]],
      labels: ['ľavý horný', 'pravý horný', 'ľavý dolný', 'pravý dolný'], lf: [['hp', 42, 0.85], ['ls', 160, -6.5], ['pk', 80, 1.6, 2], ['pk', 450, 1.5, 2]], speaker: 'b15' },
  };

  // ---------- microphones ----------
  // pat: 0 omni, 0.5 cardioid, 1 figure-8 ; offc: how quickly highs drop off-axis
  const MICS = {
    d57: { name: 'Dynamický (57)', pat: 0.5, offc: 6, fhi: 12000,
      flt: [['hp', 110, 0.6], ['pk', 3000, 0.8, 1.5], ['pk', 5800, 1.3, 5.5], ['pk', 8500, 3, -2], ['lp', 13000, 0.8]] },
    d421: { name: 'Dynamický (421)', pat: 0.5, offc: 5, fhi: 14000,
      flt: [['hp', 60, 0.7], ['pk', 1000, 0.7, -1], ['pk', 4500, 0.9, 3], ['lp', 16000, 0.7]] },
    r121: { name: 'Páskový (ribbon)', pat: 1, offc: 2.5, fhi: 10000,
      flt: [['hp', 30, 0.7], ['hs', 3000, -2], ['lp', 11000, 0.6]] },
    c414: { name: 'Kondenzátorový', pat: 0.5, offc: 3, fhi: 18000,
      flt: [['hp', 35, 0.7], ['pk', 4000, 0.8, 1], ['pk', 11000, 1.0, 3], ['lp', 22000, 0.7]] },
  };

  // per-bin curves that never change for a given setup are cached
  const curveCache = {};
  function binCurve(key, fs, N, fn) {
    const k = key + '|' + fs + '|' + N;
    if (curveCache[k]) return curveCache[k];
    const nb = N / 2 + 1, a = new Float64Array(nb);
    for (let i = 0; i < nb; i++) a[i] = fn(Math.max(i * fs / N, 5));
    return (curveCache[k] = a);
  }

  // deterministic per-speaker variation (real speakers are never identical)
  function rng(seed) { let s = seed >>> 0; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }
  const spkCache = {};
  function speakerVariant(spkId, cabId, idx) {
    const key = spkId + '|' + cabId + '|' + idx;
    if (spkCache[key]) return spkCache[key];
    const base = SPEAKERS[spkId] || SPEAKERS.v30;
    let h = 7; for (const ch of key) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
    const r = rng(h);
    const v = {
      ...base,
      modes: base.modes.map((m) => [m[0] * (1 + 0.06 * (r() - 0.5)), m[1], m[2] + 1.6 * (r() - 0.5), m[3]]),
      asym: base.asym.map((m) => [m[0] * (1 + 0.06 * (r() - 0.5)), m[1], m[2], TAU2 * r()]),
    };
    return (spkCache[key] = v);
  }

  // cone depth: the dust cap sits deeper than the cone edge
  const coneDepth = (r, rc) => (0.012 + 0.035 * (1 - Math.min(1, r / rc))) * rc / R_CONE + 0.005;

  // average Bessel mode shape over the area the microphone "hears" (bigger when farther away)
  function modeWeights(spk, lx, ly, dist, rc) {
    const rho = 0.012 + 0.25 * dist;
    const pts = [[0, 0]];
    for (let ring = 1; ring <= 2; ring++) for (let a = 0; a < 8; a++) {
      const rr = rho * ring / 2, an = TAU2 * (a + 0.5 * ring) / 8;
      pts.push([rr * Math.cos(an), rr * Math.sin(an)]);
    }
    const w = spk.modes.map(() => 0), wa = spk.asym.map(() => 0);
    let cap = 0;
    for (const [px, py] of pts) {
      const x = lx + px, y = ly + py, r = Math.hypot(x, y), u = r / rc, phi = Math.atan2(y, x);
      spk.modes.forEach((m, i) => { w[i] += m[3] === 0 ? 1 : (u >= 1 ? 0 : besselJ(0, BETA[m[3]] * u)); });
      spk.asym.forEach((m, i) => { wa[i] += u >= 1 ? 0 : besselJ(1, 3.832 * u) / 0.582 * Math.cos(phi - m[3]); });
      cap += Math.exp(-(r / 0.03) * (r / 0.03));
    }
    const k = 1 / pts.length;
    return { w: w.map((v) => v * k), wa: wa.map((v) => v * k), cap: cap * k };
  }

  function micPolar(mic, cosT) {
    const p = (1 - mic.pat) + mic.pat * cosT; // can be negative for figure-8 rear lobe
    return p;
  }

  // one sound path: speaker `spk` -> microphone. Returns magnitude array (bins 0..N/2) + geometry
  // geo: { lx, ly (mic position relative to this speaker centre, m), dist (m from grille), tilt (rad, toward
  //        own speaker centre), axis: [ax, ay, az] optional mic axis, own: bool, back: bool, closed }
  function pathMag(out, nb, fs, N, spk, cab, mic, geo) {
    const r = Math.hypot(geo.lx, geo.ly), rc = cab.rc || R_CONE;
    const zc = geo.dist + coneDepth(geo.own ? r : rc, rc);
    const latEff = Math.max(0, r - 0.7 * rc);
    const dEff = Math.sqrt(latEff * latEff + zc * zc + 0.05 * 0.05);
    const W = geo.own ? modeWeights(spk, geo.lx, geo.ly, geo.dist, rc) : { w: spk.modes.map((m) => (m[3] === 0 ? 1 : 0)), wa: spk.asym.map(() => 0), cap: 0 };
    // mic axis: points toward the cab (-z), tilted by `tilt` toward `geo.aim` (lateral unit vector)
    const ax = geo.axis;
    const alphaS = Math.atan2(r, zc + 0.025); // angle of the mic seen from the speaker axis
    const sinA = Math.sin(alphaS);
    const base = binCurve('spk:' + spk.name + spk.hf, fs, N, (f) => Math.pow(10, spk.rise[2] * 0.5 * (1 + Math.tanh(2.2 * (Math.log(f / Math.sqrt(spk.rise[0] * spk.rise[1])) / Math.log(spk.rise[1] / spk.rise[0])))) / 20) * lp4(f, spk.hf));
    const cabLf = binCurve('cab:' + cab.name, fs, N, (f) => applyList(f, cab.lf));
    const P = peaks(spk.modes, W.w).concat(peaks(spk.asym, W.wa)).filter((q) => Math.abs(q.A - 1) > 0.003);
    if (W.cap > 0.01) P.push(peaks([spk.cap], [W.cap])[0]);
    const np = P.length;
    for (let k = 0; k < nb; k++) {
      const f = Math.max(k * fs / N, 5);
      let g = 1;
      if (!geo.back) {
        // speaker frequency response with position dependent break-up modes
        g = base[k];
        for (let i = 0; i < np; i++) g *= pkA(f, P[i]);
        // highs come from the centre of the cone: off-centre / off-axis positions get darker
        const kk = TAU2 * f / C;
        const reff = rc * Math.min(1, Math.pow(spk.fb / f, 0.75));
        const D = jincAt(kk * reff * sinA);
        g *= Math.sqrt(D * D + 0.03) / Math.sqrt(1.03);
        // microphone incidence: toward the nearest active part of the cone
        let px = geo.lx, py = geo.ly;
        if (r > reff) { px = geo.lx * reff / r; py = geo.ly * reff / r; }
        const ux = px - geo.lx, uy = py - geo.ly, uz = -zc, ul = Math.sqrt(ux * ux + uy * uy + uz * uz);
        const cosT = (ux * ax[0] + uy * ax[1] + uz * ax[2]) / ul;
        const pol = Math.abs(micPolar(mic, cosT));
        const sin2 = Math.max(0, 1 - cosT * cosT);
        g *= Math.max(0.02, pol) * lp1(f, mic.fhi / (1 + mic.offc * sin2));
        // proximity effect (directional mics close to the source boost bass)
        if (mic.pat > 0) g *= Math.min(4, Math.sqrt(1 + Math.pow(mic.pat / (kk * dEff), 2)));
        g *= cabLf[k];
      } else {
        // behind the cabinet: magnet/back panel blocks the highs; closed backs only pass low thump
        const kk = TAU2 * f / C;
        if (cab.closed) g = 0.2 * lp2(f, 350, 0.8) * pk(f, 110, 2, 6) * hp2(f, 60, 0.9);
        else {
          g = lp2(f, 1800, 0.7) * pk(f, 120, 1.2, 3) * hp2(f, 70, 0.8) * lp4(f, spk.hf * 0.8);
          for (let i = 0; i < spk.modes.length; i++) { const m = spk.modes[i]; if (m[3] === 0) g *= pk(f, m[0], m[1], m[2] * 0.6); }
        }
        if (mic.pat > 0) g *= Math.min(4, Math.sqrt(1 + Math.pow(mic.pat / (kk * dEff), 2)));
      }
      out[k] = g;
    }
    return { dEff, zc, path: Math.sqrt(r * r + (zc + 0.025) * (zc + 0.025)) };
  }

  // minimum phase spectrum from a magnitude (real cepstrum method)
  function minPhase(mag, N, re, im) {
    const nb = N / 2 + 1;
    for (let k = 0; k < N; k++) {
      const kk = k < nb ? k : N - k;
      re[k] = Math.log(Math.max(mag[kk], 1e-6)); im[k] = 0;
    }
    fft(re, im, true);
    for (let n = 1; n < N / 2; n++) { re[n] *= 2; im[n] = 0; }
    im[0] = 0; im[N / 2] = 0;
    for (let n = N / 2 + 1; n < N; n++) { re[n] = 0; im[n] = 0; }
    fft(re, im, false);
    for (let k = 0; k < nb; k++) { const e = Math.exp(re[k]); const ph = im[k]; re[k] = e * Math.cos(ph); im[k] = e * Math.sin(ph); }
  }

  // complex spectrum (bins 0..N/2) of one microphone, with every speaker of the cab + floor reflection
  function micSpectrum(cfg, m, fs, N) {
    const cab = CABINETS[cfg.cab] || CABINETS['4x12'];
    const mic = MICS[m.type] || MICS.d57;
    const nb = N / 2 + 1;
    const outRe = new Float64Array(nb), outIm = new Float64Array(nb);
    const mag = new Float64Array(nb), re = new Float64Array(N), im = new Float64Array(N);
    const mainIdx = clampInt(m.spk, 0, cab.spk.length - 1);
    const C0 = cab.spk[mainIdx];
    const rc = cab.rc || R_CONE;
    const mx = clampN(m.x, -1.6, 1.6) * rc, my = clampN(m.y, -1.6, 1.6) * rc;
    const dist = clampN(m.dist, 0, 2);
    const tilt = clampN(m.tilt, 0, 80) * Math.PI / 180;
    const rMain = Math.hypot(mx, my);
    // mic axis: toward the cab, tilted toward the centre of the miked speaker
    const inx = rMain > 1e-6 ? -mx / rMain : -1, iny = rMain > 1e-6 ? -my / rMain : 0;
    const axis = [Math.sin(tilt) * inx, Math.sin(tilt) * iny, -Math.cos(tilt)];
    const spkMicH = cab.h0 + C0[1] + my; // mic height above the floor
    const paths = [];
    let mainDelay = 0, mainDEff = 1;
    if (m.back) {
      const spk = speakerVariant(cfg.speaker, cfg.cab, mainIdx);
      const geo = { lx: mx, ly: my, dist: dist + 0.15, axis: [0, 0, -1], own: true, back: true, closed: cab.closed };
      const info = pathMag(mag, nb, fs, N, spk, cab, mic, geo);
      mainDelay = info.path / C; mainDEff = info.dEff;
      paths.push({ mag: mag.slice(), gain: -1, delay: mainDelay });
    } else {
      // on-axis pressure of a baffled piston (radius a): near field ~ sqrt(z^2+a^2)-z, far field ~ a^2/(2r)
      const pa = PISTON_A * rc / R_CONE, A2 = pa * pa;
      let aOwn = 1;
      cab.spk.forEach((Cj, j) => {
        const spk = speakerVariant(cfg.speaker, cfg.cab, j);
        const lx = C0[0] + mx - Cj[0], ly = C0[1] + my - Cj[1];
        const geo = { lx, ly, dist, axis, own: j === mainIdx, back: false };
        const info = pathMag(mag, nb, fs, N, spk, cab, mic, geo);
        let amp;
        if (j === mainIdx) {
          mainDelay = info.path / C; mainDEff = 1;
          amp = Math.sqrt(info.zc * info.zc + A2) - info.zc; aOwn = amp;
        } else amp = A2 / (2 * info.path);
        paths.push({ mag: mag.slice(), amp, delay: info.path / C });
      });
      // floor reflection of the miked speaker (matters when the mic is farther away)
      const spk = speakerVariant(cfg.speaker, cfg.cab, mainIdx);
      const vert = spkMicH + cab.h0 + C0[1]; // mic height + height of the mirrored speaker below the floor
      const infoF = pathMag(mag, nb, fs, N, spk, cab, mic, { lx: mx, ly: vert, dist, axis, own: false, back: false });
      for (let k = 0; k < nb; k++) mag[k] *= lp1(Math.max(k * fs / N, 5), 4000);
      paths.push({ mag: mag.slice(), amp: 0.55 * A2 / (2 * infoF.path), delay: infoF.path / C });
      for (const p of paths) p.gain = p.amp / aOwn;
    }
    const micFlt = binCurve('mic:' + mic.name, fs, N, (f) => applyList(f, mic.flt));
    for (const p of paths) {
      for (let k = 0; k < nb; k++) p.mag[k] *= micFlt[k];
      minPhase(p.mag, N, re, im);
      const g = p.gain;
      for (let k = 0; k < nb; k++) {
        const w = TAU2 * (k * fs / N) * p.delay;
        const c = Math.cos(w), s = -Math.sin(w);
        outRe[k] += g * (re[k] * c - im[k] * s);
        outIm[k] += g * (re[k] * s + im[k] * c);
      }
    }
    return { re: outRe, im: outIm, delay: mainDelay, level: 1 / mainDEff };
  }

  // room microphone: whole cab from a distance + early reflections + diffuse tail (time domain)
  function roomIR(cfg, fs) {
    const room = cfg.room || {};
    const size = room.size === 'large' ? 2 : room.size === 'small' ? 0 : 1;
    const RT = [0.35, 0.6, 1.1][size], Dc = [1.3, 1.8, 2.6][size];
    const D = clampN(room.dist, 0.5, 5);
    const N = 8192 * Math.max(1, Math.round(fs / 48000));
    const cab = CABINETS[cfg.cab] || CABINETS['4x12'];
    // direct sound: all speakers from the room mic position (centre of the cab, ear height)
    const nb = N / 2 + 1;
    const re = new Float64Array(N), im = new Float64Array(N);
    const sumRe = new Float64Array(nb), sumIm = new Float64Array(nb);
    const mic = MICS.c414, mag = new Float64Array(nb);
    const micY = 1.2 - cab.h0;
    const srcs = [];
    cab.spk.forEach((Cj, j) => srcs.push({ j, lx: -Cj[0], ly: micY - Cj[1], dist: D, refl: 1 }));
    // early reflections (image sources): floor, ceiling, side walls, wall behind the mic
    const H = 2.7, Wd = 2.3;
    const refl = [
      { lx: 0, ly: 1.2 + cab.h0, g: 0.6 },          // floor
      { lx: 0, ly: 1.2 - (2 * H - cab.h0), g: 0.5 }, // ceiling
      { lx: 2 * Wd, ly: micY, g: 0.45 }, { lx: -2 * Wd, ly: micY, g: 0.45 }, // side walls
    ];
    const paths = [];
    for (const s of srcs) {
      const spk = speakerVariant(cfg.speaker, cfg.cab, s.j);
      const info = pathMag(mag, nb, fs, N, spk, cab, mic, { lx: s.lx, ly: s.ly, dist: D, axis: [0, 0, -1], own: false, back: false });
      paths.push({ mag: mag.slice(), gain: 1 / info.path, delay: info.path / C });
    }
    const spk0 = speakerVariant(cfg.speaker, cfg.cab, 0);
    for (const r of refl) {
      const info = pathMag(mag, nb, fs, N, spk0, cab, mic, { lx: r.lx, ly: r.ly, dist: D, axis: [0, 0, -1], own: false, back: false });
      for (let k = 0; k < nb; k++) mag[k] *= lp1(Math.max(k * fs / N, 5), 5000);
      paths.push({ mag: mag.slice(), gain: r.g / info.path, delay: info.path / C });
    }
    const back = { mag: null, gain: 0.35 / (D + 4), delay: (D + 4) / C };
    pathMag(mag, nb, fs, N, spk0, cab, mic, { lx: 0, ly: 0, dist: D, axis: [0, 0, -1], own: false, back: false });
    back.mag = mag.slice(); for (let k = 0; k < nb; k++) back.mag[k] *= lp1(Math.max(k * fs / N, 5), 3500);
    paths.push(back);
    const t0 = Math.min(...paths.map((p) => p.delay));
    const micFltR = binCurve('mic:' + mic.name, fs, N, (f) => applyList(f, mic.flt));
    for (const p of paths) {
      for (let k = 0; k < nb; k++) p.mag[k] *= micFltR[k];
      minPhase(p.mag, N, re, im);
      for (let k = 0; k < nb; k++) {
        const w = TAU2 * (k * fs / N) * (p.delay - t0);
        const c = Math.cos(w), s = -Math.sin(w);
        sumRe[k] += p.gain * (re[k] * c - im[k] * s);
        sumIm[k] += p.gain * (re[k] * s + im[k] * c);
      }
    }
    const early = toTime(sumRe, sumIm, N);
    // diffuse tail: decaying noise, darker as it decays
    const len = Math.min(Math.round(fs * (RT * 1.1 + 0.05)), fs * 2);
    const ir = new Float32Array(Math.max(len, early.length));
    let eDirect = 0; for (let i = 0; i < early.length; i++) { ir[i] = early[i]; eDirect += early[i] * early[i]; }
    const r = rng(1234 + size);
    const tStart = Math.round(0.006 * fs), ramp = Math.round(0.012 * fs);
    const tail = new Float64Array(len);
    let lpS = 0, eTail = 0;
    for (let i = tStart; i < len; i++) {
      const t = (i - tStart) / fs;
      const n0 = (r() * 2 - 1);
      const aLo = 1 - Math.exp(-TAU2 * (2500 * Math.exp(-t / (RT * 0.6)) + 400) / fs);
      lpS += aLo * (n0 - lpS);
      const env = Math.exp(-6.9 * t / RT) * Math.min(1, (i - tStart) / ramp);
      tail[i] = lpS * env;
      eTail += tail[i] * tail[i];
    }
    const want = eDirect * Math.pow(D / Dc, 2);
    const k = eTail > 0 ? Math.sqrt(want / eTail) : 0;
    for (let i = 0; i < len; i++) ir[i] += tail[i] * k;
    return { ir, delay: t0 };
  }

  function toTime(re, im, N) {
    const nb = N / 2 + 1, R = new Float64Array(N), I = new Float64Array(N);
    for (let k = 0; k < nb; k++) { R[k] = re[k]; I[k] = im[k]; }
    for (let k = 1; k < N / 2; k++) { R[N - k] = re[k]; I[N - k] = -im[k]; }
    fft(R, I, true);
    return R;
  }
  function passbandDb(re, im, fs, N) {
    let s = 0, c = 0;
    for (let f = 200; f <= 3000; f *= 1.03) {
      const x = f * N / fs, k = Math.floor(x), t = x - k;
      const p0 = re[k] * re[k] + im[k] * im[k], p1 = re[k + 1] * re[k + 1] + im[k + 1] * im[k + 1];
      s += 10 * Math.log10(p0 + t * (p1 - p0) + 1e-30); c++;
    }
    return s / c;
  }
  const clampN = (v, a, b) => (typeof v === 'number' && isFinite(v) ? Math.min(b, Math.max(a, v)) : a);
  const clampInt = (v, a, b) => Math.min(b, Math.max(a, Math.round(typeof v === 'number' ? v : 0)));

  // ---------- public: build the full cabinet IR ----------
  // cfg: { cab, speaker, align, micA: {...}, micB: {...}, room: { on, level, size, dist } }
  // mic: { on, type, x, y (fraction of cone radius), dist (m), tilt (deg), back, spk, level (dB), invert }
  function build(cfg, fs) {
    const t0 = (typeof performance !== 'undefined' ? performance.now() : Date.now());
    const N = 4096 * Math.max(1, Math.round(fs / 48000));
    const nb = N / 2 + 1;
    const tre = new Float64Array(nb), tim = new Float64Array(nb);
    const mics = [cfg.micA, cfg.micB].filter((m) => m && m.on);
    if (!mics.length) mics.push({ on: true, type: 'd57', x: 0.25, y: 0, dist: 0.01, tilt: 0, spk: 0 });
    const specs = mics.map((m) => ({ m, s: micSpectrum(cfg, m, fs, N) }));
    const minDelay = Math.min(...specs.map((x) => x.s.delay));
    for (const { m, s } of specs) {
      const lin = Math.pow(10, clampN(m.level, -40, 12) / 20) * (m.invert ? -1 : 1);
      const shift = cfg.align ? s.delay : minDelay; // time-align the mics, or keep natural arrival times
      for (let k = 0; k < nb; k++) {
        const w = TAU2 * (k * fs / N) * shift; // remove delay: multiply by e^{+jw}
        const c = Math.cos(w), sn = Math.sin(w);
        const r = s.re[k] * c - s.im[k] * sn, i = s.re[k] * sn + s.im[k] * c;
        tre[k] += lin * r; tim[k] += lin * i;
      }
    }
    const norm = Math.pow(10, -passbandDb(tre, tim, fs, N) / 20);
    for (let k = 0; k < nb; k++) { tre[k] *= norm; tim[k] *= norm; }
    const curve = responseCurve(tre, tim, fs, N);
    let ir = toTime(tre, tim, N);
    const closeLen = Math.round(0.045 * fs);
    let out = new Float32Array(closeLen);
    for (let i = 0; i < closeLen; i++) out[i] = ir[i];
    const fade = Math.round(0.006 * fs);
    for (let i = 0; i < fade; i++) out[closeLen - 1 - i] *= i / fade;
    const room = cfg.room || {};
    if (room.on && clampN(room.level, -60, 6) > -59) {
      const rkey = [cfg.cab, cfg.speaker, room.size, clampN(room.dist, 0.5, 5).toFixed(2), fs].join('|');
      if (!roomCache || roomCache.key !== rkey) roomCache = { key: rkey, val: roomIR(cfg, fs) };
      const rr = roomCache.val;
      // normalise the room mic to the same passband level, then mix it in at its natural delay
      const rN = nextPow2Local(rr.ir.length), R = new Float64Array(rN), I = new Float64Array(rN);
      for (let i = 0; i < rr.ir.length; i++) R[i] = rr.ir[i];
      fft(R, I, false);
      const rg = Math.pow(10, (clampN(room.level, -60, 6) - passbandDb(R, I, fs, rN)) / 20);
      const off = Math.max(0, Math.round((rr.delay - minDelay) * fs));
      const total = new Float32Array(Math.max(closeLen, off + rr.ir.length));
      total.set(out);
      for (let i = 0; i < rr.ir.length; i++) total[off + i] += rr.ir[i] * rg;
      out = total;
    }
    const ms = (typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0;
    return { ir: out, curve, ms };
  }
  let roomCache = null;
  function nextPow2Local(n) { let p = 1; while (p < n) p <<= 1; return p; }
  const CURVE_F = (() => { const a = []; for (let i = 0; i < 96; i++) a.push(40 * Math.pow(16000 / 40, i / 95)); return a; })();
  function responseCurve(re, im, fs, N) {
    return CURVE_F.map((f) => {
      const x = f * N / fs, k = Math.floor(x), t = x - k;
      const m0 = Math.hypot(re[k], im[k]), m1 = Math.hypot(re[k + 1] || 0, im[k + 1] || 0);
      return 20 * Math.log10(m0 + t * (m1 - m0) + 1e-12);
    });
  }

  return { build, SPEAKERS, CABINETS, MICS, CURVE_F, fft, minPhase, R_CONE, _micSpectrum: micSpectrum };
})();
