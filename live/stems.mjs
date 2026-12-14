// Instruments of the practice player's song (drums, bass, guitar, vocals, piano, other), separated by Demucs on
// worker threads, so any of them can be muted while the song plays. Everything runs on this computer.
// The model file is the user's own: the htdemucs_6s weights are for research only, so Vitrium never ships them.
//   live/demucs.mjs         the network (own JavaScript + WebAssembly SIMD), resampling, cross-fading of segments
//   live/demucs_worker.mjs  one network per worker thread
//   this file               dmSeparate (a pool of those workers), the coordinator thread (this file as a worker: it
//                           keeps the original song + the stems and writes the mix into the player's shared L / R / D,
//                           so the audio thread hears a change at once; keeps the parts of a split song in a cache, so
//                           the same song loads in seconds next time; saves them as files) and stemsEngine (the engine's side)
// The cache: <cacheDir>/<sha-256 of the song as the page sent it>/<i>.flac (16-bit stereo, source i, exact) + meta.json;
// the least recently used songs go once it holds more than CACHE_MAX bytes or CACHE_SONGS songs.
import fs from 'fs';
import os from 'os';
import path from 'path';
import { Worker, isMainThread, parentPort, workerData } from 'worker_threads';
import { webcrypto } from 'crypto';
import { DmFold, DmStream, dmResample } from './demucs.mjs';
import { encodeFlacIntAsync } from './flac.mjs';
import { decodeFlac } from './flac_dec.mjs';

const WORKER = new URL('./demucs_worker.mjs', import.meta.url);
export const DM_RATE = 44100;
const CACHE_MAX = 2e9, CACHE_SONGS = 40;
const safeName = (s, d) => String(s || '').replace(/[<>:"/\\|?*\x00-\x1f]/g, ' ').replace(/\s+/g, ' ').trim().replace(/^[. ]+|[. ]+$/g, '').slice(0, 80) || d;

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
// workerData: { vitriumStems, sh: { L, R, D } (the player's song), rate, model (path), workers, gains,
//               cache: { dir, key, model (its size in bytes), name } or null }
// in:  { gains: [..] } (1 = as in the song, 0 = muted), { stop: true } (puts the song back as it was, then 'stopped'),
//      { save: { id, dir, fmt ('flac' | 'wav'), names (per source), mixName, title } }
// out: { info }, { progress: { done, total, ready } }, { finished, cached }, { kept } (in the cache), { stopped },
//      { error }, { saved: { id, files } | { id, error } }
function coordinator(wd) {
  const L = new Float32Array(wd.sh.L), R = new Float32Array(wd.sh.R), D = new Float32Array(wd.sh.D), n = L.length, rate = wd.rate;
  const oL = new Int16Array(n), oR = new Int16Array(n); // the song as loaded (16-bit, as the page sends it)
  const q16 = (v) => (v >= 1 ? 32767 : v <= -1 ? -32768 : Math.round(v * 32768));
  for (let i = 0; i < n; i++) { oL[i] = q16(L[i]); oR[i] = q16(R[i]); }
  let gains = wd.gains || null, st = null, sources = null, ready = 0, stop = false;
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
  const tick = () => new Promise((r) => setImmediate(r)); // let messages (a mute, a cancel) in
  const cdir = wd.cache ? path.join(wd.cache.dir, wd.cache.key) : null;
  // a song split before: its parts from the cache
  const fromCache = async () => {
    if (!cdir) return false;
    let m; try { m = JSON.parse(fs.readFileSync(path.join(cdir, 'meta.json'), 'utf8')); } catch (e) { return false; }
    if (!m || m.v !== 1 || m.rate !== rate || m.len !== n || m.model !== wd.cache.model || !Array.isArray(m.sources)) return false;
    parentPort.postMessage({ info: { sources: m.sources, workers: 0, segs: m.sources.length, cached: true } });
    const parts = [];
    for (let i = 0; i < m.sources.length; i++) {
      let d; try { d = decodeFlac(new Uint8Array(fs.readFileSync(path.join(cdir, i + '.flac')))); } catch (e) { return false; }
      if (d.bps !== 16 || d.channels.length !== 2 || d.channels[0].length !== n) return false;
      for (const ch of d.channels) { const a = new Int16Array(n); for (let j = 0; j < n; j++) a[j] = Math.round(ch[j] * 32768); parts.push(a); }
      parentPort.postMessage({ progress: { done: i + 1, total: m.sources.length, ready: 0 } });
      await tick(); if (stop) return true;
    }
    st = parts; sources = m.sources; ready = n; remix(0, n);
    m.used = Date.now(); try { fs.writeFileSync(path.join(cdir, 'meta.json'), JSON.stringify(m)); } catch (e) { /* read-only: fine */ }
    return true;
  };
  // a freshly split song into the cache (encoded on worker threads), then the oldest songs out
  const toCache = async () => {
    if (!cdir) return;
    const tmp = cdir + '.part';
    fs.rmSync(tmp, { recursive: true, force: true }); fs.mkdirSync(tmp, { recursive: true });
    await Promise.all(sources.map((_, i) => encodeFlacIntAsync(st[2 * i], st[2 * i + 1], rate, { bps: 16 }).then((b) => fs.writeFileSync(path.join(tmp, i + '.flac'), b))));
    const now = Date.now();
    fs.writeFileSync(path.join(tmp, 'meta.json'), JSON.stringify({ v: 1, sources, rate, len: n, model: wd.cache.model, name: String(wd.cache.name || '').slice(0, 200), created: now, used: now }));
    fs.rmSync(cdir, { recursive: true, force: true }); fs.renameSync(tmp, cdir);
    const all = [];
    for (const e of fs.readdirSync(wd.cache.dir, { withFileTypes: true })) {
      if (!e.isDirectory()) continue;
      const d = path.join(wd.cache.dir, e.name);
      let size = 0, used = 0;
      try { for (const f of fs.readdirSync(d)) size += fs.statSync(path.join(d, f)).size; } catch (x) { /* gone */ }
      try { used = JSON.parse(fs.readFileSync(path.join(d, 'meta.json'), 'utf8')).used || 0; } catch (x) { used = e.name.endsWith('.part') && now - fs.statSync(d).mtimeMs < 3600e3 ? now : 0; }
      all.push({ d, size, used });
    }
    all.sort((a, b) => b.used - a.used);
    let sum = 0;
    all.forEach((e, i) => { sum += e.size; if (e.d !== cdir && (sum > CACHE_MAX || i >= CACHE_SONGS || !e.used)) fs.rmSync(e.d, { recursive: true, force: true }); });
  };
  // the parts (and the mix as it plays now, if anything is muted) as 16-bit files
  const writeWav16 = (file, l, r) => {
    const m = l.length, b = Buffer.alloc(44 + 4 * m);
    b.write('RIFF', 0); b.writeUInt32LE(36 + 4 * m, 4); b.write('WAVE', 8); b.write('fmt ', 12); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(2, 22);
    b.writeUInt32LE(rate, 24); b.writeUInt32LE(4 * rate, 28); b.writeUInt16LE(4, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(4 * m, 40);
    for (let i = 0; i < m; i++) { b.writeInt16LE(l[i], 44 + 4 * i); b.writeInt16LE(r[i], 46 + 4 * i); }
    fs.writeFileSync(file, b);
  };
  const save = async (o) => {
    if (!st || ready < n) throw new Error('notready');
    fs.mkdirSync(o.dir, { recursive: true });
    const ext = o.fmt === 'wav' ? 'wav' : 'flac', jobs = [], used = new Set();
    const name = (s) => { let f = safeName(s, 'stopa'), k = 2; while (used.has(f.toLowerCase())) f = safeName(s, 'stopa') + ' ' + k++; used.add(f.toLowerCase()); return f + '.' + ext; };
    const full = (a) => { const y = new Int16Array(n); for (let i = 0; i < n; i++) { const v = 2 * a[i]; y[i] = v > 32767 ? 32767 : v < -32768 ? -32768 : v; } return y; };
    sources.forEach((src, i) => jobs.push([name((o.names && o.names[i]) || src), () => [full(st[2 * i]), full(st[2 * i + 1])]]));
    if (gains && gains.some((g) => g !== 1)) jobs.push([name(o.mixName || 'mix'), () => [Int16Array.from(L, q16), Int16Array.from(R, q16)]]);
    const files = [];
    for (let j = 0; j < jobs.length; j += 3) { // three at a time
      await Promise.all(jobs.slice(j, j + 3).map(async ([f, make]) => {
        const [l, r] = make(), file = path.join(o.dir, f);
        if (ext === 'wav') writeWav16(file, l, r);
        else fs.writeFileSync(file, await encodeFlacIntAsync(l, r, rate, { bps: 16, title: o.title || '' }));
        files.push(f);
      }));
    }
    return files;
  };
  parentPort.on('message', (m) => {
    if (m && m.gains) { gains = m.gains; remix(0, ready); }
    if (m && m.stop) { stop = true; gains = null; remix(0, n); parentPort.postMessage({ stopped: true }); }
    if (m && m.save) save(m.save).then((files) => parentPort.postMessage({ saved: { id: m.save.id, files } }), (e) => parentPort.postMessage({ saved: { id: m.save.id, error: e.message } }));
  });
  (async () => {
    if (await fromCache()) {
      if (!stop) { parentPort.postMessage({ progress: { done: sources.length, total: sources.length, ready: n } }); parentPort.postMessage({ finished: true, cached: true }); }
      return;
    }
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
        total = segs; sources = info.sources;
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
    try { await toCache(); parentPort.postMessage({ kept: true }); } catch (e) { parentPort.postMessage({ kept: false, keepError: e.message }); }
  })().catch((e) => { if (!stop) parentPort.postMessage({ error: e.message || String(e) }); });
}
if (!isMainThread && workerData && workerData.vitriumStems) coordinator(workerData);

// ---------- the engine's side ----------
// stemsEngine({ dir, cacheDir }) – dir keeps the model (demucs.th + model.json), cacheDir the split songs
export function stemsEngine(opts = {}) {
  const dir = opts.dir, file = path.join(dir, 'demucs.th'), meta = path.join(dir, 'model.json'), cacheDir = opts.cacheDir || path.join(dir, '..', 'stems');
  let model = null;
  try { const m = JSON.parse(fs.readFileSync(meta, 'utf8')); if (fs.existsSync(file) && Array.isArray(m.sources)) model = m; } catch (e) { /* none yet */ }
  let w = null, sh = null, gen = 0, saveId = 0;
  const keys = new WeakMap(), waits = new Map(); // song -> { ready (Promise), key, rate, cached: { model, v } }
  const S = { busy: false, done: 0, total: 0, ready: 0, len: 0, sources: null, gains: null, error: '', workers: 0, t0: 0, t1: 0, fromCache: false, kept: false, saving: false };
  const reset = () => Object.assign(S, { busy: false, done: 0, total: 0, ready: 0, len: 0, sources: null, gains: null, error: '', workers: 0, t0: 0, t1: 0, fromCache: false, kept: false, saving: false });
  const kill = () => { if (w) { const x = w; w = null; x.terminate(); } for (const f of waits.values()) f({ error: 'stopped' }); waits.clear(); };
  const cachedFor = (song) => { // is this song in the cache for the current model?
    const k = song && keys.get(song);
    if (!k || !k.key || !model) return false;
    if (!k.c || k.c.model !== model.size) {
      let v = false;
      try { const m = JSON.parse(fs.readFileSync(path.join(cacheDir, k.key, 'meta.json'), 'utf8')); v = m.v === 1 && m.model === model.size && m.rate === k.rate; } catch (e) { v = false; }
      k.c = { model: model.size, v };
    }
    return k.c.v;
  };
  const api = {
    // song: the player's song now (so the page knows whether the parts belong to it)
    state: (song) => ({ model: model ? { name: model.name, sources: model.sources, size: model.size } : null, ...S, sec: S.t0 ? ((S.t1 || Date.now()) - S.t0) / 1000 : 0, song: !!song && song === sh, cached: song !== sh && cachedFor(song) }),
    // a song arrives in the player: its fingerprint (SHA-256 of the samples as sent, off the main thread) finds it in the cache
    songLoaded(song, body, rate) {
      const k = { key: '', rate, c: null };
      k.ready = webcrypto.subtle.digest('SHA-256', body).then((h) => { k.key = Buffer.from(h).toString('hex').slice(0, 32) + '-' + rate; }, () => {});
      keys.set(song, k);
      return k.ready;
    },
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
    // split the player's song ({ L, R, D } shared buffers at rate) – or load its parts from the cache
    async run(song, rate, name) {
      if (!model) return { ok: false, error: 'nomodel' };
      if (!song) return { ok: false, error: 'nosong' };
      if (w && sh === song && !S.error) return { ok: true }; // running or done already
      const k = keys.get(song);
      if (k) await k.ready;
      api.drop();
      sh = song; const my = ++gen;
      Object.assign(S, { busy: true, len: new Float32Array(song.L).length, t0: Date.now(), gains: model.sources.map(() => 1) });
      const cache = k && k.key ? { dir: cacheDir, key: k.key, model: model.size, name: String(name || '') } : null;
      w = new Worker(new URL(import.meta.url), { workerData: { vitriumStems: true, sh: { L: song.L, R: song.R, D: song.D }, rate, model: file, workers: opts.workers || 0, gains: S.gains, cache } });
      w.on('message', (m) => {
        if (my !== gen) return;
        if (m.info) { S.sources = m.info.sources; S.workers = m.info.workers; S.total = m.info.segs; S.fromCache = !!m.info.cached; S.gains = m.info.sources.map(() => 1); }
        if (m.progress) { S.done = m.progress.done; S.total = m.progress.total; S.ready = m.progress.ready; }
        if (m.finished) { S.busy = false; S.t1 = Date.now(); S.ready = S.len; S.kept = !!m.cached; S.saving = !m.cached && !!cache; }
        if ('kept' in m) { S.saving = false; S.kept = m.kept; if (k) k.c = null; }
        if (m.saved) { const f = waits.get(m.saved.id); waits.delete(m.saved.id); if (f) f(m.saved); }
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
    // the parts as files in o.dir: { dir, fmt, names, mixName, title } -> { ok, files } (after the split is done)
    save(song, o) {
      if (!w || song !== sh || S.busy || !S.sources) return Promise.resolve({ ok: false, error: 'notready' });
      const id = ++saveId;
      return new Promise((resolve) => {
        waits.set(id, (r) => resolve(r.error ? { ok: false, error: r.error } : { ok: true, files: r.files, dir: o.dir }));
        w.postMessage({ save: { ...o, id } });
      });
    },
    // cancel: the coordinator puts the song back as it was, then goes
    stop() {
      if (w) { const x = w; w = null; x.on('message', (m) => { if (m.stopped) x.terminate(); }); setTimeout(() => x.terminate(), 10000); x.postMessage({ stop: true }); }
      gen++; reset(); sh = null;
    },
    drop() { gen++; kill(); reset(); sh = null; }, // a new song (the old buffers are let go)
    song: () => sh,
    safeName,
  };
  return api;
}
