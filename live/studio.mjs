// ===================== Vitrium Studio – projects, tracks, takes (main thread of the engine) =====================
// A project is a folder in Music\Vitrium\Studio\<name>: projekt.json + takes\*.wav (24-bit stereo).
// Times in projekt.json are seconds, so a project opens at any sample rate; the audio is resampled when it
// is loaded into memory. Drum patterns and notes are kept in beats and follow the tempo.
// The audio thread (studio_mix.mjs) only gets a ready-made "song": clips in frames, gains, timed events.
import fs from 'fs';
import path from 'path';
import { C, EV, StudioMix, makeStudioShared, renderSong } from './studio_mix.mjs';
import { drainRecRing } from './recorder.mjs';
import { makeKit as synthKit, makePiano, makeFx, FX_LIST, KIT_NAMES } from './studio_sounds.mjs';
import { recInstrument, recKit } from './studio_rec.mjs';
const recKits = new Map();
const makeKit = (name, rate) => { // the synthesized kit + the recorded one when sounds/ has it
  const key = name + '@' + rate;
  if (!recKits.has(key)) { const k = synthKit(name, rate), rec = recKit(name, rate); recKits.set(key, rec ? { ...k, rec, recGain: 1.7 } : k); }
  return recKits.get(key);
};
import { INSTRUMENTS, SCALES, DRUM_LANES, Drums } from './studio_dsp.mjs';
import { tabStore, tabEvents, tabText, transcribe, cleanTab, blankTab, safeTabName } from './studio_tabs.mjs';
import { encodeFlacAsync } from './flac.mjs';
import { encodeMp3Async } from './lame_mp3.mjs';
import { renderReamp } from './studio_reamp.mjs';

const PROJ_FILE = 'projekt.json';
const PEAKS_PER_SEC = 200;
const MAX_TRACKS = 16;
const HISTORY = 80;
const KINDS = ['guitar', 'bass', 'voice', 'drums', 'keys', 'fx', 'audio'];
const ENGINE_KIND = { drums: 'drums', keys: 'keys' }; // everything else plays audio clips
const KIND_NAME = { guitar: ['Gitara', 'Guitar'], bass: ['Basa', 'Bass'], voice: ['Hlas', 'Vocals'], drums: ['Bicie', 'Drums'], keys: ['Klávesy', 'Keys'], fx: ['Efekty', 'Effects'], audio: ['Zvuk', 'Audio'] };
// the other page languages (cs, de, es, pl, pt): names of new tracks and of the first project
const KIND_NAME_X = {
  cs: { guitar: 'Kytara', bass: 'Baskytara', voice: 'Zpěv', drums: 'Bicí', keys: 'Klávesy', fx: 'Efekty', audio: 'Zvuk' },
  de: { guitar: 'Gitarre', bass: 'Bass', voice: 'Gesang', drums: 'Schlagzeug', keys: 'Keyboard', fx: 'Effekte', audio: 'Audio' },
  es: { guitar: 'Guitarra', bass: 'Bajo', voice: 'Voz', drums: 'Batería', keys: 'Teclados', fx: 'Efectos', audio: 'Audio' },
  pl: { guitar: 'Gitara', bass: 'Bas', voice: 'Wokal', drums: 'Perkusja', keys: 'Klawisze', fx: 'Efekty', audio: 'Audio' },
  pt: { guitar: 'Guitarra', bass: 'Baixo', voice: 'Voz', drums: 'Bateria', keys: 'Teclados', fx: 'Efeitos', audio: 'Áudio' } };
const FIRST_PROJ_X = { cs: 'Můj první projekt', de: 'Mein erstes Projekt', es: 'Mi primer proyecto', pl: 'Mój pierwszy projekt', pt: 'O meu primeiro projeto' };
const DLY_DIV = { '1/4': 1, '1/8': 0.5, '1/8d': 0.75, '1/16': 0.25, '1/4t': 2 / 3, '1/2': 2 };
const KEYS = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];

// ---------------- WAV files ----------------
export function writeWav(file, d, rate) { // d: interleaved stereo Float32Array -> 24-bit PCM
  const frames = d.length >> 1, data = frames * 6, b = Buffer.allocUnsafe(44 + data);
  b.write('RIFF', 0); b.writeUInt32LE(36 + data, 4); b.write('WAVE', 8);
  b.write('fmt ', 12); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(2, 22);
  b.writeUInt32LE(rate, 24); b.writeUInt32LE(rate * 6, 28); b.writeUInt16LE(6, 32); b.writeUInt16LE(24, 34);
  b.write('data', 36); b.writeUInt32LE(data, 40);
  for (let i = 0, o = 44; i < d.length; i++, o += 3) {
    let v = d[i];
    v = v >= 1 ? 8388607 : v <= -1 ? -8388608 : Math.round(v * 8388607);
    b[o] = v & 255; b[o + 1] = (v >> 8) & 255; b[o + 2] = (v >> 16) & 255;
  }
  fs.writeFileSync(file, b);
}
export function readWav(file) { // PCM 16/24/32 or float 32, mono or more channels -> { rate, d: stereo Float32Array }
  const b = fs.readFileSync(file);
  if (b.toString('ascii', 0, 4) !== 'RIFF' || b.toString('ascii', 8, 12) !== 'WAVE') throw new Error('not a WAV file');
  let p = 12, fmt = null, data = null;
  while (p + 8 <= b.length) {
    const id = b.toString('ascii', p, p + 4), size = b.readUInt32LE(p + 4);
    if (id === 'fmt ') {
      fmt = { tag: b.readUInt16LE(p + 8), ch: b.readUInt16LE(p + 10), rate: b.readUInt32LE(p + 12), bits: b.readUInt16LE(p + 22) };
      if (fmt.tag === 0xfffe && size >= 26) fmt.tag = b.readUInt16LE(p + 32); // WAVE_FORMAT_EXTENSIBLE: the real format is in the sub-format
    }
    else if (id === 'data') { data = [p + 8, Math.min(size, b.length - p - 8)]; break; }
    p += 8 + size + (size & 1);
  }
  if (!fmt || !data) throw new Error('broken WAV file');
  const { ch, bits } = fmt, float = fmt.tag === 3;
  const bps = bits / 8, frames = Math.floor(data[1] / (bps * ch)), d = new Float32Array(frames * 2);
  const get = (o) => {
    if (bits === 16) return b.readInt16LE(o) / 32768;
    if (bits === 24) { let v = b[o] | (b[o + 1] << 8) | (b[o + 2] << 16); if (v & 0x800000) v -= 0x1000000; return v / 8388608; }
    if (bits === 32) return float ? b.readFloatLE(o) : b.readInt32LE(o) / 2147483648;
    throw new Error(`unsupported WAV (${bits} bit)`);
  };
  for (let i = 0, o = data[0]; i < frames; i++, o += bps * ch) {
    const l = get(o), r = ch > 1 ? get(o + bps) : l;
    d[2 * i] = l; d[2 * i + 1] = r;
  }
  return { rate: fmt.rate, d };
}
function resample(d, from, to) { // linear, stereo interleaved (good enough for 44.1 <-> 48 kHz playback)
  if (from === to) return d;
  const n = d.length >> 1, m = Math.max(1, Math.round(n * to / from)), out = new Float32Array(m * 2), k = from / to;
  for (let i = 0; i < m; i++) {
    const x = i * k, j = Math.min(n - 1, Math.floor(x)), j1 = Math.min(n - 1, j + 1), f = x - j;
    out[2 * i] = d[2 * j] + f * (d[2 * j1] - d[2 * j]);
    out[2 * i + 1] = d[2 * j + 1] + f * (d[2 * j1 + 1] - d[2 * j + 1]);
  }
  return out;
}
function shared(d) { // copy into a SharedArrayBuffer so Vitrium Direct's thread can read it without a copy
  const s = new Float32Array(new SharedArrayBuffer(Math.max(4, d.length * 4)));
  s.set(d);
  return s;
}
function peaksOf(d, rate) { // loudest sample per 1/200 s (0..255), for drawing the waveform
  const per = rate / PEAKS_PER_SEC, n = Math.ceil((d.length >> 1) / per), p = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    let pk = 0;
    const a = Math.floor(i * per) * 2, b = Math.min(d.length, Math.floor((i + 1) * per) * 2);
    for (let j = a; j < b; j++) { const v = d[j] < 0 ? -d[j] : d[j]; if (v > pk) pk = v; }
    p[i] = Math.min(255, Math.round(Math.sqrt(Math.min(1, pk)) * 255)); // sqrt: quiet parts stay visible
  }
  return p;
}
const safeName = (s) => String(s || '').replace(/[\\/:*?"<>|\x00-\x1f]/g, '').replace(/\s+/g, ' ').trim().slice(0, 60).replace(/[. ]+$/, '');
const dbToLin = (db) => (db <= -60 ? 0 : Math.pow(10, db / 20));
const clone = (o) => JSON.parse(JSON.stringify(o));
const num = (v, lo, hi, def) => { v = Number(v); return Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : def; };

// ---------------- defaults ----------------
export function trackFx(kind) {
  const voice = kind === 'voice', bass = kind === 'bass';
  return {
    eq: { on: voice || bass, hp: voice ? 90 : bass ? 35 : 0, lo: 0, mid: 0, mf: 1500, hi: voice ? 2 : 0 },
    comp: { on: voice || bass, amt: voice ? 0.45 : 0.3 },
    chorus: { on: false, amt: 0.4 },
    tune: { on: false, key: 'C', scale: 'major', speed: 0.25, amt: 1 },
    rev: voice ? 0.22 : kind === 'keys' ? 0.16 : kind === 'drums' ? 0.08 : 0,
    dly: 0,
  };
}
const AMP_KINDS = ['guitar', 'bass', 'audio']; // tracks whose takes are recorded through the amp (with their DI)
function fixTrack(t) { // fills in what an older project or a sloppy command left out
  if (!KINDS.includes(t.kind)) t.kind = 'guitar';
  const d = trackFx(t.kind);
  t.fx = t.fx && typeof t.fx === 'object' ? t.fx : {};
  for (const k of ['eq', 'comp', 'chorus', 'tune']) t.fx[k] = { ...d[k], ...(t.fx[k] || {}) };
  t.fx.rev = num(t.fx.rev, 0, 1, d.rev); t.fx.dly = num(t.fx.dly, 0, 1, d.dly);
  if (t.kind === 'keys' && !INSTRUMENTS[t.inst]) t.inst = 'piano';
  if (t.kind === 'drums' && !KIT_NAMES.includes(t.kit)) t.kit = 'rock';
  if (t.kind === 'voice') { t.inCh = [0, 1, 2].includes(t.inCh) ? t.inCh : 2; t.mon = t.mon !== false; }
  t.vol = num(t.vol, -60, 6, 0); t.pan = num(t.pan, -1, 1, 0); t.mute = !!t.mute; t.solo = !!t.solo;
  t.reamp = !!t.reamp && AMP_KINDS.includes(t.kind); // its takes' clean input (DI) plays through the amp as it is set now
  return t;
}
function fixClip(k) {
  if (!k.type) k.type = 'audio';
  k.off = num(k.off, 0, 1e6, 0); k.len = num(k.len, 0.01, 1e6, 1); k.start = num(k.start, 0, 1e6, 0);
  if (k.type === 'audio') { k.gain = num(k.gain, -30, 12, 0); k.fadeIn = num(k.fadeIn, 0, 600, 0); k.fadeOut = num(k.fadeOut, 0, 600, 0); k.rev = !!k.rev; }
  k.loop = num(k.loop, 0, 1e6, 0);
  if (k.loop && k.loop < k.len + 1e-6) k.loop = 0;
  return k;
}
export function cleanPattern(p) {
  const steps = num(p && p.steps, 4, 64, 16) | 0, div = [2, 3, 4, 6, 8].includes(p && p.div) ? p.div : 4;
  const seen = new Set(), hits = [];
  for (const h of (p && Array.isArray(p.hits) ? p.hits : [])) {
    const lane = num(h[0], 0, DRUM_LANES.length - 1, -1) | 0, step = num(h[1], 0, steps - 1, -1) | 0, vel = num(h[2], 0.05, 1, 0.8);
    if (lane < 0 || step < 0 || seen.has(lane * 100 + step)) continue;
    seen.add(lane * 100 + step); hits.push([lane, step, Math.round(vel * 100) / 100]);
  }
  return { steps, div, swing: num(p && p.swing, 0, 100, 0), hits };
}
function cleanNotes(list) {
  return (Array.isArray(list) ? list : []).slice(0, 20000).map((n) => [num(n[0], 0, 1e5, 0), num(n[1], 1 / 64, 256, 1), num(n[2], 0, 127, 60) | 0, num(n[3], 0.05, 1, 0.8)])
    .sort((a, b) => a[0] - b[0] || a[2] - b[2]);
}
const clipEnd = (k) => k.start + (k.loop || k.len);

// ---------------- the studio ----------------
// opts: { dir, tabsDir, log, emit(type, data), stream() -> running stream or null, toWorker(msg), reveal(path), lang() }
export function createStudio(opts) {
  const { log, emit } = opts;
  const root = opts.dir;
  const tabs = tabStore(opts.tabsDir || path.join(path.dirname(root), 'Taby'));
  const sh = makeStudioShared();
  const c = new Float64Array(sh.ctlSab), meters = new Float32Array(sh.meterSab);
  const mix = new StudioMix(sh.ctlSab, sh.take.sab, sh.meterSab, sh.di.sab); // used by the RtAudio path (main thread)
  const bufs = new Map(); // file name -> { src: {rate, d}, rate, d (shared, at the stream's rate), peaks }
  const evCache = new Map(); // track id -> { key, ev }
  let proj = null, dirName = '';
  const hist = { undo: [], redo: [] };
  let take = null; // the take being recorded
  let saveT = 0, view = 'amp', mode = 'song', tab = null, sent = new Set(), liveT = 0;

  const T = (sk, en) => (opts.lang && opts.lang() === 'sk' ? sk : en);
  const projDir = (name = dirName) => path.join(root, name);
  const rateNow = () => { const S = opts.stream(); return S ? S.rate : (proj && proj.rate) || 48000; };
  const lx = () => (opts.lang ? opts.lang() : 'sk');
  const kindName = (k) => (KIND_NAME_X[lx()] ? KIND_NAME_X[lx()][k] : T(KIND_NAME[k][0], KIND_NAME[k][1]));

  function blank(name) {
    return { v: 2, name, rate: 48000, bpm: 120, beats: 4, metro: true, countIn: true, metroVol: 0.5, latComp: 0, cursor: 0, zoom: 60,
      master: 0, rev: { size: 0.6, damp: 0.4 }, dly: { div: '1/8d', fb: 0.35 }, loop: { on: false, a: 0, b: 0 }, marks: [],
      tracks: [fixTrack({ id: 1, name: kindName('guitar'), kind: 'guitar' })], arm: 1, clips: [], nextId: 2 };
  }
  function migrate(p) { // older projects (phase 1) and anything missing
    p.v = 2;
    p.master = num(p.master, -30, 6, 0);
    p.rev = { size: num(p.rev && p.rev.size, 0, 1, 0.6), damp: num(p.rev && p.rev.damp, 0, 1, 0.4) };
    p.dly = { div: p.dly && DLY_DIV[p.dly.div] ? p.dly.div : '1/8d', fb: num(p.dly && p.dly.fb, 0, 0.85, 0.35) };
    p.loop = { on: !!(p.loop && p.loop.on), a: num(p.loop && p.loop.a, 0, 1e6, 0), b: num(p.loop && p.loop.b, 0, 1e6, 0) };
    p.marks = Array.isArray(p.marks) ? p.marks.filter((m) => m && Number.isFinite(m.t)) : [];
    p.tracks = (p.tracks || []).map(fixTrack);
    p.clips = (p.clips || []).map(fixClip);
    p.di = p.di && typeof p.di === 'object' && !Array.isArray(p.di) ? p.di : {}; // take file -> { di: its clean input file, tone: the preset it was played with }
    return p;
  }
  function listProjects() {
    try {
      return fs.readdirSync(root, { withFileTypes: true }).filter((e) => e.isDirectory() && fs.existsSync(path.join(root, e.name, PROJ_FILE)))
        .map((e) => ({ name: e.name, t: fs.statSync(path.join(root, e.name, PROJ_FILE)).mtimeMs })).sort((a, b) => b.t - a.t).map((e) => e.name);
    } catch (e) { return []; }
  }
  function save(now) {
    if (!proj) return;
    clearTimeout(saveT);
    const write = () => {
      try { fs.mkdirSync(projDir(), { recursive: true }); fs.writeFileSync(path.join(projDir(), PROJ_FILE), JSON.stringify(proj, null, 1)); }
      catch (e) { log('Studio: could not save the project:', e.message); emit('warn', { msg: T('Projekt sa nepodarilo uložiť: ', 'Could not save the project: ') + e.message }); }
    };
    if (now) write(); else saveT = setTimeout(write, 400);
  }
  function loadBuf(file) {
    let b = bufs.get(file);
    const rate = rateNow();
    if (b && b.rate === rate) return b;
    try {
      const src = b ? b.src : readWav(path.join(projDir(), 'takes', file));
      b = { src, rate, d: shared(resample(src.d, src.rate, rate)), peaks: b ? b.peaks : peaksOf(src.d, src.rate) };
      bufs.set(file, b);
      return b;
    } catch (e) { log('Studio: cannot read', file, e.message); return null; }
  }
  const fileSec = (file) => { const b = bufs.get(file) || loadBuf(file); return b ? (b.src.d.length >> 1) / b.src.rate : 0; };
  function open(name, create) {
    if (c[C.PLAY]) pause();
    name = safeName(name);
    if (!name) throw new Error(T('Zlý názov projektu.', 'Bad project name.'));
    const file = path.join(root, name, PROJ_FILE);
    if (create) {
      if (fs.existsSync(file)) throw new Error(T('Projekt s týmto názvom už existuje.', 'A project with this name already exists.'));
      proj = migrate(blank(name));
    } else {
      proj = migrate({ ...blank(name), ...JSON.parse(fs.readFileSync(file, 'utf8')), name });
    }
    dirName = name; bufs.clear(); evCache.clear(); hist.undo = []; hist.redo = [];
    fs.mkdirSync(path.join(projDir(), 'takes'), { recursive: true });
    save(true);
    try { fs.writeFileSync(path.join(root, 'last.txt'), name); } catch (e) { /* ignore */ }
    applyCtl(); sync();
    log('Studio: project', name);
  }
  function ensure() {
    if (proj) return;
    fs.mkdirSync(root, { recursive: true });
    let last = '';
    try { last = fs.readFileSync(path.join(root, 'last.txt'), 'utf8').trim(); } catch (e) { /* ignore */ }
    const all = listProjects();
    if (last && all.includes(last)) open(last);
    else if (all.length) open(all[0]);
    else open(FIRST_PROJ_X[lx()] || T('Môj prvý projekt', 'My first project'), true);
  }

  // ---------------- what the audio thread plays ----------------
  const armed = () => proj && proj.tracks.find((t) => t.id === proj.arm);
  function applyCtl() {
    if (mode === 'tab') return;
    const rate = rateNow();
    c[C.BPM] = Math.max(30, Math.min(300, proj.bpm));
    c[C.BEATS] = Math.max(1, Math.min(12, proj.beats | 0));
    c[C.METRO] = proj.metro ? 1 : 0;
    c[C.METRO_VOL] = Math.max(0, Math.min(1, proj.metroVol));
    c[C.RATE] = rate;
    const lp = proj.loop, on = lp.on && lp.b - lp.a >= 0.1;
    c[C.LOOP] = on ? 1 : 0; c[C.LOOP_A] = Math.round(lp.a * rate); c[C.LOOP_B] = Math.round(lp.b * rate);
    const a = armed(), voice = a && a.kind === 'voice';
    c[C.MON] = voice && a.mon && view === 'studio' ? a.id : 0;
    c[C.AMP_MUTE] = c[C.MON] ? 1 : 0;
    c[C.IN_CH] = voice ? a.inCh : 2;
  }
  function soundsFor(song, rate) { // drum kits and the piano the song needs (made once per rate)
    const need = { kits: {}, piano: null, rec: {} };
    let any = false;
    for (const t of song.tracks) {
      if (t.kind === 'drums' && !sent.has('kit:' + t.kit + '@' + rate)) { need.kits[t.kit] = makeKit(t.kit, rate); sent.add('kit:' + t.kit + '@' + rate); any = true; }
      if (t.kind === 'keys' && t.inst === 'piano' && !sent.has('piano@' + rate)) { need.piano = makePiano(rate); sent.add('piano@' + rate); any = true; }
      if (t.kind === 'keys' && !sent.has('rec:' + t.inst)) { const r = recInstrument(t.inst); sent.add('rec:' + t.inst); if (r) { need.rec[t.inst] = r; any = true; } }
    }
    return any ? need : null;
  }
  function eventsFor(t, clips, rate, bpm) {
    const key = rate + '|' + bpm + '|' + JSON.stringify(clips);
    const hit = evCache.get(t.id);
    if (hit && hit.key === key) return hit.ev;
    const beat = 60 / bpm, out = [], F = (s) => Math.round(s * rate);
    for (const k of clips) {
      const total = k.loop || k.len;
      if (k.type === 'drums' && k.pat) {
        const p = k.pat, stepSec = beat / p.div, P = p.steps * stepSec, sw = (p.swing || 0) / 100 * stepSec / 3;
        for (let rep = Math.floor(k.off / P); rep * P < k.off + total; rep++) {
          for (const [lane, step, vel] of p.hits) {
            const ct = rep * P + step * stepSec + (step % 2 ? sw : 0);
            if (ct < k.off || ct >= k.off + total) continue;
            out.push([F(k.start + ct - k.off), EV.DRUM, lane, vel, 0]);
          }
        }
      } else if (k.type === 'notes' && k.notes) {
        const reps = Math.ceil(total / k.len - 1e-9);
        for (let rep = 0; rep < reps; rep++) {
          const segStart = k.start + rep * k.len, segEnd = Math.min(segStart + k.len, k.start + total);
          for (const [b, dur, note, vel] of k.notes) {
            const ct = b * beat;
            if (ct < k.off - 1e-9 || ct >= k.off + k.len) continue;
            const t0 = segStart + ct - k.off;
            if (t0 >= segEnd) continue;
            const t1 = Math.min(t0 + dur * beat, segEnd);
            out.push([F(t0), EV.ON, note, vel, 0]);
            out.push([Math.max(F(t0) + 1, F(t1) - 1), EV.OFF, note, 0, 0]);
          }
        }
      }
    }
    out.sort((a, b) => a[0] - b[0] || (a[1] === EV.OFF ? -1 : 0) - (b[1] === EV.OFF ? -1 : 0));
    let ev = null;
    if (out.length) { ev = new Float64Array(new SharedArrayBuffer(8 * out.length * 5)); out.forEach((e, i) => ev.set(e, i * 5)); }
    evCache.set(t.id, { key, ev });
    return ev;
  }
  // o.noReamp: tracks set to re-amp play their takes as recorded (o.subst: file -> { d } re-amped buffers, for the export)
  function buildSong(p, rate, o = {}) {
    const anySolo = p.tracks.some((t) => t.solo), beat = 60 / p.bpm;
    const tracks = p.tracks.flatMap((t, idx) => {
      const g = t.mute || (anySolo && !t.solo) ? 0 : dbToLin(t.vol), a = (Math.max(-1, Math.min(1, t.pan)) + 1) * Math.PI / 4;
      const kind = ENGINE_KIND[t.kind] || 'audio', fx = t.fx;
      const d = { id: t.id, kind, idx, gl: g * Math.cos(a) * Math.SQRT2, gr: g * Math.sin(a) * Math.SQRT2, sr: fx.rev, sd: fx.dly,
        fx: { eq: fx.eq, comp: fx.comp, chorus: fx.chorus }, tune: t.kind === 'voice' || t.kind === 'audio' ? fx.tune : null,
        inst: t.inst, kit: t.kit, clips: [], ev: null };
      const own = p.clips.filter((k) => k.track === t.id);
      // re-amping live: the takes' clean input (DI) goes into the amp's input, so the amp as it is set now plays them
      const live = t.reamp && !o.noReamp && kind === 'audio' ? { id: -1000 - t.id, kind: 'audio', idx, toAmp: true, di: true, gl: g > 0 ? 1 : 0, gr: g > 0 ? 1 : 0,
        sr: 0, sd: 0, fx: {}, tune: null, clips: [], ev: null } : null;
      if (kind === 'audio') {
        for (const k of own) {
          if (k.type !== 'audio') continue;
          const viaAmp = live && p.di && p.di[k.file];
          const b = viaAmp ? loadBuf(viaAmp.di) : o.subst && o.subst.has(k.file) ? o.subst.get(k.file) : loadBuf(k.file);
          if (!b) continue;
          const off = Math.max(0, Math.round(k.off * rate)), total = b.d.length >> 1;
          const seg = Math.min(Math.round(k.len * rate), total - off);
          if (seg <= 0) continue;
          const len = k.loop ? Math.round(k.loop * rate) : seg;
          (viaAmp ? live : d).clips.push({ d: b.d, start: Math.round(k.start * rate), len, seg, off, g: viaAmp ? 1 : dbToLin(k.gain || 0),
            fi: Math.round((k.fadeIn || 0) * rate), fo: Math.round((k.fadeOut || 0) * rate), rev: !!k.rev });
        }
      } else d.ev = eventsFor(t, own.filter((k) => k.type === (kind === 'drums' ? 'drums' : 'notes')).map((k) => ({ type: k.type, start: k.start, off: k.off, len: k.len, loop: k.loop, pat: k.pat, notes: k.notes })), rate, p.bpm);
      return live && live.clips.length ? [d, live] : [d];
    });
    return { rate, master: dbToLin(p.master), rev: p.rev, dly: { sec: (DLY_DIV[p.dly.div] || 0.75) * beat, fb: p.dly.fb }, tracks };
  }
  function sendSong(song, rate) {
    const snd = soundsFor(song, rate);
    if (snd) { mix.setSounds(snd); opts.toWorker({ type: 'studio-sounds', sounds: snd }); }
    mix.setSong(song);
    opts.toWorker({ type: 'studio', song });
  }
  function sync() {
    if (!proj || mode === 'tab') return;
    const rate = rateNow();
    c[C.RATE] = rate;
    sendSong(buildSong(proj, rate), rate);
  }

  // ---------------- undo ----------------
  const snapshot = () => clone({ tracks: proj.tracks, clips: proj.clips, arm: proj.arm, marks: proj.marks, loop: proj.loop, bpm: proj.bpm, beats: proj.beats });
  function remember() {
    hist.undo.push(snapshot());
    if (hist.undo.length > HISTORY) hist.undo.shift();
    hist.redo = [];
  }
  function restore(from, to) {
    const s = from.pop();
    if (!s) return;
    to.push(snapshot());
    Object.assign(proj, s);
    applyCtl(); sync(); save();
  }

  // ---------------- transport ----------------
  const songEnd = () => proj.clips.reduce((m, k) => Math.max(m, clipEnd(k)), 0);
  function play(recording) {
    const S = opts.stream();
    if (!S) throw new Error(T('Najprv zapni zvuk – štúdio hrá cez zvukovku.', 'Turn the sound on first – the studio plays through the sound card.'));
    if (c[C.PLAY]) return;
    if (mode === 'tab') tabStop();
    applyCtl(); sync();
    const rate = S.rate, from = Math.round(Math.max(0, proj.cursor) * rate), bar = Math.round(rate * 60 / proj.bpm * proj.beats);
    const countIn = recording && proj.countIn;
    c[C.CI_END] = countIn ? from : -Infinity;
    c[C.REC_FROM] = from;
    c[C.TAKE_START] = NaN;
    c[C.WRAPS] = 0;
    if (recording) {
      const a = armed(), kind = a.kind;
      const src = kind === 'voice' ? 1 : kind === 'keys' ? 2 : 0;
      c[C.REC_SRC] = src;
      const tc = sh.take.ctl;
      Atomics.store(tc, 0, 0); Atomics.store(tc, 1, 0); Atomics.store(tc, 3, 0); Atomics.store(tc, 2, src === 2 ? 0 : 1);
      const dc = sh.di.ctl; // an amp take records its clean input too
      Atomics.store(dc, 0, 0); Atomics.store(dc, 1, 0); Atomics.store(dc, 3, 0); Atomics.store(dc, 2, src === 0 ? 1 : 0);
      const loop = c[C.LOOP] && from < c[C.LOOP_B] ? { a: c[C.LOOP_A], b: c[C.LOOP_B] } : null;
      take = { chunks: [], frames: 0, track: a.id, kind, src, rate, from, loop, latency: (S.latencyMs || 0) / 1000, notes: [], open: new Map(),
        di: src === 0 ? { chunks: [], frames: 0 } : null, tone: a.preset && a.preset.name ? a.preset.name : '' };
      c[C.REC] = 1;
    }
    c[C.POS] = countIn ? from - bar : from;
    c[C.SEEK] += 1;
    c[C.PLAY] = 1;
    emitPos();
  }
  function drainTake() {
    if (!take || take.src === 2) return;
    drainRecRing(sh.take, (buf, n) => { take.chunks.push(buf); take.frames += n; });
    const lost = Atomics.load(sh.take.ctl, 3);
    if (lost) { Atomics.sub(sh.take.ctl, 3, lost); take.chunks.push(new Float32Array(2 * lost)); take.frames += lost; } // keep the timing
    if (take.di) {
      const di = take.di;
      drainRecRing(sh.di, (buf, n) => { di.chunks.push(buf); di.frames += n; });
      const lostDi = Atomics.load(sh.di.ctl, 3);
      if (lostDi) { Atomics.sub(sh.di.ctl, 3, lostDi); di.chunks.push(new Float32Array(2 * lostDi)); di.frames += lostDi; }
    }
  }
  function pause() {
    if (!c[C.PLAY]) return null;
    c[C.PLAY] = 0;
    const rate = c[C.RATE];
    if (mode === 'song') proj.cursor = Math.max(0, c[C.POS] / rate);
    let made = null;
    if (take) {
      c[C.REC] = 0;
      Atomics.store(sh.take.ctl, 2, 0); Atomics.store(sh.di.ctl, 2, 0);
      drainTake();
      const t = take; take = null;
      if (t.src === 2) made = commitNotes(t);
      else if (t.frames > 0.25 * t.rate && c[C.TAKE_START] === c[C.TAKE_START]) made = commitTake(t);
    }
    save();
    emitPos();
    return made;
  }
  function writeTakeFile(d, rate, prefix = 'take', di = null, tone = '') {
    fs.mkdirSync(path.join(projDir(), 'takes'), { recursive: true });
    let n = 1; while (fs.existsSync(path.join(projDir(), 'takes', `${prefix} ${n}.wav`))) n++;
    const file = `${prefix} ${n}.wav`;
    writeWav(path.join(projDir(), 'takes', file), d, rate);
    bufs.set(file, { src: { rate, d }, rate, d: shared(d), peaks: peaksOf(d, rate) });
    if (di) { // the clean input of the same frames: the take can be re-amped later
      const diFile = `${prefix} ${n} (DI).wav`;
      writeWav(path.join(projDir(), 'takes', diFile), di, rate);
      proj.di[file] = { di: diFile, tone: String(tone || '').slice(0, 80) };
    }
    return { file, n };
  }
  // what was on the armed track in [a, b) becomes a choice of takes of the new clip
  function takesUnder(track, a, b) {
    const list = [];
    for (const k of proj.clips) {
      if (k.track !== track || k.type !== 'audio' || clipEnd(k) <= a || k.start >= b) continue;
      if (k.takes) for (const x of k.takes) list.push({ ...x }); else list.push({ file: k.file, name: k.name, at: k.start - k.off });
    }
    const seen = new Set();
    return list.filter((x) => (seen.has(x.file) ? false : seen.add(x.file)));
  }
  function commitTake(t) {
    const d = new Float32Array(t.frames * 2);
    let o = 0; for (const ch of t.chunks) { d.set(ch, o); o += ch.length; }
    let di = null; // the clean input, frame for frame with the take (cut to the same length)
    if (t.di && t.di.frames) { di = new Float32Array(t.frames * 2); let q = 0; for (const ch of t.di.chunks) { if (q >= di.length) break; di.set(ch.subarray(0, Math.min(ch.length, di.length - q)), q); q += ch.length; } }
    const rate = t.rate, lat = Math.round((t.latency + (proj.latComp || 0) / 1000) * rate);
    const prefix = t.kind === 'voice' ? T('hlas', 'vocal') : 'take';
    if (!proj.tracks.some((x) => x.id === t.track)) proj.tracks.push(fixTrack({ id: t.track, name: kindName(t.kind), kind: t.kind }));
    // loop recording: every pass through the loop becomes a take of one clip
    if (t.loop) {
      const A = t.loop.a, B = t.loop.b, Lc = B - A, from = t.from, passes = [];
      const cut = (u, len, at) => {
        if (u < 0 || u >= t.frames) return;
        const n = Math.min(len, t.frames - u);
        if (n < Math.max(rate, len * 0.25)) return;
        const w = writeTakeFile(d.subarray(2 * u, 2 * (u + n)), rate, prefix, di && di.subarray(2 * u, 2 * (u + n)), t.tone);
        passes.push({ file: w.file, name: T('Take', 'Take') + ' ' + w.n, at: at / rate, len: n / rate });
      };
      if (from > A && B - from > Lc / 2) cut(lat, B - from, from); // started inside the loop: the first, shorter pass
      for (let k = 0; ; k++) {
        const u = (from <= A ? A - from : B - from) + k * Lc + lat;
        if (u >= t.frames) break;
        cut(u, Lc, A);
      }
      if (!passes.length) return null;
      remember();
      // the last whole pass plays; a pass cut short by stopping is kept as a choice too
      const whole = passes.filter((x) => x.len >= Lc / rate - 1e-6), last = whole.length ? whole[whole.length - 1] : passes[passes.length - 1];
      const a = A / rate, b = B / rate, old = takesUnder(t.track, a, b);
      cutOut(t.track, a, b);
      const takes = [...old, ...passes.map(({ file, name, at }) => ({ file, name, at }))];
      const clip = { id: proj.nextId++, track: t.track, type: 'audio', file: last.file, name: last.name, start: last.at, off: 0, len: last.len,
        gain: 0, fadeIn: 0, fadeOut: 0, rev: false, loop: 0 };
      if (takes.length > 1) { clip.takes = takes; clip.ti = takes.findIndex((x) => x.file === last.file); }
      proj.clips.push(clip);
      sync(); save(true);
      log(`Studio: loop recording, ${passes.length} take(s)`);
      return clip;
    }
    const w = writeTakeFile(d, rate, prefix, di, t.tone);
    // what the player heard at frame x reached the input `latency` later: shift the take back by that much
    let start = c[C.TAKE_START] / rate - lat / rate, off = 0;
    if (start < 0) { off = -start; start = 0; }
    const len = t.frames / rate - off;
    if (len <= 0) return null;
    remember();
    const old = takesUnder(t.track, start, start + len);
    cutOut(t.track, start, start + len);
    const name = T('Take', 'Take') + ' ' + w.n;
    const clip = { id: proj.nextId++, track: t.track, type: 'audio', file: w.file, name, start, off, len, gain: 0, fadeIn: 0, fadeOut: 0, rev: false, loop: 0 };
    if (old.length) { clip.takes = [...old, { file: w.file, name, at: start - off }]; clip.ti = clip.takes.length - 1; }
    proj.clips.push(clip);
    sync(); save(true);
    log(`Studio: ${w.file} recorded (${len.toFixed(1)} s, latency ${(t.latency * 1000).toFixed(0)} ms compensated)`);
    return clip;
  }
  function commitNotes(t) {
    for (const [note, o] of t.open) t.notes.push([o.t, Math.max(0.05, posSec() - o.t), note, o.v]);
    t.open.clear();
    if (!t.notes.length) return null;
    const rate = t.rate, beat = 60 / proj.bpm, bar = beat * proj.beats;
    let a, b;
    if (t.loop) { a = t.loop.a / rate; b = t.loop.b / rate; }
    else { a = Math.floor(t.from / rate / bar + 1e-6) * bar; b = Math.max(a + bar, Math.ceil(Math.max(...t.notes.map((n) => n[0] + n[1])) / bar - 1e-6) * bar); }
    remember();
    const notes = t.notes.filter((n) => n[0] >= a - 0.05 && n[0] < b).map(([s, dur, note, v]) => [Math.max(0, (s - a) / beat), Math.max(1 / 16, dur / beat), note, v]);
    cutOut(t.track, a, b);
    const clip = { id: proj.nextId++, track: t.track, type: 'notes', name: T('Nahrané noty', 'Recorded notes'), start: a, off: 0, len: b - a, loop: 0, notes: cleanNotes(notes) };
    proj.clips.push(clip);
    sync(); save(true);
    return clip;
  }
  // a new take replaces what was on its track in that time (the old clips are trimmed or split, the files stay)
  function cutOut(track, a, b) {
    const out = [];
    for (const k0 of proj.clips) {
      const k = k0.loop ? { ...k0, len: k0.loop, loop: 0 } : k0; // a repeated clip is cut as one long piece
      const e = k.start + k.len;
      if (k.track !== track || e <= a || k.start >= b) { out.push(k0); continue; }
      if (k.loop === 0 && k0.loop) { out.push(...splitRepeated(k0, a, b)); continue; }
      if (k.start < a) out.push({ ...k, len: a - k.start });
      if (e > b) out.push({ ...k, id: k.start < a ? proj.nextId++ : k.id, start: b, off: k.off + (b - k.start), len: e - b });
    }
    proj.clips = out;
  }
  function splitRepeated(k, a, b) { // a repeated clip keeps its repeats outside [a, b)
    const out = [];
    if (k.start < a) out.push({ ...k, loop: a - k.start > k.len ? a - k.start : 0, len: Math.min(k.len, a - k.start) });
    const e = k.start + k.loop;
    if (e > b) { // what is left after b: the repeat phase is kept by the offset (audio) or dropped to a fresh repeat
      const ph = (b - k.start) % k.len;
      out.push({ ...k, id: k.start < a ? proj.nextId++ : k.id, start: b, off: k.off + ph, len: Math.min(k.len - ph, e - b), loop: 0 });
    }
    return out;
  }
  const posSec = () => {
    const S = opts.stream(), outLat = S ? (S.latencyMs || 0) / 2000 : 0;
    return Math.max(0, c[C.POS] / (c[C.RATE] || 48000) - outLat - (proj.latComp || 0) / 1000);
  };
  let posT = 0;
  function readMeters() {
    const m = Array.from(meters, (v) => Math.round(Math.min(2, v) * 1000) / 1000);
    meters.fill(0);
    return m;
  }
  function emitPos() {
    if (!proj) return;
    const rate = c[C.RATE] || 48000;
    const pos = c[C.PLAY] ? c[C.POS] / rate : mode === 'tab' ? (tab ? tab.from : 0) : proj.cursor;
    emit('studio', { playing: !!c[C.PLAY], rec: !!c[C.REC], pos, count: !!(c[C.PLAY] && c[C.POS] < c[C.CI_END]), mode, meters: readMeters() });
  }
  function tick() { // every 50 ms
    if (!proj) return;
    if (!c[C.PLAY]) { // still show the meters while a voice is heard or notes ring
      if ((c[C.MON] || liveT > performance.now() - 3000) && performance.now() - posT > 90) { posT = performance.now(); emitPos(); }
      return;
    }
    drainTake();
    if (take && take.frames > take.rate * 3600) pause(); // one hour per take at most
    if (mode === 'tab') {
      if (!c[C.LOOP] && tab && c[C.POS] > tab.total + 0.6 * c[C.RATE]) { tabStop(); emitState(); return; }
    } else if (!take && !proj.metro && !c[C.LOOP] && c[C.POS] / c[C.RATE] > songEnd() + 2.5) { pause(); emitState(); return; } // played to the end
    if (performance.now() - posT > 90) { posT = performance.now(); emitPos(); }
  }
  // the sound stopped or restarted
  function onStreamStop() { if (c[C.PLAY]) { pause(); if (mode === 'tab') tabStop(); emitState(); } }
  function onStreamStart() { sent = new Set(); if (proj) { applyCtl(); if (mode === 'tab' && tab) sendSong(tab.song, rateNow()); else sync(); } }

  // ---------------- state for the page ----------------
  function state() {
    ensure();
    const S = opts.stream();
    return { proj, projects: listProjects(), dir: projDir(), playing: !!c[C.PLAY], rec: !!c[C.REC], running: !!S, mode,
      latencyMs: S ? S.latencyMs : null, canUndo: hist.undo.length > 0, canRedo: hist.redo.length > 0, tabs: tabs.list(), tabsDir: tabs.dir };
  }
  function emitState() { emit('studioState', state()); }
  function peaks(file) { ensure(); const b = loadBuf(file); return b ? Buffer.from(b.peaks.buffer, b.peaks.byteOffset, b.peaks.length) : null; }

  // ---------------- exporting the mix ----------------
  // fmt: 'wav' (24 bit), 'flac' (24 bit, lossless), 'mp3' (320 kb/s) or 'mp3-192'. FLAC and MP3 are encoded on their
  // own thread: then this returns a promise
  let exporting = false;
  function exportMix(fmt = 'wav') {
    ensure();
    if (exporting) throw new Error(T('Export už beží – počkaj, kým sa dokončí.', 'An export is already running – wait for it to finish.'));
    if (!['wav', 'flac', 'mp3', 'mp3-192'].includes(fmt)) fmt = 'wav';
    if (!proj.clips.length) throw new Error(T('Projekt je prázdny – nie je čo exportovať.', 'The project is empty – nothing to export.'));
    // tracks heard through the amp live (re-amping): their takes are re-amped first, as they sound now
    const files = reampingFiles();
    if (!files.length) return mixAndWrite(fmt, null);
    exporting = true;
    const rate = rateNow();
    return (async () => {
      const subst = new Map();
      for (const f of files) { const r = await renderDi(f); subst.set(f, { d: resample(r.d, r.rate, rate) }); }
      return subst;
    })().then((subst) => { exporting = false; return mixAndWrite(fmt, subst); }, (e) => { exporting = false; throw e; });
  }
  function mixAndWrite(fmt, subst) {
    const rate = rateNow(), song = buildSong(proj, rate, { noReamp: true, subst }), end = songEnd();
    const kits = {}, rec = {}; let piano = null;
    for (const t of song.tracks) {
      if (t.kind === 'drums') kits[t.kit] = makeKit(t.kit, rate);
      if (t.kind === 'keys') { if (t.inst === 'piano') piano = makePiano(rate); const r = recInstrument(t.inst); if (r) rec[t.inst] = r; }
    }
    const tail = 6, frames = Math.ceil((end + tail) * rate);
    let out = renderSong(song, { kits, piano, rec }, frames, rate);
    // cut the silence after the last echo (but keep at least half a second after the song)
    let last = Math.ceil((end + 0.5) * rate);
    for (let i = frames - 1; i > last; i--) if (Math.abs(out[2 * i]) > 3e-4 || Math.abs(out[2 * i + 1]) > 3e-4) { last = i + Math.round(0.05 * rate); break; }
    last = Math.min(frames, last);
    out = out.subarray(0, 2 * last);
    const fade = Math.min(last, Math.round(0.05 * rate)); for (let i = 0; i < fade; i++) { const g = i / fade, k = last - 1 - i; out[2 * k] *= g; out[2 * k + 1] *= g; }
    let pk = 0; for (let i = 0; i < out.length; i++) { const v = out[i] < 0 ? -out[i] : out[i]; if (v > pk) pk = v; }
    if (pk > 0.966) { const g = 0.966 / pk; for (let i = 0; i < out.length; i++) out[i] *= g; } // never clip: -0.3 dBFS at most
    const ext = fmt.split('-')[0];
    let file = path.join(projDir(), `${proj.name} – mix.${ext}`);
    for (let i = 2; fs.existsSync(file); i++) file = path.join(projDir(), `${proj.name} – mix (${i}).${ext}`);
    const done = () => { log('Studio: exported', file); return { file, name: path.basename(file), seconds: last / rate, quieter: pk > 0.966, fmt }; };
    if (fmt === 'wav') { writeWav(file, out, rate); return done(); }
    exporting = true;
    const job = fmt === 'flac' ? encodeFlacAsync(out, rate, { title: proj.name })
      : encodeMp3Async(out, rate, { kbps: fmt === 'mp3-192' ? 192 : 320, title: proj.name }).then((r) => r.buf);
    return job.then((buf) => { fs.writeFileSync(file, buf); return done(); })
      .finally(() => { exporting = false; });
  }

  // ---------------- re-amping: a take's clean input (DI) through the amp as it is set now ----------------
  const reampingFiles = () => [...new Set(proj.clips.filter((k) => k.type === 'audio' && proj.di[k.file] && proj.tracks.some((t) => t.id === k.track && t.reamp)).map((k) => k.file))];
  function renderDi(file) { // -> Promise<{ d, rate }>
    const info = proj.di[file], b = info && (bufs.get(info.di) || loadBuf(info.di));
    if (!b) return Promise.reject(new Error(T('Čistý signál (DI) tejto nahrávky chýba.', 'The clean input (DI) of this take is missing.')));
    const st = opts.chainState ? opts.chainState() : null;
    if (!st || !st.params) return Promise.reject(new Error(T('Zvuk zosilňovača ešte neprišiel – otvor Vitrium a skús znova.', 'The amp sound has not arrived yet – open Vitrium and try again.')));
    return renderReamp({ src: st.src, params: st.params, ir: st.ir, nam: st.nam, rate: b.src.rate, d: b.src.d }).then((d) => ({ d, rate: b.src.rate }));
  }
  // m: { track } (every take on the track) or { clip }; m.preset: { name } of the sound. The new takes keep the old as choices.
  let baking = false;
  async function bake(m) {
    ensure();
    if (baking || exporting) throw new Error(T('Už to beží – počkaj, kým sa dokončí.', 'It is already running – wait for it to finish.'));
    const p0 = proj, one = m.clip ? proj.clips.find((k) => k.id === m.clip) : null, trackId = one ? one.track : m.track;
    const targets = proj.clips.filter((k) => k.type === 'audio' && proj.di[k.file] && (one ? k === one : k.track === trackId));
    if (!targets.length) throw new Error(T('Tu nie je nahrávka s čistým signálom (DI). Ten sa ukladá pri každej novej nahrávke cez zosilňovač.', 'There is no take with a clean input (DI) here. It is saved with every new take through the amp.'));
    const tone = String((m.preset && m.preset.name) || T('nový zvuk', 'new sound')).slice(0, 80);
    baking = true;
    try {
      const made = new Map(); // old file -> { file, n }
      for (const k of targets) {
        if (made.has(k.file)) continue;
        const r = await renderDi(k.file);
        if (proj !== p0) throw new Error(T('Projekt sa medzitým zmenil.', 'The project changed meanwhile.'));
        const w = writeTakeFile(r.d, r.rate, 'take');
        proj.di[w.file] = { di: proj.di[k.file].di, tone };
        made.set(k.file, w);
      }
      remember();
      const ids = new Set(targets.map((k) => k.id));
      let n = 0;
      for (const k of proj.clips) { // found again by id: the clips may have been edited while it rendered
        const w = ids.has(k.id) && made.get(k.file);
        if (!w) continue;
        const name = `${T('Take', 'Take')} ${w.n} · ${tone}`, at = k.start - k.off;
        if (!k.takes) k.takes = [{ file: k.file, name: k.name, at }];
        k.takes.push({ file: w.file, name, at }); k.ti = k.takes.length - 1;
        k.file = w.file; k.name = name; n++;
      }
      const t = proj.tracks.find((x) => x.id === trackId);
      if (t && !one) t.reamp = false; // the track plays its new takes now
      sync(); save(true);
      log(`Studio: re-amped ${n} clip(s) with "${tone}"`);
      return { clips: n, tone };
    } finally { baking = false; }
  }

  // ---------------- importing audio (decoded by the page) ----------------
  function addTrack(kind, name) {
    if (proj.tracks.length >= MAX_TRACKS) throw new Error(T('Najviac 16 stôp.', '16 tracks at most.'));
    const t = fixTrack({ id: proj.nextId++, kind, name: safeName(name).slice(0, 30) || kindName(kind) });
    if (kind === 'keys') t.inst = 'piano';
    if (kind === 'drums') t.kit = 'rock';
    proj.tracks.push(t);
    return t;
  }
  function importAudio(f32, rate, name, trackId) {
    ensure();
    if (f32.length < 2) throw new Error(T('Súbor je prázdny.', 'The file is empty.'));
    const d = new Float32Array(f32.length & ~1); d.set(f32.subarray(0, d.length));
    let base = safeName(String(name || 'audio').replace(/\.[a-z0-9]+$/i, '')) || 'audio';
    let file = `${base}.wav`;
    for (let i = 2; fs.existsSync(path.join(projDir(), 'takes', file)); i++) file = `${base} (${i}).wav`;
    fs.mkdirSync(path.join(projDir(), 'takes'), { recursive: true });
    writeWav(path.join(projDir(), 'takes', file), d, rate);
    bufs.set(file, { src: { rate, d }, rate, d: shared(d), peaks: peaksOf(d, rate) });
    remember();
    let t = proj.tracks.find((x) => x.id === trackId);
    if (!t || ENGINE_KIND[t.kind]) t = addTrack('audio', base.slice(0, 24));
    proj.clips.push(fixClip({ id: proj.nextId++, track: t.id, type: 'audio', file, name: base, start: Math.max(0, proj.cursor), off: 0, len: (d.length >> 1) / rate }));
    sync(); save(true);
  }

  // ---------------- the effects library ----------------
  function addFx(id, trackId, at) {
    const fx = FX_LIST.find((f) => f.id === id);
    if (!fx) throw new Error('unknown effect');
    const rate = rateNow(), bpm = Math.round(proj.bpm), beats = proj.beats;
    const file = fx.sync ? `fx ${id} ${bpm} bpm ${beats}.wav` : `fx ${id}.wav`;
    if (!fs.existsSync(path.join(projDir(), 'takes', file))) {
      const d = makeFx(id, rate, bpm, beats);
      fs.mkdirSync(path.join(projDir(), 'takes'), { recursive: true });
      writeWav(path.join(projDir(), 'takes', file), d, rate);
      bufs.set(file, { src: { rate, d }, rate, d: shared(d), peaks: peaksOf(d, rate) });
    }
    remember();
    let t = proj.tracks.find((x) => x.id === trackId && x.kind === 'fx') || proj.tracks.find((x) => x.kind === 'fx');
    if (!t) t = addTrack('fx');
    const len = fileSec(file), where = Number.isFinite(at) ? Math.max(0, at) : proj.cursor;
    // a reverse cymbal, a riser or a roll leads INTO the cursor: it ends (peaks) right there
    const start = fx.lead ? Math.max(0, where - fx.sync * beats * 60 / proj.bpm) : where;
    const clip = fixClip({ id: proj.nextId++, track: t.id, type: 'audio', file, name: fxName(id), start, off: 0, len });
    proj.clips.push(clip);
    sync(); save(true);
    return clip;
  }
  const FX_NAMES = { crash: ['Činel', 'Crash'], revcrash: ['Reverzný činel', 'Reverse crash'], whooshup: ['Whoosh hore', 'Whoosh up'], whooshdown: ['Whoosh dole', 'Whoosh down'],
    riser: ['Riser (2 takty)', 'Riser (2 bars)'], downlifter: ['Downlifter', 'Downlifter'], impact: ['Úder (impact)', 'Impact'], subdrop: ['Sub drop', 'Sub drop'],
    snareroll: ['Vírenie (2 takty)', 'Snare roll (2 bars)'], laser: ['Laser', 'Laser'], chime: ['Zvončeky', 'Chimes'], gong: ['Gong', 'Gong'] };
  const fxName = (id) => T(FX_NAMES[id][0], FX_NAMES[id][1]);
  const pvCache = new Map();
  function previewFx(id) { // hear an effect from the library before adding it (straight to the output, no transport)
    if (!id) { mix.preview(null); opts.toWorker({ type: 'studio-preview', d: null }); return; }
    if (!FX_LIST.some((f) => f.id === id)) throw new Error('unknown effect');
    if (!opts.stream()) throw new Error(T('Najprv zapni zvuk.', 'Turn the sound on first.'));
    const rate = rateNow(), key = `${id}|${rate}|${Math.round(proj.bpm)}|${proj.beats}`;
    if (!pvCache.has(key)) pvCache.set(key, shared(makeFx(id, rate, Math.round(proj.bpm), proj.beats)));
    const d = pvCache.get(key);
    mix.preview(d); opts.toWorker({ type: 'studio-preview', d });
    liveT = performance.now();
  }

  function previewPattern(p, kitName) { // hear a drum pattern from the library before adding it (straight to the output)
    if (!opts.stream()) throw new Error(T('Najprv zapni zvuk.', 'Turn the sound on first.'));
    const pat = cleanPattern(p), rate = rateNow(), kit = makeKit(KIT_NAMES.includes(kitName) ? kitName : 'rock', rate);
    const stepSec = 60 / proj.bpm / pat.div, P = pat.steps * stepSec, reps = P < 3 ? 2 : 1, sw = pat.swing / 100 * stepSec / 3;
    const ev = [];
    for (let r = 0; r < reps; r++) for (const [lane, step, vel] of pat.hits) ev.push([Math.round((r * P + step * stepSec + (step % 2 ? sw : 0)) * rate), lane, vel]);
    ev.sort((a, b) => a[0] - b[0]);
    const n = Math.ceil((reps * P + 1.2) * rate), L = new Float32Array(n), R = new Float32Array(n), dr = new Drums();
    dr.setKit(kit);
    for (let i = 0, e = 0; i < n; i += 128) {
      const k = Math.min(128, n - i);
      while (e < ev.length && ev[e][0] < i + k) { dr.trigger(ev[e][1], ev[e][2], ev[e][0] - i); e++; }
      dr.render(L.subarray(i, i + k), R.subarray(i, i + k), k);
    }
    const d = new Float32Array(new SharedArrayBuffer(8 * n));
    for (let i = 0; i < n; i++) { d[2 * i] = L[i] * 0.8; d[2 * i + 1] = R[i] * 0.8; }
    mix.preview(d); opts.toWorker({ type: 'studio-preview', d });
    liveT = performance.now();
  }

  // ---------------- tabs ----------------
  function tabStart(m) {
    const S = opts.stream();
    if (!S) throw new Error(T('Najprv zapni zvuk – tab hrá cez zvukovku.', 'Turn the sound on first – the tab plays through the sound card.'));
    if (c[C.PLAY]) pause();
    const doc = cleanTab(m.doc), speed = num(m.speed, 0.25, 1, 1), rate = S.rate;
    const { ev, stepSec, total } = tabEvents(doc, rate, speed);
    const amp = m.amp !== false;
    const song = { rate, master: 1, rev: proj.rev, dly: { sec: 0.3, fb: 0.2 }, tracks: [{ id: -7, kind: 'keys', idx: 0, toAmp: amp, gl: amp ? 0.42 : 1.2, gr: amp ? 0.42 : 1.2,
      sr: amp ? 0 : 0.12, sd: 0, fx: {}, tune: null, inst: doc.tuning === 'bass' ? 'bass' : amp ? 'eguitar' : 'guitar', clips: [], ev }] };
    mode = 'tab';
    const from = Math.max(0, num(m.from, 0, 1e5, 0)), stepF = stepSec * rate, bar = Math.round(stepF * doc.div * doc.beats);
    tab = { doc, song, stepSec, total, from: from * stepSec };
    sendSong(song, rate);
    c[C.BPM] = doc.bpm * speed; c[C.BEATS] = doc.beats; c[C.METRO] = m.metro ? 1 : 0; c[C.METRO_VOL] = proj.metroVol || 0.5; c[C.RATE] = rate;
    const la = Array.isArray(m.loop) ? m.loop : null;
    c[C.LOOP] = la && la[1] > la[0] ? 1 : 0; c[C.LOOP_A] = la ? Math.round(la[0] * stepF) : 0; c[C.LOOP_B] = la ? Math.round(la[1] * stepF) : 0;
    c[C.MON] = 0; c[C.AMP_MUTE] = 0;
    const startF = Math.round(from * stepF);
    c[C.CI_END] = m.countIn ? startF : -Infinity;
    c[C.POS] = m.countIn ? startF - bar : startF;
    c[C.SEEK] += 1; c[C.WRAPS] = 0;
    c[C.PLAY] = 1;
    emitPos();
  }
  function tabStop() {
    if (mode !== 'tab') return;
    c[C.PLAY] = 0; c[C.CI_END] = -Infinity;
    mode = 'song'; tab = null;
    applyCtl(); sync();
    emitPos();
  }

  // ---------------- commands from the page ----------------
  function live(m) { // notes from the PC keyboard / MIDI / drum pads: no state is sent back (fast)
    const t = proj && proj.tracks.find((x) => x.id === m.track);
    if (!t) return { ok: false };
    liveT = performance.now();
    const type = m.e === 'on' ? EV.ON : m.e === 'off' ? EV.OFF : m.e === 'sus' ? EV.SUS : m.e === 'hit' ? EV.DRUM : m.e === 'panic' ? -1 : 0;
    if (!type) return { ok: false };
    const n = num(m.n, 0, 127, 60) | 0, v = num(m.v, 0, 1, 0.8);
    mix.live(t.id, type, type === EV.SUS ? (m.v ? 1 : 0) : n, v);
    opts.toWorker({ type: 'studio-live', track: t.id, e: type, a: type === EV.SUS ? (m.v ? 1 : 0) : n, b: v });
    if (take && take.src === 2 && take.track === t.id) { // recording notes
      const at = posSec();
      if (type === EV.ON) { if (take.open.has(n)) take.notes.push([take.open.get(n).t, Math.max(0.03, at - take.open.get(n).t), n, take.open.get(n).v]); take.open.set(n, { t: at, v }); }
      else if (type === EV.OFF && take.open.has(n)) { const o = take.open.get(n); take.open.delete(n); take.notes.push([o.t, Math.max(0.03, at - o.t), n, o.v]); }
    }
    return { ok: true };
  }
  function command(m) {
    if (m.op === 'live') return live(m);
    ensure();
    const op = m.op;
    const track = (id) => proj.tracks.find((t) => t.id === id);
    const clip = (id) => proj.clips.find((k) => k.id === id);
    let extra = {}, quiet = false;
    switch (op) {
      case 'state': quiet = true; break;
      case 'view': view = ['studio', 'tabs'].includes(m.v) ? m.v : 'amp'; if (view !== 'tabs' && mode === 'tab') tabStop(); applyCtl(); quiet = true; break;
      case 'new': open(m.name, true); break;
      case 'open': open(m.name); break;
      case 'rename': {
        const name = safeName(m.name);
        if (!name || name === dirName) break;
        if (c[C.PLAY]) pause();
        if (fs.existsSync(path.join(root, name))) throw new Error(T('Projekt s týmto názvom už existuje.', 'A project with this name already exists.'));
        save(true);
        fs.renameSync(projDir(), path.join(root, name));
        dirName = name; proj.name = name; save(true);
        try { fs.writeFileSync(path.join(root, 'last.txt'), name); } catch (e) { /* ignore */ }
        break;
      }
      case 'set':
        if ('bpm' in m) {
          const nb = num(m.bpm, 30, 300, proj.bpm);
          if (nb !== proj.bpm) { // notes, patterns, markers and the loop stay on their beats; recorded audio stays put
            remember();
            const r = proj.bpm / nb;
            for (const k of proj.clips) if (k.type !== 'audio') { k.start *= r; k.len *= r; k.off *= r; k.loop *= r; }
            for (const mk of proj.marks) mk.t *= r;
            proj.loop.a *= r; proj.loop.b *= r;
            proj.bpm = nb;
          }
        }
        if ('beats' in m) proj.beats = num(m.beats, 1, 12, proj.beats) | 0;
        if ('metro' in m) proj.metro = !!m.metro;
        if ('countIn' in m) proj.countIn = !!m.countIn;
        if ('metroVol' in m) proj.metroVol = num(m.metroVol, 0, 1, proj.metroVol);
        if ('latComp' in m) proj.latComp = num(m.latComp, -500, 500, proj.latComp);
        if ('zoom' in m) proj.zoom = num(m.zoom, 5, 800, proj.zoom);
        if ('master' in m) proj.master = num(m.master, -30, 6, proj.master);
        if (m.rev) proj.rev = { size: num(m.rev.size, 0, 1, proj.rev.size), damp: num(m.rev.damp, 0, 1, proj.rev.damp) };
        if (m.dly) proj.dly = { div: DLY_DIV[m.dly.div] ? m.dly.div : proj.dly.div, fb: num(m.dly.fb, 0, 0.85, proj.dly.fb) };
        applyCtl(); sync(); save();
        if ('zoom' in m && Object.keys(m).length === 2) quiet = true;
        break;
      case 'loop': {
        const a = num(m.a, 0, 36000, proj.loop.a), b = num(m.b, 0, 36000, proj.loop.b);
        proj.loop = { on: 'on' in m ? !!m.on : proj.loop.on, a: Math.min(a, b), b: Math.max(a, b) };
        if (proj.loop.b - proj.loop.a < 0.1) proj.loop.on = false;
        applyCtl(); save();
        break;
      }
      case 'cursor':
        if (c[C.PLAY] && mode === 'song') { const was = !!take; pause(); proj.cursor = num(m.t, 0, 36000, 0); if (!was) play(false); }
        else proj.cursor = num(m.t, 0, 36000, 0);
        save();
        break;
      case 'play': play(false); break;
      case 'record': {
        if (c[C.PLAY]) pause();
        const a = armed();
        if (!a) throw new Error(T('Vyber stopu na nahrávanie (tlačidlo ● pri stope).', 'Pick a track to record on (the ● button of a track).'));
        if (a.kind === 'drums') throw new Error(T('Bicie sa nenahrávajú – skladajú sa z rytmov. Pridaj rytmus tlačidlom + Rytmus.', 'Drums are not recorded – they are made of patterns. Add one with + Pattern.'));
        if (a.kind === 'fx') throw new Error(T('Na stopu efektov sa nenahráva – zvuky pridáš z knižnice efektov.', 'The effects track is not recorded – add sounds from the effects library.'));
        if (m.preset && (a.kind === 'guitar' || a.kind === 'bass')) a.preset = { name: String(m.preset.name || '').slice(0, 80), params: m.preset.params };
        play(true);
        break;
      }
      case 'pause': extra.take = pause(); break;
      case 'home': if (c[C.PLAY]) pause(); proj.cursor = 0; save(); break;
      case 'track-add': {
        remember();
        const kind = KINDS.includes(m.kind) ? m.kind : 'guitar';
        const t = addTrack(kind, m.name);
        if (!track(proj.arm) || ['guitar', 'bass', 'voice', 'keys'].includes(kind)) proj.arm = ['drums', 'fx'].includes(kind) ? proj.arm : t.id;
        if (!track(proj.arm)) proj.arm = t.id;
        extra.id = t.id;
        applyCtl(); sync(); save();
        break;
      }
      case 'track-set': {
        const t = track(m.id); if (!t) break;
        const undoable = ['name', 'kind', 'inst', 'kit', 'fx', 'inCh', 'mon', 'preset'].some((k) => k in m);
        if (undoable && !m.noUndo) remember(); // a slider sends noUndo while it is dragged: one undo step per drag
        if ('name' in m) t.name = String(m.name).slice(0, 30);
        if ('vol' in m) t.vol = num(m.vol, -60, 6, t.vol);
        if ('pan' in m) t.pan = num(m.pan, -1, 1, t.pan);
        if ('mute' in m) t.mute = !!m.mute;
        if ('solo' in m) t.solo = !!m.solo;
        if ('inst' in m && INSTRUMENTS[m.inst]) t.inst = m.inst;
        if ('kit' in m && KIT_NAMES.includes(m.kit)) t.kit = m.kit;
        if ('inCh' in m) t.inCh = [0, 1, 2].includes(m.inCh) ? m.inCh : t.inCh;
        if ('mon' in m) t.mon = !!m.mon;
        if ('reamp' in m) t.reamp = !!m.reamp && AMP_KINDS.includes(t.kind);
        if ('preset' in m) t.preset = m.preset ? { name: String(m.preset.name || '').slice(0, 80), params: m.preset.params } : undefined;
        if (m.fx) {
          const f = m.fx, x = t.fx;
          if (f.eq) x.eq = { on: 'on' in f.eq ? !!f.eq.on : x.eq.on, hp: num(f.eq.hp, 0, 400, x.eq.hp), lo: num(f.eq.lo, -15, 15, x.eq.lo), mid: num(f.eq.mid, -15, 15, x.eq.mid), mf: num(f.eq.mf, 200, 6000, x.eq.mf), hi: num(f.eq.hi, -15, 15, x.eq.hi) };
          if (f.comp) x.comp = { on: 'on' in f.comp ? !!f.comp.on : x.comp.on, amt: num(f.comp.amt, 0, 1, x.comp.amt) };
          if (f.chorus) x.chorus = { on: 'on' in f.chorus ? !!f.chorus.on : x.chorus.on, amt: num(f.chorus.amt, 0, 1, x.chorus.amt) };
          if (f.tune) x.tune = { on: 'on' in f.tune ? !!f.tune.on : x.tune.on, key: KEYS.includes(f.tune.key) ? f.tune.key : x.tune.key, scale: SCALES[f.tune.scale] ? f.tune.scale : x.tune.scale, speed: num(f.tune.speed, 0, 1, x.tune.speed), amt: num(f.tune.amt, 0, 1, x.tune.amt) };
          if ('rev' in f) x.rev = num(f.rev, 0, 1, x.rev);
          if ('dly' in f) x.dly = num(f.dly, 0, 1, x.dly);
        }
        applyCtl(); sync(); save();
        break;
      }
      case 'track-move': { // drag a track up/down
        const i = proj.tracks.findIndex((t) => t.id === m.id), j = num(m.to, 0, proj.tracks.length - 1, i);
        if (i < 0 || i === j) break;
        remember();
        const [t] = proj.tracks.splice(i, 1); proj.tracks.splice(j, 0, t);
        sync(); save();
        break;
      }
      case 'track-del': {
        if (c[C.REC] && take && take.track === m.id) pause();
        remember();
        proj.tracks = proj.tracks.filter((t) => t.id !== m.id);
        proj.clips = proj.clips.filter((k) => k.track !== m.id);
        if (proj.arm === m.id) { const a = proj.tracks.find((t) => !['drums', 'fx'].includes(t.kind)); proj.arm = a ? a.id : 0; }
        applyCtl(); sync(); save();
        break;
      }
      case 'arm': if (track(m.id) && !c[C.REC]) { proj.arm = m.id; applyCtl(); save(); } break;
      case 'clip-add': { // an empty pattern or notes clip, or one from the pattern library
        const t = track(m.track);
        if (!t || !['drums', 'keys'].includes(t.kind)) throw new Error(T('Rytmy patria na stopu bicích, noty na stopu kláves.', 'Patterns go on a drums track, notes on a keys track.'));
        remember();
        const bar = 60 / proj.bpm * proj.beats, bars = num(m.bars, 1, 64, t.kind === 'drums' ? 2 : 4);
        const start = num(m.start, 0, 36000, proj.cursor);
        const k = { id: proj.nextId++, track: t.id, type: t.kind === 'drums' ? 'drums' : 'notes', name: String(m.name || (t.kind === 'drums' ? T('Rytmus', 'Pattern') : T('Noty', 'Notes'))).slice(0, 40), start, off: 0, len: bars * bar, loop: 0 };
        if (k.type === 'drums') { k.pat = cleanPattern(m.pat || { steps: proj.beats * 4, div: 4, hits: [] }); if (!m.bars) k.len = Math.max(bar, k.pat.steps * (60 / proj.bpm) / k.pat.div); }
        else k.notes = cleanNotes(m.notes);
        if (m.replace) cutOut(t.id, k.start, k.start + k.len);
        proj.clips.push(fixClip(k));
        extra.id = k.id;
        sync(); save();
        break;
      }
      case 'band': { // the backing band (src/studio_band.js): new drums / keys tracks with their clips, one undo step
        const list = (Array.isArray(m.tracks) ? m.tracks : []).filter((x) => x && Array.isArray(x.clips)).slice(0, 3);
        if (!list.length) break;
        if (proj.tracks.length + list.length > MAX_TRACKS) throw new Error(T('Na kapelu treba {n} voľné stopy (najviac 16 stôp).', 'The band needs {n} free tracks (16 tracks at most).').replace('{n}', list.length));
        remember();
        extra.ids = [];
        for (const x of list) {
          const kind = x.kind === 'drums' ? 'drums' : 'keys', t = addTrack(kind, x.name);
          if (kind === 'keys' && INSTRUMENTS[x.inst]) t.inst = x.inst;
          if (kind === 'drums' && KIT_NAMES.includes(x.kit)) t.kit = x.kit;
          if ('vol' in x) t.vol = num(x.vol, -60, 6, t.vol);
          for (const c of x.clips.slice(0, 400)) {
            const k = { id: proj.nextId++, track: t.id, type: kind === 'drums' ? 'drums' : 'notes', name: String(c.name || kindName(kind)).slice(0, 40), start: num(c.start, 0, 36000, 0), off: 0, len: num(c.len, 0.05, 36000, 1), loop: 0 };
            if (k.type === 'drums') k.pat = cleanPattern(c.pat); else k.notes = cleanNotes(c.notes);
            proj.clips.push(fixClip(k));
          }
          extra.ids.push(t.id);
        }
        applyCtl(); sync(); save();
        break;
      }
      case 'clip-set': {
        const k = clip(m.id); if (!k) break;
        if (!m.noUndo) remember();
        if ('name' in m) k.name = String(m.name).slice(0, 40);
        if ('start' in m) k.start = num(m.start, 0, 36000, k.start);
        if ('track' in m) { const t = track(m.track); if (t && (ENGINE_KIND[t.kind] || 'audio') === (k.type === 'drums' ? 'drums' : k.type === 'notes' ? 'keys' : 'audio')) k.track = m.track; }
        if ('trimL' in m) { const d = num(m.trimL, k.type === 'audio' ? -k.off : -k.off, k.len - 0.05, 0); k.start += d; k.off += d; k.len -= d; if (k.start < 0) { k.off -= k.start; k.len += k.start; k.start = 0; } if (k.loop) k.loop = Math.max(k.len, k.loop - d); }
        if ('len' in m) { const max = k.type === 'audio' ? fileSec(k.file) - k.off : 36000; k.len = num(m.len, 0.05, max, k.len); if (k.loop && k.loop < k.len) k.loop = 0; }
        if ('loop' in m) k.loop = num(m.loop, 0, 36000, 0) > k.len + 0.01 ? num(m.loop, 0, 36000, 0) : 0;
        if ('gain' in m) k.gain = num(m.gain, -30, 12, k.gain);
        if ('fadeIn' in m) k.fadeIn = num(m.fadeIn, 0, (k.loop || k.len), k.fadeIn);
        if ('fadeOut' in m) k.fadeOut = num(m.fadeOut, 0, (k.loop || k.len), k.fadeOut);
        if ('rev' in m) k.rev = !!m.rev;
        if ('pat' in m && k.type === 'drums') k.pat = cleanPattern(m.pat);
        if ('notes' in m && k.type === 'notes') k.notes = cleanNotes(m.notes);
        sync(); save();
        break;
      }
      case 'clip-take': { // choose which take of a part plays
        const k = clip(m.id); if (!k || !k.takes) break;
        const i = num(m.i, 0, k.takes.length - 1, k.ti) | 0, x = k.takes[i];
        remember();
        const end = k.start + k.len;
        let off = k.start - x.at, start = k.start;
        if (off < 0) { start = x.at; off = 0; }
        const len = Math.min(end - start, fileSec(x.file) - off);
        if (len < 0.05) throw new Error(T('Tento take tu nemá zvuk.', 'This take has no sound here.'));
        Object.assign(k, { ti: i, file: x.file, name: x.name, start, off, len });
        sync(); save();
        break;
      }
      case 'take-del': {
        const k = clip(m.id); if (!k || !k.takes || k.takes.length < 2) break;
        const i = num(m.i, 0, k.takes.length - 1, -1) | 0;
        if (i === k.ti) throw new Error(T('Práve hrajúci take sa zmazať nedá – najprv vyber iný.', 'The take that plays cannot be removed – pick another one first.'));
        remember();
        k.takes.splice(i, 1);
        if (i < k.ti) k.ti--;
        if (k.takes.length < 2) { delete k.takes; delete k.ti; }
        save();
        break;
      }
      case 'clip-dup': {
        const k = clip(m.id); if (!k) break;
        remember();
        const n = { ...clone(k), id: proj.nextId++, start: num(m.start, 0, 36000, clipEnd(k)) };
        if ('track' in m && track(m.track)) n.track = m.track;
        proj.clips.push(n); extra.id = n.id;
        sync(); save();
        break;
      }
      case 'clip-del': remember(); proj.clips = proj.clips.filter((k) => k.id !== m.id); sync(); save(); break;
      case 'clip-split': {
        const k = clip(m.id), t = Number(m.t);
        if (!k || !(t > k.start + 0.01 && t < clipEnd(k) - 0.01)) break;
        remember();
        if (k.loop) { // split a repeated clip: two repeated clips
          const left = t - k.start, ph = left % k.len;
          proj.clips.push({ ...clone(k), id: proj.nextId++, start: t, off: k.off + ph, len: k.len - ph > 0.01 ? Math.min(k.len - ph, clipEnd(k) - t) : k.len, loop: 0 });
          k.loop = left > k.len ? left : 0; if (!k.loop) k.len = left;
        } else {
          const left = t - k.start;
          proj.clips.push({ ...clone(k), id: proj.nextId++, start: t, off: k.off + left, len: k.len - left, fadeIn: 0 });
          k.len = left; if (k.type === 'audio') k.fadeOut = 0;
        }
        sync(); save();
        break;
      }
      case 'mark-add': {
        remember();
        const mk = { id: proj.nextId++, t: num(m.t, 0, 36000, proj.cursor), name: String(m.name || T('Značka', 'Marker')).slice(0, 24) };
        proj.marks.push(mk); proj.marks.sort((a, b) => a.t - b.t);
        extra.id = mk.id;
        save();
        break;
      }
      case 'mark-set': {
        const mk = proj.marks.find((x) => x.id === m.id); if (!mk) break;
        remember();
        if ('t' in m) mk.t = num(m.t, 0, 36000, mk.t);
        if ('name' in m) mk.name = String(m.name).slice(0, 24);
        proj.marks.sort((a, b) => a.t - b.t);
        save();
        break;
      }
      case 'mark-del': remember(); proj.marks = proj.marks.filter((x) => x.id !== m.id); save(); break;
      case 'fx-add': extra.id = addFx(String(m.id), m.track, Number(m.t)).id; break;
      case 'fx-preview': previewFx(m.id ? String(m.id) : null); quiet = true; break;
      case 'pat-preview': previewPattern(m.pat, m.kit); quiet = true; break;
      case 'undo': restore(hist.undo, hist.redo); break;
      case 'redo': restore(hist.redo, hist.undo); break;
      case 'export': { const r = exportMix(String(m.fmt || 'wav')); if (r && r.then) return r.then((x) => ({ ...state(), exported: x })); extra.exported = r; break; }
      case 'reamp': return bake(m).then((x) => { const s = state(); emit('studioState', s); return { ...s, reamped: x }; });
      case 'reveal': extra.ok = opts.reveal(m.file || projDir()); quiet = true; break;
      // tabs
      case 'tab-open': extra.doc = tabs.load(m.name); quiet = true; break;
      case 'tab-new': {
        const name = safeTabName(m.name);
        if (!name) throw new Error(T('Zlý názov tabu.', 'Bad tab name.'));
        if (tabs.exists(name)) throw new Error(T('Tab s týmto názvom už existuje.', 'A tab with this name already exists.'));
        extra.doc = tabs.save(m.doc ? { ...m.doc, name } : blankTab(name, Math.round(proj.bpm), proj.beats));
        break;
      }
      case 'tab-save': {
        const doc = cleanTab(m.doc);
        if (m.from && safeTabName(m.from) !== doc.name) {
          if (tabs.exists(doc.name)) throw new Error(T('Tab s týmto názvom už existuje.', 'A tab with this name already exists.'));
          if (tabs.exists(m.from)) tabs.rename(m.from, doc.name);
        }
        extra.doc = tabs.save(doc);
        quiet = !m.from;
        break;
      }
      case 'tab-del': tabs.remove(m.name); break;
      case 'tab-play': tabStart(m); quiet = true; break;
      case 'tab-stop': tabStop(); quiet = true; break;
      case 'tab-text': {
        const doc = cleanTab(m.doc);
        fs.mkdirSync(tabs.dir, { recursive: true });
        const file = path.join(tabs.dir, doc.name + '.txt');
        fs.writeFileSync(file, '﻿' + tabText(doc, opts.lang ? opts.lang() : 'sk'), 'utf8');
        extra.file = file; extra.name = path.basename(file);
        opts.reveal(file);
        quiet = true;
        break;
      }
      case 'tab-from-clip': {
        const k = clip(m.id);
        if (!k || k.type !== 'audio') throw new Error(T('Vyber nahraný klip s gitarou.', 'Pick a recorded guitar clip.'));
        const b = loadBuf(k.file);
        if (!b) throw new Error(T('Nahrávka sa nedá prečítať.', 'The recording cannot be read.'));
        const r = transcribe(b.src.d, b.src.rate, { bpm: proj.bpm, beats: proj.beats, from: k.off, len: k.len });
        if (!r.notes.length) throw new Error(T('V klipe som nenašiel tóny, ktoré by sa dali zapísať (najlepšie ide čistý zvuk a jednotlivé tóny).', 'No notes found in the clip (clean single notes work best).'));
        let name = safeTabName(T('Tab z ', 'Tab from ') + (k.name || 'take'));
        for (let i = 2; tabs.exists(name); i++) name = safeTabName(T('Tab z ', 'Tab from ') + (k.name || 'take') + ` (${i})`);
        extra.doc = tabs.save({ ...blankTab(name, Math.round(proj.bpm), proj.beats), bars: r.bars, notes: r.notes });
        break;
      }
      default: throw new Error('unknown studio command: ' + op);
    }
    if (m.quiet) quiet = true; // the page sends many small changes while a control is dragged
    const s = state();
    if (!quiet) emit('studioState', s);
    return { ...s, ...extra };
  }

  return { command, tick, peaks, importAudio, onStreamStop, onStreamStart, sync, shared: sh, mix, root: () => root, isPlaying: () => !!c[C.PLAY], emitState, tabsDir: () => tabs.dir };
}
