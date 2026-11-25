// ===================== Vitrium Direct – Windows WASAPI through FFI (no driver to install) =====================
// Talks to the Windows audio API (COM) directly with the koffi FFI library, so no C++ compiler is needed.
// Exclusive mode = the sound card is Vitrium's alone, without the Windows mixer: blocks of ~3 ms instead
// of the 10 ms periods of shared mode (that is what ASIO drivers do, without ASIO4ALL's settings).
//
// Everything here is synchronous; the audio loop runs in its own worker thread (direct_worker.mjs).

const CLSCTX_ALL = 0x17;
const S_OK = 0;
export const E = {
  NOT_ALIGNED: 0x88890019 | 0, DEVICE_IN_USE: 0x8889000a | 0, UNSUPPORTED_FORMAT: 0x88890008 | 0,
  EXCLUSIVE_NOT_ALLOWED: 0x8889000e | 0, DEVICE_INVALIDATED: 0x88890004 | 0, NOT_FOUND: 0x80070490 | 0,
};
const hex = (hr) => '0x' + (hr >>> 0).toString(16).padStart(8, '0');

function guid(s) { // 'xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx' -> 16 bytes as Windows stores it
  const h = s.replace(/-/g, ''); const b = Buffer.alloc(16);
  b.writeUInt32LE(parseInt(h.slice(0, 8), 16), 0); b.writeUInt16LE(parseInt(h.slice(8, 12), 16), 4); b.writeUInt16LE(parseInt(h.slice(12, 16), 16), 6);
  for (let i = 0; i < 8; i++) b[8 + i] = parseInt(h.slice(16 + 2 * i, 18 + 2 * i), 16);
  return b;
}
const CLSID_MMDeviceEnumerator = guid('BCDE0395-E52F-467C-8E3D-C4579291692E');
const IID_IMMDeviceEnumerator = guid('A95664D2-9614-4F35-A746-DE8DB63617E6');
const IID_IAudioClient = guid('1CB9AD4C-DBFA-4C32-B178-C2F568A703B2');
const IID_IAudioCaptureClient = guid('C8ADBD64-E71E-48A0-A4DE-185C395CD317');
const IID_IAudioRenderClient = guid('F294ACFC-3146-4483-A7BF-ADDCA7C260E2');
const IID_IAudioEndpointVolume = guid('5CDF2C82-841E-4546-9722-0CF74078229A');
const SUB_PCM = guid('00000001-0000-0010-8000-00AA00389B71');
const SUB_FLOAT = guid('00000003-0000-0010-8000-00AA00389B71');
const PKEY_FriendlyName = Buffer.concat([guid('A45C254E-DF1C-4EFD-8020-67D146A850E0'), Buffer.from([14, 0, 0, 0])]);

// formats tried in exclusive mode, best first: [float?, container bits, valid bits]
const FORMATS = [[true, 32, 32], [false, 32, 24], [false, 24, 24], [false, 16, 16], [false, 32, 32]];

export function makeWasapi(koffi) {
  const ole = koffi.load('ole32.dll'), k32 = koffi.load('kernel32.dll');
  let avrt = null; try { avrt = koffi.load('avrt.dll'); } catch (e) { /* no MMCSS */ }
  const CoInitializeEx = ole.func('int32 __stdcall CoInitializeEx(void *res, uint32 flags)');
  const CoCreateInstance = ole.func('int32 __stdcall CoCreateInstance(void *clsid, void *outer, uint32 ctx, void *iid, void *out)');
  const CoTaskMemFree = ole.func('void __stdcall CoTaskMemFree(void *p)');
  const CreateEventW = k32.func('void * __stdcall CreateEventW(void *sa, int32 manual, int32 initial, void *name)');
  const CloseHandle = k32.func('int32 __stdcall CloseHandle(void *h)');
  const WaitForMultipleObjects = k32.func('uint32 __stdcall WaitForMultipleObjects(uint32 n, void *handles, int32 all, uint32 ms)');
  // copies between Windows' audio buffers and our own memory (koffi.view is not allowed inside Electron)
  const copy = k32.func('void __stdcall RtlMoveMemory(void *dst, void *src, uintptr_t n)');
  const AvSet = avrt ? avrt.func('void * __stdcall AvSetMmThreadCharacteristicsW(const char16_t *task, _Out_ uint32 *index)') : null;
  const AvRevert = avrt ? avrt.func('int32 __stdcall AvRevertMmThreadCharacteristics(void *h)') : null;

  // ---- COM helpers: an interface pointer points at its table of methods
  const protoCache = new Map();
  const proto = (sig) => { let p = protoCache.get(sig); if (!p) { p = koffi.proto(`int32 __stdcall _vt${protoCache.size}(void *self${sig ? ', ' + sig : ''})`); protoCache.set(sig, p); } return p; };
  const method = (obj, idx, sig) => {
    const vt = koffi.decode(obj, 'void *');
    const fp = koffi.decode(vt, idx * 8, 'void *');
    const f = koffi.decode(fp, proto(sig));
    return (...a) => f(obj, ...a);
  };
  const outPtr = () => Buffer.alloc(8);
  const ptrOf = (b) => koffi.decode(b, 'void *');
  const isNull = (p) => p === null || p === undefined || p === 0n;
  const release = (obj) => { if (!isNull(obj)) method(obj, 2, '')(); };
  const check = (hr, what) => { if (hr !== S_OK && hr !== 1) { const e = new Error(`${what} failed (${hex(hr)})`); e.hr = hr; throw e; } };

  CoInitializeEx(null, 0); // multithreaded apartment (fine if already initialised)

  function enumerator() {
    const o = outPtr();
    check(CoCreateInstance(CLSID_MMDeviceEnumerator, null, CLSCTX_ALL, IID_IMMDeviceEnumerator, o), 'CoCreateInstance');
    return ptrOf(o);
  }
  function readName(dev) {
    const ps = outPtr();
    if (method(dev, 4, 'uint32, void *')(0, ps) !== S_OK) return '';
    const store = ptrOf(ps), pv = Buffer.alloc(24);
    let name = '';
    if (method(store, 5, 'void *, void *')(PKEY_FriendlyName, pv) === S_OK && pv.readUInt16LE(0) === 31) {
      const s = koffi.decode(pv, 8, 'void *'); name = koffi.decode(s, 'char16_t', -1); CoTaskMemFree(s);
    }
    release(store);
    return name;
  }
  function readId(dev) { const o = outPtr(); if (method(dev, 5, 'void *')(o) !== S_OK) return ''; const s = ptrOf(o); const id = koffi.decode(s, 'char16_t', -1); CoTaskMemFree(s); return id; }
  function activate(dev) { const o = outPtr(); check(method(dev, 3, 'void *, uint32, void *, void *')(IID_IAudioClient, CLSCTX_ALL, null, o), 'Activate'); return ptrOf(o); }

  function waveFormat(isFloat, bits, valid, rate, ch) {
    const b = Buffer.alloc(40), align = ch * bits / 8;
    b.writeUInt16LE(0xFFFE, 0); b.writeUInt16LE(ch, 2); b.writeUInt32LE(rate, 4); b.writeUInt32LE(rate * align, 8);
    b.writeUInt16LE(align, 12); b.writeUInt16LE(bits, 14); b.writeUInt16LE(22, 16); b.writeUInt16LE(valid, 18);
    b.writeUInt32LE(ch === 1 ? 0x4 : 0x3, 20); (isFloat ? SUB_FLOAT : SUB_PCM).copy(b, 24);
    return b;
  }
  function mixFormat(client) {
    const o = outPtr();
    if (method(client, 8, 'void *')(o) !== S_OK) return null;
    const p = ptrOf(o), b = Buffer.alloc(40); copy(b, p, 18);
    const f = { tag: b.readUInt16LE(0), ch: b.readUInt16LE(2), rate: b.readUInt32LE(4), bits: b.readUInt16LE(14) };
    CoTaskMemFree(p);
    return f;
  }
  function periods(client) { const d = Buffer.alloc(8), m = Buffer.alloc(8); method(client, 9, 'void *, void *')(d, m); return { def: Number(d.readBigInt64LE(0)), min: Number(m.readBigInt64LE(0)) }; }

  // all active playback (flow 0) and recording (flow 1) devices with what exclusive mode can do there
  function listDevices(probe = true) {
    const en = enumerator(), out = [];
    try {
      for (const flow of [0, 1]) {
        const co = outPtr();
        check(method(en, 3, 'int32, uint32, void *')(flow, 1, co), 'EnumAudioEndpoints');
        const coll = ptrOf(co), n = Buffer.alloc(4);
        method(coll, 3, 'void *')(n);
        for (let i = 0; i < n.readUInt32LE(0); i++) {
          const dv = outPtr();
          if (method(coll, 4, 'uint32, void *')(i, dv) !== S_OK) continue;
          const dev = ptrOf(dv);
          const d = { id: readId(dev), name: readName(dev), flow: flow === 0 ? 'out' : 'in' };
          if (probe) {
            let cl = null;
            try {
              cl = activate(dev);
              d.mix = mixFormat(cl); d.period = periods(cl);
              d.formats = [];
              for (const rate of [48000, 44100]) for (const ch of [2, 1]) for (const [fl, bits, valid] of FORMATS) {
                const hr = method(cl, 7, 'int32, void *, void *')(1, waveFormat(fl, bits, valid, rate, ch), null);
                if (hr === S_OK) d.formats.push({ rate, ch, float: fl, bits, valid });
              }
            } catch (e) { d.error = e.message; }
            release(cl);
          }
          release(dev); out.push(d);
        }
        release(coll);
        // the Windows default device of this direction
        const dd = outPtr();
        if (method(en, 4, 'int32, int32, void *')(flow, 0, dd) === S_OK) {
          const dev = ptrOf(dd), id = readId(dev); release(dev);
          const hit = out.find((d) => d.id === id); if (hit) hit.isDefault = true;
        }
      }
    } finally { release(en); }
    return out;
  }

  // Windows' own level of a device (for a microphone: the input gain before the sound reaches any program)
  function endpointVolume(id) {
    const dev = getDevice(id), o = outPtr();
    try {
      check(method(dev, 3, 'void *, uint32, void *, void *')(IID_IAudioEndpointVolume, CLSCTX_ALL, null, o), 'Activate volume');
      const ev = ptrOf(o);
      const fb = Buffer.alloc(12);
      const range = () => { method(ev, 20, 'void *, void *, void *')(fb, fb.subarray(4), fb.subarray(8)); return { min: fb.readFloatLE(0), max: fb.readFloatLE(4), step: fb.readFloatLE(8) }; };
      const getDb = () => { method(ev, 8, 'void *')(fb); return fb.readFloatLE(0); };
      const setDb = (db) => { const r = range(); check(method(ev, 6, 'float, void *')(Math.max(r.min, Math.min(r.max, db)), null), 'SetMasterVolumeLevel'); return getDb(); };
      const getMute = () => { method(ev, 15, 'void *')(fb); return fb.readInt32LE(0) !== 0; };
      return { range, getDb, setDb, getMute, close: () => release(ev) };
    } finally { release(dev); }
  }

  function getDevice(id) {
    const en = enumerator(), o = outPtr();
    try { check(method(en, 5, 'const char16_t *, void *')(id, o), 'GetDevice'); return ptrOf(o); } finally { release(en); }
  }

  // opens one direction in exclusive, event-driven mode with the shortest period the device allows.
  // want: { rate, ch, frames (wished block size, 0 = shortest) }  ->  stream object
  function openExclusive(id, flow, want = {}) {
    const dev = getDevice(id);
    let client = activate(dev);
    try {
      const per = periods(client);
      let fmt = null;
      const rates = [want.rate || 48000, 48000, 44100, 96000].filter((r, i, a) => a.indexOf(r) === i);
      outer: for (const rate of rates) for (const ch of [want.ch || 2, 2, 1].filter((c, i, a) => a.indexOf(c) === i)) for (const [fl, bits, valid] of FORMATS) {
        if (method(client, 7, 'int32, void *, void *')(1, waveFormat(fl, bits, valid, rate, ch), null) === S_OK) { fmt = { rate, ch, float: fl, bits, valid }; break outer; }
      }
      if (!fmt) { const e = new Error('no exclusive format'); e.hr = E.UNSUPPORTED_FORMAT; throw e; }
      const wf = waveFormat(fmt.float, fmt.bits, fmt.valid, fmt.rate, fmt.ch);
      // REFERENCE_TIME = 100 ns units
      let hns = want.frames ? Math.max(per.min, Math.round(want.frames * 1e7 / fmt.rate)) : per.min;
      const init = (c, t) => method(c, 3, 'int32, uint32, int64, int64, void *, void *')(1, 0x00040000, t, t, wf, null);
      let hr = init(client, hns);
      if (hr === E.NOT_ALIGNED) { // the driver wants a period that is a whole number of its blocks
        const nb = Buffer.alloc(4); method(client, 4, 'void *')(nb);
        hns = Math.round(1e7 * nb.readUInt32LE(0) / fmt.rate + 0.5);
        release(client); client = activate(dev);
        hr = init(client, hns);
      }
      check(hr, 'Initialize (exclusive)');
      const nb = Buffer.alloc(4); method(client, 4, 'void *')(nb);
      const frames = nb.readUInt32LE(0);
      const ev = CreateEventW(null, 0, 0, null);
      check(method(client, 13, 'void *')(ev), 'SetEventHandle');
      const so = outPtr();
      check(method(client, 14, 'void *, void *')(flow === 'in' ? IID_IAudioCaptureClient : IID_IAudioRenderClient, so), 'GetService');
      const svc = ptrOf(so);
      const latB = Buffer.alloc(8); method(client, 5, 'void *')(latB);
      const st = {
        id, flow, fmt, frames, event: ev, periodMs: 1000 * frames / fmt.rate, latencyMs: Number(latB.readBigInt64LE(0)) / 1e4,
        bytesPerFrame: fmt.ch * fmt.bits / 8,
        start: () => check(method(client, 10, '')(), 'Start'),
        stop: () => method(client, 11, '')(),
        close() { try { method(client, 11, '')(); } catch (e) { /* ignore */ } release(svc); release(client); release(dev); CloseHandle(ev); },
      };
      if (flow === 'in') {
        const getBuf = method(svc, 3, 'void *, void *, void *, void *, void *'), relBuf = method(svc, 4, 'uint32'), nextPkt = method(svc, 5, 'void *');
        const pData = outPtr(), pN = Buffer.alloc(4), pFl = Buffer.alloc(4), pk = Buffer.alloc(4);
        const ab = new ArrayBuffer(frames * 8 * st.bytesPerFrame), abB = Buffer.from(ab);
        // calls f(ArrayBuffer holding the packet, frames, silentFlag) for each waiting packet; returns HRESULT
        // exclusive mode: one event = exactly one new packet. Windows keeps a single buffer here, so a second
        // GetBuffer in the same event only returns the same data again – read once per event, never more.
        st.read = (f) => {
          let hr = nextPkt(pk); if (hr !== S_OK) return hr;
          if (pk.readUInt32LE(0) === 0) return S_OK;
          hr = getBuf(pData, pN, pFl, null, null); if (hr !== S_OK) return hr === 0x08890001 ? S_OK : hr;
          const n = pN.readUInt32LE(0);
          const nb = Math.min(n * st.bytesPerFrame, ab.byteLength);
          copy(abB, ptrOf(pData), nb);
          f(ab, Math.floor(nb / st.bytesPerFrame), (pFl.readUInt32LE(0) & 2) !== 0);
          return relBuf(n);
        };
      } else {
        const getBuf = method(svc, 3, 'uint32, void *'), relBuf = method(svc, 4, 'uint32, uint32');
        const pData = outPtr(), ab = new ArrayBuffer(frames * st.bytesPerFrame), abB = Buffer.from(ab);
        // f(ArrayBuffer for one whole device block) fills it, then it is copied to the sound card
        st.write = (f, silent) => {
          if (!silent) f(ab);
          const hr = getBuf(frames, pData); if (hr !== S_OK) return hr;
          if (!silent) copy(ptrOf(pData), abB, ab.byteLength);
          return relBuf(frames, silent ? 2 : 0);
        };
      }
      return st;
    } catch (e) { release(client); release(dev); throw e; }
  }

  const handles = (list) => { const b = Buffer.alloc(8 * list.length); list.forEach((h, i) => b.writeBigUInt64LE(BigInt(h), 8 * i)); return b; };
  return {
    listDevices, openExclusive, endpointVolume, hex, E,
    waitAny: (hb, n, ms) => WaitForMultipleObjects(n, hb, 0, ms),
    handles,
    proAudio() { if (!AvSet) return null; const idx = [0]; try { const h = AvSet('Pro Audio', idx); return isNull(h) ? null : h; } catch (e) { return null; } },
    unProAudio(h) { if (h && AvRevert) AvRevert(h); },
  };
}

// sample conversion between the device's integer/float formats and the DSP's float
export function makeConverters(fmt) {
  const ch = fmt.ch;
  if (fmt.float && fmt.bits === 32) return { toF: (ab, n, dst) => dst.set(new Float32Array(ab, 0, n * ch)), fromF: (src, ab, n) => new Float32Array(ab, 0, n * ch).set(src.subarray(0, n * ch)) };
  if (fmt.bits === 32) {
    const s = 1 / 2147483648;
    return {
      toF: (ab, n, dst) => { const a = new Int32Array(ab, 0, n * ch); for (let i = 0; i < a.length; i++) dst[i] = a[i] * s; },
      fromF: (src, ab, n) => { const a = new Int32Array(ab, 0, n * ch); for (let i = 0; i < a.length; i++) { const v = src[i]; a[i] = v >= 1 ? 2147483647 : v <= -1 ? -2147483648 : Math.round(v * 2147483647); } },
    };
  }
  if (fmt.bits === 16) {
    return {
      toF: (ab, n, dst) => { const a = new Int16Array(ab, 0, n * ch); for (let i = 0; i < a.length; i++) dst[i] = a[i] / 32768; },
      fromF: (src, ab, n) => { const a = new Int16Array(ab, 0, n * ch); for (let i = 0; i < a.length; i++) { const v = src[i]; a[i] = v >= 1 ? 32767 : v <= -1 ? -32768 : Math.round(v * 32767); } },
    };
  }
  // 24-bit packed
  return {
    toF: (ab, n, dst) => { const u = new Uint8Array(ab, 0, n * ch * 3); for (let i = 0, j = 0; i < n * ch; i++, j += 3) { let v = u[j] | (u[j + 1] << 8) | (u[j + 2] << 16); if (v & 0x800000) v |= ~0xFFFFFF; dst[i] = v / 8388608; } },
    fromF: (src, ab, n) => { const u = new Uint8Array(ab, 0, n * ch * 3); for (let i = 0, j = 0; i < n * ch; i++, j += 3) { const x = src[i]; const v = x >= 1 ? 8388607 : x <= -1 ? -8388608 : Math.round(x * 8388607); u[j] = v & 255; u[j + 1] = (v >> 8) & 255; u[j + 2] = (v >> 16) & 255; } },
  };
}
