// Builds sounds/: the recorded instruments of the studio and the tabs (all CC0 1.0). One FLAC per instrument (every
// note one after another, 24 bit, the pack's own sample rate) + a JSON index of zones. Played by live/studio_dsp.mjs
// (Synth type 'rec', Drums with a recorded kit), decoded by live/flac_dec.mjs.
//   piano     Upright Piano KW (FreePats, Kawai upright)        epiano    FM Piano 1 (FreePats, DX7 from Hexter)
//   organ     Drawbar Organ Emulation (FreePats, setBfree)       rockorgan Rock Organ Emulation (FreePats, setBfree)
//   strings   VSCO 2 CE violin / viola / cello sections (Versilian Studios)
//   brass     VSCO 2 CE trumpet sustain                          stabs     VSCO 2 CE trumpet + tenor trombone staccato
//   sax       Tenor Saxophone (FreePats, from VSCO 2 CE)         bells     VSCO 2 CE glockenspiel
//   guitar    Spanish Classical Guitar (FreePats)                eguitar   EGuitar FSBS direct, bridge pickup (FreePats)
//   bass      Fashionbass, clean (Karoryfer Samples)
//   kit_*     Big Rusty Drums (Karoryfer Samples) + hand claps of World Percussion (FreePats)
// Run (needs ffmpeg and the downloaded packs): node tools/studio_bank.mjs <download folder> [more folders]
// Copyright (C) 2026 the Vitrium authors. GNU GPL v3 or later (see LICENSE).
import fs from 'fs';
import path from 'path';
import { execFileSync } from 'child_process';
import { fileURLToPath } from 'url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(root, 'sounds');
const DLS = process.argv.slice(2);
if (!DLS.length || !DLS.every((d) => fs.existsSync(d))) { console.error('usage: node tools/studio_bank.mjs <download folder> [more folders]'); process.exit(1); }
const find = (...subs) => { // the first download folder holding sub (a path, or a folder whose one subfolder is the pack)
  for (const sub of subs) for (const d of DLS) { const p = path.join(d, sub); if (fs.existsSync(p)) return p; }
  throw new Error('not found: ' + subs.join(' | '));
};
const pack = (sub) => { const d = find(sub); return path.join(d, fs.readdirSync(d).find((f) => fs.statSync(path.join(d, f)).isDirectory())); };
const ONLY = process.env.ONLY ? process.env.ONLY.split(',') : null;
fs.mkdirSync(OUT, { recursive: true });

const probe = (f) => { const [r, c] = execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'stream=sample_rate,channels', '-of', 'csv=p=0', f]).toString().trim().split(','); return { rate: +r, ch: +c }; };
const read = (f, ch, rate) => { // -> [Float32Array per channel]
  const b = execFileSync('ffmpeg', ['-v', 'error', '-i', f, '-f', 'f32le', '-ac', String(ch), '-ar', String(rate), '-'], { maxBuffer: 1 << 30 });
  const x = new Float32Array(b.buffer, b.byteOffset, b.length >> 2), n = x.length / ch, out = [];
  for (let c = 0; c < ch; c++) { const y = new Float32Array(n); for (let i = 0; i < n; i++) y[i] = x[i * ch + c]; out.push(y); }
  return out;
};
const NOTE = { c: 0, d: 2, e: 4, f: 5, g: 7, a: 9, b: 11 };
const midi = (s, c0 = 12) => { const m = /^([a-gA-G])([#b]?)(-?\d)$/.exec(s); if (!m) return NaN; return c0 + NOTE[m[1].toLowerCase()] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0) + 12 * +m[3]; };
const num = (v) => (/^-?\d+$/.test(v) ? +v : midi(v));

// ---- SFZ: <global> / <group> / <region> with the opcodes these packs use ----
function sfz(file) {
  const txt = fs.readFileSync(file, 'utf8').replace(/\/\/.*$/gm, '');
  const regions = [];
  let glob = {}, group = {}, cur = null, level = '';
  const flush = () => { if (cur) regions.push({ ...glob, ...group, ...cur }); cur = null; };
  const re = /<(\w+)>|([a-z_0-9]+)=((?:(?!\s+[a-z_0-9]+=|\s*<).)*)/g;
  let m;
  while ((m = re.exec(txt))) {
    if (m[1]) { flush(); level = m[1]; if (level === 'group') group = {}; if (level === 'region') cur = {}; continue; }
    const k = m[2], v = m[3].trim();
    const tgt = level === 'region' ? cur : level === 'group' ? group : level === 'global' ? glob : null;
    if (tgt) tgt[k] = v;
  }
  flush();
  const dir = path.dirname(file);
  return regions.map((r) => {
    const key = r.key !== undefined ? num(r.key) : NaN;
    return {
      file: path.join(dir, r.sample.replace(/\\/g, '/')), lo: isNaN(key) ? num(r.lokey ?? '0') : key, hi: isNaN(key) ? num(r.hikey ?? '127') : key,
      root: r.pitch_keycenter !== undefined ? num(r.pitch_keycenter) : key, vlo: +(r.lovel ?? 0), vhi: +(r.hivel ?? 127),
      rnd: +(r.lorand ?? 0), ls: r.loop_start !== undefined ? +r.loop_start : -1, le: r.loop_end !== undefined ? +r.loop_end : -1,
      rel: r.ampeg_release !== undefined ? +r.ampeg_release : undefined, pan: +(r.pan ?? 0),
    };
  });
}

// ---- build one instrument: regions [{file, lo, hi, root, vlo, vhi, rnd, ls, le}] -> <name>.flac + <name>.json ----
// o.sec(root): longest note (looped ones keep their loop when it fits, otherwise get a new crossfaded loop);
// o.loop: sustained instrument (make a loop when the pack has none); o.trim: cut silence before the onset
function onset(chs, th = 0.01) {
  let pk = 0; for (const x of chs) for (const v of x) pk = Math.max(pk, Math.abs(v));
  const lim = pk * th; let i = 0; const n = chs[0].length;
  while (i < n && chs.every((x) => Math.abs(x[i]) < lim)) i++;
  return Math.max(0, i - 64);
}
function xfadeLoop(chs, ls, le, X) { // the end of the loop blends into what comes before its start: the jump le -> ls is seamless
  for (const x of chs) for (let i = 0; i < X; i++) { const t = (i + 1) / X, a = Math.sqrt(1 - t), b = Math.sqrt(t); x[le - X + i] = x[le - X + i] * a + x[ls - X + i] * b; }
}
function build(name, regions, o) {
  if (ONLY && !ONLY.includes(name)) return;
  const fmt = probe(regions[0].file), ch = o.ch || fmt.ch, rate = fmt.rate;
  // velocity layers fill 0..127 without gaps; regions sharing key range + layer are round robins
  const keyOf = (r) => r.lo + ':' + r.hi;
  const byKey = new Map(); for (const r of regions) { if (!byKey.has(keyOf(r))) byKey.set(keyOf(r), []); byKey.get(keyOf(r)).push(r); }
  for (const list of byKey.values()) {
    const layers = [...new Set(list.map((r) => r.vhi))].sort((a, b) => a - b);
    for (const r of list) { const i = layers.indexOf(r.vhi); r.vlo = i === 0 ? 0 : layers[i - 1] + 1; r.vhi = i === layers.length - 1 ? 127 : layers[i]; }
    const rr = new Map(); for (const r of list) { const k = r.vhi; rr.set(k, (rr.get(k) ?? -1) + 1); r.rr = rr.get(k); }
  }
  const zones = [], parts = [];
  let at = 0, pk = 0;
  for (const r of regions) {
    let chs = r.pair ? [read(r.file, 1, rate)[0], read(r.pair, 1, rate)[0]] : read(r.file, ch, rate);
    const from = o.trim ? onset(chs) : 0;
    let ls = r.ls >= 0 ? r.ls - from : -1, le = r.le >= 0 ? r.le - from + 1 : -1; // SFZ loop_end is the loop's last sample
    chs = chs.map((x) => x.subarray(from));
    const cap = Math.min(chs[0].length, Math.round(o.sec(r.root) * rate));
    let n = cap;
    if (!o.ownLoop && le > 0 && le <= chs[0].length && le <= cap * 1.15 && ls > rate * 0.05) n = le; // the pack's loop fits
    else if (o.loop && cap > rate * 0.8) { // a new loop over the steady part
      le = cap; ls = Math.round(Math.max(rate * 0.35, cap * 0.45)); const X = Math.min(Math.round(rate * 0.25), ls - 1, (le - ls) >> 1);
      chs = chs.map((x) => x.slice(0, cap)); xfadeLoop(chs, ls, le, X); n = le;
    } else { ls = -1; le = -1; const f = Math.min(Math.round(rate * 0.25), n >> 2); chs = chs.map((x) => { const y = x.slice(0, n); for (let i = 0; i < f; i++) y[n - 1 - i] *= i / f; return y; }); }
    chs = chs.map((x) => x.subarray(0, n));
    for (const x of chs) for (const v of x) pk = Math.max(pk, Math.abs(v));
    { let s = 0; const m = Math.min(n, Math.round(rate * 0.6)); for (const x of chs) for (let i = 0; i < m; i++) s += x[i] * x[i]; r.db = 10 * Math.log10(s / (m * ch) + 1e-12); }
    zones.push([r.lo, r.hi, r.root, r.vlo, r.vhi, r.rr, at, n, ls, le, 1]);
    parts.push(chs); at += n + 64; // 64 samples of silence between notes (interpolation reads past the end)
  }
  const scale = pk > 0.999 ? 0.999 / pk : 1;
  // evener: the loudest layer of each key range moves 70 % of the way to the median, softer layers keep half
  // of their distance below it (at most 14 dB) – the recordings' timbre changes stay, the level jumps shrink
  const top = new Map();
  for (const r of regions) if (r.vhi === 127) { const k = keyOf(r); top.set(k, [...(top.get(k) || []), r.db]); }
  const T = new Map([...top].map(([k, v]) => [k, v.reduce((a, b) => a + b, 0) / v.length]));
  const tops = [...T.values()].sort((a, b) => a - b), M = tops[tops.length >> 1];
  const nLay = (k) => new Set(regions.filter((r) => keyOf(r) === k).map((r) => r.vhi)).size, maxLay = Math.max(...[...byKey.keys()].map(nLay));
  regions.forEach((r, i) => {
    const t = T.get(keyOf(r)) ?? r.db, k = nLay(keyOf(r)) < maxLay ? 1 : 0.7; // a note recorded in fewer layers goes all the way
    const lvl = t + k * (M - t) + Math.max(-14, (r.db - t) * 0.5);
    zones[i][10] = +Math.pow(10, (lvl - r.db) / 20).toFixed(4);
  });
  const g = 0.12 / (Math.pow(10, M / 20) * scale); // the median loudest layer -> about -18 dBFS
  const raw = new Float32Array(at * ch);
  let p = 0;
  for (const chs of parts) { const n = chs[0].length; for (let i = 0; i < n; i++) for (let c = 0; c < ch; c++) raw[(p + i) * ch + c] = chs[c][i] * scale; p += n + 64; }
  const tmp = path.join(OUT, name + '.f32');
  fs.writeFileSync(tmp, Buffer.from(raw.buffer));
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'f32le', '-ar', String(rate), '-ac', String(ch), '-i', tmp, '-c:a', 'flac', '-sample_fmt', 's32', '-compression_level', '8', path.join(OUT, name + '.flac')]);
  fs.unlinkSync(tmp);
  const idx = { rate, ch, g: +g.toFixed(4), rel: o.rel, zones };
  fs.writeFileSync(path.join(OUT, name + '.json'), JSON.stringify(idx));
  console.log(name.padEnd(10), zones.length + ' zones', (at / rate).toFixed(0) + ' s', ch + 'ch', rate, (fs.statSync(path.join(OUT, name + '.flac')).size / 1e6).toFixed(1) + ' MB');
}

function stereoPairs(regs) { // pan=-100 / pan=100 regions of one note -> one stereo region (file + pair)
  const L = regs.filter((r) => r.pan < 0);
  return L.map((r) => ({ ...r, pair: regs.find((q) => q.pan > 0 && q.lo === r.lo && q.hi === r.hi && q.vhi === r.vhi).file, ls: -1, le: -1 }));
}

// ---- VSCO 2 CE (no SFZ downloaded): zones from file names; key ranges reach halfway to the next root ----
function named(list) { // [{file, root, layer, rr}] -> regions
  const layers = [...new Set(list.map((r) => r.layer))].sort((a, b) => a - b);
  list = list.filter((r) => layers.every((L) => list.some((q) => q.root === r.root && q.layer === L))); // notes missing a layer are left out
  const roots = [...new Set(list.map((r) => r.root))].sort((a, b) => a - b);
  return list.map((r) => {
    const i = roots.indexOf(r.root), L = layers.indexOf(r.layer);
    return { file: r.file, root: r.root, lo: i === 0 ? 0 : Math.floor((roots[i - 1] + r.root) / 2) + 1, hi: i === roots.length - 1 ? 127 : Math.floor((r.root + roots[i + 1]) / 2),
      vlo: 0, vhi: Math.round(127 * (L + 1) / layers.length), rnd: r.rr || 0, ls: -1, le: -1 };
  });
}
const vsco = (dir, re, keep = () => true) => {
  const d = find(path.join('vsco', dir));
  return fs.readdirSync(d).map((f) => { const m = re.exec(f); return m && { file: path.join(d, f), root: midi(m[1], 24), layer: +m[2], rr: m[3] ? +m[3] : 1 }; }).filter((r) => r && keep(r));
};
const sec = (lo, hi, a = 45, b = 90) => (m) => (m <= a ? lo : m >= b ? hi : lo + (hi - lo) * (m - a) / (b - a));

// piano: both layers, every 3 semitones, long low notes
build('piano', sfz(path.join(pack('x_piano'), 'UprightPianoKW-20220221.sfz')).filter((r) => r.file.endsWith('.flac')), { sec: sec(9, 3.5, 30, 96), rel: 0.35 });
build('epiano', sfz(path.join(pack('x_ep'), 'FM-Piano1 20190916.sfz')), { sec: sec(6, 2.5), rel: 0.3 });
build('organ', sfz(path.join(pack('x_drawbar'), 'DrawbarOrganEmulation-20190712.sfz')), { sec: () => 9, loop: true, rel: 0.06 });
build('rockorgan', stereoPairs(sfz(path.join(pack('x_organ'), 'RockOrganEmulation-20190715.sfz'))), { sec: () => 9, loop: true, ownLoop: true, ch: 2, rel: 0.08 });
build('sax', sfz(path.join(pack('x_sax'), 'TenorSaxophone-20200717.sfz')), { sec: () => 4, loop: true, rel: 0.12 });
build('guitar', sfz(path.join(pack('x_nylon'), 'SpanishClassicalGuitar-20190618.sfz')), { sec: sec(6, 3), rel: 0.25 });
build('eguitar', sfz(path.join(pack('x_guitar'), 'EGuitarFSBS-direct bridge 20220911.sfz')).filter((r) => !/_0[34]\.flac$/.test(r.file)), { sec: () => 5, ch: 1, rel: 0.08 });
build('bass', sfz(path.join(find('fb'), 'fashionbass_clean.sfz')).filter((r) => /_(mf|f)_rr[12]\.wav$/.test(r.file)), { sec: sec(3.2, 2.2, 28, 60), ch: 1, rel: 0.1 });
// strings: cellos below D3, violas up to C#4, violins above; soft + loud layer, looped sustain
build('strings', named([
  ...vsco('Strings/Cello Section/susvib', /^susvib_([A-G]#?\d)_v(\d)_1\.wav$/, (r) => r.root < 50),
  ...vsco('Strings/Viola Section/susvib', /^ViolaEns_susvib_([A-G]#?\d)_v(\d)_1\.wav$/, (r) => r.root >= 50 && r.root < 62).map((r) => ({ ...r, layer: r.layer === 2 ? 3 : r.layer })),
  ...vsco('Strings/Violin Section/susVib', /^VlnEns_susVib_([A-G]#?\d)_v(\d)\.wav$/, (r) => r.root >= 62).map((r) => ({ ...r, layer: r.layer === 2 ? 3 : r.layer })),
]), { sec: () => 5, loop: true, trim: true, rel: 0.35 });
build('brass', named(vsco('Brass/Trumpet/sus', /^Sum_SHTrumpet_sus_([A-G]#?\d)_v(\d)_rr1\.wav$/)), { sec: () => 4, loop: true, trim: true, rel: 0.15 });
build('stabs', named([
  ...vsco('Brass/Tenor Trombone/stac', /^tenortbn_stac_([A-G]#?\d)_v(\d)_rr(\d)\.wav$/, (r) => r.root < 52 && r.layer !== 2).map((r) => ({ ...r, layer: r.layer === 4 ? 3 : r.layer })),
  ...vsco('Brass/Trumpet/stac', /^Sum_SHTrumpet_stac_([A-G]#?\d)_v(\d)_rr(\d)\.wav$/, (r) => r.root >= 52 && r.layer !== 2),
]), { sec: () => 1.2, trim: true, rel: 0.1 });
build('bells', named(vsco('Percussion/Glock', /^glock_medium_([A-G]#?\d)()\.wav$/).map((r) => ({ ...r, layer: 1 }))), { sec: () => 3.5, trim: true, rel: 0.5 });

// ---- drum kits: Big Rusty close mics panned to the kit position + stereo overheads, a few layers, 2 round robins ----
const RUSTY = ['drums/Samples', 'rusty/Samples'];
const rusty = (rel) => find(...RUSTY.map((r) => path.join(r, rel)));
const PAN = { kick: 0, snare: 0.02, clap: -0.05, hhc: 0.28, hho: 0.3, tom1: 0.22, tom2: -0.08, tom3: -0.32, crash: -0.35, ride: 0.38 };
const LANES = ['kick', 'snare', 'clap', 'hhc', 'hho', 'tom1', 'tom2', 'tom3', 'crash', 'ride'];
function hit(dir, pre, mics, vl, rr, lane, sec, rate, post) {
  const p = PAN[lane], gl = Math.cos((p + 1) * Math.PI / 4) * Math.SQRT2, gr = Math.sin((p + 1) * Math.PI / 4) * Math.SQRT2;
  let L = null, R = null;
  for (const [mic, g] of mics) {
    const f = path.join(rusty(path.join(dir, mic)), `${pre}_vl${vl}_rr${rr}.flac`), c = read(f, 2, rate), st = probe(f).ch === 2;
    if (!L) { L = new Float32Array(c[0].length); R = new Float32Array(c[0].length); }
    const n = Math.min(L.length, c[0].length);
    for (let i = 0; i < n; i++) { if (st) { L[i] += c[0][i] * g; R[i] += c[1][i] * g; } else { L[i] += c[0][i] * g * gl; R[i] += c[0][i] * g * gr; } }
  }
  if (post) post(L, R, rate);
  const from = onset([L, R], 0.02), n = Math.min(L.length - from, Math.round(sec * rate)), f = Math.round(Math.min(0.1, sec / 4) * rate);
  const a = L.slice(from, from + n), b = R.slice(from, from + n);
  for (let i = 0; i < f; i++) { a[n - 1 - i] *= i / f; b[n - 1 - i] *= i / f; }
  return [a, b];
}
const click = (amt) => (L, R, rate) => { // beater click for metal: + the part above ~2.5 kHz
  const k = 1 - Math.exp(-2 * Math.PI * 2500 / rate);
  for (const x of [L, R]) { let z = 0; for (let i = 0; i < x.length; i++) { z += k * (x[i] - z); x[i] += amt * (x[i] - z); } }
};
function kit(name, spec) {
  if (ONLY && !ONLY.includes('kit_' + name)) return;
  const rate = 44100, zones = [], parts = [];
  let at = 0, pk = 0;
  for (const [lane, list] of Object.entries(spec)) {
    const li = LANES.indexOf(lane);
    list.forEach(([dir, pre, mics, vls, rrs, s, post, files], k) => {
      vls.forEach((vl, j) => rrs.forEach((rr, q) => {
        const [L, R] = files ? clap(files[q], lane, s, rate) : hit(dir, pre, mics, vl, rr, lane, s, rate, post);
        for (let i = 0; i < L.length; i++) pk = Math.max(pk, Math.abs(L[i]), Math.abs(R[i]));
        zones.push([li, +((j + 1) / vls.length).toFixed(3), q, at, L.length]); parts.push([L, R]); at += L.length + 64;
      }));
    });
  }
  const raw = new Float32Array(at * 2), sc = 0.99 / pk;
  let p = 0; for (const [L, R] of parts) { for (let i = 0; i < L.length; i++) { raw[(p + i) * 2] = L[i] * sc; raw[(p + i) * 2 + 1] = R[i] * sc; } p += L.length + 64; }
  const tmp = path.join(OUT, 'kit.f32');
  fs.writeFileSync(tmp, Buffer.from(raw.buffer));
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'f32le', '-ar', String(rate), '-ac', '2', '-i', tmp, '-c:a', 'flac', '-sample_fmt', 's32', '-compression_level', '8', path.join(OUT, 'kit_' + name + '.flac')]);
  fs.unlinkSync(tmp);
  fs.writeFileSync(path.join(OUT, 'kit_' + name + '.json'), JSON.stringify({ rate, ch: 2, zones }));
  console.log(('kit_' + name).padEnd(10), zones.length + ' hits', (at / rate).toFixed(0) + ' s', (fs.statSync(path.join(OUT, 'kit_' + name + '.flac')).size / 1e6).toFixed(1) + ' MB');
}
const CLAPS = path.join(find('x_perc'), 'WorldPercussion SFZ+FLAC-20200905', 'samples', 'HandClap');
function clap(file, lane, sec, rate) {
  const c = read(path.join(CLAPS, file), 2, rate), from = onset(c, 0.02), n = Math.min(c[0].length - from, Math.round(sec * rate));
  return c.map((x) => x.slice(from, from + n));
}
const claps = (n) => [[null, null, null, [1], [0, 1, 2, 3].slice(0, n), 0.6, null, ['01_02.flac', '01_05.flac', '02_02.flac', '02_05.flac']]];
const toms = (oh) => ({
  tom1: [['tom_14/center', 't14', [['cl', 1], ['oh', oh]], [2, 4, 6], [1, 2], 1.6]],
  tom2: [['tom_15/center', 't15', [['cl', 1], ['oh', oh]], [2, 4, 6], [1, 2], 1.7]],
  tom3: [['tom_18/center', 't18', [['cl', 1], ['oh', oh]], [2, 5, 8], [1, 2], 2.0]],
});
const cymbals = (oh, crashCl = 1) => ({
  crash: [['crash_17/cr', 'cr', [['cl', crashCl], ['oh', oh * 1.4]], [3, 5], [1, 2], 3.5]],
  ride: [['ride_22/rd', 'rd', [['cl', 1], ['oh', oh * 1.4]], [4, 7, 10], [1, 2], 3.0]],
});
kit('rock', {
  kick: [['kick_24/kick', 'k', [['kick', 1], ['oh', 0.45]], [4, 7, 10, 14], [1, 2], 0.8]],
  snare: [['snare_14/center', 'sn_center', [['top', 1], ['btm', 0.35], ['oh', 0.6]], [2, 4, 6, 8, 10], [1, 2], 1.0]],
  clap: claps(4),
  hhc: [['hihat_14/tc', 'ht_tc', [['cl', 1], ['oh', 0.6]], [2, 4, 6, 8], [1, 2], 0.4]],
  hho: [['hihat_14/ho', 'ht_ho', [['cl', 1], ['oh', 0.6]], [2, 3], [1, 2], 1.3]],
  ...toms(0.6), ...cymbals(0.6),
});
kit('metal', {
  kick: [['kick_24/kick', 'k', [['kick', 1], ['oh', 0.2]], [6, 9, 12, 14], [1, 2], 0.6, click(1.6)]],
  snare: [['snare_14/rimshot', 'sn_rims', [['top', 1], ['oh', 0.5]], [2, 4, 6], [1, 2], 0.9]],
  clap: claps(4),
  hhc: [['hihat_14/tc', 'ht_tc', [['cl', 1], ['oh', 0.45]], [3, 5, 8], [1, 2], 0.35]],
  hho: [['hihat_14/ho', 'ht_ho', [['cl', 1], ['oh', 0.45]], [2, 3], [1, 2], 1.2]],
  ...toms(0.4), ...cymbals(0.5),
});
kit('funk', {
  kick: [['kick_24/kick', 'k', [['kick', 1], ['oh', 0.3]], [3, 6, 9, 12], [1, 2], 0.6]],
  snare: [['snare_14/center', 'sn_center', [['top', 1], ['btm', 0.5], ['oh', 0.35]], [1, 3, 5, 7, 10], [1, 2], 0.7]],
  clap: claps(4),
  hhc: [['hihat_14/tc', 'ht_tc', [['cl', 1], ['oh', 0.3]], [2, 3, 5, 7], [1, 2], 0.3]],
  hho: [['hihat_14/ho', 'ht_ho', [['cl', 1], ['oh', 0.3]], [2, 3], [1, 2], 0.9]],
  ...toms(0.35), ...cymbals(0.35),
});
