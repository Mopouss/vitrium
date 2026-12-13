// ---------------- Jam: a loop to play along with, made on the spot ----------------
// The "Jam" chip on the player's waveform opens a card: style (rock, classic rock, blues, metal, nu metal, DSBM, funk, pop,
// shoegaze, calm, drone), key, major / minor, tempo. Hrať makes a whole song – intro, verse, chorus, verse, chorus, break,
// chorus, outro (blues: 12-bar choruses) with fills at the ends of the parts – from the style's typical progressions,
// drums, bass, guitars and keys, and loads it into the practice player as a song that loops, with its chords known,
// the parts (`sections`) switchable live: Sloha / Refrén / Break loop one part, Prechod plays the part's fill, the jump
// happens on the next bar line (PL.JAT / JTO in the player);
// so the chord display, the fretboard ("Podľa skladby"), the speed trainer and the speed / key buttons all work on it.
// "Iný nápad" = another progression and groove of the same style (a new seed), "Prekvap ma" = random style and key,
// "Do Štúdia" fills the studio's backing band with the same chords. The loop is seamless: what rings past the end is
// added to the start. jamMake(opts) is pure (no DOM): { L, R, rate, chords: [{ t0, t1, root, minor, q, name }], scale,
// key, bars, bpm, style }. Spliced at //@JAM@ (shares app.js scope: PLY, plLoadPcm, FB, fbShow, CH_NAMES, Band…).
const JAM_Q = { '': [0, 4, 7], m: [0, 3, 7], 5: [0, 7, 12], 7: [0, 4, 7, 10], m7: [0, 3, 7, 10], maj7: [0, 4, 7, 11], sus2: [0, 2, 7], add9: [0, 4, 7, 14], madd9: [0, 3, 7, 14] };
// progressions: one token per bar, "deg:quality" (deg = semitones above the key note), "a+b" = two chords in a bar
const JAM_STYLES = {
  classic: { n: 'Classic rock', bpm: [100, 140], drums: 'classic', bass: 'classic', keys: 'organ', gtr: 'classic', fill: true,
    maj: ['0 10 5 0', '0 5 7 5', '0 0 10 5', '0 7 10 5', '0 3 10 5'],
    min: ['0:m 10 8 10', '0:m 3 10 5', '0:m 8 10 0:m', '0:m 10 3 5'],
    scale: { maj: 'mixo', min: 'pentm' } },
  rock: { n: 'Rock', bpm: [96, 132], drums: 'rock', bass: 'eighth', keys: 'organ', gtr: 'rock', fill: true,
    maj: ['0 7 9:m 5', '0 5 7 5', '0 10 5 0', '9:m 5 0 7', '0 0 5 7', '0 5 0 7'],
    min: ['0:m 8 3 10', '0:m 10 8 10', '0:m 5:m 10 0:m', '0:m 8 10 0:m', '0:m 3 10 5'],
    scale: { maj: 'pentM', min: 'pentm' } },
  blues: { n: 'Blues', bpm: [68, 108], drums: 'shuffle', bass: 'walk', keys: 'comp', swing: true, fill: true, form: 'blues',
    maj: ['0:7 5:7 0:7 0:7 5:7 5:7 0:7 0:7 7:7 5:7 0:7 7:7', '0:7 0:7 0:7 0:7 5:7 5:7 0:7 0:7 7:7 5:7 0:7 7:7'],
    min: ['0:m7 5:m7 0:m7 0:m7 5:m7 5:m7 0:m7 0:m7 8:7 7:7 0:m7 7:7', '0:m7 0:m7 0:m7 0:m7 5:m7 5:m7 0:m7 0:m7 8:7 7:7 0:m7 0:m7'],
    scale: { maj: 'blues', min: 'blues' } },
  metal: { n: 'Metal', bpm: [100, 176], drums: 'metal', bass: 'eighth8', keys: '', gtr: 'metal', kick: 0.55, fill: true,
    maj: ['0:5 10:5 5:5 0:5', '0:5 0:5 10:5 5:5', '0:5 3:5 5:5 0:5'],
    min: ['0:5 8:5 10:5 0:5', '0:5 1:5 0:5 10:5', '0:5 0:5 8:5 10:5', '0:5 3:5 8:5 7:5', '0:5 10:5 8:5 7:5'],
    scale: { maj: 'mixo', min: 'minor' } },
  numetal: { n: 'Nu metal', bpm: [86, 112], drums: 'numetal', bass: 'numetal', keys: '', gtr: 'nu', fill: true,
    maj: ['0:5 0:5 1:5 0:5', '0:5 3:5 1:5 0:5', '0:5 0:5 3:5 5:5'],
    min: ['0:5 0:5 1:5 0:5', '0:5 3:5 5:5 6:5', '0:5 0:5 3:5 1:5', '0:5 10:5 1:5 0:5'],
    scale: { maj: 'phryg', min: 'phryg' } },
  dsbm: { n: 'DSBM', bpm: [60, 96], drums: 'dsbm', bass: 'dsbm', keys: 'darkpad', gtr: 'trem', fill: true, wet: 0.5,
    maj: ['0 9:m 5 7', '9:m 5 0 7', '0 4:m 9:m 5'],
    min: ['0:m 8 3 10', '0:m 5:m 8 7', '0:m 8 5:m 7', '0:m 3 8 7', '0:m 0:m 8 10'],
    scale: { maj: 'major', min: 'minor' } },
  funk: { n: 'Funk', bpm: [90, 116], drums: 'funk', bass: 'funk', keys: 'stabs', fill: true,
    maj: ['0:7 0:7 5:7 0:7', '0:7 5:7 0:7 5:7', '0:7 0:7 10 5'],
    min: ['0:m7 0:m7 5:7 0:m7', '0:m7 5:7 0:m7 5:7', '0:m7 0:m7 0:m7 10:7', '0:m7 3 5:m7 0:m7'],
    scale: { maj: 'mixo', min: 'dorian' } },
  pop: { n: 'Pop', bpm: [84, 124], drums: 'pop', bass: 'pop', keys: 'piano', fill: true,
    maj: ['0 7 9:m 5', '5 0 7 9:m', '0 9:m 5 7', '0:add9 5:add9 9:m 7', '0 4:m 5 7'],
    min: ['0:m 8 3 10', '0:m 3 10 5:m', '0:m 10 8 7', '0:madd9 8 3 10'],
    scale: { maj: 'pentM', min: 'pentm' } },
  shoegaze: { n: 'Shoegaze', bpm: [72, 112], drums: 'shoegaze', bass: 'eighth', keys: 'darkpad', gtr: 'gaze', fill: true, wet: 0.6,
    maj: ['0 5 9:m 7', '0:maj7 5:maj7 9:m7 7', '0 4:m 5 5:m', '5 0 7 9:m'],
    min: ['0:m 8 3 10', '0:m7 8:maj7 3 10', '0:m 5:m 8 10'],
    scale: { maj: 'major', min: 'minor' } },
  calm: { n: 'Pokojné', bpm: [64, 88], drums: 'soft', bass: 'whole', keys: 'padarp',
    maj: ['0:maj7 5:maj7', '0:maj7 9:m7 5:maj7 7:sus2', '0:maj7 4:m7 5:maj7 5:maj7', '5:maj7 7 4:m7 9:m7'],
    min: ['0:m7 5:m7', '0:m7 8:maj7 3:maj7 10', '0:m7 0:m7 8:maj7 10', '0:m7 3:maj7 5:m7 10:sus2'],
    scale: { maj: 'major', min: 'dorian' } },
  drone: { n: 'Drone (jeden akord)', bpm: [60, 90], drums: '', bass: 'drone', keys: 'drone', form: 'drone',
    maj: ['0:5 0:5 0:5 0:5'], min: ['0:5 0:5 0:5 0:5'],
    scale: { maj: 'major', min: 'minor' }, modes: { maj: ['major', 'mixo', 'pentM'], min: ['minor', 'dorian', 'phryg', 'harm', 'pentm'] } },
};
const JAM_SCALES = { pentm: [0, 3, 5, 7, 10], pentM: [0, 2, 4, 7, 9], blues: [0, 3, 5, 6, 7, 10], minor: [0, 2, 3, 5, 7, 8, 10], major: [0, 2, 4, 5, 7, 9, 11],
  dorian: [0, 2, 3, 5, 7, 9, 10], mixo: [0, 2, 4, 5, 7, 9, 10], phryg: [0, 1, 3, 5, 7, 8, 10], harm: [0, 2, 3, 5, 7, 8, 11] };
// drums: digits = velocity (0 none … 9 full) per 16th (12 per bar for the shuffle): k kick, s snare, r cross-stick, h hi-hat,
// o open hi-hat, y ride, x crash; v = verse grooves, c = chorus, b = break (mostly half-time)
const JAM_DRUMS = {
  rock: {
    v: [{ k: '9000000090900000', s: '0000900000009000', h: '6060606060606060' }, { k: '9000007090000000', s: '0000900000009000', h: '6060606060606060' }, { k: '9000000090000070', s: '0000900000009000', h: '6363636363636363' }],
    c: [{ k: '9000000090900000', s: '0000900000009000', y: '7050705070507050' }, { k: '9000007090000000', s: '0000900000009000', h: '7070707070707070', o: '0000000000000070' }, { k: '9090000090900000', s: '0000900000009000', y: '7070707070707070' }],
    b: [{ k: '9000000000000000', s: '0000000090000000', h: '6060606060606060' }, { k: '9000000000500000', s: '0000000090000000', y: '6000600060006000' }] },
  classic: {
    v: [{ k: '9000000090000000', s: '0000900000009000', h: '6060606060606060' }, { k: '9000000090900000', s: '0000900000009000', h: '6050605060506050', o: '0000000000000060' }],
    c: [{ k: '9000000090900000', s: '0000900000009000', y: '7060706070607060' }, { k: '9000000990000000', s: '0000900000009000', h: '7070707070707070', o: '0000000070000000' }],
    b: [{ k: '9000000000000000', s: '0000000090000000', h: '6060606060606060' }] },
  metal: {
    v: [{ k: '9090909090909090', s: '0000900000009000', h: '7000700070007000' }, { k: '9099909990999099', s: '0000900000009000', h: '7070707070707070' }, { k: '9000009090000000', s: '0000900000009000', h: '7070707070707070' }],
    c: [{ k: '9999999999999999', s: '0000900000009000', y: '7070707070707070' }, { k: '9090909090909090', s: '0909090909090909', h: '7070707070707070' }, { k: '9909990999099909', s: '0000900000009000', x: '8000000080000000' }],
    b: [{ k: '9000000090000000', s: '0000000090000000', y: '7000700070007000' }, { k: '9009000090000000', s: '0000000090000000', h: '7070707070707070' }] },
  numetal: {
    v: [{ k: '9000009000900000', s: '0000900000009000', h: '7070707070707070' }, { k: '9009000000900000', s: '0000900000009000', h: '7070707070707070' }],
    c: [{ k: '9000009000900090', s: '0000900000009000', y: '7070707070707070' }, { k: '9009009000900000', s: '0000900000009000', o: '7070707070707070' }],
    b: [{ k: '9000000000000000', s: '0000000090000000', h: '6060606060606060' }, { k: '9000009000000000', s: '0000000090000000', y: '7000700070007000' }] },
  dsbm: {
    v: [{ k: '9000000090000000', s: '0000900000009000', h: '6060606060606060' }, { k: '9000000000900000', s: '0000900000009000', y: '6060606060606060' }],
    c: [{ k: '9999999999999999', s: '0000900000009000', y: '7070707070707070' }, { k: '9090909090909090', s: '0909090909090909', x: '8000000080000000' }],
    b: [{ k: '9000000000000000', y: '5000500050005000' }] },
  funk: {
    v: [{ k: '9000005000700000', s: '0000903003009030', h: '7373737373737373' }, { k: '9000700000907000', s: '0000900300009003', h: '7373737373737373' }],
    c: [{ k: '9000005000700050', s: '0000903003009030', h: '7373737373737373', o: '0000000000000070' }, { k: '9000700090007000', s: '0000903000009030', h: '7373737373737373' }],
    b: [{ k: '9000000000000000', s: '0000000090000000', h: '7373737373737373' }] },
  pop: {
    v: [{ k: '9000000090000000', s: '0000900000009000', h: '5050505050505050' }, { k: '9000000090500000', s: '0000900000009000', h: '5353535353535353' }],
    c: [{ k: '9000000090900000', s: '0000900000009000', h: '7070707070707070' }, { k: '9000000090000000', s: '0000900000009000', y: '6060606060606060' }],
    b: [{ k: '9000000000000000', s: '0000000090000000', h: '5050505050505050' }] },
  shoegaze: {
    v: [{ k: '9000000090000000', s: '0000900000009000', y: '6060606060606060' }, { k: '9000000090900000', s: '0000900000009000', y: '6363636363636363' }],
    c: [{ k: '9000009090000000', s: '0000900000009000', y: '8080808080808080', x: '7000000000000000' }, { k: '9000000090900000', s: '0000900000009000', o: '7070707070707070' }],
    b: [{ k: '9000000000000000', s: '0000000090000000', y: '6000600060006000' }] },
  soft: {
    v: [{ k: '6000000000000000', r: '0000400000004000', h: '3030303030303030' }, { k: '6000000050000000', r: '0000000000004000', h: '2020202020202020' }],
    c: [{ k: '6000000060000000', r: '0000500000005000', y: '4040404040404040' }],
    b: [{ k: '5000000000000000', h: '3000300030003000' }] },
  shuffle: {
    v: [{ k: '900000700000', s: '000900000900', h: '905905905905' }, { k: '900700900700', s: '000900000900', h: '905905905905' }],
    c: [{ k: '900000700000', s: '000900000900', y: '905905905905' }, { k: '900700900700', s: '000900000900', y: '907907907907' }],
    b: [{ k: '900000000000', s: '000000900000', h: '900900900900' }] },
};
// the drum fills at a part's end: the last 8 steps (6 in the shuffle); s snare, a b c the toms high to low, k kick,
// . = the groove goes on
const JAM_FILL = { 16: ['....ssss', '..aabbcc', 'ssaabbcc', 'sabcsabc', '....aacc', 'ss..bbck'], 12: ['...sss', 'aabbcc', '..sabc', 'sssccc'] };
// bass: one char per 16th (12 per bar in the shuffle): R root, O octave, F fifth, 3 third, 6 sixth, 7 seventh, A step
// into the next chord, . rest, - hold the note before
const JAM_BASS = {
  eighth: ['R-R-R-R-R-R-R-A-', 'R-R-R-R-F-F-R-A-', 'R-R-R-O-R-R-F-A-'], eighth8: ['R.R.R.R.R.R.R.R.', 'RRR.RRR.RRR.R.R.'],
  funk: ['R..O..R...7.F.O.', 'R.....RO..R.7.F.', 'R..R..O...R..7.A'], pop: ['R-------R-----A-', 'R-----R-F-------', 'R---R---F---O---'],
  whole: ['R---------------', 'R-------F-------'], drone: ['R---------------'], walk: ['R.3F.67.6F.3', 'R.RF.F6.67.A'],
  classic: ['R-R-R-R-R-R-R-A-', 'R--RR-F-R--RR-A-', 'R-R-F-F-6-6-F-A-'], numetal: ['R..R..R...R.R...', 'R.R...R..R..R...', 'R..R..R.R---R.R.'],
  dsbm: ['R---R---R---R---', 'R-------R-------', 'R-R-R-R-R-R-R-R-'],
};
// keys: X = the chord (held over -), per 16th (12 in the shuffle)
const JAM_KEYS = {
  organ: ['X---------------', 'X-------X-------', 'X-----X-------X-'], comp: ['...X-....X-.', '...X-..X-.X-'], stabs: ['......X...X..X..', '..X...X..X....X.', '......X..X.X....'],
  piano: ['X---X---X---X---', 'X-----X-----X---', 'X---X---X-X-X---'], darkpad: ['X---------------'], padarp: ['X---------------'], drone: ['X---------------'],
};
const JAM_SOUND = { organ: ['organ'], comp: ['piano', 'organ'], stabs: ['ep'], piano: ['piano'], darkpad: ['pad'], padarp: ['pad', 'arp'], drone: ['pad', 'arpScale'] };
// rhythm guitar: X = open power chord (rings over -), M = palm-muted chug, T = tremolo picking (a short open chord), . rest;
// v = verse, c = chorus
const JAM_GTR = {
  rock: { v: ['X-M-M-M-X-M-M-M-', 'X--MX--MX--MX-M-'], c: ['X-------X-----X-', 'X-----X-X-----X-'] },
  classic: { v: ['X--X--X-X--X--X-', 'X-M-M-X-X-M-M-X-'], c: ['X-------X-----X-', 'X---X---X-X-X---'] },
  metal: { v: ['MMMMMMMMX---MMMM', 'MMM.MMM.X---X---', 'M.MMM.MMX---M.MM'], c: ['MMMMX---MMMMX-M-', 'X-------X---X---', 'X---MMMMX---MMMM'] },
  nu: { v: ['M..M..M.X---M.M.', 'MM..M..MX-----..'], c: ['X--X--X-X---M.M.', 'X-----X---X-X---'] },
  trem: { v: ['TTTTTTTTTTTTTTTT'], c: ['TTTTTTTTTTTTTTTT'] },
  gaze: { v: ['X---------------', 'X-------X-------'], c: ['X-------X-------', 'X-----X-------X-'] },
};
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
//@JAMBANK@
function jamSynth(N, fs, rnd, shared) { // shared: the noise table of the song's synth (a drum hit made on its own)
  // every sound is modelled on a real instrument, synthesized here: a drum kit in a small room (drum bus DL/DR),
  // a plucked electric bass (Karplus-Strong string), and a keys bus (KL/KR: Hammond organ with key click and Leslie,
  // FM electric piano, a piano with real string partials, string pad) that gets the reverb
  const L = new Float32Array(N), R = new Float32Array(N), KL = new Float32Array(N), KR = new Float32Array(N), DL = new Float32Array(N), DR = new Float32Array(N);
  const noise = shared || new Float32Array(fs); if (!shared) for (let i = 0; i < fs; i++) noise[i] = rnd() * 2 - 1;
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
  const hz = (m) => 440 * Math.pow(2, (m - 69) / 12);
  const sat = (x) => (x < -3 ? -1 : x > 3 ? 1 : x * (27 + x * x) / (27 + 9 * x * x)); // a cheap tanh
  let lfo = null; // the Leslie's rotation, one table for the whole loop (every organ note turns with the same horn)
  const tables = {}; // one cycle of the organ registration
  const table = (name, harm) => {
    if (tables[name]) return tables[name];
    const T = new Float32Array(4097); let m = 0;
    for (let i = 0; i <= 4096; i++) { let v = 0; harm.forEach(([h, a]) => { v += a * Math.sin(2 * Math.PI * h * i / 4096); }); T[i] = v; m = Math.max(m, Math.abs(v)); }
    for (let i = 0; i <= 4096; i++) T[i] /= m;
    return (tables[name] = T);
  };
  const look = (T, ph) => { const x = ph * 4096, i = x | 0, f = x - i; return T[i] + (T[i + 1] - T[i]) * f; };
  const padCache = {};
  const padChord = (notes, on, g) => { // string pad: four detuned saws per note, slow bow-like attack, a gentle vibrato, low-passed
    const PL = new Float32Array(on + S(0.7)), PR = new Float32Array(PL.length);
    notes.forEach((m) => {
      const f = hz(m);
      const n = on + S(0.7), dets = [0.9958, 0.9986, 1.0014, 1.0042], ph = dets.map(() => rnd()), lpL = filt(biq('lp', Math.min(3200, f * 6), 0.6)), lpR = filt(biq('lp', Math.min(3200, f * 6), 0.6));
      // (the vibrato is a turning phasor: no sine per sample)
      const inc = dets.map((d) => f * d / fs), cw = Math.cos(2 * Math.PI * 5 / fs), sw = Math.sin(2 * Math.PI * 5 / fs), gg = g * 0.13, att = 1 / (0.4 * fs), rel = 1 / (0.7 * fs), vr = 1 / (0.6 * fs);
      let vs = 0, vc = 1;
      for (let i = 0; i < n; i++) {
        const vb = 1 + 0.003 * vs * Math.min(1, i * vr); let a = 0, b = 0;
        for (let k = 0; k < 4; k++) { ph[k] += inc[k] * vb; ph[k] -= ph[k] | 0; const s = 2 * ph[k] - 1; if (k & 1) b += s; else a += s; }
        const env = Math.min(1, i * att) * (i < on ? 1 : Math.max(0, 1 - (i - on) * rel)) * gg;
        PL[i] += lpL(a) * env; PR[i] += lpR(b) * env;
        const ns = vs * cw + vc * sw; vc = vc * cw - vs * sw; vs = ns;
      }
    });
    return [PL, PR];
  };
  // the metal of hi-hats and cymbals: six square waves at inharmonic pitches (like the plates of a real cymbal), plus noise
  const METAL = [205.3, 304.4, 369.6, 522.7, 540.0, 800.0];
  const metal = (s0, n, scale, env, v, bpF, hpF, nzMix, gain, spread) => {
    const ph = METAL.map(() => rnd()), dt = METAL.map((f) => f * scale / fs), bpL = filt(biq('bp', bpF, 0.9)), hpL = filt(biq('hp', hpF, 0.7)), bpR = filt(biq('bp', bpF * 1.04, 0.9)), hpR = filt(biq('hp', hpF, 0.7)), o = (s0 * 13) % fs;
    for (let i = 0; i < n; i++) {
      let sq = 0; for (let k = 0; k < 6; k++) { ph[k] += dt[k]; if (ph[k] >= 1) ph[k] -= 1; sq += ph[k] < 0.5 ? 1 : -1; }
      const e = env(i / fs) * v * gain, a = sq / 6 * (1 - nzMix);
      add(DL, s0, i, hpL(bpL(a + nz(o + i) * nzMix)) * e * (1 - spread)); add(DR, s0, i, hpR(bpR(a + nz(o + i + 7919) * nzMix)) * e * (1 + spread));
    }
  };
  const sy = {
    L, R, KL, KR, DL, DR,
    kick(t, v) { // a felt beater on a 22" bass drum: the head's pitch drops as it settles, a click from the beater
      const s0 = S(t), n = S(0.5), click = filt(biq('bp', 3200, 0.8)), thump = filt(biq('lp', 220, 0.7)); let ph = 0;
      for (let i = 0; i < n; i++) {
        const u = i / fs, f = 52 + 60 * Math.exp(-u * 32) + 30 * Math.exp(-u * 9); ph += f / fs;
        const body = Math.sin(2 * Math.PI * ph) * (1 - Math.exp(-u * 900)) * (0.75 * Math.exp(-u * 11) + 0.25 * Math.exp(-u * 4.5));
        const x = (sat(body * 1.6) * 0.82 + click(nz(i + 3001)) * Math.exp(-u * 260) * 0.55 + thump(nz(i + 17)) * Math.exp(-u * 60) * 0.6) * v * 0.95;
        add(DL, s0, i, x); add(DR, s0, i, x);
      }
    },
    snare(t, v) { // a 14" snare: two head modes (they sink a little in pitch) and the rattle of the wires under it
      const s0 = S(t), n = S(0.4), o = (s0 * 7) % fs, wire = filt(biq('hp', 1500, 0.7)), tone = filt(biq('lp', 3500 + 5500 * v, 0.7)), crack = filt(biq('bp', 2700, 1.2)); let p1 = 0, p2 = 0;
      for (let i = 0; i < n; i++) {
        const u = i / fs; p1 += 182 * (1 + 0.12 * Math.exp(-u * 50)) / fs; p2 += 334 * (1 + 0.08 * Math.exp(-u * 50)) / fs;
        const head = (Math.sin(2 * Math.PI * p1) * 0.6 * Math.exp(-u * 26) + Math.sin(2 * Math.PI * p2) * 0.32 * Math.exp(-u * 34)) * (1 - Math.exp(-u * 1500));
        const r = nz(o + i), wires = tone(wire(r)) * (Math.exp(-u * 14) * 0.85 + Math.exp(-u * 40) * 0.4) * Math.min(1, u / 0.0012);
        const x = (head + wires * 1.25 + crack(r) * Math.exp(-u * 70) * 0.7) * v * 0.62;
        add(DL, s0, i, x * 0.97); add(DR, s0, i, x);
      }
    },
    rim(t, v) { // cross-stick: the stick's wood on the rim, a short knock of the shell
      const s0 = S(t), n = S(0.09), bp = filt(biq('bp', 1750, 5)), bp2 = filt(biq('bp', 520, 4));
      for (let i = 0; i < n; i++) { const u = i / fs, r = nz(s0 + i), x = (bp(r) * Math.exp(-u * 75) * 2.2 + bp2(r) * Math.exp(-u * 55) * 1.6) * v * 0.9; add(DL, s0, i, x * 1.05); add(DR, s0, i, x * 0.95); }
    },
    hat(t, v, open) { // hi-hat: closed = a short "tss" (louder hits ring longer), open = it sizzles until the next beat
      const s0 = S(t), n = S(open ? 0.9 : 0.16), d = open ? 6 : 75 - 30 * v;
      metal(s0, n, 1.0, (u) => Math.min(1, u / 0.0006) * (open ? Math.exp(-u * d) : Math.exp(-u * d) * 0.85 + Math.exp(-u * d * 4) * 0.15), v, 9500, 6800, 0.3, open ? 0.42 : 0.5, 0.18);
    },
    crash(t, v) { // a crash cymbal: bright wash with a long tail
      const s0 = S(t), n = S(2.6);
      metal(s0, n, 1.35, (u) => Math.min(1, u / 0.0015) * (0.55 * Math.exp(-u * 1.6) + 0.45 * Math.exp(-u * 9)), v, 6000, 3800, 0.55, 0.6, -0.15);
    },
    ride(t, v) { // a 22" ride: the stick's ping over a darker wash
      const s0 = S(t), n = S(1.8);
      metal(s0, n, 1.9, (u) => Math.min(1, u / 0.001) * (0.55 * Math.exp(-u * 22) + 0.45 * Math.exp(-u * 1.5)), v, 7500, 5000, 0.3, 0.3, 0.3);
    },
    tom(t, v, w) { // rack toms and the floor tom (w 0 high … 2 low): a head whose pitch settles, a little stick noise
      const s0 = S(t), n = S(0.9), f0 = [196, 147, 104][w] || 147, pan = [0.25, -0.05, -0.3][w] || 0; let ph = 0;
      for (let i = 0; i < n; i++) {
        const u = i / fs; ph += f0 * (1 + 0.3 * Math.exp(-u * 28)) / fs;
        const x = (Math.sin(2 * Math.PI * ph) * Math.exp(-u * (6 + 2 * w)) * 0.9 + nz(i + 999 * (w + 1)) * Math.exp(-u * 90) * 0.25) * v * 0.85;
        add(DL, s0, i, x * (1 - pan)); add(DR, s0, i, x * (1 + pan));
      }
    },
    bass(t, dur, m, v) { // a fingered electric bass: a Karplus-Strong string plucked with a soft finger, the tone pot a little down
      const s0 = S(t), on = S(dur), n = on + S(0.06), f = hz(m), D = fs / f - 0.5, len = Math.ceil(D) + 3, buf = new Float64Array(len);
      let lp = 0; for (let j = 0; j < len; j++) { lp += (nz(s0 * 3 + j) - lp) * 0.35; buf[j] = lp * 2.2 + Math.sin(2 * Math.PI * j / D) * 0.6; } // finger pluck: soft noise + the fundamental
      const tone = filt(biq('lp', 1400, 0.7)), body = filt(biq('lp', 90, 0.6)); let w = 0, prev = 0, mute = 1;
      for (let i = 0; i < n; i++) {
        let rp = w - D; while (rp < 0) rp += len; const r0 = rp | 0, fr = rp - r0, a = buf[r0 % len], b = buf[(r0 + 1) % len], out = a + (b - a) * fr;
        if (i >= on) mute *= 0.9985; // the hand mutes the string
        const loss = (0.9992 - Math.min(0.004, f / 60000)) * mute;
        buf[w] = (out + prev) * 0.5 * loss; prev = out; w = (w + 1) % len;
        const env = Math.min(1, i / (0.002 * fs)) * (i < on ? 1 : Math.max(0, 1 - (i - on) / (0.06 * fs)));
        const x = sat((tone(out) + body(out) * 0.6) * 0.9) * env * v * 0.4;
        add(L, s0, i, x); add(R, s0, i, x);
      }
    },
    keys(sound, t, dur, notes, v) { // a chord on the keys bus (it gets the reverb)
      const s0 = S(t), on = S(dur), g = v / Math.sqrt(notes.length);
      if (sound === 'pad') { // a song repeats its chords: each pad chord is made once and copied
        const key = notes.join() + '|' + on + '|' + g.toFixed(4);
        const P = padCache[key] || (padCache[key] = padChord(notes, on, g));
        for (let i = 0, j = ((s0 % N) + N) % N; i < P[0].length; i++) { KL[j] += P[0][i]; KR[j] += P[1][i]; if (++j === N) j = 0; }
        return;
      }
      notes.forEach((m, ni) => {
        const f = hz(m), pan = notes.length > 1 ? (ni / (notes.length - 1)) * 0.6 - 0.3 : 0, gl = Math.cos((pan + 0.5) * Math.PI / 2) * 1.41, gr = Math.sin((pan + 0.5) * Math.PI / 2) * 1.41;
        if (sound === 'organ') { // tonewheel organ, drawbars 88 8400 010, key click, the Leslie's horn turning (level and pitch wobble, wider in stereo)
          if (!lfo) { lfo = new Float32Array(N); for (let j = 0; j < N; j++) lfo[j] = Math.sin(2 * Math.PI * 5.7 * j / fs); }
          const T = table('organ', [[0.5, 0.8], [1.5, 0.8], [1, 1], [2, 0.42], [3, 0.12], [4, 0.1], [8, 0.07]]), n = on + S(0.05), ck = filt(biq('bp', 2400 + (m % 7) * 150, 1.5)); let ph = rnd();
          for (let i = 0; i < n; i++) {
            const lz = lfo[(s0 + i) % N]; ph += f * (1 + 0.0018 * lz) / fs; ph -= ph | 0;
            const env = Math.min(1, i / (0.004 * fs)) * (i < on ? 1 : Math.max(0, 1 - (i - on) / (0.05 * fs)));
            const click = i < S(0.006) ? ck(nz(s0 + i * 3)) * (1 - i / S(0.006)) * 0.5 : 0;
            const x = sat((look(T, ph) * env + click) * 1.3) * g * 0.15;
            add(KL, s0, i, x * gl * (1 + 0.22 * lz)); add(KR, s0, i, x * gr * (1 - 0.22 * lz));
          }
        } else if (sound === 'ep') { // tine electric piano (FM): a bell-like attack that mellows into a round tone
          const n = on + S(0.3), I0 = 0.9 + 1.4 * v, dec = 1.1 + f / 900, vib = (s0 % 997) / 997 * 6.28;
          for (let i = 0; i < n; i++) {
            const u = i / fs, w = 2 * Math.PI * f * u, I = I0 * Math.exp(-u * 2.6) + 0.25;
            const tine = Math.sin(w + 2.2 * Math.exp(-u * 30) * Math.sin(14 * w)) * 0.22 * Math.exp(-u * 9);
            const env = Math.min(1, i / (0.0015 * fs)) * Math.exp(-u * dec) * (i < on ? 1 : Math.max(0, 1 - (i - on) / (0.3 * fs)));
            const x = (Math.sin(w + I * Math.sin(w)) + tine) * env * g * 0.38, trem = 1 + 0.12 * Math.sin(2 * Math.PI * 4.5 * u + vib);
            add(KL, s0, i, x * gl * trem); add(KR, s0, i, x * gr * (2 - trem));
          }
        } else if (sound === 'piano') { // acoustic piano: 8 partials stretched like real strings, each dies away faster the higher it is,
          // two strings a little out of tune with each other (the slow beating), a felt hammer thump, the damper at the key's release
          const n = on + S(0.35), B = 0.00035 * Math.pow(2, (m - 60) / 24), bright = 0.55 - 0.3 * v, ham = filt(biq('lp', 900, 0.7)), P = [];
          for (let k = 1; k <= 8; k++) {
            const fk = k * f * Math.sqrt(1 + B * k * k); if (fk > fs * 0.42) break;
            const a = Math.pow(k, -1.25) * Math.exp(-(k - 1) * bright), d1 = 2.2 + k * 0.9 + f / 500, d2 = 0.35 + k * 0.22 + f / 1500;
            for (const det of k <= 3 ? [0.9995, 1.0006] : [1.00005]) { const w = 2 * Math.PI * fk * det / fs, ph = rnd() * 6.28; const am = k <= 3 ? 0.5 : 1; P.push({ c: 2 * Math.cos(w), y1: Math.sin(ph - w), y2: Math.sin(ph - 2 * w), e1: a * am * 0.68, e2: a * am * 0.32, k1: Math.exp(-d1 / fs), k2: Math.exp(-d2 / fs) }); }
          }
          for (let i = 0; i < n; i++) {
            const u = i / fs, damp = i < on ? 1 : Math.exp(-(i - on) / (0.07 * fs)); let s = 0;
            for (const p of P) { const y = p.c * p.y1 - p.y2; p.y2 = p.y1; p.y1 = y; p.e1 *= p.k1; p.e2 *= p.k2; s += y * (p.e1 + p.e2); } // two-stage decay, kept as running products
            const x = (s * Math.min(1, i / (0.0012 * fs)) + ham(nz(s0 + i)) * Math.exp(-u * 120) * 0.35) * damp * g * 0.5;
            add(KL, s0, i, x * gl); add(KR, s0, i, x * gr);
          }
        }
      });
    },
    guitar(t, dur, notes, v, mute, side) { // a rhythm guitar track: plucked strings (power chord, or palm-muted chugs) into a high-gain amp
      // and a 4x12 cabinet; called twice with side -1 / +1 for the usual double-tracked left / right guitars
      const s0 = S(t), on = S(dur), n = on + S(mute ? 0.03 : 0.06), sum = new Float32Array(n);
      notes.forEach((m, si) => {
        const f = hz(m) * (side > 0 ? 1.0015 : 1), D = fs / f - 0.5, len = Math.ceil(D) + 3, buf = new Float64Array(len), off = S(si * 0.004 * (side > 0 ? 1.2 : 1)); // strum: low string first
        let lp = 0; for (let j = 0; j < len; j++) { lp += (nz(s0 * 5 + j * 3 + si * 911 + (side > 0 ? 4409 : 0)) - lp) * (mute ? 0.3 : 0.75); buf[j] = lp; }
        let w = 0, prev = 0; const loss = mute ? 0.982 : 0.9988;
        for (let i = 0; i + off < n; i++) {
          let rp = w - D; while (rp < 0) rp += len; const r0 = rp | 0, fr = rp - r0, a = buf[r0 % len], b = buf[(r0 + 1) % len], out = a + (b - a) * fr;
          buf[w] = (out + prev) * 0.5 * loss; prev = out; w = (w + 1) % len; sum[i + off] += out;
        }
      });
      const hp = filt(biq('hp', 140, 0.7)), tight = filt(biq('lp', 7000, 0.7)), c1 = filt(biq('lp', 5200, 0.8)), c2 = filt(biq('lp', 3600, 0.7)), c3 = filt(biq('hp', 85, 0.7)), pan = side * 0.85;
      for (let i = 0; i < n; i++) {
        const env = Math.min(1, i / (0.001 * fs)) * (i < on ? 1 : Math.max(0, 1 - (i - on) / (n - on)));
        const x = c3(c2(c1(sat(tight(hp(sum[i])) * 22)))) * env * v * 0.42;
        add(DL, s0, i, x * (1 - pan) * 0.5); add(DR, s0, i, x * (1 + pan) * 0.5);
      }
    },
    reverb(wet) { // the kit in a small room (early reflections around the loop) and the keys bus through a plate-like reverb, run twice
      // so the loop's start already has the tail of its end
      const taps = [[0.0071, 0.32, -0.6], [0.0113, 0.26, 0.5], [0.0173, 0.2, -0.3], [0.0239, 0.16, 0.7], [0.0311, 0.12, -0.5], [0.0419, 0.08, 0.2]].map(([d, gn, p]) => [S(d), gn, p]);
      const [c0, c1, c2, c3, c4] = biq('lp', 5500, 0.7), D = new Float32Array(N), EL = new Float32Array(N), ER = new Float32Array(N);
      for (let i = 0; i < N; i++) D[i] = DL[i] + DR[i];
      for (const [d, gn, p] of taps) { // one reflection at a time over the whole song
        const a = gn * (1 - p) * 0.25, b = gn * (1 + p) * 0.25;
        for (let i = 0, j = N - d; i < N; i++) { const x = D[j]; EL[i] += x * a; ER[i] += x * b; if (++j === N) j = 0; }
      }
      let l1 = 0, l2 = 0, m1 = 0, m2 = 0, r1 = 0, r2 = 0, n1 = 0, n2 = 0; // the reflections a little darker (low-pass, inline)
      for (let i = 0; i < N; i++) {
        const xl = EL[i], yl = c0 * xl + c1 * l1 + c2 * l2 - c3 * m1 - c4 * m2; l2 = l1; l1 = xl; m2 = m1; m1 = yl;
        const xr = ER[i], yr = c0 * xr + c1 * r1 + c2 * r2 - c3 * n1 - c4 * n2; r2 = r1; r1 = xr; n2 = n1; n1 = yr;
        L[i] += DL[i] + yl * 0.9; R[i] += DR[i] + yr * 0.9;
      }
      // the plate: the song's last 6 s run first (the tail rings out in ~2 s), then the whole song; one filter at a time over
      // the whole buffer (a song is minutes long: this is the slow part)
      const sc = fs / 44100, pre = Math.min(N, Math.round(6 * fs)), M = pre + N, X = new Float32Array(M);
      for (let i = 0; i < M; i++) { const k = i < pre ? N - pre + i : i - pre; X[i] = (KL[k] + KR[k]) * 0.07; }
      const plate = (combs, aps) => { // four damped combs in parallel, two all-passes in a row, unrolled (no calls per sample)
        const Y = new Float32Array(M), B = combs.map((d) => new Float32Array(Math.round(d * sc))), A = aps.map((d) => new Float32Array(Math.round(d * sc)));
        const [b0, b1, b2, b3] = B, [a0, a1] = A, n0 = b0.length, n1 = b1.length, n2 = b2.length, n3 = b3.length, m0 = a0.length, m1 = a1.length;
        let p0 = 0, p1 = 0, p2 = 0, p3 = 0, q0 = 0, q1 = 0, z0 = 0, z1 = 0, z2 = 0, z3 = 0;
        for (let i = 0; i < M; i++) {
          const x = X[i], y0 = b0[p0], y1 = b1[p1], y2 = b2[p2], y3 = b3[p3];
          z0 = y0 * 0.7 + z0 * 0.3; b0[p0] = x + z0 * 0.82; if (++p0 === n0) p0 = 0;
          z1 = y1 * 0.7 + z1 * 0.3; b1[p1] = x + z1 * 0.82; if (++p1 === n1) p1 = 0;
          z2 = y2 * 0.7 + z2 * 0.3; b2[p2] = x + z2 * 0.82; if (++p2 === n2) p2 = 0;
          z3 = y3 * 0.7 + z3 * 0.3; b3[p3] = x + z3 * 0.82; if (++p3 === n3) p3 = 0;
          let u = y0 + y1 + y2 + y3, w = a0[q0]; a0[q0] = u + w * 0.5; if (++q0 === m0) q0 = 0; u = w - u;
          w = a1[q1]; a1[q1] = u + w * 0.5; if (++q1 === m1) q1 = 0; Y[i] = w - u;
        }
        return Y;
      };
      const YL = plate([1116, 1188, 1277, 1356], [556, 441]), YR = plate([1139, 1211, 1300, 1379], [579, 464]);
      for (let i = 0; i < N; i++) { L[i] += KL[i] + YL[pre + i] * wet; R[i] += KR[i] + YR[pre + i] * wet; }
    },
  };
  if (shared) return sy;
  // a song has hundreds of drum hits: each one is made once per loudness (24 steps) in a small synth of its own and copied
  const HIT = { kick: 0.5, snare: 0.4, rim: 0.09, hat: 0.16, crash: 2.6, ride: 1.8, tom: 0.9 }, cache = {};
  Object.keys(HIT).forEach((name) => {
    sy[name] = (t, v, w) => {
      const q = Math.max(1, Math.round(v * 24)), key = name + q + (w === true ? 'o' : w || '');
      let h = cache[key];
      if (!h) { const one = jamSynth(S(name === 'hat' && w ? 0.9 : HIT[name]), fs, rnd, noise); one[name](0, q / 24, w); h = cache[key] = [one.DL, one.DR]; }
      const [a, b] = h; for (let i = 0, j = ((S(t) % N) + N) % N; i < a.length; i++) { DL[j] += a[i]; DR[j] += b[i]; if (++j === N) j = 0; }
    };
  });
  return sy;
}

// recorded instruments (src/jam_bank.js, all CC0): when the bank is decoded, the drum kit, the bass and the two rhythm
// guitars are real recordings – a sampled kit (velocity layers, round robins), a sampled bass guitar, and power chords
// played on a real guitar through Vitrium's own amp and cab; organ, e-piano, piano and pad stay synthesized
let jamBankP = null, jamBankRate = 0;
function jamBankGet(rate) { // -> Promise of { data, idx } at this rate (decoded once), or null without the bank
  if (typeof JAM_BANK === 'undefined') return Promise.resolve(null);
  if (jamBankP && jamBankRate === rate) return jamBankP;
  jamBankRate = rate;
  jamBankP = (async () => {
    try {
      const bin = Uint8Array.from(atob(JAM_BANK.ogg), (c) => c.charCodeAt(0));
      const buf = await new OfflineAudioContext(1, 1, rate).decodeAudioData(bin.buffer);
      return jamBankAt(buf.getChannelData(0), rate);
    } catch (e) { console.warn('Jam: recorded instruments not available', e); return null; }
  })();
  return jamBankP;
}
function jamBankAt(data, rate, idx0 = JAM_BANK.idx, rate0 = JAM_BANK.rate) { // the index in samples at this rate
  const k = rate / rate0, idx = {};
  for (const n in idx0) { const e = idx0[n]; idx[n] = e.length > 2 ? [Math.round(e[0] * k), Math.floor(e[1] * k), Math.round(e[2] * k)] : [Math.round(e[0] * k), Math.floor(e[1] * k)]; } // [start, length, loop start]
  return { data, idx };
}
function jamSampled(sy, bank, fs, N, rnd, style) {
  const D = bank.data, S = (t) => Math.round(t * fs), rr = () => (rnd() < 0.5 ? 1 : 2);
  const play = (name, t, g, pan, opt = {}) => { // one sample onto a bus (wraps around the loop like the synth's hits)
    const e = bank.idx[name]; if (!e) return false;
    const [a, len, ls] = e, r = opt.rate || 1, s0 = S(t), loop = ls !== undefined, end = len - 2;
    const on = opt.dur ? (loop ? S(opt.dur) : Math.min(end / r, S(opt.dur))) : end / r, rel = S(opt.rel || 0.03), n = Math.floor(loop ? on + rel : Math.min(end / r, on + rel));
    const gl = g * (1 - pan) * 0.5, gr = g * (1 + pan) * 0.5, BL = opt.keys ? sy.KL : sy.DL, BR = opt.keys ? sy.KR : sy.DR;
    for (let i = 0; i < n; i++) {
      let p = i * r; if (loop && p >= end) p = ls + ((p - ls) % (end - ls)); // the organ holds: its last second loops
      const j = p | 0, f = p - j, x = D[a + j] + (D[a + j + 1] - D[a + j]) * f, env = i < on ? 1 : 1 - (i - on) / rel, k = (((s0 + i) % N) + N) % N;
      BL[k] += x * env * gl; BR[k] += x * env * gr;
    }
    return true;
  };
  const near = (kind, m) => { let best = null; for (let d = 0; d <= 12 && !best; d++) for (const s of [m - d, m + d]) if (!best && bank.idx[kind + s]) best = s; return best; };
  const synthKeys = sy.keys, KEY = { piano: ['pn', 0.8, 0.3], organ: ['or', 0.5, 0.1], ep: ['ep', 0.5, 0.35] };
  sy.keys = (sound, t, dur, notes, v) => { // recorded piano, organ and electric piano; the pad stays synthesized
    const K = KEY[sound]; if (!K) return synthKeys(sound, t, dur, notes, v);
    notes.forEach((m, i) => {
      const s = near(K[0], m); if (s === null) return;
      play(K[0] + s, t + (sound === 'organ' ? 0 : i * 0.004), K[1] * v, (m - 64) / 40, { rate: Math.pow(2, (m - s) / 12), dur, rel: K[2], keys: true });
    });
  };
  const KIT = 5; // the kit's level next to the keys
  const layer = (v, ls) => ls[Math.min(ls.length - 1, Math.floor(v * ls.length * 0.999))];
  const heavy = ['metal', 'rock', 'numetal', 'classic'].includes(style), gtrK = ['metal', 'numetal', 'dsbm'].includes(style) ? 'gm' : 'gr';
  const synthRide = sy.ride, synthTom = sy.tom;
  sy.ride = (t, v) => play(`ride${layer(v, [4, 7, 10])}_${rr()}`, t, KIT * (0.4 + 0.3 * v), 0.38) || synthRide(t, v);
  sy.tom = (t, v, w) => play(`tom${w}_${layer(v, [3, 6])}_${rr()}`, t, KIT * (0.7 + 0.3 * v), [0.25, -0.05, -0.3][w] || 0) || synthTom(t, v, w);
  sy.kick = (t, v) => play(`kick${layer(v, [5, 9, 14])}_${rr()}`, t, KIT * (0.75 + 0.25 * v), 0);
  sy.snare = (t, v) => (v >= 0.95 && heavy ? play(`rims6_${rr()}`, t, KIT * 0.8, 0.05) : play(`snare${layer(v, [4, 7, 10])}_${rr()}`, t, KIT * (0.7 + 0.3 * v), 0.05));
  sy.rim = (t, v) => play(`stick3_${rr()}`, t, KIT * (0.5 + 0.5 * v), 0.05);
  sy.hat = (t, v, open) => (open ? play(`hato5_${rr()}`, t, KIT * 0.6, 0.35) : play(`hatc${layer(v, [3, 5, 8])}_${rr()}`, t, KIT * (0.45 + 0.35 * v), 0.35));
  sy.crash = (t, v) => play(`crash5_${rr()}`, t, KIT * (0.55 + 0.3 * v), -0.4);
  const bk = ['metal', 'rock', 'funk', 'numetal', 'classic', 'dsbm'].includes(style) ? 'bp' : 'bf', btop = bk === 'bp' ? 40 : 39;
  sy.bass = (t, dur, m, v) => { // the note itself, or the one an octave down played twice as fast
    let s = m, r = 1; while (s > btop) { s -= 12; r *= 2; } while (s < 28) { s += 12; r /= 2; }
    play(bk + s, t, 1.25 * v, 0, { rate: r, dur, rel: 0.05 });
  };
  sy.guitar = (t, dur, notes, v, mute, side) => { // the two takes: left = take 0, right = take 1
    const r = Math.max(40, Math.min(51, notes[0]));
    play(`${gtrK}${mute ? 'm' : 'o'}${r}_${side < 0 ? 0 : 1}`, t, 1.35 * v, side * 0.8, { dur: mute ? Math.max(dur, 0.12) : dur, rel: mute ? 0.04 : 0.06 });
  };
  return sy;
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
  const two = (arr) => { const a = Math.floor(rnd() * arr.length); let b = a; if (arr.length > 1) while (b === a) b = Math.floor(rnd() * arr.length); return [arr[a], arr[b]]; };
  const [pv, pc] = two(minor ? st.min : st.maj), progV = jamProg(pv, key), progC = jamProg(pc, key); // verse and chorus chords
  const scale = st.modes ? jamPick(rnd, st.modes[minor ? 'min' : 'maj']) : st.scale[minor ? 'min' : 'maj'];
  const steps = st.swing ? 12 : 16, beat = 60 / bpm, bar = 4 * beat, step = bar / steps;
  // the form: [part, bars of chords]; 8-bar parts at 90 BPM and more, 4 below (a part lasts 10-20 s)
  const rep = (p, n) => { const out = []; while (out.length < n) out.push(...p); return out.slice(0, n); };
  const P = bpm >= 90 ? 8 : 4, tonic = [progV[0], progV[0]];
  const form = st.form === 'drone' ? [['verse', rep(progV, 8)]]
    : st.form === 'blues' ? [['intro', progV.slice(-4)], ['verse', progV], ['chorus', progC], ['break', rep([progV[0]], 4)], ['outro', tonic]]
      : [['intro', rep(progV, 2)], ['verse', rep(progV, P)], ['chorus', rep(progC, P)], ['verse', rep(progV, P)], ['chorus', rep(progC, P)],
        ['break', rep(progV, P >= 8 ? 4 : 2)], ['chorus', rep(progC, P)], ['outro', tonic]];
  const bars = [], sections = [];
  form.forEach(([id, bs]) => {
    sections.push({ id, a: bars.length * bar, b: (bars.length + bs.length) * bar, bars: bs.length });
    bs.forEach((ch, i) => bars.push({ ch, id, i, last: i === bs.length - 1 }));
  });
  const N = Math.round(bars.length * bar * fs);
  const sy = o.bank ? jamSampled(jamSynth(N, fs, rnd), o.bank, fs, N, rnd, o.style) : jamSynth(N, fs, rnd);
  const sounds = JAM_SOUND[st.keys] || [], vel = (ch) => (ch === '0' || ch === undefined ? 0 : (+ch) / 9);
  // what each part plays: drums (d), bass (b), keys (k), guitars (g), keys / drums / guitar level (kv, dv, gv): the verse
  // sits back so the chorus opens up, the break breathes
  const fam = st.drums && JAM_DRUMS[st.drums], gt = st.gtr && JAM_GTR[st.gtr];
  const [bV, bC] = two(JAM_BASS[st.bass]), [kV, kC] = st.keys ? two(JAM_KEYS[st.keys]) : ['', ''];
  const hold = 'X' + '-'.repeat(steps - 1), bhold = 'R' + '-'.repeat(steps - 1), q = steps / 4;
  const light = { k: '9'.padEnd(steps, '0'), h: Array.from({ length: steps }, (_, i) => (i % q ? '0' : '5')).join('') }; // the intro: hi-hat on the beats
  const PART = {
    intro: { d: fam && light, b: '', k: kV && hold, g: gt && hold, kv: 0.75, dv: 0.75, gv: 0.6 },
    verse: { d: fam && jamPick(rnd, fam.v), b: bV, k: kV, g: gt && jamPick(rnd, gt.v), kv: 0.7, dv: 0.85, gv: 0.62 },
    chorus: { d: fam && jamPick(rnd, fam.c), b: bC, k: kC, g: gt && jamPick(rnd, gt.c), kv: 1, dv: 1, gv: 1 },
    break: { d: fam && jamPick(rnd, fam.b), b: bhold, k: kV && hold, g: gt && hold, kv: 0.7, dv: 0.75, gv: 0.45 },
    outro: { d: null, b: bhold, k: kV && hold, g: gt && hold, kv: 0.9, dv: 1, gv: 0.9, end: true },
  };
  if (st.form === 'drone') Object.assign(PART.verse, { kv: 1, dv: 1, gv: 1 });
  const chords = [], flat = [];
  bars.forEach((b, bi) => b.ch.forEach((c, ci) => { const t0 = bi * bar + ci * bar / b.ch.length; flat.push({ ...c, t0, t1: t0 + bar / b.ch.length, bar: bi }); }));
  flat.forEach((c) => chords.push({ t0: c.t0, t1: c.t1, root: c.root, minor: jamMinorQ(c.q), q: jamShowQ(c.q), name: jamChordName(c) })); // name = spelled in the key
  const chordAt = (t) => { let j = 0; while (j + 1 < flat.length && flat[j + 1].t0 <= t + 1e-6) j++; return j; };
  const span = (pat, i) => { let k = 1; while (pat[i + k] === '-') k++; return k; };
  let prevMid = 0;
  const voices = flat.map((c) => { const v = jamVoice(c, prevMid); prevMid = v.reduce((a, b) => a + b, 0) / v.length; return v; });
  const human = () => (rnd() - 0.5) * 0.008; // a few ms off the grid
  const mini = steps === 12 ? ['....ss', '.....s'] : ['......ss', '.......s', '.....sss'];
  for (let bi = 0; bi < bars.length; bi++) {
    const B = bars[bi], pt = PART[B.id], dr = pt.d, endMul = pt.end ? 2 : 1, kv = pt.kv;
    if (pt.end && B.i > 0) continue; // the outro's last chord rings over its second bar
    // a fill at the end of a part, a short one now and then every 4 bars
    const fl = !fam || !st.fill || pt.end ? null : B.last && B.id !== 'intro' || (B.last && rnd() < 0.5) ? jamPick(rnd, JAM_FILL[steps])
      : B.i % 4 === 3 && rnd() < 0.5 ? jamPick(rnd, mini) : null;
    const f0 = fl ? steps - fl.length : steps, fStart = fl ? f0 + fl.search(/[^.]/) : steps;
    for (let i = 0; i < steps; i++) {
      const t = bi * bar + i * step, ci = chordAt(t), c = flat[ci], nx = flat[(ci + 1) % flat.length];
      if (fam) {
        if (i === 0 && (B.i === 0 || (B.id === 'chorus' && B.i % 4 === 0))) { // a crash where a part starts (and every 4 bars of a chorus)
          if (st.drums !== 'soft') sy.crash(t, B.id === 'chorus' || pt.end ? 0.85 : 0.65); else if (B.id === 'chorus' && B.i === 0) sy.crash(t, 0.35);
          if (pt.end) sy.kick(t, 0.9);
        }
        if (i >= fStart) {
          const ch = fl[i - f0], k = 0.55 + 0.45 * (i - fStart + 1) / (steps - fStart);
          if (ch === 's') sy.snare(t + human(), k); else if (ch === 'k') sy.kick(t, 0.9); else if ('abc'.includes(ch) && ch !== '.') sy.tom(t + human(), k, 'abc'.indexOf(ch));
          if (B.last && i === steps - 1 && ch !== 'k') sy.kick(t, 0.8);
        } else if (dr) {
          const dv = pt.dv;
          if (dr.k && vel(dr.k[i])) sy.kick(t + human(), vel(dr.k[i]) * (st.kick || 1) * (0.85 + 0.15 * dv)); // double bass: each kick softer
          if (dr.s && vel(dr.s[i])) sy.snare(t + human(), vel(dr.s[i]) * dv);
          if (dr.r && vel(dr.r[i])) sy.rim(t + human(), vel(dr.r[i]) * dv);
          if (dr.o && vel(dr.o[i])) sy.hat(t + human(), vel(dr.o[i]) * dv, true);
          else if (dr.h && vel(dr.h[i])) sy.hat(t + human(), vel(dr.h[i]) * dv, false);
          if (dr.y && vel(dr.y[i])) sy.ride(t + human(), vel(dr.y[i]) * dv);
          if (dr.x && vel(dr.x[i]) && !(i === 0 && B.i === 0)) sy.crash(t, vel(dr.x[i]) * dv);
        }
      }
      const bp = pt.b, b = bp && bp[i];
      if (b && '.-'.indexOf(b) < 0) {
        const ivs = JAM_Q[c.q] || JAM_Q[''], third = ivs[1] === 2 ? 4 : ivs[1], sev = ivs[3] && ivs[3] < 12 ? ivs[3] : 10;
        const off = { R: 0, O: 12, F: 7, 3: third, 6: 9, 7: sev }[b];
        let root = 28 + ((c.root - 4 + 12) % 12), m = root + (off || 0);
        if (b === 'A') m = 28 + ((nx.root - 4 + 12) % 12) + (nx.root === c.root ? 7 : -1);
        sy.bass(t, span(bp, i) * step * 0.92 * endMul, m, 0.95);
      }
      const gc = pt.g && pt.g[i];
      if (gc && '.-'.indexOf(gc) < 0) { // the two rhythm guitars: power chord on the chord's root, low on the neck
        const r = 40 + ((c.root - 4 + 12) % 12), mute = gc === 'M', trem = gc === 'T';
        const dur = mute ? Math.min(step * 0.85, 0.17) : trem ? step * 0.9 : span(pt.g, i) * step * 0.96 * endMul, ns = mute ? [r, r + 7] : [r, r + 7, r + 12], gv = (mute ? 0.85 : trem ? 0.8 : 1) * pt.gv;
        sy.guitar(t + human(), dur, ns, gv, mute, -1); sy.guitar(t + 0.006 + human(), dur, ns, gv, mute, 1);
      }
      const k = pt.k && pt.k[i];
      if (k === 'X') {
        const dur = span(pt.k, i) * step * (st.keys === 'stabs' || st.keys === 'comp' ? 0.6 : 0.97) * endMul, notes = voices[ci];
        sounds.forEach((snd) => {
          if (snd === 'organ') sy.keys('organ', t, dur, [notes[0] - 12, ...notes], (sounds.length > 1 ? 0.45 : st.gtr ? 0.55 : 0.9) * kv); // under the piano or the guitars: softer
          else if (snd === 'piano') sy.keys('piano', t + human(), dur, notes, 0.9 * kv);
          else if (snd === 'ep') sy.keys('ep', t + human(), dur, notes, 0.9 * kv);
          else if (snd === 'pad' && Math.abs(t - c.t0) < step / 2) sy.keys('pad', t, (c.t1 - c.t0) * 0.97 * endMul, st.keys === 'darkpad' || st.keys === 'drone' ? [notes[0] - 12, notes[0] - 5, notes[0]] : notes, (sounds.length > 1 && sounds[0] === 'ep' ? 0.5 : 0.8) * kv); // once per chord
        });
      }
      if (!pt.end && i % (steps / 8) === 0 && (sounds.includes('arp') || sounds.includes('arpScale'))) { // eighth notes on the e-piano, a bar of thought
        const e = i / (steps / 8);
        if (sounds.includes('arp')) { const v = voices[ci], seq = [0, 1, 2, v.length - 1, 2, 1, 0, 1]; sy.keys('ep', t, step * 3, [v[seq[e] % v.length] + 12], 0.45 * kv); }
        else if (rnd() < 0.55) { const sc = JAM_SCALES[scale], deg = sc[Math.floor(rnd() * sc.length)], m = 64 + ((key + deg - 4 + 12) % 12) + (rnd() < 0.3 ? 12 : 0); sy.keys('ep', t, step * 4, [m], 0.45 * kv); }
      }
    }
  }
  sy.reverb(st.wet || (st.keys === 'padarp' || st.keys === 'drone' ? 0.55 : 0.32));
  let ss = 0; for (let i = 0; i < N; i++) ss += sy.L[i] * sy.L[i] + sy.R[i] * sy.R[i];
  const g = 0.12 / Math.max(1e-6, Math.sqrt(ss / (2 * N)));
  for (let i = 0; i < N; i++) { const l = sy.L[i] * g, r = sy.R[i] * g; sy.L[i] = Math.abs(l) > 0.8 ? Math.sign(l) * (0.8 + 0.2 * Math.tanh((Math.abs(l) - 0.8) / 0.2)) : l; sy.R[i] = Math.abs(r) > 0.8 ? Math.sign(r) * (0.8 + 0.2 * Math.tanh((Math.abs(r) - 0.8) / 0.2)) : r; }
  return { L: sy.L, R: sy.R, rate: fs, chords, scale, key, minor, bars: bars.length, bpm, bar, style: o.style, sections,
    prog: progV.map((b) => b.map(jamChordName).join(' ')), progC: progC.map((b) => b.map(jamChordName).join(' ')) };
}

// --- the Jam card ---
const K_JAM = 'gitamp.jam.v1';
const JAM_BAND = { rock: 'rock', classic: 'rock', blues: 'blues', metal: 'metal', numetal: 'metal', dsbm: 'metal', funk: 'funk', pop: 'pop', shoegaze: 'rock', calm: 'ballad', drone: 'ballad' };
const JAM_SC_NAMES = { pentm: 'Molová pentatonika', pentM: 'Durová pentatonika', blues: 'Blues', minor: 'Molová (aiolská)', major: 'Durová (iónska)', dorian: 'Dórska', mixo: 'Mixolýdická', phryg: 'Frýgická', harm: 'Harmonická mol' };
const JAM = { style: 'rock', key: 9, minor: true, bpm: 0, fb: true, seed: 1, last: null, busy: false, again: null, t: 0, part: 'all', tick: 0 };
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
  else if (jamLoaded() && JAM.last) s.textContent = JAM.last.sections.length > 1 && JAM.last.progC.join() !== JAM.last.prog.join()
    ? tr('Sloha: {v} · refrén: {c} · stupnica: {s}', { v: JAM.last.prog.join(' | '), c: JAM.last.progC.join(' | '), s: tr(JAM_SC_NAMES[JAM.last.scale]) })
    : tr('Akordy: {c} · stupnica: {s}', { c: JAM.last.prog.join(' | '), s: tr(JAM_SC_NAMES[JAM.last.scale]) });
  else s.textContent = tr('Vyber štýl a tóninu a daj Hrať – Vitrium zahrá pieseň a ty do nej hráš.');
  const go = $('#jamGo'); if (go) { const on = jamLoaded() && PLY.play; go.textContent = tr(on ? 'Stop' : 'Hrať'); go.classList.toggle('on', on); }
  const st = $('#jamStudio'); if (st) st.hidden = !jamStudio() || !jamLoaded();
  const chip = $('#plJam'); if (chip) chip.classList.toggle('on', jamLoaded());
  jamPartsUi();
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
  JAM.busy = true; jamStatus(tr('Pripravujem pieseň…'));
  await new Promise((r) => setTimeout(r, 30)); // let the card show it before the work
  try {
    const bank = await jamBankGet(plRate()); // the recorded instruments, decoded the first time
    const r = jamMake({ style: JAM.style, key: JAM.key, minor: JAM.minor, bpm: JAM.bpm, seed: JAM.seed, rate: plRate(), bank });
    JAM.last = r;
    const st = JAM_STYLES[JAM.style];
    const name = tr('Jam · {st} · {k} {m} · {bpm} BPM', { st: tr(st.n), k: keySpell(JAM.key, JAM.minor)[JAM.key], m: tr(JAM.minor ? 'mol' : 'dur'), bpm: JAM.bpm });
    await plLoadPcm(name, r.L, r.R, r.rate, { jam: true, tuning: 0, key: { root: JAM.key, minor: JAM.minor }, segs: r.chords });
    if (PLY.pitch) { PLY.pitch = 0; plSend({ pitch: 0 }); }
    if (PLY.speed !== 1 && !TRN.on) trnSpeed(100);
    PLY.chOn = true; plSave();
    const pl = jamPartRange(JAM.part); plSetLoop(true, pl[0], pl[1]); // the whole song, or the part picked before
    if (JAM.part !== 'all') plSeek(pl[0]);
    if (play && !running) await jamPower(); // Hrať with the sound off: switch it on first
    if (running && play) plPlay(true);
    if (JAM.fb) { FB.root = JAM.key; FB.scale = r.scale; fbSave(); if (FB.open) { fbSync(); fbDraw(); } else fbShow(true); }
    JAM.busy = false;
    jamStatus(running ? '' : tr('Pieseň je pripravená – zapni zvuk (Zapnúť) a daj Hrať.'));
  } catch (e) { JAM.busy = false; jamStatus(tr('Pieseň sa nepodarilo pripraviť ({err}).', { err: e.message })); }
  if (JAM.again) { const a = JAM.again; JAM.again = null; jamGo(a.newSeed, a.play); }
}
async function jamPower() { // the sound is off: press Zapnúť and wait for it (a device problem shows its own message)
  const pw = $('#powerBtn'); if (!pw || running) return;
  jamStatus(tr('Zapínam zvuk…')); pw.click();
  for (let i = 0; i < 100 && !running; i++) await new Promise((r) => setTimeout(r, 100));
}
// --- the song's parts, switched live: the jump waits for the next bar line (the player's JAT / JTO, sample-exact) ---
const JAM_PARTS = [['all', 'Celá pieseň', 'Hrá celú pieseň dokola'], ['verse', 'Sloha', 'Na konci taktu prejde na slohu a opakuje ju'],
  ['chorus', 'Refrén', 'Na konci taktu prejde na refrén a opakuje ho'], ['break', 'Break', 'Na konci taktu prejde na break a opakuje ho'],
  ['fill', 'Prechod', 'Na konci taktu zahrá prechod na bicie']];
function jamSecs() { const r = JAM.last; return r && r.sections ? r.sections.map((x) => ({ ...x, a: Math.round(x.a * r.rate), b: Math.round(x.b * r.rate) })) : []; }
function jamPartRange(id, pos = -1) { // the part playing now if it is that part, else its first time in the song
  const S = jamSecs(), x = id !== 'all' && (S.find((q) => q.id === id && pos >= q.a && pos < q.b) || S.find((q) => q.id === id));
  return x ? [x.a, x.b] : [0, PLY.len];
}
async function jamPart(id) {
  const r = JAM.last; if (!r || !jamLoaded()) return;
  const S = jamSecs(); if (S.length < 2) return;
  if (id !== 'fill') JAM.part = id;
  let pos = plNow(); // in the app the engine knows the exact place (the page only hears it ~8x a second)
  if (LIVE && PLY.play) { const e = await fetch('/api/player/state').then((q) => q.json()).catch(() => null); if (e && e.loaded) pos = e.pos; }
  const barF = r.bar * r.rate, cur = S.find((x) => pos >= x.a && pos < x.b) || S[0];
  const [a, b] = jamPartRange(JAM.part, pos);
  let to = -1;
  if (id === 'fill') { if (pos < cur.b - barF - 1) to = cur.b - barF; } // the part's last bar has the fill
  else if (id !== 'all' && !(pos >= a && pos < b)) to = a;
  if (to >= 0 && PLY.play) {
    const at = Math.min(PLY.len - 64, Math.ceil((pos + 0.06 * r.rate) / barF) * barF); // the next bar line (the player reads a grain ahead)
    plSend({ jto: to, jat: at });
  } else if (to >= 0) plSeek(to);
  plSetLoop(true, a, b);
  jamPartsUi();
}
function jamPartsUi() { // which part is picked (on) and which one plays now (now)
  const row = $('#jamParts'); if (!row) return;
  const S = jamSecs(), show = jamLoaded() && S.length > 1;
  row.hidden = !show;
  clearInterval(JAM.tick); JAM.tick = 0;
  if (!show) return;
  const pos = plNow(), cur = S.find((x) => pos >= x.a && pos < x.b);
  row.querySelectorAll('button').forEach((bt) => {
    const id = bt.dataset.part;
    bt.classList.toggle('on', id === JAM.part); bt.setAttribute('aria-pressed', String(id === JAM.part));
    bt.classList.toggle('now', !!cur && cur.id === id);
    if (id === 'break') bt.hidden = !S.some((x) => x.id === 'break');
  });
  const p = $('#jamPop'); if (PLY.play && p && !p.hidden) JAM.tick = setInterval(jamPartsUi, 250);
}
function jamSoon() { // a change while the Jam plays: the same idea in the new key / style / tempo
  jamSave();
  if (!jamLoaded()) { jamStatus(); return; }
  const play = PLY.play;
  clearTimeout(JAM.t); JAM.t = setTimeout(() => jamGo(false, play), 300);
}
function jamToStudio() {
  if (!JAM.last || !jamStudio()) return;
  BAND.chords = (JAM.last.progC.join() !== JAM.last.prog.join() ? [...JAM.last.prog, ...JAM.last.progC] : JAM.last.prog).join(' | '); // verse + chorus BAND.style = JAM_BAND[JAM.style] || 'rock'; BAND.key = CH_NAMES[JAM.key]; BAND.minor = JAM.minor;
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
  p.append(head, el('p', 'tr-desc', 'Vitrium hrá celú pieseň – intro, slohy, refrény, break – a ty do nej hráš. Časť môžeš prepnúť naživo.'));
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
  const parts = el('div', 'jam-parts'); parts.id = 'jamParts'; parts.hidden = true; parts.setAttribute('role', 'group'); parts.setAttribute('aria-label', tr('Časť piesne'));
  JAM_PARTS.forEach(([id, n, t]) => {
    const b = el('button', 'small-btn', n); b.type = 'button'; b.dataset.part = id; b.title = tr(t);
    if (id === 'fill') b.classList.add('jam-fill'); else b.setAttribute('aria-pressed', 'false');
    b.addEventListener('click', () => jamPart(id)); parts.append(b);
  });
  p.append(rows, st, jo, btns, parts, stu);
  document.body.append(p);
  p.addEventListener('keydown', (e) => { if (e.key === 'Escape') { jamShow(false); chip.focus(); } });
  addEventListener('resize', popPlaceAll);
  jamSync();
}
