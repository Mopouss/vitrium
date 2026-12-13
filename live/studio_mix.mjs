// ===================== Vitrium Studio – the part that runs in the audio thread =====================
// Plays the project into the output block, right after the amp (so it adds no latency): audio clips (with
// gain, fades, reverse and repeat), drum patterns and notes (as timed events), every track through its own
// effects (EQ, compressor, chorus, autotune) and sends (reverb, delay), a master limiter and the metronome.
// It also hands the take being recorded to the main thread and lets a voice be heard through its effects.
// Used by both audio paths: the RtAudio callback (main thread) and Vitrium Direct's own thread
// (direct_worker.mjs). Nothing here waits or touches the disk; it only allocates when the song changes.
// The transport lives in a Float64Array on a SharedArrayBuffer, so both threads see the same state.
import { REC_RING, makeRecRing, writeRecRing } from './recorder.mjs';
import { TrackFX, Chorus, Reverb, StereoDelay, Limiter, AutoTune, Synth, Drums, tuneLatency, MAX_BLOCK } from './studio_dsp.mjs';

// slots of the shared control array
export const C = {
  PLAY: 0,       // 1 = the transport runs
  POS: 1,        // playhead in frames (negative during the count-in); only the audio thread moves it while playing
  BPM: 2, BEATS: 3,
  METRO: 4,      // metronome on
  REC: 5,        // 1 = a take is being recorded
  REC_FROM: 6,   // frame where the take starts (count-in and pre-roll before it are not recorded)
  TAKE_START: 7, // frame of the first recorded sample (NaN until it arrives)
  RATE: 8,
  METRO_VOL: 9,
  CI_END: 10,    // metronome always clicks before this frame (count-in)
  LOOP: 11, LOOP_A: 12, LOOP_B: 13, // loop region in frames
  MON: 14,       // id of the track whose input is heard through its effects (an armed voice track), 0 = none
  REC_SRC: 15,   // what a take records: 0 = the amp's sound, 1 = the dry input (voice), 2 = no audio (notes)
  IN_CH: 16,     // dry input: 0 = first channel, 1 = second, 2 = both mixed
  SEEK: 17,      // the host bumps it after moving POS: the audio thread finds its place in the events again
  WRAPS: 18,     // how often the loop wrapped since the transport started
  MASTER: 19,    // master gain (linear)
  AMP_MUTE: 20,  // 1 = the amp's own sound is not heard (while a voice is monitored)
};
const CTL_SLOTS = 32;
export const METER_SLOTS = 2 + 16; // master L, R + one per track (by its index)
export const EV = { ON: 1, OFF: 2, DRUM: 3, BEND: 4, SUS: 5 }; // events: [frame, type, a, b, c] (5 numbers each)

export function makeStudioShared() {
  const ctlSab = new SharedArrayBuffer(8 * CTL_SLOTS);
  const c = new Float64Array(ctlSab);
  c[C.BPM] = 120; c[C.BEATS] = 4; c[C.RATE] = 48000; c[C.METRO_VOL] = 0.5; c[C.TAKE_START] = NaN; c[C.CI_END] = -Infinity; c[C.MASTER] = 1;
  // di: the clean input (DI) recorded next to an amp take, frame for frame, so the take can be re-amped later
  return { ctlSab, take: makeRecRing(), di: makeRecRing(), meterSab: new SharedArrayBuffer(4 * METER_SLOTS) };
}

const smooth = (x) => x * x * (3 - 2 * x); // fade curve
function lowerBound(ev, n, frame) { let lo = 0, hi = n; while (lo < hi) { const m = (lo + hi) >> 1; if (ev[m * 5] < frame) lo = m + 1; else hi = m; } return lo; }

export class StudioMix {
  constructor(ctlSab, takeSab, meterSab, diSab) {
    this.c = new Float64Array(ctlSab);
    this.tc = takeSab ? new Int32Array(takeSab, 0, 4) : null;
    this.td = takeSab ? new Float32Array(takeSab, 16, 2 * REC_RING) : null;
    this.dc = diSab ? new Int32Array(diSab, 0, 4) : null;
    this.dd = diSab ? new Float32Array(diSab, 16, 2 * REC_RING) : null;
    this.tmpDi = new Float32Array(2 * MAX_BLOCK);
    this.m = meterSab ? new Float32Array(meterSab) : new Float32Array(METER_SLOTS);
    this.tmp = new Float32Array(2 * MAX_BLOCK);
    this.mono = new Float32Array(MAX_BLOCK);
    this.mL = new Float32Array(MAX_BLOCK); this.mR = new Float32Array(MAX_BLOCK);
    this.rL = new Float32Array(MAX_BLOCK); this.rR = new Float32Array(MAX_BLOCK);
    this.dL = new Float32Array(MAX_BLOCK); this.dR = new Float32Array(MAX_BLOCK);
    this.tracks = []; this.ampTracks = []; this.all = []; this.byId = new Map();
    this.sounds = { kits: {}, piano: null, rec: {} };
    this.rate = 0; this.master = 1;
    this.liveQ = new Float64Array(6 * 512); this.lw = 0; this.lr = 0;
    this.seekSeen = this.c[C.SEEK]; this.wasPlaying = false; this.tail = 1e9; this.pv = null; this.pvPos = 0;
    this.setRate(this.c[C.RATE] || 48000);
  }
  setRate(rate) {
    if (rate === this.rate) return;
    this.rate = rate;
    this.rev = new Reverb(rate); this.dly = new StereoDelay(rate); this.lim = new Limiter(rate);
    this.byId.clear(); this.tracks = []; this.ampTracks = []; this.all = [];
  }
  setSounds(s) {
    if (!s) return;
    if (s.kits) Object.assign(this.sounds.kits, s.kits);
    if (s.piano) this.sounds.piano = s.piano;
    if (s.rec) Object.assign(this.sounds.rec, s.rec);
    for (const t of this.all) this.instrument(t);
  }
  instrument(t) {
    const d = t.desc;
    if (d.kind === 'keys') { t.synth = t.synth || new Synth(this.rate); t.synth.setInstrument(d.inst || 'piano', this.sounds.piano, this.sounds.rec[d.inst || 'piano']); } else t.synth = null;
    if (d.kind === 'drums') { t.drums = t.drums || new Drums(); t.drums.setKit(this.sounds.kits[d.kit] || null); } else t.drums = null;
  }
  // the whole song, made by the host: { rate, master, rev: {size, damp}, dly: {sec, fb}, tracks: [...] }
  // track: { id, kind: 'audio'|'drums'|'keys', idx, gl, gr, sr, sd, fx: {eq, comp, chorus}, tune, inst, kit,
  //          clips: [{ d, start, len, seg, off, g, fi, fo, rev }] (frames), ev: Float64Array | null }
  setSong(song) {
    if (!song) { this.tracks = []; this.ampTracks = []; this.all = []; return; }
    this.setRate(song.rate || this.rate);
    this.master = song.master === undefined ? 1 : song.master;
    if (song.rev) this.rev.set(song.rev.size, song.rev.damp);
    if (song.dly) this.dly.set(song.dly.sec, song.dly.fb);
    const pos = this.c[C.POS], list = [], keep = new Set();
    for (const d of song.tracks || []) {
      let t = this.byId.get(d.id);
      if (!t) {
        t = { id: d.id, L: new Float32Array(MAX_BLOCK), R: new Float32Array(MAX_BLOCK), fx: new TrackFX(this.rate), ch: new Chorus(this.rate),
          tune: null, synth: null, drums: null, cgl: d.gl, cgr: d.gr, ei: 0, evN: 0, ev: null, desc: d };
        this.byId.set(d.id, t);
      }
      const kindChanged = !t.desc || t.desc.kind !== d.kind;
      t.desc = d;
      t.fx.configure(d.fx && d.fx.eq, d.fx && d.fx.comp);
      t.ch.set(d.fx && d.fx.chorus && d.fx.chorus.on ? d.fx.chorus.amt : 0);
      if (d.tune && d.tune.on) { t.tune = t.tune || new AutoTune(this.rate); t.tune.set(d.tune.key, d.tune.scale, d.tune.speed, d.tune.amt); t.lead = tuneLatency(this.rate); }
      else { t.tune = null; t.lead = 0; }
      if (kindChanged) { t.synth = null; t.drums = null; }
      this.instrument(t);
      t.clips = d.clips || [];
      if (t.ev !== d.ev) { t.ev = d.ev || null; t.evN = t.ev ? (t.ev.length / 5) | 0 : 0; t.ei = t.ev ? lowerBound(t.ev, t.evN, pos) : 0; if (t.synth) t.synth.allOff(1, false); }
      list.push(t); keep.add(d.id);
    }
    for (const id of [...this.byId.keys()]) if (!keep.has(id)) this.byId.delete(id);
    this.tracks = list.filter((t) => !t.desc.toAmp);
    this.ampTracks = list.filter((t) => t.desc.toAmp); // played into the amp's input (a tab through the amp)
    this.all = list;
  }
  // hear a sound from the effects library (stereo, straight to the master, no transport needed)
  preview(d) { this.pv = d || null; this.pvPos = 0; }
  // a note from the keyboard (or a drum pad): heard at the start of the next block
  live(track, type, a, b) {
    const q = this.liveQ, i = (this.lw % 512) * 6;
    q[i] = track; q[i + 1] = type; q[i + 2] = a; q[i + 3] = b || 0;
    this.lw++;
  }
  drainLive() {
    const q = this.liveQ;
    if (this.lw - this.lr > 512) this.lr = this.lw - 512;
    for (; this.lr < this.lw; this.lr++) {
      const i = (this.lr % 512) * 6, t = this.byId.get(q[i]);
      if (!t) { if (q[i + 1] === -1) for (const x of this.all) if (x.synth) x.synth.allOff(0, false); continue; }
      const type = q[i + 1];
      if (t.synth) {
        if (type === EV.ON) t.synth.noteOn(q[i + 2], q[i + 3], 0);
        else if (type === EV.OFF) t.synth.noteOff(q[i + 2], 0);
        else if (type === EV.SUS) t.synth.setSustain(q[i + 2] > 0);
        else if (type === -1) t.synth.allOff(0, false);
      } else if (t.drums && type === EV.DRUM) t.drums.trigger(q[i + 2], q[i + 3], 0);
    }
  }
  relocate(pos, amp) { // the playhead jumped: find the place in the events again, let sequenced notes go
    for (const t of amp === true ? this.ampTracks : amp === false ? this.tracks : this.all) {
      if (t.ev) t.ei = lowerBound(t.ev, t.evN, pos);
      if (t.synth) t.synth.allOff(1, false);
    }
  }
  // buf: the interleaved output block (ch channels, n frames) that already holds the amp's sound
  // inBuf: the sound card's input block (inCh channels), for monitoring and recording a voice
  begin() {
    const c = this.c;
    this.drainLive();
    const playing = c[C.PLAY] === 1;
    if (this.wasPlaying && !playing) for (const t of this.all) if (t.synth) t.synth.allOff(1, false);
    this.wasPlaying = playing;
    if (c[C.SEEK] !== this.seekSeen) { this.seekSeen = c[C.SEEK]; this.relocate(c[C.POS]); }
    return playing;
  }
  // before the amp: instruments that play into the amp's input (a tab through the amp); call before chain.process
  pre(inBuf, n, inCh) {
    if (!this.ampTracks.length || !inBuf || inCh < 1) return;
    const c = this.c, playing = this.begin(), A = c[C.LOOP_A], B = c[C.LOOP_B];
    let pos = c[C.POS], done = 0;
    while (done < n) {
      let m = n - done;
      const looping = playing && c[C.LOOP] === 1 && B - A >= 64 && pos < B;
      if (looping && pos + m > B) m = Math.max(1, Math.ceil(B - pos));
      for (const t of this.ampTracks) {
        this.runTrack(t, pos, m, playing, 0);
        const L = t.L, R = t.R, g = t.desc.gl;
        if (t.desc.di) { // a recorded clean input (DI) goes back into the amp channel by channel, as it came in
          if (g) for (let i = 0; i < m; i++) { const k = (done + i) * inCh; inBuf[k] += L[i]; if (inCh > 1) inBuf[k + 1] += R[i]; }
          continue;
        }
        for (let i = 0; i < m; i++) { const v = 0.5 * (L[i] + R[i]) * g, k = (done + i) * inCh; for (let q = 0; q < inCh; q++) inBuf[k + q] += v; }
      }
      done += m;
      if (playing) { pos += m; if (looping && pos >= B) { pos = A + (pos - B); this.relocate(pos, true); } }
    }
  }
  process(buf, n, ch, inBuf, inCh) {
    const c = this.c;
    const playing = this.begin();
    const mon = c[C.MON], recSrc = c[C.REC_SRC], recording = playing && c[C.REC] === 1;
    // the dry input as mono (voice)
    let haveIn = false;
    if (inBuf && inCh > 0 && (mon || (recording && recSrc === 1))) {
      const which = c[C.IN_CH], mono = this.mono;
      for (let i = 0; i < n; i++) {
        const k = i * inCh;
        mono[i] = inCh < 2 ? inBuf[k] : which === 1 ? inBuf[k + 1] : which === 2 ? 0.5 * (inBuf[k] + inBuf[k + 1]) : inBuf[k];
      }
      haveIn = true;
    }
    // 1) the take: the amp's sound (before the other tracks are added) or the dry voice, from REC_FROM on
    if (recording && recSrc !== 2 && this.tc) {
      const pos = c[C.POS], started = c[C.TAKE_START] === c[C.TAKE_START], from = c[C.REC_FROM];
      const i0 = started ? 0 : from > pos ? Math.min(n, from - pos) : 0;
      if (i0 < n) {
        if (!started) c[C.TAKE_START] = pos + i0;
        const m = Math.min(n - i0, MAX_BLOCK), t = this.tmp;
        if (recSrc === 1 && haveIn) for (let i = 0; i < m; i++) { const v = this.mono[i0 + i]; t[2 * i] = v; t[2 * i + 1] = v; }
        else for (let i = 0; i < m; i++) { const k = (i0 + i) * ch; t[2 * i] = buf[k]; t[2 * i + 1] = ch > 1 ? buf[k + 1] : buf[k]; }
        writeRecRing(this.tc, this.td, t, m);
        if (recSrc === 0 && this.dc && Atomics.load(this.dc, 2)) { // the amp's clean input of the same frames (first two channels)
          const di = this.tmpDi;
          if (inBuf && inCh > 0) for (let i = 0; i < m; i++) { const k = (i0 + i) * inCh; di[2 * i] = inBuf[k]; di[2 * i + 1] = inCh > 1 ? inBuf[k + 1] : inBuf[k]; }
          else di.fill(0, 0, 2 * m);
          writeRecRing(this.dc, this.dd, di, m);
        }
      }
    }
    if (c[C.AMP_MUTE]) buf.fill(0, 0, n * ch);
    // nothing to do? (stopped, no voice heard, no notes ringing, the reverb and delay tails are over)
    if (!playing && !mon && !this.pv && this.tail > 6 * this.rate) {
      let busy = false;
      for (const t of this.tracks) if ((t.synth && t.synth.active()) || (t.drums && t.drums.active()) || t.tune) { busy = true; break; }
      if (!busy) return;
    }
    // 2) the mix, in pieces split at the loop's end
    let pos = c[C.POS], done = 0;
    const A = c[C.LOOP_A], B = c[C.LOOP_B];
    while (done < n) {
      let m = n - done;
      const looping = playing && c[C.LOOP] === 1 && B - A >= 64 && pos < B;
      if (looping && pos + m > B) m = Math.max(1, Math.ceil(B - pos));
      this.segment(buf, done, m, ch, pos, playing, haveIn ? mon : 0);
      done += m;
      if (playing) {
        pos += m;
        if (looping && pos >= B) { pos = A + (pos - B); c[C.WRAPS] += 1; this.relocate(pos, false); }
      }
    }
    if (playing) c[C.POS] = pos;
  }
  segment(buf, o, m, ch, pos, playing, mon) {
    const mL = this.mL, mR = this.mR, rL = this.rL, rR = this.rR, dL = this.dL, dR = this.dR, meters = this.m;
    mL.fill(0, 0, m); mR.fill(0, 0, m); rL.fill(0, 0, m); rR.fill(0, 0, m); dL.fill(0, 0, m); dR.fill(0, 0, m);
    let sendR = false, sendD = false, any = false;
    for (const t of this.tracks) {
      const d = t.desc, L = t.L, R = t.R;
      let has = this.runTrack(t, pos, m, playing, mon);
      // the track's effects: autotune (mono, voices), EQ + compressor, chorus
      if (t.tune) {
        for (let i = 0; i < m; i++) L[i] = 0.5 * (L[i] + R[i]);
        t.tune.process(L, m);
        R.set(L.subarray(0, m));
        has = true;
      }
      if (!has) { t.cgl = d.gl; t.cgr = d.gr; continue; }
      any = true;
      t.fx.process(L, R, m);
      t.ch.process(L, R, m);
      // volume + pan, smoothed across the piece (no zipper noise when a fader moves)
      const gl0 = t.cgl, gr0 = t.cgr, gl1 = d.gl, gr1 = d.gr, sr = d.sr || 0, sd = d.sd || 0;
      let pk = 0;
      for (let i = 0; i < m; i++) {
        const k = (i + 1) / m, l = L[i] * (gl0 + (gl1 - gl0) * k), r = R[i] * (gr0 + (gr1 - gr0) * k);
        mL[i] += l; mR[i] += r;
        if (sr) { rL[i] += l * sr; rR[i] += r * sr; }
        if (sd) { dL[i] += l * sd; dR[i] += r * sd; }
        const a = l < 0 ? -l : l, b = r < 0 ? -r : r;
        if (a > pk) pk = a; if (b > pk) pk = b;
      }
      t.cgl = gl1; t.cgr = gr1;
      if (sr) sendR = true; if (sd) sendD = true;
      const mi = 2 + (d.idx | 0);
      if (mi < meters.length && pk > meters[mi]) meters[mi] = pk;
    }
    if (this.pv) { // a library sound being previewed
      const d = this.pv, n2 = d.length >> 1;
      let p = this.pvPos;
      for (let i = 0; i < m && p < n2; i++, p++) { mL[i] += d[2 * p] * 0.8; mR[i] += d[2 * p + 1] * 0.8; }
      this.pvPos = p; if (p >= n2) this.pv = null;
      any = true;
    }
    // the shared reverb and delay (they ring on after the transport stops)
    if (sendR || sendD) this.tail = 0; else this.tail += m;
    if (this.tail < 6 * this.rate) { this.rev.process(rL, rR, mL, mR, m); this.dly.process(dL, dR, mL, mR, m); any = true; }
    if (any) {
      this.lim.process(mL, mR, m, this.master * this.c[C.MASTER]);
      let pl = meters[0], pr = meters[1];
      if (ch > 1) for (let i = 0; i < m; i++) { const k = (o + i) * ch, l = mL[i], r = mR[i]; buf[k] += l; buf[k + 1] += r; if (l > pl) pl = l; else if (-l > pl) pl = -l; if (r > pr) pr = r; else if (-r > pr) pr = -r; }
      else for (let i = 0; i < m; i++) { const v = 0.5 * (mL[i] + mR[i]); buf[o + i] += v; if (v > pl) pl = v; else if (-v > pl) pl = -v; pr = pl; }
      meters[0] = pl; meters[1] = pr;
    }
    // 3) the metronome (always during the count-in)
    const c = this.c, vol = c[C.METRO_VOL], ci = c[C.CI_END], metro = c[C.METRO];
    if (playing && vol > 0 && (metro || pos < ci)) {
      const rate = c[C.RATE], beat = rate * 60 / c[C.BPM], beats = c[C.BEATS], clickLen = 0.06 * rate, decay = 1 / (0.012 * rate);
      for (let i = 0; i < m; i++) {
        const t = pos + i;
        if (!metro && t >= ci) break;
        const bi = Math.floor(t / beat), ph = t - bi * beat;
        if (ph >= clickLen) continue;
        const first = ((bi % beats) + beats) % beats === 0;
        const v = vol * (first ? 0.9 : 0.55) * Math.sin(2 * Math.PI * (first ? 1760 : 1320) * ph / rate) * Math.exp(-ph * decay);
        const k = (o + i) * ch;
        buf[k] += v; if (ch > 1) buf[k + 1] += v;
      }
    }
  }
  // one track's own sound for frames [pos, pos + m) into t.L / t.R: clips, drum hits and notes, a monitored input
  runTrack(t, pos, m, playing, mon) {
    const L = t.L, R = t.R;
    L.fill(0, 0, m); R.fill(0, 0, m);
    let has = false;
    if (playing) {
      // audio clips (a track with autotune reads them early by its latency, so they stay in time)
      const p0 = pos + (t.lead || 0);
      for (const k of t.clips) has = this.clip(k, L, R, p0, m) || has;
      // drum hits and notes, each at its exact sample
      if (t.ev) {
        const ev = t.ev, end = pos + m;
        let cur = 0;
        while (t.ei < t.evN && ev[t.ei * 5] < end) {
          const e = t.ei * 5, off = Math.max(0, Math.min(m - 1, Math.round(ev[e] - pos))), type = ev[e + 1];
          if (t.synth) {
            if (off > cur) { t.synth.render(L, R, cur, off - cur); cur = off; }
            if (type === EV.ON) { const cc = ev[e + 4], str = (cc >> 3) - 1; t.synth.noteOn(ev[e + 2], ev[e + 3], 1, cc & 7, str); }
            else if (type === EV.OFF) { const str = ev[e + 4] - 1; if (str >= 0) t.synth.stringOff(str, 1); else t.synth.noteOff(ev[e + 2], 1); }
            else if (type === EV.BEND) t.synth.bend(ev[e + 2], 1, ev[e + 3], ev[e + 4]);
            else if (type === EV.SUS) t.synth.setSustain(ev[e + 2] > 0);
          } else if (t.drums && type === EV.DRUM) t.drums.trigger(ev[e + 2], ev[e + 3], off);
          t.ei++;
        }
        if (t.synth) { t.synth.render(L, R, cur, m - cur); has = true; }
      }
    }
    if ((!playing || !t.ev) && t.synth && t.synth.active()) { t.synth.render(L, R, 0, m); has = true; }
    if (t.synth && has) t.synth.post(L, R, m);
    if (t.drums && t.drums.active()) { t.drums.render(L, R, m); has = true; }
    if (mon && mon === t.desc.id) { const x = this.mono; for (let i = 0; i < m; i++) { L[i] += x[i]; R[i] += x[i]; } has = true; }
    return has;
  }
  // one audio clip into a track's buffers; frames [p0, p0 + m) of the timeline
  clip(k, L, R, p0, m) {
    const s = k.start, e = s + k.len;
    if (e <= p0 || s >= p0 + m || k.g === 0) return false;
    const a = s > p0 ? s : p0, b = e < p0 + m ? e : p0 + m;
    const d = k.d, seg = k.seg, off = k.off, fi = k.fi, fo = k.fo, len = k.len, g = k.g, rev = k.rev, xf = Math.min(48, seg >> 2) || 1;
    for (let f = a; f < b; f++) {
      const rel = f - s, q = rel < seg ? rel : rel % seg, j = rev ? off + seg - 1 - q : off + q;
      let w = g;
      if (rel < fi) w *= smooth(rel / fi);
      if (len - rel < fo) w *= smooth((len - rel) / fo);
      if (q < xf) w *= q / xf; else if (seg - q < xf) w *= (seg - q) / xf; // no clicks at cuts and repeats
      const i = f - p0;
      L[i] += d[2 * j] * w; R[i] += d[2 * j + 1] * w;
    }
    return true;
  }
}

// render a song offline (export): the same mixer, no input, no metronome
export function renderSong(song, sounds, frames, rate, onProgress) {
  const sh = makeStudioShared(), c = new Float64Array(sh.ctlSab);
  c[C.RATE] = rate; c[C.PLAY] = 1; c[C.POS] = 0; c[C.METRO] = 0; c[C.METRO_VOL] = 0; c[C.MASTER] = 1;
  const mix = new StudioMix(sh.ctlSab, null, null);
  mix.setSounds(sounds); mix.setSong({ ...song, rate });
  const out = new Float32Array(frames * 2), blk = 1024, tmp = new Float32Array(blk * 2);
  for (let f = 0; f < frames; f += blk) {
    const n = Math.min(blk, frames - f);
    tmp.fill(0);
    mix.process(tmp, n, 2, null, 0);
    out.set(tmp.subarray(0, 2 * n), 2 * f);
    if (onProgress && (f / blk) % 200 === 0) onProgress(f / frames);
  }
  return out;
}
