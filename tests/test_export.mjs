// Export formats: the own FLAC encoder (live/flac.mjs) and MP3 with LAME (live/lame_mp3.mjs). Chromium decodes what
// they write: FLAC must give back exactly the same 24-bit samples (and the MD5 in STREAMINFO must match them), MP3 must
// sound like the source (aligned, signal-to-noise), at the card rates MP3 has and at 96 kHz (resampled to 48 kHz).
// Then the studio exports a song in each format through the engine.
// Run: node tests/test_export.mjs
import fs from 'fs';
import os from 'os';
import path from 'path';
import crypto from 'crypto';
import { createRequire } from 'module';
import { encodeFlac } from '../live/flac.mjs';
import { encodeMp3, resampleStereo } from '../live/lame_mp3.mjs';
import { startEngine } from '../live/engine.mjs';
const require = createRequire(import.meta.url);
let fails = 0;
const ok = (c, msg, info) => { console.log((c ? 'OK  ' : 'FAIL') + ' ' + msg + (info !== undefined ? '  (' + info + ')' : '')); if (!c) fails++; };

const { chromium } = require('playwright');
const browser = await chromium.launch(), pg = await browser.newPage();
const decode = async (buf, rate) => { // -> interleaved stereo Float32Array as Chromium decodes the file
  const b64 = buf.toString('base64');
  const r = await pg.evaluate(async ({ b64, rate }) => {
    const bin = atob(b64), u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
    const ab = await new OfflineAudioContext(2, 1, rate).decodeAudioData(u.buffer);
    const L = ab.getChannelData(0), R = ab.numberOfChannels > 1 ? ab.getChannelData(1) : L, f = new Float32Array(2 * ab.length);
    for (let i = 0; i < ab.length; i++) { f[2 * i] = L[i]; f[2 * i + 1] = R[i]; }
    const b = new Uint8Array(f.buffer); let s = ''; for (let i = 0; i < b.length; i += 32768) s += String.fromCharCode.apply(null, b.subarray(i, i + 32768));
    return { s: btoa(s), rate: ab.sampleRate, ch: ab.numberOfChannels };
  }, { b64, rate });
  const b = Buffer.from(r.s, 'base64');
  return { d: new Float32Array(b.buffer, b.byteOffset, b.length >> 2), rate: r.rate, ch: r.ch };
};

const song = (rate, secs, seed = 1) => { // two "guitars", a bass line, a little noise; stereo
  const n = Math.round(rate * secs), d = new Float32Array(2 * n); let s = seed;
  const rnd = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296 - 0.5);
  for (let i = 0; i < n; i++) {
    const t = i / rate, e = Math.exp(-(t % 0.5) * 6), g = Math.tanh(3 * Math.sin(2 * Math.PI * 110 * t) + Math.sin(2 * Math.PI * 165 * t));
    const b = 0.3 * Math.sin(2 * Math.PI * 55 * t) * Math.exp(-(t % 1) * 2);
    d[2 * i] = 0.35 * e * g + b + 0.01 * rnd(); d[2 * i + 1] = 0.3 * e * Math.tanh(2 * Math.sin(2 * Math.PI * 220.5 * t)) + b + 0.01 * rnd();
  }
  return d;
};
const q24 = (v) => (v >= 1 ? 8388607 : v <= -1 ? -8388608 : Math.round(v * 8388607));

// ---------- FLAC ----------
const flacCases = [
  ['a song, 48 kHz', song(48000, 6), 48000],
  ['44.1 kHz, length not a whole block', song(44100, 2.3456), 44100],
  ['silence', new Float32Array(2 * 48000), 48000],
  ['loud noise (hardly compressible) and clipping', Float32Array.from({ length: 2 * 30000 }, (_, i) => (i % 997 === 0 ? 1.5 : Math.sin(i * 12.9898) * 43758.5453 % 1)), 96000],
  ['shorter than one block, left = right', (() => { const x = song(48000, 0.05); for (let i = 0; i < x.length; i += 2) x[i + 1] = x[i]; return x; })(), 48000],
];
for (const [what, d, rate] of flacCases) {
  const t0 = performance.now(), f = encodeFlac(d, rate, { title: 'Test – ľščť' }), ms = performance.now() - t0;
  const n = d.length >> 1, dec = await decode(f, rate);
  let same = dec.d.length === d.length, worst = 0;
  for (let i = 0; i < d.length && same; i++) { const e = Math.abs(Math.round(dec.d[i] * 8388608) - q24(d[i])); worst = Math.max(worst, e); if (e) same = false; }
  const raw = Buffer.alloc(6 * n); for (let i = 0; i < 2 * n; i++) raw.writeIntLE(q24(d[i]), 3 * i, 3);
  const md5ok = crypto.createHash('md5').update(raw).digest().equals(f.subarray(8 + 18, 8 + 34));
  ok(f.subarray(0, 4).toString() === 'fLaC' && same && md5ok && dec.rate === rate,
    `FLAC ${what}: Chromium decodes exactly the 24-bit samples, MD5 right`, `${(f.length / (6 * n) * 100).toFixed(0)} % of WAV, ${(ms / (n / rate) / 10).toFixed(2)} % of real time, worst ${worst}`);
}

// ---------- MP3 ----------
const align = (a, b, maxLag) => { // the lag of b against a (mono sums), by cross-correlation
  let best = -Infinity, lag = 0;
  for (let k = 0; k <= maxLag; k++) { let s = 0; for (let i = 0; i < 48000; i += 3) s += (a[2 * i] + a[2 * i + 1]) * (b[2 * (i + k)] + b[2 * (i + k) + 1]); if (s > best) { best = s; lag = k; } }
  return lag;
};
const snr = (a, b, lag) => { let s = 0, e = 0; for (let i = 4800; i < (a.length >> 1) - 4800; i++) for (const c of [0, 1]) { const x = a[2 * i + c], y = b[2 * (i + lag) + c]; s += x * x; e += (x - y) * (x - y); } return 10 * Math.log10(s / e); };
for (const [rate, kbps] of [[48000, 320], [44100, 320], [48000, 192], [96000, 320]]) {
  const d = song(rate, 6), t0 = performance.now(), m = encodeMp3(d, rate, { kbps, title: 'Test – ľščť' }), ms = performance.now() - t0;
  const ref = m.rate === rate ? d : resampleStereo(d, rate, m.rate), dec = await decode(m.buf, m.rate);
  const lag = align(ref, dec.d, 3000), q = snr(ref, dec.d, lag), secs = dec.d.length / 2 / m.rate;
  const id3 = m.buf.subarray(0, 3).toString() === 'ID3';
  ok(id3 && dec.ch === 2 && q > (kbps >= 320 ? 24 : 20) && Math.abs(secs - 6) < 0.15, `MP3 ${kbps} kb/s from ${rate / 1000} kHz (file ${m.rate / 1000} kHz): sounds like the source`,
    `SNR ${q.toFixed(1)} dB, delay ${lag} samples, ${secs.toFixed(2)} s, ${(m.buf.length / 6 / 1024 * 8).toFixed(0)} kb/s, ${(ms / 60).toFixed(1)} % of real time`);
}
{ // the resampler itself: a 1 kHz tone from 96 to 48 kHz stays a clean 1 kHz tone at the same level; 30 kHz is gone
  const n = 96000, d = new Float32Array(2 * n); for (let i = 0; i < n; i++) d[2 * i] = d[2 * i + 1] = 0.5 * Math.sin(2 * Math.PI * 1000 * i / 96000) + 0.3 * Math.sin(2 * Math.PI * 30000 * i / 96000);
  const y = resampleStereo(d, 96000, 48000); let e = 0, s = 0;
  for (let i = 1000; i < (y.length >> 1) - 1000; i++) { const x = 0.5 * Math.sin(2 * Math.PI * 1000 * i / 48000); s += x * x; e += (y[2 * i] - x) ** 2; }
  ok(10 * Math.log10(s / e) > 60, '96 → 48 kHz resampler: the tone is kept, what MP3 cannot carry is removed', `${(10 * Math.log10(s / e)).toFixed(1)} dB`);
}
await browser.close();

// ---------- the studio exports through the engine ----------
{
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'vitrium-exp-'));
  const port = 19400 + Math.floor(Math.random() * 300);
  const eng = await startEngine({ port, fake: true, recordDir: tmp, log: () => {}, bridge: false });
  const post = async (url, body, raw) => (await fetch(`http://127.0.0.1:${port}${url}`, { method: 'POST', headers: { 'X-Vitrium': '1' }, body: raw ? body : JSON.stringify(body) })).json();
  try {
    await post('/api/studio', { op: 'new', name: 'Export test' });
    const d = song(48000, 4);
    const imp = await post('/api/studio/import?rate=48000&name=song.wav&track=0', Buffer.from(d.buffer), true);
    ok(imp.ok, 'a song in the studio', imp.error);
    const res = {};
    for (const fmt of ['wav', 'flac', 'mp3', 'mp3-192']) {
      const t0 = Date.now(); let tDone = 0, tState = 0;
      const pr = post('/api/studio', { op: 'export', fmt }).then((r) => { tDone = Date.now(); return r; });
      // while the MP3 is encoded (on its own thread) the engine still answers; a second export waits its turn
      const [st, again] = await Promise.all([post('/api/studio', { op: 'state' }).then((r) => { tState = Date.now(); return r; }), fmt !== 'wav' ? post('/api/studio', { op: 'export', fmt }) : null]);
      const r = await pr; res[fmt] = r;
      const f = r.exported && r.exported.file, ext = fmt.split('-')[0];
      ok(r.ok && f && f.endsWith('.' + ext) && fs.existsSync(f) && fs.statSync(f).size > 1000, `export ${fmt}: ${r.exported ? r.exported.name : r.error}`, `${tDone - t0} ms`);
      if (fmt !== 'wav') {
        ok(st.ok && tState < tDone, `the engine answers while the ${fmt} file is being encoded`, `state after ${tState - t0} ms, export after ${tDone - t0} ms`);
        ok(again && !again.ok && /export/i.test(again.error), 'a second export at the same time is refused', again && again.error);
      }
    }
    const sz = (k) => fs.statSync(res[k].exported.file).size;
    ok(sz('flac') < 0.8 * sz('wav') && sz('mp3') < 0.25 * sz('wav') && sz('mp3-192') < sz('mp3'), 'sizes: FLAC < WAV, MP3 far smaller, 192 kb/s < 320 kb/s', `${sz('wav')} / ${sz('flac')} / ${sz('mp3')} / ${sz('mp3-192')} B`);
    const bad = await post('/api/studio', { op: 'export', fmt: 'ogg' });
    ok(bad.ok && bad.exported && bad.exported.file.endsWith('.wav'), 'an unknown format falls back to WAV');
  } catch (e) { ok(false, 'studio export: no errors', e.stack); }
  eng.close();
  fs.rmSync(tmp, { recursive: true, force: true });
}
console.log(fails ? `${fails} export check(s) failed` : 'ALL OK');
process.exit(fails ? 1 : 0);
