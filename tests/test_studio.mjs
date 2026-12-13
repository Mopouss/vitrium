// Vitrium Studio without a sound card: the mixer runs block by block like in the audio callback, and the
// "sound card" sends the output back to the input with a known round-trip latency (like a player who plays
// exactly to what they hear). Takes must land exactly on the beat, loop passes must become takes, drums,
// notes, tabs, effects and export must sound where they should. Run: node tests/test_studio.mjs
import fs from 'fs';
import os from 'os';
import path from 'path';
import { createStudio, readWav, writeWav } from '../live/studio.mjs';
import { C } from '../live/studio_mix.mjs';
import { AutoTune, Synth, INSTRUMENTS } from '../live/studio_dsp.mjs';
import { tabText, tabEvents, transcribe, cleanTab } from '../live/studio_tabs.mjs';
import { renderSong } from '../live/studio_mix.mjs';
import { FX_LIST } from '../live/studio_sounds.mjs';

let fails = 0;
const check = (name, ok, info) => { console.log((ok ? 'OK  ' : 'FAIL') + ' ' + name + (info ? '  (' + info + ')' : '')); if (!ok) fails++; };

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vitrium-studio-test-'));
const RATE = 48000, LAT_MS = 23.5, LAT = Math.round(RATE * LAT_MS / 1000), BLOCK = 128;
const S = { rate: RATE, latencyMs: LAT_MS };
const events = [];
const st = createStudio({ dir, tabsDir: path.join(dir, 'Taby'), log: () => {}, emit: (t, d) => events.push([t, d]), stream: () => S, toWorker: () => {}, reveal: () => true, lang: () => 'en' });
const ctl = new Float64Array(st.shared.ctlSab);

// the loop-back "player": the input is the backing they heard, LAT frames later
const delay = new Float32Array(LAT + BLOCK * 4);
let dw = 0;
const buf = new Float32Array(BLOCK * 2);
const run = (seconds, inputFn) => {
  for (let n = 0; n < seconds * RATE / BLOCK; n++) {
    const inp = new Float32Array(BLOCK * 2);
    for (let i = 0; i < BLOCK; i++) {
      const v = inputFn ? inputFn(dw + i) : delay[(dw + i) % delay.length];
      inp[2 * i] = v; inp[2 * i + 1] = v; buf[2 * i] = v; buf[2 * i + 1] = v; // the amp passes the input on
    }
    st.mix.pre(inp, BLOCK, 2);
    st.mix.process(buf, BLOCK, 2, inp, 2);
    for (let i = 0; i < BLOCK; i++) delay[(dw + i + LAT) % delay.length] = buf[2 * i] - inp[2 * i];
    dw += BLOCK;
    if (n % 16 === 0) st.tick();
  }
};
// render the output of `seconds` with no input (what the listener hears from the studio)
const listen = (seconds) => {
  const n = Math.round(seconds * RATE), out = new Float32Array(n * 2), b = new Float32Array(BLOCK * 2), z = new Float32Array(BLOCK * 2);
  for (let o = 0; o < n; o += BLOCK) { b.fill(0); z.fill(0); st.mix.pre(z, BLOCK, 2); st.mix.process(b, BLOCK, 2, z, 2); out.set(b.subarray(0, Math.min(BLOCK, n - o) * 2), o * 2); }
  return out;
};
const rms = (d, a, b) => { let s = 0, n = 0; for (let i = Math.round(a * RATE); i < Math.round(b * RATE); i++) { s += d[2 * i] * d[2 * i]; n++; } return Math.sqrt(s / Math.max(1, n)); };
const pitch = (d, a, b) => { // autocorrelation, mono left channel
  const i0 = Math.round(a * RATE), n = Math.round((b - a) * RATE);
  let best = 0, bl = 0;
  for (let lag = Math.round(RATE / 1500); lag < Math.round(RATE / 60); lag++) {
    let s = 0; for (let i = 0; i < n - lag; i++) s += d[2 * (i0 + i)] * d[2 * (i0 + i + lag)];
    if (s > best) { best = s; bl = lag; }
  }
  // the first strong peak (avoid octave errors): smallest lag within 85% of the best
  for (let lag = Math.round(RATE / 1500); lag < bl; lag++) {
    let s = 0; for (let i = 0; i < n - lag; i++) s += d[2 * (i0 + i)] * d[2 * (i0 + i + lag)];
    let s1 = 0, s2 = 0; for (let i = 0; i < n - lag - 1; i++) { s1 += d[2 * (i0 + i)] * d[2 * (i0 + i + lag - 1)]; s2 += d[2 * (i0 + i)] * d[2 * (i0 + i + lag + 1)]; }
    if (s > 0.85 * best && s >= s1 && s >= s2) { bl = lag; break; }
  }
  return RATE / bl;
};
const onsets = (d, from, to, thr, gap = 0.08) => {
  const o = [];
  for (let i = Math.round(from * RATE); i < Math.round(to * RATE); i++) if (Math.abs(d[2 * i]) > thr && (!o.length || i - o[o.length - 1] > gap * RATE)) o.push(i);
  return o.map((x) => x / RATE);
};

// ======================= 1) phase 1: takes, latency, editing =======================
let s = st.command({ op: 'state' });
check('first project created', s.proj && s.proj.name === 'My first project' && fs.existsSync(path.join(dir, 'My first project', 'projekt.json')));
check('one guitar track, armed', s.proj.tracks.length === 1 && s.proj.arm === s.proj.tracks[0].id && s.proj.tracks[0].kind === 'guitar');
// a backing track: short clicks every 0.5 s (imported like an audio file from the page)
const clickLen = 8 * RATE, click = new Float32Array(clickLen * 2);
for (let t = 0; t < clickLen; t += RATE / 2) for (let i = 0; i < 20; i++) { click[2 * (t + i)] = 0.8; click[2 * (t + i) + 1] = 0.8; }
st.importAudio(click, RATE, 'clicks.wav', 0);
s = st.command({ op: 'state' });
check('import adds an audio track and a clip', s.proj.tracks.length === 2 && s.proj.tracks[1].kind === 'audio' && s.proj.clips.length === 1 && s.proj.clips[0].file === 'clicks.wav');
st.command({ op: 'set', metro: false, countIn: false });
st.command({ op: 'cursor', t: 0 });
st.command({ op: 'record' });
run(3);
const r = st.command({ op: 'pause' });
const take = r.take;
check('take recorded on the armed track', take && take.track === r.proj.arm, take ? `${take.len.toFixed(2)} s` : 'none');
check('take shifted back by the latency', take && Math.abs(take.off - LAT / RATE) < 1e-6 && take.start === 0, take ? `off ${(take.off * 1000).toFixed(2)} ms` : '');
const w = readWav(path.join(dir, 'My first project', 'takes', take.file));
const firstHit = (d, from) => { for (let i = from; i < d.length >> 1; i++) if (Math.abs(d[2 * i]) > 0.4) return i; return -1; };
const hit = firstHit(w.d, Math.round((take.off + 0.25) * RATE));
check('click lands on the beat after compensation', Math.abs((hit / RATE - take.off) - 0.5) < 1 / RATE, `${((hit / RATE - take.off) * 1000).toFixed(3)} ms, want 500`);
const id = take.id;
s = st.command({ op: 'clip-split', id, t: 1 });
check('split makes two clips', s.proj.clips.filter((k) => k.track === take.track).length === 2);
s = st.command({ op: 'undo' });
check('undo joins them again', s.proj.clips.filter((k) => k.track === take.track).length === 1 && s.canRedo);
s = st.command({ op: 'redo' });
check('redo splits again', s.proj.clips.filter((k) => k.track === take.track).length === 2);
s = st.command({ op: 'clip-set', id, start: 2 });
check('clip moved', s.proj.clips.find((k) => k.id === id).start === 2);
s = st.command({ op: 'clip-del', id });
check('clip deleted', !s.proj.clips.some((k) => k.id === id));
st.command({ op: 'undo' }); st.command({ op: 'undo' }); st.command({ op: 'undo' }); // back to one whole take
st.command({ op: 'cursor', t: 1 });
st.command({ op: 'record' }); run(1); const r2 = st.command({ op: 'pause' });
const onTrack = r2.proj.clips.filter((k) => k.track === take.track).sort((a, b) => a.start - b.start);
check('punch-in cuts the old take around the new one', onTrack.length === 3 && Math.abs(onTrack[0].start + onTrack[0].len - r2.take.start) < 1e-9 && Math.abs(onTrack[2].start - (r2.take.start + r2.take.len)) < 1e-9,
  onTrack.map((k) => `${k.start.toFixed(3)}+${k.len.toFixed(3)}`).join(', '));
check('…and keeps the old take as a choice', r2.take.takes && r2.take.takes.length === 2 && r2.take.ti === 1 && r2.take.takes[0].file === take.file);
s = st.command({ op: 'clip-take', id: r2.take.id, i: 0 });
const chosen = s.proj.clips.find((k) => k.id === r2.take.id);
check('choosing the old take plays its audio in the same place', chosen.file === take.file && Math.abs(chosen.start - r2.take.start) < 1e-9 && Math.abs(chosen.off - (take.off + chosen.start)) < 1e-9);
st.command({ op: 'clip-take', id: r2.take.id, i: 1 });

// mute / solo / volume reach the mixer
const mixTrack = (tid) => st.mix.tracks.find((t) => t.id === tid);
st.command({ op: 'track-set', id: r2.proj.tracks[1].id, solo: true });
check('solo silences the other tracks', mixTrack(r2.proj.tracks[0].id).desc.gl === 0 && mixTrack(r2.proj.tracks[1].id).desc.gl > 0);
st.command({ op: 'track-set', id: r2.proj.tracks[1].id, solo: false, vol: -6 });
const g = mixTrack(r2.proj.tracks[1].id).desc;
check('-6 dB, centre pan', Math.abs(g.gl - 0.501) < 0.01 && Math.abs(g.gl - g.gr) < 1e-9, g.gl.toFixed(3));

// metronome: a click on every beat
st.command({ op: 'set', metro: true, bpm: 120, beats: 4 });
st.command({ op: 'home' });
for (const t of r2.proj.tracks) st.command({ op: 'track-set', id: t.id, mute: true });
st.command({ op: 'play' });
let out = listen(2);
st.command({ op: 'pause' });
const met = onsets(out, 0, 2, 0.01, 0.1);
check('metronome clicks every 0.5 s at 120 BPM', met.length === 4 && met.every((x, i) => Math.abs(x - i * 0.5) < 3 / RATE), met.map((x) => x.toFixed(4)).join(', '));
for (const t of r2.proj.tracks) st.command({ op: 'track-set', id: t.id, mute: false });

// export, saving, WAV round trip, projects
s = st.command({ op: 'export' });
const ex = readWav(s.exported.file);
check('export WAV', ex.rate === RATE && (ex.d.length >> 1) > 3 * RATE, `${s.exported.name}, ${((ex.d.length >> 1) / RATE).toFixed(2)} s`);
const saved = JSON.parse(fs.readFileSync(path.join(dir, 'My first project', 'projekt.json'), 'utf8'));
check('projekt.json is written (v2)', saved.clips.length >= 3 && saved.bpm === 120 && saved.v === 2);
const tmp = path.join(dir, 'rt.wav'), d0 = new Float32Array([0, 0.5, -0.5, 0.25, 1, -1]);
writeWav(tmp, d0, 44100);
const back = readWav(tmp);
check('WAV round trip', back.rate === 44100 && back.d.every((v, i) => Math.abs(v - d0[i]) < 2e-7));
st.command({ op: 'new', name: 'Song: 2/3?' });
s = st.command({ op: 'state' });
check('new project, unsafe characters removed', s.proj.name === 'Song 23' && s.projects.includes('My first project'));
s = st.command({ op: 'open', name: 'My first project' });
check('reopened project keeps its clips', s.proj.clips.length === saved.clips.length);

// an old (phase 1) project still opens
fs.mkdirSync(path.join(dir, 'Old one', 'takes'), { recursive: true });
fs.writeFileSync(path.join(dir, 'Old one', 'projekt.json'), JSON.stringify({ v: 1, name: 'Old one', bpm: 100, beats: 4, tracks: [{ id: 1, name: 'Gitara', vol: -3, pan: 0, mute: false, solo: false }], arm: 1, clips: [], nextId: 2 }));
s = st.command({ op: 'open', name: 'Old one' });
check('a phase-1 project opens and gets the new fields', s.proj.tracks[0].kind === 'guitar' && s.proj.tracks[0].fx && s.proj.marks.length === 0 && s.proj.loop.on === false && s.proj.tracks[0].vol === -3);

// ======================= 2) loop recording: every pass becomes a take =======================
st.command({ op: 'new', name: 'Loops' });
st.importAudio(click, RATE, 'clicks.wav', 0);
s = st.command({ op: 'set', metro: false, countIn: false, bpm: 120 });
const guitar = s.proj.tracks[0].id;
st.command({ op: 'arm', id: guitar });
st.command({ op: 'loop', on: true, a: 1, b: 3 });
st.command({ op: 'cursor', t: 0 });
st.command({ op: 'record' });
run(0.6 + 1 + 2 * 3 + 0.8); // pre-roll to the loop, three whole passes and a bit
const lr = st.command({ op: 'pause' });
const lc = lr.take;
check('loop recording: one clip over the loop', lc && Math.abs(lc.start - 1) < 1e-9 && Math.abs(lc.len - 2) < 1e-6, lc && `${lc.start}+${lc.len}`);
check('…with a take for every pass (the last whole one plays)', lc && lc.takes && lc.takes.length === 4 && lc.ti === 2, lc && lc.takes && lc.takes.map((t) => t.name).join(', '));
let aligned = true;
for (const tk of lc.takes) { const wd = readWav(path.join(dir, 'Loops', 'takes', tk.file)).d; const h = firstHit(wd, 0); if (h < 0 || h > 2) aligned = false; }
check('…each pass starts exactly on the loop start (latency compensated)', aligned);
check('the transport wrapped', ctl[C.WRAPS] >= 3, String(ctl[C.WRAPS]));
s = st.command({ op: 'take-del', id: lc.id, i: 0 });
check('a take can be removed from the choice', s.proj.clips.find((k) => k.id === lc.id).takes.length === 3 && s.proj.clips.find((k) => k.id === lc.id).ti === 1);
st.command({ op: 'loop', on: false });

// ======================= 3) clip gain, fades, reverse, repeat =======================
st.command({ op: 'new', name: 'Clip tools' });
const ramp = new Float32Array(RATE * 2); for (let i = 0; i < RATE; i++) { ramp[2 * i] = ramp[2 * i + 1] = 0.1 + 0.8 * i / RATE; }
st.importAudio(ramp, RATE, 'ramp.wav', 0);
s = st.command({ op: 'state' });
const rc = s.proj.clips[0];
st.command({ op: 'set', metro: false });
st.command({ op: 'track-set', id: s.proj.tracks[0].id, mute: true });
const playFrom = (t, sec) => { st.command({ op: 'cursor', t }); st.command({ op: 'play' }); const o = listen(sec); st.command({ op: 'pause' }); return o; };
out = playFrom(0, 1);
check('a clip plays as it is', Math.abs(rms(out, 0.49, 0.51) - 0.5) < 0.02, rms(out, 0.49, 0.51).toFixed(3));
st.command({ op: 'clip-set', id: rc.id, gain: -6 });
out = playFrom(0, 1);
check('clip gain -6 dB', Math.abs(rms(out, 0.49, 0.51) - 0.25) < 0.01, rms(out, 0.49, 0.51).toFixed(3));
st.command({ op: 'clip-set', id: rc.id, gain: 0, fadeIn: 0.4, fadeOut: 0.4 });
out = playFrom(0, 1);
check('fade in and out', rms(out, 0.0, 0.02) < 0.02 && Math.abs(rms(out, 0.19, 0.21) - 0.5 * 0.26) < 0.03 && rms(out, 0.98, 0.995) < 0.05, `${rms(out, 0.0, 0.02).toFixed(3)} / ${rms(out, 0.19, 0.21).toFixed(3)} / ${rms(out, 0.98, 0.995).toFixed(3)}`);
st.command({ op: 'clip-set', id: rc.id, fadeIn: 0, fadeOut: 0, rev: true });
out = playFrom(0, 1);
check('reverse plays the end first', rms(out, 0.02, 0.05) > 0.8 && rms(out, 0.95, 0.98) < 0.2, `${rms(out, 0.02, 0.05).toFixed(2)} → ${rms(out, 0.95, 0.98).toFixed(2)}`);
st.command({ op: 'clip-set', id: rc.id, rev: false, loop: 3 });
out = playFrom(0, 3.2);
check('repeat: the clip plays three times', Math.abs(rms(out, 1.49, 1.51) - 0.5) < 0.03 && Math.abs(rms(out, 2.49, 2.51) - 0.5) < 0.03 && rms(out, 3.05, 3.15) < 0.01);
s = st.command({ op: 'clip-split', id: rc.id, t: 1.5 });
const halves = s.proj.clips.filter((k) => k.track === rc.track).sort((a, b) => a.start - b.start);
check('splitting a repeated clip keeps both sides playing', halves.length === 2 && Math.abs(halves[0].start + (halves[0].loop || halves[0].len) - 1.5) < 1e-9 && Math.abs(halves[1].start - 1.5) < 1e-9);

// ======================= 4) drums: patterns on the beat, five kits =======================
st.command({ op: 'new', name: 'Beat' });
s = st.command({ op: 'track-add', kind: 'drums' });
const drums = s.id;
s = st.command({ op: 'set', bpm: 120, metro: false });
const pat = { steps: 16, div: 4, hits: [[0, 0, 1], [1, 4, 0.9], [0, 8, 1], [1, 12, 0.9], [3, 2, 0.5], [3, 3, 0.5]] };
const rise = (d, t) => rms(d, t + 0.001, t + 0.012) / Math.max(1e-4, rms(d, t - 0.012, t - 0.001));
s = st.command({ op: 'clip-add', track: drums, start: 0, bars: 2, pat });
const dclip = s.proj.clips.find((k) => k.id === s.id);
check('a pattern clip on the drums track', dclip && dclip.type === 'drums' && Math.abs(dclip.len - 4) < 1e-9);
st.command({ op: 'track-set', id: s.proj.tracks[0].id, mute: true });
out = playFrom(0, 4.2);
const beatsHit = [0.5, 1, 1.5, 2, 2.5, 3, 3.5].map((t) => rise(out, t));
check('kick and snare on every beat for two bars', out[0] !== 0 && beatsHit.every((x) => x > 3) && rise(out, 0.6) < 1.5 && rise(out, 1.1) < 1.5, beatsHit.map((x) => x.toFixed(1)).join(' '));
const kitsOk = [];
for (const kit of ['rock', 'metal', 'funk', 'jazz', 'electro']) {
  st.command({ op: 'track-set', id: drums, kit });
  const o2 = playFrom(0, 0.6);
  kitsOk.push(kit + ':' + rms(o2, 0, 0.3).toFixed(2));
  if (!(rms(o2, 0, 0.3) > 0.02)) kitsOk.push('SILENT');
}
check('all five kits sound', !kitsOk.includes('SILENT'), kitsOk.join(' '));
st.command({ op: 'clip-set', id: dclip.id, pat: { steps: 16, div: 4, swing: 100, hits: [[3, 3, 1]] } });
out = playFrom(0, 1);
check('swing moves the off-beat sixteenths', rise(out, 0.375 + 0.125 / 3) > 3 && rise(out, 0.375) < 1.5, `${rise(out, 0.375).toFixed(1)} → ${rise(out, 0.375 + 0.125 / 3).toFixed(1)}`);
s = st.command({ op: 'set', bpm: 60 });
const slow = s.proj.clips.find((k) => k.id === dclip.id);
check('a tempo change keeps the pattern on its beats', Math.abs(slow.len - 8) < 1e-9, `${slow.len} s at 60 BPM`);
st.command({ op: 'set', bpm: 120 });

// ======================= 5) keys: notes in tune, live playing, note recording =======================
st.command({ op: 'new', name: 'Keys' });
s = st.command({ op: 'track-add', kind: 'keys' });
const keys = s.id;
st.command({ op: 'set', metro: false, countIn: false, bpm: 120 });
st.command({ op: 'track-set', id: s.proj.tracks[0].id, mute: true });
s = st.command({ op: 'clip-add', track: keys, start: 0, bars: 1, notes: [[0, 3, 69, 0.8]] });
const nclip = s.id;
const goertzel = (d, a, b, f) => { let s1 = 0, s2 = 0; const k = 2 * Math.cos(2 * Math.PI * f / RATE); for (let i = Math.round(a * RATE); i < Math.round(b * RATE); i++) { const s0 = d[2 * i] + k * s1 - s2; s2 = s1; s1 = s0; } return s1 * s1 + s2 * s2 - k * s1 * s2; };
const insts = [];
for (const inst of Object.keys(INSTRUMENTS).filter((x) => x !== 'eguitar')) {
  st.command({ op: 'track-set', id: keys, inst });
  const res = [];
  for (const [n, hz] of [[69, 440], [64, 329.63]]) {
    st.command({ op: 'clip-set', id: nclip, notes: [[0, 3, n, 0.8]], noUndo: true });
    const o2 = playFrom(0, 1);
    // bells are inharmonic: check that their strongest tone is the note itself
    // the strongest tone within half a semitone of the note must be on it, and nothing an octave below
    let bc = 0, bp = 0;
    for (let cents = -60; cents <= 60; cents += 2) { const p = goertzel(o2, 0.25, 0.85, hz * Math.pow(2, cents / 1200)); if (p > bp) { bp = p; bc = cents; } }
    // recorded organs: the 16' drawbar sounds an octave below and the Leslie / chorus moves the pitch a little
    const organ = /organ/.test(inst), ok = Math.abs(bc) <= (organ ? 40 : 20) && (organ || bp > 4 * goertzel(o2, 0.25, 0.85, hz / 2));
    res.push((bc >= 0 ? '+' : '') + bc + 'c' + (ok ? '' : ' ✗'));
  }
  insts.push(`${inst} ${res.join('/')}`);
}
check('every instrument plays A4 and E4 in tune', !insts.some((x) => x.includes('✗')), insts.join(', '));
st.command({ op: 'track-set', id: keys, inst: 'piano' });
st.command({ op: 'home' });
st.command({ op: 'live', track: keys, e: 'on', n: 72, v: 0.9 });
out = listen(0.4);
{ // the strongest tone near C5 is C5 (a recorded piano's waveform fools a period detector)
  let bc = 0, bp = 0;
  for (let cents = -60; cents <= 60; cents += 2) { const p = goertzel(out, 0.05, 0.3, 523.25 * Math.pow(2, cents / 1200)); if (p > bp) { bp = p; bc = cents; } }
  check('a key played live sounds with the transport stopped', rms(out, 0.05, 0.3) > 0.01 && Math.abs(bc) <= 25, bc + ' cents');
}
st.command({ op: 'live', track: keys, e: 'off', n: 72 });
out = listen(1.5);
check('…and stops when the key is let go', rms(out, 1.2, 1.5) < 0.002, rms(out, 1.2, 1.5).toFixed(4));
// record notes: one note on beat 2 of bar 1 (the player hears the beat late by half the latency)
st.command({ op: 'arm', id: keys });
st.command({ op: 'cursor', t: 0 });
st.command({ op: 'record' });
run(0.5 + LAT_MS / 2000, () => 0);
st.command({ op: 'live', track: keys, e: 'on', n: 60, v: 0.8 });
run(0.5, () => 0);
st.command({ op: 'live', track: keys, e: 'off', n: 60 });
run(0.3, () => 0);
const nr = st.command({ op: 'pause' }).take;
check('recording notes makes a notes clip', nr && nr.type === 'notes' && nr.notes.length === 1);
check('…with the note on beat 2', nr && Math.abs(nr.notes[0][0] - 1) < 0.02 && Math.abs(nr.notes[0][1] - 1) < 0.05 && nr.notes[0][2] === 60, nr && JSON.stringify(nr.notes[0]));

// ======================= 6) voice: monitoring through the effects, the dry voice is recorded =======================
st.command({ op: 'new', name: 'Voice' });
s = st.command({ op: 'track-add', kind: 'voice' });
const voice = s.id;
st.command({ op: 'set', metro: false, countIn: false });
st.command({ op: 'arm', id: voice });
st.command({ op: 'view', v: 'studio' });
check('an armed voice track is heard through its effects, the amp is quiet', ctl[C.MON] === voice && ctl[C.AMP_MUTE] === 1);
const sine = (f, a = 0.3) => (i) => a * Math.sin(2 * Math.PI * f * i / RATE);
{ // the amp's sound (buf) must be gone and the input heard instead
  const b = new Float32Array(BLOCK * 2).fill(0.5), inp = new Float32Array(BLOCK * 2);
  let e = 0;
  for (let k = 0; k < 40; k++) { for (let i = 0; i < BLOCK; i++) { inp[2 * i] = inp[2 * i + 1] = sine(300)(k * BLOCK + i); b[2 * i] = b[2 * i + 1] = 0.5; } st.mix.process(b, BLOCK, 2, inp, 2); }
  for (let i = 0; i < BLOCK; i++) e = Math.max(e, Math.abs(b[2 * i] - 0.5));
  check('monitoring replaces the amp with the voice', Math.abs(b.reduce((a, v) => a + v, 0) / b.length) < 0.2 && e > 0.05);
}
st.command({ op: 'cursor', t: 0 });
st.command({ op: 'record' });
run(1.5, sine(300));
const vt = st.command({ op: 'pause' }).take;
const vw = readWav(path.join(dir, 'Voice', 'takes', vt.file)).d;
check('the voice take is the dry input', vt && Math.abs(rms(vw, 0.3, 1.2) - 0.3 / Math.SQRT2) < 0.01 && Math.abs(pitch(vw, 0.3, 0.6) - 300) < 2, vt && rms(vw, 0.3, 1.2).toFixed(3));
st.command({ op: 'view', v: 'amp' });
check('leaving the studio gives the amp back', ctl[C.MON] === 0 && ctl[C.AMP_MUTE] === 0);

// autotune: 450 Hz is pulled to A4, 425 Hz to G#4 (chromatic, hard)
for (const [fin, want] of [[450, 440], [425, 415.3], [462, 466.16]]) {
  const at = new AutoTune(RATE); at.set('C', 'chromatic', 0, 1);
  const n = RATE, x = new Float32Array(n); for (let i = 0; i < n; i++) x[i] = 0.4 * Math.sin(2 * Math.PI * fin * i / RATE);
  for (let o = 0; o < n; o += 256) at.process(x.subarray(o, o + 256), Math.min(256, n - o));
  const st2 = new Float32Array(2 * n); for (let i = 0; i < n; i++) st2[2 * i] = x[i];
  const f = pitch(st2, 0.5, 0.9);
  check(`autotune ${fin} Hz → ${want} Hz`, Math.abs(1200 * Math.log2(f / want)) < 15, f.toFixed(1) + ' Hz');
}
{ // in a scale: C major pulls a C# (277 Hz) to C or D
  const at = new AutoTune(RATE); at.set('C', 'major', 0, 1);
  const n = RATE, x = new Float32Array(n); for (let i = 0; i < n; i++) x[i] = 0.4 * Math.sin(2 * Math.PI * 279 * i / RATE);
  for (let o = 0; o < n; o += 256) at.process(x.subarray(o, o + 256), Math.min(256, n - o));
  const st2 = new Float32Array(2 * n); for (let i = 0; i < n; i++) st2[2 * i] = x[i];
  const f = pitch(st2, 0.5, 0.9), cents = 1200 * Math.log2(f / 261.63);
  check('autotune keeps to the scale (C major: no C#)', Math.abs(cents) < 15 || Math.abs(cents - 200) < 15, f.toFixed(1) + ' Hz');
}

// ======================= 7) markers, loop, track order =======================
st.command({ op: 'new', name: 'Song form' });
s = st.command({ op: 'mark-add', t: 8, name: 'Chorus' });
const mk = s.id;
s = st.command({ op: 'mark-set', id: mk, name: 'Refrén', t: 4 });
check('a marker can be added, renamed and moved', s.proj.marks.length === 1 && s.proj.marks[0].name === 'Refrén' && s.proj.marks[0].t === 4);
s = st.command({ op: 'set', bpm: 60 });
check('markers stay on their beat when the tempo changes', s.proj.marks[0].t === 8);
st.command({ op: 'set', bpm: 120 });
s = st.command({ op: 'mark-del', id: mk });
check('a marker can be deleted', s.proj.marks.length === 0);
st.command({ op: 'track-add', kind: 'bass' }); st.command({ op: 'track-add', kind: 'keys' });
s = st.command({ op: 'state' });
const order = s.proj.tracks.map((t) => t.id);
s = st.command({ op: 'track-move', id: order[2], to: 0 });
check('tracks can be reordered', s.proj.tracks[0].id === order[2] && s.proj.tracks[1].id === order[0]);

// ======================= 8) the effects library =======================
st.command({ op: 'new', name: 'FX' });
st.command({ op: 'set', bpm: 120, beats: 4 });
st.command({ op: 'cursor', t: 4 });
const added = [];
for (const f of FX_LIST) { s = st.command({ op: 'fx-add', id: f.id }); added.push(s.proj.clips.find((k) => k.id === s.id)); }
s = st.command({ op: 'state' });
check('every effect lands on one effects track', added.length === FX_LIST.length && new Set(added.map((k) => k.track)).size === 1 && s.proj.tracks.filter((t) => t.kind === 'fx').length === 1);
const riser = added[FX_LIST.findIndex((f) => f.id === 'riser')], crash = added[FX_LIST.findIndex((f) => f.id === 'crash')];
check('a riser ends at the cursor, a crash starts there', Math.abs(riser.start - 0) < 1e-9 && Math.abs(crash.start - 4) < 1e-9, `riser ${riser.start}, crash ${crash.start}`);
s = st.command({ op: 'export' });
const fxMix = readWav(s.exported.file).d;
let fxPeak = 0; for (const v of fxMix) fxPeak = Math.max(fxPeak, Math.abs(v));
check('export of a busy mix never clips', fxPeak <= 0.967 && fxPeak > 0.3, fxPeak.toFixed(3));

// ======================= 9) export renders drums and notes =======================
st.command({ op: 'new', name: 'Export all' });
s = st.command({ op: 'track-add', kind: 'drums' }); const d2 = s.id;
s = st.command({ op: 'track-add', kind: 'keys' }); const k2 = s.id;
st.command({ op: 'clip-add', track: d2, start: 0, bars: 1, pat });
st.command({ op: 'clip-add', track: k2, start: 0, bars: 1, notes: [[0, 4, 57, 0.8]] });
s = st.command({ op: 'export' });
const em = readWav(s.exported.file).d;
check('export plays drums and keys (no sound card needed)', rms(em, 0, 2) > 0.02 && (em.length >> 1) / RATE > 2 && (em.length >> 1) / RATE < 9, `${((em.length >> 1) / RATE).toFixed(2)} s`);

// ======================= 10) tabs =======================
s = st.command({ op: 'tab-new', name: 'Riff' });
const doc = s.doc;
doc.notes = [{ s: 0, str: 5, f: 0, d: 2, t: '' }, { s: 2, str: 5, f: 3, d: 2, t: 'l' }, { s: 4, str: 4, f: 2, d: 4, t: 'm' }, { s: 8, str: 2, f: 2, d: 4, t: 'b', b: 1 }, { s: 12, str: 0, f: 5, d: 4, t: 'v' }, { s: 16, str: 3, f: 5, d: 2, t: '' }, { s: 18, str: 3, f: 7, d: 2, t: 's' }];
doc.bars = 2; doc.bpm = 120;
s = st.command({ op: 'tab-save', doc });
check('a tab is saved', fs.existsSync(path.join(dir, 'Taby', 'Riff.json')) && s.tabs.includes('Riff'));
const txt = tabText(cleanTab(doc), 'en');
check('text tab with all six strings and the techniques', /^e \|/m.test(txt) && /^E \|/m.test(txt) && txt.includes('h3') && txt.includes('/7') && txt.includes('2b4') && txt.includes('5~') && txt.includes('PM'), txt.split('\r\n').slice(4, 11).join(' / '));
const te = tabEvents(cleanTab(doc), RATE, 1);
check('tab events: plucks, a hammer-on, a slide and a bend', te.ev && te.ev.length / 5 >= 12, String(te.ev.length / 5));
st.command({ op: 'tab-play', doc, from: 0, speed: 1, amp: false, metro: false });
out = listen(0.6);
check('tab plays: low E (82 Hz) first', Math.abs(1200 * Math.log2(pitch(out, 0.05, 0.22) / 82.41)) < 30, pitch(out, 0.05, 0.22).toFixed(1) + ' Hz');
check('…the hammer-on sounds G (98 Hz)', Math.abs(1200 * Math.log2(pitch(out, 0.3, 0.45) / 98)) < 30, pitch(out, 0.3, 0.45).toFixed(1) + ' Hz');
st.command({ op: 'tab-stop' });
st.command({ op: 'tab-play', doc, from: 0, speed: 0.5, amp: true, metro: false });
{ // through the amp: the guitar goes into the amp's input (here the "amp" passes the input to the output)
  const z = new Float32Array(BLOCK * 2), b = new Float32Array(BLOCK * 2);
  let e = 0;
  for (let k = 0; k < 100; k++) { z.fill(0); st.mix.pre(z, BLOCK, 2); b.set(z); st.mix.process(b, BLOCK, 2, z, 2); for (let i = 0; i < BLOCK; i++) e = Math.max(e, Math.abs(z[2 * i])); }
  check('a tab through the amp feeds the amp\'s input', e > 0.05 && e < 1, e.toFixed(3));
}
st.command({ op: 'tab-stop' });
check('stopping the tab gives the project back', st.command({ op: 'state' }).mode === 'song');
// transcribe: render the riff (single notes) and turn it back into a tab
{
  const melody = cleanTab({ ...doc, notes: [{ s: 0, str: 1, f: 5, d: 4, t: '' }, { s: 4, str: 1, f: 3, d: 4, t: '' }, { s: 8, str: 2, f: 4, d: 4, t: '' }, { s: 12, str: 1, f: 1, d: 4, t: '' }, { s: 16, str: 0, f: 3, d: 8, t: '' }], bars: 2, bpm: 100 });
  const ev = tabEvents(melody, RATE, 1).ev;
  const song = { rate: RATE, master: 1, tracks: [{ id: 1, kind: 'keys', idx: 0, gl: 1, gr: 1, sr: 0, sd: 0, fx: {}, tune: null, inst: 'eguitar', clips: [], ev }] };
  const audio = renderSong(song, {}, Math.round(5.2 * RATE), RATE);
  const tr = transcribe(audio, RATE, { bpm: 100, beats: 4 });
  const want = [64 + 0, 59 + 5, 59 + 3, 55 + 4, 59 + 1, 64 + 3].slice(1); // the melody's pitches
  const tun = [64, 59, 55, 50, 45, 40], got = tr.notes.map((n) => tun[n.str] + n.f);
  check('a recorded melody becomes a tab (same notes, on the grid)', JSON.stringify(got) === JSON.stringify(want) && tr.notes.every((n, i) => n.s === i * 4), got.join(' ') + ' @ ' + tr.notes.map((n) => n.s).join(' '));
}

fs.rmSync(dir, { recursive: true, force: true });
console.log(fails ? `${fails} check(s) failed` : 'all studio checks passed');
process.exit(fails ? 1 : 0);
