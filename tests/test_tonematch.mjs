// Tone match: a known EQ applied to a guitar-like signal must be found again; identical sounds need no change.
// usage: node tests/test_tonematch.mjs
import { loadDsp } from './node_dsp.mjs';

const { ToneMatch: TM, Biquad } = loadDsp(['dsp_common.js', 'tonematch.js'], { Uint32Array }, ['ToneMatch', 'Biquad']);
let failed = 0;
const check = (name, ok, info = '') => { console.log(`${ok ? 'OK  ' : 'FAIL'} ${name}${info ? `  (${info})` : ''}`); if (!ok) failed++; };

const FS = 48000;
// "guitar": a few notes with harmonics that roll off, a bit of noise, picked notes with decays and short pauses
function guitar(seconds, seed = 1) {
  let s = seed; const rnd = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296 - 0.5; };
  const x = new Float32Array(Math.round(seconds * FS)), notes = [82.4, 110, 146.8, 196, 246.9, 329.6, 123.5, 164.8];
  let lp = 0;
  for (let i = 0; i < x.length; i++) {
    const t = i / FS, k = Math.floor(t / 0.5), tn = t - k * 0.5, f0 = notes[k % notes.length];
    let v = 0;
    if (tn < 0.45) { const env = Math.exp(-tn * 3); for (let h = 1; h <= 40; h++) if (f0 * h < 15000) v += Math.sin(2 * Math.PI * f0 * h * t + h) / Math.pow(h, 0.9); v *= env; }
    lp += 0.3 * (rnd() - lp); v += 0.15 * lp;
    x[i] = 0.08 * v;
  }
  return x;
}
function eq(x, bands) {
  const fl = TM.EQ_F.map((f, b) => { const q = new Biquad(); q.set('peak', FS, f, 1.1, bands[b]); return q; });
  const y = new Float32Array(x.length);
  for (let i = 0; i < x.length; i++) { let v = x[i]; for (const q of fl) v = q.run(v); y[i] = v; }
  return y;
}
const err = (a, b) => { const d = a.map((v, i) => v - b[i]); return { rms: Math.sqrt(d.reduce((s, v) => s + v * v, 0) / d.length), max: Math.max(...d.map(Math.abs)) }; };

const dry = guitar(8);
const spDry = TM.averageSpectrum(dry, FS);
check('spectrum: frames are analysed', spDry && spDry.frames > 50, `${spDry && spDry.frames} frames`);
check('spectrum: silence gives nothing', TM.averageSpectrum(new Float32Array(FS * 2), FS) === null);

// 1) identical sounds: no change
{
  const r = TM.match(spDry, spDry);
  check('same sound: EQ stays flat', r.bands.every((b) => Math.abs(b) <= 0.5), r.bands.join(' '));
}
// 2) the reference is the same playing through a known EQ: the matcher must find that EQ
for (const target of [[3, -4, 6, -2, 4, -6, 3], [-6, 2, 0, 5, -3, 4, -8], [0, 0, -9, 0, 0, 6, 0]]) {
  const r = TM.match(TM.averageSpectrum(eq(dry, target), FS), spDry);
  const e = err(r.bands, target);
  check(`finds a known EQ [${target.join(' ')}]`, e.rms < 1.5 && e.max < 3, `got [${r.bands.join(' ')}], rms ${e.rms.toFixed(2)} dB`);
  check('  and the sound gets closer', TM.distance(r.refDb, r.afterDb) < 0.5 * TM.distance(r.refDb, r.mineDb),
    `${TM.distance(r.refDb, r.mineDb).toFixed(1)} -> ${TM.distance(r.refDb, r.afterDb).toFixed(1)} dB`);
}
// 3) the player's capture already had an EQ: the result is the absolute setting, not just the difference
{
  const cur = [2, 0, -3, 0, 0, 3, 0], target = [5, -2, 2, 0, -4, 6, -2];
  const r = TM.match(TM.averageSpectrum(eq(dry, target), FS), TM.averageSpectrum(eq(dry, cur), FS), { current: cur });
  const e = err(r.bands, target);
  check('starts from the current EQ', e.rms < 1.5, `got [${r.bands.join(' ')}]`);
}
// 4) a different take (other notes, other noise) through the target EQ still lands close
{
  const target = [4, -3, 0, 3, -2, 5, -4];
  const r = TM.match(TM.averageSpectrum(eq(guitar(10, 99), target), FS), spDry);
  const e = err(r.bands, target);
  check('works across two different takes', e.rms < 2.5, `got [${r.bands.join(' ')}], rms ${e.rms.toFixed(2)} dB`);
}
// 5) strength scales the change, loudness differences are ignored, bands stay within ±12 dB
{
  const target = [6, 0, 0, 0, 0, 0, -6];
  const half = TM.match(TM.averageSpectrum(eq(dry, target), FS), spDry, { strength: 0.5 });
  check('strength 50 % gives about half', Math.abs(half.bands[0] - 3) <= 1 && Math.abs(half.bands[6] + 3) <= 1, half.bands.join(' '));
  const loud = TM.match(TM.averageSpectrum(dry.map((v) => v * 4), FS), spDry);
  check('a louder reference alone changes nothing', loud.bands.every((b) => Math.abs(b) <= 0.5), loud.bands.join(' '));
  const wild = TM.match(TM.averageSpectrum(eq(eq(dry, [15, 0, 0, 0, 0, 0, 0]), [15, 0, 0, 0, 0, 0, 0]), FS), spDry);
  check('bands stay within ±12 dB', wild.bands.every((b) => Math.abs(b) <= 12), wild.bands.join(' '));
}
console.log(failed ? `${failed} tone match check(s) FAILED` : 'all tone match checks passed');
process.exit(failed ? 1 : 0);
