// One VST3 plugin instance's sound (see plugin_bridge.mjs): waits for the plugin's "block ready", runs Vitrium's chain
// on it and says "done". Runs on its own thread with Windows' "Pro Audio" priority; sound settings arrive as messages.
import { workerData as wd, parentPort, receiveMessageOnPort } from 'worker_threads';
import { createRequire } from 'module';
import { BRIDGE, makeWin, mapShared, resampleIRTo } from './plugin_bridge.mjs';
import { LiveChain } from './dsp_host.mjs';

// The convolver prepares a cab IR in setImmediate steps; this thread never returns to the event loop, so the steps
// run between blocks instead (as in direct_worker.mjs)
const later = [];
globalThis.setImmediate = (fn, ...a) => { later.push(() => fn(...a)); return 0; };
const koffi = createRequire(import.meta.url)(wd.koffiPath);
const w = makeWin(koffi);
let mm = null; try { const avrt = koffi.load('avrt.dll'); const set = avrt.func('void * __stdcall AvSetMmThreadCharacteristicsW(const char16_t *task, _Out_ uint32 *index)'); mm = set('Pro Audio', [0]); } catch (e) { /* normal priority */ }

const { MAXN, SLOT_HDR } = BRIDGE, rate = wd.rate, base = `${wd.name}.${wd.slot}`;
const dir = mapShared(w, wd.name, BRIDGE.DIR_BYTES), mem = mapShared(w, base, BRIDGE.SLOT_BYTES);
const go = w.CreateEventW(null, 0, 0, base + '.go'), done = w.CreateEventW(null, 0, 0, base + '.done');

const resampleIR = (ir) => resampleIRTo(ir, rate);
{ // warm up on a throwaway chain first: a cold chain's first blocks are slow (its code still compiling) and would miss
  // the DAW's deadline, so the first block would come back dry (a click)
  const warm = new LiveChain(wd.src, rate), m = Math.max(32, Math.min(MAXN, wd.block || 512));
  warm.onMeter = null;
  if (wd.params) warm.setParams(wd.params);
  if (wd.nam) warm.setNam(wd.nam);
  const a = new Float32Array(2 * m), b = new Float32Array(2 * m);
  for (let t = 0, k = 0; t < 0.3 * rate; t += m, k++) {
    for (let i = 0; i < m; i++) a[2 * i] = a[2 * i + 1] = 0.2 * Math.sin(0.05 * (t + i)) * Math.exp(-((t + i) % rate) / rate);
    warm.process(a, 2, b, 2, m);
  }
}
const chain = new LiveChain(wd.src, rate);
chain.onMeter = null;
if (wd.params) chain.setParams(wd.params);
const sim = resampleIR(wd.sim), user = resampleIR(wd.user);
if (sim) chain.setSimIR(sim); if (user) chain.setUserIR(user);
if (wd.nam) chain.setNam(wd.nam);

const H = new Int32Array(SLOT_HDR / 4), S = new Int32Array(8), seqA = new Int32Array(1);
const inF = new Float32Array(2 * MAXN), outF = new Float32Array(2 * MAXN);
w.wr(dir.p + 64 + 32 * wd.slot + 16, Int32Array.of(wd.gen), 4); // served: the plugin may send blocks now
let run = true, lastCheck = 0;
while (run) {
  const r = w.WaitForSingleObject(go, later.length ? 0 : 100);
  if (r === 0) {
    w.rd(H, mem.p, SLOT_HDR);
    const n = Math.max(0, Math.min(MAXN, H[0]));
    w.rd(inF, mem.p + SLOT_HDR, 8 * n);
    chain.process(inF, 2, outF, 2, n);
    for (let i = 0; i < 2 * n; i++) { const v = outF[i]; if (!(v === v)) outF[i] = 0; } // never NaN into a DAW
    w.wr(mem.p + SLOT_HDR + 8 * MAXN, outF, 8 * n);
    seqA[0] = H[1]; w.wr(mem.p + 8, seqA, 4);
    w.SetEvent(done);
  }
  if (later.length) later.shift()();
  for (;;) { // sound settings from the app, between blocks
    const m = receiveMessageOnPort(parentPort); if (!m) break;
    const d = m.message;
    if (d.type === 'stop') run = false;
    else if (d.type === 'params') chain.setParams(d.params);
    else if (d.type === 'ir') { const f = resampleIR(d.ir); d.kind === 'user' ? chain.setUserIR(f) : chain.setSimIR(f); }
    else if (d.type === 'nam') chain.setNam(d.model || null);
  }
  const now = Date.now();
  if (r !== 0 || now - lastCheck > 250) { // the plugin let go of the slot (or another instance took it over)
    lastCheck = now; w.rd(S, dir.p + 64 + 32 * wd.slot, 32);
    if (S[0] !== 1 || S[5] !== wd.gen) run = false;
  }
}
w.CloseHandle(go); w.CloseHandle(done); mem.close(); dir.close();
if (mm) { try { koffi.load('avrt.dll').func('int32 __stdcall AvRevertMmThreadCharacteristics(void *h)')(mm); } catch (e) { /* ignore */ } }
process.exit(0);
