// ===================== AudioWorklet processors =====================

// ---------------- pedals + amplifier (mono) ----------------
// gate -> compressor -> wah/filter -> pitch -> [4x oversampled: drive -> preamp -> power amp] -> output EQ
const DRIVE_MODES = { boost: 0, od: 1, dist: 2, fuzz: 3, klon: 4, metal: 5, muff: 6, octfuzz: 7 };
class AmpProcessor extends AudioWorkletProcessor {
  constructor(options) {
    super();
    const fs = sampleRate;
    this.fs = fs;
    this.L = fs > 60000 ? 2 : 4;
    this.fo = fs * this.L;
    this.os = new Oversampler(this.L, 16 * this.L);
    this.ob = new Float64Array(this.L);
    this.sm = 1 - Math.exp(-1 / (0.015 * fs));

    this.engines = {};
    for (const id of Object.keys(AMPS)) this.engines[id] = new AmpEngine(id, this.fo);
    this.eng = this.engines.brit800; this.engId = 'brit800'; this.nextId = null; this.swGain = 1; this.swT = 1;
    this.pa = new PowerAmp(this.fo);

    this.dcIn = new OnePole(); this.dcIn.set(12, fs);
    this.dcOut = new OnePole(); this.dcOut.set(10, fs);
    this.dHP = new OnePole(); this.dLP1 = new OnePole(); this.dLP2 = new OnePole(); this.dLP3 = new OnePole(); this.dHP2 = new OnePole();
    this.dGBW = new OnePole(); this.dDC = new OnePole(); this.dShelf = new Biquad(); this.dMid = new Biquad();
    this.depth = new Biquad(); this.pres = new Biquad(); this.color = new Biquad(); this.otLP = new Biquad();
    this.otLP.set('lp', fs, Math.min(17000, fs * 0.42), 0.6);

    this.gEnv = 0; this.gGain = 1; this.gHold = 0; this.gTarget = 1; this.gateOn = false;
    this.nr = new NoiseReducer(fs);
    this.cEnv = 0;
    this.inG = 1; this.inGT = 1; this.paIn = 0.3; this.paInT = 0.3; this.outG = 0; this.outGT = 0;
    this.dG = 1; this.dGT = 1; this.dG2 = 1; this.dLv = 1; this.dLvT = 1; this.dMix = 0; this.dMixT = 0; this.dMode = 1; this.kBlend = 0.5;
    this.cMix = 0; this.cMixT = 0; this.cThr = -20; this.cSlope = 0.75; this.cMk = 0; this.cAtk = 0.1; this.cRel = 0.001;
    // wah / filter
    this.wSvf = new SVF(); this.wMix = 0; this.wMixT = 0; this.wMode = 0; this.wPos = 0.5; this.wPosT = 0.5;
    this.wEnv = 0; this.wLfo = 0; this.wLfoInc = 0; this.wQ = 6; this.wSens = 5; this.wDepth = 0.5; this.wCnt = 0;
    this.wEnvA = 1 - Math.exp(-1 / (0.002 * fs)); this.wEnvR = 1 - Math.exp(-1 / (0.12 * fs));
    // pitch shifter
    this.psA = new PitchShifter(fs, 46); this.psB = new PitchShifter(fs, 46);
    this.pMix = 0; this.pMixT = 0; this.pTwo = false; this.pDown = true; this.pLp = new OnePole(); this.pLp.set(3500, fs);
    this.pSub = false; this.sub = new OctaveDivider(fs);

    this.flip = 1e-18;
    this.meterN = 0; this.inPk = 0; this.outPk = 0; this.grPk = 0;

    this.p = null; this.dirty = false;
    if (options && options.processorOptions && options.processorOptions.params) { this.p = options.processorOptions.params; this.dirty = true; }
    this.port.onmessage = (e) => { const d = e.data; if (d && d.type === 'params') { this.p = d.params; this.dirty = true; } };
  }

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
    const iv = Math.round(clamp(num(ps.interval, 7), -12, 12)), st = (n) => Math.pow(2, n / 12);
    let ra = 0.5, rb = 1, two = false;
    if (ps.mode === 'octup') ra = 2;
    else if (ps.mode === 'dual') { ra = 0.5; rb = 2; two = true; }
    else if (ps.mode === 'fifth') ra = st(7);
    else if (ps.mode === 'shift') ra = st(iv);
    else if (ps.mode === 'detune') { ra = Math.pow(2, 9 / 1200); rb = Math.pow(2, -9 / 1200); two = true; }
    this.psA.ratio = ra; this.psB.ratio = rb; this.pTwo = two;
    this.pDown = ps.mode === 'octdown' || ps.mode === undefined || (ps.mode === 'shift' && iv < 0);
    this.pSub = ps.mode === 'bass'; // "bass from guitar": analog-style octave divider instead of the shifter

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
    } else { // octave fuzz: full-wave rectification adds the octave above
      this.dGT = db2g(16 + dr * 3);
      this.dHP.set(150, fo); this.dDC.set(30, fo);
      const f = expMap(1500, 8000, tn);
      this.dLP1.set(f, fo); this.dLP2.set(f, fo);
      this.dLvT = db2g((lv - 5) * 3 - 14);
    }

    const a = p.amp || {};
    const id = AMPS[a.model] ? a.model : 'brit800';
    if (id !== this.engId && id !== this.nextId) { this.nextId = id; this.swT = 0; }
    const r = AMPS[id], eng = this.engines[id];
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
    const inp = inputs[0] && inputs[0][0];
    const n = out.length, L = this.L, sm = this.sm, pa = this.pa, fs = this.fs;
    const swStep = 1 / (0.008 * this.fs);
    for (let i = 0; i < n; i++) {
      let x = inp ? inp[i] : 0;
      const ax = x < 0 ? -x : x;
      if (ax > this.inPk) this.inPk = ax;

      this.inG += sm * (this.inGT - this.inG);
      this.paIn += sm * (this.paInT - this.paIn);
      this.outG += sm * (this.outGT - this.outG);
      this.dG += sm * (this.dGT - this.dG);
      this.dLv += sm * (this.dLvT - this.dLv);
      this.dMix += sm * (this.dMixT - this.dMix);
      this.cMix += sm * (this.cMixT - this.cMix);

      // amp switching: fade out, swap model, fade in
      if (this.nextId) {
        this.swGain -= swStep;
        if (this.swGain <= 0) {
          this.swGain = 0; this.engId = this.nextId; this.nextId = null;
          this.eng = this.engines[this.engId]; this.eng.reset(); this.pa.reset();
        }
      } else if (this.swGain < 1) this.swGain = Math.min(1, this.swGain + swStep);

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

      if (this.cMix > 1e-4) {
        const a = x < 0 ? -x : x;
        this.cEnv += (a > this.cEnv ? this.cAtk : this.cRel) * (a - this.cEnv);
        const over = 20 * Math.log10(this.cEnv + 1e-12) - this.cThr;
        let gr = 0;
        if (over > -3) gr = over < 3 ? this.cSlope * (over + 3) * (over + 3) / 12 : this.cSlope * over;
        if (gr > this.grPk) this.grPk = gr;
        x += this.cMix * (x * db2g(this.cMk - gr) - x);
      }

      // wah / auto-wah / auto filter: resonant band-pass sweeping ~350 Hz .. 2.2 kHz
      if (this.wMixT > 0 || this.wMix > 1e-4) {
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
      }

      // pitch shifter (before the drive, like a pitch pedal at the start of the board)
      if (this.pMixT > 0 || this.pMix > 1e-4) {
        this.pMix += sm * (this.pMixT - this.pMix);
        let w;
        if (this.pSub) w = this.sub.run(x);
        else {
          w = this.psA.run(x);
          if (this.pTwo) w = 0.6 * (w + this.psB.run(x));
          if (this.pDown) w = this.pLp.lp(w);
        }
        x += this.pMix * (w - x);
      }

      const up = this.os.up(x);
      const eng = this.eng, paIn = this.paIn;
      for (let k = 0; k < L; k++) {
        let v = up[k];
        if (this.dMix > 1e-4) { const w = this.drive(v); v += this.dMix * (w - v); }
        this.ob[k] = pa.run(eng.run(v) * paIn);
      }
      let y = this.os.down(this.ob);
      y = this.depth.run(y);
      y = this.pres.run(y);
      y = this.color.run(y);
      y = this.otLP.run(y);
      y = this.dcOut.hp(y) * this.outG * this.gGain * this.swGain;
      if (!(y === y)) { y = 0; this.resetAll(); }
      out[i] = y;
      const ay = y < 0 ? -y : y;
      if (ay > this.outPk) this.outPk = ay;
    }
    if (++this.meterN >= 8) {
      this.port.postMessage({ type: 'meter', inPk: this.inPk, outPk: this.outPk, gr: this.grPk, gate: this.gGain });
      this.meterN = 0; this.inPk = 0; this.outPk = 0; this.grPk = 0;
    }
    return true;
  }

  resetAll() {
    this.nr.reset();
    [this.dShelf, this.dMid, this.depth, this.pres, this.color, this.otLP].forEach((b) => b.reset());
    [this.dcIn, this.dcOut, this.dHP, this.dHP2, this.dLP1, this.dLP2, this.dLP3, this.dGBW, this.dDC, this.pLp].forEach((o) => { o.y = 0; });
    this.os.reset(); this.eng.reset(); this.pa.reset(); this.wSvf.reset(); this.psA.reset(); this.psB.reset(); this.sub.reset();
    this.cEnv = 0; this.gEnv = 0; this.wEnv = 0;
  }
}

// ---------------- effects after the cabinet (stereo out) ----------------
// EQ -> doubler -> modulation -> delay -> reverb -> looper -> master volume + safety limiter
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
    this.eq = EQ_F.map(() => new Biquad());
    this.eqOn = 0; this.eqOnT = 0; this.eqLv = 1;

    this.dbBuf = new Delay(Math.ceil(0.06 * fs)); this.dbLP = new OnePole(); this.dbLP.set(7000, fs);
    this.dbW = 0; this.dbWT = 0; this.dbT = 0.018 * fs; this.dbPh1 = 0; this.dbPh2 = 0.37;

    this.mBuf = new Delay(Math.ceil(0.05 * fs));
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
    this.dlFb = 0.3; this.dlWet = 0; this.dlWetT = 0; this.dlIn = 0; this.dlInT = 0; this.ping = false; this.dlMode = 0;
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
    for (let b = 0; b < EQ_F.length; b++) this.eq[b].set('peak', fs, EQ_F[b], 1.1, clamp(num(bands[b], 0), -15, 15));
    this.eqLv = db2g(clamp(num(eq.level, 0), -24, 24));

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

    const dl = p.delay || {};
    this.dlMode = DELAY_MODES[dl.mode] !== undefined ? DELAY_MODES[dl.mode] : 0;
    this.ping = this.dlMode === 1;
    this.dlInT = dl.on ? 1 : 0;
    const maxT = this.dlMode === 4 ? fs : this.dlL.n - 4; // reverse needs room for 2x the time
    this.dlT = clamp(num(dl.time, 380) * 0.001 * fs, 1, maxT);
    this.dlFb = clamp(num(dl.feedback, 30), 0, 95) / 100;
    this.dlWetT = clamp(num(dl.mix, 25), 0, 100) / 100;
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
    this.rvWetT = clamp(num(rv.mix, 20), 0, 100) / 100 * 0.9 / Math.sqrt(1 + t60);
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
    this.volT = ms.mute ? 0 : db2g(clamp(num(ms.volume, -6), -60, 12));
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
      if (this.eqOn > 1e-4) {
        let e = m;
        for (let b = 0; b < 7; b++) e = this.eq[b].run(e);
        m += this.eqOn * (e * this.eqLv - m);
      }

      // doubler: a second, slightly late and drifting "take" on the right side
      this.dbBuf.write(m);
      let dbl = 0;
      if (this.dbW > 1e-4) {
        this.dbPh1 += dbInc1; if (this.dbPh1 >= 1) this.dbPh1 -= 1;
        this.dbPh2 += dbInc2; if (this.dbPh2 >= 1) this.dbPh2 -= 1;
        const mod = 0.6 * Math.sin(TAU * this.dbPh1) + 0.4 * Math.sin(TAU * this.dbPh2);
        dbl = this.dbLP.lp(this.dbBuf.read(this.dbT + dbMod * mod));
      }

      let L = m, R = m;
      if (this.modOn > 1e-4) {
        this.ph += this.phInc; if (this.ph >= 1) this.ph -= 1;
        const s1 = Math.sin(TAU * this.ph), s2 = Math.cos(TAU * this.ph);
        const k = this.modOn * this.modMix;
        const mode = this.modMode;
        if (mode === 0) { // chorus
          this.mBuf.write(m);
          const base = 0.007 * fs, dep = 0.005 * fs * this.modDepth;
          const wl = this.mBuf.read(base + dep * (0.5 + 0.5 * s1)), wr = this.mBuf.read(base + dep * (0.5 + 0.5 * s2));
          const nr = 1 / (1 + 0.5 * k);
          L = (m + k * wl) * nr; R = (m + k * wr) * nr;
        } else if (mode === 1) { // flanger
          const base = 0.0005 * fs, dep = 0.004 * fs * this.modDepth;
          const wl = this.mBuf.read(base + dep * (0.5 + 0.5 * s1)), wr = this.mBuf.read(base + dep * (0.5 + 0.5 * s2));
          this.mBuf.write(m + 0.25 * (wl + wr));
          const nr = 1 / (1 + 0.6 * k);
          L = (m + k * wl) * nr; R = (m + k * wr) * nr;
        } else if (mode === 2) { // phaser
          const al = this.apc(250 * Math.pow(12, 0.5 + 0.5 * s1 * this.modDepth));
          const ar = this.apc(250 * Math.pow(12, 0.5 + 0.5 * s2 * this.modDepth));
          let yl = m + 0.4 * this.phFbL, yr = m + 0.4 * this.phFbR;
          for (let s = 0; s < 4; s++) {
            const ol = al * yl + this.apL[s]; this.apL[s] = yl - al * ol; yl = ol;
            const or = ar * yr + this.apR[s]; this.apR[s] = yr - ar * or; yr = or;
          }
          this.phFbL = yl; this.phFbR = yr;
          L = m * (1 - 0.5 * k) + 0.5 * k * yl; R = m * (1 - 0.5 * k) + 0.5 * k * yr;
          this.mBuf.write(m);
        } else if (mode === 3) { // tremolo
          const dpt = this.modDepth * this.modOn;
          const sR = Math.sin(TAU * (this.ph + 0.5 * this.modMix));
          L = m * (1 - dpt * (0.5 + 0.5 * s1)); R = m * (1 - dpt * (0.5 + 0.5 * sR));
          this.mBuf.write(m);
        } else if (mode === 4) { // vibrato: pitch wobble only (Mix 100 % = no dry signal)
          this.mBuf.write(m);
          const w = this.mBuf.read(0.003 * fs + 0.0028 * fs * this.modDepth * (0.5 + 0.5 * s1));
          L = R = m + k * (w - m);
        } else if (mode === 5) { // vibe: four staggered all-pass stages swept by a "lamp" (skewed) LFO
          this.mBuf.write(m);
          if ((this.vibeCnt++ & 7) === 0) {
            const lampL = (0.5 + 0.5 * s1) * (0.5 + 0.5 * s1), lampR = (0.5 + 0.5 * s2) * (0.5 + 0.5 * s2);
            const fl = 160 * Math.pow(8, lampL * this.modDepth), fr = 160 * Math.pow(8, lampR * this.modDepth);
            for (let s = 0; s < 4; s++) { this.vibeL[s].a = this.apc(fl * VIBE_F[s]); this.vibeR[s].a = this.apc(fr * VIBE_F[s]); }
          }
          let yl = m, yr = m;
          for (let s = 0; s < 4; s++) { yl = this.vibeL[s].run(yl); yr = this.vibeR[s].run(yr); }
          L = (m + k * yl) / (1 + k); R = (m + k * yr) / (1 + k);
        } else if (mode === 6) { // rotary speaker: horn (highs) and drum (lows) turn, Doppler + loudness, 2 mics
          const ro = this.rot;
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
          L = m + k * (wl - m); R = m + k * (wr - m);
          this.mBuf.write(m);
        } else if (mode === 7) { // auto-pan (equal power)
          const a = 0.5 + 0.5 * this.modDepth * s1;
          L = m + k * (m * Math.cos(a * 1.5707963) * 1.4142136 - m);
          R = m + k * (m * Math.sin(a * 1.5707963) * 1.4142136 - m);
          this.mBuf.write(m);
        } else if (mode === 9) { // killswitch / stutter: the sound is cut in rhythm (Depth = how much, Mix = how long it stays open)
          const open = this.ph < 0.15 + 0.7 * this.modMix;
          this.stG += this.stA * ((open ? 1 : 1 - this.modDepth * this.modOn) - this.stG);
          L = R = m * this.stG;
          this.mBuf.write(m);
        } else { // ring modulator
          this.ringPh += this.ringInc; if (this.ringPh >= 1) this.ringPh -= 1;
          L = R = m + k * (m * Math.sin(TAU * this.ringPh) - m);
          this.mBuf.write(m);
        }
      } else this.mBuf.write(m);
      if (this.dbW > 1e-4) R += this.dbW * (dbl - R);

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
        L += yl * this.dlWet; R += yr * this.dlWet;
      }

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
        L += wl * this.rvWet; R += wr * this.rvWet;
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
      this.port.postMessage({ type: 'meter', pkL: Math.min(1, this.pkL), pkR: Math.min(1, this.pkR), lim: this.lim,
        loop: { m: this.lMode, len: this.lLen / fs, pos: this.lPos / fs, max: this.lMax / fs } });
      this.meterN = 0; this.pkL = 0; this.pkR = 0; this.lim = 0;
    }
    return true;
  }

  apc(f) { const t = Math.tan(Math.PI * f / this.fs); return (t - 1) / (t + 1); }

  resetAll() {
    this.lowCut.reset(); this.highCut.reset();
    this.eq.forEach((b) => b.reset());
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

registerProcessor('gitamp-amp', AmpProcessor);
registerProcessor('gitamp-rec', RecProcessor);
registerProcessor('gitamp-fx', FxProcessor);
