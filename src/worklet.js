// ===================== AudioWorklet processors =====================

// ---------------- pedals + amplifier (mono) ----------------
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
    this.dHP = new OnePole(); this.dLP1 = new OnePole(); this.dLP2 = new OnePole();
    this.dGBW = new OnePole(); this.dDC = new OnePole(); this.dShelf = new Biquad();
    this.depth = new Biquad(); this.pres = new Biquad(); this.color = new Biquad(); this.otLP = new Biquad();
    this.otLP.set('lp', fs, Math.min(17000, fs * 0.42), 0.6);

    this.gEnv = 0; this.gGain = 1; this.gHold = 0; this.gTarget = 1; this.gateOn = false;
    this.cEnv = 0;
    this.inG = 1; this.inGT = 1; this.paIn = 0.3; this.paInT = 0.3; this.outG = 0; this.outGT = 0;
    this.dG = 1; this.dGT = 1; this.dLv = 1; this.dLvT = 1; this.dMix = 0; this.dMixT = 0; this.dMode = 1;
    this.cMix = 0; this.cMixT = 0; this.cThr = -20; this.cSlope = 0.75; this.cMk = 0; this.cAtk = 0.1; this.cRel = 0.001;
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

    const d = p.drive || {};
    this.dMixT = d.on ? 1 : 0;
    const modes = { boost: 0, od: 1, dist: 2, fuzz: 3 };
    this.dMode = modes[d.mode] !== undefined ? modes[d.mode] : 1;
    const dr = clamp(num(d.drive, 5), 0, 10), tn = clamp(num(d.tone, 5), 0, 10) / 10, lv = clamp(num(d.level, 5), 0, 10);
    if (this.dMode === 0) {
      this.dGT = db2g(dr * 2);
      this.dShelf.set('high', fo, 1500, 0.7, (tn - 0.5) * 12);
      this.dLvT = db2g((lv - 5) * 3 - 6);
    } else if (this.dMode === 1) {
      this.dGT = db2g(12 + dr * 2.8);
      this.dHP.set(720, fo);
      this.dLP1.set(expMap(600, 6000, tn), fo);
      this.dLvT = db2g((lv - 5) * 3 - 14);
    } else if (this.dMode === 2) {
      this.dGT = db2g(10 + dr * 4.6);
      this.dHP.set(80, fo);
      this.dGBW.set(clamp(1.5e6 / this.dGT, 1500, 20000), fo);
      const f = expMap(800, 9000, tn);
      this.dLP1.set(f, fo); this.dLP2.set(f, fo);
      this.dLvT = db2g((lv - 5) * 3 - 20);
    } else {
      this.dGT = db2g(18 + dr * 3.2);
      this.dHP.set(100, fo); this.dDC.set(20, fo);
      const f = expMap(600, 7000, tn);
      this.dLP1.set(f, fo); this.dLP2.set(f, fo);
      this.dLvT = db2g((lv - 5) * 3 - 18);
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
    } else {
      let h = Math.tanh(this.dHP.hp(v) * this.dG + 0.3) - 0.2913126;
      h = h > 0.8 ? 0.8 : h < -0.8 ? -0.8 : h;
      v = this.dLP2.lp(this.dLP1.lp(this.dDC.hp(h)));
    }
    return v * this.dLv;
  }

  process(inputs, outputs) {
    const out = outputs[0] && outputs[0][0];
    if (!out) return true;
    if (this.dirty && this.p) this.update();
    if (!this.p) { out.fill(0); return true; }
    const inp = inputs[0] && inputs[0][0];
    const n = out.length, L = this.L, sm = this.sm, pa = this.pa;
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
    [this.dShelf, this.depth, this.pres, this.color, this.otLP].forEach((b) => b.reset());
    [this.dcIn, this.dcOut, this.dHP, this.dLP1, this.dLP2, this.dGBW, this.dDC].forEach((o) => { o.y = 0; });
    this.os.reset(); this.eng.reset(); this.pa.reset();
    this.cEnv = 0; this.gEnv = 0;
  }
}

// ---------------- effects after the cabinet (stereo out) ----------------
const EQ_F = [100, 200, 400, 800, 1600, 3200, 6400];
const FDN_MS = [31.7, 37.1, 40.3, 44.1, 50.2, 56.9, 61.0, 68.9];
const AP_MS = [4.77, 3.59, 12.73, 9.30];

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
    this.ph = 0; this.phInc = 0; this.modMode = 0; this.modOn = 0; this.modOnT = 0; this.modDepth = 0.5; this.modMix = 0.5;
    this.apL = new Float64Array(4); this.apR = new Float64Array(4); this.phFbL = 0; this.phFbR = 0;

    this.dlL = new Delay(Math.ceil(2.1 * fs)); this.dlR = new Delay(Math.ceil(2.1 * fs));
    this.dlTL = new OnePole(); this.dlTR = new OnePole();
    this.dlCur = 0.38 * fs; this.dlT = this.dlCur; this.dlSlew = 1 - Math.exp(-1 / (0.08 * fs));
    this.dlFb = 0.3; this.dlWet = 0; this.dlWetT = 0; this.dlIn = 0; this.dlInT = 0; this.ping = false;

    this.pre = new Delay(Math.ceil(0.25 * fs)); this.preN = 0;
    this.rvHP = new OnePole(); this.rvHP.set(150, fs);
    this.ap = AP_MS.map((ms) => ({ buf: new Float64Array(Math.max(1, Math.round(ms * 0.001 * fs))), i: 0 }));
    this.lines = FDN_MS.map((ms) => { const n = Math.max(1, Math.round(ms * 0.001 * fs)); return { buf: new Float64Array(n), i: 0, n, g: 0.5, lp: 0 }; });
    this.fv = new Float64Array(8);
    this.rvDamp = 0.5; this.rvIn = 0; this.rvInT = 0; this.rvWet = 0; this.rvWetT = 0;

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
    const mm = { chorus: 0, flanger: 1, phaser: 2, tremolo: 3 };
    this.modMode = mm[md.mode] !== undefined ? mm[md.mode] : 0;
    this.modOnT = md.on ? 1 : 0;
    this.phInc = clamp(num(md.rate, 1), 0.02, 20) / fs;
    this.modDepth = clamp(num(md.depth, 5), 0, 10) / 10;
    this.modMix = clamp(num(md.mix, 5), 0, 10) / 10;

    const dl = p.delay || {};
    this.dlInT = dl.on ? 1 : 0;
    this.dlT = clamp(num(dl.time, 380) * 0.001 * fs, 1, this.dlL.n - 4);
    this.dlFb = clamp(num(dl.feedback, 30), 0, 95) / 100;
    this.dlWetT = clamp(num(dl.mix, 25), 0, 100) / 100;
    const dtone = expMap(1500, 12000, clamp(num(dl.tone, 6), 0, 10) / 10);
    this.dlTL.set(dtone, fs); this.dlTR.set(dtone, fs);
    this.ping = dl.mode === 'pingpong';

    const rv = p.reverb || {};
    this.rvInT = rv.on ? 1 : 0;
    const t60 = clamp(num(rv.decay, 2), 0.1, 20);
    this.lines.forEach((ln) => { ln.g = Math.pow(10, -3 * ln.n / (t60 * fs)); });
    this.preN = Math.round(clamp(num(rv.predelay, 15), 0, 220) * 0.001 * fs);
    this.rvDamp = 1 - Math.exp(-TAU * expMap(1500, 14000, clamp(num(rv.tone, 6), 0, 10) / 10) / fs);
    this.rvWetT = clamp(num(rv.mix, 20), 0, 100) / 100 * 0.9 / Math.sqrt(1 + t60);

    const ms = p.master || {};
    this.volT = ms.mute ? 0 : db2g(clamp(num(ms.volume, -6), -60, 12));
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
        if (mode === 0) {
          this.mBuf.write(m);
          const base = 0.007 * fs, dep = 0.005 * fs * this.modDepth;
          const wl = this.mBuf.read(base + dep * (0.5 + 0.5 * s1)), wr = this.mBuf.read(base + dep * (0.5 + 0.5 * s2));
          const nr = 1 / (1 + 0.5 * k);
          L = (m + k * wl) * nr; R = (m + k * wr) * nr;
        } else if (mode === 1) {
          const base = 0.0005 * fs, dep = 0.004 * fs * this.modDepth;
          const wl = this.mBuf.read(base + dep * (0.5 + 0.5 * s1)), wr = this.mBuf.read(base + dep * (0.5 + 0.5 * s2));
          this.mBuf.write(m + 0.25 * (wl + wr));
          const nr = 1 / (1 + 0.6 * k);
          L = (m + k * wl) * nr; R = (m + k * wr) * nr;
        } else if (mode === 2) {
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
        } else {
          const dpt = this.modDepth * this.modOn;
          const sR = Math.sin(TAU * (this.ph + 0.5 * this.modMix));
          L = m * (1 - dpt * (0.5 + 0.5 * s1)); R = m * (1 - dpt * (0.5 + 0.5 * sR));
          this.mBuf.write(m);
        }
      } else this.mBuf.write(m);
      if (this.dbW > 1e-4) R += this.dbW * (dbl - R);

      if (this.dlIn > 1e-4 || this.dlWet > 1e-4) {
        this.dlCur += this.dlSlew * (this.dlT - this.dlCur);
        const yl = this.dlL.read(this.dlCur), yr = this.dlR.read(this.dlCur);
        const fl = this.dlTL.lp(yl) * this.dlFb, fr = this.dlTR.lp(yr) * this.dlFb;
        const il = L * this.dlIn, ir = R * this.dlIn;
        if (this.ping) { this.dlL.write((il + ir) * 0.5 + fr); this.dlR.write(fl); }
        else { this.dlL.write(il + fl); this.dlR.write(ir + fr); }
        L += yl * this.dlWet; R += yr * this.dlWet;
      }

      if (this.rvIn > 1e-4 || this.rvWet > 1e-4) {
        this.pre.write(this.rvHP.hp((L + R) * 0.5) * this.rvIn);
        let x = this.pre.readInt(this.preN);
        for (let a = 0; a < 4; a++) {
          const ap = aps[a], vd = ap.buf[ap.i], v = x + 0.6 * vd;
          ap.buf[ap.i] = v; if (++ap.i >= ap.buf.length) ap.i = 0;
          x = vd - 0.6 * v;
        }
        const damp = this.rvDamp;
        for (let j = 0; j < 8; j++) { const ln = lines[j]; ln.lp += damp * (ln.buf[ln.i] - ln.lp); fv[j] = ln.lp * ln.g; }
        const wl = fv[0] - fv[2] + fv[4] - fv[6], wr = fv[1] - fv[3] + fv[5] - fv[7];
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
        L += wl * this.rvWet; R += wr * this.rvWet;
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
      this.port.postMessage({ type: 'meter', pkL: Math.min(1, this.pkL), pkR: Math.min(1, this.pkR), lim: this.lim });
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
    this.ap.forEach((a) => a.buf.fill(0));
    this.lines.forEach((l) => { l.buf.fill(0); l.lp = 0; });
  }
}

registerProcessor('gitamp-amp', AmpProcessor);
registerProcessor('gitamp-fx', FxProcessor);
