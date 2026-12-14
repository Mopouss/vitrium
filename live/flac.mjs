// FLAC encoder (lossless, 24 or 16 bit, stereo) for the studio's export and the saved instruments of a song. Own code: fixed and LPC predictors (Levinson-Durbin
// on a Tukey-windowed block, orders up to 12), Rice-coded residual with partitions, stereo decorrelation (left/side,
// right/side, mid/side, whichever is smallest per block), STREAMINFO with the MD5 of the samples, a Vorbis comment with
// the title. Format: https://xiph.org/flac/format.html (RFC 9639).
// Copyright (C) 2026 the Vitrium authors. GNU GPL v3 or later (see LICENSE).
import crypto from 'crypto';

const BLOCK = 4096, MAX_LPC = 12, PREC = 15;

class Bits {
  constructor(n = 1 << 16) { this.b = new Uint8Array(n); this.len = 0; this.acc = 0; this.nacc = 0; }
  grow(k) { if (this.len + k > this.b.length) { const nb = new Uint8Array(Math.max(this.b.length * 2, this.len + k + 1024)); nb.set(this.b.subarray(0, this.len)); this.b = nb; } }
  put(n, v) { // n <= 32 bits of v (v >= 0 or two's complement within n bits)
    if (n > 24) { this.put(n - 16, Math.floor(v / 65536) & ((1 << (n - 16)) - 1)); this.put(16, v & 65535); return; }
    this.acc = (this.acc << n) | (v & ((1 << n) - 1)); this.nacc += n;
    this.grow(4);
    while (this.nacc >= 8) { this.nacc -= 8; this.b[this.len++] = (this.acc >>> this.nacc) & 255; }
    this.acc &= (1 << this.nacc) - 1;
  }
  unary(q) { while (q >= 24) { this.put(24, 0); q -= 24; } this.put(q + 1, 1); } // q zeros, then a one
  align() { if (this.nacc) this.put(8 - this.nacc, 0); }
  bytes() { return this.b.subarray(0, this.len); }
}

const CRC8 = new Uint8Array(256), CRC16 = new Uint16Array(256);
for (let i = 0; i < 256; i++) {
  let c = i; for (let k = 0; k < 8; k++) c = c & 128 ? ((c << 1) ^ 0x07) & 255 : (c << 1) & 255; CRC8[i] = c;
  let d = i << 8; for (let k = 0; k < 8; k++) d = d & 0x8000 ? ((d << 1) ^ 0x8005) & 0xffff : (d << 1) & 0xffff; CRC16[i] = d;
}
const crc8 = (b, a, e) => { let c = 0; for (let i = a; i < e; i++) c = CRC8[c ^ b[i]]; return c; };
const crc16 = (b, a, e) => { let c = 0; for (let i = a; i < e; i++) c = ((c << 8) ^ CRC16[(c >> 8) ^ b[i]]) & 0xffff; return c; };

// ---- residual coding: partitioned Rice; returns the cost in bits and writes when `out` is given ----
function riceCost(res, order, n, plan) { // picks the partition order and the Rice parameters (sums at the finest order, merged in pairs)
  let maxP = 0;
  while (maxP < 8 && n % (2 << maxP) === 0 && (n >> (maxP + 1)) > order) maxP++;
  let parts = 1 << maxP, len = n >> maxP, sums = new Float64Array(parts), cnts = new Float64Array(parts);
  for (let j = 0; j < parts; j++) {
    let s = 0; const a = j === 0 ? order : 0;
    for (let i = j * len + a; i < (j + 1) * len; i++) { const r = res[i]; s += r < 0 ? -2 * r - 1 : 2 * r; }
    sums[j] = s; cnts[j] = len - a;
  }
  let best = Infinity;
  for (let p = maxP; p >= 0; p--) {
    const np = 1 << p, ks = new Array(np); let bits = 6, esc = false;
    for (let j = 0; j < np; j++) {
      const sum = sums[j], cnt = cnts[j];
      let k = sum > cnt ? Math.floor(Math.log2(sum / cnt)) : 0, cb = Infinity, ck = 0;
      for (let t = k - 1; t <= k + 1; t++) {
        if (t < 0 || t > 30) continue;
        const c = (t + 1) * cnt + Math.floor(sum / 2 ** t); // about the sum of (u >> t)
        if (c < cb) { cb = c; ck = t; }
      }
      if (ck > 14) esc = true;
      ks[j] = ck; bits += 5 + cb;
    }
    if (bits < best) { best = bits; plan.p = p; plan.ks = ks; plan.five = esc; }
    if (p) for (let j = 0; j < np / 2; j++) { sums[j] = sums[2 * j] + sums[2 * j + 1]; cnts[j] = cnts[2 * j] + cnts[2 * j + 1]; }
  }
  return best;
}
function writeResidual(out, res, order, n, plan) {
  const five = plan.five, parts = 1 << plan.p, len = n >> plan.p;
  out.put(2, five ? 1 : 0); out.put(4, plan.p);
  for (let j = 0; j < parts; j++) {
    const k = plan.ks[j];
    out.put(five ? 5 : 4, k);
    for (let i = j * len + (j === 0 ? order : 0); i < (j + 1) * len; i++) {
      const r = res[i], u = r < 0 ? -2 * r - 1 : 2 * r, q = Math.floor(u / 2 ** k);
      out.unary(q);
      if (k) out.put(k, u - q * 2 ** k);
    }
  }
}

// ---- predictors ----
function fixedResidual(x, n, order, res) {
  for (let i = order; i < n; i++) {
    res[i] = order === 0 ? x[i] : order === 1 ? x[i] - x[i - 1] : order === 2 ? x[i] - 2 * x[i - 1] + x[i - 2]
      : order === 3 ? x[i] - 3 * x[i - 1] + 3 * x[i - 2] - x[i - 3] : x[i] - 4 * x[i - 1] + 6 * x[i - 2] - 4 * x[i - 3] + x[i - 4];
  }
}
function lpcCoefs(x, n, maxOrder) { // Levinson-Durbin on a Tukey(0.5) windowed copy: [orders 1..max] of float coefficients
  const w = new Float64Array(n), t = Math.floor(n * 0.25);
  for (let i = 0; i < n; i++) { const g = i < t ? 0.5 - 0.5 * Math.cos(Math.PI * i / t) : i >= n - t ? 0.5 - 0.5 * Math.cos(Math.PI * (n - 1 - i) / t) : 1; w[i] = x[i] * g; }
  const R = new Float64Array(maxOrder + 1);
  for (let l = 0; l <= maxOrder; l++) { let s = 0; for (let i = l; i < n; i++) s += w[i] * w[i - l]; R[l] = s; }
  if (R[0] <= 0) return [];
  R[0] *= 1 + 1e-9;
  const out = [], a = new Float64Array(maxOrder + 1); let err = R[0];
  for (let m = 1; m <= maxOrder; m++) {
    let acc = R[m]; for (let j = 1; j < m; j++) acc -= a[j] * R[m - j];
    const k = acc / err, prev = a.slice();
    a[m] = k; for (let j = 1; j < m; j++) a[j] = prev[j] - k * prev[m - j];
    err *= 1 - k * k;
    if (!(err > 0)) break;
    out[m] = Array.from(a.subarray(1, m + 1));
  }
  return out;
}
function quantize(c) { // -> { q: int coefficients, shift }
  let cmax = 0; for (const v of c) cmax = Math.max(cmax, Math.abs(v));
  if (!(cmax > 0)) return null;
  let shift = PREC - 2 - Math.floor(Math.log2(cmax)); // as libFLAC: the biggest coefficient just fits
  shift = Math.max(0, Math.min(15, shift));
  const lim = (1 << (PREC - 1)) - 1, q = new Int32Array(c.length); let e = 0;
  for (let j = 0; j < c.length; j++) { e += c[j] * (1 << shift); let v = Math.round(e); v = Math.max(-lim - 1, Math.min(lim, v)); q[j] = v; e -= v; }
  return { q, shift };
}
function lpcResidual(x, n, q, shift, res) {
  const p = q.length, d = 2 ** shift;
  for (let i = p; i < n; i++) { let s = 0; for (let j = 0; j < p; j++) s += q[j] * x[i - 1 - j]; res[i] = x[i] - Math.floor(s / d); }
}

// one channel's subframe: tries constant, verbatim, fixed 0-4 and LPC 1..12; returns { bits, write(out) }
function subframe(x, n, bps) {
  let first = x[0], same = true; for (let i = 1; i < n && same; i++) same = x[i] === first;
  if (same) return { bits: 8 + bps, write: (o) => { o.put(8, 0); o.put(bps, first); } };
  let best = { bits: 8 + n * bps, write: (o) => { o.put(8, 2); for (let i = 0; i < n; i++) o.put(bps, x[i]); } };
  const res = new Float64Array(n);
  for (let order = 0; order <= 4 && order < n; order++) {
    fixedResidual(x, n, order, res);
    const plan = {}, b = 8 + order * bps + riceCost(res, order, n, plan);
    if (b < best.bits) { const r = res.slice(); best = { bits: b, write: (o) => { o.put(8, (8 | order) << 1); for (let i = 0; i < order; i++) o.put(bps, x[i]); writeResidual(o, r, order, n, plan); } }; }
  }
  if (n > 32) {
    const cs = lpcCoefs(x, n, Math.min(MAX_LPC, n >> 2));
    for (const order of [4, 8, 12]) {
      if (!cs[order]) continue;
      const qz = quantize(cs[order]);
      if (!qz) continue;
      lpcResidual(x, n, qz.q, qz.shift, res);
      const plan = {}, b = 8 + order * bps + 4 + 5 + order * PREC + riceCost(res, order, n, plan);
      if (b < best.bits) {
        const r = res.slice(), { q, shift } = qz;
        best = { bits: b, write: (o) => {
          o.put(8, (32 | (order - 1)) << 1); for (let i = 0; i < order; i++) o.put(bps, x[i]);
          o.put(4, PREC - 1); o.put(5, shift); for (let j = 0; j < order; j++) o.put(PREC, q[j]);
          writeResidual(o, r, order, n, plan);
        } };
      }
    }
  }
  return best;
}

const utf8Num = (v) => { // the frame number, coded like UTF-8
  if (v < 0x80) return [v];
  const out = []; let bytes = v < 0x800 ? 2 : v < 0x10000 ? 3 : v < 0x200000 ? 4 : v < 0x4000000 ? 5 : 6;
  for (let i = bytes - 1; i > 0; i--) { out.unshift(0x80 | (v & 63)); v = Math.floor(v / 64); }
  out.unshift(((0xff00 >> bytes) & 0xff) | v);
  return out;
};

// d: interleaved stereo Float32Array -> the .flac file (Buffer), 24 bit
export function encodeFlac(d, rate, { title = '' } = {}) {
  const n = d.length >> 1, top = (1 << 23) - 1;
  const L = new Int32Array(n), R = new Int32Array(n);
  const q = (v) => (v >= 1 ? top : v <= -1 ? -top - 1 : Math.round(v * top)); // as writeWav: the same 24-bit samples
  for (let i = 0; i < n; i++) { L[i] = q(d[2 * i]); R[i] = q(d[2 * i + 1]); }
  return encodeFlacInt(L, R, rate, { title, bps: 24 });
}
// L, R: integer samples (Int16Array / Int32Array) of bps bits (16 or 24) -> the .flac file (Buffer), bit-exact
export function encodeFlacInt(L, R, rate, { title = '', bps = 24 } = {}) {
  const n = L.length, BPS = bps, nb = bps >> 3, md5 = crypto.createHash('md5'), raw = Buffer.allocUnsafe(2 * nb * BLOCK);
  const frames = [];
  let minF = Infinity, maxF = 0;
  const M = new Int32Array(BLOCK), S = new Int32Array(BLOCK);
  for (let at = 0, fn = 0; at < n; at += BLOCK, fn++) {
    const m = Math.min(BLOCK, n - at), l = L.subarray(at, at + m), r = R.subarray(at, at + m);
    for (let i = 0, o = 0; i < m; i++) { // MD5 of the samples as signed little-endian 24 bit, interleaved
      for (const v of [l[i], r[i]]) { raw[o++] = v & 255; raw[o++] = (v >> 8) & 255; if (nb === 3) raw[o++] = (v >> 16) & 255; }
    }
    md5.update(raw.subarray(0, 2 * nb * m));
    for (let i = 0; i < m; i++) { S[i] = l[i] - r[i]; M[i] = (l[i] + r[i]) >> 1; }
    // the stereo mode from a quick guess (second-order difference of each channel), then the full search on its two
    const g = (x) => { let s = 0; for (let i = 2; i < m; i++) { const e = x[i] - 2 * x[i - 1] + x[i - 2]; s += e < 0 ? -e : e; } return s; };
    const gl = g(l), gr = g(r), gs = g(S.subarray(0, m)), gm = g(M.subarray(0, m));
    const modes = [[1, gl + gr], [8, gl + gs], [9, gs + gr], [10, gm + gs]];
    let chan = 1, gb = Infinity; for (const [c, v] of modes) if (v < gb) { gb = v; chan = c; }
    const sl = () => subframe(l, m, BPS), sr = () => subframe(r, m, BPS), ss = () => subframe(S.subarray(0, m), m, BPS + 1);
    const [a, b] = chan === 1 ? [sl(), sr()] : chan === 8 ? [sl(), ss()] : chan === 9 ? [ss(), sr()] : [subframe(M.subarray(0, m), m, BPS), ss()];
    const o = new Bits(Math.ceil((a.bits + b.bits) / 8) + 64);
    const bsCode = m === BLOCK ? 12 : 7;
    o.put(16, 0xfff8); o.put(4, bsCode); o.put(4, 0); o.put(4, chan); o.put(3, BPS === 16 ? 4 : 6); o.put(1, 0);
    for (const v of utf8Num(fn)) o.put(8, v);
    if (bsCode === 7) o.put(16, m - 1);
    o.put(8, crc8(o.b, 0, o.len));
    a.write(o); b.write(o);
    o.align();
    const c = crc16(o.b, 0, o.len); o.put(16, c);
    const fb = Buffer.from(o.bytes());
    frames.push(fb); minF = Math.min(minF, fb.length); maxF = Math.max(maxF, fb.length);
  }
  // metadata: STREAMINFO, then a Vorbis comment (last)
  const si = new Bits(64), bs = Math.min(BLOCK, Math.max(16, n));
  si.put(16, bs); si.put(16, bs); si.put(24, frames.length ? minF : 0); si.put(24, maxF);
  si.put(20, rate); si.put(3, 1); si.put(5, BPS - 1); si.put(4, Math.floor(n / 2 ** 32)); si.put(32, n >>> 0);
  const info = Buffer.concat([Buffer.from(si.bytes()), md5.digest()]);
  const vendor = Buffer.from('Vitrium'), tags = [Buffer.from('ENCODER=Vitrium')].concat(title ? [Buffer.from('TITLE=' + String(title).slice(0, 200))] : []);
  const vc = Buffer.concat([u32le(vendor.length), vendor, u32le(tags.length), ...tags.flatMap((t) => [u32le(t.length), t])]);
  const head = (last, type, len) => Buffer.from([(last ? 128 : 0) | type, (len >> 16) & 255, (len >> 8) & 255, len & 255]);
  return Buffer.concat([Buffer.from('fLaC'), head(false, 0, info.length), info, head(true, 4, vc.length), vc, ...frames]);
}
const u32le = (v) => { const b = Buffer.alloc(4); b.writeUInt32LE(v); return b; };

// ---- encoding on its own thread, so the engine keeps playing and answering while a long song is encoded ----
import { Worker, isMainThread, parentPort, workerData } from 'worker_threads';
export function encodeFlacAsync(d, rate, opts = {}) {
  return new Promise((resolve, reject) => {
    const copy = new Float32Array(d);
    const w = new Worker(new URL(import.meta.url), { workerData: { vitriumFlac: true, d: copy, rate, opts }, transferList: [copy.buffer] });
    w.once('message', (m) => { resolve(Buffer.from(m.buffer, m.byteOffset, m.length)); w.terminate(); });
    w.once('error', reject);
    w.once('exit', (c) => { if (c) reject(new Error('FLAC encoder stopped (' + c + ')')); });
  });
}
// the same for integer samples (16 or 24 bit in opts.bps); L and R are copied
export function encodeFlacIntAsync(L, R, rate, opts = {}) {
  return new Promise((resolve, reject) => {
    const l = L.slice(), r = R.slice();
    const w = new Worker(new URL(import.meta.url), { workerData: { vitriumFlacInt: true, L: l, R: r, rate, opts }, transferList: [l.buffer, r.buffer] });
    w.once('message', (m) => { resolve(Buffer.from(m.buffer, m.byteOffset, m.length)); w.terminate(); });
    w.once('error', reject);
    w.once('exit', (c) => { if (c) reject(new Error('FLAC encoder stopped (' + c + ')')); });
  });
}
if (!isMainThread && workerData && workerData.vitriumFlac) parentPort.postMessage(encodeFlac(workerData.d, workerData.rate, workerData.opts));
if (!isMainThread && workerData && workerData.vitriumFlacInt) parentPort.postMessage(encodeFlacInt(workerData.L, workerData.R, workerData.rate, workerData.opts));
