// Vitrium as a VST3 plugin: the plugin in the DAW (vst/, C++) is a thin bridge; the sound is made here, by the same
// LiveChain as the app, so it sounds exactly like Vitrium and follows its window (presets, knobs, cab, NAM).
// The two meet in named Windows shared memory of the user's session (no network):
//   directory  Local\VitriumBridge1           (DIR_BYTES)  header + MAX_SLOTS slots; a plugin instance claims a free slot
//   per slot   Local\VitriumBridge1.<i>        (SLOT_BYTES) one block: header + stereo input + stereo output
//   events     Local\VitriumBridge1.<i>.go / .done (auto-reset): the plugin says "block ready", we say "processed"
// The plugin waits for "done" inside its own process() call, so the bridge adds no latency. Without Vitrium (no
// heartbeat) the plugin passes the guitar through dry. Layout must match vst/source/bridge.h.
import { Worker } from 'worker_threads';

export const BRIDGE = {
  NAME: 'Local\\VitriumBridge1', MAGIC: 0x52425456, VERSION: 1, MAX_SLOTS: 32, MAXN: 8192,
  DIR_BYTES: 64 + 32 * 32, SLOT_HDR: 64,
  // directory header (int32): 0 magic, 1 version, 2 heartbeat (+1 every 200 ms), 3 engine pid
  // slot (8 x int32 at 64 + 32 i): 0 state (0 free, 1 claimed), 1 pid, 2 sample rate, 3 max block, 4 served gen, 5 gen
  // slot memory header (int32): 0 frames, 1 seq (plugin), 2 done (= seq when processed), 3 bypass
};
BRIDGE.SLOT_BYTES = BRIDGE.SLOT_HDR + 16 * BRIDGE.MAXN; // in: 2 x MAXN floats interleaved, out: the same

export function makeWin(koffi) { // the few kernel32 calls the bridge needs (copies through RtlMoveMemory: no koffi.view in Electron)
  const k = koffi.load('kernel32.dll');
  return {
    CreateFileMappingW: k.func('void * __stdcall CreateFileMappingW(intptr_t file, void *sa, uint32 protect, uint32 hi, uint32 lo, const char16_t *name)'),
    MapViewOfFile: k.func('uintptr_t __stdcall MapViewOfFile(void *h, uint32 access, uint32 hi, uint32 lo, uintptr_t n)'),
    UnmapViewOfFile: k.func('int32 __stdcall UnmapViewOfFile(uintptr_t p)'),
    CreateEventW: k.func('void * __stdcall CreateEventW(void *sa, int32 manual, int32 initial, const char16_t *name)'),
    SetEvent: k.func('int32 __stdcall SetEvent(void *h)'),
    WaitForSingleObject: k.func('uint32 __stdcall WaitForSingleObject(void *h, uint32 ms)'),
    CloseHandle: k.func('int32 __stdcall CloseHandle(void *h)'),
    OpenProcess: k.func('void * __stdcall OpenProcess(uint32 access, int32 inherit, uint32 pid)'),
    GetExitCodeProcess: k.func('int32 __stdcall GetExitCodeProcess(void *h, _Out_ uint32 *code)'),
    GetCurrentProcessId: k.func('uint32 __stdcall GetCurrentProcessId()'),
    rd: k.func('RtlMoveMemory', 'void', ['void *', 'uintptr_t', 'uintptr_t']), // memory -> JS array
    wr: k.func('RtlMoveMemory', 'void', ['uintptr_t', 'void *', 'uintptr_t']), // JS array -> memory
  };
}
export function mapShared(w, name, bytes) { // creates it, or opens it when the other side was first
  const INVALID = -1, PAGE_READWRITE = 4, FILE_MAP_ALL_ACCESS = 0xF001F;
  const h = w.CreateFileMappingW(INVALID, null, PAGE_READWRITE, 0, bytes, name);
  if (!h) throw new Error('shared memory ' + name);
  const p = w.MapViewOfFile(h, FILE_MAP_ALL_ACCESS, 0, 0, bytes);
  if (!p) { w.CloseHandle(h); throw new Error('map ' + name); }
  return { h, p, close: () => { w.UnmapViewOfFile(p); w.CloseHandle(h); } };
}

// The page makes cab IRs at the app's rate; the DAW may run at another one. Cubic interpolation (a cab IR is
// band-limited), times the rate ratio so the gain stays the same with more or fewer taps. ir = { f, rate } or null.
export function resampleIRTo(ir, rate) {
  if (!ir || !ir.f) return null;
  if (!ir.rate || ir.rate === rate) return ir.f;
  const r = ir.rate / rate, f = ir.f, n = Math.floor((f.length - 1) / r), out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const x = i * r, j = Math.floor(x), t = x - j, a = f[Math.max(0, j - 1)], b = f[j], c = f[Math.min(f.length - 1, j + 1)], d = f[Math.min(f.length - 1, j + 2)];
    out[i] = r * (b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a))));
  }
  return out;
}

// The engine's side: keeps the directory alive (heartbeat), starts one worker per claimed slot, hands them the sound.
export function startBridge({ koffi, koffiPath, name = BRIDGE.NAME, src, log = () => {}, state }) {
  const w = makeWin(koffi);
  const dir = mapShared(w, name, BRIDGE.DIR_BYTES);
  const hdr = new Int32Array(4), slots = new Int32Array(8 * BRIDGE.MAX_SLOTS), workers = new Map(); // slot -> { worker, gen }
  w.rd(hdr, dir.p, 16);
  if (hdr[0] !== BRIDGE.MAGIC) { hdr[0] = BRIDGE.MAGIC; hdr[1] = BRIDGE.VERSION; hdr[2] = 0; }
  hdr[3] = w.GetCurrentProcessId();
  const alive = (pid) => {
    const h = w.OpenProcess(0x1000, 0, pid); if (!h) return false; // PROCESS_QUERY_LIMITED_INFORMATION
    const c = [0]; const ok = w.GetExitCodeProcess(h, c); w.CloseHandle(h); return !ok || c[0] === 259; // STILL_ACTIVE
  };
  const tick = () => {
    hdr[2] = (hdr[2] + 1) | 0; w.wr(dir.p, hdr, 16);
    w.rd(slots, dir.p + 64, slots.byteLength);
    for (let i = 0; i < BRIDGE.MAX_SLOTS; i++) {
      const o = 8 * i, st = slots[o], gen = slots[o + 5], cur = workers.get(i);
      if (st === 1 && !alive(slots[o + 1])) { w.wr(dir.p + 64 + 32 * i, Int32Array.of(0), 4); log(`Plugin slot ${i}: its program is gone, freed`); continue; } // the DAW crashed
      if (st === 1 && (!cur || cur.gen !== gen)) {
        if (cur) cur.worker.postMessage({ type: 'stop' });
        const s = state(), rate = slots[o + 2] || 48000;
        const worker = new Worker(new URL('./plugin_worker.mjs', import.meta.url), { workerData: { koffiPath, name, slot: i, gen, rate, block: slots[o + 3] || 512, src, params: s.params, sim: s.ir.sim, user: s.ir.user, nam: s.nam } });
        const e = { worker, gen }; workers.set(i, e);
        worker.on('error', (err) => log(`Plugin slot ${i}:`, err.message));
        worker.on('exit', () => { if (workers.get(i) === e) workers.delete(i); });
        log(`Plugin connected (slot ${i}, ${rate} Hz)`);
      }
    }
  };
  tick();
  const timer = setInterval(tick, 200);
  return {
    count: () => workers.size,
    send: (m) => { for (const { worker } of workers.values()) { try { worker.postMessage(m); } catch (e) { /* gone */ } } },
    close: () => { clearInterval(timer); for (const { worker } of workers.values()) worker.postMessage({ type: 'stop' }); hdr[2] = 0; w.wr(dir.p, hdr, 16); dir.close(); },
  };
}
