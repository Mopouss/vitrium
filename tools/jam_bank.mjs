// Builds src/jam_bank.js: the recorded instruments the Jam plays (all CC0 1.0):
//   drums  – Big Rusty Drums by Karoryfer Samples (github.com/sfzinstruments/karoryfer.big-rusty-drums)
//   bass   – Bass Guitar YR, picked + finger, by Andrea Biasior / FreePats (github.com/freepats/electric-bass-YR)
//   guitar – Electric Guitar FSBS direct (DI) by FreePats (github.com/freepats/electric-guitar-FSBS-direct): power
//            chords built from its single notes, played through Vitrium's own chain (LiveChain) with the factory
//            presets "Classic rock" and "Metallica – Master of Puppets", as a guitarist would record them.
// Everything is cut, mixed to mono and put one after another into ONE Ogg Opus stream (base64) with an index, so the
// page decodes it in one call. Run (needs ffmpeg and the downloaded packs):
//   node tools/jam_bank.mjs <folder with x_guitar, x_bass_pick, x_bass_finger, drums>
// Copyright (C) 2026 the Vitrium authors. GNU GPL v3 or later (see LICENSE).
import fs from 'fs';
import os from 'os';
import path from 'path';
import { execFileSync } from 'child_process';
import { createRequire } from 'module';
import { fileURLToPath, pathToFileURL } from 'url';
import { LiveChain, extractWorkletSource } from '../live/dsp_host.mjs';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const DL = process.argv[2];
if (!DL || !fs.existsSync(DL)) { console.error('usage: node tools/jam_bank.mjs <download folder>'); process.exit(1); }
const FS = 48000;
const one = (pat) => { const d = path.dirname(pat), b = path.basename(pat); const hit = fs.readdirSync(d).find((f) => f.startsWith(b)); if (!hit) throw new Error('missing ' + pat); return path.join(d, hit); };
const read = (f) => { const b = execFileSync('ffmpeg', ['-v', 'error', '-i', f, '-f', 'f32le', '-ac', '1', '-ar', String(FS), '-'], { maxBuffer: 1 << 28 }); return new Float32Array(b.buffer, b.byteOffset, b.length >> 2).slice(); };
const peak = (x) => { let p = 0; for (const v of x) p = Math.max(p, Math.abs(v)); return p; };
const onset = (x, th = 0.02) => { const p = peak(x) * th; let i = 0; while (i < x.length && Math.abs(x[i]) < p) i++; return Math.max(0, i - Math.round(0.0015 * FS)); };
const cut = (x, from, sec, fade = 0.04) => { const n = Math.min(x.length - from, Math.round(sec * FS)), y = x.slice(from, from + n), f = Math.round(fade * FS); for (let i = 0; i < f && i < n; i++) y[n - 1 - i] *= i / f; return y; };
const mix = (parts) => { const n = Math.max(...parts.map(([x]) => x.length)), y = new Float32Array(n); for (const [x, g] of parts) for (let i = 0; i < x.length; i++) y[i] += x[i] * g; return y; };

const out = []; // [name, Float32Array]
const put = (name, x) => out.push([name, x]);

// --- drums: close mic + overheads of the same hit, a few velocity layers, two round robins each ---
const D = path.join(DL, 'drums', 'Samples');
const drum = (name, dir, pre, mics, layers, rrs, sec) => {
  const set = [];
  for (const vl of layers) for (const rr of rrs) {
    const m = mix(mics.map(([mic, g]) => [read(path.join(D, dir, mic, `${pre}_vl${vl}_rr${rr}.flac`)), g]));
    set.push([`${name}${vl}_${rr}`, m]);
  }
  const at = set.map(([, m]) => onset(m));
  set.forEach(([n, m], k) => put(n, cut(m, at[k], sec, Math.min(0.08, sec / 4))));
};
drum('kick', 'kick_24/kick', 'k', [['kick', 1], ['oh', 0.45]], [5, 9, 14], [1, 2], 0.7);
drum('snare', 'snare_14/center', 'sn_center', [['top', 1], ['btm', 0.35], ['oh', 0.6]], [4, 7, 10], [1, 2], 0.9);
drum('rims', 'snare_14/rimshot', 'sn_rims', [['top', 1], ['oh', 0.6]], [6], [1, 2], 0.9);
drum('stick', 'snare_14/sidestick', 'sn_ss', [['top', 1], ['oh', 0.6]], [3], [1, 2], 0.45);
drum('hatc', 'hihat_14/tc', 'ht_tc', [['cl', 1], ['oh', 0.6]], [3, 5, 8], [1, 2], 0.3);
drum('hatho', 'hihat_14/ho', 'ht_ho', [['cl', 1], ['oh', 0.6]], [3], [1, 2], 0.7);
drum('hato', 'hihat_14/open', 'ht_open', [['cl', 1]], [5], [1, 2], 1.3);
drum('crash', 'crash_17/cr', 'cr', [['cl', 1], ['oh', 0.8]], [5], [1, 2], 3.2);

// --- bass: one sample per note E1..E2, picked and finger ---
const NOTE = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
for (const [kind, dir] of [['bp', 'x_bass_pick'], ['bf', 'x_bass_finger']]) {
  const base = fs.readdirSync(path.join(DL, dir))[0], sd = path.join(DL, dir, base, 'samples', kind === 'bp' ? 'pick' : 'finger');
  for (let m = 28; m <= 40; m++) {
    const f = path.join(sd, (m === 40 ? 'E2' : NOTE[m % 12]) + '.flac'); if (!fs.existsSync(f)) continue; // finger: E1..D#2
    const x = read(f);
    put(`${kind}${m}`, cut(x, onset(x, 0.01), 2.4, 0.3));
  }
}

// --- guitar: power chords from the DI notes, through Vitrium's chain ---
const gdir = path.join(DL, 'x_guitar'), gbase = fs.readdirSync(gdir)[0], gs = path.join(gdir, gbase, 'samples', 'bridge');
const NM = (s) => { const r = /^([A-G]#?)(\d)$/.exec(s); return 12 * (+r[2] + 1) + NOTE.indexOf(r[1]); };
const di = {}; // midi -> file stem (the louder takes)
for (const f of fs.readdirSync(gs)) { const r = /^([A-G]#?\d)_s(\d)_(\d\d)\.flac$/.exec(f); if (r) di[NM(r[1])] = `${r[1]}_s${r[2]}`; }
const diNotes = Object.keys(di).map(Number).sort((a, b) => a - b);
const diCache = {};
const diNote = (m, rr) => { // the nearest sampled note, resampled to m
  const s = diNotes.reduce((a, b) => (Math.abs(b - m) < Math.abs(a - m) ? b : a)), key = s + '_' + rr;
  if (!diCache[key]) { const x = read(path.join(gs, `${di[s]}_0${rr}.flac`)); diCache[key] = x.subarray(onset(x, 0.01)); }
  const x = diCache[key], r = Math.pow(2, (m - s) / 12), n = Math.floor((x.length - 2) / r), y = new Float32Array(Math.min(n, 4 * FS));
  for (let i = 0; i < y.length; i++) { const p = i * r, j = p | 0, f = p - j; y[i] = x[j] + (x[j + 1] - x[j]) * f; }
  return y;
};
const chordDI = (r, mute, take) => { // strummed low to high; the two takes use other round robins and a looser hand
  const ns = mute ? [r, r + 7] : [r, r + 7, r + 12], len = Math.round((mute ? 0.45 : 2.4) * FS), y = new Float32Array(len);
  ns.forEach((m, si) => {
    const x = diNote(m, 1 + ((si + take * 2) % 4)), off = Math.round(si * (mute ? 0.0025 : 0.007 + take * 0.003) * FS);
    let lp1 = 0, lp2 = 0;
    for (let i = 0; i + off < len && i < x.length; i++) {
      let v = x[i];
      if (mute) { // palm on the strings at the bridge: the top dies at once, the note in a moment
        const a = 0.12; lp1 += (v - lp1) * a; lp2 += (lp1 - lp2) * a; v = lp2 * 1.6 * Math.exp(-i / (0.07 * FS));
      }
      y[i + off] += v;
    }
  });
  const g = 0.45 / peak(y); for (let i = 0; i < len; i++) y[i] *= g;
  return y;
};

const require = createRequire(path.join(root, 'tests', 'test_app.mjs'));
const { chromium } = require('playwright');
const browser = await chromium.launch(), pg = await browser.newPage();
await pg.goto(pathToFileURL(path.join(root, 'Vitrium.html')).href);
await pg.waitForFunction(() => !!window.Vitrium);
const amp = async (match) => pg.evaluate((mt) => {
  const V = window.Vitrium, i = V.FACTORY.findIndex((p) => p.name.startsWith(mt));
  V.selectPreset('f:' + i);
  const p = V.workletParams(), st = V.getState();
  for (const k of ['doubler', 'delay', 'reverb', 'mod']) if (p[k]) p[k].on = false; // the Jam adds its own room; L and R are two takes
  const ir = st.cab.mode === 'sim' ? Array.from(V.buildIR(st.cab, 48000).ir) : null;
  return { name: V.FACTORY[i].name, p, ir };
}, match);
const src = extractWorkletSource(fs.readFileSync(path.join(root, 'Vitrium.html'), 'utf8'));
for (const [kind, match] of [['gr', 'Classic rock'], ['gm', 'Metallica – Master of Puppets']]) {
  const a = await amp(match);
  const segs = [], GAP = Math.round(0.8 * FS);
  for (let r = 40; r <= 51; r++) for (const mute of [false, true]) for (const take of [0, 1]) segs.push({ name: `${kind}${mute ? 'm' : 'o'}${r}_${take}`, x: chordDI(r, mute, take) });
  const total = segs.reduce((s, g) => s + g.x.length + GAP, GAP), d = new Float32Array(total * 2);
  let at = GAP; for (const g of segs) { g.at = at; for (let i = 0; i < g.x.length; i++) d[2 * (at + i)] = g.x[i]; at += g.x.length + GAP; } // guitar on input 1, as on most sound cards
  // the convolver prepares a cab IR in setImmediate steps: here they run before the audio does (as in studio_reamp.mjs)
  const later = [], si = globalThis.setImmediate; globalThis.setImmediate = (fn, ...x) => { later.push(() => fn(...x)); return 0; };
  const flush = () => { for (let k = 0; later.length && k < 1e6; k++) later.shift()(); };
  const ch = new LiveChain(src, FS); ch.onMeter = null; ch.setParams(a.p);
  if (a.ir) ch.setSimIR(Float32Array.from(a.ir));
  flush();
  const o = new Float32Array(total * 2), B = 512, ob = new Float32Array(2 * B);
  for (let k = 0; k < 50; k++) ch.process(new Float32Array(2 * B), 2, ob, 2, B); // settle (IR, smoothing)
  for (let i = 0; i < total; i += B) { const m = Math.min(B, total - i); ch.process(d.subarray(2 * i, 2 * (i + m)), 2, ob, 2, m); for (let j = 0; j < 2 * m; j++) o[2 * i + j] = ob[j] === ob[j] ? ob[j] : 0; if (later.length) flush(); }
  globalThis.setImmediate = si;
  const mono = new Float32Array(total); for (let i = 0; i < total; i++) mono[i] = (o[2 * i] + o[2 * i + 1]) * 0.5;
  let pk = 0; for (const g of segs) for (let i = 0; i < g.x.length; i++) pk = Math.max(pk, Math.abs(mono[g.at + i]));
  console.log(kind, a.name, 'cab', a.ir ? 'sim' : 'off', 'peak', pk.toFixed(3));
  for (const g of segs) { const y = mono.slice(g.at, g.at + g.x.length).map((v) => v / pk * 0.9); const f = Math.round(0.03 * FS); for (let i = 0; i < f; i++) y[y.length - 1 - i] *= i / f; put(g.name, y); }
}
await browser.close();

// --- one stream + index; each part normalised within its group so the Jam's levels stay as set in jamSynth ---
const groups = {};
for (const [n, x] of out) { const g = n.replace(/[\d_]+$/, '').replace(/^(b[pf]|g[rm][om]).*/, '$1'); (groups[g] = groups[g] || []).push(x); }
for (const g in groups) { const p = Math.max(...groups[g].map(peak)); for (const x of groups[g]) for (let i = 0; i < x.length; i++) x[i] *= 0.95 / p; }
const GAPS = Math.round(0.03 * FS), idx = {};
let n = GAPS; for (const [name, x] of out) { idx[name] = [n, x.length]; n += x.length + GAPS; }
const all = new Float32Array(n); for (const [name, x] of out) all.set(x, idx[name][0]);
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'jambank-')), raw = path.join(tmp, 'a.f32'), ogg = path.join(tmp, 'a.ogg');
fs.writeFileSync(raw, Buffer.from(all.buffer));
execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'f32le', '-ar', String(FS), '-ac', '1', '-i', raw, '-c:a', 'libopus', '-b:a', '48k', '-application', 'audio', ogg]);
const b64 = fs.readFileSync(ogg).toString('base64');
const js = `// Recorded instruments for the Jam (made by tools/jam_bank.mjs – do not edit). All CC0 1.0: drums Big Rusty Drums
// (Karoryfer Samples), bass Bass Guitar YR (Andrea Biasior / FreePats), guitar Electric Guitar FSBS direct (FreePats)
// played through Vitrium's chain. One Ogg Opus stream at ${FS} Hz; idx: name -> [start, length] in samples at ${FS} Hz.
const JAM_BANK = { rate: ${FS}, idx: ${JSON.stringify(idx)},
  ogg: '${b64}' };
`;
fs.writeFileSync(path.join(root, 'src', 'jam_bank.js'), js);
fs.rmSync(tmp, { recursive: true, force: true });
console.log('parts', out.length, 'seconds', (n / FS).toFixed(1), 'ogg KB', (b64.length * 0.75 / 1024).toFixed(0), 'js KB', (js.length / 1024).toFixed(0));
