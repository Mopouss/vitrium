// ---------------- Jam: a loop to play along with, made on the spot ----------------
// The "Jam" chip on the player's waveform opens a card: style (rock, blues, metal, funk, pop, calm, drone), key, major /
// minor, tempo. Hrať makes a loop of 8+ bars – chords from the style's typical progressions, drums, bass and keys, all
// synthesized here (no samples) – and loads it into the practice player as a song that loops, with its chords known,
// so the chord display, the fretboard ("Podľa skladby"), the speed trainer and the speed / key buttons all work on it.
// "Iný nápad" = another progression and groove of the same style (a new seed), "Prekvap ma" = random style and key,
// "Do Štúdia" fills the studio's backing band with the same chords. The loop is seamless: what rings past the end is
// added to the start. jamMake(opts) is pure (no DOM): { L, R, rate, chords: [{ t0, t1, root, minor, q, name }], scale,
// key, bars, bpm, style }. Spliced at //@JAM@ (shares app.js scope: PLY, plLoadPcm, FB, fbShow, CH_NAMES, Band…).
const JAM_Q = { '': [0, 4, 7], m: [0, 3, 7], 5: [0, 7, 12], 7: [0, 4, 7, 10], m7: [0, 3, 7, 10], maj7: [0, 4, 7, 11], sus2: [0, 2, 7], add9: [0, 4, 7, 14], madd9: [0, 3, 7, 14] };
// progressions: one token per bar, "deg:quality" (deg = semitones above the key note), "a+b" = two chords in a bar
const JAM_STYLES = {
  rock: { n: 'Rock', bpm: [96, 132], drums: 'rock', bass: 'eighth', keys: 'organ', fill: true,
    maj: ['0 7 9:m 5', '0 5 7 5', '0 10 5 0', '9:m 5 0 7', '0 0 5 7', '0 5 0 7'],
    min: ['0:m 8 3 10', '0:m 10 8 10', '0:m 5:m 10 0:m', '0:m 8 10 0:m', '0:m 3 10 5'],
    scale: { maj: 'pentM', min: 'pentm' } },
  blues: { n: 'Blues', bpm: [68, 108], drums: 'shuffle', bass: 'walk', keys: 'comp', swing: true, fill: true,
    maj: ['0:7 5:7 0:7 0:7 5:7 5:7 0:7 0:7 7:7 5:7 0:7 7:7', '0:7 0:7 0:7 0:7 5:7 5:7 0:7 0:7 7:7 5:7 0:7 7:7'],
    min: ['0:m7 5:m7 0:m7 0:m7 5:m7 5:m7 0:m7 0:m7 8:7 7:7 0:m7 7:7', '0:m7 0:m7 0:m7 0:m7 5:m7 5:m7 0:m7 0:m7 8:7 7:7 0:m7 0:m7'],
    scale: { maj: 'blues', min: 'blues' } },
  metal: { n: 'Metal', bpm: [100, 176], drums: 'metal', bass: 'eighth8', keys: 'darkpad', fill: true,
    maj: ['0:5 10:5 5:5 0:5', '0:5 0:5 10:5 5:5', '0:5 3:5 5:5 0:5'],
    min: ['0:5 8:5 10:5 0:5', '0:5 1:5 0:5 10:5', '0:5 0:5 8:5 10:5', '0:5 3:5 8:5 7:5', '0:5 10:5 8:5 7:5'],
    scale: { maj: 'mixo', min: 'minor' } },
  funk: { n: 'Funk', bpm: [90, 116], drums: 'funk', bass: 'funk', keys: 'stabs', fill: true,
    maj: ['0:7 0:7 5:7 0:7', '0:7 5:7 0:7 5:7', '0:7 0:7 10 5'],
    min: ['0:m7 0:m7 5:7 0:m7', '0:m7 5:7 0:m7 5:7', '0:m7 0:m7 0:m7 10:7', '0:m7 3 5:m7 0:m7'],
    scale: { maj: 'mixo', min: 'dorian' } },
  pop: { n: 'Pop', bpm: [84, 124], drums: 'pop', bass: 'pop', keys: 'piano', fill: true,
    maj: ['0 7 9:m 5', '5 0 7 9:m', '0 9:m 5 7', '0:add9 5:add9 9:m 7', '0 4:m 5 7'],
    min: ['0:m 8 3 10', '0:m 3 10 5:m', '0:m 10 8 7', '0:madd9 8 3 10'],
    scale: { maj: 'pentM', min: 'pentm' } },
  calm: { n: 'Pokojné', bpm: [64, 88], drums: 'soft', bass: 'whole', keys: 'padarp',
    maj: ['0:maj7 5:maj7', '0:maj7 9:m7 5:maj7 7:sus2', '0:maj7 4:m7 5:maj7 5:maj7', '5:maj7 7 4:m7 9:m7'],
    min: ['0:m7 5:m7', '0:m7 8:maj7 3:maj7 10', '0:m7 0:m7 8:maj7 10', '0:m7 3:maj7 5:m7 10:sus2'],
    scale: { maj: 'major', min: 'dorian' } },
  drone: { n: 'Drone (jeden akord)', bpm: [60, 90], drums: '', bass: 'drone', keys: 'drone',
    maj: ['0:5 0:5 0:5 0:5'], min: ['0:5 0:5 0:5 0:5'],
    scale: { maj: 'major', min: 'minor' }, modes: { maj: ['major', 'mixo', 'pentM'], min: ['minor', 'dorian', 'phryg', 'harm', 'pentm'] } },
};
const JAM_SCALES = { pentm: [0, 3, 5, 7, 10], pentM: [0, 2, 4, 7, 9], blues: [0, 3, 5, 6, 7, 10], minor: [0, 2, 3, 5, 7, 8, 10], major: [0, 2, 4, 5, 7, 9, 11],
  dorian: [0, 2, 3, 5, 7, 9, 10], mixo: [0, 2, 4, 5, 7, 9, 10], phryg: [0, 1, 3, 5, 7, 8, 10], harm: [0, 2, 3, 5, 7, 8, 11] };
// drums: digits = velocity (0 none … 9 full) per 16th (12 per bar for the shuffle); a few grooves per style
const JAM_DRUMS = {
  rock: [{ k: '9000000090900000', s: '0000900000009000', h: '6060606060606060' }, { k: '9000007090000000', s: '0000900000009000', h: '6060606060606060' }, { k: '9000000090000070', s: '0000900000009000', h: '6363636363636363' }],
  metal: [{ k: '9999999999999999', s: '0000900000009000', h: '7000700070007000' }, { k: '9090909090909090', s: '0000000090000000', h: '7000700070007000' }, { k: '9909990999099909', s: '0000900000009000', h: '7070707070707070' }],
  funk: [{ k: '9000005000700000', s: '0000903003009030', h: '7373737373737373' }, { k: '9000700000907000', s: '0000900300009003', h: '7373737373737373' }],
  pop: [{ k: '9000000090000000', s: '0000900000009000', h: '5050505050505050' }, { k: '9000000090500000', s: '0000900000009000', h: '5353535353535353' }],
  soft: [{ k: '6000000000000000', r: '0000400000004000', h: '3030303030303030' }, { k: '6000000050000000', r: '0000000000004000', h: '2020202020202020' }],
  shuffle: [{ k: '900000700000', s: '000900000900', h: '905905905905' }, { k: '900700900700', s: '000900000900', h: '905905905905' }],
};
// bass: one char per 16th (12 per bar in the shuffle): R root, O octave, F fifth, 3 third, 6 sixth, 7 seventh, A step
// into the next chord, . rest, - hold the note before
const JAM_BASS = {
  eighth: ['R-R-R-R-R-R-R-A-', 'R-R-R-R-F-F-R-A-', 'R-R-R-O-R-R-F-A-'], eighth8: ['R.R.R.R.R.R.R.R.', 'RRR.RRR.RRR.R.R.'],
  funk: ['R..O..R...7.F.O.', 'R.....RO..R.7.F.', 'R..R..O...R..7.A'], pop: ['R-------R-----A-', 'R-----R-F-------', 'R---R---F---O---'],
  whole: ['R---------------', 'R-------F-------'], drone: ['R---------------'], walk: ['R.3F.67.6F.3', 'R.RF.F6.67.A'],
};
// keys: X = the chord (held over -), per 16th (12 in the shuffle)
const JAM_KEYS = {
  organ: ['X---------------', 'X-------X-------', 'X-----X-------X-'], comp: ['...X-....X-.', '...X-..X-.X-'], stabs: ['......X...X..X..', '..X...X..X....X.', '......X..X.X....'],
  piano: ['X---X---X---X---', 'X-----X-----X---', 'X---X---X-X-X---'], darkpad: ['X---------------'], padarp: ['X---------------'], drone: ['X---------------'],
};
const JAM_SOUND = { organ: ['organ'], comp: ['organ'], stabs: ['ep'], piano: ['ep', 'pad'], darkpad: ['pad'], padarp: ['pad', 'arp'], drone: ['pad', 'arpScale'] };
const jamRng = (seed) => () => { seed |= 0; seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const jamPick = (rnd, a) => a[Math.floor(rnd() * a.length) % a.length];
function jamProg(str, key) { // -> bars of [{ root, q }]
  return str.split(' ').map((bar) => bar.split('+').map((t) => { const [d, q = ''] = t.split(':'); return { root: (key + +d) % 12, q }; }));
}
// note names as the key writes them: flats in F, Bb, Eb, Ab, Db major and D, G, C, F, Bb, Eb minor, sharps elsewhere
// (so Bb minor has Gb, not F#); also used by the fretboard
function keySpell(root, minor) {
  const flat = minor ? [2, 7, 0, 5, 10, 3].includes(root) : [5, 10, 3, 8, 1].includes(root);
  return flat ? ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'] : ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
}
const KEY_OPTS = ['C', 'C# / Db', 'D', 'D# / Eb', 'E', 'F', 'F# / Gb', 'G', 'G# / Ab', 'A', 'A# / Bb', 'B']; // key pickers (Jam, fretboard): both names where both are used
let jamNames = CH_NAMES; // set per loop by jamMake
const jamChordName = (c) => jamNames[c.root] + c.q;
const jamMinorQ = (q) => q === 'm' || q === 'm7' || q === 'madd9';
const jamShowQ = (q) => (q === 'm' ? '' : q === 'm7' ? '7' : q === 'madd9' ? 'add9' : q); // what follows chName's "m"

// --- the synthesizer: everything is written into ring buffers (index mod N), so tails wrap around to the start ---
function jamSynth(N, fs, rnd) {
  const L = new Float32Array(N), R = new Float32Array(N), KL = new Float32Array(N), KR = new Float32Array(N);
  const noise = new Float32Array(fs); for (let i = 0; i < fs; i++) noise[i] = rnd() * 2 - 1;
  const biq = (type, f, q) => { // RBJ biquad coefficients
    const w = 2 * Math.PI * Math.min(f, fs * 0.45) / fs, al = Math.sin(w) / (2 * q), c = Math.cos(w), a0 = 1 + al;
    if (type === 'lp') return [(1 - c) / 2 / a0, (1 - c) / a0, (1 - c) / 2 / a0, -2 * c / a0, (1 - al) / a0];
    if (type === 'hp') return [(1 + c) / 2 / a0, -(1 + c) / a0, (1 + c) / 2 / a0, -2 * c / a0, (1 - al) / a0];
    return [al / a0, 0, -al / a0, -2 * c / a0, (1 - al) / a0]; // band-pass
  };
  const filt = (k0) => { let x1 = 0, x2 = 0, y1 = 0, y2 = 0; const f = (x) => { const k = f.k, y = k[0] * x + k[1] * x1 + k[2] * x2 - k[3] * y1 - k[4] * y2; x2 = x1; x1 = x; y2 = y1; y1 = y; return y; }; f.k = k0; return f; }; // f.k can change while it runs
  const add = (buf, start, i, v) => { buf[(((start + i) % N) + N) % N] += v; }; // a hit a little before 0 rings at the loop's end
  const nz = (j) => noise[((j % fs) + fs) % fs]; // the noise table, also for a hit a little before 0 (a negative index read NaN: silence)
  const S = (t) => Math.round(t * fs);
  const blep = (t, dt) => { if (t < dt) { t /= dt; return t + t - t * t - 1; } if (t > 1 - dt) { t = (t - 1) / dt; return t * t + t + t + 1; } return 0; };
  const tables = {}; // one cycle of the organ / e-piano tones
  const table = (name, harm) => {
    if (tables[name]) return tables[name];
    const T = new Float32Array(2049); let m = 0;
    for (let i = 0; i <= 2048; i++) { let v = 0; harm.forEach(([h, a]) => { v += a * Math.sin(2 * Math.PI * h * i / 2048); }); T[i] = v; m = Math.max(m, Math.abs(v)); }
    for (let i = 0; i <= 2048; i++) T[i] /= m;
    return (tables[name] = T);
  };
  const look = (T, ph) => { const x = ph * 2048, i = x | 0, f = x - i; return T[i] + (T[i + 1] - T[i]) * f; };
  const hz = (m) => 440 * Math.pow(2, (m - 69) / 12);
  return {
    L, R, KL, KR,
    kick(t, v) {
      const s0 = S(t), n = S(0.45); let ph = 0;
      for (let i = 0; i < n; i++) { const u = i / fs, f = 46 + 95 * Math.exp(-u * 30); ph += f / fs; const x = (Math.sin(2 * Math.PI * ph) * Math.exp(-u * 7) * Math.min(1, u / 0.002) + noise[i % fs] * Math.exp(-u * 500) * 0.25) * v * 0.95; add(L, s0, i, x); add(R, s0, i, x); }
    },
    snare(t, v) {
      const s0 = S(t), n = S(0.28), bp = filt(biq('bp', 1900, 0.7)), o = (s0 * 7) % fs;
      for (let i = 0; i < n; i++) { const u = i / fs, x = (Math.sin(2 * Math.PI * 186 * u) * Math.exp(-u * 24) * 0.5 + bp(nz(o + i)) * Math.exp(-u * 15) * 1.6) * v * 0.6; add(L, s0, i, x * 0.95); add(R, s0, i, x); }
    },
    rim(t, v) {
      const s0 = S(t), n = S(0.05), bp = filt(biq('bp', 2600, 3));
      for (let i = 0; i < n; i++) { const u = i / fs, x = bp(nz(s0 + i)) * Math.exp(-u * 90) * v * 1.4; add(L, s0, i, x); add(R, s0, i, x); }
    },
    hat(t, v, open) {
      const s0 = S(t), n = S(open ? 1.4 : 0.07), hp = filt(biq('hp', open ? 5200 : 7500, 0.7)), o = (s0 * 13) % fs;
      for (let i = 0; i < n; i++) { const u = i / fs, x = hp(nz(o + i)) * Math.exp(-u * (open ? 2.6 : 65)) * v * (open ? 0.28 : 0.34); add(L, s0, i, x * 0.8); add(R, s0, i, x); }
    },
    bass(t, dur, m, v) {
      const s0 = S(t), on = S(dur), n = on + S(0.05), f = hz(m), dt = f / fs, lp = filt(biq('lp', 1180, 0.9)); let ph = 0, sub = 0;
      for (let i = 0; i < n; i++) {
        if (!(i & 31)) lp.k = biq('lp', 230 + 950 * Math.exp(-i / fs * 11), 0.9); // the tone closes as the note rings
        ph += dt; if (ph >= 1) ph -= 1; sub += dt; if (sub >= 1) sub -= 1;
        const saw = 2 * ph - 1 - blep(ph, dt);
        const env = Math.min(1, i / (0.004 * fs)) * (i < on ? 1 : Math.max(0, 1 - (i - on) / (0.05 * fs)));
        const x = (lp(saw) * 0.55 + Math.sin(2 * Math.PI * sub) * 0.6) * env * v * 0.55;
        add(L, s0, i, x); add(R, s0, i, x);
      }
    },
    keys(sound, t, dur, notes, v) { // a chord on the keys bus (it gets the reverb)
      const s0 = S(t), on = S(dur), g = v / Math.sqrt(notes.length);
      notes.forEach((m, ni) => {
        const f = hz(m), pan = notes.length > 1 ? (ni / (notes.length - 1)) * 0.6 - 0.3 : 0, gl = Math.cos((pan + 0.5) * Math.PI / 2) * 1.41, gr = Math.sin((pan + 0.5) * Math.PI / 2) * 1.41;
        if (sound === 'organ') {
          const T = table('organ', [[0.5, 0.5], [1, 1], [2, 0.65], [3, 0.3], [4, 0.2], [6, 0.08]]), n = on + S(0.07); let ph = rnd();
          for (let i = 0; i < n; i++) { ph += f * (1 + 0.0025 * Math.sin(2 * Math.PI * 5.8 * i / fs)) / fs; ph -= ph | 0; const env = Math.min(1, i / (0.012 * fs)) * (i < on ? 1 : Math.max(0, 1 - (i - on) / (0.07 * fs))); const x = look(T, ph) * env * g * 0.3; add(KL, s0, i, x * gl); add(KR, s0, i, x * gr); }
        } else if (sound === 'ep') {
          const T = table('ep', [[1, 1], [2, 0.35], [3, 0.12], [7, 0.06]]), n = on + S(0.25); let ph = rnd();
          for (let i = 0; i < n; i++) { const u = i / fs; ph += f / fs; ph -= ph | 0; const bright = Math.exp(-u * 6), env = Math.min(1, i / (0.003 * fs)) * Math.exp(-u * 1.6) * (i < on ? 1 : Math.max(0, 1 - (i - on) / (0.25 * fs))); const x = (look(T, ph) * bright + Math.sin(2 * Math.PI * ph) * (1 - bright)) * env * g * 0.42; add(KL, s0, i, x * gl); add(KR, s0, i, x * gr); }
        } else { // pad: two detuned saws, soft attack, a low-pass
          const n = on + S(0.7), d1 = f * 1.004 / fs, d2 = f * 0.996 / fs, l1 = filt(biq('lp', Math.min(2400, f * 5), 0.6)), l2 = filt(biq('lp', Math.min(2400, f * 5), 0.6)); let p1 = rnd(), p2 = rnd();
          for (let i = 0; i < n; i++) { p1 += d1; p1 -= p1 | 0; p2 += d2; p2 -= p2 | 0; const env = Math.min(1, i / (0.35 * fs)) * (i < on ? 1 : Math.max(0, 1 - (i - on) / (0.7 * fs))); add(KL, s0, i, l1(2 * p1 - 1 - blep(p1, d1)) * env * g * 0.22); add(KR, s0, i, l2(2 * p2 - 1 - blep(p2, d2)) * env * g * 0.22); }
        }
      });
    },
    reverb(wet) { // the keys bus through a small room, run twice so the loop's start already has the tail of its end
      const sc = fs / 44100, mk = (d) => ({ b: new Float32Array(Math.round(d * sc)), i: 0, z: 0 }), CL = [1116, 1188, 1277, 1356].map(mk), CR = [1139, 1211, 1300, 1379].map(mk), AL = [556, 441].map(mk), AR = [579, 464].map(mk);
      const comb = (c, x) => { const y = c.b[c.i]; c.z = y * 0.75 + c.z * 0.25; c.b[c.i] = x + c.z * 0.8; c.i = (c.i + 1) % c.b.length; return y; };
      const ap = (a, x) => { const y = a.b[a.i]; a.b[a.i] = x + y * 0.5; a.i = (a.i + 1) % a.b.length; return y - x; };
      for (let pass = 0; pass < 2; pass++) for (let i = 0; i < N; i++) {
        const x = (KL[i] + KR[i]) * 0.07; let yl = 0, yr = 0;
        for (const c of CL) yl += comb(c, x); for (const c of CR) yr += comb(c, x);
        for (const a of AL) yl = ap(a, yl); for (const a of AR) yr = ap(a, yr);
        if (pass) { L[i] += KL[i] + yl * wet; R[i] += KR[i] + yr * wet; }
      }
    },
  };
}

function jamVoice(c, prev) { // chord tones around middle C, close to the chord before
  const ivs = JAM_Q[c.q] || JAM_Q[''];
  let pick = null, cost = 1e9;
  for (let base = 48; base < 60; base++) {
    if ((base - c.root + 1200) % 12) continue;
    for (let inv = 0; inv < ivs.length; inv++) {
      const v = ivs.map((iv, i) => base + iv + (i < inv ? 12 : 0)).sort((a, b) => a - b);
      const mid = v.reduce((a, b) => a + b, 0) / v.length;
      const k = prev ? Math.abs(mid - prev) : Math.abs(mid - 60);
      if (mid >= 52 && mid <= 68 && k < cost) { cost = k; pick = v; }
    }
  }
  return pick || ivs.map((iv) => 52 + ((c.root + iv) % 12));
}

function jamMake(o) {
  const st = JAM_STYLES[o.style] || JAM_STYLES.rock, rnd = jamRng(o.seed | 0), fs = o.rate || 48000;
  const minor = !!o.minor, key = ((o.key | 0) % 12 + 12) % 12, bpm = Math.max(50, Math.min(220, o.bpm || 100));
  jamNames = keySpell(key, minor);
  const prog = jamProg(jamPick(rnd, minor ? st.min : st.maj), key);
  const scale = st.modes ? jamPick(rnd, st.modes[minor ? 'min' : 'maj']) : st.scale[minor ? 'min' : 'maj'];
  const reps = prog.length >= 8 ? 1 : Math.ceil(8 / prog.length), bars = [];
  for (let r = 0; r < reps; r++) bars.push(...prog);
  const steps = st.swing ? 12 : 16, beat = 60 / bpm, bar = 4 * beat, step = bar / steps, N = Math.round(bars.length * bar * fs);
  const sy = jamSynth(N, fs, rnd), drums = st.drums && jamPick(rnd, JAM_DRUMS[st.drums]), bassP = jamPick(rnd, JAM_BASS[st.bass]), keysP = jamPick(rnd, JAM_KEYS[st.keys]);
  const sounds = JAM_SOUND[st.keys], vel = (ch) => (ch === '0' || ch === undefined ? 0 : (+ch) / 9);
  const chords = [], flat = [];
  bars.forEach((b, bi) => b.forEach((c, ci) => { const t0 = bi * bar + ci * bar / b.length; flat.push({ ...c, t0, t1: t0 + bar / b.length, bar: bi }); }));
  flat.forEach((c) => chords.push({ t0: c.t0, t1: c.t1, root: c.root, minor: jamMinorQ(c.q), q: jamShowQ(c.q), name: jamChordName(c) })); // name = spelled in the key
  const chordAt = (t) => { let j = 0; while (j + 1 < flat.length && flat[j + 1].t0 <= t + 1e-6) j++; return j; };
  const span = (pat, i) => { let k = 1; while (pat[i + k] === '-') k++; return k; };
  let prevMid = 0;
  const voices = flat.map((c) => { const v = jamVoice(c, prevMid); prevMid = v.reduce((a, b) => a + b, 0) / v.length; return v; });
  const human = () => (rnd() - 0.5) * 0.008; // a few ms off the grid
  for (let bi = 0; bi < bars.length; bi++) {
    const last = bi === bars.length - 1;
    for (let i = 0; i < steps; i++) {
      const t = bi * bar + i * step, ci = chordAt(t), c = flat[ci], nx = flat[(ci + 1) % flat.length];
      if (drums) {
        const fill = st.fill && last && i >= steps * 0.75;
        if (fill) { const k = (i - steps * 0.75) / (steps * 0.25); sy.snare(t + human(), 0.45 + 0.5 * k); if (i === steps - 1) sy.kick(t, 0.8); }
        else {
          if (vel(drums.k[i])) sy.kick(t + human(), vel(drums.k[i]));
          if (drums.s && vel(drums.s[i])) sy.snare(t + human(), vel(drums.s[i]));
          if (drums.r && vel(drums.r[i])) sy.rim(t + human(), vel(drums.r[i]));
          if (vel(drums.h[i])) sy.hat(t + human(), vel(drums.h[i]), false);
        }
        if (bi === 0 && i === 0 && st.drums !== 'soft') sy.hat(0, 0.7, true); // a crash as the loop starts again
      }
      const b = bassP[i];
      if (b && '.-'.indexOf(b) < 0) {
        const ivs = JAM_Q[c.q] || JAM_Q[''], third = ivs[1] === 2 ? 4 : ivs[1], sev = ivs[3] && ivs[3] < 12 ? ivs[3] : 10;
        const off = { R: 0, O: 12, F: 7, 3: third, 6: 9, 7: sev }[b];
        let root = 28 + ((c.root - 4 + 12) % 12), m = root + (off || 0);
        if (b === 'A') m = 28 + ((nx.root - 4 + 12) % 12) + (nx.root === c.root ? 7 : -1);
        sy.bass(t, span(bassP, i) * step * 0.92, m, 0.95);
      }
      const k = keysP[i];
      if (k === 'X') {
        const dur = span(keysP, i) * step * (st.keys === 'stabs' || st.keys === 'comp' ? 0.6 : 0.97), notes = voices[ci];
        sounds.forEach((snd) => {
          if (snd === 'organ') sy.keys('organ', t, dur, [notes[0] - 12, ...notes], 0.9);
          else if (snd === 'ep') sy.keys('ep', t + human(), dur, notes, 0.9);
          else if (snd === 'pad' && Math.abs(t - c.t0) < step / 2) sy.keys('pad', t, (c.t1 - c.t0) * 0.97, st.keys === 'darkpad' || st.keys === 'drone' ? [notes[0] - 12, notes[0] - 5, notes[0]] : notes, sounds.length > 1 && sounds[0] === 'ep' ? 0.5 : 0.8); // once per chord
        });
      }
      if (i % (steps / 8) === 0 && (sounds.includes('arp') || sounds.includes('arpScale'))) { // eighth notes on the e-piano, a bar of thought
        const e = i / (steps / 8);
        if (sounds.includes('arp')) { const v = voices[ci], seq = [0, 1, 2, v.length - 1, 2, 1, 0, 1]; sy.keys('ep', t, step * 3, [v[seq[e] % v.length] + 12], 0.45); }
        else if (rnd() < 0.55) { const sc = JAM_SCALES[scale], deg = sc[Math.floor(rnd() * sc.length)], m = 64 + ((key + deg - 4 + 12) % 12) + (rnd() < 0.3 ? 12 : 0); sy.keys('ep', t, step * 4, [m], 0.45); }
      }
    }
  }
  sy.reverb(st.keys === 'padarp' || st.keys === 'drone' ? 0.55 : 0.32);
  let ss = 0; for (let i = 0; i < N; i++) ss += sy.L[i] * sy.L[i] + sy.R[i] * sy.R[i];
  const g = 0.12 / Math.max(1e-6, Math.sqrt(ss / (2 * N)));
  for (let i = 0; i < N; i++) { const l = sy.L[i] * g, r = sy.R[i] * g; sy.L[i] = Math.abs(l) > 0.8 ? Math.sign(l) * (0.8 + 0.2 * Math.tanh((Math.abs(l) - 0.8) / 0.2)) : l; sy.R[i] = Math.abs(r) > 0.8 ? Math.sign(r) * (0.8 + 0.2 * Math.tanh((Math.abs(r) - 0.8) / 0.2)) : r; }
  return { L: sy.L, R: sy.R, rate: fs, chords, scale, key, minor, bars: bars.length, bpm, style: o.style, prog: prog.map((b) => b.map(jamChordName).join(' ')) };
}

// --- the Jam card ---
const K_JAM = 'gitamp.jam.v1';
const JAM_BAND = { rock: 'rock', blues: 'blues', metal: 'metal', funk: 'funk', pop: 'pop', calm: 'ballad', drone: 'ballad' };
const JAM_SC_NAMES = { pentm: 'Molová pentatonika', pentM: 'Durová pentatonika', blues: 'Blues', minor: 'Molová (aiolská)', major: 'Durová (iónska)', dorian: 'Dórska', mixo: 'Mixolýdická', phryg: 'Frýgická', harm: 'Harmonická mol' };
const JAM = { style: 'rock', key: 9, minor: true, bpm: 0, fb: true, seed: 1, last: null, busy: false, again: null, t: 0 };
const jamDefBpm = (s) => { const r = (JAM_STYLES[s] || JAM_STYLES.rock).bpm; return Math.round((r[0] + r[1]) / 2 / 5) * 5; };
try {
  const o = JSON.parse(LS.get(K_JAM) || '{}');
  if (JAM_STYLES[o.style]) JAM.style = o.style;
  if (o.key >= 0 && o.key < 12) JAM.key = o.key | 0;
  if (typeof o.minor === 'boolean') JAM.minor = o.minor;
  if (o.bpm >= 50 && o.bpm <= 220) JAM.bpm = o.bpm | 0;
  if (typeof o.fb === 'boolean') JAM.fb = o.fb;
} catch (e) { /* defaults */ }
if (!JAM.bpm) JAM.bpm = jamDefBpm(JAM.style);
const jamSave = () => LS.set(K_JAM, JSON.stringify({ style: JAM.style, key: JAM.key, minor: JAM.minor, bpm: JAM.bpm, fb: JAM.fb }));
const jamLoaded = () => !!(PLY.ch && PLY.ch.jam);
const jamStudio = () => { const v = $('#views'); return !!(v && !v.hidden && typeof stShowView === 'function' && typeof dkOpen === 'function' && typeof BAND === 'object'); };
function jamStatus(t) {
  const s = $('#jamStatus'); if (!s) return;
  if (t) s.textContent = t;
  else if (jamLoaded() && JAM.last) s.textContent = tr('Akordy: {c} · stupnica: {s}', { c: JAM.last.prog.join(' | '), s: tr(JAM_SC_NAMES[JAM.last.scale]) });
  else s.textContent = tr('Vyber štýl a tóninu a daj Hrať – Vitrium zahrá slučku a ty do nej hráš.');
  const go = $('#jamGo'); if (go) { const on = jamLoaded() && PLY.play; go.textContent = tr(on ? 'Stop' : 'Hrať'); go.classList.toggle('on', on); }
  const st = $('#jamStudio'); if (st) st.hidden = !jamStudio() || !jamLoaded();
  const chip = $('#plJam'); if (chip) chip.classList.toggle('on', jamLoaded());
  // where the sound goes: no sound is most often the wrong output (a monitor without speakers…)
  const out = $('#jamOut');
  if (out) {
    const info = LIVE && running && Live.info;
    out.hidden = !info;
    if (info) out.textContent = tr('Zvuk ide do: {dev} – ak nič nepočuješ, vyber v Nastaveniach iný výstup.', { dev: tr(info.outName) })
      + (outIsScreen(info.outName) ? ' ' + tr('Je to monitor (HDMI) – ten často nemá reproduktory.') : '');
    out.classList.toggle('warn', !!info && outIsScreen(info.outName));
  }
}
async function jamGo(newSeed, play = true) { // play = start it (a change while paused keeps it paused)
  if (JAM.busy) { JAM.again = { newSeed: JAM.again && JAM.again.newSeed || newSeed, play }; return; } // after this one is done
  if (newSeed) JAM.seed = (Math.random() * 1e9) | 0;
  JAM.busy = true; jamStatus(tr('Pripravujem slučku…'));
  await new Promise((r) => setTimeout(r, 30)); // let the card show it before the work
  try {
    const r = jamMake({ style: JAM.style, key: JAM.key, minor: JAM.minor, bpm: JAM.bpm, seed: JAM.seed, rate: plRate() });
    JAM.last = r;
    const st = JAM_STYLES[JAM.style];
    const name = tr('Jam · {st} · {k} {m} · {bpm} BPM', { st: tr(st.n), k: keySpell(JAM.key, JAM.minor)[JAM.key], m: tr(JAM.minor ? 'mol' : 'dur'), bpm: JAM.bpm });
    await plLoadPcm(name, r.L, r.R, r.rate, { jam: true, tuning: 0, key: { root: JAM.key, minor: JAM.minor }, segs: r.chords });
    if (PLY.pitch) { PLY.pitch = 0; plSend({ pitch: 0 }); }
    if (PLY.speed !== 1 && !TRN.on) trnSpeed(100);
    PLY.chOn = true; plSave();
    plSetLoop(true, 0, PLY.len);
    if (play && !running) await jamPower(); // Hrať with the sound off: switch it on first
    if (running && play) plPlay(true);
    if (JAM.fb) { FB.root = JAM.key; FB.scale = r.scale; fbSave(); if (FB.open) { fbSync(); fbDraw(); } else fbShow(true); }
    JAM.busy = false;
    jamStatus(running ? '' : tr('Slučka je pripravená – zapni zvuk (Zapnúť) a daj Hrať.'));
  } catch (e) { JAM.busy = false; jamStatus(tr('Slučku sa nepodarilo pripraviť ({err}).', { err: e.message })); }
  if (JAM.again) { const a = JAM.again; JAM.again = null; jamGo(a.newSeed, a.play); }
}
async function jamPower() { // the sound is off: press Zapnúť and wait for it (a device problem shows its own message)
  const pw = $('#powerBtn'); if (!pw || running) return;
  jamStatus(tr('Zapínam zvuk…')); pw.click();
  for (let i = 0; i < 100 && !running; i++) await new Promise((r) => setTimeout(r, 100));
}
function jamSoon() { // a change while the Jam plays: the same idea in the new key / style / tempo
  jamSave();
  if (!jamLoaded()) { jamStatus(); return; }
  const play = PLY.play;
  clearTimeout(JAM.t); JAM.t = setTimeout(() => jamGo(false, play), 300);
}
function jamToStudio() {
  if (!JAM.last || !jamStudio()) return;
  BAND.chords = JAM.last.prog.join(' | '); BAND.style = JAM_BAND[JAM.style] || 'rock'; BAND.key = CH_NAMES[JAM.key]; BAND.minor = JAM.minor;
  jamShow(false);
  if (PLY.play) plPlay(false); // the band is going to play in the Studio – two loops at once would clash
  if (typeof fbShow === 'function' && FB.open) fbShow(false); // the fretboard would cover the tracks
  stShowView('studio'); dkOpen('lib', 'band');
  // an empty project takes the Jam's tempo; one with clips keeps its own (its takes are in that tempo)
  const P = Studio.st && Studio.st.proj, empty = P && !P.clips.length;
  if (empty && P.bpm !== JAM.bpm) stCmd('set', { bpm: JAM.bpm });
  if (typeof stMsg === 'function') stMsg(empty
    ? tr('Akordy z Jamu sú v Sprievodnej kapele – klikni na Vytvoriť kapelu. Tempo projektu je teraz {bpm} BPM ako v Jame.', { bpm: JAM.bpm })
    : tr('Akordy z Jamu sú v Sprievodnej kapele – klikni na Vytvoriť kapelu. Tempo je z projektu ({bpm} BPM v Jame).', { bpm: JAM.bpm }));
}
function jamSync() {
  const q = (id) => $('#' + id);
  if (!q('jamStyle')) return;
  q('jamStyle').value = JAM.style; q('jamKey').value = String(JAM.key); q('jamMode').value = JAM.minor ? 'min' : 'maj';
  q('jamBpm').textContent = JAM.bpm + ' BPM'; q('jamFb').checked = JAM.fb;
}
function jamShow(on) {
  const p = $('#jamPop'); if (!p) return;
  on = on === undefined ? p.hidden : !!on;
  if (on && !PLY.open) plShow(true); // from the header: open the player first
  p.hidden = !on; $('#plJam').setAttribute('aria-expanded', String(on));
  const hb = $('#jamBtn'); if (hb) { hb.setAttribute('aria-expanded', String(on)); hb.classList.toggle('on', on); }
  if (on) {
    jamSync(); jamStatus(); popPlace(p, $('#plJam')); $('#jamGo').focus();
  }
}
function jamSetup() {
  // a Jam button in the header (always visible) + a small chip on the player's waveform
  const hb = el('button', 'small-btn jam-hbtn'); hb.id = 'jamBtn'; hb.type = 'button';
  hb.innerHTML = '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M17 3.5l3 3-3 3M4 11.5v-1a4 4 0 0 1 4-4h12M7 20.5l-3-3 3-3M20 12.5v1a4 4 0 0 1-4 4H4" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg><span>Jam</span>';
  hb.title = tr('Jam – Vitrium zahrá slučku v tónine a ty do nej hráš'); hb.setAttribute('aria-expanded', 'false'); hb.setAttribute('aria-controls', 'jamPop');
  hb.addEventListener('click', () => jamShow());
  $('#playerBtn').before(hb);
  const chip = el('button', 'pl-jam', 'Jam'); chip.id = 'plJam'; chip.type = 'button';
  chip.title = tr('Jam – Vitrium zahrá slučku v tónine a ty do nej hráš'); chip.setAttribute('aria-expanded', 'false'); chip.setAttribute('aria-controls', 'jamPop');
  chip.addEventListener('click', (e) => { e.stopPropagation(); jamShow(); });
  chip.addEventListener('pointerdown', (e) => e.stopPropagation());
  $('#plWave').parentElement.append(chip);
  const p = el('div', 'trpop jampop'); p.id = 'jamPop'; p.hidden = true; p.setAttribute('role', 'dialog'); p.setAttribute('aria-label', 'Jam');
  const head = el('div', 'tr-head'); head.append(el('b', null, 'Jam'));
  const x = el('button', 'pl-btn', '×'); x.type = 'button'; x.setAttribute('aria-label', tr('Zavrieť')); x.addEventListener('click', () => jamShow(false)); head.append(x);
  p.append(head, el('p', 'tr-desc', 'Vitrium hrá slučku a ty do nej hráš. Keď ťa niečo chytí, pošli si akordy do Štúdia.'));
  const rows = el('div', 'tr-rows');
  const row = (lab, ...kids) => { const r = el('label', 'jam-row'); r.append(el('span', 'tr-lbl', lab), ...kids); rows.append(r); return r; };
  const style = el('select'); style.id = 'jamStyle';
  Object.entries(JAM_STYLES).forEach(([id, s]) => { const o = el('option', null, s.n); o.value = id; style.append(o); });
  style.addEventListener('change', () => { JAM.style = style.value; JAM.bpm = jamDefBpm(JAM.style); jamSync(); jamSoon(); });
  row('Štýl', style);
  const key = el('select'); key.id = 'jamKey'; key.setAttribute('aria-label', tr('Tónina'));
  KEY_OPTS.forEach((n, i) => { const o = el('option', null, n); o.value = String(i); key.append(o); });
  const mode = el('select'); mode.id = 'jamMode'; mode.setAttribute('aria-label', tr('dur') + ' / ' + tr('mol'));
  [['maj', 'dur'], ['min', 'mol']].forEach(([v, n]) => { const o = el('option', null, n); o.value = v; mode.append(o); });
  key.addEventListener('change', () => { JAM.key = +key.value; jamSoon(); });
  mode.addEventListener('change', () => { JAM.minor = mode.value === 'min'; jamSoon(); });
  const kr = row('Tónina', key, mode); kr.classList.add('jam-key');
  const tempo = el('div', 'tr-row jam-tempo'), m = el('button', null, '−'), o = el('output'), pl = el('button', null, '+');
  m.type = pl.type = 'button'; o.id = 'jamBpm'; m.setAttribute('aria-label', 'Tempo −'); pl.setAttribute('aria-label', 'Tempo +');
  const bump = (d) => { JAM.bpm = Math.max(50, Math.min(220, JAM.bpm + d)); jamSync(); jamSoon(); };
  m.addEventListener('click', () => bump(-5)); pl.addEventListener('click', () => bump(5));
  tempo.append(el('span', 'tr-lbl', 'Tempo slučky'), m, o, pl); rows.append(tempo);
  const fbl = el('label', 'jam-check'), fb = el('input'); fb.type = 'checkbox'; fb.id = 'jamFb';
  fb.addEventListener('change', () => { JAM.fb = fb.checked; jamSave(); });
  fbl.append(fb, el('span', null, 'Ukázať stupnicu na hmatníku')); rows.append(fbl);
  const st = el('div', 'tr-status'); st.id = 'jamStatus'; st.setAttribute('aria-live', 'polite');
  const btns = el('div', 'jam-btns');
  const go = el('button', 'small-btn tr-go', 'Hrať'); go.id = 'jamGo'; go.type = 'button';
  go.addEventListener('click', async () => { if (jamLoaded() && PLY.play) { plPlay(false); jamStatus(); } else if (jamLoaded() && JAM.last) { await jamPower(); plPlay(true); jamStatus(); } else jamGo(false); });
  const idea = el('button', 'small-btn', 'Iný nápad'); idea.id = 'jamIdea'; idea.type = 'button'; idea.title = tr('Iný sled akordov a rytmus v tom istom štýle');
  idea.addEventListener('click', () => jamGo(true));
  const surp = el('button', 'small-btn', 'Prekvap ma'); surp.id = 'jamSurprise'; surp.type = 'button'; surp.title = tr('Náhodný štýl, tónina a tempo');
  surp.addEventListener('click', () => {
    const ids = Object.keys(JAM_STYLES); JAM.style = ids[Math.floor(Math.random() * ids.length)];
    JAM.key = Math.floor(Math.random() * 12); JAM.minor = Math.random() < 0.6;
    const r = JAM_STYLES[JAM.style].bpm; JAM.bpm = Math.round((r[0] + Math.random() * (r[1] - r[0])) / 5) * 5;
    jamSync(); jamSave(); jamGo(true);
  });
  btns.append(go, idea, surp);
  const stu = el('button', 'small-btn jam-studio', 'Do Štúdia'); stu.id = 'jamStudio'; stu.type = 'button'; stu.hidden = true; stu.title = tr('Akordy tejto slučky do Sprievodnej kapely v Štúdiu');
  stu.addEventListener('click', jamToStudio);
  const jo = el('div', 'jam-out'); jo.id = 'jamOut'; jo.hidden = true;
  p.append(rows, st, jo, btns, stu);
  document.body.append(p);
  p.addEventListener('keydown', (e) => { if (e.key === 'Escape') { jamShow(false); chip.focus(); } });
  addEventListener('resize', popPlaceAll);
  jamSync();
}
