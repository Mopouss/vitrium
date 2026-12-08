// The VST3 bridge, the engine's side (live/plugin_bridge.mjs + plugin_worker.mjs), without the C++ plugin: this test
// plays the plugin through the same shared memory and events. The sound that comes back equals Vitrium's chain run
// offline on the same input, at the DAW's rate; a released slot stops its worker, a new claim gets a fresh one.
// Run: node tests/test_bridge.mjs
import fs from 'fs';
import os from 'os';
import path from 'path';
import { fileURLToPath, pathToFileURL } from 'url';
import { createRequire } from 'module';
import { startEngine } from '../live/engine.mjs';
import { BRIDGE, makeWin, mapShared, resampleIRTo } from '../live/plugin_bridge.mjs';
import { LiveChain, extractWorkletSource } from '../live/dsp_host.mjs';
const here = path.dirname(fileURLToPath(import.meta.url));
let fails = 0;
const ok = (c, msg, info) => { console.log((c ? 'OK  ' : 'FAIL') + ' ' + msg + (info !== undefined ? '  (' + info + ')' : '')); if (!c) fails++; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const require = createRequire(import.meta.url);
const koffi = createRequire(path.join(here, '..', 'live', 'x.js'))('koffi');
// the sound settings of Vitrium's default preset, as the page sends them
const { chromium } = require('playwright');
const browser = await chromium.launch();
const pg = await browser.newPage();
await pg.goto(pathToFileURL(path.join(here, '..', 'Vitrium.html')).href);
await pg.waitForFunction(() => !!window.Vitrium);
const params = await pg.evaluate(() => window.Vitrium.workletParams());
const direct = { ...params, cab: { ...params.cab, mode: 'off' } }; // no cab IR: the amp alone
const IR = { f: Float32Array.from({ length: 3000 }, (_, i) => Math.exp(-i / 300) * Math.sin(i * 0.37) * 0.05), rate: 48000 }; // a made-up cab
await browser.close();
const w = makeWin(koffi);
const name = 'Local\\VitriumBridgeT' + process.pid;
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'vitrium-bridge-'));
const port = 19400 + Math.floor(Math.random() * 400);
const eng = await startEngine({ port, fake: true, recordDir: tmp, log: () => {}, bridgeName: name });
const src = extractWorkletSource(fs.readFileSync(path.join(here, '..', 'Vitrium.html'), 'utf8'));
const dir = mapShared(w, name, BRIDGE.DIR_BYTES);
const I = (off, n = 1) => { const a = new Int32Array(n); w.rd(a, dir.p + off, 4 * n); return a; };
const put = (off, ...v) => w.wr(dir.p + off, Int32Array.from(v), 4 * v.length);

try {
  await fetch(`http://127.0.0.1:${port}/api/params`, { method: 'POST', headers: { 'X-Vitrium': '1' }, body: JSON.stringify(direct) });
  const h0 = I(0, 4); await sleep(450); const h1 = I(0, 4);
  ok(h0[0] === BRIDGE.MAGIC && h1[2] > h0[2] && h1[3] === process.pid, 'the engine publishes the directory and a heartbeat', `beat ${h0[2]} -> ${h1[2]}`);

  const play = async (slot, gen, rate, blocks, bs, P = direct, ir = null) => { // claim a slot as the plugin does, send blocks, collect the output
    const so = 64 + 32 * slot;
    put(so + 4, process.pid, rate, bs); put(so + 20, gen); put(so, 1);
    const t0 = Date.now(); while (I(so + 16)[0] !== gen && Date.now() - t0 < 5000) await sleep(20);
    const served = I(so + 16)[0] === gen;
    await sleep(300); // a cab IR is prepared in steps
    const base = `${name}.${slot}`, mem = mapShared(w, base, BRIDGE.SLOT_BYTES);
    const go = w.CreateEventW(null, 0, 0, base + '.go'), done = w.CreateEventW(null, 0, 0, base + '.done');
    const x = new Float32Array(2 * bs * blocks); // a plucked low E (the same left and right) and a quiet sine
    for (let i = 0, s = 1; i < bs * blocks; i++) { s = (s * 16807) % 2147483647; const env = Math.exp(-(i % rate) / (0.4 * rate)); const v = 0.3 * env * Math.sin(2 * Math.PI * 82.4 * i / rate) * (1 + 0.2 * (s / 2147483647 - 0.5)) + 0.02 * Math.sin(2 * Math.PI * 660 * i / rate); x[2 * i] = v; x[2 * i + 1] = v; }
    const y = new Float32Array(x.length), H = Int32Array.of(bs, 0, 0, 0), D = new Int32Array(1);
    let miss = 0, worst = 0, sum = 0;
    for (let b = 0; b < blocks; b++) {
      H[1] = b + 1;
      w.wr(mem.p + BRIDGE.SLOT_HDR, x.subarray(2 * bs * b, 2 * bs * (b + 1)), 8 * bs);
      w.wr(mem.p, H, 16);
      const t = performance.now(); w.SetEvent(go);
      const r = w.WaitForSingleObject(done, 2000), dt = performance.now() - t;
      w.rd(D, mem.p + 8, 4);
      if (r !== 0 || D[0] !== b + 1) { miss++; continue; }
      if (b > 3) { worst = Math.max(worst, dt); sum += dt; }
      const o = new Float32Array(2 * bs); w.rd(o, mem.p + BRIDGE.SLOT_HDR + 8 * BRIDGE.MAXN, 8 * bs); y.set(o, 2 * bs * b);
    }
    w.CloseHandle(go); w.CloseHandle(done); mem.close();
    const ref = new LiveChain(src, rate); ref.setParams(P); if (ir) { ref.sim.setIRSync(resampleIRTo(ir, rate)); ref.route(); } const ry = new Float32Array(x.length);
    for (let b = 0; b < blocks; b++) { const o = new Float32Array(2 * bs); ref.process(x.subarray(2 * bs * b, 2 * bs * (b + 1)), 2, o, 2, bs); ry.set(o, 2 * bs * b); }
    let d = 0, pk = 0; for (let i = 0; i < y.length; i++) { d = Math.max(d, Math.abs(y[i] - ry[i])); pk = Math.max(pk, Math.abs(ry[i])); }
    return { served, miss, d, pk, avg: sum / Math.max(1, blocks - 4), worst };
  };

  const a = await play(3, 1, 48000, 200, 256);
  ok(a.served && a.miss === 0, 'a plugin claims a slot, the engine starts its worker and answers every block', `${a.miss} missed`);
  ok(a.pk > 0.01 && a.d <= 1e-6 * Math.max(1, a.pk), 'the sound = Vitrium\'s chain on the same guitar', `max diff ${a.d.toExponential(1)}, peak ${a.pk.toFixed(3)}`);
  ok(a.avg < 1, 'a block of 256 goes there and back fast (no added latency: inside the DAW\'s own block)', `avg ${a.avg.toFixed(3)} ms, worst ${a.worst.toFixed(2)} ms of 5.3 ms`);

  put(64 + 32 * 3, 0); await sleep(500); // the plugin goes away; the app switches the cab on and sends its IR (at 48 kHz)
  const cab = { ...params, cab: { ...params.cab, mode: 'sim' } }, post = (u, b, bin) => fetch(`http://127.0.0.1:${port}${u}`, { method: 'POST', headers: { 'X-Vitrium': '1' }, body: bin ? b : JSON.stringify(b) });
  await post('/api/params', cab); await post('/api/ir?kind=sim&rate=48000', Buffer.from(IR.f.buffer), true);
  const b = await play(3, 2, 44100, 80, 512, cab, IR);
  ok(b.served && b.miss === 0 && b.pk > 0.01 && b.d <= 1e-5 * Math.max(1, b.pk), 'released and claimed again at 44.1 kHz with the cab on: a fresh worker at the DAW\'s rate, the cab IR resampled', `max diff ${b.d.toExponential(1)}, peak ${b.pk.toFixed(3)}`);
  put(64 + 32 * 3, 0);

  // a slot whose program is gone (DAW crashed) is freed by the engine
  put(64 + 32 * 7 + 4, 999999); put(64 + 32 * 7, 1); await sleep(500);
  ok(I(64 + 32 * 7)[0] === 0, 'a slot left by a crashed DAW is freed');
} catch (e) { ok(false, 'no errors', e.stack); }
dir.close();
eng.close();
fs.rmSync(tmp, { recursive: true, force: true });
console.log(fails ? `${fails} bridge check(s) failed` : 'ALL OK');
process.exit(fails ? 1 : 0);
