// ===================== Vitrium – guitar tabs (engine side) =====================
// Tabs are small JSON files in Music\Vitrium\Taby. This module checks them, turns them into timed note events
// for the studio's mixer (played by a plucked-string voice, through the amp or acoustic), writes the text
// version and makes a first tab from a recorded take (single notes).
import fs from 'fs';
import path from 'path';
import { EV } from './studio_mix.mjs';
import { Biquad } from './studio_dsp.mjs';

export const TUNINGS = { // the page has the same table (TB_TUNINGS in src/studio_tabs.js)
  std: { name: 'E A D G B E', en: 'E A D G B E', notes: [64, 59, 55, 50, 45, 40] },
  dropd: { name: 'Drop D', en: 'Drop D', notes: [64, 59, 55, 50, 45, 38] },
  eb: { name: 'Eb (o pol tónu nižšie)', en: 'Eb (half a step down)', notes: [63, 58, 54, 49, 44, 39] },
  d: { name: 'D (o tón nižšie)', en: 'D (a whole step down)', notes: [62, 57, 53, 48, 43, 38] },
  dropc: { name: 'Drop C', en: 'Drop C', notes: [62, 57, 53, 48, 43, 36] },
  dadgad: { name: 'DADGAD', en: 'DADGAD', notes: [62, 57, 55, 50, 45, 38] },
  openg: { name: 'Open G', en: 'Open G', notes: [62, 59, 55, 50, 43, 38] },
  bass: { name: 'Basa E A D G', en: 'Bass E A D G', notes: [43, 38, 33, 28] },
};
const NOTE = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const FLAT = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B']; // string names as tabs print them
export const noteName = (m) => NOTE[((m % 12) + 12) % 12];
export const tabMeter = (doc) => (doc.div % 3 ? `${doc.beats}/4` : `${doc.beats * 3}/8`); // div 3 / 6: a beat is a dotted quarter
const TECH = /^[lsbvmx]*$/;
const num = (v, lo, hi, def) => { v = Number(v); return Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : def; };
export const safeTabName = (s) => String(s || '').replace(/[\\/:*?"<>|\x00-\x1f]/g, '').replace(/\s+/g, ' ').trim().slice(0, 60).replace(/[. ]+$/, '');

export function blankTab(name, bpm = 100, beats = 4) {
  return { v: 1, name, bpm, beats, div: 4, tuning: 'std', capo: 0, bars: 8, notes: [] };
}
// keep only what makes sense (the page sends the whole tab on every save)
export function cleanTab(t) {
  const doc = blankTab(safeTabName(t && t.name) || 'Tab');
  if (!t) return doc;
  doc.bpm = num(t.bpm, 30, 300, 100);
  doc.beats = num(t.beats, 1, 12, 4) | 0;
  doc.div = [2, 3, 4, 6, 8].includes(t.div) ? t.div : 4;
  doc.tuning = TUNINGS[t.tuning] ? t.tuning : 'std';
  doc.capo = num(t.capo, 0, 12, 0) | 0;
  doc.bars = num(t.bars, 1, 400, 8) | 0;
  const strings = TUNINGS[doc.tuning].notes.length, steps = doc.bars * doc.beats * doc.div;
  const seen = new Set();
  doc.notes = (Array.isArray(t.notes) ? t.notes : []).map((n) => ({
    s: num(n.s, 0, steps - 1, 0) | 0, str: num(n.str, 0, strings - 1, 0) | 0, f: num(n.f, 0, 24, 0) | 0,
    d: num(n.d, 1, 64, 1) | 0, t: TECH.test(n.t || '') ? (n.t || '') : '', b: num(n.b, 0, 3, 0),
  })).filter((n) => { const k = n.s * 8 + n.str; if (seen.has(k)) return false; seen.add(k); return true; })
    .sort((a, b) => a.s - b.s || a.str - b.str);
  if (t.title !== undefined) doc.title = String(t.title).slice(0, 80);
  if (t.artist !== undefined) doc.artist = String(t.artist).slice(0, 80);
  return doc;
}

// ---------------- files ----------------
export function tabStore(dir) {
  const file = (name) => path.join(dir, safeTabName(name) + '.json');
  return {
    dir,
    list() {
      try {
        return fs.readdirSync(dir).filter((f) => f.endsWith('.json')).map((f) => ({ name: f.slice(0, -5), t: fs.statSync(path.join(dir, f)).mtimeMs }))
          .sort((a, b) => b.t - a.t).map((e) => e.name);
      } catch (e) { return []; }
    },
    load(name) { return cleanTab({ ...JSON.parse(fs.readFileSync(file(name), 'utf8')), name: safeTabName(name) }); },
    save(doc) { fs.mkdirSync(dir, { recursive: true }); const d = cleanTab(doc); fs.writeFileSync(file(d.name), JSON.stringify(d)); return d; },
    exists(name) { return fs.existsSync(file(name)); },
    remove(name) { try { fs.unlinkSync(file(name)); } catch (e) { /* gone already */ } },
    rename(from, to) { fs.renameSync(file(from), file(to)); },
    path: file,
  };
}

// ---------------- playing a tab ----------------
// events [frame, type, a, b, c] for the mixer (EV in studio_mix.mjs); a guitar voice per string.
// speed: 0.25..1 (practice). Returns { ev, stepSec, total (frames) }.
export function tabEvents(doc, rate, speed = 1) {
  const tun = TUNINGS[doc.tuning] || TUNINGS.std, base = tun.notes, capo = doc.capo || 0;
  const stepSec = 60 / (doc.bpm * speed) / doc.div, F = (s) => Math.round(s * stepSec * rate);
  const out = [];
  const push = (f, type, a, b, c) => out.push([f, type, a, b, c]);
  const byStr = new Map();
  for (const n of doc.notes) { if (!byStr.has(n.str)) byStr.set(n.str, []); byStr.get(n.str).push(n); }
  for (const [str, list] of byStr) {
    list.sort((a, b) => a.s - b.s);
    for (let i = 0; i < list.length; i++) {
      const n = list[i], prev = i > 0 ? list[i - 1] : null, next = i + 1 < list.length ? list[i + 1] : null;
      const midi = base[str] + capo + n.f, t0 = F(n.s);
      let end = F(n.s + n.d);
      if (next && F(next.s) < end) end = F(next.s);
      const dead = n.t.includes('x'), mute = n.t.includes('m') || dead;
      const linked = prev && prev.s + prev.d >= n.s; // the string still rings into this note
      const legato = !dead && linked && n.t.includes('l');
      const slide = !dead && linked && n.t.includes('s') && prev;
      const vel = dead ? 0.35 : mute ? 0.7 : legato || slide ? 0.75 : 0.85;
      if (slide) { // glide from the previous note to this one, then carry on without a new pluck
        const from = base[str] + capo + prev.f, len = Math.max(1, Math.min(F(prev.s + prev.d) - F(prev.s), Math.round(0.09 * rate)));
        push(Math.max(F(prev.s), t0 - len), EV.BEND, str, midi - from, len / rate);
        push(t0, EV.ON, midi, vel, 1 + 8 * (str + 1));
      } else push(t0, EV.ON, midi, vel, (legato ? 1 : mute ? 2 : 0) + 8 * (str + 1));
      if (dead) end = Math.min(end, t0 + Math.round(0.06 * rate));
      // b counts whole steps like printed tabs: ½ = 1 semitone, full (1) = 2 semitones, 1½ = 3
      if (n.t.includes('b') && n.b > 0) push(t0 + Math.round((end - t0) * 0.25), EV.BEND, str, n.b * 2, Math.max(0.03, (end - t0) * 0.35 / rate));
      if (n.t.includes('v') && !dead) { // vibrato: small bends up and back, about 6 per second
        const bendTo = n.t.includes('b') ? n.b * 2 : 0, half = Math.round(rate / 12);
        for (let f = t0 + Math.round(0.12 * rate), k = 0; f < end - half; f += half, k++) push(f, EV.BEND, str, bendTo + (k % 2 ? 0 : 0.3), 0.07);
      }
      const keepRinging = next && (next.t.includes('l') || next.t.includes('s')) && n.s + n.d >= next.s;
      if (!keepRinging) push(end, EV.OFF, midi, 0, str + 1);
    }
  }
  out.sort((a, b) => a[0] - b[0] || (a[1] === EV.OFF ? -1 : 0) - (b[1] === EV.OFF ? -1 : 0));
  const ev = new Float64Array(new SharedArrayBuffer(8 * Math.max(1, out.length * 5)));
  out.forEach((e, i) => ev.set(e, i * 5));
  return { ev: out.length ? ev : null, stepSec, total: F(doc.bars * doc.beats * doc.div) };
}

// ---------------- the text version ----------------
export function tabText(doc, lang = 'sk') {
  const sk = lang === 'sk', tun = TUNINGS[doc.tuning] || TUNINGS.std, base = tun.notes;
  const per = doc.beats * doc.div, notes = [...doc.notes].sort((a, b) => a.s - b.s);
  const at = new Map(); for (const n of notes) at.set(n.s * 8 + n.str, n);
  const label = base.map((m, i) => { const s = FLAT[((m % 12) + 12) % 12]; return (i === 0 && base.length === 6 ? s.toLowerCase() : s).padEnd(2, ' '); });
  const prevOf = (n) => { let p = null; for (const q of notes) { if (q.s >= n.s) break; if (q.str === n.str) p = q; } return p; };
  const cell = (n) => {
    if (!n) return '';
    if (n.t.includes('x')) return 'x';
    let s = String(n.f);
    const prev = prevOf(n);
    if (prev && n.t.includes('l')) s = (n.f >= prev.f ? 'h' : 'p') + s;
    if (n.t.includes('s')) s = (!prev || n.f >= prev.f ? '/' : '\\') + s;
    if (n.t.includes('b') && n.b > 0) s += 'b' + (n.f + Math.round(n.b * 2));
    if (n.t.includes('v')) s += '~';
    return s;
  };
  // one bar: a text row per string and the palm-mute row above them; empty steps are one dash wide on fine grids
  const bar = (b) => {
    const rows = base.map(() => '');
    let pm = '', pmOn = false, anyPm = false;
    for (let k = 0; k < per; k++) {
      const s = b * per + k, cells = base.map((_, str) => cell(at.get(s * 8 + str)));
      const used = cells.some((c) => c);
      const w = used ? Math.max(...cells.map((c) => c.length)) + 1 : per >= 12 ? 1 : 2;
      cells.forEach((c, str) => { rows[str] += c.padEnd(w, '-'); });
      if (!used) pm += (pmOn ? '-' : ' ').repeat(w);
      else if (base.some((_, str) => { const n = at.get(s * 8 + str); return n && n.t.includes('m'); })) { pm += (pmOn ? '' : 'PM').padEnd(w, '-'); pmOn = anyPm = true; }
      else { pm += ' '.repeat(w); pmOn = false; }
    }
    return { rows, pm, anyPm };
  };
  const lines = [];
  lines.push(doc.title || doc.name);
  if (doc.artist) lines.push(doc.artist);
  lines.push(`${sk ? 'Ladenie' : 'Tuning'}: ${sk ? tun.name : tun.en}${doc.capo ? ` • ${sk ? 'Kapodaster' : 'Capo'} ${doc.capo}` : ''} • Tempo ${doc.bpm} BPM • ${tabMeter(doc)}`);
  lines.push('');
  let line = null; // bars are packed into lines of at most ~78 characters
  const flush = () => {
    if (!line) return;
    if (line.anyPm) lines.push(line.pm.replace(/\s+$/, ''));
    lines.push(...line.rows, '');
    line = null;
  };
  for (let b = 0; b < doc.bars; b++) {
    const t = bar(b);
    if (line && line.rows[0].length + t.rows[0].length + 1 > 78) flush();
    if (!line) line = { rows: label.map((l) => l + '|'), pm: '   ', anyPm: false };
    t.rows.forEach((r, i) => { line.rows[i] += r + '|'; });
    line.pm += t.pm + ' ';
    line.anyPm = line.anyPm || t.anyPm;
  }
  flush();
  lines.push(sk ? 'h = hammer-on, p = pull-off, / \\ = slide, b = bend (na pražec), ~ = vibrato, x = tlmený úder, PM = palm mute'
    : 'h = hammer-on, p = pull-off, / \\ = slide, b = bend (to fret), ~ = vibrato, x = dead note, PM = palm mute');
  lines.push(sk ? 'Vytvorené vo Vitriu' : 'Made with Vitrium');
  return lines.join('\r\n');
}

// ---------------- a first tab from a recorded take (single notes) ----------------
// d: interleaved stereo; returns notes on a 16th grid of the project tempo, placed where they are easiest to play.
export function transcribe(d, rate, opts) {
  const { bpm, beats, tuning = 'std', from = 0, len } = opts;
  const frames = d.length >> 1, f0 = Math.max(0, Math.round(from * rate)), f1 = Math.min(frames, f0 + Math.round((len || frames / rate) * rate));
  const dec = Math.max(1, Math.round(rate / 11025)), fr = rate / dec;
  const lp = new Biquad(); lp.set('lp', 1400, 0.7, 0, rate); const lp2 = new Biquad(); lp2.set('lp', 1400, 0.7, 0, rate);
  const x = new Float32Array(Math.ceil((f1 - f0) / dec) + 1);
  for (let i = f0, j = 0, k = 0; i < f1; i++) { const v = lp2.run(lp.run(0.5 * (d[2 * i] + d[2 * i + 1]))); if (++k >= dec) { k = 0; x[j++] = v; } }
  const hop = Math.round(fr * 0.005), W = Math.round(fr * 0.03), tmax = Math.ceil(fr / 70), tmin = Math.floor(fr / 1100);
  const frames2 = [], y = new Float32Array(tmax + 2);
  let peak = 0; for (let i = 0; i < x.length; i++) peak = Math.max(peak, Math.abs(x[i]));
  const gate = Math.max(1e-4, peak * 0.04);
  for (let p = 0; p + W + tmax < x.length; p += hop) {
    let e = 0; for (let j = 0; j < W; j++) e += x[p + j] * x[p + j];
    const rms = Math.sqrt(e / W);
    let midi = -1;
    if (rms > gate) {
      y[0] = 1; let run = 0, best = -1;
      for (let t = 1; t <= tmax; t++) {
        let s = 0; for (let j = 0; j < W; j++) { const a = x[p + j] - x[p + j + t]; s += a * a; }
        run += s; y[t] = run > 0 ? s * t / run : 1;
        if (t > tmin + 1 && best < 0 && y[t - 1] < 0.2 && y[t - 1] <= y[t]) { best = t - 1; break; }
      }
      if (best > 0 && 2 * best + 2 <= tmax) { // the dip at twice the lag much deeper: the first one was an octave too high
        let run2 = 0; for (let t = 1; t <= 2 * best + 1; t++) { let s2 = 0; for (let j = 0; j < W; j++) { const a = x[p + j] - x[p + j + t]; s2 += a * a; } run2 += s2; y[t] = run2 > 0 ? s2 * t / run2 : 1; }
        let k = 2 * best; if (y[k + 1] < y[k]) k++; if (y[k - 1] < y[k]) k--;
        if (y[best] > 0.08 && y[k] < y[best] * 0.5) best = k;
      }
      if (best > 0) { const a = y[best - 1], b = y[best], c = y[best + 1], den = a - 2 * b + c; const tf = best + (den > 0 ? 0.5 * (a - c) / den : 0); midi = 69 + 12 * Math.log2(fr / tf / 440); }
    }
    frames2.push({ t: (p * dec) / rate, rms, midi });
  }
  // notes: runs of frames with the same rounded pitch; a new note also where the level jumps (a new pluck)
  const notes = [];
  let cur = null;
  for (let i = 0; i < frames2.length; i++) {
    const f = frames2[i], m = f.midi >= 0 ? Math.round(f.midi) : -1;
    const prevRms = i > 2 ? frames2[i - 3].rms : 0;
    const pluck = cur && m === cur.m && f.rms > prevRms * 2.2 && f.rms > gate * 3;
    if (cur && (m !== cur.m || pluck)) { cur.e = f.t; if (cur.m >= 0 && cur.e - cur.t >= 0.06) notes.push(cur); cur = null; }
    if (!cur && m >= 0) cur = { t: f.t, m, e: f.t };
  }
  if (cur && cur.m >= 0) { cur.e = frames2.length ? frames2[frames2.length - 1].t : cur.t; if (cur.e - cur.t >= 0.06) notes.push(cur); }
  // join wobbles: a note one semitone off for < 50 ms, or an octave jump without a new pluck, belongs to its neighbour
  const merged = [];
  const rmsAt = (t) => { let lo = 0, hi = frames2.length - 1; while (lo < hi) { const m = (lo + hi) >> 1; if (frames2[m].t < t) lo = m + 1; else hi = m; } return frames2[lo] ? frames2[lo].rms : 0; };
  for (const n of notes) {
    const last = merged[merged.length - 1];
    if (last && n.t - last.e < 0.02 && ((Math.abs(last.m - n.m) <= 1 && n.e - n.t < 0.05) || (Math.abs(Math.abs(last.m - n.m) - 12) < 1 && rmsAt(n.t + 0.01) < rmsAt(n.t - 0.02) * 1.5))) {
      if (n.e - n.t > last.e - last.t) last.m = n.m; // an octave slip: the longer part tells the real note
      last.e = n.e; continue;
    }
    merged.push(n);
  }
  // to the grid and onto strings/frets (the smallest hand movement, low frets preferred)
  const base = (TUNINGS[tuning] || TUNINGS.std).notes, stepSec = 60 / bpm / 4, out = [];
  let hand = 3;
  for (const n of merged) {
    const s = Math.round(n.t / stepSec), dd = Math.max(1, Math.round((n.e - n.t) / stepSec));
    if (out.length && out[out.length - 1].s === s) continue;
    let best = null, bc = Infinity;
    base.forEach((open, str) => {
      const f = n.m - open;
      if (f < 0 || f > 22) return;
      const cost = Math.abs(f - hand) * (f === 0 ? 0.3 : 1) + f * 0.08;
      if (cost < bc) { bc = cost; best = { str, f }; }
    });
    if (!best) continue;
    if (best.f > 0) hand = best.f;
    out.push({ s, str: best.str, f: best.f, d: Math.min(16, dd), t: '', b: 0 });
  }
  const per = beats * 4, last = out.length ? out[out.length - 1].s + out[out.length - 1].d : per;
  return { notes: out, bars: Math.max(1, Math.ceil(last / per)) };
}
