// Automated checks for GitAmp.html (run: node gitarovy_amp/tests/test_dsp.mjs)
// 1) offline renders of a synthetic guitar through the real worklet code
// 2) live start with Chromium's fake audio input, meters + screenshot
import { createRequire } from 'module';
import path from 'path';
import { fileURLToPath } from 'url';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const here = path.dirname(fileURLToPath(import.meta.url));
const htmlPath = path.resolve(here, '..', 'GitAmp.html');
const outDir = process.argv[2] || path.resolve(here, 'out');

const browser = await chromium.launch({
  args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--autoplay-policy=no-user-gesture-required'],
});
const page = await browser.newPage({ viewport: { width: 1360, height: 900 } });
const errors = [];
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
page.on('pageerror', (e) => errors.push(String(e)));
await page.goto('file://' + htmlPath);
await page.waitForFunction(() => !!window.GitAmp);

const results = await page.evaluate(async () => {
  const G = window.GitAmp;
  // ---------- helpers ----------
  let seed = 12345;
  const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296 * 2 - 1; };
  function pluck(out, fs, start, freq, amp, dur) {
    const N = Math.max(2, Math.round(fs / freq));
    const b = new Float32Array(N);
    let lp = 0;
    for (let i = 0; i < N; i++) { lp += 0.5 * (rnd() - lp); b[i] = lp; }
    const s0 = Math.round(start * fs), n = Math.min(out.length - s0, Math.round(dur * fs));
    let i = 0;
    for (let k = 0; k < n; k++) {
      const j = (i + 1) % N;
      const y = b[i];
      b[i] = 0.4985 * (b[i] + b[j]);
      i = j;
      out[s0 + k] += amp * y;
    }
  }
  function guitar(fs) {
    const dur = 8, x = new Float32Array(dur * fs);
    const E = [82.41, 123.47, 164.81, 207.65, 246.94, 329.63];
    const A5 = [110, 164.81, 220];
    for (let s = 0; s < 4; s++) {
      const ch = s % 2 ? A5 : E;
      ch.forEach((f, k) => pluck(x, fs, s + k * 0.012, f, 1, 1.2));
    }
    [220, 261.63, 293.66, 329.63, 392, 440, 392, 329.63].forEach((f, k) => pluck(x, fs, 4 + k * 0.25, f, 1.3, 0.6));
    let pk = 0;
    for (let i = 0; i < 6.2 * fs; i++) pk = Math.max(pk, Math.abs(x[i]));
    for (let i = 0; i < x.length; i++) x[i] *= 0.3 / pk;           // peaks at about -10 dBFS
    for (let i = Math.round(6.2 * fs); i < x.length; i++) x[i] = 0;
    for (let i = 0; i < x.length; i++) x[i] += rnd() * 0.0002;      // interface noise, about -77 dBFS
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
    if (ampOnly) amp.connect(ctx.destination); else amp.connect(fx).connect(ctx.destination);
    src.start();
    const t0 = performance.now();
    const out = await ctx.startRendering();
    return { L: out.getChannelData(0), R: out.getChannelData(1), ms: performance.now() - t0 };
  }
  function fft(re, im) {
    const n = re.length;
    for (let i = 1, j = 0; i < n; i++) { let bit = n >> 1; for (; j & bit; bit >>= 1) j ^= bit; j ^= bit; if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; } }
    for (let len = 2; len <= n; len <<= 1) {
      const a = -2 * Math.PI / len, wr = Math.cos(a), wi = Math.sin(a);
      for (let i = 0; i < n; i += len) {
        let cr = 1, ci = 0;
        for (let k = 0; k < len / 2; k++) {
          const ur = re[i + k], ui = im[i + k];
          const vr = re[i + k + len / 2] * cr - im[i + k + len / 2] * ci, vi = re[i + k + len / 2] * ci + im[i + k + len / 2] * cr;
          re[i + k] = ur + vr; im[i + k] = ui + vi; re[i + k + len / 2] = ur - vr; im[i + k + len / 2] = ui - vi;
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

  function paramsFor(over, presetIdx = 1) {
    const s = G.factoryState(presetIdx);
    G.mergeDeep(s, over || {});
    return JSON.parse(JSON.stringify(s));
  }
  async function measure(name, params, fs = 48000, ampOnly = false) {
    const x = guitar(fs);
    const r = await render(params, x, fs, ampOnly);
    const P = spectrum(r.L, 0, Math.round(6 * fs));
    return {
      name, fs,
      nan: nanCount(r.L) + nanCount(r.R),
      peak: peakDb(r.L),
      rmsPlay: rmsDb(r.L, 0, Math.round(6 * fs)),
      rmsTail: rmsDb(r.L, Math.round(7.3 * fs), r.L.length),
      lrDiff: rmsDb(Float32Array.from(r.L, (v, i) => v - r.R[i]), 0, Math.round(6 * fs)),

      band: bands(P, fs),
      cpu: +(r.ms / (x.length / fs * 1000) * 100).toFixed(2),
    };
  }

  const out = { input: null, runs: [] };
  { const x = guitar(48000); out.input = { peak: peakDb(x), rms: rmsDb(x, 0, 6 * 48000), band: bands(spectrum(x, 0, 6 * 48000), 48000) }; }

  const allOff = { comp: { on: false }, drive: { on: false }, mod: { on: false }, delay: { on: false }, reverb: { on: false }, eq: { on: false } };
  for (const m of ['clean', 'crunch', 'lead', 'modern']) {
    out.runs.push(await measure(`model ${m} (all knobs 5, fx off)`, paramsFor({ ...allOff, amp: { model: m, gain: 5, bass: 5, mid: 5, treble: 5, presence: 5, master: 5, level: 5 } })));
  }
  for (const m of ['clean', 'crunch', 'lead', 'modern']) {
    out.runs.push(await measure(`model ${m} gain 10`, paramsFor({ ...allOff, amp: { model: m, gain: 10, bass: 5, mid: 5, treble: 5, presence: 5, master: 5, level: 5 } })));
  }
  for (let i = 0; i < G.FACTORY.length; i++) out.runs.push(await measure(`preset ${G.FACTORY[i].name}`, paramsFor({}, i)));
  for (const d of ['boost', 'od', 'dist', 'fuzz']) out.runs.push(await measure(`drive ${d} into clean`, paramsFor({ ...allOff, drive: { on: true, mode: d, drive: 6, tone: 5, level: 5 }, amp: { model: 'clean', gain: 4 } })));
  for (const m of ['chorus', 'flanger', 'phaser', 'tremolo']) out.runs.push(await measure(`mod ${m}`, paramsFor({ ...allOff, mod: { on: true, mode: m, rate: 1, depth: 7, mix: 7 } })));
  out.runs.push(await measure('delay pingpong fb 90', paramsFor({ ...allOff, delay: { on: true, mode: 'pingpong', time: 300, feedback: 90, mix: 60, tone: 8 } })));
  out.runs.push(await measure('reverb 10 s mix 100', paramsFor({ ...allOff, reverb: { on: true, decay: 10, predelay: 100, tone: 10, mix: 100 } })));
  out.runs.push(await measure('eq extremes +12/-12', paramsFor({ ...allOff, eq: { on: true, bands: [12, -12, 12, -12, 12, -12, 12], level: 12 } })));
  out.runs.push(await measure('everything maxed', paramsFor({
    input: { gain: 24 }, comp: { on: true, sustain: 10, attack: 1, level: 12 }, drive: { on: true, mode: 'fuzz', drive: 10, tone: 10, level: 10 },
    amp: { model: 'modern', gain: 10, bass: 10, mid: 10, treble: 10, presence: 10, master: 10, level: 10 }, eq: { on: true, bands: [12, 12, 12, 12, 12, 12, 12], level: 12 },
    mod: { on: true, mode: 'flanger', rate: 8, depth: 10, mix: 10 }, delay: { on: true, mode: 'stereo', time: 20, feedback: 95, mix: 100, tone: 10 },
    reverb: { on: true, decay: 10, predelay: 0, tone: 10, mix: 100 }, master: { volume: 6 } })));
  out.runs.push(await measure('gate off, modern gain 8 (noise check)', paramsFor({ ...allOff, gate: { on: false }, amp: { model: 'modern', gain: 8 } })));
  out.runs.push(await measure('gate on, modern gain 8 (noise check)', paramsFor({ ...allOff, gate: { on: true, thresh: -62 }, amp: { model: 'modern', gain: 8 } })));
  out.runs.push(await measure('cab off (DI) crunch', paramsFor({ ...allOff, cab: { type: 'off' } })));
  out.runs.push(await measure('preset Metal @44.1k', paramsFor({}, 4), 44100));
  out.runs.push(await measure('preset Metal @96k (2x OS)', paramsFor({}, 4), 96000));

  // aliasing probe: pure 2637 Hz sine through high gain, no cab
  {
    const fs = 48000, f0 = 2637, x = new Float32Array(2 * fs);
    for (let i = 0; i < x.length; i++) x[i] = 0.3 * Math.sin(2 * Math.PI * f0 * i / fs);
    const r = await render(paramsFor({ ...allOff, gate: { on: false }, cab: { type: 'off' }, amp: { model: 'modern', gain: 10, treble: 10, presence: 10 } }), x, fs, true);
    const N = 16384, P = spectrum(r.L, fs / 2, x.length, N);
    let harm = 0, rest = 0;
    for (let k = 2; k < N / 2; k++) {
      const f = k * fs / N, h = Math.round(f / f0);
      const isH = h >= 1 && Math.abs(f - h * f0) <= 4 * fs / N;
      if (isH) harm += P[k]; else if (f > 40) rest += P[k];
    }
    out.alias = { ratioDb: +(10 * Math.log10(rest / harm)).toFixed(1) };
    // same measurement for a naive (not oversampled) hard distortion, for reference
    const y = new Float64Array(x.length);
    for (let i = 0; i < x.length; i++) y[i] = Math.tanh(x[i] * 300);
    const P2 = spectrum(y, fs / 2, x.length, N);
    let h2 = 0, r2 = 0;
    for (let k = 2; k < N / 2; k++) { const f = k * fs / N, h = Math.round(f / f0); if (h >= 1 && Math.abs(f - h * f0) <= 4 * fs / N) h2 += P2[k]; else if (f > 40) r2 += P2[k]; }
    out.alias.naiveDb = +(10 * Math.log10(r2 / h2)).toFixed(1);
  }

  // tuner check on clean sines
  out.tuner = [82.41, 110, 146.83, 196, 246.94, 329.63].map((f) => {
    const b = new Float32Array(4096); for (let i = 0; i < b.length; i++) b[i] = 0.2 * Math.sin(2 * Math.PI * f * i / 48000) + 0.05 * Math.sin(4 * Math.PI * f * i / 48000);
    const d = G.yin(b, 48000); return { f, detected: +d.toFixed(2), cents: +(1200 * Math.log2(d / f)).toFixed(2) };
  });
  return out;
});

console.log('INPUT', JSON.stringify(results.input));
console.log('name'.padEnd(44), 'nan', 'peak', 'rmsPlay', 'rmsTail', 'L-R', 'cpu%', ' bands[<80,80-250,250-800,0.8-2.5k,2.5-6k,6-12k,>12k] dB');
for (const r of results.runs) {
  console.log(r.name.padEnd(44), String(r.nan).padStart(3), String(r.peak).padStart(5), String(r.rmsPlay).padStart(7), String(r.rmsTail).padStart(7), String(r.lrDiff).padStart(6), String(r.cpu).padStart(5), ' ', JSON.stringify(r.band));
}
console.log('ALIAS (inharmonic/harmonic energy):', JSON.stringify(results.alias));
console.log('TUNER', JSON.stringify(results.tuner));

// ---------- live path with Chromium's fake microphone ----------
await page.click('#powerBtn');
await page.waitForFunction(() => window.GitAmp.isRunning() || document.querySelector('#status').classList.contains('err'), null, { timeout: 15000 });
await page.waitForTimeout(2500);
const live = await page.evaluate(() => ({
  running: window.GitAmp.isRunning(),
  status: document.querySelector('#status').textContent,
  meters: window.GitAmp.meters(),
  inW: document.querySelector('#mIn').style.width,
  outW: document.querySelector('#mOut').style.width,
}));
console.log('LIVE', JSON.stringify(live));
// preset switch + tuner while running must not throw
await page.selectOption('#presetSel', 'f:4');
await page.click('#tunerBtn');
await page.waitForTimeout(800);
await page.click('#tunerBtn');
await page.screenshot({ path: path.join(outDir, 'gitamp_screenshot.png'), fullPage: true });
console.log('ERRORS', JSON.stringify(errors));
await browser.close();
