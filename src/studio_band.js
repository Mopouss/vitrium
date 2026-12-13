// ==================== BACKING BAND: drums, bass and keys from chords (or a key + a style) ====================
// Spliced with the studio files into app.js at //@STUDIO@ (shares their scope: DK_PATTERNS, dkPat, dk* helpers, stCmd).
// Everything is made here as ordinary studio clips – drum patterns and notes for the synths – so the result can be edited
// like anything the user drew by hand. The engine op 'band' adds the tracks and clips as one undo step.
// Chords: "Am F C G" (one chord per bar) or with bars "| Am | F C | G7 | % |"; % = the bar again, N.C. = no chord.
const BAND_NOTES = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11, H: 11 }; // H = B (as written in Slovakia and Germany)
const BAND_QUAL = {
  '': [0, 4, 7], m: [0, 3, 7], min: [0, 3, 7], '-': [0, 3, 7], 5: [0, 7],
  7: [0, 4, 7, 10], maj7: [0, 4, 7, 11], M7: [0, 4, 7, 11], 'Δ': [0, 4, 7, 11], 'Δ7': [0, 4, 7, 11], j7: [0, 4, 7, 11],
  m7: [0, 3, 7, 10], min7: [0, 3, 7, 10], '-7': [0, 3, 7, 10], mmaj7: [0, 3, 7, 11], mM7: [0, 3, 7, 11],
  dim: [0, 3, 6], '°': [0, 3, 6], o: [0, 3, 6], dim7: [0, 3, 6, 9], '°7': [0, 3, 6, 9], o7: [0, 3, 6, 9], m7b5: [0, 3, 6, 10], 'ø': [0, 3, 6, 10], 'ø7': [0, 3, 6, 10],
  aug: [0, 4, 8], '+': [0, 4, 8], sus2: [0, 2, 7], sus4: [0, 5, 7], sus: [0, 5, 7], '7sus4': [0, 5, 7, 10],
  6: [0, 4, 7, 9], m6: [0, 3, 7, 9], 9: [0, 4, 7, 10, 14], maj9: [0, 4, 7, 11, 14], m9: [0, 3, 7, 10, 14], add9: [0, 4, 7, 14], madd9: [0, 3, 7, 14],
};
const BAND_NAMES = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];
// styles: drums (library genre + groove, fill), bass and keys rhythm, keys sound, swing of the eighths (0.5 = straight)
// and a progression for a major and a minor key ([semitones from the key, chord quality] per bar)
const BAND_STYLES = {
  rock:   { n: 'Rock', g: ['Rock', 'Základný rytmus'], fill: ['Rock', 'Prechod cez tomy'], kit: 'rock', inst: 'rockorgan', sw: 0.5, maj: [[0, ''], [7, ''], [9, 'm'], [5, '']], min: [[0, 'm'], [8, ''], [3, ''], [10, '']] },
  metal:  { n: 'Metal', g: ['Metal', 'Dvojkopák'], fill: ['Rock', 'Prechod cez tomy'], kit: 'metal', inst: 'pad', sw: 0.5, maj: [[0, '5'], [10, '5'], [5, '5'], [0, '5']], min: [[0, '5'], [8, '5'], [10, '5'], [0, '5']] },
  punk:   { n: 'Punk', g: ['Punk', 'Priamy beat'], fill: ['Iné', 'Prechod – virbel'], kit: 'rock', inst: 'piano', sw: 0.5, maj: [[0, ''], [5, ''], [7, ''], [7, '']], min: [[0, 'm'], [8, ''], [10, ''], [10, '']] },
  pop:    { n: 'Pop', g: ['Pop', 'Základný rytmus'], fill: ['Iné', 'Prechod – virbel'], kit: 'rock', inst: 'piano', sw: 0.5, maj: [[9, 'm'], [5, ''], [0, ''], [7, '']], min: [[0, 'm'], [8, ''], [3, ''], [10, '']] },
  funk:   { n: 'Funk', g: ['Funk', 'Synkopy s ghost notami'], fill: ['Iné', 'Prechod – virbel'], kit: 'funk', inst: 'epiano', sw: 0.5, maj: [[0, '7'], [0, '7'], [5, '7'], [5, '7']], min: [[0, 'm7'], [0, 'm7'], [5, '7'], [0, 'm7']] },
  disco:  { n: 'Disco', g: ['Disco', 'Disco'], fill: ['Iné', 'Prechod – virbel'], kit: 'electro', inst: 'strings', sw: 0.5, maj: [[0, 'maj7'], [5, 'maj7'], [0, 'maj7'], [5, 'maj7']], min: [[0, 'm7'], [5, 'm7'], [0, 'm7'], [5, 'm7']] },
  blues:  { n: 'Blues', g: ['Blues', 'Shuffle'], fill: null, kit: 'jazz', inst: 'organ', sw: 2 / 3,
    maj: [[0, '7'], [0, '7'], [0, '7'], [0, '7'], [5, '7'], [5, '7'], [0, '7'], [0, '7'], [7, '7'], [5, '7'], [0, '7'], [7, '7']],
    min: [[0, 'm7'], [0, 'm7'], [0, 'm7'], [0, 'm7'], [5, 'm7'], [5, 'm7'], [0, 'm7'], [0, 'm7'], [8, '7'], [7, '7'], [0, 'm7'], [7, '7']] },
  reggae: { n: 'Reggae', g: ['Reggae', 'One drop'], fill: null, kit: 'funk', inst: 'organ', sw: 0.5, maj: [[0, ''], [5, ''], [0, ''], [7, '']], min: [[0, 'm'], [5, 'm'], [0, 'm'], [7, 'm']] },
  hiphop: { n: 'Hip-hop', g: ['Hip-hop', 'Boom bap'], fill: null, kit: 'electro', inst: 'epiano', sw: 0.6, maj: [[0, 'maj7'], [4, 'm7'], [9, 'm7'], [5, 'maj7']], min: [[0, 'm7'], [8, 'maj7'], [5, 'm7'], [10, '']] },
  jazz:   { n: 'Jazz', g: ['Jazz', 'Swing (ride)'], fill: null, kit: 'jazz', inst: 'epiano', sw: 2 / 3, maj: [[2, 'm7'], [7, '7'], [0, 'maj7'], [9, '7']], min: [[2, 'm7b5'], [7, '7'], [0, 'm7'], [0, 'm7']] },
  ballad: { n: 'Balada', g: ['Pop', 'Balada (polovičné tempo)'], fill: ['Iné', 'Prechod – virbel'], kit: 'rock', inst: 'piano', sw: 0.5, maj: [[0, ''], [9, 'm'], [5, ''], [7, '']], min: [[0, 'm'], [5, 'm'], [10, ''], [3, '']] },
};
// bass and keys per style, for a 4/4 bar: [beat, length in beats, what]; bass: R root, T third, F fifth, O octave, S sixth,
// V seventh, A a half step into the next chord; keys: C the chord, P one note of it (arpeggio, rising)
const BAND_BASS = {
  rock: [[0, 0.5, 'R'], [0.5, 0.5, 'R'], [1, 0.5, 'R'], [1.5, 0.5, 'R'], [2, 0.5, 'R'], [2.5, 0.5, 'R'], [3, 0.5, 'R'], [3.5, 0.5, 'R']],
  metal: [[0, 0.45, 'R'], [0.5, 0.45, 'R'], [1, 0.45, 'R'], [1.5, 0.45, 'R'], [2, 0.45, 'R'], [2.5, 0.45, 'R'], [3, 0.45, 'R'], [3.5, 0.45, 'R']],
  punk: [[0, 0.5, 'R'], [0.5, 0.5, 'R'], [1, 0.5, 'R'], [1.5, 0.5, 'R'], [2, 0.5, 'R'], [2.5, 0.5, 'R'], [3, 0.5, 'R'], [3.5, 0.5, 'R']],
  pop: [[0, 1.5, 'R'], [1.5, 0.5, 'R'], [2, 1.5, 'F'], [3.5, 0.5, 'R']],
  funk: [[0, 0.5, 'R'], [0.75, 0.25, 'O'], [1.5, 0.25, 'R'], [2, 0.5, 'V'], [2.75, 0.25, 'O'], [3.25, 0.25, 'F'], [3.5, 0.5, 'R']],
  disco: [[0, 0.5, 'R'], [0.5, 0.5, 'O'], [1, 0.5, 'R'], [1.5, 0.5, 'O'], [2, 0.5, 'R'], [2.5, 0.5, 'O'], [3, 0.5, 'R'], [3.5, 0.5, 'O']],
  blues: [[0, 0.95, 'R'], [1, 0.95, 'T'], [2, 0.95, 'F'], [3, 0.95, 'S']],
  blues2: [[0, 0.95, 'V'], [1, 0.95, 'S'], [2, 0.95, 'F'], [3, 0.95, 'T']],
  reggae: [[0, 1.5, 'R'], [2, 0.5, 'F'], [2.5, 0.5, 'R'], [3, 1, 'T']],
  hiphop: [[0, 1.5, 'R'], [1.75, 0.25, 'R'], [2.5, 1.5, 'R']],
  jazz: [[0, 0.95, 'R'], [1, 0.95, 'T'], [2, 0.95, 'F'], [3, 0.95, 'A']],
  ballad: [[0, 2, 'R'], [2, 2, 'F']],
};
const BAND_KEYS = {
  rock: [[0, 4, 'C']], metal: [[0, 4, 'C']], blues: [[0, 4, 'C']], disco: [[0, 4, 'C']],
  punk: [[0, 1, 'C'], [1, 1, 'C'], [2, 1, 'C'], [3, 1, 'C']],
  pop: [[0, 1, 'C'], [1, 0.5, 'C'], [1.5, 1, 'C'], [2.5, 0.5, 'C'], [3, 1, 'C']],
  funk: [[0, 0.3, 'C'], [0.75, 0.25, 'C'], [1.5, 0.3, 'C'], [2.5, 0.3, 'C'], [3.25, 0.25, 'C']],
  reggae: [[0.5, 0.3, 'C'], [1.5, 0.3, 'C'], [2.5, 0.3, 'C'], [3.5, 0.3, 'C']],
  hiphop: [[0, 1.5, 'C'], [2.5, 1.5, 'C']],
  jazz: [[0, 0.75, 'C'], [1.5, 0.5, 'C']],
  ballad: [[0, 0.5, 'P'], [0.5, 0.5, 'P'], [1, 0.5, 'P'], [1.5, 0.5, 'P'], [2, 0.5, 'P'], [2.5, 0.5, 'P'], [3, 0.5, 'P'], [3.5, 0.5, 'P']],
};

const Band = {
  parseChord(s) {
    const m = /^([A-Ha-h])([#b♯♭]?)(.*?)(?:\/([A-Ha-h])([#b♯♭]?))?$/.exec(s);
    if (!m) return null;
    const pc = (l, a) => (BAND_NOTES[l.toUpperCase()] + (a === '#' || a === '♯' ? 1 : a === 'b' || a === '♭' ? -1 : 0) + 12) % 12;
    let q = m[3];
    if (q === 'mi' || q === 'mol') q = 'm'; else if (q === 'maj' || q === 'dur') q = '';
    const ivs = BAND_QUAL[q];
    if (!ivs) return null;
    const root = pc(m[1], m[2]);
    return { name: s, root, ivs, bass: m[4] ? pc(m[4], m[5]) : root };
  },
  // text -> bars of chords; throws a message for the user on a chord it does not know
  parse(text, beats) {
    const src = String(text || '').replace(/[\n\r]+/g, ' | ').trim();
    const barred = src.includes('|');
    const bars = (barred ? src.split('|') : src.split(/\s+/)).map((b) => b.trim()).filter((b) => b.length);
    const out = [];
    for (const b of bars) {
      if (b === '%') { if (!out.length) throw new Error(tr('% nemá čo zopakovať.')); out.push(out[out.length - 1]); continue; }
      const toks = b.split(/\s+/), n = toks.length, each = beats / n, segs = [];
      toks.forEach((t, i) => {
        const len = i === n - 1 ? beats - i * each : each;
        if (/^(%|\.|\/|-)$/.test(t)) { // the chord before goes on for this part of the bar ("C . G ." or "Am %")
          if (segs.length) { segs[segs.length - 1].len += len; return; }
          const prev = out.length && out[out.length - 1];
          segs.push({ c: prev ? prev[prev.length - 1].c : null, at: 0, len }); return;
        }
        let c = null;
        if (!/^(n\.?c\.?|x)$/i.test(t)) { // N.C. = no chord: the band holds back (the drums go on)
          c = Band.parseChord(t);
          if (!c) throw new Error(tr('Tento akord nepoznám: {c}', { c: t }));
        }
        segs.push({ c, at: i * each, len });
      });
      out.push(segs);
    }
    if (!out.length) throw new Error(tr('Napíš akordy, napríklad Am F C G.'));
    if (out.length > 64) throw new Error(tr('Najviac 64 taktov akordov.'));
    return out;
  },
  suggest(key, minor, style) {
    const st = BAND_STYLES[style] || BAND_STYLES.rock, k = (BAND_NAMES.indexOf(key) + 12) % 12;
    return (minor ? st.min : st.maj).map(([d, q]) => BAND_NAMES[(k + d) % 12] + q).join(' ');
  },
  pattern(g, n) { const p = DK_PATTERNS.find((x) => x.g === g && x.n === n); return p ? dkPat(p) : null; },
  // the whole band: { chords, style, beats, bpm, repeats, start (s), parts: { drums, bass, keys }, inst } -> op 'band' tracks
  make(o) {
    const st = BAND_STYLES[o.style] || BAND_STYLES.rock, beats = o.beats || 4, bar = 60 / o.bpm * beats;
    const prog = Band.parse(o.chords, beats), reps = Math.max(1, Math.min(32, o.repeats | 0 || 1));
    const song = []; for (let r = 0; r < reps; r++) song.push(...prog);
    const end = song[0].find((x) => x.c) ? [{ c: song[0].find((x) => x.c).c, at: 0, len: beats }] : [{ c: null, at: 0, len: beats }]; // the last bar: back home, one hit
    const nb = song.length + 1, sw = st.sw, warp = (x) => { const b = Math.floor(x + 1e-9), f = x - b; return b + (f <= 0.5 ? f / 0.5 * sw : sw + (f - 0.5) / 0.5 * (1 - sw)); };
    const tracks = [];
    const fillEvery = prog.length >= 8 ? prog.length : prog.length >= 4 ? prog.length * Math.max(1, Math.round(8 / prog.length)) : 8;
    // ---- drums ----
    if (o.parts.drums) {
      let main = beats === 4 ? Band.pattern(...st.g) : beats === 3 ? Band.pattern('Iné', 'Valčík (3/4)') : beats === 6 ? Band.pattern('Iné', 'Balada (6/8)') : null;
      if (!main || main.steps !== main.div * beats) { // another meter: kick on one, snare in the middle, hi-hat on each beat
        const d = 2, hits = [[0, 0, 0.9]]; for (let i = 0; i < beats; i++) hits.push([3, i * d, 0.7]); hits.push([1, Math.floor(beats / 2) * d, 0.85]);
        main = { steps: beats * d, div: d, swing: 0, hits };
      }
      let fill = beats === 4 && st.fill ? Band.pattern(...st.fill) : null;
      if (fill && (fill.div !== main.div || fill.steps !== main.steps)) fill = null;
      const spb = main.steps, maxBars = Math.max(1, Math.floor(64 / spb)), clips = [];
      const barHits = (b) => {
        if (b === nb - 1) return [[0, 0, 1], [8, 0, 1]]; // the end: kick and crash together
        const isFill = fill && (b + 1) % fillEvery === 0 && b < nb - 2 || (fill && b === nb - 2);
        const h = (isFill ? fill : main).hits.map((x) => x.slice());
        if (b === 0 || (fill && b % fillEvery === 0)) { if (!h.some((x) => x[0] === 8 && x[1] === 0)) h.push([8, 0, 0.9]); } // crash at the start of a section
        return h;
      };
      for (let b = 0; b < nb; b += maxBars) {
        const n = Math.min(maxBars, nb - b), hits = [];
        for (let i = 0; i < n; i++) for (const [l, s, v] of barHits(b + i)) hits.push([l, s + i * spb, v]);
        clips.push({ name: tr('Kapela – bicie'), start: o.start + b * bar, len: n * bar, pat: { steps: n * spb, div: main.div, swing: main.swing || 0, hits } });
      }
      tracks.push({ kind: 'drums', name: tr('Kapela – bicie'), kit: st.kit, vol: -3, clips });
    }
    // ---- bass and keys: one clip per pass through the chords (the last one with the ending) ----
    const tone = (c, what, next) => {
      const iv = c.ivs, third = iv.find((x) => x === 3 || x === 4) ?? iv.find((x) => x === 2 || x === 5) ?? 4;
      const fifth = iv.find((x) => x >= 6 && x <= 8) ?? 7, sev = iv.find((x) => x === 9 || x === 10 || x === 11) ?? 10;
      let root = 28 + ((c.bass - 4 + 12) % 12); // E1 .. D#2
      if (what === 'R') return root;
      if (what === 'A' && next) { const nr = 28 + ((next.bass - 4 + 12) % 12); return nr - 1 >= 28 ? nr - 1 : nr + 1; }
      root = 28 + ((c.root - 4 + 12) % 12);
      return root + ({ T: third, F: fifth, O: 12, S: 9, V: sev, A: fifth }[what] ?? 0);
    };
    let prevAvg = 62;
    const voicing = (c) => { // the chord near the last one (smooth voice leading), 3-4 notes around middle C
      const pcs = c.ivs.length > 4 ? c.ivs.filter((x) => x !== 7) : c.ivs; // a 9th chord: leave out the fifth
      const set = c.ivs.length === 2 ? [0, 7, 12] : pcs;
      let best = null;
      for (let inv = 0; inv < set.length; inv++) for (let base = 48; base <= 64; base++) {
        if ((base - c.root - set[inv] + 120) % 12) continue;
        const notes = []; let last = -1;
        for (let i = 0; i < set.length; i++) { let n = base + ((set[(inv + i) % set.length] - set[inv] + 24) % 12); while (n <= last) n += 12; notes.push(n); last = n; }
        if (notes[notes.length - 1] > 79) continue;
        const avg = notes.reduce((a, b) => a + b, 0) / notes.length, d = Math.abs(avg - prevAvg);
        if (!best || d < best.d) best = { d, notes, avg };
      }
      prevAvg = best.avg;
      return best.notes;
    };
    const partClips = (kind) => {
      const out = [], parts = [];
      for (let r = 0; r < reps; r++) parts.push(prog.map((bb, i) => ({ bars: bb, i: r * prog.length + i })));
      parts[parts.length - 1].push({ bars: end, i: nb - 1, end: true });
      let arp = 0;
      parts.forEach((pp, r) => {
        const notes = [];
        pp.forEach(({ bars, i, end: last }, j) => {
          const b0 = j * beats; // beats from the clip start
          bars.forEach((seg, si) => {
            if (!seg.c) return;
            const nextSeg = bars[si + 1] || (pp[j + 1] && pp[j + 1].bars[0]) || (parts[r + 1] && parts[r + 1][0].bars[0]) || seg;
            if (last) { // one long chord to end on
              if (kind === 'bass') notes.push([b0, beats * 0.95, tone(seg.c, 'R'), 0.85]);
              else voicing(seg.c).forEach((n) => notes.push([b0, beats * 0.95, n, 0.7]));
              return;
            }
            const pat = kind === 'bass' ? BAND_BASS[o.style === 'blues' && i % 2 ? 'blues2' : o.style] || BAND_BASS.rock : BAND_KEYS[o.style] || BAND_KEYS.rock;
            const v = kind === 'keys' ? voicing(seg.c) : null;
            const evs = []; // the rhythms are written for 4 beats: other meters repeat or cut them
            for (let k = 0; 4 * k < beats; k++) for (const [p0, l0, what] of pat) if (p0 + 4 * k < beats - 1e-6) evs.push([p0 + 4 * k, l0, what]);
            const mine = evs.filter(([p]) => p >= seg.at - 1e-6 && p < seg.at + seg.len - 1e-6); // what falls in this chord's part of the bar
            if (!mine.length || mine[0][0] > seg.at + 1e-6) mine.unshift([seg.at, (mine.length ? mine[0][0] : seg.at + seg.len) - seg.at, kind === 'bass' ? 'R' : pat[0][2]]); // a new chord always sounds when it comes
            if (kind === 'bass') mine[0] = [mine[0][0], mine[0][1], 'R']; // a chord change: the bass plays its bass note
            for (const [p, l, what] of mine) {
              const s = warp(p), e = Math.min(seg.at + seg.len, warp(p + l)), len = Math.max(0.1, e - s - 0.02);
              const acc = Math.abs(p % 2) < 1e-6 ? 0.9 : Math.abs(p % 1) < 1e-6 ? 0.8 : 0.68;
              if (kind === 'bass') notes.push([b0 + s, len, tone(seg.c, what, nextSeg.c || seg.c), acc]);
              else if (what === 'P') { const n = v[arp % v.length] + (arp % (2 * v.length) >= v.length ? 12 : 0); arp++; notes.push([b0 + s, len, n, acc * 0.85]); }
              else v.forEach((n) => notes.push([b0 + s, len, n, acc * 0.8]));
            }
          });
        });
        const nbars = pp.length;
        out.push({ name: kind === 'bass' ? tr('Kapela – basa') : tr('Kapela – klávesy'), start: o.start + (r * prog.length) * bar, len: nbars * bar, notes });
      });
      return out;
    };
    if (o.parts.bass) tracks.push({ kind: 'keys', name: tr('Kapela – basa'), inst: 'bass', vol: -2, clips: partClips('bass') });
    if (o.parts.keys) tracks.push({ kind: 'keys', name: tr('Kapela – klávesy'), inst: o.inst || st.inst, vol: -8, clips: partClips('keys') });
    return { tracks, bars: nb, seconds: nb * bar };
  },
};

// ---------------- the panel (Library → Backing band) ----------------
const BAND = { chords: '', style: 'rock', key: 'A', minor: true, repeats: 4, drums: true, bass: true, keys: true, inst: '' };
function dkBandPanel() {
  const w = dkEl('div', 'dk-band');
  const P = () => Studio.st && Studio.st.proj;
  if (!BAND.chords) BAND.chords = Band.suggest(BAND.key, BAND.minor, BAND.style);
  const ta = dkEl('textarea', 'dk-band-chords'); ta.rows = 2; ta.spellcheck = false; ta.value = BAND.chords;
  ta.placeholder = tr('Akordy, napríklad: Am F C G  alebo  | Am | F C | G7 | % |');
  ta.setAttribute('aria-label', tr('Akordy'));
  const msg = dkEl('p', 'dk-note dk-band-msg');
  const check = () => {
    try { const b = Band.parse(BAND.chords, (P() && P().beats) || 4); msg.textContent = tr('Taktov akordov: {n}. Celkom so záverom: {all} taktov.', { n: b.length, all: b.length * BAND.repeats + 1 }); msg.classList.remove('err'); return true; }
    catch (e) { msg.textContent = e.message; msg.classList.add('err'); return false; }
  };
  ta.addEventListener('input', () => { BAND.chords = ta.value; check(); });
  const styleSel = dkSelect({ label: tr('Štýl'), opts: Object.entries(BAND_STYLES).map(([k, s]) => [k, tr(s.n)]), get: () => BAND.style, set: (v) => { BAND.style = v; BAND.inst = ''; dkBandSync(); } });
  const keySel = dkSelect({ label: tr('Tónina'), opts: BAND_NAMES.map((n) => [n, n]), get: () => BAND.key, set: (v) => { BAND.key = v; } });
  const modeSel = dkSelect({ label: tr('Mód'), opts: [['0', tr('Dur')], ['1', tr('Mol')]], get: () => (BAND.minor ? '1' : '0'), set: (v) => { BAND.minor = v === '1'; } });
  const sug = dkBtn(tr('Navrhnúť akordy'), () => { BAND.chords = ta.value = Band.suggest(BAND.key, BAND.minor, BAND.style); check(); }, '', tr('Typický sled akordov pre tento štýl v zvolenej tónine'));
  const rep = dkEl('label', 'dk-sel dk-band-rep');
  rep.innerHTML = `<span class="dk-l">${stEsc(tr('Opakovať'))}</span><input type="number" min="1" max="32" step="1">`;
  const ri = rep.querySelector('input'); ri.value = BAND.repeats;
  ri.addEventListener('change', () => { BAND.repeats = Math.max(1, Math.min(32, Math.round(+ri.value) || 1)); ri.value = BAND.repeats; check(); });
  const box = (k, label) => { const l = dkEl('label', 'dk-band-part'); l.innerHTML = `<input type="checkbox"> <span>${stEsc(tr(label))}</span>`; const c = l.querySelector('input'); c.checked = BAND[k]; c.addEventListener('change', () => { BAND[k] = c.checked; }); return l; };
  const instSel = dkSelect({ label: tr('Zvuk kláves'), opts: DK_INST.filter(([k]) => k !== 'synbass' && k !== 'bass').map(([k, n]) => [k, tr(n)]), get: () => BAND.inst || (BAND_STYLES[BAND.style] || BAND_STYLES.rock).inst, set: (v) => { BAND.inst = v; } });
  const go = dkBtn(tr('Vytvoriť kapelu'), () => dkBandMake(), 'on', tr('Pridá stopy bicích, basy a kláves od miesta prehrávania'));
  go.classList.add('dk-band-go');
  const row1 = dkEl('div', 'dk-band-row'); row1.append(styleSel, keySel, modeSel, sug);
  const row2 = dkEl('div', 'dk-band-row'); row2.append(rep, box('drums', 'Bicie'), box('bass', 'Basa'), box('keys', 'Klávesy'), instSel, go);
  w.append(row1, ta, msg, row2, dkNote(tr('Všetko je syntetizované priamo vo Vitriu. Kapela pribudne ako bežné stopy – rytmy aj noty potom upravíš ako hocičo iné. Tempo a takt sú z projektu.')));
  check();
  return w;
}
function dkBandSync() { Dock.ctls.forEach((c) => c.upd && c.upd()); }
async function dkBandMake() {
  const p = Studio.st && Studio.st.proj;
  if (!p) return;
  let r;
  try {
    r = Band.make({ chords: BAND.chords, style: BAND.style, beats: p.beats, bpm: p.bpm, repeats: BAND.repeats, start: Math.max(0, p.cursor || 0), parts: { drums: BAND.drums, bass: BAND.bass, keys: BAND.keys }, inst: BAND.inst });
  } catch (e) { stMsg(e.message, true); return; }
  if (!r.tracks.length) { stMsg('Zaškrtni aspoň jeden nástroj.', true); return; }
  const res = await stCmd('band', { tracks: r.tracks });
  if (res) stMsg(tr('Kapela je pripravená: {n} stopy, {bars} taktov. Späť (Ctrl+Z) ju celú zruší.', { n: r.tracks.length, bars: r.bars }));
}
