// ===================== AudioWorklet processors =====================

// ---------------- pedals + amplifier (mono) ----------------
// gate -> compressor -> wah/filter -> pitch -> [4x oversampled: drive -> preamp -> power amp] -> output EQ
const DRIVE_MODES = { boost: 0, od: 1, dist: 2, fuzz: 3, klon: 4, metal: 5, muff: 6, octfuzz: 7, acoustic: 8 };
// NAM capture level: the page measures each model on Vitrium's reference playing (NAM.measure) and the amp brings that
// to NAM_REF, the median level of the circuit amps on the same playing at Gain 5 / Level 5 (tests/test_nam.mjs checks it).
// A model without a measurement gets its file's loudness brought to -18 dB, like "normalize" in the NAM plugin.
const NAM_REF = -16.8;
// pedal order (state.order): ids -> codes; unknown ids are dropped, missing ones keep their standard place at the end
const PRE_IDS = ['comp', 'wah', 'pitch', 'drive'], POST_IDS = ['eq', 'doubler', 'mod', 'delay', 'reverb', 'freeze'];
function orderCodes(list, ids) {
  const out = [];
  if (Array.isArray(list)) for (const id of list) { const c = ids.indexOf(id); if (c >= 0 && !out.includes(c)) out.push(c); }
  for (let c = 0; c < ids.length; c++) if (!out.includes(c)) out.push(c);
  return out;
}
const preOrder = (l) => orderCodes(l, PRE_IDS), postOrder = (l) => orderCodes(l, POST_IDS);

// dual amp: phase (deg) and level of each model at 110, 250, 500, 1000, 2000 Hz (gain 5, measured with a small sine; checked
// by tests/test_amp.mjs). Two amps whose phases disagree cancel each other when mixed, like two real amps on an ABY box:
// ampPol() flips B when the level-weighted sum of cos(phase difference) is negative. A NAM capture counts as 0 deg.
const AMP_PH = {
  usclean: [19, 61, 79, 106, -144, 4.63, 2.4, 1.41, 1.41, 2.12],
  britcrunch: [-70, -30, 14, 89, -125, 1.73, 2.96, 4.35, 6.02, 7.54],
  brit800: [135, -178, -140, -82, 48, 3.15, 3.39, 3.47, 3.96, 4.97],
  calimark: [-34, 2, 44, 120, -95, 4.85, 5.1, 5.95, 6.79, 6.67],
  calirecto: [-77, -42, 0, 63, -176, 7.14, 10.14, 11.24, 11.04, 11.1],
  modern: [-74, -19, 33, 105, -121, 7.66, 9.18, 8.99, 8.45, 8.95],
  tweed: [0, 32, 44, 73, -179, 2.82, 1.83, 1.51, 1.92, 3.69],
  chime: [10, 71, 107, 157, -106, 10.64, 5.75, 3.18, 1.86, 1.42],
  ods: [159, -155, -108, -41, 87, 4.25, 3.87, 3.46, 2.82, 2.74],
  citrus: [-177, -132, -99, -48, 77, 16.73, 12.18, 9.77, 8.97, 9.68],
  hotrod: [-78, -34, 4, 57, 179, 16.13, 13.59, 11.02, 10.29, 11.23],
  slo: [-45, -7, 20, 66, 180, 17.21, 13.57, 11.07, 9.49, 9.21],
  m51: [110, 160, -152, -80, 58, 12.25, 11.82, 9.28, 8.51, 9.19],
  german: [-79, -45, -16, 45, 168, 11.14, 7.83, 6.83, 6.9, 7.71],
  jc: [34, 73, 95, 132, -136, 8.26, 3.94, 2.3, 1.65, 1.65],
  ssmetal: [-139, -39, 35, 111, -120, 12.99, 13.58, 10.76, 8.89, 9.19],
  b15: [7, 36, 62, 117, -122, 2.08, 1.57, 1.39, 1.44, 1.5],
  svt: [18, 41, 57, 109, -129, 3.1, 1.98, 1.78, 2.09, 2.37],
  gkbass: [9, 31, 51, 103, -138, 2.74, 2.1, 2, 2.34, 2.68],
  bassdi: [180, -145, -115, -54, 73, 2.51, 1.85, 1.62, 1.63, 1.61],
  britbass: [11, 38, 66, 124, -99, 2.3, 1.87, 1.65, 1.76, 1.83]
};
function ampPol(a, b) {
  const pa = AMP_PH[a], pb = AMP_PH[b]; let s = 0;
  for (let k = 0; k < 5; k++) s += (pa ? pa[k + 5] : 1) * (pb ? pb[k + 5] : 1) * Math.cos(((pa ? pa[k] : 0) - (pb ? pb[k] : 0)) * Math.PI / 180);
  return s < 0 ? -1 : 1;
}

// ---------------- one amp: model (circuit engine or NAM capture), power amp, tone filters, level ----------------
// AmpProcessor has two: A, and B for the dual amp (the same pedals feed both; their outputs are mixed)
class AmpCore {
  constructor(fs, L, fo, all, post) {
    this.fs = fs; this.L = L; this.fo = fo; this.post = post;
    this.engines = {};
    if (all) for (const id of Object.keys(AMPS)) this.engines[id] = new AmpEngine(id, fo); // A: built up front; B: when first used
    this.eng = this.engine('brit800'); this.engId = 'brit800'; this.nextId = null; this.swGain = 1; this.swT = 1;
    this.pa = new PowerAmp(fo);
    this.swapNow = false;
    this.osd = new Oversampler(L, 16 * L); this.ob = new Float64Array(L); // its own way back down to the base rate
    // NAM capture (amp 'nam'): the model, the block it plays and the EQ after it
    this.nam = null; this.namSpec = null; this.namNew = false; this.namIn = 1; this.namInT = 1; this.namOut = 1;
    this.nBuf = new Float32Array(512); this.nGain = new Float32Array(512);
    this.nBass = new Biquad(); this.nMid = new Biquad(); this.nTreb = new Biquad(); this.nPres = new Biquad();
    this.dcOut = new OnePole(); this.dcOut.set(10, fs);
    this.depth = new Biquad(); this.pres = new Biquad(); this.color = new Biquad(); this.otLP = new Biquad();
    this.otLP.set('lp', fs, Math.min(17000, fs * 0.42), 0.6);
    this.paIn = 0.3; this.paInT = 0.3; this.outG = 0; this.outGT = 0;
  }
  engine(id) { return this.engines[id] || (this.engines[id] = new AmpEngine(id, this.fo)); }
  grow(n) { if (this.nBuf.length < n) { this.nBuf = new Float32Array(n); this.nGain = new Float32Array(n); } }
  // a new NAM capture (or none): it is built while the amp is silent, so a playing NAM amp fades out first
  setNam(spec) {
    this.namSpec = spec; this.namNew = true;
    if (this.engId === 'nam' || this.nextId === 'nam') { this.nextId = 'nam'; this.swT = 0; }
  }

  // the model changes at a block boundary after the fade-out, while the output is silent
  swap() {
    this.swapNow = false; this.engId = this.nextId; this.nextId = null;
    if (this.engId !== 'nam') { this.eng = this.engine(this.engId); this.eng.reset(); this.pa.reset(); return; }
    if (this.namNew) {
      const s = this.namSpec;
      this.namNew = false; this.nam = null;
      if (s) {
        try {
          this.nam = NAM.create(s, 512, { rate: sampleRate }); // at another rate than its own it runs between resamplers
          const num = (v) => typeof v === 'number' && isFinite(v);
          this.namOut = db2g(Math.max(-40, Math.min(40, num(s.level) ? NAM_REF - s.level : num(s.loudness) ? -18 - s.loudness : 0)));
          if (this.post) this.post({ type: 'nam', ok: true, kind: this.nam.kind });
        } catch (e) { if (this.post) this.post({ type: 'nam', ok: false, code: e.code || 'bad' }); }
      }
    }
    if (this.nam) { // settle the model on silence, like the NAM plugin's pre-warm
      const z = this.nBuf, m = this.nam;
      m.reset();
      for (let s = 0; s < m.prewarm; s += z.length) { z.fill(0); m.process(z, z, Math.min(z.length, m.prewarm - s)); }
    }
    [this.nBass, this.nMid, this.nTreb, this.nPres].forEach((b) => b.reset());
  }

  set(a) { // the amp's own knobs (p.amp or p.amp2)
    const fs = this.fs, fo = this.fo;
    const id = a.model === 'nam' ? 'nam' : AMPS[a.model] ? a.model : 'brit800';
    if (id !== this.engId && id !== this.nextId) { this.nextId = id; this.swT = 0; }
    if (id === 'nam') {
      // NAM capture: Gain drives the model (+-12 dB), Bass / Middle / Treble / Presence are an EQ after it, Level the
      // output. The model itself is brought to the level of the circuit amps first (namOut in swap, see NAM_REF).
      this.namInT = db2g(knob5(a.gain) * 12);
      this.nBass.set('low', fs, 120, 0.7, knob5(a.bass) * 12);
      this.nMid.set('peak', fs, 650, 0.7, knob5(a.mid) * 10);
      this.nTreb.set('high', fs, 2400, 0.7, knob5(a.treble) * 12);
      this.nPres.set('high', fs, 4500, 0.7, knob5(a.presence) * 7);
      this.outGT = db2g(knob5(a.level) * 15);
      return;
    }
    const r = AMPS[id], eng = this.engine(id);
    eng.setKnobs(a);
    const tube = PA_TUBES[a.pa] ? a.pa : r.pa;
    if (tube !== this.paTube || r.sag !== this.paSag) { this.pa.setTube(tube, r.sag); this.paTube = tube; this.paSag = r.sag; }
    const mDb = lerp(r.master[0], r.master[1], knob01(a.master));
    const mMid = lerp(r.master[0], r.master[1], 0.5);
    this.paInT = db2g(mDb);
    this.depth.set('peak', fs, r.res[0], 1.1, r.res[1] + knob01(a.depth, r.depth0 * 1) * 8 - r.depth0 * 0.8);
    this.pres.set('high', fs, r.presF, 0.7, knob5(a.presence) * 7);
    const col = PA_TUBES[tube].col;
    this.color.set('peak', fs, col[0], col[1], col[2]);
    // level: Level knob, per-amp trim, partial loudness compensation of Gain and Master
    this.outGT = db2g(knob5(a.level) * 15 + r.trim - 0.6 * (mDb - mMid)) * eng.gainComp() * 0.4;
  }
  // per sample: smoothing of its gains and the fade around a model change
  tick(sm, swStep) {
    this.paIn += sm * (this.paInT - this.paIn);
    this.outG += sm * (this.outGT - this.outG);
    if (this.nextId) {
      this.swGain -= swStep;
      if (this.swGain <= 0) { this.swGain = 0; this.swapNow = true; }
    } else if (this.swGain < 1) this.swGain = Math.min(1, this.swGain + swStep);
  }
  // one sample: v = the oversampled signal after the pedals, g = the gate. A NAM capture only collects its input here
  // (the model runs on the whole block in namPost)
  run(v, i, g, sm) {
    if (this.engId === 'nam') {
      this.namIn += sm * (this.namInT - this.namIn);
      this.nBuf[i] = this.osd.down(v) * this.namIn;
      this.nGain[i] = this.outG * g * this.swGain;
      return 0;
    }
    const eng = this.eng, pa = this.pa, paIn = this.paIn, ob = this.ob;
    for (let k = 0; k < this.L; k++) ob[k] = pa.run(eng.run(v[k]) * paIn);
    let y = this.osd.down(ob);
    y = this.depth.run(y);
    y = this.pres.run(y);
    y = this.color.run(y);
    y = this.otLP.run(y);
    return this.dcOut.hp(y) * this.outG * g * this.swGain;
  }
  // after the NAM model: its loudness brought to -18 dB, EQ, then output level, gate and fades (saved per sample in nGain)
  namPost(out, n) {
    const nb = this.nBuf, ng = this.nGain, k = this.namOut;
    if (this.nam) this.nam.process(nb, nb, n); else nb.fill(0, 0, n);
    for (let i = 0; i < n; i++) {
      const y = this.nPres.run(this.nTreb.run(this.nMid.run(this.nBass.run(nb[i] * k))));
      out[i] = this.dcOut.hp(y) * ng[i];
    }
  }
  reset() {
    [this.depth, this.pres, this.color, this.otLP, this.nBass, this.nMid, this.nTreb, this.nPres].forEach((b) => b.reset());
    if (this.nam) this.nam.reset();
    this.dcOut.y = 0; this.osd.reset(); this.eng.reset(); this.pa.reset();
  }
}

class AmpProcessor extends AudioWorkletProcessor {
  constructor(options) {
    super();
    const fs = sampleRate;
    this.fs = fs;
    this.L = fs > 60000 ? 2 : 4;
    this.fo = fs * this.L;
    this.os = new Oversampler(this.L, 16 * this.L);
    this.ob = new Float64Array(this.L);
    // pedal order before the amp (gate stays first): codes 0 comp, 1 wah, 2 pitch, 3 drive. A drive that is not last
    // gets its own oversampling (os2); the last one runs inside the amp's oversampled loop as before.
    this.preOrd = [0, 1, 2, 3]; this.drvLast = true;
    this.os2 = new Oversampler(this.L, 16 * this.L); this.ob2 = new Float64Array(this.L);
    this.sm = 1 - Math.exp(-1 / (0.015 * fs));

    // the amps: A always, B for the dual amp (gA / gB = how much of each, smoothed)
    this.A = new AmpCore(fs, this.L, this.fo, true, (m) => this.port.postMessage(m));
    this.B = new AmpCore(fs, this.L, this.fo, false, null);
    this.bOnT = 0; this.gA = 1; this.gAT = 1; this.gB = 0; this.gBT = 0;
    this.oA = new Float32Array(512); this.oB = new Float32Array(512);

    this.dcIn = new OnePole(); this.dcIn.set(12, fs);
    this.dHP = new OnePole(); this.dLP1 = new OnePole(); this.dLP2 = new OnePole(); this.dLP3 = new OnePole(); this.dHP2 = new OnePole();
    this.dGBW = new OnePole(); this.dDC = new OnePole(); this.dShelf = new Biquad(); this.dMid = new Biquad();
    this.aq = [0, 1, 2, 3, 4, 5, 6].map(() => new Biquad()); // acoustic simulator: a fixed chain of filters
    this.gEnv = 0; this.gGain = 1; this.gHold = 0; this.gTarget = 1; this.gateOn = false;
    // swell (gate pedal mode 'swell'): every new pick attack starts the volume from 0 and raises it over swT; the gain rides
    // with the gate's, i.e. after the amp (a volume pedal after the distortion), so it swells evenly even at high gain
    this.swOn = false; this.swPh = 1; this.swG = 1; this.swE = 0; this.swArm = true; this.swWait = 0;
    this.swHist = new Float32Array(6); this.swHi = 0; this.swCnt = 0; // the level every 32 samples, the last ~4 ms
    this.nr = new NoiseReducer(fs);
    this.cEnv = 0;
    this.inG = 1; this.inGT = 1;
    this.dG = 1; this.dGT = 1; this.dG2 = 1; this.dLv = 1; this.dLvT = 1; this.dMix = 0; this.dMixT = 0; this.dMode = 1; this.kBlend = 0.5;
    this.cMix = 0; this.cMixT = 0; this.cThr = -20; this.cSlope = 0.75; this.cMk = 0; this.cAtk = 0.1; this.cRel = 0.001;
    // wah / filter
    this.wSvf = new SVF(); this.wMix = 0; this.wMixT = 0; this.wMode = 0; this.wPos = 0.5; this.wPosT = 0.5;
    this.wEnv = 0; this.wLfo = 0; this.wLfoInc = 0; this.wQ = 6; this.wSens = 5; this.wDepth = 0.5; this.wCnt = 0;
    this.wEnvA = 1 - Math.exp(-1 / (0.002 * fs)); this.wEnvR = 1 - Math.exp(-1 / (0.12 * fs));
    // pitch shifter
    this.psA = new PitchShifter(fs, 46); this.psB = new PitchShifter(fs, 46);
    this.pMix = 0; this.pMixT = 0; this.pTwo = false; this.pDown = true; this.pLp = new OnePole(); this.pLp.set(3500, fs);
    this.pSub = false; this.sub = new OctaveDivider(fs); this.pSyn = false; this.syn = new GuitarSynth(fs);
    this.pHarm = false; this.track = new PitchTrack(fs); this.hKey = 0; this.hSteps = 2; this.hNote = -1; this.hR = 1; this.hRT = 1;
    this.hGl = 1 - Math.exp(-1 / (0.012 * fs)); // the harmony voice glides to a new interval in about 12 ms
    this.wR = this.wRT = 1; this.pWham = false; // whammy: ratio now / target

    this.flip = 1e-18;
    this.meterN = 0; this.inPk = 0; this.outPk = 0; this.grPk = 0;

    this.p = null; this.dirty = false;
    if (options && options.processorOptions && options.processorOptions.params) { this.p = options.processorOptions.params; this.dirty = true; }
    this.port.onmessage = (e) => {
      const d = e.data;
      if (d && d.type === 'params') { this.p = d.params; this.dirty = true; }
      else if (d && d.type === 'nam') this.setNam(d.model || null);
    };
  }

  setNam(spec) { this.A.setNam(spec); this.B.setNam(spec); } // the same capture for both amps

  update() {
    this.dirty = false;
    const p = this.p, fs = this.fs, fo = this.fo;
    this.inGT = db2g(clamp(num(p.input && p.input.gain, 0), -24, 30));
    this.nr.set(p.input ? p.input.nr : 0);

    const g = p.gate || {};
    const thr = clamp(num(g.thresh, -60), -100, 0);
    this.gateOn = !!g.on;
    this.gOpen = db2g(thr); this.gClose = db2g(thr - 6);
    this.gEnvDecay = Math.exp(-1 / (0.010 * fs));
    this.gHoldN = Math.round(0.04 * fs);
    this.gAtk = 1 - Math.exp(-1 / (0.0008 * fs));
    this.gRel = 1 - Math.exp(-1 / (Math.max(5, num(g.release, 80)) * 0.001 * fs));
    const swOn = this.gateOn && g.mode === 'swell';
    if (swOn && !this.swOn) { this.swPh = 0; this.swG = 0; this.swArm = false; }
    this.swOn = swOn;
    this.swStep = 1 / (clamp(num(g.swell, 600), 30, 4000) * 0.001 * fs);
    this.swDec = Math.exp(-1 / (0.03 * fs)); // peak follower: jumps up at once, falls over 30 ms (rides over a low E period)
    this.swDn = 1 - Math.exp(-1 / (0.0008 * fs)); this.swMinN = Math.round(0.07 * fs);

    this.preOrd = preOrder(p.order && p.order.pre);
    this.drvLast = this.preOrd[3] === 3;

    const c = p.comp || {};
    this.cMixT = c.on ? 1 : 0;
    this.cThr = -6 - clamp(num(c.sustain, 5), 0, 10) * 3.4;
    this.cSlope = 0.75;
    this.cMk = -this.cThr * this.cSlope * 0.5 + clamp(num(c.level, 0), -24, 24);
    this.cAtk = 1 - Math.exp(-1 / (Math.max(0.5, num(c.attack, 10)) * 0.001 * fs));
    this.cRel = 1 - Math.exp(-1 / (0.15 * fs));

    // wah: pedal = position (wah), sensitivity (auto-wah) or sweep depth (auto filter)
    const w = p.wah || {};
    this.wMixT = w.on ? clamp(num(w.mix, 100), 0, 100) / 100 : 0;
    this.wMode = w.mode === 'autowah' ? 1 : w.mode === 'autofilter' ? 2 : 0;
    const pedal = clamp(num(w.pedal, 5), 0, 10) / 10;
    this.wPosT = pedal; this.wSens = 0.5 + pedal * 9.5; this.wDepth = pedal;
    this.wQ = 1.5 + clamp(num(w.q, 6), 0, 10) * 1.1;
    this.wLfoInc = clamp(num(w.rate, 1), 0.05, 10) / fs;

    // pitch: octave down/up, both, fifth, own interval, detune (two voices ±9 cents)
    const ps = p.pitch || {};
    this.pMixT = ps.on ? clamp(num(ps.mix, 50), 0, 100) / 100 : 0;
    const iv = Math.round(clamp(num(ps.interval, 7), -24, 24)), st = (n) => Math.pow(2, n / 12);
    let ra = 0.5, rb = 1, two = false;
    if (ps.mode === 'octup') ra = 2;
    else if (ps.mode === 'dual') { ra = 0.5; rb = 2; two = true; }
    else if (ps.mode === 'fifth') ra = st(7);
    else if (ps.mode === 'shift') ra = st(iv);
    else if (ps.mode === 'detune') { ra = Math.pow(2, 9 / 1200); rb = Math.pow(2, -9 / 1200); two = true; }
    // whammy: the foot position (Pedál 0-10) sweeps the shift from none (heel) to the Interval (toe), with a short glide
    const wham = ps.mode === 'whammy';
    if (wham) { this.wRT = st(iv * clamp(num(ps.pos, 10), 0, 10) / 10); if (!this.pWham) this.wR = this.wRT; ra = this.wR; }
    this.pWham = wham;
    this.psA.ratio = ra; this.psB.ratio = rb; this.pTwo = two;
    this.pDown = ps.mode === 'octdown' || ps.mode === undefined || ((ps.mode === 'shift' || wham) && iv < 0);
    this.pSub = ps.mode === 'bass'; // "bass from guitar": analog-style octave divider instead of the shifter
    const syn = ps.mode === 'synth' || ps.mode === 'synthbass'; // guitar synth: square-up + octave below + filter sweep
    if (syn && !this.pSyn) { this.syn.reset(); this.track.reset(); }
    this.pSyn = syn; this.syn.set(ps.mode === 'synthbass', num(ps.filter, 5), num(ps.sweep, 5));
    const harm = ps.mode === 'harmony'; // harmony in a key: the interval follows the played note along the scale
    if (harm && !this.pHarm) { this.track.reset(); this.hNote = -1; this.hR = this.hRT = 1; }
    this.pHarm = harm; this.hKey = Math.round(clamp(num(ps.key, 0), 0, 23)); this.hSteps = harmSteps(num(ps.interval, 7));
    if (harm) { this.pDown = this.hSteps < 0; this.pTwo = false; if (this.hNote >= 0) this.hRT = Math.pow(2, harmonySemis(this.hNote, this.hKey, this.hSteps) / 12); }

    const d = p.drive || {};
    this.dMixT = d.on ? 1 : 0;
    this.dMode = DRIVE_MODES[d.mode] !== undefined ? DRIVE_MODES[d.mode] : 1;
    const dr = clamp(num(d.drive, 5), 0, 10), tn = clamp(num(d.tone, 5), 0, 10) / 10, lv = clamp(num(d.level, 5), 0, 10);
    if (this.dMode === 0) { // clean boost
      this.dGT = db2g(dr * 2);
      this.dShelf.set('high', fo, 1500, 0.7, (tn - 0.5) * 12);
      this.dLvT = db2g((lv - 5) * 3 - 6);
    } else if (this.dMode === 1) { // overdrive (mid hump, soft diodes in the feedback loop)
      this.dGT = db2g(12 + dr * 2.8);
      this.dHP.set(720, fo);
      this.dLP1.set(expMap(600, 6000, tn), fo);
      this.dLvT = db2g((lv - 5) * 3 - 14);
    } else if (this.dMode === 2) { // op-amp distortion with hard diodes
      this.dGT = db2g(10 + dr * 4.6);
      this.dHP.set(80, fo);
      this.dGBW.set(clamp(1.5e6 / this.dGT, 1500, 20000), fo);
      const f = expMap(800, 9000, tn);
      this.dLP1.set(f, fo); this.dLP2.set(f, fo);
      this.dLvT = db2g((lv - 5) * 3 - 20);
    } else if (this.dMode === 3) { // germanium-style fuzz
      this.dGT = db2g(18 + dr * 3.2);
      this.dHP.set(100, fo); this.dDC.set(20, fo);
      const f = expMap(600, 7000, tn);
      this.dLP1.set(f, fo); this.dLP2.set(f, fo);
      this.dLvT = db2g((lv - 5) * 3 - 18);
    } else if (this.dMode === 4) { // transparent overdrive: clean signal blended with soft clipping
      this.dGT = db2g(4 + dr * 3.2);
      this.dHP.set(90, fo);
      this.dShelf.set('high', fo, 1800, 0.7, (tn - 0.5) * 14);
      this.kBlend = clamp(0.7 - dr * 0.06, 0.1, 0.7);
      this.dLvT = db2g((lv - 5) * 3 - 2);
    } else if (this.dMode === 5) { // metal: tight input, huge gain, asymmetric clipping, tone = mids
      this.dGT = db2g(26 + dr * 4.6);
      this.dHP.set(140, fo);
      this.dGBW.set(clamp(3e6 / this.dGT, 2500, 20000), fo);
      this.dMid.set('peak', fo, 850, 0.9, (tn - 0.5) * 18);
      this.dLP1.set(6500, fo); this.dLP2.set(6500, fo);
      this.dLvT = db2g((lv - 5) * 3 - 22);
    } else if (this.dMode === 6) { // sustain fuzz: two clipping stages, tone blends a low and a high branch
      this.dGT = db2g(14 + dr * 3); this.dG2 = db2g(18);
      this.dHP.set(80, fo); this.dHP2.set(120, fo);
      this.dLP1.set(900, fo); this.dLP3.set(1300, fo);
      this.kBlend = tn;
      this.dLvT = db2g((lv - 5) * 3 - 12);
    } else if (this.dMode === 8) { // acoustic simulator: no clipping, the magnetic pickup's sound bent toward an acoustic
      // body: the air and top resonances of a dreadnought (around 100 and 200 Hz; Drive = Body raises them), the
      // boxy low mids and the pickup's own resonance taken out, and the string zing above 4 kHz that a pickup does
      // not hear (Tone = top). A general approximation, not a model of one guitar.
      const q = this.aq;
      q[0].set('hp', fo, 75, 0.71);
      q[1].set('peak', fo, 102, 2.2, 1 + dr * 0.9);
      q[2].set('peak', fo, 205, 1.6, 0.5 + dr * 0.5);
      q[3].set('peak', fo, 620, 0.8, -7);
      q[4].set('peak', fo, 2600, 1.3, -4.5);
      q[5].set('high', fo, 4500, 0.7, 3 + tn * 11);
      q[6].set('lp', fo, 16000, 0.71);
      this.dGT = 1;
      this.dLvT = db2g((lv - 5) * 3 - 1.5);
    } else { // octave fuzz: full-wave rectification adds the octave above
      this.dGT = db2g(16 + dr * 3);
      this.dHP.set(150, fo); this.dDC.set(30, fo);
      const f = expMap(1500, 8000, tn);
      this.dLP1.set(f, fo); this.dLP2.set(f, fo);
      this.dLvT = db2g((lv - 5) * 3 - 14);
    }

    this.A.set(p.amp || {});
    const b = p.amp2 || {}; // dual amp: B gets the same pedals, Mix sets how much of each is heard
    this.bOnT = b.on ? 1 : 0;
    if (b.on) this.B.set(b);
    const mx = b.on ? clamp(num(b.mix, 50), 0, 100) / 100 : 0;
    this.gAT = 1 - mx; this.gBT = mx * ampPol((p.amp || {}).model, b.model) * (b.inv ? -1 : 1); // Ø flips the automatic choice
  }

  compRun(x) { // compressor
    const a = x < 0 ? -x : x;
    this.cEnv += (a > this.cEnv ? this.cAtk : this.cRel) * (a - this.cEnv);
    const over = 20 * Math.log10(this.cEnv + 1e-12) - this.cThr;
    let gr = 0;
    if (over > -3) gr = over < 3 ? this.cSlope * (over + 3) * (over + 3) / 12 : this.cSlope * over;
    if (gr > this.grPk) this.grPk = gr;
    x += this.cMix * (x * db2g(this.cMk - gr) - x);
    return x;
  }
  wahRun(x) { // wah / auto-wah / auto filter: resonant band-pass sweeping ~350 Hz .. 2.2 kHz
    const sm = this.sm, fs = this.fs;
    this.wMix += sm * (this.wMixT - this.wMix);
    let pos;
    if (this.wMode === 0) { this.wPos += sm * (this.wPosT - this.wPos); pos = this.wPos; }
    else if (this.wMode === 1) {
      const a = x < 0 ? -x : x;
      this.wEnv += (a > this.wEnv ? this.wEnvA : this.wEnvR) * (a - this.wEnv);
      pos = clamp(this.wEnv * this.wSens * 4, 0, 1);
    } else {
      this.wLfo += this.wLfoInc; if (this.wLfo >= 1) this.wLfo -= 1;
      pos = 0.5 + 0.5 * this.wDepth * Math.sin(TAU * this.wLfo);
    }
    if ((this.wCnt++ & 7) === 0) this.wSvf.set(350 * Math.pow(6.3, pos), fs, this.wQ);
    const bp = this.wSvf.run(x);
    x += this.wMix * (1.6 * bp + 0.25 * this.wSvf.lp - x);
    return x;
  }
  pitchRun(x) { // pitch shifter / octaves
    const sm = this.sm;
    this.pMix += sm * (this.pMixT - this.pMix);
    let w;
    if (this.pSub) w = this.sub.run(x);
    else if (this.pSyn) w = this.syn.run(x, this.track.run(x));
    else {
      if (this.pHarm) {
        const f = this.track.run(x);
        if (f > 0) {
          const m = 69 + 12 * Math.log2(f / 440);
          if (this.hNote < 0 || Math.abs(m - this.hNote) > 0.6) { this.hNote = Math.round(m); this.hRT = Math.pow(2, harmonySemis(this.hNote, this.hKey, this.hSteps) / 12); }
        }
        this.hR += this.hGl * (this.hRT - this.hR); this.psA.ratio = this.hR;
      } else if (this.pWham) { this.wR += this.hGl * (this.wRT - this.wR); this.psA.ratio = this.wR; }
      w = this.psA.run(x);
      if (this.pTwo) w = 0.6 * (w + this.psB.run(x));
      if (this.pDown) w = this.pLp.lp(w);
    }
    x += this.pMix * (w - x);
    return x;
  }
  driveRun(x) { // the drive pedal earlier in the chain than right before the amp: its own oversampling
    const up = this.os2.up(x), ob = this.ob2;
    for (let k = 0; k < this.L; k++) { const v = up[k], w = this.drive(v); ob[k] = v + this.dMix * (w - v); }
    return this.os2.down(ob);
  }
  drive(v) {
    const m = this.dMode;
    if (m === 0) {
      v = this.dShelf.run(v) * this.dG;
      v = 2.5 * fastTanh(v * 0.4);
    } else if (m === 1) {
      const h = this.dHP.hp(v);
      v = v + 0.45 * Math.tanh(h * this.dG * 2.2222);
      v = this.dLP1.lp(v);
    } else if (m === 2) {
      let h = this.dGBW.lp(this.dHP.hp(v) * this.dG);
      h = h > 1 ? 1 : h < -1 ? -1 : h;
      h = 1.5 * h - 0.5 * h * h * h;
      v = this.dLP2.lp(this.dLP1.lp(h));
    } else if (m === 3) {
      let h = Math.tanh(this.dHP.hp(v) * this.dG + 0.3) - 0.2913126;
      h = h > 0.8 ? 0.8 : h < -0.8 ? -0.8 : h;
      v = this.dLP2.lp(this.dLP1.lp(this.dDC.hp(h)));
    } else if (m === 4) {
      const c = 1.4 * fastTanh(this.dHP.hp(v) * this.dG * 0.7);
      v = this.dShelf.run(v * this.kBlend + c * (1 - this.kBlend));
    } else if (m === 5) {
      let h = this.dGBW.lp(this.dHP.hp(v) * this.dG);
      if (h > 0) { const t = h > 1 ? 1 : h; h = t - t * t * t / 3; } else { const t = h < -0.75 ? -1 : h / 0.75; h = 0.75 * (t - t * t * t / 3); }
      v = this.dLP2.lp(this.dLP1.lp(this.dMid.run(h)));
    } else if (m === 6) {
      const s1 = fastTanh(this.dHP.hp(v) * this.dG);
      const s2 = fastTanh(this.dHP2.hp(s1) * this.dG2);
      const lo = this.dLP1.lp(s2), hi = s2 - this.dLP3.lp(s2);
      v = lo * (1 - this.kBlend) + hi * this.kBlend * 1.6;
    } else if (m === 8) {
      const q = this.aq;
      v = q[6].run(q[5].run(q[4].run(q[3].run(q[2].run(q[1].run(q[0].run(v)))))));
    } else {
      const h = fastTanh(this.dHP.hp(v) * this.dG);
      const r = this.dDC.hp(h < 0 ? -h : h);
      v = this.dLP2.lp(this.dLP1.lp(fastTanh(1.5 * (0.6 * r + 0.4 * h))));
    }
    return v * this.dLv;
  }

  process(inputs, outputs) {
    const out = outputs[0] && outputs[0][0];
    if (!out) return true;
    if (this.dirty && this.p) this.update();
    if (!this.p) { out.fill(0); return true; }
    const A = this.A, B = this.B, bRun = this.bOnT > 0 || this.gB > 1e-4; // amp B runs while it is on or fading out
    if (A.swapNow) A.swap();
    if (bRun && B.swapNow) B.swap();
    const inp = inputs[0] && inputs[0][0];
    const n = out.length, L = this.L, sm = this.sm;
    const swStep = 1 / (0.008 * this.fs);
    if (this.oA.length < n) { this.oA = new Float32Array(n); this.oB = new Float32Array(n); }
    A.grow(n); if (bRun) B.grow(n);
    const oA = this.oA, oB = this.oB, ob = this.ob, dl = this.drvLast;
    for (let i = 0; i < n; i++) {
      let x = inp ? inp[i] : 0;
      const ax = x < 0 ? -x : x;
      if (ax > this.inPk) this.inPk = ax;

      this.inG += sm * (this.inGT - this.inG);
      A.tick(sm, swStep); // amp switching: fade out, swap the model at the next block (swap), fade in
      if (bRun) B.tick(sm, swStep);
      this.dG += sm * (this.dGT - this.dG);
      this.dLv += sm * (this.dLvT - this.dLv);
      this.dMix += sm * (this.dMixT - this.dMix);
      this.cMix += sm * (this.cMixT - this.cMix);

      x = this.dcIn.hp(x * this.inG) + this.flip;
      this.flip = -this.flip;

      if (this.gateOn) {
        const a = x < 0 ? -x : x;
        this.gEnv = a > this.gEnv ? a : this.gEnv * this.gEnvDecay;
        if (this.gEnv > this.gOpen) { this.gTarget = 1; this.gHold = this.gHoldN; }
        else if (this.gEnv < this.gClose) { if (this.gHold > 0) this.gHold--; else this.gTarget = 0; }
      } else this.gTarget = 1;
      if (this.nr.on) x = this.nr.run(x); // hiss and hum down band by band, before anything distorts them
      this.gGain += (this.gTarget > this.gGain ? this.gAtk : this.gRel) * (this.gTarget - this.gGain);
      let gg = this.gGain;
      if (this.swOn) { // a new attack = the level jumps by 40 % or more within ~4 ms (also over a note that still rings)
        const a = x < 0 ? -x : x;
        this.swE = a > this.swE ? a : this.swE * this.swDec;
        const old = this.swHist[this.swHi];
        if (++this.swCnt >= 32) { this.swCnt = 0; this.swHist[this.swHi] = this.swE; this.swHi = (this.swHi + 1) % 6; }
        if (this.swWait > 0) this.swWait--;
        if (this.swArm && this.swWait === 0 && this.swE > 1.4 * old + 0.3 * this.gClose && this.swE > 0.6 * this.gOpen) {
          this.swPh = 0; this.swArm = false; this.swWait = this.swMinN;
        } else if (!this.swArm && this.swE < 1.15 * old + 0.3 * this.gClose) this.swArm = true;
        if (this.swPh < 1) { this.swPh += this.swStep; if (this.swPh > 1) this.swPh = 1; }
        const t = this.swPh * this.swPh; // slow start, like a foot on a volume pedal
        this.swG += (t < this.swG ? this.swDn : 0.5) * (t - this.swG); // down in ~4 ms (no click), up as the curve says
        gg *= this.swG;
      }

      const po = this.preOrd;
      for (let e = 0; e < 4; e++) {
        const c = po[e];
        if (c === 0) { if (this.cMix > 1e-4) x = this.compRun(x); }
        else if (c === 1) { if (this.wMixT > 0 || this.wMix > 1e-4) x = this.wahRun(x); }
        else if (c === 2) { if (this.pMixT > 0 || this.pMix > 1e-4) x = this.pitchRun(x); }
        else if (!this.drvLast && this.dMix > 1e-4) x = this.driveRun(x);
      }

      const up = this.os.up(x);
      for (let k = 0; k < L; k++) { let v = up[k]; if (dl && this.dMix > 1e-4) { const w = this.drive(v); v += this.dMix * (w - v); } ob[k] = v; }
      oA[i] = A.run(ob, i, gg, sm);
      if (bRun) oB[i] = B.run(ob, i, gg, sm);
    }
    if (A.engId === 'nam') A.namPost(oA, n);
    if (bRun && B.engId === 'nam') B.namPost(oB, n);
    let bad = false;
    for (let i = 0; i < n; i++) {
      let y = oA[i];
      if (bRun) { this.gA += sm * (this.gAT - this.gA); this.gB += sm * (this.gBT - this.gB); y = y * this.gA + oB[i] * this.gB; }
      if (!(y === y)) { y = 0; bad = true; }
      out[i] = y;
      const ay = y < 0 ? -y : y;
      if (ay > this.outPk) this.outPk = ay;
    }
    if (!bRun) { this.gA = this.gAT; this.gB = 0; }
    if (bad) this.resetAll();
    if (++this.meterN >= 8) {
      this.port.postMessage({ type: 'meter', inPk: this.inPk, outPk: this.outPk, gr: this.grPk, gate: this.gGain });
      this.meterN = 0; this.inPk = 0; this.outPk = 0; this.grPk = 0;
    }
    return true;
  }

  resetAll() {
    this.nr.reset();
    [this.dShelf, this.dMid].forEach((b) => b.reset());
    this.A.reset(); this.B.reset();
    [this.dcIn, this.dHP, this.dHP2, this.dLP1, this.dLP2, this.dLP3, this.dGBW, this.dDC, this.pLp].forEach((o) => { o.y = 0; });
    this.os.reset(); this.os2.reset(); this.wSvf.reset(); this.psA.reset(); this.psB.reset(); this.sub.reset(); this.syn.reset(); this.track.reset(); this.hNote = -1;
    this.cEnv = 0; this.gEnv = 0; this.wEnv = 0; this.swE = 0; this.swHist.fill(0);
  }
}

// ---------------- freeze (sustainer): holds the sound of the moment it is switched on, the player plays over it ----------------
// The last second is kept in a ring all the time. On switching on, the stretch after the loudest moment (the pick attack)
// is analysed (Hann frames, N = ~85 ms, hop N/4): each bin keeps its average level and its own frequency (the phase step
// between the last two frames). Playing it back is a phase vocoder that only advances the phases, so every partial rings
// on steadily at the same loudness. It starts from the last frame's own phases (neighbouring bins of one partial stay in
// step, so nothing cancels); R is the same sound turned by 90 degrees (wide, same level). Both sides come out of one
// inverse FFT (L real, R imaginary). Mix / attack / release.
class Freeze {
  constructor(fs) {
    let n = 1; while (n < 1.2 * fs) n <<= 1;
    this.fs = fs; this.ring = new Float32Array(n); this.mask = n - 1; this.w = 0;
    const N = fs > 50000 ? 8192 : 4096, H = N >> 2;
    this.N = N; this.H = H; this.cap = new Float32Array(Math.round(0.9 * fs));
    this.win = new Float32Array(N); for (let t = 0; t < N; t++) this.win[t] = 0.5 - 0.5 * Math.cos(2 * Math.PI * t / N);
    const nb = (N >> 1) + 1;
    this.dph = new Float64Array(nb); // per bin: its phase step per hop, then its phasor z (zr, zi) and the turn per hop (rc, rs)
    this.zr = new Float64Array(nb); this.zi = new Float64Array(nb); this.rc = new Float64Array(nb); this.rs = new Float64Array(nb); this.nf = 0;
    this.re = new Float64Array(N); this.im = new Float64Array(N); this.are = new Float64Array(N); this.aim = new Float64Array(N);
    this.apw = new Float64Array(nb); this.aph = new Float64Array(nb); this.nfr = 0; this.afr = 0; this.af0 = 0; this.ast = 0;
    this.nzr = new Float64Array(nb); this.nzi = new Float64Array(nb); this.nrc = new Float64Array(nb); this.nrs = new Float64Array(nb);
    this.cos = new Float64Array(N >> 1); this.sin = new Float64Array(N >> 1);
    for (let k = 0; k < N >> 1; k++) { this.cos[k] = Math.cos(2 * Math.PI * k / N); this.sin[k] = -Math.sin(2 * Math.PI * k / N); }
    this.rev = new Uint32Array(N); for (let k = 0, b = Math.log2(N); k < N; k++) { let r = 0; for (let q = 0; q < b; q++) r |= ((k >> q) & 1) << (b - 1 - q); this.rev[k] = r; }
    this.accL = new Float32Array(N); this.accR = new Float32Array(N); this.pos = 0; this.cnt = 0;
    this.on = false; this.has = false; this.lvl = 0; this.mix = 0.8; this.atk = 0.01; this.rel = 0.001; this.seed = 12345;
    this.oL = 0; this.oR = 0;
    // warm up (here, not on the audio thread later): the first real switch-on would otherwise run cold code
    for (let r = 0; r < 4; r++) { this.capture(); for (let g = 0; g < 400 && this.nfr > 0; g++) this.analyse(); this.has = true; for (let g = 0; g < 8; g++) this.frame(); }
    this.has = false; this.accL.fill(0); this.accR.fill(0); this.pos = 0; this.cnt = 0; this.nf = 0;
  }
  rnd() { this.seed = (this.seed * 1664525 + 1013904223) >>> 0; return this.seed / 4294967296; }
  set(on, mix, atkMs, relMs) {
    if (on && !this.on) this.capture();
    this.on = on; this.mix = mix;
    this.atk = 1 - Math.exp(-4.6 / (Math.max(5, atkMs) * 0.001 * this.fs)); // reaches 99 % in the set time
    this.rel = 1 - Math.exp(-4.6 / (Math.max(20, relMs) * 0.001 * this.fs));
  }
  fft(re, im, inv) { // in place, radix 2; inv = inverse without the 1 / N
    const N = this.N, rev = this.rev;
    for (let k = 0; k < N; k++) { const r = rev[k]; if (r > k) { let t = re[k]; re[k] = re[r]; re[r] = t; t = im[k]; im[k] = im[r]; im[r] = t; } }
    for (let len = 2; len <= N; len <<= 1) {
      const half = len >> 1, step = N / len;
      for (let s = 0; s < N; s += len) for (let k = 0; k < half; k++) {
        const c = this.cos[k * step], sn = inv ? -this.sin[k * step] : this.sin[k * step], a = s + k, b = a + half;
        const tr = re[b] * c - im[b] * sn, ti = re[b] * sn + im[b] * c;
        re[b] = re[a] - tr; im[b] = im[a] - ti; re[a] += tr; im[a] += ti;
      }
    }
  }
  capture() { // copy what just rang and plan the analysis; the frames are analysed one per 128 samples (analyse())
    const n = this.cap.length, m = this.mask, N = this.N, H = this.H, cap = this.cap;
    for (let i = 0; i < n; i++) cap[i] = this.ring[(this.w - n + i) & m];
    // skip the pick attack: start 30 ms after the loudest 10 ms block, if at least 2 frames are left
    const B = Math.round(0.01 * this.fs); let best = 0, bi = 0;
    for (let b = 0; b + B <= n; b += B) { let e = 0; for (let i = b; i < b + B; i++) e += cap[i] * cap[i]; if (e > best) { best = e; bi = b; } }
    let c0 = bi + 3 * B; if (n - c0 < N + H) c0 = Math.max(0, n - N - H);
    this.nfr = Math.min(8, 1 + Math.floor((n - N - c0) / H)); this.afr = 0; this.ast = 0; this.af0 = n - N - (this.nfr - 1) * H;
    this.apw.fill(0);
  }
  analyse() { // one small step of the analysis per 128 samples (window + FFT, then the bins in chunks, then the set-up),
    // so switching on never costs a long block; after the last step the new sound takes over (the overlap-add blends it in)
    const N = this.N, H = this.H, nb = (N >> 1) + 1, re = this.are, im = this.aim, CH = 512, st = this.ast;
    if (this.afr < this.nfr) {
      if (st === 0) {
        const cap = this.cap, win = this.win, f0 = this.af0 + this.afr * H;
        for (let t = 0; t < N; t++) { re[t] = cap[f0 + t] * win[t]; im[t] = 0; }
        this.fft(re, im, false); this.ast = 1; return;
      }
      const first = this.afr === 0, pw = this.apw, prev = this.aph, dph = this.dph, k1 = Math.min(nb, st * CH);
      for (let k = (st - 1) * CH; k < k1; k++) {
        const a = re[k], b = im[k], ph = Math.atan2(b, a);
        pw[k] += a * a + b * b;
        if (!first) { // the bin's own frequency: phase step over one hop, around the bin centre
          const e = 2 * Math.PI * k * H / N; let d = ph - prev[k] - e; d -= 2 * Math.PI * Math.round(d / (2 * Math.PI));
          dph[k] = e + d;
        }
        prev[k] = ph;
      }
      if (k1 < nb) { this.ast = st + 1; return; }
      this.ast = 0; if (++this.afr < this.nfr) return;
    }
    // set-up of the new phasors (the old sound keeps playing until the last chunk)
    const ok = this.afr >= 2, pw = this.apw, prev = this.aph, dph = this.dph, k0 = this.ast * CH, k1 = Math.min(nb, k0 + CH);
    const nzr = this.nzr, nzi = this.nzi, nrc = this.nrc, nrs = this.nrs;
    for (let k = k0; k < k1; k++) {
      const mg = ok ? Math.sqrt(pw[k] / this.afr) : 0;
      nzr[k] = mg * Math.cos(prev[k]); nzi[k] = mg * Math.sin(prev[k]); nrc[k] = Math.cos(dph[k]); nrs[k] = Math.sin(dph[k]);
    }
    if (k1 < nb) { this.ast++; return; }
    this.nfr = 0; this.ast = 0;
    this.zr.set(nzr); this.zi.set(nzi); this.rc.set(nrc); this.rs.set(nrs);
    if (!this.has) { this.accL.fill(0); this.accR.fill(0); this.pos = 0; this.cnt = 0; }
    this.has = ok;
  }
  frame() { // one hop of the held sound, both sides, overlap-added into accL / accR
    // each bin's phasor turns by its own step (no trig per hop). L = z, R = i z (90 degrees on); packed as L + i R into one
    // inverse FFT, the positive bins cancel and the negative ones are 2 conj(z): real part = L, imaginary part = R
    const N = this.N, nb = (N >> 1) + 1, re = this.re, im = this.im, win = this.win, zr = this.zr, zi = this.zi, rc = this.rc, rs = this.rs;
    const fix = ++this.nf % 512 === 0; // rounding makes |z| creep over many minutes: hold it every 512 hops
    for (let k = 0; k < nb; k++) {
      const a = zr[k], b = zi[k]; let x = a * rc[k] - b * rs[k], y = a * rs[k] + b * rc[k];
      if (fix) { const m0 = Math.hypot(a, b), m1 = Math.hypot(x, y); if (m1 > 0) { x *= m0 / m1; y *= m0 / m1; } }
      zr[k] = x; zi[k] = y;
      if (k === 0 || k === nb - 1) { re[k] = x; im[k] = -y; }
      else { re[k] = 0; im[k] = 0; re[N - k] = 2 * x; im[N - k] = -2 * y; }
    }
    this.fft(re, im, true);
    const g = 1 / (N * 1.5), pos = this.pos, aL = this.accL, aR = this.accR, M = N - 1; // 1 / N of the inverse; Hann x Hann at 75 % sums to 1.5
    for (let t = 0; t < N; t++) { const w = win[t] * g, q = (pos + t) & M; aL[q] += re[t] * w; aR[q] += im[t] * w; }
  }
  run(x) { // x = what reaches the pedal; sets oL / oR (the held sound only, already times level and mix)
    this.ring[this.w] = x; this.w = (this.w + 1) & this.mask;
    if (this.nfr > 0 && (this.w & 127) === 0) this.analyse();
    this.lvl += (this.on ? this.atk * (1 - this.lvl) : -this.rel * this.lvl);
    if ((this.lvl < 1e-5 && !this.on) || !this.has) { if (!this.on) this.lvl = 0; this.oL = 0; this.oR = 0; return; }
    if (this.cnt === 0) this.frame();
    if (++this.cnt >= this.H) this.cnt = 0;
    const p = this.pos, k = this.lvl * this.mix;
    this.oL = this.accL[p] * k; this.oR = this.accR[p] * k; this.accL[p] = 0; this.accR[p] = 0;
    this.pos = (p + 1) & (this.N - 1);
  }
}

// ---------------- effects after the cabinet (stereo out) ----------------
// EQ -> doubler -> modulation -> delay -> reverb -> freeze (any order) -> studio compressor -> looper -> master volume + safety limiter
const EQ_F = [100, 200, 400, 800, 1600, 3200, 6400];
const FDN_MS = [31.7, 37.1, 40.3, 44.1, 50.2, 56.9, 61.0, 68.9];
const AP_MS = [4.77, 3.59, 12.73, 9.30];
const MOD_MODES = { chorus: 0, flanger: 1, phaser: 2, tremolo: 3, vibrato: 4, univibe: 5, rotary: 6, autopan: 7, ring: 8, stutter: 9 };
const DELAY_MODES = { stereo: 0, pingpong: 1, analog: 2, tape: 3, reverse: 4 };
const REVERB_MODES = { room: 0, hall: 1, plate: 2, spring: 3, shimmer: 4 };
const REVERB_SCALE = [0.45, 1.0, 0.72, 0.55, 1.2], REVERB_AP = [0.55, 0.6, 0.72, 0.65, 0.62];
const VIBE_F = [1, 1.6, 2.6, 4.2];

class FxProcessor extends AudioWorkletProcessor {
  constructor(options) {
    super();
    const fs = sampleRate;
    this.fs = fs;
    this.sm = 1 - Math.exp(-1 / (0.02 * fs));
    this.lowCut = new Biquad(); this.highCut = new Biquad();
    this.eq = EQ_F.map(() => new Biquad()); this.eqR = EQ_F.map(() => new Biquad()); // right channel once the sound is stereo
    this.eqOn = 0; this.eqOnT = 0; this.eqLv = 1;
    this.postOrd = [0, 1, 2, 3, 4];

    this.dbBuf = new Delay(Math.ceil(0.06 * fs)); this.dbLP = new OnePole(); this.dbLP.set(7000, fs);
    this.dbW = 0; this.dbWT = 0; this.dbT = 0.018 * fs; this.dbPh1 = 0; this.dbPh2 = 0.37;

    this.mBuf = new Delay(Math.ceil(0.05 * fs)); this.mBufR = new Delay(Math.ceil(0.05 * fs));
    this.ph = 0; this.phInc = 0; this.modRate = 1; this.modMode = 0; this.modOn = 0; this.modOnT = 0; this.modDepth = 0.5; this.modMix = 0.5;
    this.stG = 1; this.stA = 1 - Math.exp(-1 / (0.0012 * fs)); // killswitch: gain and its ~1 ms edge (no clicks)
    this.apL = new Float64Array(4); this.apR = new Float64Array(4); this.phFbL = 0; this.phFbR = 0;
    this.vibeL = VIBE_F.map(() => new Allpass1()); this.vibeR = VIBE_F.map(() => new Allpass1()); this.vibeCnt = 0;
    this.rot = { h: new Delay(Math.ceil(0.006 * fs)), d: new Delay(Math.ceil(0.006 * fs)), xo: new OnePole(), hPh: 0, dPh: 0.25, hSpd: 0.8, dSpd: 0.7,
      hA: 1 - Math.exp(-1 / (0.7 * fs)), dA: 1 - Math.exp(-1 / (2.5 * fs)) };
    this.rot.xo.set(800, fs);
    this.ringPh = 0; this.ringInc = 0;

    this.dlL = new Delay(Math.ceil(2.1 * fs)); this.dlR = new Delay(Math.ceil(2.1 * fs));
    this.dlTL = new OnePole(); this.dlTR = new OnePole(); this.dlHPL = new OnePole(); this.dlHPR = new OnePole();
    this.dlHPL.set(140, fs); this.dlHPR.set(140, fs);
    this.dlCur = 0.38 * fs; this.dlT = this.dlCur; this.dlSlew = 1 - Math.exp(-1 / (0.08 * fs));
    this.dlFb = 0.3; this.dlWet = 0; this.dlWetT = 0; this.dlIn = 0; this.dlInT = 0; this.ping = false; this.dlMode = 0; this.dlCut = false; this.rvCut = false; this.dlOff = false; this.rvOff = false;
    this.wow = 0; this.flut = 0; this.revPos = 0;

    this.pre = new Delay(Math.ceil(0.25 * fs)); this.preN = 0;
    this.rvHP = new OnePole(); this.rvHP.set(150, fs);
    this.ap = AP_MS.map((ms) => ({ buf: new Float64Array(Math.max(1, Math.round(ms * 0.001 * fs))), i: 0 }));
    // delay lines are allocated for the largest reverb type; each type uses its own length
    this.lines = FDN_MS.map((ms) => {
      const n = Math.max(1, Math.round(ms * 0.001 * fs));
      return { buf: new Float64Array(Math.ceil(ms * 1.25 * 0.001 * fs) + 1), i: 0, n, g: 0.5, lp: 0 };
    });
    this.fv = new Float64Array(8);
    this.rvDamp = 0.5; this.rvIn = 0; this.rvInT = 0; this.rvWet = 0; this.rvWetT = 0; this.rvMode = 1; this.apG = 0.6;
    this.spring = [0, 1, 2, 3, 4, 5, 6, 7].map(() => new Allpass1(0.68));
    this.spHPL = new OnePole(); this.spHPR = new OnePole(); this.spLPL = new OnePole(); this.spLPR = new OnePole();
    this.spHPL.set(280, fs); this.spHPR.set(280, fs); this.spLPL.set(4200, fs); this.spLPR.set(4200, fs);
    this.shim = new PitchShifter(fs, 80); this.shim.ratio = 2; this.shimAmt = 0; this.rvLast = 0;

    // looper: 60 s stereo, allocated on the first recording
    this.loop = null; this.lMode = 0; this.lPos = 0; this.lLen = 0; this.lCmd = null; this.lLvl = 1; this.lMax = Math.round(60 * fs);

    this.vol = 0; this.volT = 0;
    this.flip = 1e-18;
    this.meterN = 0; this.pkL = 0; this.pkR = 0; this.lim = 0;
    // studio compressor (FET style, after the reverb): fixed threshold, Input sets how hard it works
    this.scOn = 0; this.scOnT = 0; this.scEnv = 0; this.scIn = 1; this.scOut = 1; this.scMix = 1; this.scSlope = 0.75; this.scKnee = 6;
    this.scAtk = 0.5; this.scRel = 0.001; this.scSat = 1; this.scGr = 0; this.scGrPk = 0; this.scB = fastTanh(0.04);
    this.scAvg = 0; this.scSlow = 1 - Math.exp(-1 / (0.8 * fs)); // automatic makeup: follows the reduction over about a second
    this.frz = new Freeze(fs);

    this.p = null; this.dirty = false;
    if (options && options.processorOptions && options.processorOptions.params) { this.p = options.processorOptions.params; this.dirty = true; }
    this.port.onmessage = (e) => { const d = e.data; if (d && d.type === 'params') { this.p = d.params; this.dirty = true; } };
  }

  update() {
    this.dirty = false;
    const p = this.p, fs = this.fs;
    const cab = p.cab || {};
    this.lowCut.set('hp', fs, clamp(num(cab.lowCut, 20), 10, 400), 0.707);
    this.highCut.set('lp', fs, clamp(num(cab.highCut, 20000), 1500, fs * 0.45), 0.707);

    const eq = p.eq || {}, bands = Array.isArray(eq.bands) ? eq.bands : [];
    this.eqOnT = eq.on ? 1 : 0;
    for (let b = 0; b < EQ_F.length; b++) { this.eq[b].set('peak', fs, EQ_F[b], 1.1, clamp(num(bands[b], 0), -15, 15)); Object.assign(this.eqR[b], { b0: this.eq[b].b0, b1: this.eq[b].b1, b2: this.eq[b].b2, a1: this.eq[b].a1, a2: this.eq[b].a2 }); }
    this.postOrd = postOrder(p.order && p.order.post);
    this.eqLv = db2g(clamp(num(eq.level, 0), -24, 24));

    const fz = p.freeze || {};
    this.frz.set(!!fz.on, clamp(num(fz.mix, 80), 0, 100) / 100, clamp(num(fz.attack, 120), 5, 3000), clamp(num(fz.release, 1500), 20, 8000));
    const db = p.doubler || {};
    this.dbWT = db.on ? clamp(num(db.width, 80), 0, 100) / 100 : 0;
    this.dbT = clamp(num(db.time, 18), 5, 40) * 0.001 * fs;

    const md = p.mod || {};
    this.modMode = MOD_MODES[md.mode] !== undefined ? MOD_MODES[md.mode] : 0;
    this.modOnT = md.on ? 1 : 0;
    this.modRate = clamp(num(md.rate, 1), 0.02, 20);
    this.phInc = this.modRate / fs;
    this.modDepth = clamp(num(md.depth, 5), 0, 10) / 10;
    this.modMix = clamp(num(md.mix, 5), 0, 10) / 10;
    // ring modulator: the Rate knob (0.05..8 Hz) picks the carrier, 30 Hz .. 2 kHz
    this.ringInc = 30 * Math.pow(2000 / 30, clamp(Math.log(this.modRate / 0.05) / Math.log(160), 0, 1)) / fs;

    // studio compressor: Input (0-10) drives a fixed threshold; the Input gain and, slowly, most of the average reduction
    // are given back, so Input changes how hard it compresses, not how loud it is; Ratio 4 / 8 / 12 / 20 / all (all buttons in: a near-limiter with a wide knee and more grit);
    // Attack 0.02-0.8 ms and Release 50-1100 ms as on the classic FET units, the release slowing down when it works hard
    const sc = p.scomp || {}, scR = { 4: 4, 8: 8, 12: 12, 20: 20, all: 30 }[sc.ratio] || 4;
    this.scOnT = sc.on ? 1 : 0;
    const scInDb = (clamp(num(sc.input, 4), 0, 10) - 3) * 4;
    this.scIn = db2g(scInDb); this.scOut = db2g(clamp(num(sc.output, 0), -20, 20) - scInDb);
    this.scSlope = 1 - 1 / scR; this.scKnee = sc.ratio === 'all' ? 14 : 6; this.scSat = sc.ratio === 'all' ? 1.6 : 1;
    this.scAtk = 1 - Math.exp(-1 / (clamp(num(sc.attack, 0.2), 0.02, 0.8) * 0.001 * fs));
    this.scRel = 1 - Math.exp(-1 / (clamp(num(sc.release, 300), 50, 1100) * 0.001 * fs));
    this.scMix = clamp(num(sc.mix, 100), 0, 100) / 100;

    const dl = p.delay || {};
    this.dlMode = DELAY_MODES[dl.mode] !== undefined ? DELAY_MODES[dl.mode] : 0;
    this.ping = this.dlMode === 1;
    this.dlInT = dl.on ? 1 : 0;
    const maxT = this.dlMode === 4 ? fs : this.dlL.n - 4; // reverse needs room for 2x the time
    this.dlT = clamp(num(dl.time, 380) * 0.001 * fs, 1, maxT);
    this.dlFb = clamp(num(dl.feedback, 30), 0, 95) / 100;
    // spillover (Settings, on by default): a pedal switched off stops taking sound but its echoes ring out;
    // without it the echoes stop at once and the line is emptied so they never come back
    const spill = p.spill !== false;
    this.dlWetT = dl.on || spill ? clamp(num(dl.mix, 25), 0, 100) / 100 : 0;
    const cutD = !dl.on && !spill; if (cutD && !this.dlOff) this.dlCut = true; this.dlOff = cutD; // empty the line once per switch-off
    const tone01 = clamp(num(dl.tone, 6), 0, 10) / 10;
    const dtone = this.dlMode === 2 ? expMap(1200, 4500, tone01) : this.dlMode === 3 ? expMap(1500, 7000, tone01) : expMap(1500, 12000, tone01);
    this.dlTL.set(dtone, fs); this.dlTR.set(dtone, fs);

    const rv = p.reverb || {};
    const rmode = REVERB_MODES[rv.mode] !== undefined ? REVERB_MODES[rv.mode] : 1;
    if (rmode !== this.rvMode) { // other room size: new line lengths, start clean
      this.rvMode = rmode;
      this.lines.forEach((ln, j) => { ln.n = clamp(Math.round(FDN_MS[j] * REVERB_SCALE[rmode] * 0.001 * fs), 8, ln.buf.length); ln.i = 0; ln.buf.fill(0); ln.lp = 0; });
      this.ap.forEach((a) => a.buf.fill(0)); this.shim.reset(); this.rvLast = 0;
    }
    this.apG = REVERB_AP[rmode];
    this.rvInT = rv.on ? 1 : 0;
    const t60 = clamp(num(rv.decay, 2), 0.1, 20);
    this.lines.forEach((ln) => { ln.g = Math.pow(10, -3 * ln.n / (t60 * fs)); });
    this.preN = Math.round(clamp(num(rv.predelay, 15), 0, 220) * 0.001 * fs);
    const damp = expMap(1500, 14000, clamp(num(rv.tone, 6), 0, 10) / 10) * (rmode === 0 ? 0.6 : rmode === 2 ? 1.4 : 1);
    this.rvDamp = 1 - Math.exp(-TAU * Math.min(damp, fs * 0.45) / fs);
    this.rvWetT = rv.on || spill ? clamp(num(rv.mix, 20), 0, 100) / 100 * 0.9 / Math.sqrt(1 + t60) : 0;
    const cutR = !rv.on && !spill; if (cutR && !this.rvOff) this.rvCut = true; this.rvOff = cutR;
    this.springOn = rmode === 3;
    this.shimAmt = rmode === 4 ? 0.42 : 0;

    // looper buttons arrive as numbered commands; the page sends the last few, so none is lost even if
    // two clicks are merged into one parameter update
    const lp = p.looper || {};
    this.lLvl = clamp(num(lp.level, 100), 0, 150) / 100;
    const hist = Array.isArray(lp.hist) ? lp.hist : (lp.act ? [{ n: num(lp.cmd, 0), act: lp.act }] : []);
    const top = hist.reduce((m, h) => Math.max(m, num(h && h.n, 0)), num(lp.cmd, 0));
    if (this.lCmd === null) this.lCmd = top; // first params: remember, never replay an old command
    else for (const h of hist.slice().sort((a, b) => num(a.n, 0) - num(b.n, 0))) {
      if (num(h.n, 0) > this.lCmd) { this.lCmd = num(h.n, 0); this.loopAction(h.act); }
    }

    const ms = p.master || {};
    this.volT = ms.mute ? 0 : db2g(clamp(num(ms.volume, -6), -60, 12)) * clamp(num(ms.pedal, 1), 0, 1); // pedal = MIDI volume pedal
  }

  // looper: main button = record -> play -> overdub -> play ..., stop, clear
  loopAction(act) {
    const m = this.lMode;
    if (act === 'clear') { this.lMode = 0; this.lLen = 0; this.lPos = 0; return; }
    if (act === 'stop') {
      if (m === 1) this.loopEndRec(this.lPos);
      if (this.lMode !== 0) { this.lMode = 4; this.lPos = 0; }
      return;
    }
    if (m === 0) {
      if (!this.loop) this.loop = { L: new Float32Array(this.lMax), R: new Float32Array(this.lMax) };
      this.lMode = 1; this.lPos = 0;
    } else if (m === 1) this.loopEndRec(this.lPos);
    else if (m === 2) this.lMode = 3;
    else if (m === 3) this.lMode = 2;
    else if (m === 4) { this.lMode = 2; this.lPos = 0; }
  }
  loopEndRec(len) { // close the loop: short fades at both ends so it repeats without a click
    len = Math.max(256, Math.min(len, this.lMax));
    const LB = this.loop.L, RB = this.loop.R, f = Math.min(Math.round(0.005 * this.fs), len >> 2);
    for (let i = 0; i < f; i++) { const g = i / f; LB[i] *= g; RB[i] *= g; LB[len - 1 - i] *= g; RB[len - 1 - i] *= g; }
    this.lLen = len; this.lMode = 2; this.lPos = 0;
  }

  process(inputs, outputs) {
    const o = outputs[0];
    if (!o || !o[0]) return true;
    if (this.dirty && this.p) this.update();
    const outL = o[0], outR = o[1] || o[0];
    if (!this.p) { outL.fill(0); outR.fill(0); return true; }
    const inp = inputs[0] && inputs[0][0];
    const n = outL.length, sm = this.sm, fs = this.fs;
    const fv = this.fv, lines = this.lines, aps = this.ap;
    const dbInc1 = 0.13 / fs, dbInc2 = 0.29 / fs, dbMod = 0.0012 * fs;
    for (let i = 0; i < n; i++) {
      let m = (inp ? inp[i] : 0) + this.flip;
      this.flip = -this.flip;
      this.eqOn += sm * (this.eqOnT - this.eqOn);
      this.dbW += sm * (this.dbWT - this.dbW);
      this.modOn += sm * (this.modOnT - this.modOn);
      this.dlIn += sm * (this.dlInT - this.dlIn);
      this.dlWet += sm * (this.dlWetT - this.dlWet);
      this.rvIn += sm * (this.rvInT - this.rvIn);
      this.rvWet += sm * (this.rvWetT - this.rvWet);
      this.vol += sm * (this.volT - this.vol);

      m = this.highCut.run(this.lowCut.run(m));
      // the pedals after the cab in the player's order; L / R are the same until a stereo effect has run (st)
      let L = m, R = m, st = false;
      const po = this.postOrd;
      for (let e = 0; e < 6; e++) {
        const c = po[e];
        if (c === 0) { // EQ
          if (this.eqOn > 1e-4) {
            let e1 = L;
            for (let b = 0; b < 7; b++) e1 = this.eq[b].run(e1);
            L += this.eqOn * (e1 * this.eqLv - L);
            if (st) { let e2 = R; for (let b = 0; b < 7; b++) e2 = this.eqR[b].run(e2); R += this.eqOn * (e2 * this.eqLv - R); } else R = L;
          }
        } else if (c === 1) { // doubler: a second, slightly late and drifting "take" on the right side
          this.dbBuf.write(st ? 0.5 * (L + R) : L);
          if (this.dbW > 1e-4) {
            this.dbPh1 += dbInc1; if (this.dbPh1 >= 1) this.dbPh1 -= 1;
            this.dbPh2 += dbInc2; if (this.dbPh2 >= 1) this.dbPh2 -= 1;
            const mod = 0.6 * Math.sin(TAU * this.dbPh1) + 0.4 * Math.sin(TAU * this.dbPh2);
            R += this.dbW * (this.dbLP.lp(this.dbBuf.read(this.dbT + dbMod * mod)) - R); st = true;
          }
        } else if (c === 2) { // modulation (each side through its own line, so a stereo sound stays stereo)
          if (this.modOn > 1e-4) { this.modRun(L, R); L = this.oL; R = this.oR; st = true; } else { this.mBuf.write(L); this.mBufR.write(R); }
        } else if (c === 3) { // delay
          if (this.dlIn > 1e-4 || this.dlWet > 1e-4) {
            this.dlCur += this.dlSlew * (this.dlT - this.dlCur);
            const mode = this.dlMode;
            let yl, yr;
            if (mode === 4) { // reverse: two grains read the last stretch backwards, sin^2 cross-fade
              const T = Math.max(64, Math.round(this.dlCur));
              this.revPos = this.revPos + 1 >= T ? 0 : this.revPos + 1;
              const k1 = this.revPos, k2 = k1 + (T >> 1) >= T ? k1 + (T >> 1) - T : k1 + (T >> 1);
              const w1 = Math.sin(Math.PI * k1 / T), w2 = Math.sin(Math.PI * k2 / T);
              yl = this.dlL.readInt(2 * k1 + 1) * w1 * w1 + this.dlL.readInt(2 * k2 + 1) * w2 * w2;
              yr = this.dlR.readInt(2 * k1 + 1) * w1 * w1 + this.dlR.readInt(2 * k2 + 1) * w2 * w2;
            } else {
              let d = this.dlCur;
              if (mode === 2) { this.wow += 0.35 / fs; if (this.wow >= 1) this.wow -= 1; d += 0.0003 * fs * Math.sin(TAU * this.wow); }
              else if (mode === 3) {
                this.wow += 0.55 / fs; if (this.wow >= 1) this.wow -= 1;
                this.flut += 6.5 / fs; if (this.flut >= 1) this.flut -= 1;
                d += 0.0012 * fs * Math.sin(TAU * this.wow) + 0.00012 * fs * Math.sin(TAU * this.flut);
              }
              yl = this.dlL.read(d); yr = this.dlR.read(d);
            }
            let fl = this.dlTL.lp(yl) * this.dlFb, fr = this.dlTR.lp(yr) * this.dlFb;
            if (mode === 2 || mode === 3) { // analog / tape: repeats saturate softly; tape also loses lows
              fl = fastTanh(fl * 1.3) * 0.7692; fr = fastTanh(fr * 1.3) * 0.7692;
              if (mode === 3) { fl = this.dlHPL.hp(fl); fr = this.dlHPR.hp(fr); }
            }
            const il = L * this.dlIn, ir = R * this.dlIn;
            if (this.ping) { this.dlL.write((il + ir) * 0.5 + fr); this.dlR.write(fl); }
            else { this.dlL.write(il + fl); this.dlR.write(ir + fr); }
            L += yl * this.dlWet; R += yr * this.dlWet; st = true;
          } else if (this.dlCut) { this.dlL.buf.fill(0); this.dlR.buf.fill(0); this.dlTL.y = 0; this.dlTR.y = 0; this.dlCut = false; }
        } else if (c === 5) { // freeze: the held sound on top of what is played
          const fz = this.frz; fz.run(st ? 0.5 * (L + R) : L);
          if (fz.lvl > 0) { L += fz.oL; R += fz.oR; st = true; }
        } else { // reverb
          if (this.rvIn > 1e-4 || this.rvWet > 1e-4) {
            let inp2 = this.rvHP.hp((L + R) * 0.5) * this.rvIn;
            if (this.shimAmt > 0) inp2 += this.shimAmt * fastTanh(this.shim.run(this.rvLast)); // octave-up regeneration
            this.pre.write(inp2);
            let x = this.pre.readInt(this.preN);
            if (this.springOn) for (let s = 0; s < 8; s++) x = this.spring[s].run(x); // dispersion: the spring "chirp"
            const apg = this.apG;
            for (let a = 0; a < 4; a++) {
              const ap = aps[a], vd = ap.buf[ap.i], v = x + apg * vd;
              ap.buf[ap.i] = v; if (++ap.i >= ap.buf.length) ap.i = 0;
              x = vd - apg * v;
            }
            const damp = this.rvDamp;
            for (let j = 0; j < 8; j++) { const ln = lines[j]; ln.lp += damp * (ln.buf[ln.i] - ln.lp); fv[j] = ln.lp * ln.g; }
            let wl = fv[0] - fv[2] + fv[4] - fv[6], wr = fv[1] - fv[3] + fv[5] - fv[7];
            for (let h = 1; h < 8; h <<= 1) {
              for (let s = 0; s < 8; s += h << 1) {
                for (let j = s; j < s + h; j++) { const a = fv[j], b = fv[j + h]; fv[j] = a + b; fv[j + h] = a - b; }
              }
            }
            for (let j = 0; j < 8; j++) {
              const ln = lines[j];
              ln.buf[ln.i] = fv[j] * 0.35355339 + ((j & 1) ? -0.5 : 0.5) * x;
              if (++ln.i >= ln.n) ln.i = 0;
            }
            if (this.springOn) { wl = this.spLPL.lp(this.spHPL.hp(wl)) * 1.6; wr = this.spLPR.lp(this.spHPR.hp(wr)) * 1.6; }
            this.rvLast = 0.5 * (wl + wr);
            L += wl * this.rvWet; R += wr * this.rvWet; st = true;
          } else if (this.rvCut) {
            this.lines.forEach((l) => { l.buf.fill(0); l.lp = 0; }); this.ap.forEach((ap) => ap.buf.fill(0)); this.pre.buf.fill(0);
            this.shim.reset(); this.rvLast = 0; this.rvCut = false;
          }
        }
      }

      // studio compressor
      this.scOn += sm * (this.scOnT - this.scOn);
      if (this.scOn > 1e-4) {
        const xl = L * this.scIn, xr = R * this.scIn, a = Math.max(xl < 0 ? -xl : xl, xr < 0 ? -xr : xr);
        let env = this.scEnv;
        env += (a > env ? this.scAtk : this.scRel / (1 + this.scGr * 0.08)) * (a - env);
        this.scEnv = env;
        const over = 20 * Math.log10(env + 1e-9) + 18, k = this.scKnee; // threshold -18 dBFS after the input gain
        const gr = over <= -k / 2 ? 0 : over >= k / 2 ? over * this.scSlope : this.scSlope * (over + k / 2) * (over + k / 2) / (2 * k);
        this.scGr = gr; if (gr > this.scGrPk) this.scGrPk = gr;
        this.scAvg += this.scSlow * (gr - this.scAvg);
        const g = Math.pow(10, (0.9 * this.scAvg - gr) / 20), s = this.scSat;
        let yl = xl * g, yr = xr * g; // a FET stage and output transformer: soft, slightly uneven at high levels
        yl = (fastTanh(yl * s * 0.8 + 0.04) - this.scB) / (0.8 * s); yr = (fastTanh(yr * s * 0.8 + 0.04) - this.scB) / (0.8 * s);
        const w = this.scOn, m = this.scMix;
        L += w * ((L * (1 - m) + yl * this.scOut * m) - L); R += w * ((R * (1 - m) + yr * this.scOut * m) - R);
      }

      // looper (records everything above, plays it back under the live signal)
      const lm = this.lMode;
      if (lm !== 0 && lm !== 4) {
        const LB = this.loop.L, RB = this.loop.R;
        let pos = this.lPos;
        if (lm === 1) { LB[pos] = L; RB[pos] = R; if (++pos >= this.lMax) { this.loopEndRec(pos); pos = 0; } }
        else {
          const pl = LB[pos], pr = RB[pos];
          if (lm === 3) { LB[pos] = pl + L; RB[pos] = pr + R; }
          L += pl * this.lLvl; R += pr * this.lLvl;
          if (++pos >= this.lLen) pos = 0;
        }
        this.lPos = pos;
      }

      L *= this.vol; R *= this.vol;
      const aL = L < 0 ? -L : L, aR = R < 0 ? -R : R;
      if (aL > 0.8) { L = (L < 0 ? -1 : 1) * (0.8 + 0.2 * Math.tanh((aL - 0.8) * 5)); this.lim = 1; }
      if (aR > 0.8) { R = (R < 0 ? -1 : 1) * (0.8 + 0.2 * Math.tanh((aR - 0.8) * 5)); this.lim = 1; }
      if (!(L === L) || !(R === R)) { L = 0; R = 0; this.resetAll(); }
      outL[i] = L; outR[i] = R;
      if (aL > this.pkL) this.pkL = aL;
      if (aR > this.pkR) this.pkR = aR;
    }
    if (++this.meterN >= 8) {
      this.port.postMessage({ type: 'meter', pkL: Math.min(1, this.pkL), pkR: Math.min(1, this.pkR), lim: this.lim, sgr: this.scOnT ? this.scGrPk : 0,
        loop: { m: this.lMode, len: this.lLen / fs, pos: this.lPos / fs, max: this.lMax / fs } });
      this.meterN = 0; this.pkL = 0; this.pkR = 0; this.lim = 0; this.scGrPk = 0;
    }
    return true;
  }

  // modulation with a stereo input: each side runs through its own line / filters, so a mono input (inL = inR)
  // gives exactly the same as a mono modulation pedal; the result goes to this.oL / this.oR
  modRun(inL, inR) {
    const fs = this.fs, bL = this.mBuf, bR = this.mBufR;
    this.ph += this.phInc; if (this.ph >= 1) this.ph -= 1;
    const s1 = Math.sin(TAU * this.ph), s2 = Math.cos(TAU * this.ph);
    const k = this.modOn * this.modMix, mode = this.modMode;
    let L, R;
    if (mode === 0) { // chorus
      bL.write(inL); bR.write(inR);
      const base = 0.007 * fs, dep = 0.005 * fs * this.modDepth;
      const wl = bL.read(base + dep * (0.5 + 0.5 * s1)), wr = bR.read(base + dep * (0.5 + 0.5 * s2));
      const nr = 1 / (1 + 0.5 * k);
      L = (inL + k * wl) * nr; R = (inR + k * wr) * nr;
    } else if (mode === 1) { // flanger
      const base = 0.0005 * fs, dep = 0.004 * fs * this.modDepth;
      const wl = bL.read(base + dep * (0.5 + 0.5 * s1)), wr = bR.read(base + dep * (0.5 + 0.5 * s2));
      const fb = 0.25 * (wl + wr);
      bL.write(inL + fb); bR.write(inR + fb);
      const nr = 1 / (1 + 0.6 * k);
      L = (inL + k * wl) * nr; R = (inR + k * wr) * nr;
    } else if (mode === 2) { // phaser
      const al = this.apc(250 * Math.pow(12, 0.5 + 0.5 * s1 * this.modDepth));
      const ar = this.apc(250 * Math.pow(12, 0.5 + 0.5 * s2 * this.modDepth));
      let yl = inL + 0.4 * this.phFbL, yr = inR + 0.4 * this.phFbR;
      for (let s = 0; s < 4; s++) {
        const ol = al * yl + this.apL[s]; this.apL[s] = yl - al * ol; yl = ol;
        const or = ar * yr + this.apR[s]; this.apR[s] = yr - ar * or; yr = or;
      }
      this.phFbL = yl; this.phFbR = yr;
      L = inL * (1 - 0.5 * k) + 0.5 * k * yl; R = inR * (1 - 0.5 * k) + 0.5 * k * yr;
      bL.write(inL); bR.write(inR);
    } else if (mode === 3) { // tremolo
      const dpt = this.modDepth * this.modOn;
      const sR = Math.sin(TAU * (this.ph + 0.5 * this.modMix));
      L = inL * (1 - dpt * (0.5 + 0.5 * s1)); R = inR * (1 - dpt * (0.5 + 0.5 * sR));
      bL.write(inL); bR.write(inR);
    } else if (mode === 4) { // vibrato: pitch wobble only (Mix 100 % = no dry signal)
      bL.write(inL); bR.write(inR);
      const d = 0.003 * fs + 0.0028 * fs * this.modDepth * (0.5 + 0.5 * s1);
      L = inL + k * (bL.read(d) - inL); R = inR + k * (bR.read(d) - inR);
    } else if (mode === 5) { // vibe: four staggered all-pass stages swept by a "lamp" (skewed) LFO
      bL.write(inL); bR.write(inR);
      if ((this.vibeCnt++ & 7) === 0) {
        const lampL = (0.5 + 0.5 * s1) * (0.5 + 0.5 * s1), lampR = (0.5 + 0.5 * s2) * (0.5 + 0.5 * s2);
        const fl = 160 * Math.pow(8, lampL * this.modDepth), fr = 160 * Math.pow(8, lampR * this.modDepth);
        for (let s = 0; s < 4; s++) { this.vibeL[s].a = this.apc(fl * VIBE_F[s]); this.vibeR[s].a = this.apc(fr * VIBE_F[s]); }
      }
      let yl = inL, yr = inR;
      for (let s = 0; s < 4; s++) { yl = this.vibeL[s].run(yl); yr = this.vibeR[s].run(yr); }
      L = (inL + k * yl) / (1 + k); R = (inR + k * yr) / (1 + k);
    } else if (mode === 6) { // rotary speaker: one speaker (mono in), horn and drum turn, Doppler + loudness, 2 mics
      const ro = this.rot, m = 0.5 * (inL + inR);
      ro.hSpd += ro.hA * (this.modRate - ro.hSpd); ro.dSpd += ro.dA * (this.modRate * 0.88 - ro.dSpd);
      ro.hPh += ro.hSpd / fs; if (ro.hPh >= 1) ro.hPh -= 1;
      ro.dPh += ro.dSpd / fs; if (ro.dPh >= 1) ro.dPh -= 1;
      const lo = ro.xo.lp(m), hi = m - lo;
      ro.h.write(hi); ro.d.write(lo);
      const sh = Math.sin(TAU * ro.hPh), ch = Math.cos(TAU * ro.hPh), sd = Math.sin(TAU * ro.dPh), cd = Math.cos(TAU * ro.dPh);
      const dep = this.modDepth, hd = 0.0012 * fs, hm = 0.00035 * fs * dep, dd = 0.0008 * fs, dm = 0.0002 * fs * dep;
      const amH = 0.4 * dep, amD = 0.2 * dep;
      const wl = ro.h.read(hd + hm * sh) * (1 + amH * sh) + ro.d.read(dd + dm * sd) * (1 + amD * sd);
      const wr = ro.h.read(hd + hm * ch) * (1 + amH * ch) + ro.d.read(dd + dm * cd) * (1 + amD * cd);
      L = inL + k * (wl - inL); R = inR + k * (wr - inR);
      bL.write(inL); bR.write(inR);
    } else if (mode === 7) { // auto-pan (equal power)
      const a = 0.5 + 0.5 * this.modDepth * s1;
      L = inL + k * (inL * Math.cos(a * 1.5707963) * 1.4142136 - inL);
      R = inR + k * (inR * Math.sin(a * 1.5707963) * 1.4142136 - inR);
      bL.write(inL); bR.write(inR);
    } else if (mode === 9) { // killswitch / stutter: the sound is cut in rhythm (Depth = how much, Mix = how long it stays open)
      const open = this.ph < 0.15 + 0.7 * this.modMix;
      this.stG += this.stA * ((open ? 1 : 1 - this.modDepth * this.modOn) - this.stG);
      L = inL * this.stG; R = inR * this.stG;
      bL.write(inL); bR.write(inR);
    } else { // ring modulator
      this.ringPh += this.ringInc; if (this.ringPh >= 1) this.ringPh -= 1;
      const c = Math.sin(TAU * this.ringPh);
      L = inL + k * (inL * c - inL); R = inR + k * (inR * c - inR);
      bL.write(inL); bR.write(inR);
    }
    this.oL = L; this.oR = R;
  }

  apc(f) { const t = Math.tan(Math.PI * f / this.fs); return (t - 1) / (t + 1); }

  resetAll() {
    this.lowCut.reset(); this.highCut.reset(); this.scEnv = 0; this.scGr = 0; this.scAvg = 0;
    this.eq.forEach((b) => b.reset()); this.eqR.forEach((b) => b.reset()); this.mBufR.buf.fill(0);
    this.dbBuf.buf.fill(0); this.dbLP.y = 0;
    this.mBuf.buf.fill(0); this.dlL.buf.fill(0); this.dlR.buf.fill(0); this.pre.buf.fill(0);
    this.apL.fill(0); this.apR.fill(0); this.phFbL = 0; this.phFbR = 0; this.dlTL.y = 0; this.dlTR.y = 0; this.rvHP.y = 0;
    this.dlHPL.y = 0; this.dlHPR.y = 0;
    this.vibeL.forEach((a) => a.reset()); this.vibeR.forEach((a) => a.reset());
    this.rot.h.buf.fill(0); this.rot.d.buf.fill(0); this.rot.xo.y = 0;
    this.ap.forEach((a) => a.buf.fill(0));
    this.lines.forEach((l) => { l.buf.fill(0); l.lp = 0; });
    this.spring.forEach((a) => a.reset()); this.spHPL.y = 0; this.spHPR.y = 0; this.spLPL.y = 0; this.spLPR.y = 0;
    this.shim.reset(); this.rvLast = 0;
    if (this.loop) { this.loop.L.fill(0); this.loop.R.fill(0); this.lMode = 0; this.lLen = 0; this.lPos = 0; }
  }
}

// browser recording: passes the finished stereo to the page in chunks (the page writes the WAV file)
class RecProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.on = false; this.n = 0; this.L = null; this.R = null;
    this.port.onmessage = (e) => {
      if (!e.data || e.data.type !== 'rec') return;
      if (e.data.on) { this.on = true; this.n = 0; this.L = new Float32Array(16384); this.R = new Float32Array(16384); }
      else { this.on = false; this.send(); this.port.postMessage({ type: 'end' }); }
    };
  }
  send() {
    if (!this.n) return;
    const L = this.L.slice(0, this.n), R = this.R.slice(0, this.n);
    this.port.postMessage({ type: 'chunk', L, R }, [L.buffer, R.buffer]);
    this.n = 0;
  }
  process(inputs) {
    const inp = inputs[0];
    if (this.on && inp && inp.length) {
      const l = inp[0], r = inp[1] || inp[0];
      for (let i = 0; i < l.length; i++) { this.L[this.n] = l[i]; this.R[this.n] = r[i]; if (++this.n === this.L.length) this.send(); }
    }
    return true;
  }
}

// ---------------- practice player: a song at another speed and key, with an A-B loop ----------------
// WSOLA time stretch. Grains of N samples (sin^2 window, a new one every H = N/2 output samples) are read from the song
// at step 'pitch' (2^(semitones/12), that sets the key); the song advances by H * speed per grain. Each grain starts
// where the song continues most like the previous grain does (searched within +-S on a 4x decimated mono copy D,
// then refined sample by sample), so the waveform stays continuous. Speed 1 and key 0 give the song unchanged.
// Used in the browser (PlayerProcessor) and in the app's engine (live/dsp_host.mjs; ctl, L, R and D can live in
// SharedArrayBuffers written by another thread). ctl: the slots of PL; the page or the engine writes PLAY, SPEED,
// PITCH, VOL, LOOP, A, B, RATE; POS + a SEEK bump to jump; the player writes POS while it plays and bumps END at the end.
// JAT > 0: once the song reaches frame JAT it goes on from JTO (the Jam's parts switch on a bar line, sample-exact); the
// player clears JAT then, and the loop waits while a jump is pending.
const PL = { PLAY: 0, POS: 1, SPEED: 2, PITCH: 3, VOL: 4, LOOP: 5, A: 6, B: 7, LEN: 8, SEEK: 9, END: 10, RATE: 11, JAT: 12, JTO: 13 };
class PracticePlayer {
  constructor(fs) {
    this.fs = fs;
    let N = 512; while (N < 0.04 * fs) N *= 2; // 2048 at 44.1 / 48 kHz (43 ms)
    this.N = N; this.H = N >> 1; this.S = Math.round(0.015 * fs); // search reaches one period of low E
    this.w = new Float64Array(N); for (let k = 0; k < N; k++) { const s = Math.sin(Math.PI * k / N); this.w[k] = s * s; }
    this.aL = new Float64Array(N); this.aR = new Float64Array(N); // overlap-add accumulator
    this.qL = new Float32Array(this.H); this.qR = new Float32Array(this.H); this.qi = this.H; // finished samples
    this.c = new Float64Array(16); this.c[PL.SPEED] = 1; this.c[PL.VOL] = 1; this.c[PL.RATE] = fs;
    this.L = null; this.R = null; this.D = null; this.len = 0;
    this.g = 0; this.vol = 1; this.seek = 0; this.running = false;
    this.nom = 0; this.pos = 0; this.jump = true;
  }
  // song: two Float32Arrays at ctl RATE, D = decimated mono (PracticePlayer.decimate), ctl optional (shared)
  setSong(L, R, D, ctl) {
    if (ctl) this.c = ctl;
    this.L = L; this.R = R || L; this.D = D; this.len = L ? L.length : 0;
    this.c[PL.LEN] = this.len; this.c[PL.JAT] = 0; this.seek = this.c[PL.SEEK]; this.nom = this.c[PL.POS] || 0; this.stop();
  }
  static decimate(L, R) { // 4x: mean of 4 mono samples
    const n = L.length >> 2, D = new Float32Array(n);
    for (let j = 0, i = 0; j < n; j++, i += 4) D[j] = 0.125 * (L[i] + L[i + 1] + L[i + 2] + L[i + 3] + R[i] + R[i + 1] + R[i + 2] + R[i + 3]);
    return D;
  }
  stop() { this.aL.fill(0); this.aR.fill(0); this.qi = this.H; this.running = false; this.jump = true; }
  rd(X, x) { // song sample at a fractional frame (0 outside)
    if (x < 0) return 0;
    const i = x | 0; if (i + 1 >= this.len) return i < this.len ? X[i] : 0;
    const f = x - i; return X[i] + f * (X[i + 1] - X[i]);
  }
  rdD(x) { const D = this.D, i = x | 0; if (x < 0 || i + 1 >= D.length) return 0; const f = x - i; return D[i] + f * (D[i + 1] - D[i]); }
  // the start of the next grain: near nom, where the song is most like the natural continuation of the last grain
  place(nom, p) {
    if (this.jump || !this.D || (p === 1 && this.c[PL.SPEED] === 1 && Math.abs(nom - this.pos - this.H) < 1e-6)) return nom;
    const H = this.H, M = H >> 2, S4 = Math.round(this.S / 4), t0 = (this.pos + H * p) / 4, T = this.tgt || (this.tgt = new Float64Array(M));
    for (let j = 0; j < M; j++) T[j] = this.rdD(t0 + j * p);
    let best = 0, bs = -Infinity;
    for (let m = -S4; m <= S4; m++) {
      const c0 = nom / 4 + m; let xy = 0, yy = 1e-12;
      for (let j = 0; j < M; j++) { const y = this.rdD(c0 + j * p); xy += T[j] * y; yy += y * y; }
      const s = xy / Math.sqrt(yy) - 1e-4 * Math.abs(m) / S4;
      if (s > bs) { bs = s; best = m; }
    }
    // refine at the full rate: +-3 samples around the best decimated offset, on the overlap (H samples)
    let fb = nom + 4 * best, fs = -Infinity; const tp = this.pos + H * p;
    for (let d = -3; d <= 3; d++) {
      const c0 = nom + 4 * best + d; let xy = 0, yy = 1e-12;
      for (let k = 0; k < H; k += 2) { const tl = this.rd(this.L, tp + k * p) + this.rd(this.R, tp + k * p), y = this.rd(this.L, c0 + k * p) + this.rd(this.R, c0 + k * p); xy += tl * y; yy += y * y; }
      const s = xy / Math.sqrt(yy); if (s > fs) { fs = s; fb = c0; }
    }
    return fb;
  }
  grain() {
    const c = this.c, N = this.N, H = this.H, w = this.w, aL = this.aL, aR = this.aR, L = this.L, R = this.R;
    const rr = (c[PL.RATE] || this.fs) / this.fs; // song rate vs output rate
    const p = Math.pow(2, Math.max(-12, Math.min(12, c[PL.PITCH] || 0)) / 12) * rr;
    const sp = Math.max(0.25, Math.min(2, c[PL.SPEED] || 1)) * rr;
    // the loop: past B, the song goes on from A (the grain overlap cross-fades the seam)
    const A = c[PL.A], B = c[PL.B], J = c[PL.JAT];
    if (J > 0 && this.nom >= J) { this.nom = Math.max(0, Math.min(this.len - 1, (c[PL.JTO] || 0) + (this.nom - J))); c[PL.JAT] = 0; this.jump = true; }
    else if (!(J > 0) && c[PL.LOOP] > 0 && B > A + N && this.nom >= B) { this.nom = A + (this.nom - B) % (B - A); this.jump = true; }
    if (this.nom >= this.len) { // the end: stop, back to the start (or A); only the last grain's tail fades out
      c[PL.PLAY] = 0; c[PL.END] = (c[PL.END] || 0) + 1; this.nom = this.pos = c[PL.LOOP] > 0 && B > A ? A : 0; c[PL.POS] = this.nom; this.jump = true;
      for (let k = 0; k < H; k++) { this.qL[k] = aL[k]; this.qR[k] = aR[k]; aL[k] = aL[k + H]; aR[k] = aR[k + H]; aL[k + H] = 0; aR[k + H] = 0; }
      this.qi = 0; return;
    }
    const at = this.place(this.nom, p); this.pos = at; this.jump = false;
    for (let k = 0; k < N; k++) { const x = at + k * p; aL[k] += w[k] * this.rd(L, x); aR[k] += w[k] * this.rd(R, x); }
    for (let k = 0; k < H; k++) { this.qL[k] = aL[k]; this.qR[k] = aR[k]; aL[k] = aL[k + H]; aR[k] = aR[k + H]; aL[k + H] = 0; aR[k + H] = 0; }
    this.qi = 0;
    this.nom += H * sp; c[PL.POS] = this.nom;
  }
  // adds n samples of the song to oL / oR (the player's own volume, fades at play / pause / seek)
  mix(oL, oR, n) {
    const c = this.c;
    if (!this.len || !this.L) return;
    if (c[PL.SEEK] !== this.seek) { this.seek = c[PL.SEEK]; this.nom = Math.max(0, Math.min(this.len, c[PL.POS] || 0)); c[PL.JAT] = 0; this.stop(); this.g = 0; }
    let on = c[PL.PLAY] > 0;
    if (!on && !this.running) return;
    if (on && !this.running) { this.running = true; this.g = 0; }
    const k = 1 - Math.exp(-1 / (0.004 * this.fs)), vT = Math.max(0, Math.min(2, c[PL.VOL]));
    for (let i = 0; i < n; i++) {
      this.g += k * ((on ? 1 : 0) - this.g); this.vol += k * (vT - this.vol);
      if (this.qi >= this.H) { this.grain(); on = c[PL.PLAY] > 0; } // the song may have just ended
      const a = this.g * this.vol;
      oL[i] += this.qL[this.qi] * a; oR[i] += this.qR[this.qi] * a; this.qi++;
    }
    if (!on && this.g < 1e-4) { this.nom = this.pos; c[PL.POS] = this.nom; this.stop(); } // paused: resume where it was heard
  }
}
// the browser's player node: the song arrives once (transferred), settings as small messages; it reports the position
class PlayerProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.pl = new PracticePlayer(sampleRate); this.n = 0;
    this.port.onmessage = (e) => {
      const d = e.data;
      if (d.type === 'song') this.pl.setSong(d.L ? new Float32Array(d.L) : null, d.R ? new Float32Array(d.R) : null, d.D ? new Float32Array(d.D) : null);
      else if (d.type === 'ctl') for (const k of Object.keys(d.c)) if (k in PL) this.pl.c[PL[k]] = +d.c[k];
    };
  }
  process(inputs, outputs) {
    const o = outputs[0], L = o[0], R = o[1] || o[0], n = L.length;
    L.fill(0); if (R !== L) R.fill(0);
    this.pl.mix(L, R, n);
    if (++this.n >= 12) { this.n = 0; const c = this.pl.c; this.port.postMessage({ type: 'pos', pos: c[PL.POS], play: c[PL.PLAY], end: c[PL.END] }); }
    return true;
  }
}

registerProcessor('gitamp-amp', AmpProcessor);
registerProcessor('gitamp-rec', RecProcessor);
registerProcessor('gitamp-fx', FxProcessor);
registerProcessor('gitamp-player', PlayerProcessor);
