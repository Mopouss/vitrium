// Re-amping in the studio: a take through the amp also saves its clean input (DI), frame for frame; the track can be
// heard live through the amp as it is set now (the DI goes into the amp's input); "use this sound" renders new takes
// (the old ones stay as choices, undo works); the export re-amps a track that is still being heard through the amp.
// The "amp" here is Vitrium's real chain (LiveChain) with the default preset's settings, as in the app.
// Run: node tests/test_studio_reamp.mjs
import fs from 'fs';
import os from 'os';
import path from 'path';
import { createRequire } from 'module';
import { fileURLToPath, pathToFileURL } from 'url';
import { createStudio, readWav } from '../live/studio.mjs';
import { LiveChain, extractWorkletSource } from '../live/dsp_host.mjs';
const here = path.dirname(fileURLToPath(import.meta.url)), root = path.join(here, '..');
const require = createRequire(import.meta.url);
let fails = 0;
const check = (name, ok, info) => { console.log((ok ? 'OK  ' : 'FAIL') + ' ' + name + (info !== undefined ? '  (' + info + ')' : '')); if (!ok) fails++; };

const { chromium } = require('playwright'); // the default preset's settings as the page sends them (amp alone, no cab IR)
const browser = await chromium.launch(), pg = await browser.newPage();
await pg.goto(pathToFileURL(path.join(root, 'Vitrium.html')).href);
await pg.waitForFunction(() => !!window.Vitrium);
const p0 = await pg.evaluate(() => window.Vitrium.workletParams());
await browser.close();
const A = { ...p0, cab: { ...p0.cab, mode: 'off' } };                                    // recorded with this
const B = { ...A, amp: { ...A.amp, model: 'jazz', gain: 3, bass: 7, treble: 4 } };   // re-amped with this
const src = extractWorkletSource(fs.readFileSync(path.join(root, 'Vitrium.html'), 'utf8'));

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vitrium-reamp-test-'));
const RATE = 48000, BLOCK = 128, S = { rate: RATE, latencyMs: 10 };
let now = A; // what the page has set now
const st = createStudio({ dir, tabsDir: path.join(dir, 'Taby'), log: () => {}, emit: () => {}, stream: () => S, toWorker: () => {}, reveal: () => true, lang: () => 'en',
  chainState: () => ({ src, params: now, ir: { sim: null, user: null }, nam: null }) });
let amp = new LiveChain(src, RATE); amp.onMeter = null; amp.setParams(A);
const setAmp = (p) => { amp = new LiveChain(src, RATE); amp.onMeter = null; amp.setParams(p); now = p; };
// the guitar: plucked notes on the first input channel only (the second one is silent, as on most sound cards)
const guitar = (i) => { const t = i / RATE, e = Math.exp(-(t % 0.5) * 5); return 0.25 * e * (Math.sin(2 * Math.PI * 110 * t) + 0.4 * Math.sin(2 * Math.PI * 330 * t)); };
// one sound-card callback as in the engine: tabs/DI into the input, the amp, then the studio mix (records the take)
const block = (inp, out) => { st.mix.pre(inp, BLOCK, 2); amp.process(inp, 2, out, 2, BLOCK); st.mix.process(out, BLOCK, 2, inp, 2); };
const run = (seconds, fn) => {
  const out = new Float32Array(Math.round(seconds * RATE) * 2), inp = new Float32Array(BLOCK * 2), o = new Float32Array(BLOCK * 2);
  for (let at = 0; at + BLOCK <= out.length / 2; at += BLOCK) {
    for (let i = 0; i < BLOCK; i++) { inp[2 * i] = fn ? fn(at + i) : 0; inp[2 * i + 1] = 0; }
    block(inp, o); out.set(o, 2 * at);
    if ((at / BLOCK) % 16 === 0) st.tick();
  }
  return out;
};
const q24 = (v) => Math.round(Math.max(-1, Math.min(1, v)) * 8388607) / 8388607;
const maxDiff = (a, b, from = 0, n = Infinity) => { let d = 0; const e = Math.min(a.length, b.length, 2 * (from + n)); for (let i = 2 * from; i < e; i++) d = Math.max(d, Math.abs(a[i] - b[i])); return d; };
const peak = (a) => { let p = 0; for (const v of a) p = Math.max(p, Math.abs(v)); return p; };
const chainOn = (p, d) => { const c = new LiveChain(src, RATE); c.onMeter = null; c.setParams(p); const out = new Float32Array(d.length), o = new Float32Array(1024); for (let at = 0; at < d.length / 2; at += 512) { const m = Math.min(512, d.length / 2 - at); c.process(d.subarray(2 * at, 2 * (at + m)), 2, o, 2, m); out.set(o.subarray(0, 2 * m), 2 * at); } return out; };
const T = (f) => path.join(dir, 'My first project', 'takes', f);

try {
  let s = st.command({ op: 'state' });
  const tid = s.proj.tracks[0].id;
  st.command({ op: 'set', metro: false, countIn: false });
  st.command({ op: 'cursor', t: 0 });
  st.command({ op: 'record', preset: { name: 'Brit 800 crunch', params: A } });
  run(3, guitar);
  const r = st.command({ op: 'pause' }), take = r.take, file0 = take.file, info = r.proj.di[file0]; // (take is the live clip: its file changes later)
  check('an amp take saves its clean input (DI) and the sound it was played with', info && info.di === take.file.replace('.wav', ' (DI).wav') && info.tone === 'Brit 800 crunch' && fs.existsSync(T(info.di)), JSON.stringify(info));
  const w = readWav(T(take.file)), di = readWav(T(info.di));
  const diOk = di.d.length === w.d.length;
  // the DI starts where the take starts: it is the guitar from the take's first frame on, the second channel silent
  let off = -1; for (let k = 0; k < 4 * BLOCK && off < 0; k++) { let ok = true; for (let i = 0; i < 2000; i += 7) if (Math.abs(di.d[2 * i] - q24(guitar(i + k))) > 2e-7) { ok = false; break; } if (ok) off = k; }
  let right = 0; for (let i = 0; i < di.d.length / 2; i++) right = Math.max(right, Math.abs(di.d[2 * i + 1]));
  check('the DI is the guitar exactly as it came in, frame for frame with the take', diOk && off === 0 && right === 0, `same length ${diOk}, offset ${off}, second channel peak ${right}`);
  const ampA = chainOn(A, di.d);
  check('the take = the amp on that DI (so a re-amp lines up with it)', maxDiff(ampA, w.d) < 3e-6 && peak(w.d) > 0.05, `max diff ${maxDiff(ampA, w.d).toExponential(1)}, peak ${peak(w.d).toFixed(2)}`);

  // live: the track heard through the amp as it is set now
  setAmp(B);
  s = st.command({ op: 'track-set', id: tid, reamp: true });
  check('re-amp live switches on (track flag)', s.proj.tracks[0].reamp === true);
  st.command({ op: 'cursor', t: 0 }); st.command({ op: 'play' });
  const heard = run(3);
  st.command({ op: 'pause' });
  const clip = s.proj.clips.find((k) => k.id === take.id), at = Math.round(clip.start * RATE), offF = Math.round(clip.off * RATE);
  const wantLive = chainOn(B, di.d);
  // what is heard from the clip's start = amp B on the DI from the clip's offset on (the amp runs on, so it is compared after a moment)
  let e = 0, sg = 0; for (let i = 4800; i < 2.5 * RATE - at; i++) { const x = heard[2 * (at + i)], y = wantLive[2 * (offF + i)]; e += (x - y) ** 2; sg += y * y; }
  const snrLive = 10 * Math.log10(sg / Math.max(1e-30, e));
  check('playing, the DI goes through the amp as it is set now (not the recorded take)', snrLive > 40 && peak(heard) > 0.02, `${snrLive.toFixed(1)} dB vs amp B on the DI`);

  // export while heard live: the track is re-amped for the file
  const ex1 = await st.command({ op: 'export', fmt: 'wav' });
  const e1 = readWav(ex1.exported.file);
  // "use this sound": new takes rendered with B, the old one stays a choice
  s = await st.command({ op: 'reamp', track: tid, preset: { name: 'Jazz clean' } });
  const k2 = s.proj.clips.find((k) => k.id === take.id), nt = readWav(T(k2.file));
  check('"use this sound" makes a new take with the new sound; the old stays a choice', s.reamped && s.reamped.clips === 1 && k2.file !== file0 && k2.takes && k2.takes.length === 2 && k2.takes[0].file === file0 && /Jazz clean/.test(k2.name) && !s.proj.tracks[0].reamp,
    `${k2.name}, takes ${k2.takes && k2.takes.map((x) => x.file).join(' / ')}`);
  check('the new take = amp B on the DI, sample for sample', maxDiff(nt.d, wantLive) < 3e-6, `max diff ${maxDiff(nt.d, wantLive).toExponential(1)}`);
  check('the new take keeps its DI (can be re-amped again)', s.proj.di[k2.file] && s.proj.di[k2.file].di === info.di && s.proj.di[k2.file].tone === 'Jazz clean');
  const ex2 = await st.command({ op: 'export', fmt: 'wav' }), e2 = readWav(ex2.exported.file);
  check('the export while re-amping live = the export after "use this sound"', e1.d.length === e2.d.length && maxDiff(e1.d, e2.d) < 1e-5 && peak(e2.d) > 0.02, `max diff ${maxDiff(e1.d, e2.d).toExponential(1)}`);
  s = st.command({ op: 'undo' });
  check('undo brings the take recorded with the old sound back', s.proj.clips.find((k) => k.id === take.id).file === file0);
  s = st.command({ op: 'redo' });
  // one clip only, from the Clip panel
  setAmp(A);
  s = await st.command({ op: 'reamp', clip: take.id, preset: { name: 'Brit again' } });
  const k3 = s.proj.clips.find((k) => k.id === take.id);
  check('re-amp one clip: a third take, back to the first sound', k3.takes.length === 3 && maxDiff(readWav(T(k3.file)).d, ampA) < 3e-6, k3.name);
  // a take without a DI (an imported file) cannot be re-amped: a clear message
  st.importAudio(new Float32Array(2 * RATE).fill(0.1), RATE, 'loop.wav', 0);
  s = st.command({ op: 'state' });
  const imp = s.proj.clips.find((k) => k.file === 'loop.wav');
  let msg = ''; try { await st.command({ op: 'reamp', clip: imp.id }); } catch (err) { msg = err.message; }
  check('a clip without a DI says so', /clean input/.test(msg), msg);
  // a voice take records no DI
  s = st.command({ op: 'track-add', kind: 'voice' });
  const v = s.proj.tracks[s.proj.tracks.length - 1];
  st.command({ op: 'arm', id: v.id }); st.command({ op: 'cursor', t: 5 }); st.command({ op: 'record' }); run(1.2, guitar);
  const rv = st.command({ op: 'pause' });
  check('a vocal take saves no DI', rv.take && !rv.proj.di[rv.take.file]);
  // the project remembers it all after reopening
  const name = s.proj.name; st.command({ op: 'new', name: 'Other' }); s = st.command({ op: 'open', name });
  check('the DI list survives closing and opening the project', s.proj.di[k3.file] && s.proj.di[file0]);
} catch (err) { check('no errors', false, err.stack); }
fs.rmSync(dir, { recursive: true, force: true });
console.log(fails ? `${fails} re-amp check(s) failed` : 'ALL OK');
process.exit(fails ? 1 : 0);
