// Recording path of Vitrium Direct without sound cards: an audio-like thread writes a 441 Hz sine in 3 ms
// blocks into the shared ring, the main thread drains it every 50 ms into the WAV writer (run: node tests/test_rec.mjs)
import { Worker } from 'worker_threads';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { fileURLToPath, pathToFileURL } from 'url';
import { WavRecorder, makeRecRing, drainRecRing } from '../live/recorder.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
let fails = 0;
const check = (name, ok, info) => { console.log((ok ? 'OK  ' : 'FAIL') + ' ' + name + (info ? '  (' + info + ')' : '')); if (!ok) fails++; };

const ring = makeRecRing();
const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'vitrium-rec-test-')), 'test.wav');
const rec = new WavRecorder(file, 48000);
Atomics.store(ring.ctl, 2, 1);
const recUrl = pathToFileURL(path.resolve(here, '..', 'live', 'recorder.mjs')).href;
const w = new Worker(`
  const { workerData, parentPort } = require('worker_threads');
  import(workerData.recUrl).then(({ writeRecRing }) => {
    const ctl = new Int32Array(workerData.sab, 0, 4), data = new Float32Array(workerData.sab, 16);
    const n = 144, blk = new Float32Array(2 * n); let ph = 0, blocks = 0; const t0 = Date.now();
    const tick = () => {
      const due = Math.floor((Date.now() - t0) / 3);
      while (blocks < due && blocks < 667) { // 2 s of 3 ms blocks
        for (let i = 0; i < n; i++) { const v = 0.5 * Math.sin(2 * Math.PI * 441 * ph++ / 48000); blk[2 * i] = v; blk[2 * i + 1] = -v; }
        writeRecRing(ctl, data, blk, n); blocks++;
      }
      if (blocks < 667) setTimeout(tick, 1); else parentPort.postMessage('done');
    };
    tick();
  });`, { eval: true, workerData: { sab: ring.sab, recUrl } });
const drain = setInterval(() => drainRecRing(ring, (buf, n) => rec.push(buf, n, 2)), 50);
const flush = setInterval(() => rec.flush(), 250);
await new Promise((r) => w.on('message', r));
clearInterval(drain); clearInterval(flush);
drainRecRing(ring, (buf, n) => rec.push(buf, n, 2));
await rec.close();

const b = fs.readFileSync(file);
const frames = b.readUInt32LE(40) / 6;
check('WAV header: RIFF, stereo, 48 kHz, 24-bit', b.toString('ascii', 0, 4) === 'RIFF' && b.toString('ascii', 8, 12) === 'WAVE' && b.readUInt16LE(22) === 2 && b.readUInt32LE(24) === 48000 && b.readUInt16LE(34) === 24);
check('every block arrived, nothing dropped', frames === 667 * 144 && Atomics.load(ring.ctl, 3) === 0, `${frames} frames, dropped ${Atomics.load(ring.ctl, 3)}`);
check('file size matches the header', b.length === 44 + frames * 6, `${b.length} B`);
// the samples are the sine, continuous across block and drain boundaries, right channel inverted
let err = 0;
for (let i = 0; i < frames; i++) {
  const o = 44 + 6 * i;
  const get = (k) => { let v = b[o + k] | (b[o + k + 1] << 8) | (b[o + k + 2] << 16); if (v & 0x800000) v -= 0x1000000; return v / 8388607; };
  const want = 0.5 * Math.sin(2 * Math.PI * 441 * i / 48000);
  err = Math.max(err, Math.abs(get(0) - want), Math.abs(get(3) + want));
}
check('samples are exact and in order (24-bit accuracy)', err < 2e-6, 'max error ' + err.toExponential(2));
fs.rmSync(path.dirname(file), { recursive: true, force: true });
console.log(fails ? `${fails} check(s) failed` : 'all recording checks passed');
process.exit(fails ? 1 : 0);
