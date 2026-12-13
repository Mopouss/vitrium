// The studio's recorded instruments and drum kits (CC0 recordings, sounds/<name>.flac + .json, made by
// tools/studio_bank.mjs). Decoded once (live/flac_dec.mjs) into shared memory, so the audio thread uses the same
// samples without a copy. A missing or broken file gives null and the synthesized sound plays instead.
// Copyright (C) 2026 the Vitrium authors. GNU GPL v3 or later (see LICENSE).
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { decodeFlac } from './flac_dec.mjs';
import { REC_INST } from './studio_dsp.mjs';

export const SOUND_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'sounds');
const shared = (x) => { const s = new Float32Array(new SharedArrayBuffer(4 * Math.max(1, x.length))); s.set(x); return s; };
const cache = new Map();

function load(name) {
  const json = path.join(SOUND_DIR, name + '.json'), flac = path.join(SOUND_DIR, name + '.flac');
  if (!fs.existsSync(json) || !fs.existsSync(flac)) return null;
  const idx = JSON.parse(fs.readFileSync(json, 'utf8')), d = decodeFlac(new Uint8Array(fs.readFileSync(flac)));
  if (d.rate !== idx.rate || d.channels.length !== idx.ch) throw new Error('sounds/' + name + ': index does not match');
  return { idx, L: d.channels[0], R: d.channels[1] || d.channels[0] };
}
function cached(name) {
  if (!cache.has(name)) { let r = null; try { r = load(name); } catch (e) { console.error('[studio] ' + e.message); } cache.set(name, r); }
  return cache.get(name);
}
export const hasRec = (name) => fs.existsSync(path.join(SOUND_DIR, name + '.flac'));

// an instrument for Synth.setInstrument: { rate, g, rel, layers, zones: [[lo, hi, root, vlo, vhi, rr, start, len, loopStart, loopEnd]], L, R }
const insts = new Map();
export function recInstrument(name) {
  if (!REC_INST[name]) return null;
  if (insts.has(name)) return insts.get(name);
  const b = cached(name);
  let r = null;
  if (b) {
    const L = shared(b.L), R = b.R === b.L ? L : shared(b.R);
    r = { name, rate: b.idx.rate, g: b.idx.g, rel: b.idx.rel, layers: new Set(b.idx.zones.map((z) => z[4])).size, zones: b.idx.zones, L, R };
  }
  insts.set(name, r);
  return r;
}

// windowed-sinc resampling (Blackman, 32 taps a side, kernel table in 1024 phases): a recorded kit is played sample by
// sample at the device rate
const tabs = new Map();
function resampleHQ(x, from, to) {
  if (from === to) return x;
  const ratio = to / from, n = Math.max(1, Math.round(x.length * ratio)), y = new Float32Array(n), W = 32, P = 1024, T = 2 * W;
  const fc = Math.min(1, ratio) * 0.94, step = 1 / ratio, tk = from + '>' + to;
  let tab = tabs.get(tk);
  if (!tab) tabs.set(tk, tab = new Float32Array((P + 1) * T));
  if (tab.made !== 1) for (let ph = 0; ph <= P; ph++) {
    let sum = 0;
    for (let j = 0; j < T; j++) {
      const d = ph / P + (W - 1 - j), a = Math.PI * d * fc, sinc = Math.abs(d) < 1e-9 ? 1 : Math.sin(a) / a;
      const w = Math.abs(d) >= W ? 0 : 0.42 + 0.5 * Math.cos(Math.PI * d / W) + 0.08 * Math.cos(2 * Math.PI * d / W);
      tab[ph * T + j] = sinc * w; sum += sinc * w;
    }
    for (let j = 0; j < T; j++) tab[ph * T + j] /= sum; // unity gain at DC
    if (ph === P) tab.made = 1;
  }
  for (let i = 0; i < n; i++) {
    const t = i * step, c = Math.floor(t), ph = Math.round((t - c) * P) * T, k0 = c - W + 1;
    let s = 0;
    if (k0 >= 0 && k0 + T <= x.length) for (let j = 0; j < T; j++) s += x[k0 + j] * tab[ph + j];
    else for (let j = 0; j < T; j++) { const k = k0 + j; if (k >= 0 && k < x.length) s += x[k] * tab[ph + j]; }
    y[i] = s;
  }
  return y;
}

// a recorded kit at the device rate: rec[lane] = [{ v, rr: [[L, R], ...] }, ...] (layers soft to loud), or null
const kits = new Map();
export function recKit(name, rate) {
  const key = name + '@' + rate;
  if (kits.has(key)) return kits.get(key);
  const b = cached('kit_' + name);
  let rec = null;
  if (b) {
    rec = [];
    for (const [lane, v, , start, len] of b.idx.zones) {
      const L = shared(resampleHQ(b.L.subarray(start, start + len), b.idx.rate, rate)), R = shared(resampleHQ(b.R.subarray(start, start + len), b.idx.rate, rate));
      const layers = rec[lane] || (rec[lane] = []);
      let ly = layers.find((q) => q.v === v);
      if (!ly) { ly = { v, rr: [] }; layers.push(ly); layers.sort((a, c) => a.v - c.v); }
      ly.rr.push([L, R]);
    }
  }
  kits.set(key, rec);
  return rec;
}
