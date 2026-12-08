// Own amp capture, the recording part (live/engine.mjs /api/reamp*, LiveChain.reamp in live/dsp_host.mjs): the engine plays
// the capture signal out of the sound card, records the amp's answer at the same sample index, and the recording lines up
// with the signal (NAMTrain.align). The test sound card sends its output back through a fake "amp" with a known delay.
// Run: node tests/test_reamp.mjs
import fs from 'fs';
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';
import { startEngine } from '../live/engine.mjs';
const here = path.dirname(fileURLToPath(import.meta.url));
const NT = new Function(fs.readFileSync(path.join(here, '..', 'src', 'nam_train.js'), 'utf8') + '\nreturn NAMTrain;')();
let fails = 0;
const ok = (c, msg, info) => { console.log((c ? 'OK  ' : 'FAIL') + ' ' + msg + (info !== undefined ? '  (' + info + ')' : '')); if (!c) fails++; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'vitrium-reamp-'));
const port = 18900 + Math.floor(Math.random() * 500);
const eng = await startEngine({ port, fake: true, recordDir: tmp, log: () => {} });
const base = `http://127.0.0.1:${port}`;
const post = async (p, body, raw) => (await fetch(base + p, { method: 'POST', headers: { 'X-Vitrium': '1' }, body: raw ? body : JSON.stringify(body || {}) })).json();
const get = async (p) => (await fetch(base + p)).json();
const events = new AbortController(); // a page is "open" (without one the engine switches the sound off after 20 s)
fetch(base + '/api/events', { signal: events.signal }).then((r) => r.body.getReader()).then(async (rd) => { for (;;) { const { done } = await rd.read(); if (done) break; } }).catch(() => {});
try {
  const st = await post('/api/start', {});
  ok(st.ok, 'the test sound card runs', st.rate);
  const fs_ = st.rate, DELAY = 300;
  await post('/api/fake', { loop: { delay: DELAY } });
  const sig = NT.signal(fs_, 5, { play: 4, val: 2 });

  // a signal at another rate is refused (the page makes it again at the engine's rate)
  const bad = await post('/api/reamp/load?rate=44100', Buffer.from(sig.x.buffer), true);
  ok(!bad.ok && bad.error === 'rate' && bad.rate === fs_, 'a signal at the wrong rate is refused and the engine says its rate', JSON.stringify(bad));

  const ld = await post(`/api/reamp/load?rate=${fs_}&tail=1`, Buffer.from(sig.x.buffer), true);
  ok(ld.ok && ld.signal === sig.x.length && ld.len === sig.x.length + fs_ && ld.state === 0, 'the signal is loaded (with 1 s of tail for the round trip)', `${ld.signal} + ${ld.len - ld.signal}`);

  // level check: the loud sweep loops, the input peak is reported, nothing is recorded
  await post('/api/reamp', { mode: 'check', ch: 0, gain: 0.5, a: sig.loud, b: sig.loudEnd });
  await sleep(600); await get('/api/reamp/state'); await sleep(800);
  const chk = await get('/api/reamp/state');
  ok(chk.state === 3 && chk.peakIn > 0.05 && chk.peakOut > 0.005 && chk.peakOut <= 0.5 * 0.451, 'level check: the signal goes out and the amp is heard back', `out ${chk.peakOut.toFixed(3)}, in ${chk.peakIn.toFixed(3)}`);
  await post('/api/reamp', { gain: 0.9 });
  await sleep(700); await get('/api/reamp/state'); await sleep(700);
  const chk2 = await get('/api/reamp/state');
  ok(chk2.peakIn > chk.peakIn, 'level check: more output level, more input', `${chk.peakIn.toFixed(3)} -> ${chk2.peakIn.toFixed(3)}`);

  // the recording: runs in real time on the test card, then stops by itself and mutes the output
  const g = 0.8, rs = await post('/api/reamp', { mode: 'rec', gain: g });
  ok(rs.ok && rs.state === 1, 'recording starts');
  const t0 = Date.now(); let s = null;
  while (Date.now() - t0 < (sig.x.length / fs_ + 15) * 1000) { await sleep(500); s = await get('/api/reamp/state'); if (s.state !== 1) break; }
  ok(s && s.state === 2 && s.pos >= s.len, 'the recording ends by itself after the signal and its tail', `${((Date.now() - t0) / 1000).toFixed(1)} s for ${(s.len / fs_).toFixed(1)} s`);
  const tk = await fetch(base + '/api/reamp/take'), y = new Float32Array(await tk.arrayBuffer());
  ok(tk.headers.get('x-rate') === String(fs_) && y.length === s.len, 'the take comes back as raw float32', `${y.length} samples`);

  // the fake amp, computed offline on what was sent: the aligned take must equal it
  const want = new Float32Array(sig.x.length);
  { let px = 0, lp = 0; for (let i = 0; i < want.length; i++) { const v = g * sig.x[i], e = v - 0.6 * px; px = v; lp += 0.35 * (Math.tanh(4 * e + 0.3) - Math.tanh(0.3) - lp); want[i] = 0.5 * lp; } }
  const r = NT.align(sig, y);
  let num = 0, den = 0; if (r.ok) for (let t = sig.trainStart; t < sig.valEnd; t++) { num += (r.y[t] - want[t]) ** 2; den += want[t] ** 2; }
  ok(r.ok && Math.round(r.delay) === DELAY + 128 && Math.abs(r.driftPpm) < 0.5 && num / den < 1e-9, 'the take lines up with the signal: round trip found, same clock, sample-exact',
    `delay ${r.delay.toFixed(2)} (fake card ${DELAY} + 1 block of 128), drift ${r.driftPpm.toFixed(2)} ppm, error ${(num / den).toExponential(1)}`);

  // done = muted: nothing of the signal or the guitar goes out until the page lets go
  await sleep(300); await get('/api/reamp/state'); await sleep(500);
  const after = await get('/api/reamp/state');
  ok(after.state === 2 && after.peakOut === 0, 'after the recording the output stays muted');

  // a stream that stops in the middle aborts the recording (the round trip would change)
  await post('/api/reamp', { mode: 'rec' }); await sleep(400);
  await post('/api/stop', {});
  const ab = await get('/api/reamp/state');
  ok(ab.state === 4, 'sound switched off during the recording = aborted', ab.state);

  // letting go: the normal sound comes back
  const off = await post('/api/reamp/load', Buffer.alloc(0), true);
  ok(off.ok && !off.loaded, 'an empty load frees the capture');
} catch (e) { ok(false, 'no errors', e.stack); }
await post('/api/fake', { loop: null }).catch(() => {});
events.abort();
eng.close();
fs.rmSync(tmp, { recursive: true, force: true });
console.log(fails ? `${fails} reamp check(s) failed` : 'ALL OK');
process.exit(fails ? 1 : 0);
