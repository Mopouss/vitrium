#!/usr/bin/env node
// ===================== GitAmp Live – low-latency engine (Windows: ASIO / WASAPI) =====================
// Plays GitAmp's sound straight through the sound card driver instead of the browser's audio stack
// (which adds 60+ ms on Windows). The DSP is the same code as in GitAmp.html. The page itself stays
// the control panel: http://127.0.0.1:8737/?live (only this computer can connect).
//
//   node engine.mjs [--port 8737] [--no-open] [--fake-audio]
//   --fake-audio  no sound card: a synthetic guitar is played into the chain (for tests)
import http from 'http';
import os from 'os';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { createRequire } from 'module';
import { exec } from 'child_process';
import { extractWorkletSource, LiveChain } from './dsp_host.mjs';

const VERSION = '1.0';
const here = path.dirname(fileURLToPath(import.meta.url));
const HTML_PATH = path.resolve(here, '..', 'GitAmp.html');
const require = createRequire(import.meta.url);

const argv = process.argv.slice(2);
const flag = (n) => argv.includes('--' + n);
const optVal = (n, d) => { const i = argv.indexOf('--' + n); return i >= 0 && argv[i + 1] !== undefined ? argv[i + 1] : d; };
const FAKE = flag('fake-audio');
const NO_OPEN = flag('no-open');
const PORT0 = Number(optVal('port', 8737));
const log = (...a) => console.log('[GitAmp Live]', ...a);

let audify = null;
if (!FAKE) {
  try { audify = require('audify'); } catch (e) {
    console.error('Chýba knižnica „audify“. Spusti „GitAmp Live.cmd“ (nainštaluje ju) alebo v priečinku live príkaz: npm install');
    console.error(e.message);
    process.exit(1);
  }
}

// ---------------- sound devices ----------------
const API_DEFS = [['asio', 'WINDOWS_ASIO', 'ASIO', /asio/i], ['wasapi', 'WINDOWS_WASAPI', 'WASAPI (Windows)', /wasapi/i]];
// One RtAudio object per driver type for the whole run: audify reports warnings of every object
// (also of discarded ones) through one shared error callback, so throw-away objects are avoided.
const rtObjects = {};
function rtFor(id) {
  if (!rtObjects[id]) rtObjects[id] = new audify.RtAudio(audify.RtAudioApi[API_DEFS.find((d) => d[0] === id)[1]]);
  return rtObjects[id];
}
let apiCache = null;
function listApis(refresh) {
  if (apiCache && !refresh) return apiCache;
  if (FAKE) {
    apiCache = [{ id: 'fake', name: 'Test (bez zvukovky)', defIn: 1, defOut: 1,
      devices: [{ id: 1, name: 'Testovací vstup – umelá gitara', inputChannels: 2, outputChannels: 2, rates: [44100, 48000], preferredSampleRate: 48000 }] }];
    return apiCache;
  }
  const out = [];
  for (const [id, , name, re] of API_DEFS) {
    try {
      const rt = rtFor(id);
      if (!re.test(rt.getApi())) throw new Error('nie je k dispozícii');
      const devices = rt.getDevices().map((d) => ({ id: d.id, name: d.name, inputChannels: d.inputChannels, outputChannels: d.outputChannels, rates: d.sampleRates || [], preferredSampleRate: d.preferredSampleRate }));
      let defIn = 0, defOut = 0;
      try { defIn = rt.getDefaultInputDevice(); defOut = rt.getDefaultOutputDevice(); } catch (e) { /* ignore */ }
      out.push({ id, name, devices, defIn, defOut });
    } catch (e) { out.push({ id, name, devices: [], error: e.message }); }
  }
  apiCache = out;
  return out;
}

// ---------------- fake sound card (tests) ----------------
class FakeRt {
  constructor(rate, frames, inCh, outCh, onInput, onPlayed) {
    Object.assign(this, { rate, frames, inCh, outCh, onInput, onPlayed });
    this.queue = []; this.n = 0; this.ks = new Float64Array(Math.round(rate / 110)); this.ki = 0; this.sinceHit = 1e9;
  }
  getApi() { return 'Fake'; }
  get streamTime() { return this.n * this.frames / this.rate; }
  getStreamLatency() { return 2 * this.frames; }
  getStreamSampleRate() { return this.rate; }
  write(buf) { this.queue.push(Buffer.from(buf)); }
  clearOutputQueue() { this.queue.length = 0; }
  start() { this.t0 = performance.now(); this.timer = setInterval(() => this.tick(), 4); }
  stop() { clearInterval(this.timer); }
  closeStream() {}
  tick() {
    const due = Math.floor((performance.now() - this.t0) / 1000 * this.rate / this.frames);
    while (this.n < due) { // like RtAudio: take queued output first, then deliver the input block
      if (this.queue.length) { this.queue.shift(); this.onPlayed(); }
      this.onInput(this.makeInput());
      this.n++;
    }
  }
  makeInput() { // Karplus-Strong A2 pluck every 1.5 s
    const b = Buffer.alloc(this.frames * this.inCh * 4), f = new Float32Array(b.buffer, b.byteOffset, this.frames * this.inCh), ks = this.ks;
    for (let i = 0; i < this.frames; i++) {
      if (this.sinceHit++ > this.rate * 1.5) { this.sinceHit = 0; for (let k = 0; k < ks.length; k++) ks[k] = Math.random() * 2 - 1; }
      const j = this.ki, j2 = (j + 1) % ks.length;
      const v = ks[j]; ks[j] = 0.4985 * (ks[j] + ks[j2]); this.ki = j2;
      for (let c = 0; c < this.inCh; c++) f[i * this.inCh + c] = 0.25 * v;
    }
    return b;
  }
}

// ---------------- audio stream ----------------
let S = null;               // running stream
let lastParams = null;      // last params from the page (applied to a new stream at once)
const lastIR = { sim: null, user: null }; // { f: Float32Array, rate }
const meter = { amp: null, fx: null };

function stopStream(reason) {
  if (!S) return;
  const s = S; S = null;
  try { s.rt.stop(); } catch (e) { /* ignore */ }
  try { s.rt.closeStream(); } catch (e) { /* ignore */ }
  emit('status', { running: false, reason: reason || '' });
  log('Zvuk zastavený.' + (reason ? ' ' + reason : ''));
}

function pickRate(inDev, outDev) {
  const a = inDev.rates || [], b = outDev.rates || [];
  const ok = (r) => (!a.length || a.includes(r)) && (!b.length || b.includes(r));
  return [48000, 44100, 96000, 88200].find(ok) || outDev.preferredSampleRate || 48000;
}

function startStream(cfg) {
  stopStream();
  const apis = listApis(true);
  const usable = apis.filter((a) => a.devices.length);
  const api = usable.find((a) => a.id === cfg.api) || usable.find((a) => a.id === 'asio') || usable[0];
  if (!api) throw new Error('Nenašiel som žiadnu zvukovku.');
  const byId = (id, f) => api.devices.find((d) => String(d.id) === String(id) && f(d));
  const hasIn = (d) => d.inputChannels > 0, hasOut = (d) => d.outputChannels > 0;
  let inDev, outDev;
  if (api.id === 'asio') { // ASIO: one driver does input and output
    inDev = outDev = byId(cfg.inId, () => true) || api.devices.find((d) => hasIn(d) && hasOut(d)) || api.devices[0];
  } else {
    inDev = byId(cfg.inId, hasIn) || byId(api.defIn, hasIn) || api.devices.find(hasIn);
    outDev = byId(cfg.outId, hasOut) || byId(api.defOut, hasOut) || api.devices.find(hasOut);
  }
  if (!inDev || !hasIn(inDev)) throw new Error('Vybrané zariadenie nemá vstup zvuku.');
  if (!outDev || !hasOut(outDev)) throw new Error('Vybrané zariadenie nemá výstup zvuku.');
  const inCh = Math.min(2, inDev.inputChannels), outCh = Math.min(2, outDev.outputChannels);
  let rate = pickRate(inDev, outDev);
  let frames = Math.round(Number(cfg.frames) || 0);
  if (!(frames >= 16 && frames <= 4096)) frames = api.id === 'wasapi' ? 480 : 128;
  // WASAPI (shared mode) runs in 10 ms periods anyway; smaller blocks only arrive in bursts
  if (api.id === 'wasapi') frames = Math.max(480, frames);
  const src = extractWorkletSource(fs.readFileSync(HTML_PATH, 'utf8'));

  const st = { api: api.id, apiName: api.name, inDev, outDev, inCh, outCh, written: 0, played: 0, drops: 0, tighten: 0,
    procSum: 0, procN: 0, procMax: 0, outPk: 0, winMin: Infinity, winT: performance.now(), backlog: 0, inputs: 0 };
  const onInput = (buf) => {
    if (S !== st) return;
    const t0 = performance.now();
    st.inputs++;
    if (buf.length !== st.inB.length) return;
    buf.copy(st.inB);
    st.chain.process(st.inF, inCh, st.outF, outCh, st.frames);
    st.rt.write(st.outB);
    st.written++;
    // queue depth right after our write: normally 1 block (played in the next callback). Every
    // underrun of the device pushes all later blocks back by one, so watch for a standing backlog.
    let d = st.written - st.played;
    if (d < 0) { st.played = st.written; d = 0; }
    if (d > 12) { st.rt.clearOutputQueue(); st.played = st.written; st.drops++; d = 0; } // long stall: drop the backlog
    if (d < st.winMin) st.winMin = d;
    if (t0 - st.winT > 1000) { // backlog of 2+ extra blocks for two seconds in a row -> resync (one short gap)
      st.backlog = st.winMin >= 3 && st.winMin !== Infinity ? st.backlog + 1 : 0;
      if (st.backlog >= 2) { st.rt.clearOutputQueue(); st.played = st.written; st.tighten++; st.backlog = 0; }
      st.winMin = Infinity; st.winT = t0;
    }
    const of = st.outF;
    let pk = st.outPk; for (let i = 0; i < of.length; i++) { const a = of[i] < 0 ? -of[i] : of[i]; if (a > pk) pk = a; } st.outPk = pk;
    const dt = performance.now() - t0;
    st.procSum += dt; st.procN++; if (dt > st.procMax) st.procMax = dt;
  };
  const onPlayed = () => { if (S === st) st.played++; };
  // RtAudio also reports harmless warnings here; stop only if the stream really died
  const onError = (type, msg) => {
    log('Hlásenie zvukovky:', msg);
    setTimeout(() => { if (S === st && !st.rt.isStreamRunning()) stopStream('Chyba zvukovky: ' + msg); }, 100);
  };

  let rt;
  if (FAKE) {
    rt = new FakeRt(rate, frames, inCh, outCh, onInput, onPlayed);
  } else {
    const { RtAudioFormat, RtAudioStreamFlags } = audify;
    rt = rtFor(api.id);
    if (rt.isStreamOpen()) { try { rt.closeStream(); } catch (e) { /* ignore */ } }
    const flags = RtAudioStreamFlags.RTAUDIO_MINIMIZE_LATENCY | RtAudioStreamFlags.RTAUDIO_SCHEDULE_REALTIME;
    try {
      frames = rt.openStream({ deviceId: outDev.id, nChannels: outCh, firstChannel: 0 }, { deviceId: inDev.id, nChannels: inCh, firstChannel: 0 },
        RtAudioFormat.RTAUDIO_FLOAT32, rate, frames, 'GitAmp Live', onInput, onPlayed, flags, onError);
    } catch (e) { throw new Error(`Zvukovku sa nepodarilo otvoriť (${api.name}): ${e.message}`); }
    const actual = rt.getStreamSampleRate();
    if (actual > 0) rate = actual;
  }
  st.rt = rt; st.rate = rate; st.frames = frames;
  st.chain = new LiveChain(src, rate);
  st.chain.onMeter = onMeterMsg;
  if (lastParams) st.chain.setParams(lastParams);
  for (const kind of ['sim', 'user']) {
    const ir = lastIR[kind];
    if (ir && ir.rate === rate) (kind === 'sim' ? st.chain.setSimIR(ir.f) : st.chain.setUserIR(ir.f));
  }
  st.inF = new Float32Array(frames * inCh); st.inB = Buffer.from(st.inF.buffer);
  st.outF = new Float32Array(frames * outCh); st.outB = Buffer.from(st.outF.buffer);
  const lat = rt.getStreamLatency() || 0;
  // ASIO reports the driver's input+output latency; WASAPI shared mode reports nothing (10 ms periods each way)
  st.latencyMs = (api.id === 'wasapi' ? 20 + 1000 * frames / rate : 1000 * lat / rate) + 1000 * frames / rate;
  st.latencyExact = api.id === 'asio' && lat > 0;
  st.lastInputs = 0; st.lastInputT = performance.now();
  S = st;
  try { rt.start(); } catch (e) { S = null; try { rt.closeStream(); } catch (e2) { /* ignore */ } throw new Error(`Zvukovku sa nepodarilo spustiť (${api.name}): ${e.message}`); }
  const info = streamInfo();
  emit('status', { running: true, info });
  log(`Zvuk beží: ${api.name} • ${inDev.name}${outDev !== inDev ? ' → ' + outDev.name : ''} • ${rate} Hz • buffer ${frames} (${(1000 * frames / rate).toFixed(1)} ms) • odhad oneskorenia ~${Math.round(st.latencyMs)} ms`);
  return info;
}

function streamInfo() {
  if (!S) return null;
  return { api: S.api, apiName: S.apiName, inId: S.inDev.id, outId: S.outDev.id, inName: S.inDev.name, outName: S.outDev.name,
    inCh: S.inCh, outCh: S.outCh, rate: S.rate, frames: S.frames, latencyMs: S.latencyMs, latencyExact: S.latencyExact };
}

function onMeterMsg(src, m) {
  if (!m || m.type !== 'meter') return;
  const o = meter[src];
  if (src === 'amp') meter.amp = o ? { inPk: Math.max(o.inPk, m.inPk), outPk: Math.max(o.outPk, m.outPk), gr: Math.max(o.gr, m.gr), gate: m.gate } : { inPk: m.inPk, outPk: m.outPk, gr: m.gr, gate: m.gate };
  else meter.fx = o ? { pkL: Math.max(o.pkL, m.pkL), pkR: Math.max(o.pkR, m.pkR), lim: o.lim || m.lim } : { pkL: m.pkL, pkR: m.pkR, lim: m.lim };
}
setInterval(() => {
  if (!meter.amp && !meter.fx) return;
  emit('meter', meter);
  meter.amp = null; meter.fx = null;
}, 33);
setInterval(() => {
  if (!S) return;
  // watchdog: no input from the sound card for 3 s (unplugged, taken by another program…)
  if (S.inputs !== S.lastInputs) { S.lastInputs = S.inputs; S.lastInputT = performance.now(); }
  else if (performance.now() - (S.lastInputT || 0) > 3000) { stopStream('Zvukovka neposiela zvuk – je pripojená a nepoužíva ju iný program?'); return; }
  const period = 1000 * S.frames / S.rate;
  // device callbacks that found no data = underruns (approximate: a few "played" notes may still be on the way)
  let calls = 0; try { calls = Math.round(S.rt.streamTime * S.rate / S.frames); } catch (e) { /* ignore */ }
  emit('stats', { cpu: S.procN ? 100 * S.procSum / S.procN / period : 0, maxMs: S.procMax, periodMs: period, depth: S.written - S.played,
    drops: S.drops, tighten: S.tighten, xruns: Math.max(0, calls - S.played - S.drops - S.tighten - 2), outPk: S.outPk, inputs: S.inputs, latencyMs: S.latencyMs });
  S.procSum = 0; S.procN = 0; S.procMax = 0; S.outPk = 0;
}, 500);

// ---------------- HTTP: page, events (SSE) and commands ----------------
const clients = new Set();
let port = PORT0;
let noClientSince = performance.now();
function emit(type, data) {
  const s = `event: ${type}\ndata: ${JSON.stringify(data)}\n\n`;
  for (const c of clients) c.write(s);
}
setInterval(() => { for (const c of clients) c.write(': ping\n\n'); }, 15000);
setInterval(() => { // nobody is looking at the page any more -> stop the sound
  if (clients.size) { noClientSince = performance.now(); return; }
  if (S && performance.now() - noClientSince > 20000) stopStream('Okno GitAmp sa zavrelo.');
}, 2000);

const hostOk = (req) => req.headers.host === `127.0.0.1:${port}` || req.headers.host === `localhost:${port}`;
const originOk = (req) => !req.headers.origin || req.headers.origin === `http://127.0.0.1:${port}` || req.headers.origin === `http://localhost:${port}`;
function json(res, o, code = 200) { res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(o)); }
function readBody(req, limit) {
  return new Promise((resolve, reject) => {
    const parts = []; let n = 0;
    req.on('data', (c) => { n += c.length; if (n > limit) { reject(new Error('príliš veľké dáta')); req.destroy(); } else parts.push(c); });
    req.on('end', () => resolve(Buffer.concat(parts)));
    req.on('error', reject);
  });
}
const tunBuf = new Float32Array(4096);

async function handle(req, res) {
  if (!hostOk(req)) { res.writeHead(403); res.end(); return; } // blocks DNS-rebinding tricks
  const u = new URL(req.url, `http://127.0.0.1:${port}`);
  if (req.method === 'GET') {
    if (u.pathname === '/') {
      if (!u.searchParams.has('live')) { res.writeHead(302, { Location: '/?live' }); res.end(); return; }
      let html;
      try { html = fs.readFileSync(HTML_PATH); } catch (e) { res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' }); res.end('Chýba GitAmp.html vedľa priečinka live.'); return; }
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end(html);
      return;
    }
    if (u.pathname === '/favicon.ico') { res.writeHead(204); res.end(); return; }
    if (u.pathname === '/api/ping') { json(res, { app: 'GitAmp Live', version: VERSION }); return; }
    if (u.pathname === '/api/devices') { json(res, { apis: listApis(!S && u.searchParams.has('refresh')), running: !!S }); return; }
    if (u.pathname === '/api/events') {
      res.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-store', Connection: 'keep-alive' });
      res.write('retry: 1000\n\n');
      clients.add(res);
      req.on('close', () => { clients.delete(res); if (!clients.size) noClientSince = performance.now(); });
      res.write(`event: hello\ndata: ${JSON.stringify({ app: 'GitAmp Live', version: VERSION, fake: FAKE, running: !!S, info: streamInfo(), apis: listApis(false) })}\n\n`);
      return;
    }
    if (u.pathname === '/api/tuner') {
      if (!S) { res.writeHead(204); res.end(); return; }
      S.chain.tunerSamples(tunBuf);
      res.writeHead(200, { 'Content-Type': 'application/octet-stream', 'Cache-Control': 'no-store' });
      res.end(Buffer.from(tunBuf.buffer));
      return;
    }
  } else if (req.method === 'POST') {
    // only the GitAmp page itself may send commands (custom header = no cross-site form posts)
    if (!originOk(req) || req.headers['x-gitamp'] !== '1') { res.writeHead(403); res.end(); return; }
    let body;
    try { body = await readBody(req, 16 << 20); } catch (e) { json(res, { ok: false, error: e.message }, 413); return; }
    try {
      if (u.pathname === '/api/start') { json(res, { ok: true, ...startStream(JSON.parse(body.toString('utf8') || '{}')) }); return; }
      if (u.pathname === '/api/stop') { stopStream(); json(res, { ok: true }); return; }
      if (u.pathname === '/api/params') {
        const p = JSON.parse(body.toString('utf8'));
        if (!p || typeof p !== 'object') throw new Error('zlé parametre');
        lastParams = p;
        if (S) S.chain.setParams(p);
        json(res, { ok: true });
        return;
      }
      if (u.pathname === '/api/ir') {
        const kind = u.searchParams.get('kind') === 'user' ? 'user' : 'sim';
        const rate = Number(u.searchParams.get('rate')) || 0;
        const n = body.length >> 2;
        const f = n ? new Float32Array(n) : null;
        if (f) Buffer.from(f.buffer).set(body.subarray(0, n * 4));
        if (f) for (let i = 0; i < n; i++) if (!Number.isFinite(f[i])) f[i] = 0;
        lastIR[kind] = f ? { f, rate } : null;
        if (S && (!f || rate === S.rate)) (kind === 'user' ? S.chain.setUserIR(f) : S.chain.setSimIR(f));
        json(res, { ok: true, len: n });
        return;
      }
    } catch (e) { json(res, { ok: false, error: e.message }); return; }
  }
  res.writeHead(404); res.end();
}

function openBrowser(url) {
  if (NO_OPEN) return;
  const cmd = process.platform === 'win32' ? `start "" "${url}"` : process.platform === 'darwin' ? `open "${url}"` : `xdg-open "${url}"`;
  exec(cmd, (e) => { if (e) log('Otvor si v prehliadači:', url); });
}

function ping(p) {
  return new Promise((resolve) => {
    const r = http.get({ host: '127.0.0.1', port: p, path: '/api/ping', timeout: 800, headers: { Host: `127.0.0.1:${p}` } }, (res) => {
      let s = ''; res.on('data', (c) => { s += c; }); res.on('end', () => { try { resolve(JSON.parse(s).app === 'GitAmp Live'); } catch (e) { resolve(false); } });
    });
    r.on('error', () => resolve(false)); r.on('timeout', () => { r.destroy(); resolve(false); });
  });
}

function listen(p, tries) {
  const server = http.createServer((req, res) => { handle(req, res).catch((e) => { try { json(res, { ok: false, error: e.message }, 500); } catch (e2) { /* ignore */ } }); });
  server.on('error', async (e) => {
    if (e.code === 'EADDRINUSE' && tries > 0) {
      if (p === PORT0 && await ping(p)) { log('GitAmp Live už beží, otváram ho v prehliadači.'); openBrowser(`http://127.0.0.1:${p}/?live`); setTimeout(() => process.exit(0), 500); return; }
      listen(p + 1, tries - 1);
      return;
    }
    console.error('Server sa nepodarilo spustiť:', e.message);
    process.exit(1);
  });
  server.listen(p, '127.0.0.1', () => {
    port = server.address().port;
    const url = `http://127.0.0.1:${port}/?live`;
    log(`verzia ${VERSION} beží na ${url}${FAKE ? ' (testovací režim bez zvukovky)' : ''}`);
    if (!FAKE) {
      const apis = listApis(true);
      for (const a of apis) log(`  ${a.name}: ${a.devices.length ? a.devices.map((d) => d.name).join(', ') : 'žiadne zariadenia' + (a.error ? ' (' + a.error + ')' : '')}`);
      if (!apis.some((a) => a.id === 'asio' && a.devices.length)) log('  Tip: pre najnižšie oneskorenie nainštaluj ovládač ASIO4ALL (zadarmo) a spusti GitAmp Live znova.');
    }
    log('Okno nechaj otvorené, kým hráš. Ukončenie: zavri ho alebo stlač Ctrl+C.');
    openBrowser(url);
  });
}

process.on('SIGINT', () => { stopStream(); process.exit(0); });
// the DSP runs on this process's main thread: let Windows schedule it ahead of ordinary programs
try { os.setPriority(process.pid, os.constants.priority.PRIORITY_HIGH); } catch (e) { /* not allowed: keep normal priority */ }
listen(PORT0 || 0, PORT0 ? 9 : 0);
