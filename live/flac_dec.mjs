// FLAC decoder (own code, after the format specification at xiph.org/flac/format.html): reads a .flac file into
// Float32 channels. Used for the studio's recorded instruments (live/sounds). Handles every encoder setting
// (constant / verbatim / fixed / LPC subframes, Rice and Rice2 residuals with escapes, wasted bits, the three stereo
// decorrelations, 8-32 bit). Frame CRCs are not checked: the files ship with the app.
// Copyright (C) 2026 the Vitrium authors. GNU GPL v3 or later (see LICENSE).

class Bits {
  constructor(u8, pos) { this.b = u8; this.p = pos; this.c = 0; this.n = 0; } // c: bit cache (up to 32 bits), n: bits in it
  need(k) { while (this.n < k) { this.c = ((this.c << 8) | (this.p < this.b.length ? this.b[this.p] : 0)) >>> 0; this.p++; this.n += 8; } }
  u(k) { // unsigned, k <= 24 at a time
    if (k === 0) return 0;
    if (k > 24) { const hi = this.u(k - 16); return hi * 65536 + this.u(16); }
    this.need(k); this.n -= k; const v = (this.c >>> this.n) & ((1 << k) - 1); this.c &= (1 << this.n) - 1; return v;
  }
  s(k) { if (k === 0) return 0; const v = this.u(k); return k >= 32 ? v | 0 : v >= 2 ** (k - 1) ? v - 2 ** k : v; }
  unary() { let q = 0; for (;;) { if (this.n === 0) this.need(8); if (this.c === 0) { q += this.n; this.n = 0; continue; } const lz = Math.clz32(this.c) - (32 - this.n); q += lz; this.n -= lz + 1; this.c &= (1 << this.n) - 1; return q; } }
  align() { this.n -= this.n & 7; this.c &= (1 << this.n) - 1; }
  byte() { return this.p - (this.n >> 3); } // the byte position of the next unread bit, after align()
}

function residual(br, out, bs, order) {
  const method = br.u(2), pbits = method === 0 ? 4 : 5, esc = method === 0 ? 15 : 31, po = br.u(4), parts = 1 << po;
  let i = order;
  for (let pt = 0; pt < parts; pt++) {
    const cnt = (bs >> po) - (pt === 0 ? order : 0), k = br.u(pbits);
    if (k === esc) { const nb = br.u(5); for (let j = 0; j < cnt; j++) out[i++] = br.s(nb); continue; }
    for (let j = 0; j < cnt; j++) { const q = br.unary(), v = k ? q * (1 << k) + br.u(k) : q; out[i++] = v % 2 ? -((v + 1) / 2) : v / 2; }
  }
}

const FIXED = [[], [1], [2, -1], [3, -3, 1], [4, -6, 4, -1]];
function subframe(br, out, bs, bps) {
  br.u(1);
  const type = br.u(6);
  let wasted = 0;
  if (br.u(1)) wasted = br.unary() + 1;
  const b = bps - wasted;
  if (type === 0) { const v = br.s(b); out.fill(v, 0, bs); }
  else if (type === 1) { for (let i = 0; i < bs; i++) out[i] = br.s(b); }
  else if (type >= 8 && type <= 12) {
    const order = type & 7, c = FIXED[order];
    for (let i = 0; i < order; i++) out[i] = br.s(b);
    residual(br, out, bs, order);
    for (let i = order; i < bs; i++) { let p = 0; for (let j = 0; j < order; j++) p += c[j] * out[i - 1 - j]; out[i] += p; }
  } else if (type >= 32) {
    const order = (type & 31) + 1;
    for (let i = 0; i < order; i++) out[i] = br.s(b);
    const prec = br.u(4) + 1, shift = br.s(5), q = new Array(order);
    for (let j = 0; j < order; j++) q[j] = br.s(prec);
    residual(br, out, bs, order);
    const div = 2 ** shift;
    for (let i = order; i < bs; i++) { let p = 0; for (let j = 0; j < order; j++) p += q[j] * out[i - 1 - j]; out[i] += Math.floor(p / div); }
  } else throw new Error('FLAC: bad subframe type ' + type);
  if (wasted) for (let i = 0; i < bs; i++) out[i] *= 2 ** wasted;
}

const BS = [0, 192, 576, 1152, 2304, 4608, 0, 0, 256, 512, 1024, 2048, 4096, 8192, 16384, 32768];
const SS = [0, 8, 12, 0, 16, 20, 24, 32];
// u8: the whole file -> { rate, channels: [Float32Array...], bps }
export function decodeFlac(u8) {
  if (u8[0] !== 0x66 || u8[1] !== 0x4c || u8[2] !== 0x61 || u8[3] !== 0x43) throw new Error('not a FLAC file');
  let p = 4, rate = 0, nch = 0, bps = 0, total = 0, maxBs = 4096;
  for (let last = false; !last;) {
    last = !!(u8[p] & 0x80); const type = u8[p] & 0x7f, len = (u8[p + 1] << 16) | (u8[p + 2] << 8) | u8[p + 3]; p += 4;
    if (type === 0) {
      const br = new Bits(u8, p); br.u(16); maxBs = br.u(16); br.u(24); br.u(24);
      rate = br.u(20); nch = br.u(3) + 1; bps = br.u(5) + 1; total = br.u(36);
    }
    p += len;
  }
  const ch = []; for (let c = 0; c < nch; c++) ch.push(new Float32Array(total));
  const tmp = []; for (let c = 0; c < nch; c++) tmp.push(new Float64Array(Math.max(maxBs, 65536)));
  const scale = 1 / 2 ** (bps - 1);
  let at = 0;
  while (at < total && p + 2 < u8.length) {
    if (u8[p] !== 0xff || (u8[p + 1] & 0xfe) !== 0xf8) { p++; continue; } // find the next frame
    const br = new Bits(u8, p); br.u(15); br.u(1);
    const bsc = br.u(4), src = br.u(4), ca = br.u(4), ssc = br.u(3); br.u(1);
    let x = br.u(8); if (x >= 0x80) { let k = 0; while (x & (0x40 >> k)) k++; for (let i = 0; i < k; i++) br.u(8); } // UTF-8 coded frame / sample number
    let bs = BS[bsc];
    if (bsc === 6) bs = br.u(8) + 1; else if (bsc === 7) bs = br.u(16) + 1;
    if (src === 12) br.u(8); else if (src === 13 || src === 14) br.u(16);
    br.u(8); // CRC-8
    const fb = SS[ssc] || bps;
    for (let c = 0; c < nch; c++) {
      const side = (ca === 8 && c === 1) || (ca === 9 && c === 0) || (ca === 10 && c === 1);
      subframe(br, tmp[c], bs, fb + (side ? 1 : 0));
    }
    if (ca === 8) for (let i = 0; i < bs; i++) tmp[1][i] = tmp[0][i] - tmp[1][i];
    else if (ca === 9) for (let i = 0; i < bs; i++) tmp[0][i] += tmp[1][i];
    else if (ca === 10) for (let i = 0; i < bs; i++) { const s = tmp[1][i], m = tmp[0][i] * 2 + (s & 1); tmp[0][i] = (m + s) / 2; tmp[1][i] = (m - s) / 2; }
    const n = Math.min(bs, total - at);
    for (let c = 0; c < nch; c++) { const o = ch[c], t = tmp[c]; for (let i = 0; i < n; i++) o[at + i] = t[i] * scale; }
    at += n;
    br.align(); p = br.byte() + 2; // CRC-16
  }
  return { rate, channels: ch, bps };
}
