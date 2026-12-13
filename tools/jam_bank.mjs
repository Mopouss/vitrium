// Builds src/jam_bank.js: the recorded instruments the Jam plays (all CC0 1.0):
//   drums  – Big Rusty Drums by Karoryfer Samples (github.com/sfzinstruments/karoryfer.big-rusty-drums): kick, snare,
//            hats, crash, ride, three toms
//   bass   – Bass Guitar YR, picked + finger, by Andrea Biasior / FreePats (github.com/freepats/electric-bass-YR)
//   guitar – Power Chords Std DI by Carbonthief (files.renoise.com/forum/downloads/Instruments/Carbonthief-Power_Chords_Std_DI):
//            real sustained and palm-muted power chords E..D#, two takes each (left / right), played through
//            Vitrium's own chain (LiveChain) with the factory presets "Classic rock" and "Metallica – Master of Puppets"
//   keys   – Upright Piano KW (FreePats, Kawai upright), Rock Organ Emulation (FreePats, from setBfree),
//            FM Piano 1 (FreePats, Yamaha DX7 electric piano from Hexter)
// Everything is cut, mixed to mono and put one after another into ONE Ogg Opus stream (base64) with an index, so the
// page decodes it in one call. Run (needs ffmpeg and the downloaded packs):
//   node tools/jam_bank.mjs <download folder> [more folders]   (holding drums, x_bass_pick, x_bass_finger, x_pc
//   (the .xrni unzipped), x_piano, x_organ, x_ep)
// Copyright (C) 2026 the Vitrium authors. GNU GPL v3 or later (see LICENSE).
import fs from 'fs';
import os from 'os';
import path from 'path';
import { execFileSync } from 'child_process';
import { createRequire } from 'module';
import { fileURLToPath, pathToFileURL } from 'url';
import { LiveChain, extractWorkletSource } from '../live/dsp_host.mjs';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const DLS = process.argv.slice(2);
if (!DLS.length || !DLS.every((d) => fs.existsSync(d))) { console.error('usage: node tools/jam_bank.mjs <download folder> [more folders]'); process.exit(1); }
const at = (sub) => { for (const d of DLS) if (fs.existsSync(path.join(d, sub))) return d; throw new Error('not found: ' + sub); };
const inner = (sub) => { const d = path.join(at(sub), sub); return path.join(d, fs.readdirSync(d).find((f) => fs.statSync(path.join(d, f)).isDirectory())); };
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
// the kit's folders: drums/Samples (the first download) and rusty/Samples (toms, ride and overheads fetched later)
const DR = DLS.flatMap((d) => [path.join(d, 'drums', 'Samples'), path.join(d, 'rusty', 'Samples')]).filter((d) => fs.existsSync(d));
const rusty = (rel) => { const f = DR.map((d) => path.join(d, rel)).find((f) => fs.existsSync(f)); if (!f) throw new Error('missing ' + rel); return f; };
const drum = (name, dir, pre, mics, layers, rrs, sec) => {
  const set = [];
  for (const vl of layers) for (const rr of rrs) {
    const m = mix(mics.map(([mic, g]) => [read(rusty(path.join(dir, mic, `${pre}_vl${vl}_rr${rr}.flac`))), g]));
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
drum('ride', 'ride_22/rd', 'rd', [['cl', 1], ['oh', 0.7]], [4, 7, 10], [1, 2], 2.2);
drum('tom0_', 'tom_14/center', 't14', [['cl', 1], ['oh', 0.6]], [3, 6], [1, 2], 1.2);
drum('tom1_', 'tom_15/center', 't15', [['cl', 1], ['oh', 0.6]], [3, 6], [1, 2], 1.3);
drum('tom2_', 'tom_18/center', 't18', [['cl', 1], ['oh', 0.6]], [3, 6], [1, 2], 1.5);

// --- bass: one sample per note E1..E2, picked and finger ---
const NOTE = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
for (const [kind, dir] of [['bp', 'x_bass_pick'], ['bf', 'x_bass_finger']]) {
  const sd = path.join(inner(dir), 'samples', kind === 'bp' ? 'pick' : 'finger');
  for (let m = 28; m <= 40; m++) {
    const f = path.join(sd, (m === 40 ? 'E2' : NOTE[m % 12]) + '.flac'); if (!fs.existsSync(f)) continue; // finger: E1..D#2
    const x = read(f);
    put(`${kind}${m}`, cut(x, onset(x, 0.01), 2.4, 0.3));
  }
}

// --- keys: one sample every few semitones (the Jam resamples to the notes between), mono ---
const NM = (s) => { const r = /^([A-G]#?)(\d)$/.exec(s); return 12 * (+r[2] + 1) + NOTE.indexOf(r[1]); };
const keys = (kind, dir, re, pick, sec, fade, range, loop) => {
  const sd = path.join(inner(dir), 'samples'), have = {};
  for (const f of fs.readdirSync(sd)) { const r = re.exec(f); if (r) (have[NM(r[1])] = have[NM(r[1])] || []).push([r[2], f]); }
  for (const m of Object.keys(have).map(Number).sort((x, y) => x - y)) {
    if (m < range[0] || m > range[1]) continue;
    const f = pick(have[m]); if (!f) continue;
    const x = read(path.join(sd, f)), o = onset(x, 0.01);
    if (!loop) { put(`${kind}${m}`, cut(x, o, sec, fade)); continue; }
    // organ: attack, then one second that loops without a click (its end crossfaded into its start)
    const a = Math.round(0.35 * FS), L = Math.round(1.0 * FS), X = Math.round(0.08 * FS), y = new Float32Array(a + L);
    for (let i = 0; i < a + L; i++) y[i] = x[o + i];
    for (let i = 0; i < X; i++) { const w = i / X; y[a + i] = x[o + a + i] * w + x[o + a + L + i] * (1 - w); }
    put(`${kind}${m}`, y); loops[`${kind}${m}`] = a;
  }
};
const loops = {};
keys('pn', 'x_piano', /^([A-G]#?\d)v([HL])\.flac$/, (l) => (l.find(([v]) => v === 'H') || l[0])[1], 3.0, 0.5, [40, 92]);
keys('or', 'x_organ', /^([A-G]#?\d)(L)\.wav$/, (l) => l[0][1].replace(/L\.wav$/, 'L.wav'), 0, 0, [38, 92], true);
keys('ep', 'x_ep', /^([A-G]#?\d)v(\d+)\.flac$/, (l) => (l.find(([v]) => v === '80') || l[0])[1], 2.6, 0.5, [40, 92]);

// --- guitar: the real power chords (DI), through Vitrium's chain ---
const PC = path.join(at('x_pc'), 'x_pc', 'SampleData'), PCN = ['E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B', 'C', 'C#', 'D', 'D#'];
const pcFile = (k, mute, take) => { const n = (mute ? 25 : 0) + 2 * k + take; return path.join(PC, `Sample${String(n).padStart(2, '0')} (${PCN[k]} ${take ? 'R' : 'L'}).flac`); };
const pcRaw = [];
for (let k = 0; k < 12; k++) for (const mute of [false, true]) for (const take of [0, 1]) { const x = read(pcFile(k, mute, take)); pcRaw.push({ k, mute, take, x: cut(x, onset(x, 0.02), mute ? 0.45 : 2.4, mute ? 0.06 : 0.3) }); }
const pcG = 0.45 / Math.max(...pcRaw.filter((c) => !c.mute).map((c) => peak(c.x))); // one gain for all: palm mutes keep their level
const chordDI = (r, mute, take) => { const c = pcRaw.find((q) => q.k === r - 40 && q.mute === mute && q.take === take); return c.x.map((v) => v * pcG); };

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
for (const [n, x] of out) { const g = n.replace(/[\d_]+$/, '').replace(/^(b[pf]|g[rm]).*/, '$1'); (groups[g] = groups[g] || []).push(x); }
for (const g in groups) { const p = Math.max(...groups[g].map(peak)); for (const x of groups[g]) for (let i = 0; i < x.length; i++) x[i] *= 0.95 / p; }
const GAPS = Math.round(0.03 * FS), idx = {};
let n = GAPS; for (const [name, x] of out) { idx[name] = loops[name] !== undefined ? [n, x.length, loops[name]] : [n, x.length]; n += x.length + GAPS; }
const all = new Float32Array(n); for (const [name, x] of out) all.set(x, idx[name][0]);
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'jambank-')), raw = path.join(tmp, 'a.f32'), ogg = path.join(tmp, 'a.ogg');
fs.writeFileSync(raw, Buffer.from(all.buffer));
execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'f32le', '-ar', String(FS), '-ac', '1', '-i', raw, '-c:a', 'libopus', '-b:a', '40k', '-vbr', 'constrained', '-application', 'audio', ogg]);
const b64 = fs.readFileSync(ogg).toString('base64');
const js = `// Recorded instruments for the Jam (made by tools/jam_bank.mjs – do not edit). All CC0 1.0: drums Big Rusty Drums
// (Karoryfer Samples), bass Bass Guitar YR (Andrea Biasior / FreePats), guitar Power Chords Std DI (Carbonthief)
// played through Vitrium's chain; keys Upright Piano KW, Rock Organ Emulation, FM Piano 1 (FreePats). One Ogg Opus stream at ${FS} Hz; idx: name -> [start, length, loop start (organ)] in samples at ${FS} Hz.
const JAM_BANK = { rate: ${FS}, idx: ${JSON.stringify(idx)},
  ogg: '${b64}' };
`;
fs.writeFileSync(path.join(root, 'src', 'jam_bank.js'), js);
fs.rmSync(tmp, { recursive: true, force: true });
console.log('parts', out.length, 'seconds', (n / FS).toFixed(1), 'ogg KB', (b64.length * 0.75 / 1024).toFixed(0), 'js KB', (js.length / 1024).toFixed(0));
