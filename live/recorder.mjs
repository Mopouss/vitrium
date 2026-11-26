// ===================== Vitrium – recording what you play (WAV, 24-bit stereo) =====================
// push() only converts and queues; the file is written asynchronously (never inside the audio callback),
// and the WAV header gets its final sizes when the recording is closed.
import fs from 'fs';

function header(rate, frames) {
  const ch = 2, bits = 24, align = ch * bits / 8, data = frames * align;
  const b = Buffer.alloc(44);
  b.write('RIFF', 0); b.writeUInt32LE(36 + data, 4); b.write('WAVE', 8);
  b.write('fmt ', 12); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(ch, 22);
  b.writeUInt32LE(rate, 24); b.writeUInt32LE(rate * align, 28); b.writeUInt16LE(align, 32); b.writeUInt16LE(bits, 34);
  b.write('data', 36); b.writeUInt32LE(data, 40);
  return b;
}

export class WavRecorder {
  constructor(file, rate) {
    this.file = file; this.rate = rate; this.frames = 0; this.peak = 0;
    this.fd = fs.openSync(file, 'w');
    fs.writeSync(this.fd, header(rate, 0));
    this.pos = 44; this.queue = []; this.writing = Promise.resolve(); this.error = null;
  }
  get seconds() { return this.frames / this.rate; }
  // f: interleaved Float32 with ch channels (the first two are recorded), n frames
  push(f, n, ch) {
    const b = Buffer.allocUnsafe(n * 6);
    let pk = this.peak;
    for (let i = 0, o = 0; i < n; i++) {
      for (let c = 0; c < 2; c++) {
        let v = f[i * ch + (ch > 1 ? c : 0)];
        const a = v < 0 ? -v : v; if (a > pk) pk = a;
        v = v >= 1 ? 8388607 : v <= -1 ? -8388608 : Math.round(v * 8388607);
        b[o++] = v & 255; b[o++] = (v >> 8) & 255; b[o++] = (v >> 16) & 255;
      }
    }
    this.peak = pk;
    this.queue.push(b); this.frames += n;
  }
  flush() { // hand the queued audio to the disk (asynchronously, in order)
    if (!this.queue.length || this.error) return;
    const buf = this.queue.length === 1 ? this.queue[0] : Buffer.concat(this.queue);
    this.queue = [];
    const at = this.pos; this.pos += buf.length;
    this.writing = this.writing.then(() => new Promise((res) => fs.write(this.fd, buf, 0, buf.length, at, (e) => { if (e && !this.error) this.error = e; res(); })));
  }
  async close() {
    this.flush();
    await this.writing;
    try { fs.writeSync(this.fd, header(this.rate, this.frames), 0, 44, 0); } catch (e) { if (!this.error) this.error = e; }
    try { fs.closeSync(this.fd); } catch (e) { /* ignore */ }
    if (this.frames === 0) { try { fs.unlinkSync(this.file); } catch (e) { /* ignore */ } }
    if (this.error) throw this.error;
  }
}

// a ring of stereo frames shared with the audio thread of Vitrium Direct: [write, read, on, dropped] + samples
export const REC_RING = 1 << 17; // 2.7 s at 48 kHz – the main thread drains it every 50 ms
export function makeRecRing() {
  const sab = new SharedArrayBuffer(16 + 4 * 2 * REC_RING);
  return { sab, ctl: new Int32Array(sab, 0, 4), data: new Float32Array(sab, 16, 2 * REC_RING) };
}

// main thread: move everything the audio thread wrote since last time into push(interleavedStereo, frames)
export function drainRecRing(ring, push) {
  const c = ring.ctl, w = Atomics.load(c, 0), r = Atomics.load(c, 1);
  const n = (w - r) | 0;
  if (n <= 0) return 0;
  const buf = new Float32Array(2 * n);
  for (let i = 0; i < n; i++) { const k = ((r + i) & (REC_RING - 1)) * 2; buf[2 * i] = ring.data[k]; buf[2 * i + 1] = ring.data[k + 1]; }
  Atomics.store(c, 1, (r + n) | 0);
  if (push) push(buf, n);
  return n;
}
// audio thread: append n stereo frames (interleaved) if recording is on; never waits
export function writeRecRing(ctl, data, src, n) {
  if (!Atomics.load(ctl, 2)) return;
  const w = Atomics.load(ctl, 0), r = Atomics.load(ctl, 1);
  if (((w - r) | 0) + n > REC_RING) { Atomics.add(ctl, 3, n); return; } // main thread too slow: drop, never block the sound
  for (let i = 0; i < n; i++) { const k = ((w + i) & (REC_RING - 1)) * 2; data[k] = src[2 * i]; data[k + 1] = src[2 * i + 1]; }
  Atomics.store(ctl, 0, (w + n) | 0);
}
