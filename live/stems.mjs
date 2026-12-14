// Instruments of the practice player's song (drums, bass, guitar, vocals, piano, other), separated by Demucs on
// worker threads, so any of them can be muted while the song plays. Everything runs on this computer.
// The model file is the user's own: the htdemucs_6s weights are for research only, so Vitrium never ships them.
//   live/demucs.mjs         the network (own JavaScript + WebAssembly SIMD), resampling, cross-fading of segments
//   live/demucs_worker.mjs  one network per worker thread
//   this file               dmSeparate (a pool of those workers), the coordinator thread (this file as a worker: it
//                           keeps the original song + the stems and writes the mix into the player's shared L / R / D,
//                           so the audio thread hears a change at once) and stemsEngine (the engine's side)
import fs from 'fs';
import os from 'os';
import path from 'path';
import { Worker, isMainThread, parentPort, workerData } from 'worker_threads';
import { DmFold, DmStream, dmResample } from './demucs.mjs';

const WORKER = new URL('./demucs_worker.mjs', import.meta.url);
export const DM_RATE = 44100;

// how many networks to run: one per physical core but one (the amp and the page keep theirs), ~0.45 GB each
export function dmWorkers(want) {
  const logical = os.availableParallelism ? os.availableParallelism() : os.cpus().length;
  const cores = Math.max(1, (logical >> 1) - 1), mem = Math.max(1, Math.floor(os.freemem() * 0.6 / 450e6));
  return Math.max(1, Math.min(want || cores, logical, mem));
}

// model: Uint8Array / SharedArrayBuffer of the .th file; L, R: Float32Array at 44.1 kHz.
// opts.workers, opts.onProgress(done, total), opts.onOut(from, to, acc) (acc[s * 2 + c]: finished samples from..to at
// acc[c][0..]), opts.onInfo(info) once the networks are built, opts.stop() → true to cancel.
// -> Promise<{ sources, seg, rate, workers }>
export function dmSeparate(model, L, R, opts = {}) {
  return new Promise((resolve, reject) => {
    const n = dmWorkers(opts.workers);
    let shM = model;
    if (!(model instanceof SharedArrayBuffer)) { shM = new SharedArrayBuffer(model.length); new Uint8Array(shM).set(model); }
    const shL = new SharedArrayBuffer(L.length * 4), shR = new SharedArrayBuffer(R.length * 4);
    new Float32Array(shL).set(L); new Float32Array(shR).set(R);
    const ws = [];
    let fold = null, next = 0, done = 0, over = false, info = null;
    const end = (err) => {
      if (over) return;
      over = true;
      for (const w of ws) w.terminate();
      if (err) reject(err); else resolve(info);
    };
    const give = (w) => {
      if (opts.stop && opts.stop()) return end(new Error('stopped'));
      if (next < fold.plan.length) { const si = next++; w.postMessage({ si, start: fold.plan[si].start, L: shL, R: shR }); }
    };
    for (let i = 0; i < n; i++) {
      const w = new Worker(WORKER, { workerData: { model: shM } });
      ws.push(w);
      w.on('error', (e) => end(e));
      w.on('message', (m) => {
        if (over) return;
        if (m.error) return end(new Error(m.error));
        if (m.ready) {
          if (!fold) {
            info = { sources: m.sources, seg: m.seg, rate: m.rate, workers: n, simd: m.simd };
            fold = new DmFold(L.length, m.seg, m.sources.length, (a, b, acc) => opts.onOut && opts.onOut(a, b, acc));
            if (opts.onInfo) opts.onInfo(info, fold.plan.length);
          }
          return give(w);
        }
        let fin;
        try { fin = fold.add(m.si, m.y); } catch (e) { return end(e); }
        done++;
        if (opts.onProgress) opts.onProgress(done, fold.plan.length);
        if (fin) return end(null);
        give(w);
      });
    }
  });
}

// ---------- the coordinator (this file as a worker) ----------
// workerData: { vitriumStems, sh: { L, R, D } (the player's song), rate, model (path), workers, gains }
// in:  { gains: [..] } (1 = as in the song, 0 = muted), { stop: true } (puts the song back as it was, then 'stopped')
// out: { info }, { progress: { done, total, ready } }, { finished }, { stopped }, { error }
function coordinator(wd) {
  const L = new Float32Array(wd.sh.L), R = new Float32Array(wd.sh.R), D = new Float32Array(wd.sh.D), n = L.length, rate = wd.rate;
  const oL = new Int16Array(n), oR = new Int16Array(n); // the song as loaded (16-bit, as the page sends it)
  const q16 = (v) => (v >= 1 ? 32767 : v <= -1 ? -32768 : Math.round(v * 32768));
  for (let i = 0; i < n; i++) { oL[i] = q16(L[i]); oR[i] = q16(R[i]); }
  let gains = wd.gains || null, st = null, ready = 0, stop = false;
  const SC = 16384; // stems as 16-bit with headroom (a part can peak over the mix)
  const remix = (a, b) => {
    const k = st ? st.map((_, s) => (s & 1 ? 0 : (gains && Number.isFinite(gains[s >> 1]) ? gains[s >> 1] : 1) - 1)) : [];
    const on = []; for (let s = 0; s < k.length; s += 2) if (k[s]) on.push(s);
    for (let i = a; i < b; i++) {
      let l = oL[i] / 32768, r = oR[i] / 32768;
      for (const s of on) { l += k[s] * st[s][i] / SC; r += k[s] * st[s + 1][i] / SC; }
      L[i] = l; R[i] = r;
    }
    for (let j = a >> 2, j1 = Math.min(D.length, (b + 3) >> 2); j < j1; j++) { const i = 4 * j; D[j] = 0.125 * (L[i] + L[i + 1] + L[i + 2] + L[i + 3] + R[i] + R[i + 1] + R[i + 2] + R[i + 3]); }
  };
  parentPort.on('message', (m) => {
    if (m && m.gains) { gains = m.gains; remix(0, ready); }
    if (m && m.stop) { stop = true; gains = null; remix(0, n); parentPort.postMessage({ stopped: true }); }
  });
  (async () => {
    const model = fs.readFileSync(wd.model), shM = new SharedArrayBuffer(model.length);
    new Uint8Array(shM).set(model);
    const in44L = dmResample(Float32Array.from(L), rate, DM_RATE), in44R = dmResample(Float32Array.from(R), rate, DM_RATE);
    let streams = null, pos = null, total = 0;
    const put = (c, y) => { const p = pos[c], m = Math.min(y.length, n - p); for (let i = 0; i < m; i++) { const v = Math.round(y[i] * SC); st[c][p + i] = v > 32767 ? 32767 : v < -32768 ? -32768 : v; } pos[c] += m; };
    const grow = (to, done) => { if (to > ready) { remix(ready, to); ready = to; } parentPort.postMessage({ progress: { done, total, ready } }); };
    let done = 0;
    await dmSeparate(shM, in44L, in44R, {
      workers: wd.workers,
      stop: () => stop,
      onInfo: (info, segs) => {
        total = segs;
        st = []; for (let c = 0; c < 2 * info.sources.length; c++) st.push(new Int16Array(n));
        streams = st.map(() => new DmStream(DM_RATE, rate)); pos = st.map(() => 0);
        parentPort.postMessage({ info: { sources: info.sources, workers: info.workers, simd: info.simd, segs } });
      },
      onProgress: (d) => { done = d; },
      onOut: (a, b, acc) => {
        for (let c = 0; c < st.length; c++) put(c, streams[c].push(acc[c].subarray(0, b - a)));
        grow(Math.min(...pos), done + 1);
      },
    });
    for (let c = 0; c < st.length; c++) put(c, streams[c].end());
    grow(n, total);
    parentPort.postMessage({ finished: true });
  })().catch((e) => { if (!stop) parentPort.postMessage({ error: e.message || String(e) }); });
}
if (!isMainThread && workerData && workerData.vitriumStems) coordinator(workerData);

// ---------- the engine's side ----------
// stemsEngine({ dir }) – dir keeps the model (demucs.th + model.json)
export function stemsEngine(opts = {}) {
  const dir = opts.dir, file = path.join(dir, 'demucs.th'), meta = path.join(dir, 'model.json');
  let model = null;
  try { const m = JSON.parse(fs.readFileSync(meta, 'utf8')); if (fs.existsSync(file) && Array.isArray(m.sources)) model = m; } catch (e) { /* none yet */ }
  let w = null, sh = null, gen = 0;
  const S = { busy: false, done: 0, total: 0, ready: 0, len: 0, sources: null, gains: null, error: '', workers: 0, t0: 0, t1: 0 };
  const reset = () => Object.assign(S, { busy: false, done: 0, total: 0, ready: 0, len: 0, sources: null, gains: null, error: '', workers: 0, t0: 0, t1: 0 });
  const kill = () => { if (w) { const x = w; w = null; x.terminate(); } };
  const api = {
    state: () => ({ model: model ? { name: model.name, sources: model.sources, size: model.size } : null, ...S, sec: S.t0 ? ((S.t1 || Date.now()) - S.t0) / 1000 : 0 }),
    // a new model file: checked by building the network once on a worker, then kept in dir
    async setModel(buf, name) {
      const shM = new SharedArrayBuffer(buf.length); new Uint8Array(shM).set(buf);
      const info = await new Promise((resolve) => {
        const t = new Worker(WORKER, { workerData: { model: shM } });
        t.on('message', (m) => { t.terminate(); resolve(m); });
        t.on('error', (e) => { t.terminate(); resolve({ error: e.message }); });
      });
      if (info.error) return { ok: false, error: info.error };
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(file, buf);
      model = { name: String(name || 'demucs.th').slice(0, 120), sources: info.sources, size: buf.length };
      fs.writeFileSync(meta, JSON.stringify(model));
      return { ok: true };
    },
    // separate the player's song ({ L, R, D } shared buffers at rate)
    run(song, rate) {
      if (!model) return { ok: false, error: 'nomodel' };
      if (!song) return { ok: false, error: 'nosong' };
      if (w && sh === song && !S.error) return { ok: true }; // running or done already
      api.drop();
      sh = song; const my = ++gen;
      Object.assign(S, { busy: true, len: new Float32Array(song.L).length, t0: Date.now(), gains: model.sources.map(() => 1) });
      w = new Worker(new URL(import.meta.url), { workerData: { vitriumStems: true, sh: { L: song.L, R: song.R, D: song.D }, rate, model: file, workers: opts.workers || 0, gains: S.gains } });
      w.on('message', (m) => {
        if (my !== gen) return;
        if (m.info) { S.sources = m.info.sources; S.workers = m.info.workers; S.total = m.info.segs; }
        if (m.progress) { S.done = m.progress.done; S.total = m.progress.total; S.ready = m.progress.ready; }
        if (m.finished) { S.busy = false; S.t1 = Date.now(); S.ready = S.len; }
        if (m.error) { S.busy = false; S.error = m.error; kill(); }
        if (m.stopped) { kill(); const g = gen; reset(); gen = g; sh = null; }
      });
      w.on('error', (e) => { if (my !== gen) return; S.busy = false; S.error = e.message; kill(); });
      return { ok: true };
    },
    gains(g, song) {
      if (!w || song !== sh || !Array.isArray(g)) return false;
      S.gains = S.sources ? S.sources.map((_, i) => Math.max(0, Math.min(2, Number(g[i]) || 0))) : null;
      if (S.gains) w.postMessage({ gains: S.gains });
      return true;
    },
    // cancel: the coordinator puts the song back as it was, then goes
    stop() {
      if (w) { const x = w; w = null; x.on('message', (m) => { if (m.stopped) x.terminate(); }); setTimeout(() => x.terminate(), 10000); x.postMessage({ stop: true }); }
      gen++; reset(); sh = null;
    },
    drop() { gen++; kill(); reset(); sh = null; }, // a new song (the old buffers are let go)
    song: () => sh,
  };
  return api;
}
