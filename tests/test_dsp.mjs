// Browser tests for Vitrium.html (run: node tests/test_dsp.mjs <folder for screenshots>)
// 1) offline renders of a synthetic guitar through the real chain: amp worklet -> cabinet IR (convolver) -> fx worklet
// 2) live start with Chromium's fake audio input: meters, presets, dragging the microphone, screenshot
import { createRequire } from 'module';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const here = path.dirname(fileURLToPath(import.meta.url));
const htmlPath = path.resolve(here, '..', 'Vitrium.html');
const outDir = process.argv[2] || path.resolve(here, 'out'); // tests/out is not committed
fs.mkdirSync(outDir, { recursive: true });

const browser = await chromium.launch({ args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--autoplay-policy=no-user-gesture-required'] });
const page = await browser.newPage({ viewport: { width: 1360, height: 900 } });
const errors = [];
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
page.on('pageerror', (e) => errors.push(String(e)));
await page.goto('file://' + htmlPath);
await page.waitForFunction(() => !!window.Vitrium);

const results = await page.evaluate(async () => {
  const G = window.Vitrium;
  let seed = 12345;
  const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296 * 2 - 1; };
  function pluck(out, fs, start, freq, amp, dur) {
    const N = Math.max(2, Math.round(fs / freq)), b = new Float32Array(N);
    let lp = 0; for (let i = 0; i < N; i++) { lp += 0.5 * (rnd() - lp); b[i] = lp; }
    const s0 = Math.round(start * fs), n = Math.min(out.length - s0, Math.round(dur * fs));
    let i = 0;
    for (let k = 0; k < n; k++) { const j = (i + 1) % N, y = b[i]; b[i] = 0.4985 * (b[i] + b[j]); i = j; out[s0 + k] += amp * y; }
  }
  function guitar(fs) {
    const x = new Float32Array(8 * fs);
    const E = [82.41, 123.47, 164.81, 207.65, 246.94, 329.63], A5 = [110, 164.81, 220];
    for (let s = 0; s < 4; s++) (s % 2 ? A5 : E).forEach((f, k) => pluck(x, fs, s + k * 0.012, f, 1, 1.2));
    [220, 261.63, 293.66, 329.63, 392, 440, 392, 329.63].forEach((f, k) => pluck(x, fs, 4 + k * 0.25, f, 1.3, 0.6));
    let pk = 0; for (let i = 0; i < 6.2 * fs; i++) pk = Math.max(pk, Math.abs(x[i]));
    for (let i = 0; i < x.length; i++) x[i] *= 0.3 / pk;
    for (let i = Math.round(6.2 * fs); i < x.length; i++) x[i] = 0;
    for (let i = 0; i < x.length; i++) x[i] += rnd() * 0.0002;
    return x;
  }
  async function render(params, input, fs, ampOnly) {
    const ctx = new OfflineAudioContext(2, input.length, fs);
    await G.loadWorklet(ctx);
    const ab = ctx.createBuffer(1, input.length, fs); ab.copyToChannel(input, 0);
    const src = ctx.createBufferSource(); src.buffer = ab;
    const amp = new AudioWorkletNode(ctx, 'gitamp-amp', { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [1], channelCount: 1, channelCountMode: 'explicit', processorOptions: { params } });
    const fx = new AudioWorkletNode(ctx, 'gitamp-fx', { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [2], channelCount: 1, channelCountMode: 'explicit', processorOptions: { params } });
    src.connect(amp);
    let irMs = 0;
    if (ampOnly) amp.connect(ctx.destination);
    else if (params.cab.mode === 'sim') {
      const r = G.buildIR(params.cab, fs); irMs = r.ms;
      const cb = ctx.createBuffer(1, r.ir.length, fs); cb.copyToChannel(r.ir, 0);
      const conv = ctx.createConvolver(); conv.normalize = false; conv.buffer = cb;
      amp.connect(conv).connect(fx).connect(ctx.destination);
    } else amp.connect(fx).connect(ctx.destination);
    src.start();
    const t0 = performance.now();
    const out = await ctx.startRendering();
    return { L: out.getChannelData(0), R: out.getChannelData(1), ms: performance.now() - t0, irMs };
  }
  function fft(re, im) {
    const n = re.length;
    for (let i = 1, j = 0; i < n; i++) { let bit = n >> 1; for (; j & bit; bit >>= 1) j ^= bit; j ^= bit; if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; } }
    for (let len = 2; len <= n; len <<= 1) {
      const a = -2 * Math.PI / len, wr = Math.cos(a), wi = Math.sin(a);
      for (let i = 0; i < n; i += len) {
        let cr = 1, ci = 0;
        for (let k = 0; k < len / 2; k++) {
          const ur = re[i + k], ui = im[i + k], h = i + k + len / 2;
          const vr = re[h] * cr - im[h] * ci, vi = re[h] * ci + im[h] * cr;
          re[i + k] = ur + vr; im[i + k] = ui + vi; re[h] = ur - vr; im[h] = ui - vi;
          const t = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = t;
        }
      }
    }
  }
  function spectrum(x, a, b, N = 4096) {
    const P = new Float64Array(N / 2); let cnt = 0;
    for (let s = a; s + N <= b; s += N / 2) {
      const re = new Float64Array(N), im = new Float64Array(N);
      for (let i = 0; i < N; i++) re[i] = x[s + i] * (0.5 - 0.5 * Math.cos(2 * Math.PI * i / (N - 1)));
      fft(re, im);
      for (let k = 0; k < N / 2; k++) P[k] += re[k] * re[k] + im[k] * im[k];
      cnt++;
    }
    for (let k = 0; k < N / 2; k++) P[k] /= Math.max(1, cnt);
    return P;
  }
  function bands(P, fs, N = 4096) {
    const edges = [0, 80, 250, 800, 2500, 6000, 12000, fs / 2];
    const e = new Array(edges.length - 1).fill(0); let tot = 0;
    for (let k = 1; k < P.length; k++) { const f = k * fs / N; tot += P[k]; for (let b = 0; b < e.length; b++) if (f >= edges[b] && f < edges[b + 1]) e[b] += P[k]; }
    return e.map((v) => +(10 * Math.log10(v / tot + 1e-30)).toFixed(1));
  }
  const rmsDb = (x, a, b) => { let s = 0; for (let i = a; i < b; i++) s += x[i] * x[i]; return +(10 * Math.log10(s / (b - a) + 1e-30)).toFixed(1); };
  const peakDb = (x) => { let p = 0; for (let i = 0; i < x.length; i++) p = Math.max(p, Math.abs(x[i])); return +(20 * Math.log10(p + 1e-30)).toFixed(1); };
  const nanCount = (x) => { let c = 0; for (let i = 0; i < x.length; i++) if (!(x[i] === x[i])) c++; return c; };
  const def = G.DEFAULT;
  function paramsFor(over, presetIdx) {
    const s = presetIdx === undefined ? JSON.parse(JSON.stringify(def)) : G.factoryState(presetIdx);
    G.mergeDeep(s, over || {});
    return JSON.parse(JSON.stringify(s));
  }
  async function measure(name, params, fs = 48000) {
    const x = guitar(fs);
    const r = await render(params, x, fs);
    const P = spectrum(r.L, 0, Math.round(6 * fs));
    return {
      name, nan: nanCount(r.L) + nanCount(r.R), peak: peakDb(r.L), rmsPlay: rmsDb(r.L, 0, Math.round(6 * fs)),
      rmsTail: rmsDb(r.L, Math.round(7.3 * fs), r.L.length),
      lr: rmsDb(Float32Array.from(r.L, (v, i) => v - r.R[i]), 0, Math.round(6 * fs)),
      band: bands(P, fs), cpu: +(r.ms / (x.length / fs * 1000) * 100).toFixed(1), irMs: +r.irMs.toFixed(0),
    };
  }
  const out = { runs: [] };
  const fxOff = { comp: { on: false }, drive: { on: false }, mod: { on: false }, delay: { on: false }, reverb: { on: false }, eq: { on: false }, doubler: { on: false } };
  const knobs = (g) => ({ gain: g, bass: 5, mid: 5, treble: 5, presence: 5, depth: 4, master: 5, level: 5, pa: 'auto' });
  for (const [m] of G.AMP_LIST) out.runs.push(await measure(`amp ${m} gain 5`, paramsFor({ ...fxOff, amp: { model: m, ...knobs(5) } })));
  for (const [m] of G.AMP_LIST) out.runs.push(await measure(`amp ${m} gain 10`, paramsFor({ ...fxOff, amp: { model: m, ...knobs(10) } })));
  for (const [m] of G.AMP_LIST) out.runs.push(await measure(`amp ${m} gain 0`, paramsFor({ ...fxOff, amp: { model: m, ...knobs(0) } })));
  for (let i = 0; i < G.FACTORY.length; i++) out.runs.push(await measure(`preset ${G.FACTORY[i].name}`, paramsFor({}, i)));
  for (const d of ['boost', 'od', 'dist', 'fuzz']) out.runs.push(await measure(`drive ${d} -> US clean`, paramsFor({ ...fxOff, drive: { on: true, mode: d, drive: 6, tone: 5, level: 5 }, amp: { model: 'usclean', ...knobs(4) } })));
  for (const md of ['chorus', 'flanger', 'phaser', 'tremolo']) out.runs.push(await measure(`mod ${md}`, paramsFor({ ...fxOff, mod: { on: true, mode: md, rate: 1, depth: 7, mix: 7 } })));
  for (const pa of ['EL34', '6L6', 'KT88']) out.runs.push(await measure(`brit800 master 10 PA ${pa}`, paramsFor({ ...fxOff, amp: { model: 'brit800', ...knobs(5), master: 10, pa } })));
  out.runs.push(await measure('mic at center', paramsFor({ ...fxOff, cab: { micA: { x: 0, y: 0 } } })));
  out.runs.push(await measure('mic at edge', paramsFor({ ...fxOff, cab: { micA: { x: 0.95, y: 0 } } })));
  out.runs.push(await measure('mic A + B + room', paramsFor({ ...fxOff, cab: { micB: { on: true }, room: { on: true, level: -10 } } })));
  out.runs.push(await measure('cab off (DI)', paramsFor({ ...fxOff, cab: { mode: 'off' } })));
  out.runs.push(await measure('doubler 100%', paramsFor({ ...fxOff, doubler: { on: true, width: 100, time: 20 } })));
  out.runs.push(await measure('delay pingpong fb 90', paramsFor({ ...fxOff, delay: { on: true, mode: 'pingpong', time: 300, feedback: 90, mix: 60, tone: 8 } })));
  out.runs.push(await measure('reverb 10 s mix 100', paramsFor({ ...fxOff, reverb: { on: true, decay: 10, predelay: 100, tone: 10, mix: 100 } })));
  out.runs.push(await measure('everything maxed', paramsFor({
    input: { gain: 24 }, comp: { on: true, sustain: 10, attack: 1, level: 12 }, drive: { on: true, mode: 'fuzz', drive: 10, tone: 10, level: 10 },
    amp: { model: 'modern', gain: 10, bass: 10, mid: 10, treble: 10, presence: 10, depth: 10, master: 10, level: 10, pa: 'KT88' },
    eq: { on: true, bands: [12, 12, 12, 12, 12, 12, 12], level: 12 }, doubler: { on: true, width: 100, time: 35 },
    mod: { on: true, mode: 'flanger', rate: 8, depth: 10, mix: 10 }, delay: { on: true, mode: 'stereo', time: 20, feedback: 95, mix: 100, tone: 10 },
    reverb: { on: true, decay: 10, predelay: 0, tone: 10, mix: 100 }, master: { volume: 6 } })));
  out.runs.push(await measure('gate off, modern gain 8', paramsFor({ ...fxOff, gate: { on: false }, amp: { model: 'modern', ...knobs(8) } })));
  out.runs.push(await measure('gate on,  modern gain 8', paramsFor({ ...fxOff, gate: { on: true, thresh: -62 }, amp: { model: 'modern', ...knobs(8) } })));
  out.runs.push(await measure('Megadeth preset @44.1k', paramsFor({}, 1), 44100));
  out.runs.push(await measure('Megadeth preset @96k', paramsFor({}, 1), 96000));

  // aliasing probe: pure sine through high gain, amp only (2637 Hz is a worst case, 330 Hz is a typical note)
  out.alias = {};
  for (const f0 of [330, 2637]) {
    const fs = 48000, x = new Float32Array(2 * fs);
    for (let i = 0; i < x.length; i++) x[i] = 0.3 * Math.sin(2 * Math.PI * f0 * i / fs);
    const r = await render(paramsFor({ ...fxOff, gate: { on: false }, amp: { model: 'modern', ...knobs(10), treble: 10, presence: 10 } }), x, fs, true);
    const N = 16384, P = spectrum(r.L, fs / 2, x.length, N);
    let harm = 0, rest = 0;
    for (let k = 2; k < N / 2; k++) { const f = k * fs / N, h = Math.round(f / f0); if (h >= 1 && Math.abs(f - h * f0) <= 4 * fs / N) harm += P[k]; else if (f > 40) rest += P[k]; }
    out.alias[f0 + ' Hz'] = +(10 * Math.log10(rest / harm)).toFixed(1);
  }
  out.tuner = [82.41, 110, 146.83, 196, 246.94, 329.63].map((f) => {
    const b = new Float32Array(4096); for (let i = 0; i < b.length; i++) b[i] = 0.2 * Math.sin(2 * Math.PI * f * i / 48000) + 0.05 * Math.sin(4 * Math.PI * f * i / 48000);
    const d = G.yin(b, 48000); return +(1200 * Math.log2(d / f)).toFixed(2);
  });
  return out;
});

console.log('name'.padEnd(44), 'nan', ' peak', 'rmsPlay', 'rmsTail', '  L-R', 'cpu%', 'irMs', ' bands[<80,80-250,250-800,0.8-2.5k,2.5-6k,6-12k,>12k] dB');
let bad = 0;
for (const r of results.runs) {
  if (r.nan) bad++;
  console.log(r.name.padEnd(44), String(r.nan).padStart(3), String(r.peak).padStart(5), String(r.rmsPlay).padStart(7), String(r.rmsTail).padStart(7), String(r.lr).padStart(6), String(r.cpu).padStart(4), String(r.irMs).padStart(4), ' ', JSON.stringify(r.band));
}
console.log('ALIAS (inharmonic vs harmonic energy, dB):', JSON.stringify(results.alias), '| TUNER errors (cents):', JSON.stringify(results.tuner));

// ---------- live path with Chromium's fake microphone ----------
await page.click('#powerBtn');
await page.waitForFunction(() => window.Vitrium.isRunning() || document.querySelector('#status').classList.contains('err'), null, { timeout: 15000 });
await page.waitForTimeout(2000);
const live1 = await page.evaluate(() => ({ running: window.Vitrium.isRunning(), cab: window.Vitrium.cabActive(), m: window.Vitrium.meters() }));
// walk through every preset
const presetCount = await page.evaluate(() => window.Vitrium.FACTORY.length);
for (let i = 0; i < presetCount; i++) { await page.selectOption('#presetSel', 'f:' + i); await page.waitForTimeout(150); }
await page.selectOption('#presetSel', 'f:1');
await page.waitForTimeout(400);
// drag microphone A across the speaker and check that the cabinet IR is rebuilt (A/B convolver swaps)
const before = await page.evaluate(() => window.Vitrium.irLoads());
const box = await page.locator('svg.spkview').boundingBox();
await page.mouse.move(box.x + box.width * 0.55, box.y + box.height * 0.45);
await page.mouse.down();
for (let i = 0; i <= 12; i++) { await page.mouse.move(box.x + box.width * (0.55 + 0.02 * i), box.y + box.height * (0.45 - 0.01 * i)); await page.waitForTimeout(40); }
await page.mouse.up();
await page.waitForTimeout(300);
const after = await page.evaluate(() => ({ cab: window.Vitrium.irLoads(), mic: window.Vitrium.getState().cab.micA }));
// mic B tab + room on, back position
await page.click('.mictabs button.b'); await page.waitForTimeout(100);
await page.click('.mictabs button.r'); await page.waitForTimeout(100);
await page.click('.mictabs button.a'); await page.waitForTimeout(100);
const live2 = await page.evaluate(() => ({ running: window.Vitrium.isRunning(), m: window.Vitrium.meters() }));
console.log('LIVE start', JSON.stringify(live1));
console.log('LIVE mic drag: IR reloads before', before, 'after', after.cab, 'mic A now x/y', after.mic.x, after.mic.y);
console.log('LIVE end', JSON.stringify(live2));
// recording in the browser: the WAV is downloaded when the recording stops
const dl = page.waitForEvent('download', { timeout: 10000 }).catch(() => null);
await page.click('#recBtn'); await page.waitForTimeout(1600); await page.click('#recBtn');
const download = await dl;
let recWav = null;
if (download) {
  const f = path.join(outDir, 'browser_rec.wav'); await download.saveAs(f);
  const b = fs.readFileSync(f);
  recWav = { name: download.suggestedFilename(), ch: b.readUInt16LE(22), rate: b.readUInt32LE(24), bits: b.readUInt16LE(34), secs: b.readUInt32LE(40) / (b.readUInt32LE(24) * 6) };
}
const recOk = recWav && /^Vitrium .*\.wav$/.test(recWav.name) && recWav.ch === 2 && recWav.bits === 24 && recWav.secs > 1.2 && recWav.secs < 2.5;
console.log('RECORD (browser)', recOk ? 'OK' : 'FAIL', JSON.stringify(recWav));
// tone match in the browser: the recording worklet hands over the sound in memory
const capB = await page.evaluate(async () => { const c = await window.Vitrium.captureOutput(1.5); let pk = 0; for (const v of c.x) pk = Math.max(pk, Math.abs(v)); return { n: c.x.length, fs: c.fs, pk }; });
const capOk = capB.n > 1.2 * capB.fs && capB.pk > 0.005;
console.log('CAPTURE (browser)', capOk ? 'OK' : 'FAIL', JSON.stringify(capB));
if (!recOk) errors.push('browser recording failed');
if (!capOk) errors.push('browser capture for tone match failed');
await page.screenshot({ path: path.join(outDir, 'gitamp_v2.png'), fullPage: true });
console.log('ERRORS', JSON.stringify(errors));
await browser.close();
process.exit(bad || errors.length ? 1 : 0);
