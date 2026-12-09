// ===================== Vitrium Direct – the audio thread =====================
// Runs in its own worker thread so nothing else (the page, the HTTP server, garbage collection of the main
// thread) can delay the sound. Opens the input and the output in WASAPI exclusive mode (~3 ms blocks),
// runs the whole Vitrium chain on each input block and feeds the output through a small FIFO.
// Input and output may be different sound cards with slightly different clocks: the output reads the FIFO
// with a tiny, constantly adjusted resampling ratio (like ASIO4ALL does), so the FIFO never runs dry or over.
import { parentPort, workerData, receiveMessageOnPort } from 'worker_threads';
import { createRequire } from 'module';

// The convolver spreads IR preparation over setImmediate steps; this thread never returns to the event loop
// while playing, so the steps are run between audio blocks instead (each step takes < 1 ms).
const later = [];
globalThis.setImmediate = (fn, ...a) => { later.push(() => fn(...a)); return 0; };

const post = (m) => parentPort.postMessage(m);
const { makeWasapi, makeConverters } = await import('./wasapi.mjs');
const { LiveChain } = await import('./dsp_host.mjs');
const { REC_RING, writeRecRing } = await import('./recorder.mjs');
const { StudioMix } = await import('./studio_mix.mjs');

const wd = workerData;
// recording: the processed stereo goes into a ring the main thread drains (no disk access in this thread)
const recCtl = wd.recSab ? new Int32Array(wd.recSab, 0, 4) : null, recData = wd.recSab ? new Float32Array(wd.recSab, 16, 2 * REC_RING) : null;
// the studio's clips and metronome are mixed in here, right after the amp (no extra latency)
const studio = wd.studioCtl ? new StudioMix(wd.studioCtl, wd.studioTake, wd.studioMeter, wd.studioDi) : null;
let koffi, W, inS = null, outS = null, mm = null, which = '';
function closeAll() { try { if (inS) inS.close(); } catch (e) { /* ignore */ } try { if (outS) outS.close(); } catch (e) { /* ignore */ } inS = outS = null; if (W && mm) W.unProAudio(mm); }

try {
  koffi = createRequire(import.meta.url)(wd.koffiPath);
  W = makeWasapi(koffi);
  which = 'in'; inS = W.openExclusive(wd.inId, 'in', { frames: wd.frames });
  which = 'out'; outS = W.openExclusive(wd.outId, 'out', { frames: wd.frames, rate: inS.fmt.rate });
} catch (e) {
  closeAll();
  post({ type: 'error', stage: 'open', which, msg: e.message, hr: e.hr || 0 });
  process.exit(0);
}

const rate = inS.fmt.rate, inCh = inS.fmt.ch, outCh = outS.fmt.ch;
const inN = inS.frames, outN = outS.frames;
const convIn = makeConverters(inS.fmt), convOut = makeConverters(outS.fmt);
const chain = new LiveChain(wd.src, rate);
chain.onMeter = null; // set after the warm-up
if (wd.params) chain.setParams(wd.params);
if (wd.sim) chain.setSimIR(new Float32Array(wd.sim));
if (wd.user) chain.setUserIR(new Float32Array(wd.user));
if (wd.player) chain.setPlayer(wd.player);
if (wd.reamp) chain.setReamp(wd.reamp);

const inF = new Float32Array(inN * 8 * inCh);
const proc = new Float32Array(inN * 8 * 2);
const outF = new Float32Array(outN * outCh);

// ---- FIFO between the input clock and the output clock (stereo, absolute frame counters)
const FN = 16384, FM = FN - 1;
const fL = new Float32Array(FN), fR = new Float32Array(FN);
let wr = 0;        // frames written (integer)
let rd = 0;        // read position (fractional)
const base = inS.fmt.rate / outS.fmt.rate; // > 1 when the output runs slower
let target = Math.round(outN * base + Math.min(inN, 96) + 32); // FIFO level wanted when an output block is due
let integ = 0, lvlAvg = target, ppm = 0;
const blockWait = Math.round(Math.max(40, 10 * Math.max(inS.periodMs, outS.periodMs)));

// prefill with silence: the level seen before an output block then averages around the target from the start
wr = Math.max(Math.round(outN * base) + 8, target - (inN >> 1));

const st = { inputs: 0, outputs: 0, under: 0, over: 0, procSum: 0, procN: 0, procMax: 0, outPk: 0, heard: false, timeouts: 0, lastStats: performance.now(), minLvl: Infinity, calm: 0 };

function writeOutput(ab) { // one device block from the FIFO with Hermite interpolation
  let step = base * (1 + ppm * 1e-6), r = rd;
  if (wr - r < outN * step + 4) { // not enough: silence (counts as an underrun) and wait for more
    st.under++; outF.fill(0); convOut.fromF(outF, ab, outN);
    target = Math.min(target + 48, outN * 4 + inN);
    return;
  }
  for (let k = 0; k < outN; k++) {
    const i = Math.floor(r), t = r - i;
    const a0 = (i - 1) & FM, a1 = i & FM, a2 = (i + 1) & FM, a3 = (i + 2) & FM;
    for (let c = 0; c < 2; c++) {
      const b = c ? fR : fL;
      const y0 = b[a0], y1 = b[a1], y2 = b[a2], y3 = b[a3];
      const c1 = 0.5 * (y2 - y0), c2 = y0 - 2.5 * y1 + 2 * y2 - 0.5 * y3, c3 = 0.5 * (y3 - y0) + 1.5 * (y1 - y2);
      const v = ((c3 * t + c2) * t + c1) * t + y1;
      if (outCh >= 2) outF[k * outCh + c] = v; else if (c === 0) outF[k] = v; else outF[k] = 0.5 * (outF[k] + v);
    }
    r += step;
  }
  if (outCh > 2) for (let k = 0; k < outN; k++) for (let c = 2; c < outCh; c++) outF[k * outCh + c] = 0;
  rd = r;
  convOut.fromF(outF, ab, outN);
}

function onInput(ab, n, silent) {
  const t0 = performance.now();
  st.inputs++;
  if (silent) inF.fill(0, 0, n * inCh); else convIn.toF(ab, n, inF);
  if (!st.heard) for (let i = 0; i < n * inCh; i++) if (inF[i] !== 0) { st.heard = true; break; }
  if (studio) studio.pre(inF, n, inCh); // a tab played through the amp goes into the amp's input
  chain.process(inF, inCh, proc, 2, n);
  if (recCtl) writeRecRing(recCtl, recData, proc, n);
  if (studio) studio.process(proc, n, 2, inF, inCh);
  chain.mixPlayer(proc, n, 2); // practice player: after the recording, so takes hold only the guitar
  chain.reamp(inF, inCh, proc, 2, n); // own amp capture: the capture signal replaces the output
  let pk = st.outPk;
  for (let i = 0; i < n; i++) {
    const l = proc[2 * i], r = proc[2 * i + 1];
    fL[(wr + i) & FM] = l; fR[(wr + i) & FM] = r;
    const a = Math.max(l < 0 ? -l : l, r < 0 ? -r : r); if (a > pk) pk = a;
  }
  st.outPk = pk;
  wr += n;
  if (wr - rd > FN - 2 * inN) { rd = wr - target; st.over++; } // far too full (output stalled): jump back to the target
  const dt = performance.now() - t0;
  st.procSum += dt; st.procN++; if (dt > st.procMax) st.procMax = dt;
}

function onOutputDue() {
  // level before this block is taken -> drives the ratio (PI controller, a few hundred ppm at most)
  const lvl = wr - rd;
  if (lvl < st.minLvl) st.minLvl = lvl;
  lvlAvg += 0.02 * (lvl - lvlAvg);
  const err = lvlAvg - target;
  // PI controller, damped (level moves 0.048 frames/s per ppm): ~2 s time constant, no overshoot to speak of
  integ = Math.max(-1500, Math.min(1500, integ + 0.006 * err));
  ppm = Math.max(-3000, Math.min(3000, 10 * err + integ));
  const hr = outS.write(writeOutput, false);
  st.outputs++;
  return hr;
}

function handleMessages() {
  for (;;) {
    const m = receiveMessageOnPort(parentPort);
    if (!m) return true;
    const d = m.message;
    if (d.type === 'stop') return false;
    if (d.type === 'params') chain.setParams(d.params);
    else if (d.type === 'sim') chain.setSimIR(d.f ? new Float32Array(d.f) : null);
    else if (d.type === 'user') chain.setUserIR(d.f ? new Float32Array(d.f) : null);
    else if (d.type === 'nam') chain.setNam(d.model || null);
    else if (d.type === 'player') chain.setPlayer(d.sh || null);
    else if (d.type === 'reamp') chain.setReamp(d.sh || null);
    else if (d.type === 'studio') { if (studio) studio.setSong(d.song); }
    else if (d.type === 'studio-sounds') { if (studio) studio.setSounds(d.sounds); }
    else if (d.type === 'studio-live') { if (studio) studio.live(d.track, d.e, d.a, d.b); }
    else if (d.type === 'studio-preview') { if (studio) studio.preview(d.d); }
    else if (d.type === 'tuner') { const b = new Float32Array(32768); chain.tunerSamples(b); post({ type: 'tuner', f: b.buffer }); }
  }
}

function stats(now) {
  // half a second in (still nothing audible): put the FIFO straight onto its target instead of drifting there
  if (!st.snapped) { st.snapped = true; const off = Math.round(lvlAvg - target); if (Math.abs(off) > 24 && wr - (rd + off) > outN * base + 8) { rd += off; lvlAvg = target; integ = 0; ppm = 0; } }
  // a long calm stretch with spare FIFO: lower the target again (less latency)
  if (st.under === st.lastUnder && st.minLvl !== Infinity && st.minLvl > outN * base + 64) { st.calm++; if (st.calm >= 4) { target = Math.max(Math.round(outN * base + 24), target - 8); st.calm = 0; } }
  else st.calm = 0;
  st.lastUnder = st.under;
  const period = 1000 * inN / rate;
  post({ type: 'stats', inputs: st.inputs, outputs: st.outputs, under: st.under, over: st.over, heard: st.heard, outPk: st.outPk,
    cpu: st.procN ? 100 * st.procSum / st.procN / period : 0, maxMs: st.procMax, periodMs: period, level: Math.round(lvlAvg), target, ppm: Math.round(ppm),
    fifoMs: 1000 * lvlAvg / rate, reopened: st.reopened || 0, latencyMs: inS.periodMs + outS.periodMs + 1000 * lvlAvg / rate });
  st.procSum = 0; st.procN = 0; st.procMax = 0; st.outPk = 0; st.minLvl = Infinity; st.lastStats = now;
}

// ---- warm-up: let the JavaScript compiler optimise the whole chain BEFORE the sound cards start.
// A first block that takes 20 ms makes some USB drivers fall into a slower rhythm for good (measured).
{
  const t0 = performance.now(), sc = new ArrayBuffer(outN * outS.bytesPerFrame), ib = new ArrayBuffer(inN * inS.bytesPerFrame);
  for (let i = 0; i < 400 && performance.now() - t0 < 400; i++) { convIn.toF(ib, inN, inF); chain.process(inF, inCh, proc, 2, inN); writeOutput(sc); wr = rd + target; }
  wr = Math.max(Math.round(outN * base) + 8, target - (inN >> 1)); rd = 0; st.under = 0; fL.fill(0); fR.fill(0);
}
chain.onMeter = (src, m) => post({ type: 'meter', src, m });

// ---- go
mm = W.proAudio(); // Windows' "Pro Audio" scheduling class for this thread
let hb = W.handles([inS.event, outS.event]);
outS.write(null, true); // the first output block: silence
try { inS.start(); outS.start(); } catch (e) { closeAll(); post({ type: 'error', stage: 'start', msg: e.message, hr: e.hr || 0 }); process.exit(0); }
post({ type: 'ready', info: { rate, outRate: outS.fmt.rate, inFrames: inN, outFrames: outN, inCh, outCh,
  inFmt: `${inS.fmt.float ? 'float' : 'int'}${inS.fmt.valid}`, outFmt: `${outS.fmt.float ? 'float' : 'int'}${outS.fmt.valid}`,
  latencyMs: inS.periodMs + outS.periodMs + 1000 * target / rate } });

// the output must ask for blocks as often as its period says; if a stall threw it into a slower rhythm,
// open it again (a short gap instead of crackling for the rest of the session)
let outCheckT = performance.now(), outCheckN = 0, slowChecks = 0, reopens = 0;
function checkOutputRhythm(now) {
  const dt = now - outCheckT;
  if (dt < 500) return null;
  const expected = dt / outS.periodMs, got = st.outputs - outCheckN;
  outCheckT = now; outCheckN = st.outputs;
  slowChecks = got < 0.85 * expected ? slowChecks + 1 : 0;
  if (slowChecks < 1) return null;
  slowChecks = 0;
  if (++reopens > 5) return 'rhythm';
  try {
    outS.close();
    outS = W.openExclusive(wd.outId, 'out', { frames: wd.frames, rate });
    hb = W.handles([inS.event, outS.event]);
    outS.write(null, true); outS.start();
    rd = wr - target; lvlAvg = target; integ = 0; ppm = 0; st.reopened = (st.reopened || 0) + 1;
    outCheckT = performance.now(); outCheckN = st.outputs;
  } catch (e) { return e.hr || e.message; }
  return null;
}

let quiet = 0, run = true, err = null;
while (run) {
  const r = W.waitAny(hb, 2, blockWait);
  if (r === 0) {
    const hr = inS.read(onInput); if (hr !== 0) { err = hr; break; } quiet = 0;
    if (wd.testStallAt && st.inputs === wd.testStallAt) { const t = performance.now(); while (performance.now() - t < 25); } // tests only
  }
  else if (r === 1) { const hr = onOutputDue(); if (hr !== 0) { err = hr; break; } }
  else if (r === 0x102) { if (++quiet * blockWait > 600) { err = 'timeout'; break; } } // WAIT_TIMEOUT: the sound card went quiet
  else { err = 'wait'; break; }
  if (later.length) later.shift()();
  if (!handleMessages()) run = false;
  const now = performance.now();
  if (now - st.lastStats > 500) stats(now);
  const re = checkOutputRhythm(now);
  if (re !== null) { err = re; break; }
}
closeAll();
if (err !== null) post({ type: 'error', stage: 'run', msg: typeof err === 'number' ? W.hex(err) : err, hr: typeof err === 'number' ? err : 0 });
post({ type: 'closed' });
process.exit(0);
