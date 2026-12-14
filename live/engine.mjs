#!/usr/bin/env node
// ===================== Vitrium sound engine – low latency (Windows: ASIO / WASAPI) =====================
// Plays Vitrium's sound straight through the sound card driver instead of the browser's audio stack
// (which adds 60+ ms on Windows). The DSP is the same code as in Vitrium.html. The page itself is the
// control panel, served at http://127.0.0.1:8737/?live (only this computer can connect).
//
// Used two ways:
//   - as a program:  node engine.mjs [--port 8737] [--no-open] [--fake-audio] [--record-dir DIR]   (Vitrium Live.cmd)
//   - as a module:   startEngine({...}) from the Vitrium.exe desktop app (app/main.mjs)
//   --fake-audio  no sound card: a synthetic guitar is played into the chain (for tests)
import http from 'http';
import os from 'os';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { createRequire } from 'module';
import { exec, spawn } from 'child_process';
import { Worker } from 'worker_threads';
import { extractWorkletSource, LiveChain } from './dsp_host.mjs';
import { makeWasapi } from './wasapi.mjs';
import { WavRecorder, makeRecRing, drainRecRing } from './recorder.mjs';
import { latestRelease, installUpdate, downloadSetup } from './updater.mjs';
import { createStudio } from './studio.mjs';
import { startBridge, BRIDGE } from './plugin_bridge.mjs';
import { stemsEngine } from './stems.mjs';

export const VERSION = '1.2';
const here = path.dirname(fileURLToPath(import.meta.url));
// messages shown in the page, in its language: [Slovak, English]
const MSG = {
  noDevice: ['Nenašiel som žiadnu zvukovku.', 'No sound card found.'],
  asioNoIn: ['ASIO nemá zapnutý žiadny vstup – v paneli ASIO4ALL zapni vstup, kde máš gitaru.', 'ASIO has no input enabled – in the ASIO4ALL panel, enable the input your guitar is plugged into.'],
  noIn: ['Vybrané zariadenie nemá vstup zvuku.', 'The selected device has no audio input.'],
  asioNoOut: ['ASIO nemá zapnutý žiadny výstup – v paneli ASIO4ALL zapni výstup, kde máš slúchadlá.', 'ASIO has no output enabled – in the ASIO4ALL panel, enable the output your headphones are on.'],
  noOut: ['Vybrané zariadenie nemá výstup zvuku.', 'The selected device has no audio output.'],
  openFail: ['Zvukovku sa nepodarilo otvoriť ({api}): {err}', 'Could not open the sound card ({api}): {err}'],
  startFail: ['Zvukovku sa nepodarilo spustiť ({api}): {err}', 'Could not start the sound card ({api}): {err}'],
  driverStop: ['Ovládač zvukovky zastavil zvuk: {err}', 'The sound card driver stopped the audio: {err}'],
  noInput: ['Zvukovka neposiela zvuk – je pripojená a nepoužíva ju iný program?', 'The sound card sends no audio – is it connected and not used by another program?'],
  silentAsio: ['ASIO4ALL posiela zo vstupu úplné ticho – nemá zapnutý vstup s gitarou. Klikni na zelenú ikonu ASIO4ALL pri hodinách → kľúč (rozšírené nastavenie) → rozbaľ Realtek a zapni Microphone (gitara); výstup so slúchadlami nechaj zapnutý. Zvuk sa potom sám obnoví.',
    'ASIO4ALL delivers pure silence from its input – the input with your guitar is not enabled. Click the green ASIO4ALL icon next to the clock → the wrench (advanced view) → expand Realtek and enable Microphone (guitar); keep the output with your headphones enabled. The sound then comes back by itself.'],
  silentIn: ['Zo vstupu ide úplné ticho – nie je mikrofón vo Windows stlmený alebo zakázaný (Nastavenia → Súkromie → Mikrofón)?', 'The input delivers pure silence – is the microphone muted or blocked in Windows (Settings → Privacy → Microphone)?'],
  closed: ['Okno Vitrium sa zavrelo.', 'The Vitrium window was closed.'],
  exclBusy: ['„{dev}“ práve používa iný program len pre seba (napr. ASIO4ALL alebo druhé Vitrium) – zatvor ho a skús znova.', '“{dev}” is in use by another program that needs it exclusively (e.g. ASIO4ALL or another Vitrium) – close it and try again.'],
  exclDenied: ['Windows nedovoľujú exkluzívny režim pre „{dev}“: Ovládací panel → Zvuk → zariadenie → Vlastnosti → Spresnenie → zapni „Povoliť aplikáciám prevziať výhradnú kontrolu nad týmto zariadením“.', 'Windows does not allow exclusive mode for “{dev}”: Control Panel → Sound → the device → Properties → Advanced → enable “Allow applications to take exclusive control of this device”.'],
  exclFormat: ['„{dev}“ nepodporuje exkluzívny režim – zvoľ pre neho ovládač WASAPI.', '“{dev}” does not support exclusive mode – use the WASAPI driver for it.'],
  unplugged: ['Zariadenie „{dev}“ bolo odpojené.', 'The device “{dev}” was unplugged.'],
  directName: ['Vitrium Direct (bez ASIO)', 'Vitrium Direct (no ASIO)'],
  recNoSound: ['Najprv zapni zvuk – nahráva sa to, čo počuješ.', 'Turn the sound on first – it records what you hear.'],
  recFail: ['Nahrávku sa nepodarilo uložiť: {err}', 'Could not save the recording: {err}'],
  badParams: ['zlé parametre', 'bad parameters'],
  tooBig: ['príliš veľké dáta', 'data too large'],
  noHtml: ['Chýba Vitrium.html.', 'Vitrium.html is missing.'],
};
const E_IN_USE = 0x8889000a | 0, E_EXCL_DENIED = 0x8889000e | 0, E_FORMAT = 0x88890008 | 0, E_INVALIDATED = 0x88890004 | 0, E_NOTFOUND = 0x80070490 | 0;
const API_DEFS = [['asio', 'WINDOWS_ASIO', 'ASIO', /asio/i], ['wasapi', 'WINDOWS_WASAPI', 'WASAPI (Windows)', /wasapi/i]];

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
  isStreamRunning() { return !!this.timer; }
  write(buf) { this.queue.push(Buffer.from(buf)); }
  clearOutputQueue() { this.queue.length = 0; }
  start() { this.t0 = performance.now(); this.timer = setInterval(() => this.tick(), 4); }
  stop() { clearInterval(this.timer); this.timer = null; }
  closeStream() {}
  tick() {
    if (this.dead) return; // test: the sound card stopped (sleep / unplugged)
    const due = Math.floor((performance.now() - this.t0) / 1000 * this.rate / this.frames);
    while (this.n < due) { // like RtAudio: take queued output first, then deliver the input block
      this.lastOut = this.queue.length ? this.queue.shift() : null; if (this.lastOut) this.onPlayed();
      this.onInput(this.makeInput());
      this.n++;
    }
  }
  makeInput() { // Karplus-Strong A2 pluck every 1.5 s (tests can add noise and change the "Windows level")
    const c = this.ctl || {}, lv = Math.pow(10, (c.micDb || 0) / 20), nz = Number.isFinite(c.noiseDb) ? Math.pow(10, c.noiseDb / 20) * 1.732 : 0;
    const b = Buffer.alloc(this.frames * this.inCh * 4), f = new Float32Array(b.buffer, b.byteOffset, this.frames * this.inCh), ks = this.ks;
    if (c.loop) { // tests: the output goes through a "real amp" (pre-emphasis, asymmetric clipping, a low-pass) back into the input
      const lo = this.lastOut ? new Float32Array(this.lastOut.buffer, this.lastOut.byteOffset, this.frames * this.outCh) : null;
      const A = this.lp || (this.lp = { ring: new Float32Array(16384), w: 0, px: 0, lp: 0 }), d = Math.max(0, Math.min(16000, c.loop.delay | 0));
      for (let i = 0; i < this.frames; i++) {
        A.ring[A.w & 16383] = lo ? lo[i * this.outCh] : 0;
        const v = A.ring[(A.w - d) & 16383]; A.w++;
        const e = v - 0.6 * A.px; A.px = v;
        A.lp += 0.35 * (Math.tanh(4 * e + 0.3) - Math.tanh(0.3) - A.lp);
        const s = 0.5 * A.lp + (nz ? nz * (Math.random() * 2 - 1) : 0);
        for (let k = 0; k < this.inCh; k++) f[i * this.inCh + k] = s;
      }
      return b;
    }
    for (let i = 0; i < this.frames; i++) {
      if (this.sinceHit++ > this.rate * 1.5) { this.sinceHit = 0; for (let k = 0; k < ks.length; k++) ks[k] = Math.random() * 2 - 1; }
      const j = this.ki, j2 = (j + 1) % ks.length;
      const v = ks[j]; ks[j] = 0.4985 * (ks[j] + ks[j2]); this.ki = j2;
      const s = ((this.silent ? 0 : 0.25 * v) + (nz ? nz * (Math.random() * 2 - 1) : 0)) * lv;
      for (let k = 0; k < this.inCh; k++) f[i * this.inCh + k] = s;
    }
    return b;
  }
}

function pickRate(inDev, outDev) {
  const a = inDev.rates || [], b = outDev.rates || [];
  const ok = (r) => (!a.length || a.includes(r)) && (!b.length || b.includes(r));
  return [48000, 44100, 96000, 88200].find(ok) || outDev.preferredSampleRate || 48000;
}

// opts: { port = 8737, fake, audify (module, required unless fake), htmlPath, log, reuseExisting, lang,
//         onActive(bool): called when playing starts/ends (the desktop app keeps the PC awake meanwhile),
//         koffi, koffiPath: the FFI library for Vitrium Direct (WASAPI exclusive) – optional,
//         recordDir: where recordings go (default: Music\Vitrium), reveal(path): show a file/folder (desktop app),
//         openExternal(url): open a web page in the browser (desktop app), onLang(lang): the page's language,
//         update: { dir, shell, current, pubPem, api, restart(), runInstaller(file) } – updates from inside the app (desktop app) }
// resolves to { port, url, origin, close(), existing, recover() }
export function startEngine(opts = {}) {
  const FAKE = !!opts.fake;
  const audify = opts.audify || null;
  if (!FAKE && !audify) throw new Error('The audify library is missing.');
  const HTML_PATH = opts.htmlPath || path.resolve(here, '..', 'Vitrium.html');
  const log = opts.log || ((...a) => console.log('[Vitrium]', ...a));
  let uiLang = ['sk', 'en', 'cs', 'de', 'es', 'pl', 'pt'].includes(opts.lang) ? opts.lang : 'en'; // the page tells us its language (POST /api/lang)
  const M = (key, vars) => {
    let s = MSG[key] ? MSG[key][uiLang === 'sk' ? 0 : 1] : key;
    if (vars) s = s.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? String(vars[k]) : m));
    return s;
  };
  const timers = [];
  const every = (ms, f) => timers.push(setInterval(f, ms));

  // ---------------- sound devices ----------------
  // One RtAudio object per driver type for the whole run: audify reports warnings of every object
  // (also of discarded ones) through one shared error callback, so throw-away objects are avoided.
  const fakeCtl = { downUntil: 0, extra: false, silent: false }; // test sound card controls (--fake-audio only)
  // Vitrium Direct: our own WASAPI exclusive backend (needs the koffi FFI library; works without ASIO4ALL)
  let koffi = opts.koffi || null, koffiPath = opts.koffiPath || null, W = null;
  // koffi: Vitrium Direct and, also in test mode, the VST3 bridge
  if (!koffi && process.platform === 'win32') { try { const rq = createRequire(import.meta.url); koffiPath = rq.resolve('koffi'); koffi = rq(koffiPath); } catch (e) { koffi = null; } }
  if (!FAKE && koffi && koffiPath) { try { W = makeWasapi(koffi); } catch (e) { log('Vitrium Direct is not available:', e.message); W = null; } }
  const rtObjects = {};
  const rtFor = (id) => rtObjects[id] || (rtObjects[id] = new audify.RtAudio(audify.RtAudioApi[API_DEFS.find((d) => d[0] === id)[1]]));
  let apiCache = null;
  function listApis(refresh, only) {
    if (apiCache && !refresh) return apiCache;
    if (FAKE) {
      apiCache = [{ id: 'fake', name: 'Test (bez zvukovky)', defIn: 1, defOut: 1,
        devices: [{ id: 1, name: 'Testovací vstup – umelá gitara', inputChannels: 2, outputChannels: 2, rates: fakeCtl.rates || [44100, 48000], preferredSampleRate: 48000 }] }];
      if (fakeCtl.extra) apiCache[0].devices.push({ id: 2, name: 'Test USB', inputChannels: 2, outputChannels: 2, rates: [48000], preferredSampleRate: 48000 });
      return apiCache;
    }
    const out = [];
    if (W) {
      const old = only && apiCache && apiCache.find((a) => a.id === 'direct');
      if (old && !only.includes('direct')) out.push(old);
      else {
        try {
          const list = W.listDevices(false);
          const devices = list.map((d) => ({ id: d.id, name: d.name, inputChannels: d.flow === 'in' ? 2 : 0, outputChannels: d.flow === 'out' ? 2 : 0, rates: [48000, 44100], preferredSampleRate: 48000 }));
          const def = (f) => { const d = list.find((x) => x.flow === f && x.isDefault) || list.find((x) => x.flow === f); return d ? d.id : ''; };
          out.push({ id: 'direct', name: 'Vitrium Direct (bez ASIO)', devices, defIn: def('in'), defOut: def('out') });
        } catch (e) { out.push({ id: 'direct', name: 'Vitrium Direct (bez ASIO)', devices: [], error: e.message }); }
      }
    }
    for (const [id, , name, re] of API_DEFS) {
      const old = only && apiCache && apiCache.find((a) => a.id === id);
      if (old && !only.includes(id)) { out.push(old); continue; }
      try {
        const rt = rtFor(id);
        if (!re.test(rt.getApi())) throw new Error('not available');
        const devices = rt.getDevices().map((d) => ({ id: d.id, name: d.name, inputChannels: d.inputChannels, outputChannels: d.outputChannels, rates: d.sampleRates || [], preferredSampleRate: d.preferredSampleRate }));
        let defIn = 0, defOut = 0;
        try { defIn = rt.getDefaultInputDevice(); defOut = rt.getDefaultOutputDevice(); } catch (e) { /* ignore */ }
        out.push({ id, name, devices, defIn, defOut });
      } catch (e) { out.push({ id, name, devices: [], error: e.message }); }
    }
    apiCache = out;
    return out;
  }

  // ---------------- audio stream ----------------
  let S = null;               // running stream
  let rec = null;             // recording in progress (WavRecorder)
  let cap = null;             // tone match: a few seconds of the output kept in memory (mono)
  const ring = makeRecRing(); // Vitrium Direct's audio thread hands the recorded audio over through this
  const recDir = opts.recordDir || path.join(os.homedir(), 'Music', 'Vitrium');
  let want = null;            // the setup the user started (kept while the sound card is lost, cleared by Power off)
  let retryT = 0, retryN = 0;
  const prefs = { keepAwake: true };
  let awake = false;
  const syncAwake = () => { const on = !!want && prefs.keepAwake; if (on !== awake && opts.onActive) { awake = on; try { opts.onActive(on); } catch (e) { /* ignore */ } } };
  const setWant = (cfg) => { want = cfg; syncAwake(); };
  let lastParams = null;      // last params from the page (applied to a new stream at once)
  const lastIR = { sim: null, user: null }; // { f: Float32Array, rate }
  // practice player: the song (decoded by the page) and its controls in SharedArrayBuffers, read by the audio thread.
  // Slots as PL in src/worklet.js: PLAY 0, POS 1, SPEED 2, PITCH 3, VOL 4, LOOP 5, A 6, B 7, LEN 8, SEEK 9, END 10, RATE 11
  const PLC = { PLAY: 0, POS: 1, SPEED: 2, PITCH: 3, VOL: 4, LOOP: 5, A: 6, B: 7, LEN: 8, SEEK: 9, END: 10, RATE: 11, JAT: 12, JTO: 13 };
  const playerCtl = new SharedArrayBuffer(8 * 16), pc = new Float64Array(playerCtl);
  pc[PLC.SPEED] = 1; pc[PLC.VOL] = 1; pc[PLC.RATE] = 48000;
  let playerSh = null; // { ctl, L, R, D } or null
  // the player song's instruments (Demucs; the model is the user's own file, kept in modelDir)
  // (the split songs are kept next to it in stems/, so a song comes back in seconds)
  const stems = stemsEngine({ dir: opts.modelDir || (FAKE ? path.join(recDir, '..', 'models') : path.join(process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local'), 'Vitrium', 'models')) });
  const playerState = () => ({ loaded: !!playerSh, pos: pc[PLC.POS], play: pc[PLC.PLAY], len: pc[PLC.LEN], end: pc[PLC.END], rate: pc[PLC.RATE], loop: pc[PLC.LOOP], a: pc[PLC.A], b: pc[PLC.B], jat: pc[PLC.JAT] });
  // own amp capture (reamp): the capture signal, the recording and their controls, read by the audio thread (see LiveChain.reamp)
  let reampSh = null; // { ctl, x, y, rate } or null
  const reampView = () => ({ I: new Int32Array(reampSh.ctl, 0, 8), F: new Float32Array(reampSh.ctl, 32, 8) });
  const reampState = () => {
    if (!reampSh) return { loaded: false, state: 0 };
    const { I, F } = reampView(), o = { loaded: true, state: I[0], pos: I[1], len: I[2], signal: I[7], peakIn: F[1], peakOut: F[2], clips: I[6], rate: reampSh.rate, running: !!S };
    F[1] = 0; F[2] = 0; I[6] = 0; // peaks since the last look
    return o;
  };
  let bridge = null; // the VST3 plugin bridge (plugin_bridge.mjs), Windows only
  // the plugin bundle shipped with the app (resources/vst) or built here (vst/build.cmd), and where it goes for this user:
  // %LOCALAPPDATA%\Programs\Common\VST3, a folder VST3 hosts scan (FOLDERID_UserProgramFilesCommon); no admin rights needed
  const vstSrc = () => [process.resourcesPath && path.join(process.resourcesPath, 'vst', 'Vitrium.vst3'), path.resolve(here, '..', 'vst', 'Vitrium.vst3'),
    path.resolve(here, '..', 'vst', 'build', 'VST3', 'Release', 'Vitrium.vst3')].find((p) => p && fs.existsSync(path.join(p, 'Contents', 'x86_64-win', 'Vitrium.vst3'))) || null;
  const vstDir = () => (opts.vstDir || process.env.VITRIUM_VST_DIR || (process.env.LOCALAPPDATA ? path.join(process.env.LOCALAPPDATA, 'Programs', 'Common', 'VST3') : null));
  const vstState = () => {
    const src = vstSrc(), dir = vstDir(), dst = dir && path.join(dir, 'Vitrium.vst3'), bin = (b) => path.join(b, 'Contents', 'x86_64-win', 'Vitrium.vst3');
    let installed = false, current = false;
    try { installed = !!dst && fs.existsSync(bin(dst)); current = installed && !!src && fs.readFileSync(bin(src)).equals(fs.readFileSync(bin(dst))); } catch (e) { /* unreadable */ }
    return { available: !!src && process.platform === 'win32', installed, current, dir, plugins: bridge ? bridge.count() : 0, bridge: !!bridge };
  };
  let lastNam = null; // the NAM capture for amp 'nam': { architecture, config, weights: Float32Array, sampleRate, loudness, level }
  const meter = { amp: null, fx: null };
  // the recording studio (projects in Music\Vitrium\Studio); its mixer runs inside whichever audio path is on
  const studio = createStudio({ dir: path.join(recDir, 'Studio'), tabsDir: path.join(recDir, 'Taby'), log, emit: (t, d) => emit(t, d), stream: () => S, lang: () => uiLang,
    toWorker: (m) => { if (S && S.direct) { try { S.direct.postMessage(m); } catch (e) { /* ignore */ } } }, reveal: (p) => reveal(p),
    // re-amping: the chain as the page has set it now (the same worklet source, settings, cab IRs and NAM capture)
    chainState: () => ({ src: extractWorkletSource(fs.readFileSync(HTML_PATH, 'utf8')), params: lastParams, ir: lastIR, nam: lastNam }) });

  function stopStream(reason, silent) {
    if (!S) return;
    if (reampSh) { const { I } = reampView(); if (I[0] === 1) I[0] = 4; }
    studio.onStreamStop();
    if (rec) stopRecording();
    const s = S; S = null;
    try { s.rt.stop(); } catch (e) { /* ignore */ }
    try { s.rt.closeStream(); } catch (e) { /* ignore */ }
    if (silent) return;
    emit('status', { running: false, reason: reason || '' });
    log('Sound stopped.' + (reason ? ' ' + reason : ''));
  }

  function startStream(cfg, attempt = 0) {
    stopStream(null, attempt > 0);
    let apis = listApis(!apiCache);
    let api = null;
    const pick = () => {
      const usable = apis.filter((a) => a.devices.length);
      api = usable.find((a) => a.id === cfg.api) || usable.find((a) => a.id === 'direct') || usable.find((a) => a.id === 'asio') || usable[0];
    };
    pick();
    if (!api || !api.devices.length) { apis = listApis(true); pick(); }
    if (!api) throw new Error(M('noDevice'));
    const byId = (id, f) => api.devices.find((d) => String(d.id) === String(id) && f(d));
    const byName = (n, f) => (n ? api.devices.find((d) => d.name === n && f(d)) : null);
    const named = (n, id, f) => (n ? byName(n, f) : byId(id, f)); // a saved name that is gone must not pick a random device by number
    const hasIn = (d) => d.inputChannels > 0, hasOut = (d) => d.outputChannels > 0;
    let inDev, outDev;
    if (api.id === 'asio') { // ASIO: one driver does input and output
      inDev = outDev = named(cfg.inName, cfg.inId, () => true) || api.devices.find((d) => hasIn(d) && hasOut(d)) || api.devices[0];
    } else {
      inDev = named(cfg.inName, cfg.inId, hasIn) || (cfg.auto && cfg.inName ? null : byId(api.defIn, hasIn) || api.devices.find(hasIn));
      outDev = named(cfg.outName, cfg.outId, hasOut) || (cfg.auto && cfg.outName ? null : byId(api.defOut, hasOut) || api.devices.find(hasOut));
    }
    if (!inDev || !hasIn(inDev)) throw new Error(M(api.id === 'asio' ? 'asioNoIn' : 'noIn'));
    if (!outDev || !hasOut(outDev)) throw new Error(M(api.id === 'asio' ? 'asioNoOut' : 'noOut'));
    const inCh = Math.min(2, inDev.inputChannels), outCh = Math.min(2, outDev.outputChannels);
    let rate = pickRate(inDev, outDev);
    let frames = Math.round(Number(cfg.frames) || 0);
    if (api.id === 'asio' && frames === 0) frames = 0; // 0 = the size set in the driver's own panel
    else if (!(frames >= 16 && frames <= 4096)) frames = api.id === 'wasapi' ? 480 : 128;
    // WASAPI (shared mode) runs in 10 ms periods anyway; smaller blocks only arrive in bursts
    if (api.id === 'direct') return startDirect(cfg, api, inDev, outDev, attempt);
    if (api.id === 'wasapi') frames = Math.max(480, frames);
    const src = extractWorkletSource(fs.readFileSync(HTML_PATH, 'utf8'));

    const st = { cfg, attempt, api: api.id, apiName: api.name, inDev, outDev, inCh, outCh, written: 0, played: 0, drops: 0, tighten: 0,
      procSum: 0, procN: 0, procMax: 0, outPk: 0, winMin: Infinity, winT: performance.now(), backlog: 0, inputs: 0, t0: performance.now() };
    const onInput = (buf) => {
      if (S !== st) return;
      const t0 = performance.now();
      st.inputs++;
      if (buf.length !== st.inB.length) return;
      buf.copy(st.inB);
      if (!st.heard) { const f = st.inF; for (let i = 0; i < f.length; i++) if (f[i] !== 0) { st.heard = true; break; } }
      studio.mix.pre(st.inF, st.frames, inCh); // a tab played through the amp goes into the amp's input
      st.chain.process(st.inF, inCh, st.outF, outCh, st.frames);
      if (rec) rec.push(st.outF, st.frames, outCh);
      if (cap) cap.push(st.outF, st.frames, outCh);
      studio.mix.process(st.outF, st.frames, outCh, st.inF, inCh);
      st.chain.mixPlayer(st.outF, st.frames, outCh); // practice player: after the recording, so takes hold only the guitar
      st.chain.reamp(st.inF, inCh, st.outF, outCh, st.frames); // own amp capture: the capture signal replaces the output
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
    // RtAudio also reports harmless warnings here. If the stream really died, open it again: ASIO4ALL
    // resets the stream e.g. when it adjusts its buffer size or its settings change.
    const onError = (type, msg) => {
      log('Driver message:', msg);
      setTimeout(() => {
        if (S !== st || st.rt.isStreamRunning()) return;
        const n = performance.now() - st.t0 > 15000 ? 1 : st.attempt + 1; // a long healthy run starts the count again
        if (n > 3) { lost(M('driverStop', { err: msg })); return; }
        log(`The driver stopped the stream, opening the sound card again (${n}/3)…`);
        stopStream(null, true);
        setTimeout(() => {
          try { startStream({ ...st.cfg, frames: n >= 2 && st.api === 'asio' ? 0 : st.cfg.frames }, n); }
          catch (e) { lost(e.message); }
        }, 250 * n);
      }, 100);
    };

    let rt;
    if (FAKE) {
      if (performance.now() < fakeCtl.downUntil) throw new Error(M('openFail', { api: api.name, err: 'test: device unavailable' }));
      rt = new FakeRt(rate, frames || 128, inCh, outCh, onInput, onPlayed); rt.ctl = fakeCtl;
      rt.silent = fakeCtl.silent;
      frames = frames || 128;
    } else {
      const { RtAudioFormat, RtAudioStreamFlags } = audify;
      rt = rtFor(api.id);
      if (rt.isStreamOpen()) { try { rt.closeStream(); } catch (e) { /* ignore */ } }
      const flags = RtAudioStreamFlags.RTAUDIO_MINIMIZE_LATENCY | RtAudioStreamFlags.RTAUDIO_SCHEDULE_REALTIME;
      try {
        frames = rt.openStream({ deviceId: outDev.id, nChannels: outCh, firstChannel: 0 }, { deviceId: inDev.id, nChannels: inCh, firstChannel: 0 },
          RtAudioFormat.RTAUDIO_FLOAT32, rate, frames, 'Vitrium', onInput, onPlayed, flags, onError);
      } catch (e) { apiCache = null; throw new Error(M('openFail', { api: api.name, err: e.message })); }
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
    if (lastNam) st.chain.setNam(lastNam);
    if (playerSh) st.chain.setPlayer(playerSh);
    if (reampSh) st.chain.setReamp(reampSh);
    st.inF = new Float32Array(frames * inCh); st.inB = Buffer.from(st.inF.buffer);
    st.outF = new Float32Array(frames * outCh); st.outB = Buffer.from(st.outF.buffer);
    const lat = rt.getStreamLatency() || 0;
    // ASIO reports the driver's input+output latency; WASAPI shared mode reports nothing (10 ms periods each way)
    st.latencyMs = (api.id === 'wasapi' ? 20 + 1000 * frames / rate : 1000 * lat / rate) + 1000 * frames / rate;
    st.latencyExact = api.id === 'asio' && lat > 0;
    st.lastInputs = 0; st.lastInputT = performance.now();
    S = st;
    studio.onStreamStart();
    try { rt.start(); } catch (e) { S = null; try { rt.closeStream(); } catch (e2) { /* ignore */ } throw new Error(M('startFail', { api: api.name, err: e.message })); }
    const info = streamInfo();
    emit('status', { running: true, info });
    log(`Sound running: ${api.name} • ${inDev.name}${outDev !== inDev ? ' → ' + outDev.name : ''} • ${rate} Hz • buffer ${frames} (${(1000 * frames / rate).toFixed(1)} ms) • latency ~${Math.round(st.latencyMs)} ms`);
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
    else meter.fx = o ? { pkL: Math.max(o.pkL, m.pkL), pkR: Math.max(o.pkR, m.pkR), lim: o.lim || m.lim, sgr: Math.max(o.sgr || 0, m.sgr || 0), loop: m.loop } : { pkL: m.pkL, pkR: m.pkR, lim: m.lim, sgr: m.sgr || 0, loop: m.loop };
  }
  every(33, () => {
    if (!meter.amp && !meter.fx) return;
    emit('meter', meter);
    meter.amp = null; meter.fx = null;
  });
  every(500, () => {
    if (!S) return;
    // watchdog: no input from the sound card for 3 s (unplugged, taken by another program…)
    if (S.inputs !== S.lastInputs) { S.lastInputs = S.inputs; S.lastInputT = performance.now(); }
    else if (performance.now() - (S.lastInputT || 0) > 3000) { lost(M('noInput')); return; }
    if (!S.heard && !S.warned && performance.now() - S.t0 > 3000) { S.warned = true; emit('warn', { msg: M(S.api === 'asio' ? 'silentAsio' : 'silentIn') }); log('The input delivers pure silence.'); }
    if (S.direct) {
      const d = S.dstats || {};
      emit('stats', { cpu: d.cpu || 0, maxMs: d.maxMs || 0, periodMs: d.periodMs || 0, depth: 0, drops: d.over || 0, tighten: 0, xruns: d.under || 0,
        outPk: d.outPk || 0, inputs: S.inputs, outputs: d.outputs, latencyMs: S.latencyMs, fifoMs: d.fifoMs, ppm: d.ppm, target: d.target, reopened: d.reopened });
      return;
    }
    const period = 1000 * S.frames / S.rate;
    // device callbacks that found no data = underruns (approximate: a few "played" notes may still be on the way)
    let calls = 0; try { calls = Math.round(S.rt.streamTime * S.rate / S.frames); } catch (e) { /* ignore */ }
    emit('stats', { cpu: S.procN ? 100 * S.procSum / S.procN / period : 0, maxMs: S.procMax, periodMs: period, depth: S.written - S.played,
      drops: S.drops, tighten: S.tighten, xruns: Math.max(0, calls - S.played - S.drops - S.tighten - 2), outPk: S.outPk, inputs: S.inputs, latencyMs: S.latencyMs });
    S.procSum = 0; S.procN = 0; S.procMax = 0; S.outPk = 0;
  });

  function micVolume(name) {
    if (!name) return null;
    if (FAKE) { // tests: a pretend Windows level for the test sound card (it scales the test input)
      const cl = (v) => Math.max(-20, Math.min(30, v));
      return { range: () => ({ min: -20, max: 30 }), getDb: () => fakeCtl.micDb || 0, setDb: (db) => (fakeCtl.micDb = cl(db)), getMute: () => false, close() {} };
    }
    try { const d = W.listDevices(false).find((x) => x.flow === 'in' && x.name === name); return d ? W.endpointVolume(d.id) : null; } catch (e) { return null; }
  }

  // ---------------- Vitrium Direct: the audio runs in its own thread (direct_worker.mjs) ----------------
  let directExit = Promise.resolve(); // the previous worker must let go of the sound cards before a new one opens them
  let directPending = null;
  function directError(m, inDev, outDev) {
    const dev = m.which === 'out' ? outDev.name : inDev.name;
    if (m.hr === E_IN_USE) return M('exclBusy', { dev });
    if (m.hr === E_EXCL_DENIED) return M('exclDenied', { dev });
    if (m.hr === E_FORMAT) return M('exclFormat', { dev });
    if (m.hr === E_INVALIDATED || m.hr === E_NOTFOUND) return M('unplugged', { dev });
    if (m.msg === 'timeout') return M('noInput');
    return M(m.stage === 'run' ? 'driverStop' : 'openFail', { api: 'Vitrium Direct', err: m.msg });
  }
  async function startDirect(cfg, api, inDev, outDev, attempt) {
    if (directPending) { try { directPending.postMessage({ type: 'stop' }); } catch (e) { /* ignore */ } }
    await directExit;
    const src = extractWorkletSource(fs.readFileSync(HTML_PATH, 'utf8'));
    return new Promise((resolve, reject) => {
      const w = new Worker(new URL('./direct_worker.mjs', import.meta.url), { workerData: { koffiPath, inId: inDev.id, outId: outDev.id, frames: Number(cfg.frames) || 0, src, params: lastParams, recSab: ring.sab, studioCtl: studio.shared.ctlSab, studioTake: studio.shared.take.sab, studioMeter: studio.shared.meterSab, studioDi: studio.shared.di.sab, player: playerSh, reamp: reampSh } });
      directPending = w;
      let done; directExit = new Promise((r) => { done = r; });
      const st = { cfg, attempt, api: 'direct', apiName: api.name, inDev, outDev, inCh: 2, outCh: 2, direct: w, inputs: 0, heard: false, warned: false,
        t0: performance.now(), lastInputs: 0, lastInputT: performance.now(), tunerBuf: new Float32Array(32768), dstats: null, ready: false };
      st.rt = { stop() { try { w.postMessage({ type: 'stop' }); } catch (e) { /* ignore */ } }, closeStream() { setTimeout(() => w.terminate(), 2000); }, isStreamRunning: () => true };
      st.chain = {
        setParams: (p) => w.postMessage({ type: 'params', params: p }),
        setSimIR: (f) => w.postMessage({ type: 'sim', f }),
        setUserIR: (f) => w.postMessage({ type: 'user', f }),
        setNam: (model) => w.postMessage({ type: 'nam', model }),
        setPlayer: (sh) => w.postMessage({ type: 'player', sh }),
        setReamp: (sh) => w.postMessage({ type: 'reamp', sh }),
        tunerSamples: (out) => { out.set(st.tunerBuf.subarray(st.tunerBuf.length - out.length)); try { w.postMessage({ type: 'tuner' }); } catch (e) { /* ignore */ } return out; },
      };
      w.on('message', (m) => {
        if (m.type === 'meter') { if (S === st) onMeterMsg(m.src, m.m); }
        else if (m.type === 'stats') { st.dstats = m; st.inputs = m.inputs; st.heard = m.heard; if (m.latencyMs) st.latencyMs = m.latencyMs; }
        else if (m.type === 'tuner') st.tunerBuf.set(new Float32Array(m.f));
        else if (m.type === 'ready') {
          if (directPending !== w) { w.postMessage({ type: 'stop' }); return; }
          directPending = null;
          Object.assign(st, { ready: true, rate: m.info.rate, frames: m.info.inFrames, latencyMs: m.info.latencyMs, latencyExact: false });
          for (const kind of ['sim', 'user']) { const ir = lastIR[kind]; if (ir && ir.rate === st.rate) st.chain[kind === 'sim' ? 'setSimIR' : 'setUserIR'](ir.f); }
          if (lastNam) st.chain.setNam(lastNam);
          S = st;
          studio.onStreamStart();
          const info = streamInfo();
          emit('status', { running: true, info });
          log(`Sound running: Vitrium Direct (exclusive) • ${inDev.name} → ${outDev.name} • ${st.rate} Hz • blocks ${m.info.inFrames}/${m.info.outFrames} (${(1000 * m.info.inFrames / st.rate).toFixed(1)} ms) • ${m.info.inFmt}/${m.info.outFmt} • latency ~${Math.round(st.latencyMs)} ms`);
          resolve(info);
        } else if (m.type === 'error') {
          const msg = directError(m, inDev, outDev);
          if (!st.ready) { if (directPending === w) directPending = null; reject(new Error(msg)); }
          else if (S === st) lost(msg);
        }
      });
      w.on('error', (e) => { log('Vitrium Direct thread error:', e.message); if (!st.ready) { if (directPending === w) directPending = null; reject(e); } else if (S === st) lost(M('driverStop', { err: e.message })); });
      w.on('exit', () => { done(); if (!st.ready && directPending === w) { directPending = null; reject(new Error(M('openFail', { api: 'Vitrium Direct', err: 'thread ended' }))); } });
    });
  }

  // ---------------- recording (WAV in Music\Vitrium) ----------------
  const recInfo = () => (rec ? { on: true, file: rec.file, name: path.basename(rec.file), seconds: rec.seconds, dir: recDir } : { on: false, dir: recDir });
  function drainRing() { // Vitrium Direct: take what the audio thread wrote
    drainRecRing(ring, rec || cap ? (buf, n) => { if (rec) rec.push(buf, n, 2); if (cap) cap.push(buf, n, 2); } : null);
  }
  // tone match: keep `secs` seconds of what the player hears (mono) and hand them to the page
  function startCapture(secs) {
    const rate = S.rate, total = Math.round(rate * secs), buf = new Float32Array(total);
    let n = 0, finish;
    const done = new Promise((r) => { finish = r; });
    cap = { rate, done, finish: () => finish(),
      push(f, frames, ch) { for (let i = 0; i < frames && n < total; i++) { let s = 0; for (let c = 0; c < ch; c++) s += f[i * ch + c]; buf[n++] = s / ch; } if (n >= total) finish(); },
      result: () => buf.subarray(0, n) };
    if (S.direct && !rec) { Atomics.store(ring.ctl, 0, 0); Atomics.store(ring.ctl, 1, 0); Atomics.store(ring.ctl, 3, 0); Atomics.store(ring.ctl, 2, 1); }
    return cap;
  }
  function endCapture() { if (!rec) Atomics.store(ring.ctl, 2, 0); drainRing(); cap = null; }
  function startRecording() {
    if (!S) throw new Error(M('recNoSound'));
    if (rec) return recInfo();
    fs.mkdirSync(recDir, { recursive: true });
    const d = new Date(), z = (x) => String(x).padStart(2, '0');
    let file = path.join(recDir, `Vitrium ${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())} ${z(d.getHours())}-${z(d.getMinutes())}-${z(d.getSeconds())}.wav`);
    for (let i = 2; fs.existsSync(file); i++) file = file.replace(/( \(\d+\))?\.wav$/, ` (${i}).wav`);
    rec = new WavRecorder(file, S.rate);
    Atomics.store(ring.ctl, 0, 0); Atomics.store(ring.ctl, 1, 0); Atomics.store(ring.ctl, 3, 0);
    Atomics.store(ring.ctl, 2, S.direct ? 1 : 0);
    log('Recording to', file);
    emit('rec', recInfo());
    return recInfo();
  }
  async function stopRecording(errMsg) {
    if (!rec) return recInfo();
    const r = rec;
    Atomics.store(ring.ctl, 2, 0);
    drainRing();
    rec = null;
    const done = { on: false, file: r.file, name: path.basename(r.file), seconds: r.seconds, dir: recDir, peak: r.peak };
    try { await r.close(); } catch (e) { errMsg = errMsg || M('recFail', { err: e.message }); }
    if (r.frames === 0) done.file = null;
    if (errMsg) done.error = errMsg;
    log(`Recording saved: ${r.file} (${r.seconds.toFixed(1)} s)`);
    emit('rec', done);
    return done;
  }
  every(50, () => { if ((rec || cap) && S && S.direct) drainRing(); });
  every(50, () => studio.tick());
  let recEmitT = 0;
  every(250, () => {
    if (!rec) return;
    rec.flush();
    if (rec.error) { stopRecording(M('recFail', { err: rec.error.message })); return; }
    if (rec.seconds > 3 * 3600) { stopRecording(); return; } // 3 hours = about 3 GB
    if (performance.now() - recEmitT > 450) { recEmitT = performance.now(); emit('rec', recInfo()); }
  });
  function reveal(p) {
    const full = path.resolve(p || recDir);
    if (!full.startsWith(path.resolve(recDir))) return false; // only our recordings folder
    if (!fs.existsSync(full)) fs.mkdirSync(recDir, { recursive: true });
    if (opts.reveal) { opts.reveal(full); return true; }
    if (process.platform === 'win32') { exec(full.endsWith('.wav') ? `explorer /select,"${full}"` : `explorer "${full}"`); return true; }
    return false;
  }

  // ---------------- lost sound card: try again until it works (sleep, unplugged USB, driver reset) ----------------
  function lost(reason) {
    stopStream(null, true);
    emit('status', { running: false, reason, retrying: !!want });
    log('Sound stopped.', reason, want ? '– trying to open the sound card again…' : '');
    if (want) scheduleRetry(1500);
  }
  function scheduleRetry(ms) { clearTimeout(retryT); retryT = setTimeout(retry, ms); }
  async function retry() {
    retryT = 0;
    if (!want || S) return;
    retryN++;
    try { listApis(true, [want.api]); await startStream({ ...want, auto: true }, 1); retryN = 0; log('The sound card is back.'); }
    catch (e) { if (retryN === 1) log('Not yet:', e.message); if (want && !S) scheduleRetry(retryN < 15 ? 2000 : 5000); }
  }
  // after waking up from sleep: do not wait for the watchdog
  function recover() {
    if (!want) return;
    if (!S) { scheduleRetry(300); return; }
    if (performance.now() - (S.lastInputT || 0) > 800) lost(M('noInput'));
  }
  // new or removed devices show up in the page without restarting (WASAPI only: cheap; ASIO is one fixed driver)
  let devSig = '';
  const sig = (apis) => apis.map((a) => a.id + ':' + a.devices.map((d) => d.name + '/' + d.inputChannels + '/' + d.outputChannels).join('|')).join(';');
  every(2000, () => {
    if (S || !clients.size) return;
    // the first look after the sound stopped compares with the list the page already has (a device plugged in while
    // the sound ran, or right after it stopped, would otherwise become the starting point and never show up)
    if (!devSig && apiCache) devSig = sig(apiCache);
    const apis = listApis(true, ['wasapi', 'direct']);
    const s = sig(apis);
    if (devSig && s !== devSig) { log('Sound devices changed.'); emit('devices', { apis }); if (want && !S) scheduleRetry(200); }
    devSig = s;
  });

  // ---------------- HTTP: page, events (SSE) and commands ----------------
  const clients = new Set();
  let port = 0;
  let noClientSince = performance.now();
  function emit(type, data) {
    const s = `event: ${type}\ndata: ${JSON.stringify(data)}\n\n`;
    for (const c of clients) c.write(s);
  }
  every(15000, () => { for (const c of clients) c.write(': ping\n\n'); });
  every(2000, () => { // nobody is looking at the page any more -> stop the sound
    if (clients.size) { noClientSince = performance.now(); return; }
    if ((S || want) && performance.now() - noClientSince > 20000) { setWant(null); clearTimeout(retryT); stopStream(M('closed')); }
  });

  const hostOk = (req) => req.headers.host === `127.0.0.1:${port}` || req.headers.host === `localhost:${port}`;
  const originOk = (req) => !req.headers.origin || req.headers.origin === `http://127.0.0.1:${port}` || req.headers.origin === `http://localhost:${port}`;
  const json = (res, o, code = 200) => { res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(o)); };
  const readBody = (req, limit) => new Promise((resolve, reject) => {
    const parts = []; let n = 0;
    req.on('data', (c) => { n += c.length; if (n > limit) { reject(new Error(M('tooBig'))); req.destroy(); } else parts.push(c); });
    req.on('end', () => resolve(Buffer.concat(parts)));
    req.on('error', reject);
  });
  const tunBuf = new Float32Array(4096), tunLong = new Float32Array(32768);
  const updCfg = () => { const up = opts.update || {}; return { api: up.api || 'https://api.github.com', dir: up.dir || null, shell: up.shell || '0.0.0', current: up.current || '0.0.0', pubPem: up.pubPem || null, canRunInstaller: !!up.runInstaller }; };
  let pendingSetup = null; // the checked installer, run only by "Restart and install"

  async function handle(req, res) {
    if (!hostOk(req)) { res.writeHead(403); res.end(); return; } // blocks DNS-rebinding tricks
    const u = new URL(req.url, `http://127.0.0.1:${port}`);
    if (req.method === 'GET') {
      if (u.pathname === '/') {
        if (!u.searchParams.has('live')) { res.writeHead(302, { Location: '/?live' }); res.end(); return; }
        let html;
        try { html = fs.readFileSync(HTML_PATH); } catch (e) { res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' }); res.end(M('noHtml')); return; }
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
        res.end(html);
        return;
      }
      if (u.pathname === '/favicon.ico') { res.writeHead(204); res.end(); return; }
      if (u.pathname === '/api/ping') { json(res, { app: 'Vitrium Live', version: VERSION }); return; }
      if (u.pathname === '/api/latest') { // "Check for updates" (only when the player clicks it): the newest GitHub release
        const repo = String(u.searchParams.get('repo') || '');
        if (!/^[\w.-]+\/[\w.-]+$/.test(repo)) { json(res, { ok: false, error: 'repo' }); return; }
        // tests: never online, unless a test gives its own local "GitHub" (update.api)
        if (FAKE && !(opts.update && opts.update.api)) { const f = fakeCtl.latest; json(res, f ? { ok: true, ...f } : { ok: false, error: 'none' }); return; }
        try { json(res, await latestRelease(updCfg(), repo)); } catch (e) { json(res, { ok: false, error: 'offline' }); }
        return;
      }
      if (u.pathname === '/api/miclevel') { // Windows' level of an input device (by its name)
        const v = (W || FAKE) && micVolume(u.searchParams.get('name'));
        if (!v) { json(res, { ok: false }); return; }
        try { const r = v.range(); json(res, { ok: true, db: v.getDb(), min: r.min, max: r.max, muted: v.getMute() }); } finally { v.close(); }
        return;
      }
      if (u.pathname === '/api/devices') { json(res, { apis: listApis(!S && u.searchParams.has('refresh')), running: !!S }); return; }
      if (u.pathname === '/api/events') {
        res.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-store', Connection: 'keep-alive' });
        res.write('retry: 1000\n\n');
        clients.add(res);
        req.on('close', () => { clients.delete(res); if (!clients.size) noClientSince = performance.now(); });
        res.write(`event: hello\ndata: ${JSON.stringify({ app: 'Vitrium Live', version: VERSION, fake: FAKE, running: !!S, retrying: !!want && !S, info: streamInfo(), apis: listApis(false), rec: recInfo() })}\n\n`);
        return;
      }
      if (u.pathname === '/api/studio/peaks') { // waveform of one take: loudness per 1/200 s (bytes)
        const p = studio.peaks(String(u.searchParams.get('file') || ''));
        if (!p) { res.writeHead(404); res.end(); return; }
        res.writeHead(200, { 'Content-Type': 'application/octet-stream', 'Cache-Control': 'no-store' });
        res.end(p);
        return;
      }
      if (u.pathname === '/api/player/state') { json(res, playerState()); return; }
      if (u.pathname === '/api/stems/state') { json(res, stems.state(playerSh)); return; }
      if (u.pathname === '/api/reamp/state') { json(res, reampState()); return; }
      if (u.pathname === '/api/vst') { json(res, vstState()); return; }
      if (u.pathname === '/api/reamp/take') { // the recording of the amp (raw mono float32, same index as the signal)
        if (!reampSh) { res.writeHead(404); res.end(); return; }
        const { I } = reampView(), n = Math.min(I[1], I[2]);
        res.writeHead(200, { 'Content-Type': 'application/octet-stream', 'Cache-Control': 'no-store', 'x-rate': String(reampSh.rate) });
        res.end(Buffer.from(reampSh.y, 0, 4 * n));
        return;
      }
      if (u.pathname === '/api/tuner') {
        if (!S) { res.writeHead(204); res.end(); return; }
        const tb = u.searchParams.get('n') === '32768' ? tunLong : tunBuf; // ?n=32768: all strings at once
        S.chain.tunerSamples(tb);
        res.writeHead(200, { 'Content-Type': 'application/octet-stream', 'Cache-Control': 'no-store' });
        res.end(Buffer.from(tb.buffer));
        return;
      }
    } else if (req.method === 'POST') {
      // only the Vitrium page itself may send commands (custom header = no cross-site form posts)
      if (!originOk(req) || req.headers['x-vitrium'] !== '1') { res.writeHead(403); res.end(); return; }
      let body;
      try { body = await readBody(req, u.pathname === '/api/studio/import' || u.pathname === '/api/player/load' || u.pathname === '/api/reamp/load' || u.pathname === '/api/stems/model' ? 512 << 20 : 16 << 20); } catch (e) { json(res, { ok: false, error: e.message }, 413); return; }
      try {
        if (u.pathname === '/api/start') {
          const cfg = JSON.parse(body.toString('utf8') || '{}');
          clearTimeout(retryT); retryN = 0;
          const info = await startStream(cfg);
          setWant({ api: info.api, inId: info.inId, outId: info.outId, inName: info.inName, outName: info.outName, frames: cfg.frames });
          json(res, { ok: true, ...info }); return;
        }
        if (FAKE && u.pathname === '/api/fake') { // tests: make the test sound card fail, add a device, go silent
          const c = JSON.parse(body.toString('utf8') || '{}');
          if (c.down) { fakeCtl.downUntil = performance.now() + c.down; if (S) S.rt.dead = true; }
          if ('extra' in c) fakeCtl.extra = !!c.extra;
          if ('rates' in c) { fakeCtl.rates = Array.isArray(c.rates) ? c.rates.map(Number) : null; apiCache = null; } // a card with only these rates
          if ('latest' in c) fakeCtl.latest = c.latest; // tests: the "newest GitHub release"
          if ('silent' in c) { fakeCtl.silent = !!c.silent; if (S && S.rt) S.rt.silent = fakeCtl.silent; }
          if ('noiseDb' in c) fakeCtl.noiseDb = c.noiseDb === null ? undefined : Number(c.noiseDb);
          if ('loop' in c) fakeCtl.loop = c.loop || null; // { delay }: the output comes back through a fake amp
          if ('micDb' in c) fakeCtl.micDb = Number(c.micDb) || 0; // another program changes the "Windows level"
          json(res, { ok: true }); return;
        }
        if (u.pathname === '/api/stop') { setWant(null); clearTimeout(retryT); stopStream(); json(res, { ok: true }); return; }
        if (u.pathname === '/api/miclevel') {
          const c = JSON.parse(body.toString('utf8') || '{}');
          const v = (W || FAKE) && Number.isFinite(c.db) && micVolume(c.name);
          if (!v) { json(res, { ok: false }); return; }
          try { const r = v.range(); const db = v.setDb(c.db); log(`Windows level of "${c.name}" set to ${db.toFixed(1)} dB`); json(res, { ok: true, db, min: r.min, max: r.max }); } finally { v.close(); }
          return;
        }
        if (u.pathname === '/api/capture') { // tone match: answers with raw mono float32 samples (header x-rate)
          const c = JSON.parse(body.toString('utf8') || '{}');
          if (!S) { json(res, { ok: false, error: M('recNoSound') }); return; }
          if (cap) { json(res, { ok: false, error: 'busy' }); return; }
          const secs = Math.max(1, Math.min(30, Number(c.secs) || 10)), k = startCapture(secs);
          const t = setTimeout(k.finish, (secs + 4) * 1000); // the sound stopped: send what there is
          await k.done; clearTimeout(t);
          if (S && S.direct) drainRing();
          const data = Float32Array.from(k.result()); endCapture();
          res.writeHead(200, { 'Content-Type': 'application/octet-stream', 'Cache-Control': 'no-store', 'X-Rate': String(k.rate) });
          res.end(Buffer.from(data.buffer)); return;
        }
        if (u.pathname === '/api/update') { // "Install update" (only on the player's click): new page + engine files, used after a restart
          const c = JSON.parse(body.toString('utf8') || '{}'), repo = String(c.repo || '');
          if (!/^[\w.-]+\/[\w.-]+$/.test(repo)) { json(res, { ok: false, error: 'repo' }); return; }
          const prog = (got, total) => emit('update', { got, total });
          try {
            if (c.full) { // the whole program: download + check the installer, run it on "Restart"
              const r = await downloadSetup(updCfg(), repo, log, prog);
              pendingSetup = r.ok ? r.file : null;
              json(res, r.ok ? { ok: true, version: r.version, full: true } : r);
            } else json(res, await installUpdate(updCfg(), repo, log, prog));
          } catch (e) { json(res, { ok: false, error: 'offline' }); }
          return;
        }
        if (u.pathname === '/api/restart') { // after an update: start Vitrium again, or install the downloaded program (desktop app)
          const c = JSON.parse(body.toString('utf8') || '{}'), up = opts.update || {};
          const inst = !!(c.installer && pendingSetup && up.runInstaller), ok = inst || !!up.restart;
          json(res, { ok });
          if (ok) setTimeout(() => (inst ? up.runInstaller(pendingSetup) : up.restart()), 300);
          return;
        }
        if (u.pathname === '/api/record') { const c = JSON.parse(body.toString('utf8') || '{}'); json(res, { ok: true, ...(c.on ? startRecording() : await stopRecording()) }); return; }
        if (u.pathname === '/api/open') { // only donation / project pages and the Demucs model download, only https
          const c = JSON.parse(body.toString('utf8') || '{}');
          let ok = false;
          try {
            const t = new URL(String(c.url));
            ok = t.protocol === 'https:' && (t.hostname === 'dl.fbaipublicfiles.com' && t.pathname.startsWith('/demucs/') || /(^|\.)(ko-fi\.com|buymeacoffee\.com|paypal\.me|paypal\.com|github\.com|patreon\.com|revolut\.me|liberapay\.com)$/.test(t.hostname));
            if (ok) { if (opts.openExternal) opts.openExternal(t.href); else if (process.platform === 'win32') exec(`start "" "${t.href}"`); }
          } catch (e) { ok = false; }
          json(res, { ok }); return;
        }
        if (u.pathname === '/api/pdf') { // a tab as PDF (desktop app: printed by Electron; elsewhere the page prints it itself)
          const c = JSON.parse(body.toString('utf8') || '{}');
          if (!opts.pdf) { json(res, { ok: false, fallback: true }); return; }
          const name = String(c.name || 'Tab').replace(/[\/:*?"<>|\x00-\x1f]/g, '').trim().slice(0, 60) || 'Tab';
          const dir = studio.tabsDir(); fs.mkdirSync(dir, { recursive: true });
          const file = path.join(dir, name + '.pdf');
          await opts.pdf(String(c.html || ''), file);
          reveal(file);
          json(res, { ok: true, file, name: path.basename(file) });
          return;
        }
        if (u.pathname === '/api/reveal') { const c = JSON.parse(body.toString('utf8') || '{}'); json(res, { ok: reveal(c.file) }); return; }
        if (u.pathname === '/api/prefs') { const c = JSON.parse(body.toString('utf8') || '{}'); if ('keepAwake' in c) prefs.keepAwake = !!c.keepAwake; syncAwake(); json(res, { ok: true, prefs }); return; }
        if (u.pathname === '/api/lang') { const l = JSON.parse(body.toString('utf8') || '{}').lang; uiLang = ['sk', 'en', 'cs', 'de', 'es', 'pl', 'pt'].includes(l) ? l : 'en'; /* messages: Slovak or English (MSG); the code goes to language.txt */ if (opts.onLang) { try { opts.onLang(uiLang); } catch (e) { /* ignore */ } } json(res, { ok: true, lang: uiLang }); return; }
        if (u.pathname === '/api/studio') {
          const r = studio.command(JSON.parse(body.toString('utf8') || '{}'));
          if (r && typeof r.then === 'function') r.then((v) => json(res, { ok: true, ...v }), (e) => json(res, { ok: false, error: e.message })); // an MP3 export
          else json(res, { ok: true, ...r });
          return;
        }
        if (u.pathname === '/api/studio/import') { // audio decoded by the page: interleaved stereo float32
          const n = body.length >> 2, f = new Float32Array(n);
          Buffer.from(f.buffer).set(body.subarray(0, n * 4));
          for (let i = 0; i < n; i++) if (!Number.isFinite(f[i])) f[i] = 0;
          studio.importAudio(f, Number(u.searchParams.get('rate')) || 48000, u.searchParams.get('name') || '', Number(u.searchParams.get('track')) || 0);
          json(res, { ok: true, ...studio.command({ op: 'state' }) });
          return;
        }
        if (u.pathname === '/api/player/load') { // practice player: interleaved stereo float32 (or 16-bit, fmt=s16) decoded by the page; empty = no song
          const s16 = u.searchParams.get('fmt') === 's16', n = s16 ? body.length >> 2 : body.length >> 3, rate = Number(u.searchParams.get('rate')) || 48000;
          pc[PLC.PLAY] = 0;
          stems.drop();
          if (!n) playerSh = null;
          else {
            const sh = { ctl: playerCtl, L: new SharedArrayBuffer(4 * n), R: new SharedArrayBuffer(4 * n), D: new SharedArrayBuffer(4 * (n >> 2)) };
            let f;
            if (s16) { const q = new Int16Array(2 * n); Buffer.from(q.buffer).set(body.subarray(0, 4 * n)); f = new Float32Array(2 * n); for (let i = 0; i < 2 * n; i++) f[i] = q[i] / 32768; }
            else { f = new Float32Array(2 * n); Buffer.from(f.buffer).set(body.subarray(0, 8 * n)); }
            const L = new Float32Array(sh.L), R = new Float32Array(sh.R), D = new Float32Array(sh.D);
            for (let i = 0; i < n; i++) { const l = f[2 * i], r = f[2 * i + 1]; L[i] = Number.isFinite(l) ? l : 0; R[i] = Number.isFinite(r) ? r : 0; }
            for (let j = 0, i = 0; j < D.length; j++, i += 4) D[j] = 0.125 * (L[i] + L[i + 1] + L[i + 2] + L[i + 3] + R[i] + R[i + 1] + R[i + 2] + R[i + 3]); // as PracticePlayer.decimate
            pc[PLC.RATE] = rate; pc[PLC.POS] = 0; pc[PLC.LOOP] = 0; pc[PLC.A] = 0; pc[PLC.B] = 0; pc[PLC.SEEK]++;
            playerSh = sh;
            await stems.songLoaded(sh, body.subarray(0, s16 ? 4 * n : 8 * n), rate); // its fingerprint, before the page asks
          }
          if (S && S.chain.setPlayer) S.chain.setPlayer(playerSh);
          json(res, { ok: true, ...playerState() });
          return;
        }
        if (u.pathname === '/api/vst/install') { // copies the plugin into the user's VST3 folder (the DAW must not have it loaded)
          const src = vstSrc(), dir = vstDir();
          if (!src || !dir) { json(res, { ok: false, error: 'missing', ...vstState() }); return; }
          try {
            const dst = path.join(dir, 'Vitrium.vst3');
            fs.mkdirSync(dir, { recursive: true });
            fs.cpSync(src, dst, { recursive: true, force: true });
            log('VST3 plugin installed to ' + dst);
            json(res, { ok: true, ...vstState() });
          } catch (e) { json(res, { ok: false, error: e.code === 'EBUSY' || e.code === 'EPERM' ? 'busy' : e.message, ...vstState() }); }
          return;
        }
        if (u.pathname === '/api/reamp/load') { // own amp capture: the signal (mono float32 at the engine's rate); empty = done with it
          const n = body.length >> 2, rate = Number(u.searchParams.get('rate')) || 0, tail = Math.max(0, Math.min(10, Number(u.searchParams.get('tail')) || 1));
          if (reampSh) { reampView().I[0] = 0; }
          if (!n) { reampSh = null; if (S && S.chain.setReamp) S.chain.setReamp(null); json(res, { ok: true, ...reampState() }); return; }
          if (!S) { json(res, { ok: false, error: M('recNoSound') }); return; }
          if (rate !== S.rate) { json(res, { ok: false, error: 'rate', rate: S.rate }); return; }
          const len = n + Math.round(tail * rate), sh = { ctl: new SharedArrayBuffer(64), x: new SharedArrayBuffer(4 * n), y: new SharedArrayBuffer(4 * len), rate };
          const x = new Float32Array(sh.x); Buffer.from(sh.x).set(body.subarray(0, 4 * n));
          for (let i = 0; i < n; i++) if (!Number.isFinite(x[i])) x[i] = 0; else if (x[i] > 1) x[i] = 1; else if (x[i] < -1) x[i] = -1;
          const I = new Int32Array(sh.ctl, 0, 8), F = new Float32Array(sh.ctl, 32, 8);
          I[2] = len; I[7] = n; F[0] = 0.5;
          reampSh = sh;
          S.chain.setReamp(sh);
          log(`Amp capture: signal of ${(n / rate).toFixed(1)} s loaded`);
          json(res, { ok: true, ...reampState() });
          return;
        }
        if (u.pathname === '/api/reamp') { // { mode: 'check' | 'rec' | 'stop', ch, gain, a, b }
          const c = JSON.parse(body.toString('utf8') || '{}'), fin = (v) => typeof v === 'number' && Number.isFinite(v);
          if (!reampSh) { json(res, { ok: false, error: 'no signal' }); return; }
          const { I, F } = reampView();
          if (fin(c.gain)) F[0] = Math.max(0, Math.min(1, c.gain));
          if (fin(c.ch)) I[3] = Math.max(0, Math.min(1, Math.round(c.ch)));
          if (c.mode === 'check') {
            const a = fin(c.a) ? Math.max(0, Math.min(I[7] - 1, Math.round(c.a))) : 0, b = fin(c.b) ? Math.max(a + 1, Math.min(I[7], Math.round(c.b))) : I[7];
            I[0] = 0; I[4] = a; I[5] = b; I[1] = a; I[0] = 3;
          } else if (c.mode === 'rec') {
            if (!S) { json(res, { ok: false, error: M('recNoSound') }); return; }
            I[0] = 0; new Float32Array(reampSh.y).fill(0); I[1] = 0; I[6] = 0; F[1] = 0; F[2] = 0; I[0] = 1;
            log('Amp capture: recording');
          } else if (c.mode === 'stop') I[0] = 0;
          json(res, { ok: true, ...reampState() });
          return;
        }
        if (u.pathname === '/api/stems/model') { // the user's Demucs model file (htdemucs_6s .th), checked, then kept
          json(res, body.length ? await stems.setModel(body, u.searchParams.get('name') || '') : { ok: false, error: 'empty' }); return;
        }
        if (u.pathname.startsWith('/api/stems/')) { // run { name } (split the player's song), gains { gains: [per source] }, stop,
          // save { fmt, folder, name, names, mixName } -> Music\Vitrium\<folder>\<name>\, opened when done
          const c = JSON.parse(body.toString('utf8') || '{}'), op = u.pathname.slice(11);
          let r = { ok: false, error: 'op' };
          if (op === 'run') r = await stems.run(playerSh, pc[PLC.RATE], c.name);
          else if (op === 'gains') r = { ok: stems.gains(c.gains, playerSh) };
          else if (op === 'stop') { stems.stop(); r = { ok: true }; }
          else if (op === 'save') {
            const dir = path.join(recDir, stems.safeName(c.folder, 'Nastroje'), stems.safeName(c.name, 'Skladba'));
            r = await stems.save(playerSh, { dir, fmt: c.fmt, names: Array.isArray(c.names) ? c.names.map(String) : null, mixName: String(c.mixName || ''), title: String(c.name || '') });
            if (r.ok) { try { reveal(dir); } catch (e) { /* no folder window */ } }
          }
          json(res, { ...stems.state(playerSh), ...r }); return; // r last: its error wins
        }
        if (u.pathname === '/api/player') { // { play, pos (jump), speed, pitch, vol, loop, a, b, jto + jat (jump on reaching jat) }
          const c = JSON.parse(body.toString('utf8') || '{}'), fin = (v) => typeof v === 'number' && Number.isFinite(v);
          if (fin(c.speed)) pc[PLC.SPEED] = Math.max(0.25, Math.min(2, c.speed));
          if (fin(c.pitch)) pc[PLC.PITCH] = Math.max(-12, Math.min(12, c.pitch));
          if (fin(c.vol)) pc[PLC.VOL] = Math.max(0, Math.min(2, c.vol));
          if (fin(c.jto)) pc[PLC.JTO] = Math.max(0, c.jto); // the target first: the audio thread may look at JAT any time
          if (fin(c.jat)) pc[PLC.JAT] = Math.max(0, c.jat);
          if (fin(c.a)) pc[PLC.A] = Math.max(0, c.a);
          if (fin(c.b)) pc[PLC.B] = Math.max(0, c.b);
          if ('loop' in c) pc[PLC.LOOP] = c.loop ? 1 : 0;
          if (fin(c.pos)) { pc[PLC.POS] = Math.max(0, Math.min(pc[PLC.LEN], c.pos)); pc[PLC.SEEK]++; }
          if ('play' in c) pc[PLC.PLAY] = c.play && playerSh ? 1 : 0;
          json(res, { ok: true, ...playerState() });
          return;
        }
        if (u.pathname === '/api/params') {
          const p = JSON.parse(body.toString('utf8'));
          if (!p || typeof p !== 'object') throw new Error(M('badParams'));
          lastParams = p;
          if (S) S.chain.setParams(p);
          if (bridge) bridge.send({ type: 'params', params: p });
          json(res, { ok: true });
          return;
        }
        if (u.pathname === '/api/nam') { // a NAM capture, already checked by the page (NAM.parse); {} = none
          const j = JSON.parse(body.toString('utf8'));
          if (!j || typeof j !== 'object') throw new Error(M('badParams'));
          let model = null;
          if (j.architecture) {
            if (typeof j.architecture !== 'string' || !j.config || typeof j.config !== 'object' || !Array.isArray(j.weights)) throw new Error(M('badParams'));
            const w = Float32Array.from(j.weights, (v) => (Number.isFinite(v) ? v : 0));
            model = { architecture: j.architecture, config: j.config, weights: w, sampleRate: Number(j.sampleRate) || 48000,
              loudness: Number.isFinite(j.loudness) ? j.loudness : null, level: Number.isFinite(j.level) ? j.level : null };
          }
          lastNam = model;
          if (S) S.chain.setNam(model);
          if (bridge) bridge.send({ type: 'nam', model });
          json(res, { ok: true, weights: model ? model.weights.length : 0 });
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
          if (bridge) bridge.send({ type: 'ir', kind, ir: lastIR[kind] });
          json(res, { ok: true, len: n });
          return;
        }
      } catch (e) { json(res, { ok: false, error: e.message }); return; }
    }
    res.writeHead(404); res.end();
  }

  const ping = (p) => new Promise((resolve) => {
    const r = http.get({ host: '127.0.0.1', port: p, path: '/api/ping', timeout: 800, headers: { Host: `127.0.0.1:${p}` } }, (res) => {
      let s = ''; res.on('data', (c) => { s += c; }); res.on('end', () => { try { resolve(JSON.parse(s).app === 'Vitrium Live'); } catch (e) { resolve(false); } });
    });
    r.on('error', () => resolve(false)); r.on('timeout', () => { r.destroy(); resolve(false); });
  });

  const port0 = opts.port === undefined ? 8737 : Number(opts.port);
  return new Promise((resolve, reject) => {
    const close = () => { if (bridge) { try { bridge.close(); } catch (e) { /* ignore */ } bridge = null; } setWant(null); clearTimeout(retryT); if (rec) { const r = rec; rec = null; try { r.flush(); } catch (e) { /* ignore */ } r.close().catch(() => {}); } stopStream(); timers.forEach(clearInterval); for (const c of clients) { try { c.end(); } catch (e) { /* ignore */ } } server.close(); };
    const server = http.createServer((req, res) => { handle(req, res).catch((e) => { try { json(res, { ok: false, error: e.message }, 500); } catch (e2) { /* ignore */ } }); });
    let tries = port0 ? 10 : 0;
    server.on('error', async (e) => {
      if (e.code === 'EADDRINUSE' && tries > 0) {
        const p = server.__port;
        if (opts.reuseExisting && p === port0 && await ping(p)) { timers.forEach(clearInterval); resolve({ existing: true, port: p, url: `http://127.0.0.1:${p}/?live`, close() {} }); return; }
        tries--;
        server.__port = p + 1;
        server.listen(p + 1, '127.0.0.1');
        return;
      }
      timers.forEach(clearInterval);
      reject(e);
    });
    server.on('listening', () => {
      port = server.address().port;
      const origin = `http://127.0.0.1:${port}`;
      log(`version ${VERSION} running at ${origin}/?live${FAKE ? ' (test mode, no sound card)' : ''}`);
      if (!FAKE) {
        const apis = listApis(true);
        for (const a of apis) log(`  ${a.name}: ${a.devices.length ? a.devices.map((d) => d.name).join(', ') : 'no devices' + (a.error ? ' (' + a.error + ')' : '')}`);
        if (!apis.some((a) => a.id === 'asio' && a.devices.length)) log('  Tip: for the lowest latency install the free ASIO4ALL driver and start Vitrium again.');
      }
      // the DSP runs on this process's main thread: let Windows schedule it ahead of ordinary programs
      try { os.setPriority(process.pid, os.constants.priority.PRIORITY_HIGH); } catch (e) { /* not allowed: keep normal priority */ }
      // the VST3 plugin (vst/) finds Vitrium through shared memory and gets its sound from here
      if (koffi && koffiPath && opts.bridge !== false) {
        try {
          bridge = startBridge({ koffi, koffiPath, name: opts.bridgeName || (FAKE ? BRIDGE.NAME + 'Test' : BRIDGE.NAME), log,
            src: extractWorkletSource(fs.readFileSync(HTML_PATH, 'utf8')), state: () => ({ params: lastParams, ir: lastIR, nam: lastNam }) });
        } catch (e) { log('VST3 bridge is not available:', e.message); bridge = null; }
      }
      resolve({ port, origin, url: `${origin}/?live`, close, recover });
    });
    server.__port = port0;
    server.listen(port0, '127.0.0.1');
  });
}

// ---------------- command line: Vitrium Live.cmd ----------------
// keeps Windows (and the screen) awake while playing: a hidden PowerShell holds SetThreadExecutionState
let awakeProc = null;
function keepAwakeCli(on) {
  if (process.platform !== 'win32') return;
  if (on && !awakeProc) {
    const ps = 'Add-Type -Name P -Namespace W -MemberDefinition \'[DllImport("kernel32.dll")] public static extern uint SetThreadExecutionState(uint f);\'; ' +
      '[void][W.P]::SetThreadExecutionState(0x80000003); while ($true) { Start-Sleep -Seconds 30 }';
    try { awakeProc = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-WindowStyle', 'Hidden', '-Command', ps], { stdio: 'ignore', windowsHide: true }); awakeProc.on('exit', () => { awakeProc = null; }); }
    catch (e) { awakeProc = null; }
  } else if (!on && awakeProc) { try { awakeProc.kill(); } catch (e) { /* ignore */ } awakeProc = null; }
}
process.on('exit', () => keepAwakeCli(false));
async function runCli() {
  const argv = process.argv.slice(2);
  const flag = (n) => argv.includes('--' + n);
  const optVal = (n, d) => { const i = argv.indexOf('--' + n); return i >= 0 && argv[i + 1] !== undefined ? argv[i + 1] : d; };
  const fake = flag('fake-audio');
  let audify = null;
  if (!fake) {
    try { audify = createRequire(import.meta.url)('audify'); } catch (e) {
      console.error('The audify library is missing. Run "Vitrium Live.cmd" (it installs it) or run npm install in the live folder.');
      console.error(e.message);
      process.exit(1);
    }
  }
  const openBrowser = (url) => {
    if (flag('no-open')) return;
    const cmd = process.platform === 'win32' ? `start "" "${url}"` : process.platform === 'darwin' ? `open "${url}"` : `xdg-open "${url}"`;
    exec(cmd, (e) => { if (e) console.log('[Vitrium] Open in your browser:', url); });
  };
  let eng;
  try { eng = await startEngine({ port: Number(optVal('port', 8737)), fake, audify, reuseExisting: true, onActive: keepAwakeCli, recordDir: optVal('record-dir', undefined) }); } catch (e) {
    console.error('Could not start the server:', e.message);
    process.exit(1);
  }
  if (eng.existing) { console.log('[Vitrium] Vitrium Live is already running, opening it in the browser.'); openBrowser(eng.url); setTimeout(() => process.exit(0), 500); return; }
  console.log('[Vitrium] Keep this window open while you play. To quit, close it or press Ctrl+C.');
  process.on('SIGINT', () => { eng.close(); process.exit(0); });
  openBrowser(eng.url);
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) runCli();
