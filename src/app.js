// ===================== Vitrium application (UI, audio graph, presets) =====================
(() => {
'use strict';
const $ = (s, r = document) => r.querySelector(s);
const tr = I18N.tr; // texts are written in Slovak, tr() gives the current language (see i18n.js)
const clone = (o) => JSON.parse(JSON.stringify(o));
const db2lin = (db) => Math.pow(10, db / 20);
const SVGNS = 'http://www.w3.org/2000/svg';
const LS = {
  get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); return true; } catch (e) { return false; } },
  del(k) { try { localStorage.removeItem(k); } catch (e) { /* ignore */ } },
};
const K_STATE = 'gitamp.state.v2', K_STATE_V1 = 'gitamp.state.v1', K_PRESETS = 'gitamp.presets.v1', K_IR = 'gitamp.ir.v1';

function mergeDeep(base, over) {
  if (!over || typeof over !== 'object') return base;
  for (const k of Object.keys(over)) {
    const v = over[k];
    if (v && typeof v === 'object' && !Array.isArray(v) && base[k] && typeof base[k] === 'object' && !Array.isArray(base[k])) mergeDeep(base[k], v);
    else if (k in base) base[k] = Array.isArray(v) ? v.slice() : v;
  }
  return base;
}
function textOpt(text, value) { const o = document.createElement('option'); o.textContent = text; o.value = value; return o; }
// text given here is translated (tr returns it unchanged when there is no translation); for text that comes
// from outside (device names, preset names) use textContent / textOpt instead – it must never become HTML
function el(tag, cls, html) { const e = document.createElement(tag); if (cls) e.className = cls; if (html !== undefined) e.innerHTML = typeof html === 'string' ? tr(html) : html; return e; }
function sv(tag, attrs, parent) { const e = document.createElementNS(SVGNS, tag); for (const k in attrs) e.setAttribute(k, attrs[k]); if (parent) parent.appendChild(e); return e; }

// ---------------- amps ----------------
// ordered from clean to the highest gain
const AMP_LIST = [
  ['jc', 'Jazz Clean', 'Tranzistorový čistý zvuk s obrovskou rezervou (v štýle Roland JC-120) – ideálny s chorusom, pri plnom vytočení tvrdo oreže.'],
  ['usclean', 'US Clean', 'Čistý americký zvuk s veľkou rezervou (v štýle Fender Blackface), koncové elektrónky 6L6.'],
  ['tweed', 'Tweed', 'Malé americké kombo 50. rokov (v štýle Fender Tweed Deluxe): vstupná 12AY7, koncové 6V6, skoro sa zahryzne a pekne „dýcha“.'],
  ['chime', 'Brit Chime', 'Britské 2x12 kombo s „top boost“ korekciou (v štýle Vox AC30): zvonivé výšky, koncové EL84, ktoré sa skoro prebudia.'],
  ['britcrunch', 'Brit Crunch', 'Britský crunch 60. a 70. rokov (v štýle Marshall Plexi), koncové EL34.'],
  ['ods', 'Boutique OD', 'Butikový „overdrive special“ (v štýle Dumble ODS): korekcia pred skreslením, hladký, spevavý a dynamický overdrive, 6L6.'],
  ['citrus', 'Citrus', 'Britský „oranžový“ zvuk (v štýle Orange Rockerverb): hutné stredy, chlpaté skreslenie EL34.'],
  ['brit800', 'Brit 800', 'Klasický 80s rock a thrash (v štýle Marshall JCM800 so „studeným“ stupňom), koncové EL34.'],
  ['hotrod', 'Brit Hot Rod', 'Upravený britský lead (v štýle Friedman BE-100 / „hot-rod“ Marshall): stupeň navyše, tesnejšie basy, EL34.'],
  ['slo', 'Super Lead', 'Americký „super lead“ (v štýle Soldano SLO-100): hladký, spevavý kaskádový predzosilňovač, 6L6.'],
  ['calimark', 'Cali Mark', 'Kalifornský lead: tónová korekcia pred skreslením + 5-pásmový EQ (v štýle Mesa/Boogie Mark IIC+), 6L6.'],
  ['calirecto', 'Cali Recto', 'Hutný moderný zvuk, voľnejšie basy a „prepad“ napájania (v štýle Mesa/Boogie Dual Rectifier), 6L6.'],
  ['modern', 'Modern', 'Veľmi vysoký zisk a tesné basy (v štýle moderných high-gain hláv), 6L6.'],
  ['m51', 'Modern 51', 'Moderný americký high-gain (v štýle Peavey 5150): päť kaskádových stupňov, veľmi tesné basy, 6L6.'],
  ['german', 'German HG', 'Nemecký high-gain (v štýle Engl / Diezel): tesný, stredový, s veľkým koncovým stupňom 6550.'],
];
const MODEL_MIGRATE = { clean: 'usclean', crunch: 'britcrunch', lead: 'calimark' };
// background glow colours per amp (liquid glass look)
const AMP_TINT = {
  jc: ['#2aa7e0', '#55657d'], usclean: ['#1f7fd1', '#0fa3a0'], tweed: ['#c98b3c', '#6e4320'], chime: ['#d9a632', '#8f1f3a'],
  britcrunch: ['#d2802a', '#7a3412'], ods: ['#219c8e', '#3b2a78'], citrus: ['#f07a18', '#93300f'], brit800: ['#c9302a', '#5b2378'],
  hotrod: ['#e0204f', '#4b1fa0'], slo: ['#c2620e', '#1f3d93'], calimark: ['#7c46ea', '#c92e5d'], calirecto: ['#a3163c', '#3e2290'],
  modern: ['#0f9486', '#2448b8'], m51: ['#d42020', '#2a1a4a'], german: ['#2a6ed8', '#24384f'],
};

// ---------------- default settings ----------------
const MIC_DEF = { on: true, type: 'd57', x: 0.25, y: 0.08, dist: 0.01, tilt: 0, back: false, spk: 0, level: 0, invert: false };
const DEFAULT = {
  io: { inputId: '', outputId: '', channel: 'L', liveApi: '', liveIn: '', liveOut: '', liveInName: '', liveOutName: '', liveFrames: 0, directSeen: false, setupShown: false, keepAwake: true },
  ui: { glow: true, scale: 100 },
  input: { gain: 0 },
  gate: { on: true, thresh: -62, release: 80 },
  comp: { on: false, sustain: 4, attack: 10, level: 0 },
  drive: { on: false, mode: 'od', drive: 3, tone: 5, level: 6 },
  amp: { model: 'brit800', gain: 5, bass: 5, mid: 5, treble: 5, presence: 5, depth: 4, master: 5, level: 5, pa: 'auto', geq: [0, 0, 0, 0, 0] },
  cab: {
    mode: 'sim', cab: '4x12', speaker: 'v30', align: true, lowCut: 40, highCut: 12000, irLevel: 0,
    micA: { ...MIC_DEF },
    micB: { ...MIC_DEF, on: false, type: 'r121', x: 0.45, y: -0.1, dist: 0.04, level: -3 },
    room: { on: false, level: -12, size: 'medium', dist: 2 },
  },
  wah: { on: false, mode: 'wah', pedal: 5, q: 6, rate: 1, mix: 100 },
  pitch: { on: false, mode: 'octdown', interval: 7, mix: 50 },
  eq: { on: false, bands: [0, 0, 0, 0, 0, 0, 0], level: 0 },
  doubler: { on: false, width: 80, time: 18 },
  mod: { on: false, mode: 'chorus', rate: 0.8, depth: 5, mix: 5 },
  delay: { on: false, mode: 'stereo', time: 380, feedback: 30, mix: 25, tone: 6 },
  reverb: { on: true, mode: 'hall', decay: 1.8, predelay: 15, tone: 6, mix: 15 },
  looper: { level: 100 },
  master: { volume: -8 },
};
const PRESET_KEYS = ['gate', 'comp', 'wah', 'pitch', 'drive', 'amp', 'cab', 'eq', 'doubler', 'mod', 'delay', 'reverb'];

// ---------------- factory presets ----------------
const M = (o) => ({ ...MIC_DEF, ...o });
const METAL_CAB = (o) => ({ mode: 'sim', cab: '4x12', speaker: 'v30', align: true, lowCut: 80, highCut: 9000, micB: { on: false }, room: { on: false }, ...o });
// compact helpers for presets: a cabinet, an amp, and every pedal switched off
const CAB = (cab, speaker, o) => ({ mode: 'sim', cab, speaker, align: true, lowCut: 60, highCut: 10000, micA: M({ x: 0.3 }), micB: { on: false }, room: { on: false }, ...o });
const A = (model, gain, bass, mid, treble, presence, depth, master, level, extra) => ({ model, gain, bass, mid, treble, presence, depth, master, level, pa: 'auto', geq: [0, 0, 0, 0, 0], ...extra });
const OFF = { gate: { on: false }, comp: { on: false }, wah: { on: false }, pitch: { on: false }, drive: { on: false }, eq: { on: false }, doubler: { on: false }, mod: { on: false }, delay: { on: false }, reverb: { on: false } };
const FACTORY = [
  { cat: 'thrash', name: 'Metallica – Master of Puppets (štýl)',
    desc: 'Predzosilňovač v štýle Mesa/Boogie Mark IIC+ do koncového stupňa s EL34 – viaceré zdroje uvádzajú Mark IIC+ ako predzosilňovač do koncového stupňa Marshall JCM800. V-tvar EQ (hore 80 Hz, dole 750 Hz) je odhad z návodov fanúšikov. Ladenie: E štandard.',
    p: { gate: { on: true, thresh: -58, release: 60 }, drive: { on: false },
      amp: { model: 'calimark', pa: 'EL34', gain: 7, bass: 4, mid: 3.5, treble: 6.5, presence: 6, depth: 5, master: 5, level: 5, geq: [6, 0, -6, 4, 5] },
      cab: METAL_CAB({ micA: M({ x: 0.22, y: 0.05 }) }), doubler: { on: true, width: 85, time: 17 }, reverb: { on: true, decay: 1.2, mix: 7 } } },
  { cat: 'thrash', name: 'Megadeth – 80s thrash (štýl)',
    desc: "Zosilňovač v štýle Marshall JCM800 – JCM800 2203 sa podľa sekundárnych zdrojov spája s prvými albumami, okolo roku 1990 aj koncový zosilňovač VHT. Overdrive pred zosilňovačom tu len sťahuje basy; zdroje ho neuvádzajú.",
    p: { gate: { on: true, thresh: -58, release: 60 }, drive: { on: true, mode: 'od', drive: 1, tone: 6, level: 8 },
      amp: { model: 'brit800', pa: 'auto', gain: 7.5, bass: 5, mid: 6.5, treble: 6.5, presence: 6.5, depth: 5, master: 5, level: 5 },
      cab: METAL_CAB({ speaker: 't75', micA: M({ x: 0.3, y: 0.1 }) }), doubler: { on: true, width: 80, time: 19 }, reverb: { on: true, decay: 1.3, mix: 8 } } },
  { cat: 'extreme', name: 'Death – Chuck Schuldiner (štýl)',
    desc: 'Zosilňovač v štýle Marshall JCM800 (na turné v roku 1990 je vidieť JCM800 2210) s overdrive pedálom pred zosilňovačom (pedál je údaj z fanúšikovského zdroja). Ladenie podľa zdrojov E štandard alebo D štandard.',
    p: { gate: { on: true, thresh: -56, release: 50 }, drive: { on: true, mode: 'od', drive: 2, tone: 5.5, level: 7 },
      amp: { model: 'brit800', pa: 'auto', gain: 8.5, bass: 5, mid: 6, treble: 6, presence: 6.5, depth: 4, master: 5, level: 5 },
      cab: METAL_CAB({ micA: M({ x: 0.3, y: -0.05 }) }), doubler: { on: true, width: 80, time: 18 }, reverb: { on: true, decay: 1.2, mix: 8 } } },
  { cat: 'extreme', name: 'Death – sólo s chorusom (štýl)',
    desc: 'Rovnaký základ ako Death + jemný chorus, delay a reverb na sóla (chorus na sólach uvádzajú fanúšikovské zdroje).',
    p: { gate: { on: true, thresh: -60, release: 80 }, drive: { on: true, mode: 'od', drive: 2.5, tone: 6, level: 7 },
      amp: { model: 'brit800', pa: 'auto', gain: 8.5, bass: 4.5, mid: 6.5, treble: 6, presence: 6, depth: 4, master: 5.5, level: 5.5 },
      cab: METAL_CAB({ micA: M({ x: 0.3, y: -0.05 }) }), mod: { on: true, mode: 'chorus', rate: 0.6, depth: 4, mix: 3 },
      delay: { on: true, mode: 'stereo', time: 380, feedback: 25, mix: 18, tone: 5 }, reverb: { on: true, decay: 2, mix: 15 } } },
  { cat: 'modern', name: 'Deftones – Around the Fur (štýl)',
    desc: 'Stephen Carpenter podľa rozhovoru používal predzosilňovač ADA MP-1 a koncový zosilňovač Marshall (EL34). ADA tu nie je presne namodelovaný – je to priblíženie hutného, tmavého zvuku. Neskôr hral na 7- a 8-strunových gitarách v nízkom ladení.',
    p: { gate: { on: true, thresh: -56, release: 70 }, drive: { on: false },
      amp: { model: 'modern', pa: 'EL34', gain: 6, bass: 6.5, mid: 4, treble: 5.5, presence: 5, depth: 6, master: 5.5, level: 5 },
      cab: METAL_CAB({ highCut: 8000, micA: M({ x: 0.35, y: 0.1 }), micB: M({ on: true, type: 'r121', x: 0.3, y: -0.15, dist: 0.03, level: -4 }) }),
      doubler: { on: true, width: 90, time: 20 }, reverb: { on: true, decay: 1.6, mix: 10 } } },
  { cat: 'modern', name: 'Deftones – White Pony (štýl)',
    desc: 'Zdroje uvádzajú Mesa/Boogie Dual Rectifier, ale priamo od kapely som to potvrdené nenašiel – ber to ako odhad. White Pony je nahratý na 7-strunovej gitare.',
    p: { gate: { on: true, thresh: -56, release: 70 }, drive: { on: false },
      amp: { model: 'calirecto', pa: 'auto', gain: 7, bass: 6, mid: 4.5, treble: 6, presence: 6, depth: 7, master: 5, level: 5 },
      cab: METAL_CAB({ micA: M({ x: 0.28, y: 0.12 }) }), doubler: { on: true, width: 90, time: 21 }, reverb: { on: true, decay: 1.8, mix: 12 } } },
  { cat: 'modern', name: 'Deftones – čisté s chorusom (štýl)',
    desc: 'Všeobecný štartovací bod pre atmosférické čisté pasáže: čistý zosilňovač, chorus, delay a priestor.',
    p: { gate: { on: true, thresh: -66, release: 120 }, comp: { on: true, sustain: 4 },
      amp: { model: 'usclean', pa: 'auto', gain: 4, bass: 5.5, mid: 5, treble: 6, presence: 5.5, depth: 3, master: 5, level: 5 },
      cab: { mode: 'sim', cab: '2x12o', speaker: 'jensen', lowCut: 60, highCut: 11000, micA: M({ x: 0.35, y: 0.05, dist: 0.03 }), micB: { on: false }, room: { on: true, level: -14, size: 'medium', dist: 2 } },
      mod: { on: true, mode: 'chorus', rate: 0.5, depth: 6, mix: 5 }, delay: { on: true, mode: 'pingpong', time: 450, feedback: 40, mix: 25, tone: 4 },
      reverb: { on: true, decay: 3.5, predelay: 25, tone: 5, mix: 30 } } },
  { cat: 'modern', name: 'Moderný metal (tesný)',
    desc: 'Všeobecný moderný metal: overdrive ako „tightener“ (drive 0, level hore) pred zosilňovačom s vysokým ziskom.',
    p: { gate: { on: true, thresh: -55, release: 50 }, drive: { on: true, mode: 'od', drive: 0, tone: 6, level: 8 },
      amp: { model: 'modern', pa: 'auto', gain: 6.5, bass: 6, mid: 5, treble: 6, presence: 6, depth: 5, master: 5, level: 5 },
      cab: METAL_CAB({ micA: M({ x: 0.25, y: 0.05 }), micB: M({ on: true, type: 'd421', x: 0.5, y: 0.1, dist: 0.02, level: -6 }) }),
      doubler: { on: true, width: 90, time: 18 }, reverb: { on: true, decay: 1.2, mix: 6 } } },
  { cat: 'clean', name: 'Čistý (Clean)', desc: 'Čistý americký zvuk s jemným kompresorom, chorusom a priestorom.',
    p: { comp: { on: true, sustain: 3 }, amp: { model: 'usclean', gain: 4, bass: 5.5, mid: 4.5, treble: 6, presence: 5.5, depth: 3, master: 5, level: 5 },
      cab: { mode: 'sim', cab: '2x12o', speaker: 'jensen', lowCut: 40, highCut: 12000, micA: M({ x: 0.3, dist: 0.02 }), micB: { on: false }, room: { on: false } },
      mod: { on: true, mode: 'chorus', rate: 0.7, depth: 4, mix: 4 }, reverb: { on: true, decay: 2.2, mix: 22 } } },
  { cat: 'rock', name: 'Blues crunch', desc: 'Britský crunch, overdrive na jemné dotlačenie.',
    p: { drive: { on: true, mode: 'od', drive: 2, tone: 5, level: 6 }, amp: { model: 'britcrunch', gain: 4, bass: 5, mid: 6, treble: 5.5, presence: 5, depth: 4, master: 6, level: 5 },
      cab: { mode: 'sim', cab: '2x12c', speaker: 'greenback', lowCut: 50, highCut: 11000, micA: M({ x: 0.35 }), micB: { on: false }, room: { on: false } }, reverb: { on: true, decay: 1.6, mix: 15 } } },
  { cat: 'rock', name: 'Classic rock', desc: 'Britský zosilňovač vytočený do klasického rockového skreslenia.',
    p: { amp: { model: 'britcrunch', gain: 8, bass: 5.5, mid: 6.5, treble: 6, presence: 6, depth: 4, master: 6.5, level: 5 },
      cab: { mode: 'sim', cab: '4x12', speaker: 'greenback', lowCut: 60, highCut: 10000, micA: M({ x: 0.3 }), micB: { on: false }, room: { on: true, level: -18, size: 'medium', dist: 2 } }, reverb: { on: true, decay: 1.4, mix: 12 } } },
  { cat: 'other', name: 'Lead sólo', desc: 'Spevavé sólo: Mark-štýl s mierne vyzdvihnutými stredmi, delay a reverb.',
    p: { drive: { on: true, mode: 'od', drive: 1.5, tone: 5.5, level: 7 }, amp: { model: 'calimark', gain: 7, bass: 4.5, mid: 6, treble: 5.5, presence: 5.5, depth: 4, master: 5, level: 5, geq: [2, 0, 2, 3, 1] },
      cab: METAL_CAB({ micA: M({ x: 0.3 }) }), delay: { on: true, mode: 'stereo', time: 420, feedback: 28, mix: 22, tone: 5 }, reverb: { on: true, decay: 2, mix: 18 } } },
  { cat: 'clean', name: 'Ambient', desc: 'Čistý zvuk do veľkého priestoru: ping-pong delay a dlhý reverb.',
    p: { comp: { on: true, sustain: 5 }, amp: { model: 'usclean', gain: 3.5, bass: 5, mid: 5, treble: 6.5, presence: 5, depth: 3, master: 5, level: 5 },
      cab: { mode: 'sim', cab: '2x12o', speaker: 'jensen', lowCut: 50, highCut: 12000, micA: M({ x: 0.3, dist: 0.03 }), micB: { on: false }, room: { on: true, level: -12, size: 'large', dist: 3 } },
      mod: { on: true, mode: 'chorus', rate: 0.4, depth: 6, mix: 5 }, delay: { on: true, mode: 'pingpong', time: 520, feedback: 55, mix: 35, tone: 4 },
      reverb: { on: true, decay: 6, predelay: 40, tone: 5, mix: 40 } } },
  { cat: 'rock', name: 'Fuzz 70s', desc: 'Fuzz pedál do britského zosilňovača a phaser.',
    p: { drive: { on: true, mode: 'fuzz', drive: 7, tone: 6, level: 5 }, amp: { model: 'britcrunch', gain: 3, bass: 5.5, mid: 5.5, treble: 5, presence: 5, depth: 4, master: 6, level: 5 },
      cab: { mode: 'sim', cab: '2x12c', speaker: 'greenback', lowCut: 50, highCut: 10000, micA: M({ x: 0.4 }), micB: { on: false }, room: { on: false } },
      mod: { on: true, mode: 'phaser', rate: 0.5, depth: 7, mix: 6 }, reverb: { on: true, decay: 1.5, mix: 15 } } },
  // ---- rock & blues band styles ----
  { cat: 'rock', name: 'Queen – Brian May (štýl)',
    desc: 'Zosilňovač v štýle Vox AC30 s treble boosterom pred ním – Brian May podľa mnohých zdrojov hrá na AC30 s boosterom v štýle Rangemaster (a s vlastnou gitarou Red Special). Delay je priblíženie.',
    p: { drive: { on: true, mode: 'boost', drive: 6, tone: 9, level: 6 }, amp: { model: 'chime', gain: 7, bass: 4, mid: 6, treble: 6.5, presence: 6, depth: 2, master: 7, level: 3.5 },
      cab: { mode: 'sim', cab: '2x12o', speaker: 'blue', lowCut: 70, highCut: 10000, micA: M({ x: 0.3, dist: 0.02 }), micB: { on: false }, room: { on: true, level: -18, size: 'medium', dist: 2 } },
      delay: { on: true, mode: 'stereo', time: 800, feedback: 30, mix: 18, tone: 5 }, reverb: { on: true, mode: 'room', decay: 1.2, mix: 12 } } },
  { cat: 'rock', name: 'Hendrix – fuzz a vibe (štýl)',
    desc: 'Fuzz pedál, „vibe“ efekt a britský zosilňovač – Jimi Hendrix ich podľa zdrojov kombinoval (Fuzz Face, Uni-Vibe, Marshall), napríklad na Band of Gypsys. Nastavenia sú odhad.',
    p: { drive: { on: true, mode: 'fuzz', drive: 7, tone: 6, level: 6 }, amp: { model: 'britcrunch', gain: 6, bass: 5, mid: 6, treble: 6, presence: 6, depth: 4, master: 7, level: 5 },
      cab: { mode: 'sim', cab: '4x12', speaker: 'greenback', lowCut: 60, highCut: 10000, micA: M({ x: 0.3 }), micB: { on: false }, room: { on: true, level: -16, size: 'medium', dist: 2 } },
      mod: { on: true, mode: 'univibe', rate: 1.2, depth: 7, mix: 6 }, reverb: { on: true, mode: 'room', decay: 1.2, mix: 10 } } },
  { cat: 'rock', name: 'Pink Floyd – Gilmour sólo (štýl)',
    desc: 'Fuzz so sustainom (v štýle Big Muff) do čistého zosilňovača s veľkou rezervou, delay a sála – David Gilmour podľa zdrojov používal Big Muff a zosilňovače Hiwatt; Hiwatt tu nie je, je to priblíženie.',
    p: { drive: { on: true, mode: 'muff', drive: 6, tone: 5, level: 4 }, amp: { model: 'usclean', gain: 5, bass: 5, mid: 6, treble: 6, presence: 5, depth: 3, master: 6, level: 3.5 },
      cab: { mode: 'sim', cab: '4x12', speaker: 'creamback', lowCut: 60, highCut: 9500, micA: M({ x: 0.28 }), micB: { on: false }, room: { on: false } },
      delay: { on: true, mode: 'analog', time: 440, feedback: 35, mix: 25, tone: 5 }, reverb: { on: true, mode: 'hall', decay: 3, predelay: 30, mix: 22 } } },
  { cat: 'rock', name: 'Van Halen – brown sound (štýl)',
    desc: 'Britský zosilňovač vytočený naplno, jemný phaser a páskový delay – Eddie Van Halen podľa zdrojov hral na Marshall Super Lead (napätie stiahnuté variakom), s phaserom MXR a Echoplexom. Priblíženie.',
    p: { amp: { model: 'britcrunch', gain: 9, bass: 6, mid: 6.5, treble: 7, presence: 6, depth: 5, master: 8, level: 7 },
      cab: { mode: 'sim', cab: '4x12', speaker: 'greenback', lowCut: 70, highCut: 9500, micA: M({ x: 0.3 }), micB: { on: false }, room: { on: true, level: -16, size: 'large', dist: 3 } },
      mod: { on: true, mode: 'phaser', rate: 0.6, depth: 5, mix: 4 }, delay: { on: true, mode: 'tape', time: 330, feedback: 20, mix: 15, tone: 5 }, reverb: { on: true, mode: 'plate', decay: 1.6, mix: 14 } } },
  { cat: 'rock', name: 'Tweed blues',
    desc: 'Malé tweed kombo vytočené do crunchu – hrá podľa sily úderu: jemne čisto, naplno sa zahryzne. Neil Young podľa zdrojov roky hrá na Fender Deluxe z 50. rokov.',
    p: { amp: { model: 'tweed', gain: 6.5, bass: 5, mid: 6, treble: 6, presence: 5, depth: 3, master: 6, level: 5 },
      cab: { mode: 'sim', cab: '1x12o', speaker: 'jensen', lowCut: 50, highCut: 11000, micA: M({ x: 0.35, dist: 0.03 }), micB: { on: false }, room: { on: true, level: -16, size: 'small', dist: 1.5 } },
      reverb: { on: true, mode: 'room', decay: 1, mix: 12 } } },
  // ---- more metal ----
  { cat: 'modern', name: 'Modern 51 – riff',
    desc: 'Moderný high-gain v štýle Peavey 5150 s overdrive pedálom ako „tightenerom“ – bežná zostava v metale od 90. rokov.',
    p: { gate: { on: true, thresh: -54, release: 50 }, drive: { on: true, mode: 'od', drive: 0, tone: 6, level: 8 },
      amp: { model: 'm51', pa: 'auto', gain: 6, bass: 6, mid: 5, treble: 6.5, presence: 6, depth: 6, master: 5, level: 5 },
      cab: METAL_CAB({ micA: M({ x: 0.25, y: 0.05 }) }), doubler: { on: true, width: 90, time: 18 }, reverb: { on: true, mode: 'room', decay: 1, mix: 6 } } },
  { cat: 'modern', name: 'German HG – rytmus',
    desc: 'Tesný, stredový nemecký high-gain (v štýle Engl / Diezel) na rytmické riffy.',
    p: { gate: { on: true, thresh: -55, release: 50 }, amp: { model: 'german', pa: 'auto', gain: 6, bass: 5.5, mid: 6, treble: 6, presence: 6, depth: 5, master: 5, level: 5 },
      cab: METAL_CAB({ speaker: 'v30', micA: M({ x: 0.3, y: 0.05 }) }), doubler: { on: true, width: 85, time: 19 }, reverb: { on: true, mode: 'room', decay: 1, mix: 6 } } },
  // ---- other sounds ----
  { cat: 'other', name: 'Super Lead sólo', desc: 'Spevavé, hladké sólo v štýle Soldano SLO-100 s delayom a sálou.',
    p: { amp: { model: 'slo', gain: 7, bass: 5, mid: 6.5, treble: 6, presence: 5.5, depth: 4, master: 5, level: 5 },
      cab: METAL_CAB({ highCut: 9500, micA: M({ x: 0.3 }) }), delay: { on: true, mode: 'stereo', time: 420, feedback: 30, mix: 22, tone: 5 }, reverb: { on: true, mode: 'hall', decay: 2, mix: 16 } } },
  { cat: 'other', name: 'Boutique OD sólo', desc: 'Hladký, spevavý overdrive v štýle Dumble ODS – dynamický lead, ktorý sa vyčistí ubraním hlasitosti na gitare.',
    p: { amp: { model: 'ods', gain: 7, bass: 5, mid: 6, treble: 5.5, presence: 5, depth: 3, master: 6, level: 4.5 },
      cab: { mode: 'sim', cab: '2x12o', speaker: 'creamback', lowCut: 60, highCut: 10000, micA: M({ x: 0.3, dist: 0.02 }), micB: { on: false }, room: { on: true, level: -18, size: 'medium', dist: 2 } },
      delay: { on: true, mode: 'analog', time: 380, feedback: 25, mix: 18, tone: 5 }, reverb: { on: true, mode: 'plate', decay: 1.8, mix: 15 } } },
  { cat: 'clean', name: 'Jazz čistý (chorus)', desc: 'Tranzistorový čistý zvuk so stereo chorusom – klasická kombinácia na jazz, funk a čisté arpeggiá.',
    p: { amp: { model: 'jc', gain: 4, bass: 5, mid: 5, treble: 6, presence: 5, depth: 2, master: 5, level: 7.5 },
      cab: { mode: 'sim', cab: '2x12o', speaker: 'jensen', lowCut: 40, highCut: 12000, micA: M({ x: 0.3, dist: 0.03 }), micB: { on: false }, room: { on: false } },
      mod: { on: true, mode: 'chorus', rate: 0.6, depth: 6, mix: 5 }, reverb: { on: true, mode: 'hall', decay: 2, mix: 18 } } },
  { cat: 'clean', name: 'Funk auto-wah', desc: 'Auto-wah, ktorý reaguje na silu úderu, kompresor a čistý zosilňovač – na funkové „čikanie“.',
    p: { comp: { on: true, sustain: 5, attack: 5 }, wah: { on: true, mode: 'autowah', pedal: 6, q: 7, mix: 100 },
      amp: { model: 'usclean', gain: 4, bass: 4.5, mid: 5, treble: 6.5, presence: 6, depth: 2, master: 5, level: 5.5 },
      cab: { mode: 'sim', cab: '2x12o', speaker: 'jensen', lowCut: 70, highCut: 11000, micA: M({ x: 0.3, dist: 0.02 }), micB: { on: false }, room: { on: false } }, reverb: { on: true, mode: 'room', decay: 0.8, mix: 8 } } },
  { cat: 'clean', name: 'Surf (pružinový reverb)', desc: 'Čistý americký zosilňovač s výrazným pružinovým reverbom a tremolom – surf rock používal Fender zosilňovače a samostatné pružinové reverb jednotky.',
    p: { amp: { model: 'usclean', gain: 5, bass: 4.5, mid: 5, treble: 7, presence: 6, depth: 2, master: 5, level: 5.5 },
      cab: { mode: 'sim', cab: '2x12o', speaker: 'jensen', lowCut: 60, highCut: 12000, micA: M({ x: 0.3, dist: 0.02 }), micB: { on: false }, room: { on: false } },
      mod: { on: true, mode: 'tremolo', rate: 5, depth: 4, mix: 5 }, reverb: { on: true, mode: 'spring', decay: 2.5, predelay: 0, tone: 7, mix: 35 } } },
  { cat: 'rock', name: 'Rotačný reproduktor – blues', desc: 'Crunch cez rotačný reproduktor: tempo (Rate) okolo 0,8 Hz je pomalý chorál, okolo 6 Hz rýchle tremolo.',
    p: { amp: { model: 'citrus', gain: 3.5, bass: 5, mid: 6, treble: 5.5, presence: 5, depth: 3, master: 6, level: 5 },
      cab: { mode: 'sim', cab: '2x12c', speaker: 'greenback', lowCut: 60, highCut: 10000, micA: M({ x: 0.35 }), micB: { on: false }, room: { on: true, level: -16, size: 'medium', dist: 2 } },
      mod: { on: true, mode: 'rotary', rate: 0.8, depth: 7, mix: 8 }, reverb: { on: true, mode: 'room', decay: 1.2, mix: 10 } } },
  { cat: 'alt', name: 'Shoegaze stena (shimmer)', desc: 'Hustá stena zvuku: sustain fuzz, chorus a shimmer reverb, ktorý pridáva oktávu navrchu.',
    p: { drive: { on: true, mode: 'muff', drive: 7, tone: 4, level: 6 }, amp: { model: 'chime', gain: 5, bass: 5, mid: 5, treble: 5, presence: 5, depth: 3, master: 6, level: 3 },
      cab: { mode: 'sim', cab: '2x12o', speaker: 'blue', lowCut: 60, highCut: 9000, micA: M({ x: 0.4, dist: 0.03 }), micB: { on: false }, room: { on: false } },
      mod: { on: true, mode: 'chorus', rate: 0.4, depth: 7, mix: 6 }, delay: { on: true, mode: 'reverse', time: 600, feedback: 30, mix: 20, tone: 5 },
      reverb: { on: true, mode: 'shimmer', decay: 6, predelay: 30, tone: 6, mix: 45 } } },
  { cat: 'other', name: 'Oktávový fuzz – sólo', desc: 'Oktávový fuzz pridáva tón o oktávu vyššie – najlepšie znie na vyšších polohách bližšie k telu gitary.',
    p: { drive: { on: true, mode: 'octfuzz', drive: 6, tone: 6, level: 6 }, amp: { model: 'britcrunch', gain: 5, bass: 5, mid: 6, treble: 5.5, presence: 5, depth: 4, master: 6, level: 4 },
      cab: { mode: 'sim', cab: '4x12', speaker: 'greenback', lowCut: 70, highCut: 9500, micA: M({ x: 0.3 }), micB: { on: false }, room: { on: false } }, reverb: { on: true, mode: 'room', decay: 1.2, mix: 10 } } },
  { cat: 'other', name: 'Oktáva dole (basa)', desc: 'Oktáva dole primiešaná k gitare – hrubý zvuk ako gitara s basou naraz.',
    p: { pitch: { on: true, mode: 'octdown', mix: 50 }, amp: { model: 'brit800', gain: 5, bass: 5, mid: 6, treble: 6, presence: 5, depth: 5, master: 5, level: 6 },
      cab: METAL_CAB({ micA: M({ x: 0.3 }) }), reverb: { on: true, mode: 'room', decay: 1, mix: 8 } } },
  // ---- band styles and sounds added for the public release ----
  { cat: 'basic', name: "Prázdny – všetko vypnuté",
    desc: "Čistý štart: všetky pedále a efekty vypnuté, neutrálny čistý zosilňovač a reprobox. Odtiaľto si poskladaj vlastný zvuk a ulož ho cez „Uložiť ako…“.",
    p: { ...OFF, amp: A('usclean', 3, 5, 5, 5, 5, 3, 5, 8.5), cab: CAB('2x12o', 'jensen', { lowCut: 40, highCut: 12000 }) } },
  { cat: 'thrash', name: "Slayer – Reign in Blood (štýl)",
    desc: "Slayer nahrali Reign in Blood na zosilňovačoch Marshall JCM800 2203 s reproboxmi Marshall 4x12, bez veľa ďalšej aparatúry (jeden zdroj spomína ekvalizér Boss na stredy). Tu JCM800 vytočený naplno so stredmi posunutými ekvalizérom – rýchle, ostré a suché. Overdrive pedál zdroje nepotvrdzujú, preto tu nie je.",
    p: { gate: { on: true, thresh: -55, release: 45 }, amp: A('brit800', 9, 6, 5, 7, 7, 5, 5, 5), cab: METAL_CAB({ micA: M({ x: 0.22, y: 0.05 }) }), doubler: { on: true, width: 85, time: 17 }, eq: { on: true, bands: [0, 0, 1.5, 3, 1.5, 0, 0], level: -1 }, reverb: { on: true, mode: 'room', decay: 0.9, mix: 6 } } },
  { cat: 'thrash', name: "Metallica – …And Justice for All (štýl)",
    desc: "James Hetfield hral na Mesa/Boogie Mark IIC+; zdroje opisujú grafický ekvalizér so stredmi (okolo 750 Hz) stiahnutými takmer na minimum. Suchý, tesný zvuk s vyhĺbenými stredmi.",
    p: { gate: { on: true, thresh: -55, release: 50 }, amp: A('calimark', 7.5, 4, 2.5, 7, 6.5, 4, 5, 4, { pa: 'EL34', geq: [4, 1, -9, 5, 6] }), cab: METAL_CAB({ highCut: 9500, micA: M({ x: 0.2, y: 0.05 }) }), doubler: { on: true, width: 90, time: 16 }, reverb: { on: false } } },
  { cat: 'thrash', name: "Metallica – Black Album (štýl)",
    desc: "Hetfield v rozhovore z roku 1991 hovorí o tom istom Mesa/Boogie Mark II ako na predošlých albumoch, zmiešanom s upraveným Marshallom; producent Bob Rock pridal stredy a nahral tri gitarové stopy (vľavo, vpravo, v strede). Väčšina skladieb je v E štandard (Sad But True v D).",
    p: { gate: { on: true, thresh: -56, release: 60 }, amp: A('calimark', 7, 5.5, 6.5, 6, 5.5, 5, 5, 5, { geq: [3, 1, -1, 2, 3] }), cab: METAL_CAB({ micA: M({ x: 0.28, y: 0.08 }), micB: M({ on: true, type: 'r121', x: 0.35, y: -0.1, dist: 0.03, level: -5 }), room: { on: true, level: -18, size: 'large', dist: 3 } }), doubler: { on: true, width: 90, time: 19 }, reverb: { on: true, mode: 'room', decay: 1.2, mix: 8 } } },
  { cat: 'thrash', name: "Megadeth – Rust in Peace (štýl)",
    desc: "Pri Rust in Peace zdroje uvádzajú predzosilňovač Hafler Triple Giant (návrh Reinholda Bognera) s koncovými zosilňovačmi VHT a v štúdiu aj Soldano SLO-100. Tu priblíženie upraveným britským zosilňovačom: spevavý, stredový a presný thrash.",
    p: { gate: { on: true, thresh: -56, release: 50 }, drive: { on: true, mode: 'od', drive: 0.5, tone: 6, level: 7.5 }, amp: A('hotrod', 6.5, 5, 6.5, 6.5, 6, 4, 5, 4.5), cab: METAL_CAB({ speaker: 't75', micA: M({ x: 0.25 }) }), doubler: { on: true, width: 85, time: 18 }, reverb: { on: true, mode: 'plate', decay: 1.2, mix: 8 } } },
  { cat: 'thrash', name: "Anthrax – Among the Living (štýl)",
    desc: "Scott Ian nahral Among the Living na Marshalli JCM800 z roku 1982 s pedálom TC Electronic Booster ako boostom (gitary so snímačom Seymour Duncan JB). Tu JCM800 s boostom, tesné basy a výrazné stredy.",
    p: { gate: { on: true, thresh: -55, release: 45 }, drive: { on: true, mode: 'od', drive: 1, tone: 6, level: 8 }, amp: A('brit800', 8, 5.5, 6.5, 6.5, 6.5, 4.5, 5, 5), cab: METAL_CAB({ micA: M({ x: 0.25, y: 0.05 }) }), doubler: { on: true, width: 90, time: 17 }, reverb: { on: true, mode: 'room', decay: 0.9, mix: 6 } } },
  { cat: 'thrash', name: "Exodus – Bonded by Blood (štýl)",
    desc: "Gary Holt: pred nahrávaním Bonded by Blood sa mu pokazil Marshall, tak hral na hlave Hiwatt s dvoma pedálmi Boss Super Overdrive (level naplno, drive na nule); neskôr v 80. rokoch JCM800 so Super Overdrive. Tu zosilňovač s veľkou rezervou, ktorý tlačí silný overdrive.",
    p: { gate: { on: true, thresh: -55, release: 45 }, drive: { on: true, mode: 'od', drive: 6, tone: 6.5, level: 8 }, amp: A('britcrunch', 6.5, 5, 6.5, 6.5, 6, 4, 6, 3.8), cab: METAL_CAB({ micA: M({ x: 0.22, y: 0.04 }) }), doubler: { on: true, width: 85, time: 17 }, reverb: { on: true, mode: 'room', decay: 0.9, mix: 6 } } },
  { cat: 'thrash', name: "Kreator / Sodom – nemecký thrash (štýl)",
    desc: "Surový, ostrý a rýchly teutónsky thrash. Aparatúra Kreatoru z 80. rokov nie je zdokumentovaná; Mille Petrozza dnes hrá na vlastnom podpisovom zosilňovači ENGL (Extreme Aggression). Tu nemecký high-gain s ostrými výškami – priblíženie.",
    p: { gate: { on: true, thresh: -54, release: 40 }, amp: A('german', 7, 5, 5.5, 7.5, 7, 4, 5, 5), cab: METAL_CAB({ highCut: 9500, micA: M({ x: 0.2 }) }), doubler: { on: true, width: 80, time: 16 }, reverb: { on: true, mode: 'room', decay: 0.8, mix: 7 } } },
  { cat: 'thrash', name: "Sepultura – Arise (štýl)",
    desc: "Hutný, tmavší brazílsky thrash s nádychom death metalu. Arise nahrali v štúdiu Morrisound (Tampa) s producentom Scottom Burnsom; presná aparatúra nie je zdokumentovaná, takže je to priblíženie.",
    p: { gate: { on: true, thresh: -55, release: 50 }, amp: A('modern', 6.5, 6.5, 4.5, 6, 5.5, 6, 5, 5), cab: METAL_CAB({ micA: M({ x: 0.3, y: 0.05 }) }), doubler: { on: true, width: 85, time: 18 }, reverb: { on: true, mode: 'room', decay: 1, mix: 7 } } },
  { cat: 'thrash', name: "Pantera – Cowboys from Hell (štýl)",
    desc: "Dimebag Darrell hral na tranzistorových zosilňovačoch Randall. Pred zosilňovač dával ekvalizér MXR nastavený do „oblúka“ so stredmi vyzdvihnutými okolo 800 Hz (nie do „V“) a ekvalizér Furman stredy zas širšie sťahoval. Tu overdrive bez skreslenia ako stredový „oblúk“ pred zosilňovačom so stiahnutými stredmi a tvrdou bránou.",
    p: { gate: { on: true, thresh: -50, release: 35 }, drive: { on: true, mode: 'od', drive: 0, tone: 5, level: 8 }, amp: A('modern', 7, 6.5, 3.5, 7, 7, 5, 5, 4), eq: { on: true, bands: [3, 1, -2, -3, 0, 3, 1], level: 0 }, cab: METAL_CAB({ micA: M({ x: 0.2, y: 0.05 }) }), doubler: { on: true, width: 85, time: 17 }, reverb: { on: true, mode: 'room', decay: 0.8, mix: 6 } } },
  { cat: 'heavy', name: "Black Sabbath – Iommi (štýl)",
    desc: "Tony Iommi hral na zosilňovačoch Laney Supergroup vytočených naplno s upraveným treble boosterom Dallas Rangemaster, ktorý bol stále zapnutý. Tu britský crunch s boosterom: tmavý, hrubý zvuk zrodu heavy a doom metalu.",
    p: { gate: { on: true, thresh: -62, release: 90 }, drive: { on: true, mode: 'boost', drive: 7, tone: 8, level: 7 }, amp: A('britcrunch', 7.5, 6, 6, 4.5, 5, 5, 7, 5), cab: CAB('4x12', 'greenback', { lowCut: 60, highCut: 8500, micA: M({ x: 0.35 }), room: { on: true, level: -16, size: 'large', dist: 3 } }), reverb: { on: true, mode: 'room', decay: 1.4, mix: 10 } } },
  { cat: 'heavy', name: "Judas Priest – British Steel (štýl)",
    desc: "Glenn Tipton o British Steel: hral na Gibson SG cez Marshallové stacky postavené v obývačke sídla Tittenhurst Park, kde sa nahrávalo. Stredy vpredu, ostrý attack, dvojité gitary.",
    p: { gate: { on: true, thresh: -58, release: 60 }, drive: { on: true, mode: 'od', drive: 1.5, tone: 6, level: 7 }, amp: A('brit800', 7, 5, 7, 6.5, 6, 4, 6, 5), cab: METAL_CAB({ speaker: 'greenback', micA: M({ x: 0.28 }) }), doubler: { on: true, width: 80, time: 19 }, reverb: { on: true, mode: 'plate', decay: 1.3, mix: 10 } } },
  { cat: 'heavy', name: "Iron Maiden – NWOBHM (štýl)",
    desc: "Iron Maiden hrali v 80. rokoch podľa fanúšikovského prieskumu poznámok k albumom na 50-wattových Marshalloch; pedále nie sú isté. Stredný zisk, veľa stredov, dvojité melódie a jemný delay.",
    p: { gate: { on: true, thresh: -60, release: 70 }, amp: A('brit800', 6.5, 5, 7, 6.5, 6, 4, 6, 5), cab: METAL_CAB({ speaker: 'greenback', micA: M({ x: 0.3 }) }), doubler: { on: true, width: 75, time: 20 }, delay: { on: true, mode: 'stereo', time: 360, feedback: 18, mix: 12, tone: 5 }, reverb: { on: true, mode: 'hall', decay: 1.6, mix: 10 } } },
  { cat: 'heavy', name: "Ozzy – Randy Rhoads (štýl)",
    desc: "Na Blizzard of Ozz hral Randy Rhoads na požičanom, neupravenom Marshalli 1959 Super Lead s miernym skreslením a rovným EQ; skreslenie dotváral takmer stále zapnutý MXR Distortion+ a 10-pásmový ekvalizér MXR so zdvihom okolo 500 Hz. Upravený biely Marshall prišiel až neskôr.",
    p: { gate: { on: true, thresh: -60, release: 70 }, drive: { on: true, mode: 'dist', drive: 5, tone: 6, level: 6.5 }, amp: A('britcrunch', 5.5, 5, 5, 5, 5, 4, 7, 4.3), eq: { on: true, bands: [0, 1, 4, 2, 0, 0, 0], level: -1.5 }, cab: METAL_CAB({ speaker: 'greenback', micA: M({ x: 0.3 }) }), doubler: { on: true, width: 80, time: 18 }, delay: { on: true, mode: 'stereo', time: 420, feedback: 22, mix: 14, tone: 5 }, reverb: { on: true, mode: 'plate', decay: 1.5, mix: 10 } } },
  { cat: 'heavy', name: "Dio / Rainbow – klasický heavy (štýl)",
    desc: "Ritchie Blackmore hral v Rainbow cez silne upravený Marshall Major (200 W) a od roku 1974 cez magnetofón Aiwa ako predzosilňovač a echo (v Rainbow s ozvenou okolo 2/3 sekundy). Tu britský crunch s boostom, echo a plate reverb.",
    p: { gate: { on: true, thresh: -60, release: 70 }, drive: { on: true, mode: 'boost', drive: 4, tone: 6, level: 7 }, amp: A('britcrunch', 8, 5, 6.5, 6.5, 6, 4, 7, 5), cab: CAB('4x12', 'greenback', { lowCut: 60, highCut: 9500, micA: M({ x: 0.3 }) }), delay: { on: true, mode: 'tape', time: 660, feedback: 15, mix: 10, tone: 4 }, reverb: { on: true, mode: 'plate', decay: 1.8, mix: 12 } } },
  { cat: 'heavy', name: "Motörhead – rock'n'roll (štýl)",
    desc: "Fast Eddie Clarke hral na Stratocasteri cez Marshall (sám opisuje 100-wattový JCM800 s master volume). Surový Marshall vytočený naplno, veľa stredov a žiadne efekty – špinavý, rýchly rock'n'roll.",
    p: { gate: { on: true, thresh: -60, release: 60 }, amp: A('brit800', 7.5, 5, 7.5, 6.5, 6.5, 5, 7, 5.4), cab: CAB('4x12', 'greenback', { lowCut: 60, highCut: 9000, micA: M({ x: 0.3 }) }), reverb: { on: true, mode: 'room', decay: 0.8, mix: 6 } } },
  { cat: 'heavy', name: "Helloween / Blind Guardian – power metal (štýl)",
    desc: "Klasický európsky power metal: plný, stredový high-gain na rýchle riffy aj melódie, dvojité gitary a delay. Aparatúra Helloween na Keeper of the Seven Keys nie je zdokumentovaná; Marcus Siepen z Blind Guardian uvádza na svojej stránke Mesa/Boogie Triple Rectifier.",
    p: { gate: { on: true, thresh: -57, release: 55 }, drive: { on: true, mode: 'od', drive: 1, tone: 6, level: 7.5 }, amp: A('calirecto', 6.5, 5.5, 6.5, 6.5, 6, 5, 5, 4.5), cab: METAL_CAB({ micA: M({ x: 0.27 }) }), doubler: { on: true, width: 85, time: 18 }, delay: { on: true, mode: 'stereo', time: 380, feedback: 20, mix: 10, tone: 5 }, reverb: { on: true, mode: 'hall', decay: 1.8, mix: 12 } } },
  { cat: 'heavy', name: "Power metal – sólo (štýl)",
    desc: "Spevavé, hladké sólo s dlhým sustainom, stereo delayom a sálou – na rýchle shred pasáže aj melódie.",
    p: { gate: { on: true, thresh: -62, release: 90 }, drive: { on: true, mode: 'od', drive: 2, tone: 6, level: 7 }, amp: A('slo', 8, 5, 6.5, 6, 5.5, 4, 5, 5), cab: METAL_CAB({ micA: M({ x: 0.3 }) }), delay: { on: true, mode: 'pingpong', time: 450, feedback: 32, mix: 22, tone: 5 }, reverb: { on: true, mode: 'hall', decay: 2.5, mix: 18 } } },
  { cat: 'heavy', name: "Sabaton – moderný power metal (štýl)",
    desc: "Sabaton hrajú na digitálnych modeloch (Kemper, Chris Rörland neskôr Quad Cortex) a 7-strunových gitarách Jackson, takže jeden konkrétny zosilňovač neexistuje. Tesný, mohutný moderný power metal s dvojitými gitarami – priblíženie nemeckým high-gainom.",
    p: { gate: { on: true, thresh: -55, release: 50 }, amp: A('german', 6.5, 6, 5.5, 6.5, 6, 5, 5, 5), cab: METAL_CAB({ micA: M({ x: 0.27, y: 0.05 }) }), doubler: { on: true, width: 95, time: 18 }, reverb: { on: true, mode: 'hall', decay: 1.6, mix: 10 } } },
  { cat: 'heavy', name: "DragonForce – shred (štýl)",
    desc: "Rýchle shred sóla: veľa zisku a sustainu, ostrejšie výšky, stereo delay a veľká sála. Aparatúra z obdobia Inhuman Rampage nie je zdokumentovaná – všeobecné priblíženie.",
    p: { gate: { on: true, thresh: -60, release: 70 }, drive: { on: true, mode: 'od', drive: 1.5, tone: 7, level: 7.5 }, amp: A('hotrod', 8, 4.5, 6, 7, 7, 4, 5, 4.5), cab: METAL_CAB({ micA: M({ x: 0.25 }) }), delay: { on: true, mode: 'stereo', time: 330, feedback: 30, mix: 20, tone: 6 }, reverb: { on: true, mode: 'hall', decay: 2.6, mix: 18 } } },
  { cat: 'extreme', name: "Black metal – nórsky 90s (štýl)",
    desc: "Tenký, bzučivý a ostrý zvuk raného nórskeho black metalu (Darkthrone, Mayhem, Immortal) s veľkou sálou na tremolo picking. Aparatúry kapiel sú málo zdokumentované – je to všeobecné priblíženie.",
    p: { gate: { on: false }, drive: { on: true, mode: 'dist', drive: 7, tone: 7.5, level: 6 }, amp: A('brit800', 7.5, 3, 6, 8, 8, 2, 5, 4), cab: CAB('4x12', 'v30', { lowCut: 140, highCut: 7500, micA: M({ x: 0.15 }) }), reverb: { on: true, mode: 'hall', decay: 3.5, predelay: 20, tone: 5, mix: 28 } } },
  { cat: 'extreme', name: "Burzum – Filosofem (štýl)",
    desc: "Podľa často citovaných rozhovorov boli gitary nahraté cez fuzz pedál a zosilňovač z hi-fi zostavy – tu sustain fuzz do čistého tranzistorového zosilňovača: tmavý, bzučivý závoj.",
    p: { gate: { on: false }, drive: { on: true, mode: 'muff', drive: 8, tone: 4, level: 6 }, amp: A('jc', 6, 5, 5, 4, 4, 3, 5, 1), cab: CAB('1x12o', 'jensen', { lowCut: 90, highCut: 5000, micA: M({ x: 0.4, dist: 0.05 }) }), reverb: { on: true, mode: 'hall', decay: 4, predelay: 10, tone: 3.5, mix: 30 } } },
  { cat: 'extreme', name: "Emperor – symfonický black (štýl)",
    desc: "Hustá, hutnejšia stena high-gainu pre symfonický black metal s dlhou sálou. In the Nightside Eclipse nahrali v roku 1993 v Grieghallen v Bergene s Pyttenom; aparatúra nie je zdokumentovaná – priblíženie.",
    p: { gate: { on: true, thresh: -58, release: 60 }, amp: A('modern', 7.5, 5, 5, 7, 7, 4, 5, 5), cab: METAL_CAB({ lowCut: 100, highCut: 8500, micA: M({ x: 0.22 }) }), doubler: { on: true, width: 95, time: 20 }, reverb: { on: true, mode: 'hall', decay: 3, predelay: 25, mix: 22 } } },
  { cat: 'extreme', name: "Atmosférický black metal (štýl)",
    desc: "Zvuk ako „stena hmly“ na dlhé tremolo pasáže: high-gain, delay a veľmi dlhá sála (Wolves in the Throne Room, Agalloch). Všeobecné priblíženie.",
    p: { gate: { on: false }, amp: A('calirecto', 7, 5, 5, 6.5, 6, 5, 5, 5), cab: METAL_CAB({ lowCut: 90, highCut: 8000, micA: M({ x: 0.3 }) }), doubler: { on: true, width: 100, time: 21 }, delay: { on: true, mode: 'analog', time: 480, feedback: 35, mix: 18, tone: 4 }, reverb: { on: true, mode: 'hall', decay: 6, predelay: 30, tone: 4.5, mix: 35 } } },
  { cat: 'extreme', name: "Behemoth – blackened death (štýl)",
    desc: "Nergal hrá naživo na Peavey 6505+ (predtým Mesa/Boogie a Bogner Uberschall; Uberschall použil aj na albume z roku 2018). Tu high-gain v štýle 5150/6505 s boostom, vyhĺbené stredy a tvrdá brána.",
    p: { gate: { on: true, thresh: -52, release: 40 }, drive: { on: true, mode: 'od', drive: 0, tone: 6, level: 8 }, amp: A('m51', 7, 6, 4.5, 6.5, 6.5, 6, 5, 5), cab: METAL_CAB({ micA: M({ x: 0.25, y: 0.05 }) }), doubler: { on: true, width: 95, time: 18 }, reverb: { on: true, mode: 'hall', decay: 1.8, mix: 9 } } },
  { cat: 'extreme', name: "Švédsky death – HM-2 „motorová píla“ (štýl)",
    desc: "Entombed nahrali Left Hand Path v štúdiu Sunlight na malom tranzistorovom kombe Peavey Studio Pro 40 s pedálom Boss HM-2, ktorý mal všetky gombíky naplno; gitary ladili do B. Tu distortion pedál s ekvalizérom, ktorý napodobňuje HM-2 (vyzdvihnuté basy a vysoké stredy), do tranzistorového komba.",
    p: { gate: { on: true, thresh: -55, release: 50 }, drive: { on: true, mode: 'dist', drive: 9, tone: 8, level: 6 }, eq: { on: true, bands: [9, 3, -5, 2, 10, 4, -2], level: -6 }, amp: A('jc', 6, 5, 5, 6, 6, 4, 6, 3.5), cab: CAB('1x12o', 'v30', { lowCut: 70, highCut: 9000, micA: M({ x: 0.25 }) }), doubler: { on: true, width: 85, time: 18 }, reverb: { on: true, mode: 'room', decay: 1, mix: 7 } } },
  { cat: 'extreme', name: "Obituary / floridský death metal (štýl)",
    desc: "Trevor Peres z Obituary hrá na Stratocasteri s humbuckerom cez Marshall JCM800 s pedálom ProCo RAT; Obituary aj Morbid Angel nahrávali v štúdiu Morrisound so Scottom Burnsom. Tu JCM800 s distortion pedálom v štýle RAT – tesný, ťažký a stredový death metal.",
    p: { gate: { on: true, thresh: -53, release: 45 }, drive: { on: true, mode: 'dist', drive: 5, tone: 5, level: 6.5 }, amp: A('brit800', 6, 6, 6, 6, 6, 5, 5, 4.4), cab: METAL_CAB({ micA: M({ x: 0.28, y: 0.05 }) }), doubler: { on: true, width: 90, time: 18 }, reverb: { on: true, mode: 'room', decay: 1, mix: 6 } } },
  { cat: 'extreme', name: "Cannibal Corpse – brutálny death (štýl)",
    desc: "Cannibal Corpse hrajú na zosilňovačoch Mesa/Boogie Rectifier (Pat O'Brien na Triple Rectifier s pedálom Boss Metal Zone a snímačmi EMG 81) a podľa gear stránok ladia do A# alebo G# štandard. Veľmi tesný, agresívny a hutný zvuk s tvrdou bránou.",
    p: { gate: { on: true, thresh: -50, release: 35 }, drive: { on: true, mode: 'metal', drive: 3, tone: 6, level: 6.5 }, amp: A('calirecto', 6, 6.5, 5, 6.5, 6.5, 6, 5, 4.3), cab: METAL_CAB({ micA: M({ x: 0.25, y: 0.05 }) }), doubler: { on: true, width: 90, time: 17 }, reverb: { on: true, mode: 'room', decay: 0.8, mix: 5 } } },
  { cat: 'extreme', name: "Doom metal – fuzz (štýl)",
    desc: "Pomalý, tmavý a obrovský doom a stoner. Jus Oborn z Electric Wizard hrá od začiatkov s fuzzom Boss FZ-2 a gitarou Epiphone SG; Matt Pike zo Sleep hral na zelenom Matampe s distortion pedálom MXR, neskôr na Orange. Tu fuzz do „oranžového“ zosilňovača a veľký priestor.",
    p: { gate: { on: true, thresh: -64, release: 120 }, drive: { on: true, mode: 'fuzz', drive: 7.5, tone: 4, level: 6.5 }, amp: A('citrus', 6, 7, 6, 4, 4.5, 7, 6, 4), cab: CAB('4x12', 'greenback', { lowCut: 45, highCut: 7000, micA: M({ x: 0.4 }), room: { on: true, level: -14, size: 'large', dist: 3 } }), reverb: { on: true, mode: 'hall', decay: 2.4, mix: 14 } } },
  { cat: 'modern', name: "Korn – nu metal (štýl)",
    desc: "Munky a Head hrali naživo hlavne na Mesa/Boogie Triple Rectifieroch (v štúdiu aj Diezel, Bogner a Marshall) a na 7-strunových gitarách s najnižšou strunou v A. Vyhĺbené stredy, hutné basy.",
    p: { gate: { on: true, thresh: -54, release: 50 }, amp: A('calirecto', 6.5, 7, 3.5, 6, 5.5, 7, 5, 5), cab: METAL_CAB({ micA: M({ x: 0.3, y: 0.08 }) }), doubler: { on: true, width: 95, time: 19 }, reverb: { on: true, mode: 'room', decay: 1, mix: 7 } } },
  { cat: 'modern', name: "System of a Down (štýl)",
    desc: "Daron Malakian hrá na Gibson SG v drop C; zdroje o zosilňovačoch sa rozchádzajú (Marshall Super Lead a JCM800 podľa jedného, Mesa/Boogie Triple Rectifier podľa iného). Tu hutný, stredovejší Rectifier zvuk na rýchle riffy.",
    p: { gate: { on: true, thresh: -55, release: 45 }, amp: A('calirecto', 6.5, 6, 6, 6, 6, 5.5, 5, 5), cab: METAL_CAB({ micA: M({ x: 0.27, y: 0.05 }) }), doubler: { on: true, width: 90, time: 18 }, reverb: { on: true, mode: 'room', decay: 0.9, mix: 6 } } },
  { cat: 'modern', name: "Slipknot – Iowa (štýl)",
    desc: "Na Iowa hral Mick Thomson cez Rivera Knucklehead a Diezel Herbert, Jim Root cez Rivera Knucklehead Tre; ladenie drop B. Agresívny, tesný a hutný zvuk s boostom.",
    p: { gate: { on: true, thresh: -52, release: 40 }, drive: { on: true, mode: 'od', drive: 0, tone: 6, level: 8 }, amp: A('calirecto', 7, 6.5, 4.5, 6.5, 6.5, 6.5, 5, 5), cab: METAL_CAB({ micA: M({ x: 0.25, y: 0.05 }) }), doubler: { on: true, width: 95, time: 18 }, reverb: { on: true, mode: 'room', decay: 0.9, mix: 6 } } },
  { cat: 'modern', name: "Tool – Adam Jones (štýl)",
    desc: "Adam Jones hrá na dvoch zosilňovačoch Diezel VH4 a Marshall Super Bass z roku 1976 (zapojenom ako Super Lead) do reproboxov Mesa/Boogie; na Fear Inoculum aj Bogner Uberschall a Rivera. Tu nemecký high-gain so stredmi a miestnosťou.",
    p: { gate: { on: true, thresh: -57, release: 60 }, amp: A('german', 6, 6, 6.5, 5.5, 5.5, 5, 5, 5.5), cab: METAL_CAB({ micA: M({ x: 0.3, y: 0.05 }), micB: M({ on: true, type: 'r121', x: 0.4, y: -0.1, dist: 0.04, level: -4 }), room: { on: true, level: -16, size: 'large', dist: 3 } }), doubler: { on: true, width: 80, time: 19 }, reverb: { on: true, mode: 'room', decay: 1.2, mix: 8 } } },
  { cat: 'modern', name: "Rammstein (štýl)",
    desc: "Rammstein hrajú v drop C. Richard Kruspe hrá na Mesa/Boogie Rectifier (a hlavách Friedman), Paul Landers je podľa vlastných slov „bez zosilňovača“ a hrá priamo do mixu. Tesné, mohutné riffy so širokými dvojitými gitarami.",
    p: { gate: { on: true, thresh: -52, release: 40 }, amp: A('calirecto', 6.5, 6.5, 5, 6, 6, 6, 5, 5), cab: METAL_CAB({ micA: M({ x: 0.27, y: 0.05 }) }), doubler: { on: true, width: 100, time: 19 }, reverb: { on: true, mode: 'room', decay: 1, mix: 6 } } },
  { cat: 'modern', name: "Gojira (štýl)",
    desc: "Joe Duplantier hrá na hlavách EVH 5150III (verzie EL34 aj 6L6) a pred zosilňovačom nemá žiadny overdrive ani distortion – skreslenie je celé zo zosilňovača. Tesný, perkusívny a stredový moderný metal.",
    p: { gate: { on: true, thresh: -52, release: 40 }, amp: A('m51', 7.5, 5.5, 6, 6.5, 6, 5, 5, 5), cab: METAL_CAB({ micA: M({ x: 0.25, y: 0.05 }) }), doubler: { on: true, width: 90, time: 18 }, reverb: { on: true, mode: 'room', decay: 1, mix: 7 } } },
  { cat: 'modern', name: "Meshuggah / djent (štýl)",
    desc: "Meshuggah hrali na prvých albumoch na Mesa/Boogie Dual Rectifier, neskôr na hlavách Fortin a Fractal Axe-Fx; Fredrik Thordendal má podpisový boost Fortin 33. Hrajú na 8-strunových Ibanezoch (snímače Lundgren M8) s najnižšou strunou v F. Extrémne tesný zvuk s boostom, vyrezanými basami a tvrdou bránou.",
    p: { gate: { on: true, thresh: -48, release: 30 }, comp: { on: true, sustain: 3, attack: 3, level: 0 }, drive: { on: true, mode: 'od', drive: 0, tone: 7, level: 8.5 }, amp: A('modern', 6, 5, 5.5, 6.5, 7, 4, 5, 5), cab: METAL_CAB({ lowCut: 100, highCut: 9500, micA: M({ x: 0.2, y: 0.05 }) }), doubler: { on: true, width: 90, time: 16 }, reverb: { on: true, mode: 'room', decay: 0.8, mix: 5 } } },
  { cat: 'modern', name: "Lamb of God – groove (štýl)",
    desc: "Základom zvuku Lamb of God sú podľa Mesa/Boogie zosilňovače Mark IV s reproboxmi 4x12 (pri Sacrament aj Triple Rectifier a Stiletto). Tesný, „chrumkavý“ groove metal so stredmi na rýchle palm-mute riffy.",
    p: { gate: { on: true, thresh: -52, release: 40 }, drive: { on: true, mode: 'od', drive: 0, tone: 6.5, level: 8 }, amp: A('calimark', 6.5, 5, 5.5, 6.5, 6, 4, 5, 4.5, { geq: [2, 0, -2, 3, 3] }), cab: METAL_CAB({ micA: M({ x: 0.24, y: 0.05 }) }), doubler: { on: true, width: 90, time: 17 }, reverb: { on: true, mode: 'room', decay: 0.8, mix: 5 } } },
  { cat: 'modern', name: "Avenged Sevenfold – sólo (štýl)",
    desc: "V ére City of Evil hral Synyster Gates na Bogner Uberschall s kompresorom Boss CS-3, Zacky Vengeance na Bogner Uberschall a Mesa/Boogie Dual Rectifier. Spevavé, hladké sólo s kompresorom, delayom a sálou.",
    p: { gate: { on: true, thresh: -60, release: 80 }, drive: { on: true, mode: 'od', drive: 1.5, tone: 6, level: 7.5 }, comp: { on: true, sustain: 4, attack: 6, level: 0 }, amp: A('german', 7, 5, 6.5, 6, 6, 4.5, 5, 5), cab: METAL_CAB({ micA: M({ x: 0.3 }) }), delay: { on: true, mode: 'stereo', time: 420, feedback: 30, mix: 18, tone: 5 }, reverb: { on: true, mode: 'hall', decay: 2.2, mix: 15 } } },
  { cat: 'modern', name: "Metalcore – rytmus (štýl)",
    desc: "Moderný metalcore, napríklad Killswitch Engage: obaja gitaristi hrali na turné End of Heartache v drop C s boostom Maxon OD808 do zosilňovačov Mesa/Boogie (Roadster, Triple Rectifier) a reproboxov 4x12 s V30. Tesné, jasné riffy s boostom a širokými gitarami.",
    p: { gate: { on: true, thresh: -52, release: 40 }, drive: { on: true, mode: 'od', drive: 0, tone: 6.5, level: 8 }, amp: A('calirecto', 6.5, 6, 5, 6.5, 6.5, 5.5, 5, 4.4), cab: METAL_CAB({ micA: M({ x: 0.24, y: 0.05 }) }), doubler: { on: true, width: 100, time: 17 }, reverb: { on: true, mode: 'room', decay: 1, mix: 7 } } },
  { cat: 'modern', name: "Linkin Park (štýl)",
    desc: "Brad Delson nahrával Hybrid Theory a Meteora na Mesa/Boogie Dual Rectifier s gitarou PRS v drop C# (proti šumu Boss NS-2). Hutné nu-metalové gitary a široké stereo.",
    p: { gate: { on: true, thresh: -54, release: 50 }, amp: A('calirecto', 6, 6.5, 4.5, 6, 6, 6, 5, 5), cab: METAL_CAB({ micA: M({ x: 0.28, y: 0.06 }) }), doubler: { on: true, width: 100, time: 19 }, reverb: { on: true, mode: 'room', decay: 1, mix: 8 } } },
  { cat: 'rock', name: "AC/DC – Back in Black (štýl)",
    desc: "Angus Young hrá na Marshalloch Super Lead (Plexi) s nízkym ziskom vytočených na hlasitosť, takmer bez pedálov; farbu a kompresiu pridával bezdrôtový systém Schaffer-Vega s vlastným predzosilňovačom. Na Back in Black použili viac rôznych Marshallov. Viac skreslenia dá silnejší úder.",
    p: { gate: { on: false }, amp: A('britcrunch', 5.5, 5, 7, 6.5, 6, 4, 7, 5), cab: CAB('4x12', 'greenback', { lowCut: 70, highCut: 10000, micA: M({ x: 0.3 }), room: { on: true, level: -15, size: 'large', dist: 3 } }), reverb: { on: true, mode: 'room', decay: 1.1, mix: 8 } } },
  { cat: 'rock', name: "Led Zeppelin – Page (štýl)",
    desc: "Na prvom albume hral Jimmy Page na Telecasteri cez kombo Supro Coronado, od Led Zeppelin II na Les Paule cez Marshall (Super Bass); naživo neskôr aj Hiwatt. Tu britský crunch s veľkou miestnosťou.",
    p: { gate: { on: false }, amp: A('britcrunch', 6.5, 5, 6.5, 6, 5.5, 4, 7, 5), cab: CAB('4x12', 'greenback', { lowCut: 60, highCut: 9500, micA: M({ x: 0.35, dist: 0.03 }), room: { on: true, level: -12, size: 'large', dist: 4 } }), reverb: { on: true, mode: 'plate', decay: 1.8, mix: 12 } } },
  { cat: 'rock', name: "Guns N' Roses – Slash (štýl)",
    desc: "Slash nahral Appetite for Destruction na požičanom, upravenom Marshalli 1959 Super Lead (100 W, s pridaným ziskom) a kópii Les Paulu z roku 1959 od Krisa Derriga. Tu upravený Super Lead s výraznými stredmi a plate reverbom na sóla.",
    p: { gate: { on: true, thresh: -62, release: 80 }, amp: A('hotrod', 6, 5, 7.5, 6, 6, 4, 6, 5), cab: CAB('4x12', 'greenback', { lowCut: 60, highCut: 9500, micA: M({ x: 0.3 }) }), delay: { on: true, mode: 'analog', time: 380, feedback: 20, mix: 12, tone: 4 }, reverb: { on: true, mode: 'plate', decay: 1.6, mix: 12 } } },
  { cat: 'rock', name: "Deep Purple – Blackmore (štýl)",
    desc: "Na Machine Head hral Ritchie Blackmore na Stratocasteri cez 200-wattový Marshall Major s treble boosterom Hornby Skewes pred ním (magnetofón Aiwa prišiel až v roku 1974). Ostrý, spevavý hard rock 70. rokov.",
    p: { gate: { on: false }, drive: { on: true, mode: 'boost', drive: 5, tone: 8, level: 6.5 }, amp: A('britcrunch', 6.5, 4.5, 6.5, 7, 6.5, 3.5, 7, 5), cab: CAB('4x12', 'greenback', { lowCut: 70, highCut: 10000, micA: M({ x: 0.3 }) }), reverb: { on: true, mode: 'plate', decay: 1.5, mix: 10 } } },
  { cat: 'rock', name: "Cream – Clapton „woman tone“ (štýl)",
    desc: "Eric Clapton hral v Cream na Gibson SG „The Fool“ cez Marshall JTM45/100 – hlasitosť gitary na 10, tónový gombík krku takmer na 0. Tu so stiahnutými výškami: tmavý, spevavý „woman tone“.",
    p: { gate: { on: false }, drive: { on: true, mode: 'od', drive: 3, tone: 2.5, level: 6 }, amp: A('britcrunch', 7.5, 6, 7, 2, 3, 4, 7, 6), cab: CAB('4x12', 'greenback', { lowCut: 60, highCut: 7000, micA: M({ x: 0.4 }) }), reverb: { on: true, mode: 'room', decay: 1.3, mix: 10 } } },
  { cat: 'rock', name: "Santana (štýl)",
    desc: "Carlos Santana hral na Mesa/Boogie Mark I (Abraxas, Caravanserai), na začiatku aj na Fender Twin a neskôr na Dumble. Hladké, spevavé sólo s veľkým sustainom.",
    p: { gate: { on: true, thresh: -64, release: 120 }, amp: A('calimark', 6, 5, 7, 5, 5, 3, 5, 5, { geq: [0, 1, 2, 1, -1] }), cab: CAB('1x12o', 'creamback', { lowCut: 60, highCut: 9000, micA: M({ x: 0.3, dist: 0.02 }) }), delay: { on: true, mode: 'analog', time: 360, feedback: 18, mix: 10, tone: 4 }, reverb: { on: true, mode: 'hall', decay: 2, mix: 14 } } },
  { cat: 'rock', name: "Stevie Ray Vaughan – texaský blues (štýl)",
    desc: "Základom živej zostavy SRV v 80. rokoch boli dva Fender Vibroverb z roku 1964 (a Super Reverb), od roku 1984 aj Dumble Steel String Singer; skreslenie pridával Ibanez Tube Screamer (TS808, TS9, TS10). Tu americký zosilňovač na hranici crunchu s overdrivom a pružinovým reverbom.",
    p: { gate: { on: false }, drive: { on: true, mode: 'od', drive: 3, tone: 6, level: 7.5 }, amp: A('usclean', 7, 6, 5.5, 6.5, 6, 3, 6, 2), cab: CAB('2x12o', 'jensen', { lowCut: 50, highCut: 11000, micA: M({ x: 0.3, dist: 0.02 }) }), reverb: { on: true, mode: 'spring', decay: 1.8, mix: 16 } } },
  { cat: 'rock', name: "ZZ Top – La Grange (štýl)",
    desc: "Billy Gibbons nahral La Grange na Stratocasteri z roku 1955 cez Marshall Super Lead 100 z roku 1969 – skreslenie je celé zo zosilňovača, bez fuzzu; jeho hlavná gitara je Les Paul „Pearly Gates“ z roku 1959. Tu Marshall Plexi vytočený do hutného crunchu.",
    p: { gate: { on: false }, amp: A('britcrunch', 7.5, 5, 6.5, 6, 6, 4, 7, 6), cab: CAB('4x12', 'greenback', { lowCut: 60, highCut: 9500, micA: M({ x: 0.32 }), room: { on: true, level: -16, size: 'medium', dist: 2 } }), reverb: { on: true, mode: 'room', decay: 1, mix: 10 } } },
  { cat: 'rock', name: "U2 – The Edge (štýl)",
    desc: "The Edge: Vox AC30 z roku 1964 a delay na bodkovanú osminu (Electro-Harmonix Memory Man, Korg SDD-3000). Čas delayu nastav TAP-om na tri štvrtiny doby (napr. 120 BPM = 375 ms; Where the Streets Have No Name okolo 360 ms).",
    p: { gate: { on: true, thresh: -66, release: 120 }, comp: { on: true, sustain: 4, attack: 10, level: 0 }, amp: A('chime', 4.5, 4, 6, 7, 6.5, 2, 6, 3), cab: CAB('2x12o', 'blue', { lowCut: 80, highCut: 11000, micA: M({ x: 0.3, dist: 0.02 }) }), delay: { on: true, mode: 'stereo', time: 375, feedback: 40, mix: 38, tone: 6 }, reverb: { on: true, mode: 'hall', decay: 2.2, mix: 16 } } },
  { cat: 'rock', name: "Dire Straits – Knopfler (štýl)",
    desc: "Mark Knopfler nahral Sultans of Swing na Stratocasteri z roku 1961 (poloha mostík + stred) cez Fender Vibrolux a hral prstami. Čistý, mierne „pískavý“ zvuk, ktorý sa pri silnejšom údere začne lámať.",
    p: { gate: { on: true, thresh: -68, release: 120 }, comp: { on: true, sustain: 3, attack: 10, level: 0 }, amp: A('usclean', 5, 4.5, 6.5, 6, 6, 2, 5, 4), cab: CAB('2x12o', 'jensen', { lowCut: 70, highCut: 11000, micA: M({ x: 0.28, dist: 0.02 }) }), mod: { on: true, mode: 'chorus', rate: 0.5, depth: 3, mix: 3 }, reverb: { on: true, mode: 'plate', decay: 1.8, mix: 16 } } },
  { cat: 'alt', name: "Nirvana – Nevermind (štýl)",
    desc: "Na Nevermind hral Kurt Cobain cez predzosilňovač Mesa/Boogie Studio a koncový zosilňovač do reproboxov Marshall 4x12, na Smells Like Teen Spirit s pedálom Boss DS-1; producent Butch Vig pridal vrstvy aj cez Fender Bassman a Vox AC30. Tu distortion pedál do zosilňovača – surový, hlasný refrén.",
    p: { gate: { on: true, thresh: -60, release: 70 }, drive: { on: true, mode: 'dist', drive: 6, tone: 5.5, level: 6 }, amp: A('calirecto', 4, 6, 5.5, 6, 5.5, 5, 6, 4.5), cab: METAL_CAB({ highCut: 9000, micA: M({ x: 0.3 }) }), reverb: { on: true, mode: 'room', decay: 1, mix: 8 } } },
  { cat: 'alt', name: "Nirvana – čistý s chorusom (štýl)",
    desc: "Čistá, „vodnatá“ gitara s chorusom do sloky – v štýle Come as You Are (Cobain používal pedál Electro-Harmonix Small Clone; skladba je v D štandard, celý tón nižšie).",
    p: { gate: { on: true, thresh: -66, release: 120 }, amp: A('usclean', 4, 5.5, 5, 6, 5.5, 3, 5, 7), cab: CAB('2x12o', 'jensen', { lowCut: 60, highCut: 11000, micA: M({ x: 0.3, dist: 0.02 }) }), mod: { on: true, mode: 'chorus', rate: 0.9, depth: 8, mix: 6 }, reverb: { on: true, mode: 'room', decay: 1.2, mix: 10 } } },
  { cat: 'alt', name: "Soundgarden – Badmotorfinger (štýl)",
    desc: "Kim Thayil hral na gitare Guild S-100 a na Badmotorfinger podľa zdrojov cez Mesa/Boogie Dual Rectifier, Peavey VTM-120 a Music Man (Dual Rectifier aj na Superunknown); často ladil nižšie a skúšal netradičné ladenia. Tu hutný, tmavý a stredový grunge.",
    p: { gate: { on: true, thresh: -60, release: 70 }, amp: A('calirecto', 5.5, 6.5, 6, 5, 5, 6, 6, 5), cab: METAL_CAB({ highCut: 8500, micA: M({ x: 0.33, y: 0.06 }), room: { on: true, level: -16, size: 'medium', dist: 2 } }), doubler: { on: true, width: 80, time: 20 }, reverb: { on: true, mode: 'room', decay: 1.2, mix: 9 } } },
  { cat: 'alt', name: "Foo Fighters (štýl)",
    desc: "Na The Colour and the Shape hral Dave Grohl na Mesa/Boogie Dual Rectifier (skreslené gitary) a Vox AC30 (čisté). Hlasný, plný rockový refrén s veľa stredmi a širokými dvojitými gitarami.",
    p: { gate: { on: true, thresh: -60, release: 70 }, drive: { on: true, mode: 'od', drive: 2, tone: 6, level: 7 }, amp: A('calirecto', 5, 6, 6.5, 6, 6, 5, 6, 4.5), cab: METAL_CAB({ highCut: 9500, micA: M({ x: 0.3 }) }), doubler: { on: true, width: 95, time: 19 }, reverb: { on: true, mode: 'room', decay: 1.1, mix: 8 } } },
  { cat: 'alt', name: "Green Day – punk rock (štýl)",
    desc: "Billie Joe Armstrong nahral Dookie na Marshalli Plexi 1959SLP (100 W, prezývka „Pete“); upravili ho (Custom Audio Electronics, „Dookie mod“) až neskôr, aby zvuk albumu zopakoval naživo. Hutný, stredový punk rock na powerakordy.",
    p: { gate: { on: true, thresh: -58, release: 60 }, amp: A('britcrunch', 8, 6, 6.5, 6, 6, 5, 7, 5.8), cab: METAL_CAB({ micA: M({ x: 0.3 }) }), doubler: { on: true, width: 95, time: 18 }, reverb: { on: true, mode: 'room', decay: 0.9, mix: 6 } } },
  { cat: 'alt', name: "Radiohead (štýl)",
    desc: "Na OK Computer hrali Jonny Greenwood (Telecaster Plus) aj Ed O'Brien čisté party cez Vox AC30; Greenwood skreslenie z tranzistorového Fender Eighty-Five a páskové echo Roland Space Echo. Tu zvonivé britské kombo s jemným skreslením a páskovým delayom.",
    p: { gate: { on: true, thresh: -64, release: 100 }, drive: { on: true, mode: 'klon', drive: 4, tone: 5.5, level: 6 }, amp: A('chime', 5.5, 5, 6, 6, 6, 3, 6, 3), cab: CAB('2x12o', 'blue', { lowCut: 70, highCut: 10500, micA: M({ x: 0.3, dist: 0.02 }) }), delay: { on: true, mode: 'tape', time: 420, feedback: 30, mix: 18, tone: 4 }, reverb: { on: true, mode: 'plate', decay: 2, mix: 14 } } },
  { cat: 'alt', name: "Muse – fuzz (štýl)",
    desc: "Matt Bellamy má fuzz Z.Vex Fuzz Factory zabudovaný v gitarách Manson (intro Plug In Baby) a hrá cez Diezel VH4 zmiešaný s Vox AC30. Tu divoký fuzz do nemeckého high-gainu.",
    p: { gate: { on: true, thresh: -58, release: 60 }, drive: { on: true, mode: 'fuzz', drive: 7, tone: 6, level: 6 }, amp: A('german', 4.5, 6, 5, 6.5, 6, 5, 6, 4.5), cab: METAL_CAB({ micA: M({ x: 0.28 }) }), doubler: { on: true, width: 90, time: 18 }, reverb: { on: true, mode: 'room', decay: 1.1, mix: 8 } } },
  { cat: 'alt', name: "Red Hot Chili Peppers – Frusciante (štýl)",
    desc: "John Frusciante hral na Stratocasteroch cez Marshall Major 200 W (čisté) a Marshall Silver Jubilee (skreslené), skreslenie pridával Boss DS-1 (Under the Bridge, Californication). Tu funky, priezračný crunch na akordy a melódie.",
    p: { gate: { on: true, thresh: -64, release: 100 }, comp: { on: true, sustain: 3, attack: 10, level: 0 }, amp: A('britcrunch', 4.5, 5, 6, 6.5, 6, 3, 6, 4), cab: CAB('4x12', 'greenback', { lowCut: 70, highCut: 10500, micA: M({ x: 0.3 }) }), reverb: { on: true, mode: 'room', decay: 1.2, mix: 10 } } },
  { cat: 'alt', name: "Arctic Monkeys / indie rock (štýl)",
    desc: "Alex Turner nahrával debut na bielom Stratocasteri cez Orange AD30 (iný zdroj uvádza Vox AC15), Jamie Cook na Telecasteri cez Hiwatt. Suchý, stredový indie rock crunch z „oranžového“ zosilňovača.",
    p: { gate: { on: true, thresh: -62, release: 80 }, amp: A('citrus', 6, 5, 6.5, 6, 5.5, 4, 6, 4), cab: CAB('2x12c', 'v30', { lowCut: 70, highCut: 10000, micA: M({ x: 0.3 }) }), reverb: { on: true, mode: 'room', decay: 1, mix: 9 } } },
  { cat: 'alt', name: "Oasis – britpop stena (štýl)",
    desc: "Noel Gallagher nahral na Definitely Maybe množstvo vrstiev gitár (producent Owen Morris časť z nich odstránil); podľa MusicRadar hral na Les Paule cez kombináciu Marshallu a Vox AC30. Hustá stena gitár s veľa stredmi a širokými dvojitými stopami.",
    p: { gate: { on: true, thresh: -62, release: 80 }, drive: { on: true, mode: 'od', drive: 3, tone: 6, level: 6.5 }, amp: A('britcrunch', 6.5, 5, 7, 6, 6, 4, 6, 5), cab: CAB('4x12', 'greenback', { lowCut: 70, highCut: 10000, micA: M({ x: 0.3 }) }), doubler: { on: true, width: 100, time: 20 }, reverb: { on: true, mode: 'plate', decay: 1.6, mix: 12 } } },
  { cat: 'alt', name: "Post-rock – crescendo (štýl)",
    desc: "Explosions in the Sky hrajú na Fender Twin a Dual Showman s delaymi Line 6 DL4 a Ibanez DE7, Mogwai na Fenderoch a Orange – žáner stavia na čistom zosilňovači s veľkou rezervou. Zvonivé tóny s dlhým delayom a obrovskou sálou na gradácie.",
    p: { gate: { on: true, thresh: -66, release: 140 }, comp: { on: true, sustain: 5, attack: 12, level: 0 }, amp: A('chime', 4, 4.5, 5.5, 6.5, 6, 2, 6, 3.5), cab: CAB('2x12o', 'blue', { lowCut: 80, highCut: 11000, micA: M({ x: 0.3, dist: 0.02 }) }), delay: { on: true, mode: 'pingpong', time: 520, feedback: 45, mix: 30, tone: 4 }, reverb: { on: true, mode: 'hall', decay: 6, predelay: 40, tone: 5, mix: 35 } } },
  { cat: 'clean', name: "Country – chicken pickin' (štýl)",
    desc: "Jasný, kompresovaný Telecaster zvuk s krátkym „slapback“ delayom – klasický country.",
    p: { gate: { on: true, thresh: -68, release: 100 }, comp: { on: true, sustain: 6, attack: 3, level: 0 }, amp: A('usclean', 4.5, 4, 5.5, 7.5, 7, 2, 5, 3), cab: CAB('2x12o', 'jensen', { lowCut: 80, highCut: 12000, micA: M({ x: 0.25, dist: 0.02 }) }), delay: { on: true, mode: 'analog', time: 110, feedback: 5, mix: 22, tone: 6 }, reverb: { on: true, mode: 'spring', decay: 1.4, mix: 12 } } },
  { cat: 'clean', name: "Neo-soul / R&B čistý (štýl)",
    desc: "Teplý, okrúhly čistý zvuk s pomalým chorusom a plate reverbom na akordy a „licky“.",
    p: { gate: { on: true, thresh: -68, release: 120 }, comp: { on: true, sustain: 3, attack: 15, level: 0 }, amp: A('usclean', 3.5, 6, 5, 4.5, 4.5, 3, 5, 7), cab: CAB('1x12o', 'creamback', { lowCut: 50, highCut: 9000, micA: M({ x: 0.35, dist: 0.03 }) }), mod: { on: true, mode: 'chorus', rate: 0.4, depth: 5, mix: 4 }, reverb: { on: true, mode: 'plate', decay: 2, mix: 18 } } },
  { cat: 'clean', name: "John Mayer – čistý (štýl)",
    desc: "John Mayer hrá na zosilňovačoch Dumble (Steel String Singer, Small Special), podpisových Two-Rock a Fenderoch. Plný, „sklenený“ čistý zvuk na hranici crunchu – priblíženie.",
    p: { gate: { on: true, thresh: -66, release: 120 }, amp: A('ods', 3.5, 5, 6, 6, 5.5, 3, 6, 6), cab: CAB('1x12o', 'creamback', { lowCut: 50, highCut: 10000, micA: M({ x: 0.3, dist: 0.02 }) }), reverb: { on: true, mode: 'spring', decay: 1.8, mix: 16 } } },
  { cat: 'clean', name: "Indie čistý (Vox)",
    desc: "Zvonivý čistý zvuk britského komba s pružinovým reverbom na indie a pop.",
    p: { gate: { on: true, thresh: -66, release: 120 }, amp: A('chime', 3, 4.5, 5.5, 6.5, 6, 2, 6, 7.5), cab: CAB('2x12o', 'blue', { lowCut: 70, highCut: 11000, micA: M({ x: 0.3, dist: 0.02 }) }), reverb: { on: true, mode: 'spring', decay: 2, mix: 18 } } },
  { cat: 'clean', name: "Čisté metal arpeggiá (štýl)",
    desc: "Čisté intro a balady v metale (napr. tiché pasáže Metallica, Iron Maiden, Opeth): chorus, delay a sála.",
    p: { gate: { on: true, thresh: -66, release: 120 }, comp: { on: true, sustain: 4, attack: 12, level: 0 }, amp: A('usclean', 3.5, 5.5, 4.5, 6, 5.5, 3, 5, 6), cab: CAB('2x12o', 'jensen', { lowCut: 60, highCut: 11000, micA: M({ x: 0.3, dist: 0.02 }) }), mod: { on: true, mode: 'chorus', rate: 0.6, depth: 5, mix: 5 }, delay: { on: true, mode: 'stereo', time: 400, feedback: 28, mix: 18, tone: 5 }, reverb: { on: true, mode: 'hall', decay: 2.6, mix: 20 } } },
  { cat: 'clean', name: "Lo-fi čistý (tremolo)",
    desc: "Teplý, mierne tmavý čistý zvuk s tremolom a páskovým delayom – lo-fi a dream pop.",
    p: { gate: { on: true, thresh: -66, release: 120 }, amp: A('tweed', 3, 5.5, 5, 4.5, 4.5, 3, 5, 7.5), cab: CAB('1x12o', 'jensen', { lowCut: 60, highCut: 7500, micA: M({ x: 0.4, dist: 0.04 }) }), mod: { on: true, mode: 'tremolo', rate: 3.5, depth: 4, mix: 5 }, delay: { on: true, mode: 'tape', time: 380, feedback: 30, mix: 20, tone: 3 }, reverb: { on: true, mode: 'spring', decay: 2.2, mix: 18 } } },
  // ---- band presets researched for the user's list (round 2) ----
  { cat: 'thrash', name: "Machine Head – Burn My Eyes (štýl)",
    desc: "Robb Flynn o svojom zvuku: neupravený Peavey 5150 (prezývka „Bubba“), ktorý používa odjakživa, spolu s Marshallom; podľa Peavey ho mal už pri nahrávaní Burn My Eyes. Gitara Gibson Explorer s EMG, Davidian je v drop B. Tu 5150 s ostrými výškami a tesnými basmi – dobre na flažolety.",
    p: { gate: { on: true, thresh: -55, release: 45 }, amp: A('m51', 7.5, 6, 5, 7, 6.5, 5.5, 5, 5), cab: METAL_CAB({ micA: M({ x: 0.22, y: 0.05 }) }), doubler: { on: true, width: 90, time: 17 }, reverb: { on: true, mode: 'room', decay: 0.9, mix: 6 } } },
  { cat: 'thrash', name: "Annihilator – Alice in Hell (štýl)",
    desc: "Jeff Waters nahral, zahral a zmixoval Alice in Hell sám; zdroje uvádzajú Marshall JCM800 s reproboxmi Marshall 1960 (Greenback), mikrofón SM57 a takmer žiadne efekty, na „zrno“ pedál Boss OD-1. Tu JCM800 s jemným overdrivom – rýchle, presné a ostré riffy.",
    p: { gate: { on: true, thresh: -55, release: 45 }, drive: { on: true, mode: 'od', drive: 1, tone: 6.5, level: 7.5 }, amp: A('brit800', 7.5, 5, 6, 7, 6.5, 4.5, 5, 5), cab: METAL_CAB({ speaker: 'greenback', micA: M({ x: 0.22, y: 0.04 }) }), doubler: { on: true, width: 85, time: 17 }, reverb: { on: true, mode: 'room', decay: 0.8, mix: 6 } } },
  { cat: 'extreme', name: "Crowbar – sludge (štýl)",
    desc: "Kirk Windstein hral desaťročia na tranzistorových zosilňovačoch Randall s reproboxmi Marshall 1960B a je dlhoročný fanúšik pedála Boss Metal Zone (dnes Quad Cortex a koncový Fryette). Tu Metal Zone do tranzistorového high-gainu: pomalé, hutné a ťažké riffy.",
    p: { gate: { on: true, thresh: -58, release: 80 }, drive: { on: true, mode: 'metal', drive: 3, tone: 5, level: 7 }, amp: A('modern', 5.5, 7, 5, 5.5, 5, 6.5, 5, 5), cab: METAL_CAB({ highCut: 8000, micA: M({ x: 0.3, y: 0.06 }) }), doubler: { on: true, width: 85, time: 19 }, reverb: { on: true, mode: 'room', decay: 1.2, mix: 8 } } },
  { cat: 'extreme', name: "Acid Bath – When the Kite String Pops (štýl)",
    desc: "Obaja gitaristi hrali s veľkým ziskom v ladení C štandard alebo nižšie (MusicRadar). Sammy Duet na Ibanez s EMG 81 a Marshall JCM900, Mike Sanchez na Randall RG100ES; obaja podľa Equipboard s pedálom Boss Metal Zone. Tu Metal Zone do britského high-gainu – špinavý sludge.",
    p: { gate: { on: true, thresh: -58, release: 70 }, drive: { on: true, mode: 'metal', drive: 3.5, tone: 5.5, level: 6.5 }, amp: A('brit800', 6.5, 6.5, 5.5, 6, 6, 5.5, 5, 4.5), cab: METAL_CAB({ micA: M({ x: 0.28, y: 0.05 }) }), doubler: { on: true, width: 90, time: 18 }, reverb: { on: true, mode: 'room', decay: 1.1, mix: 8 } } },
  { cat: 'extreme', name: "Nailbomb – Point Blank (štýl)",
    desc: "Max Cavalera chcel „ultra ťažké“ gitary ako na albume Fudge Tunnel a Alex Newport mu ukázal, ako ich hrá; podľa Equipboard hral Max na Gibson SG cez lampový Peavey. Presná zostava nie je zdokumentovaná – priblíženie: surový, tvrdý industriálny groove s tvrdou bránou.",
    p: { gate: { on: true, thresh: -50, release: 35 }, amp: A('m51', 7.5, 6.5, 5.5, 6, 6, 6, 5, 5), cab: METAL_CAB({ highCut: 8500, micA: M({ x: 0.25, y: 0.05 }) }), doubler: { on: true, width: 90, time: 17 }, reverb: { on: true, mode: 'room', decay: 0.8, mix: 5 } } },
  { cat: 'extreme', name: "Type O Negative – gothic doom (štýl)",
    desc: "Kenny Hickey mal chorus stále zapnutý (skôr Boss CE-2, neskôr podpisový Jessup) a efekty v racku (TC G-Force, Alesis Quadraverb); hrával na Gibson SG. O zosilňovačoch sa zdroje rozchádzajú (Mesa/Boogie Triaxis s 2:90, Bogner Ecstasy). Tu hutný, pomalý zvuk s chorusom a veľkou sálou.",
    p: { gate: { on: true, thresh: -60, release: 90 }, amp: A('calimark', 6, 6.5, 5, 5.5, 5, 5.5, 5, 5, { geq: [2, 1, -1, 1, 1] }), cab: METAL_CAB({ highCut: 8000, micA: M({ x: 0.32, y: 0.06 }) }), mod: { on: true, mode: 'chorus', rate: 0.6, depth: 6, mix: 6 }, reverb: { on: true, mode: 'hall', decay: 2.6, mix: 16 } } },
  { cat: 'heavy', name: "Iron Maiden – Dave Murray sólo (štýl)",
    desc: "Zostava Davea Murraya z turné Piece of Mind (šablóna Line 6): Cry Baby wah, MXR Distortion+, ekvalizér MXR, Phase 90 a analógový delay Yamaha do Marshallu 2204. Tu distortion pedál do Marshallu s jemným phaserom a analógovým delayom na legato sóla.",
    p: { gate: { on: true, thresh: -60, release: 70 }, drive: { on: true, mode: 'dist', drive: 4, tone: 6, level: 6.5 }, amp: A('brit800', 6, 5, 7, 6, 6, 4, 6, 5.4), cab: METAL_CAB({ speaker: 'greenback', micA: M({ x: 0.3 }) }), mod: { on: true, mode: 'phaser', rate: 0.5, depth: 5, mix: 4 }, delay: { on: true, mode: 'analog', time: 400, feedback: 25, mix: 15, tone: 4 }, reverb: { on: true, mode: 'hall', decay: 1.6, mix: 10 } } },
  { cat: 'heavy', name: "HIM – love metal (štýl)",
    desc: "Linde Lindström hrá väčšinu kariéry na gitarách Gibson SG; neskôr na dvoch hlavách Laney a na sólo Peavey 5150, s fuzz pedálmi. Zostava z obdobia Razorblade Romance nie je zdokumentovaná – priblíženie: hutný, melodický gothic rock so sálou.",
    p: { gate: { on: true, thresh: -60, release: 70 }, amp: A('brit800', 6.5, 6, 6, 5.5, 5.5, 5, 6, 5), cab: METAL_CAB({ highCut: 8500, micA: M({ x: 0.3, y: 0.05 }) }), doubler: { on: true, width: 85, time: 19 }, reverb: { on: true, mode: 'hall', decay: 2.2, mix: 14 } } },
  { cat: 'modern', name: "Limp Bizkit – Wes Borland (štýl)",
    desc: "Zostava Wesa Borlanda z turné Significant Other (šablóna Line 6): 7-strunový Ibanez vo vlastnom ladení C#-F#-B-E-G#-C#-C#, Mesa/Boogie Dual Rectifier, MXR Phase 90, Boss CE-300 chorus a Boss RV-5. Tu Rectifier na tvrdé, poskakujúce riffy (chorus a phaser zapni na čisté party).",
    p: { gate: { on: true, thresh: -54, release: 50 }, amp: A('calirecto', 6, 6.5, 4.5, 6, 6, 6.5, 5, 4.6), cab: METAL_CAB({ micA: M({ x: 0.28, y: 0.06 }) }), doubler: { on: true, width: 95, time: 19 }, reverb: { on: true, mode: 'room', decay: 1, mix: 7 } } },
  { cat: 'modern', name: "Avenged Sevenfold – rytmus (štýl)",
    desc: "Rytmus z obdobia City of Evil: šablóna Line 6 pre Beast and the Harlot uvádza oboch gitaristov v drop D s pedálom Boss SD-1 do Bogner Uberschall a reproboxu 4x12 s V30. Tu overdrive ako boost do nemeckého high-gainu.",
    p: { gate: { on: true, thresh: -55, release: 45 }, drive: { on: true, mode: 'od', drive: 0.5, tone: 6, level: 7.5 }, amp: A('german', 6.5, 6, 6, 6.5, 6, 5, 5, 5), cab: METAL_CAB({ micA: M({ x: 0.25, y: 0.05 }) }), doubler: { on: true, width: 95, time: 18 }, reverb: { on: true, mode: 'room', decay: 0.9, mix: 6 } } },
  { cat: 'alt', name: "Alice in Chains – Dirt (štýl)",
    desc: "Jerry Cantrell hral na Facelift a Dirt cez Marshall JCM800 upravený Reinholdom Bognerom; na Dirt podľa zdrojov miešali Bogner Fish (basy), Bogner Ecstasy (stredy) a Rockman (výšky) cez koncový VHT do reproboxu Marshall. Tu upravený Marshall: hutný, tmavý a spevavý grunge.",
    p: { gate: { on: true, thresh: -60, release: 70 }, amp: A('hotrod', 6.5, 6, 6, 5.5, 5, 5, 6, 5), cab: METAL_CAB({ speaker: 'greenback', highCut: 8500, micA: M({ x: 0.32, y: 0.06 }) }), doubler: { on: true, width: 85, time: 20 }, reverb: { on: true, mode: 'room', decay: 1.2, mix: 9 } } },
  { cat: 'alt', name: "Creed – Mark Tremonti (štýl)",
    desc: "V ére Creed hral Mark Tremonti na Mesa/Boogie Dual Rectifier (pridával aj basový reprobox pre viac spodku) a na podpisovej gitare PRS; presná zostava z Human Clay nie je zdokumentovaná. Tu Rectifier s plnými basmi a širokými gitarami.",
    p: { gate: { on: true, thresh: -58, release: 60 }, amp: A('calirecto', 6, 6.5, 5.5, 6, 5.5, 6.5, 5, 4.7), cab: METAL_CAB({ micA: M({ x: 0.3, y: 0.06 }) }), doubler: { on: true, width: 95, time: 19 }, reverb: { on: true, mode: 'room', decay: 1.1, mix: 8 } } },
  { cat: 'alt', name: "Seether (štýl)",
    desc: "Shaun Morgan hral skreslené party na Mesa/Boogie Triple Rectifier a čisté na rackovej verzii Mesa/Boogie Lone Star (rozbor Premier Guitar); hlavná gitara Schecter v drop C, Tonight v drop B. Tu Triple Rectifier na hutný post-grunge.",
    p: { gate: { on: true, thresh: -57, release: 55 }, amp: A('calirecto', 6.5, 6.5, 5, 6, 6, 6, 5, 4.7), cab: METAL_CAB({ micA: M({ x: 0.28, y: 0.05 }) }), doubler: { on: true, width: 90, time: 18 }, reverb: { on: true, mode: 'room', decay: 1, mix: 7 } } },
  { cat: 'alt', name: "Staind – Break the Cycle (štýl)",
    desc: "Mike Mushok používa veľa znížených ladení – napríklad drop G# s dvoma najvyššími strunami o poltón vyššie (Ultimate Guitar), od roku 2008 barytónové PRS. Zosilňovače z Break the Cycle nie sú zdokumentované – priblíženie: tmavý, hutný a pomalší zvuk s basmi.",
    p: { gate: { on: true, thresh: -57, release: 60 }, amp: A('calirecto', 5.5, 7, 4.5, 5.5, 5, 6.5, 5, 5), cab: METAL_CAB({ highCut: 8000, micA: M({ x: 0.32, y: 0.07 }) }), doubler: { on: true, width: 90, time: 19 }, reverb: { on: true, mode: 'room', decay: 1.2, mix: 9 } } },
  { cat: 'alt', name: "Thirty Seconds to Mars (štýl)",
    desc: "Zostava z A Beautiful Lie nie je zdokumentovaná; Tomo Miličević podľa Equipboard hrá na Les Paul Custom a v jednom videu je vidieť Mesa/Boogie Dual Rectifier. Priblíženie: hutné, „arénové“ gitary s delayom a veľkou sálou.",
    p: { gate: { on: true, thresh: -58, release: 60 }, amp: A('calirecto', 5.5, 6, 5.5, 6, 6, 5.5, 5, 4.4), cab: METAL_CAB({ micA: M({ x: 0.3 }) }), doubler: { on: true, width: 100, time: 20 }, delay: { on: true, mode: 'stereo', time: 380, feedback: 25, mix: 12, tone: 5 }, reverb: { on: true, mode: 'hall', decay: 2.4, mix: 16 } } },
  { cat: 'alt', name: "The Offspring – Smash (štýl)",
    desc: "Dexter Holland: kapela si zložila na jeden zosilňovač a jeden reprobox, ktoré zdieľali, a Smash nahrali na Mesa/Boogie Mark IV; Noodles označuje Mark IV za „poznávací znak“ ich zvuku. Gitary Ibanez. Tu Mark IV na rýchly, jasný punk rock.",
    p: { gate: { on: true, thresh: -60, release: 70 }, amp: A('calimark', 6.5, 5.5, 6, 6.5, 6, 4.5, 5, 5, { geq: [2, 0, -1, 1, 2] }), cab: METAL_CAB({ micA: M({ x: 0.27 }) }), doubler: { on: true, width: 95, time: 18 }, reverb: { on: true, mode: 'room', decay: 0.9, mix: 6 } } },
  { cat: 'rock', name: "Audioslave – Cochise (štýl)",
    desc: "Tom Morello hrá roky na 50-wattovom Marshall JCM800 2205 (len skreslený kanál) do reproboxu Peavey 4x12, s pedálmi Boss DD-3, DigiTech Whammy, Cry Baby, MXR Phase 90 a Boss TR-2. Na Cochise nastavuje delay na rýchly slapback s vysokou spätnou väzbou – zvuk „helikoptéry“. Tu presne to.",
    p: { gate: { on: true, thresh: -60, release: 70 }, amp: A('brit800', 6.5, 5, 6, 6.5, 6, 4.5, 5, 5), cab: METAL_CAB({ micA: M({ x: 0.28 }) }), delay: { on: true, mode: 'stereo', time: 55, feedback: 65, mix: 30, tone: 6 }, reverb: { on: true, mode: 'room', decay: 0.9, mix: 6 } } },
  { cat: 'other', name: "Tom Morello – Whammy sólo (štýl)",
    desc: "Morello používa DigiTech Whammy naplno (napríklad sólo v Like a Stone) do Marshallu JCM800 2205. Tu Pitch o oktávu vyššie bez pôvodného signálu, krátky delay a JCM800. Na sekanie zvuku ako killswitch zapni Moduláciu v režime Killswitch.",
    p: { gate: { on: true, thresh: -60, release: 70 }, pitch: { on: true, mode: 'octup', interval: 12, mix: 100 }, amp: A('brit800', 6.5, 5, 6, 6.5, 6, 4.5, 5, 5), cab: METAL_CAB({ micA: M({ x: 0.28 }) }), mod: { on: false, mode: 'stutter', rate: 6, depth: 10, mix: 5 }, delay: { on: true, mode: 'stereo', time: 300, feedback: 20, mix: 14, tone: 6 }, reverb: { on: true, mode: 'room', decay: 1, mix: 8 } } },
  { cat: 'rock', name: "Scorpions – Rudolf Schenker (štýl)",
    desc: "Rudolf Schenker o zvuku skladieb ako Rock You Like a Hurricane: „tón je Flying V a zosilňovač Marshall“ (od 70. rokov 50-wattový Marshall); Matthias Jabs hral na Explorer. Tu Marshall so stredmi, dve gitary a plate reverb.",
    p: { gate: { on: true, thresh: -60, release: 70 }, amp: A('brit800', 6, 5, 6.5, 6, 6, 4, 6, 5.5), cab: CAB('4x12', 'greenback', { lowCut: 70, highCut: 9500, micA: M({ x: 0.3 }) }), doubler: { on: true, width: 85, time: 19 }, reverb: { on: true, mode: 'plate', decay: 1.5, mix: 11 } } },
  { cat: 'rock', name: "Skid Row – 80s hard rock (štýl)",
    desc: "Zdroje sa rozchádzajú: na debute podľa fór Marshall JCM800 (prípadne predzosilňovač ADA MP-1) a gitary s EMG či JB, na Slave to the Grind hlavy Rivera alebo podľa iného zdroja JCM800 a Mesa/Boogie Dual Rectifier. Tu hutný hard rock 80. rokov na Marshalli s dvoma gitarami.",
    p: { gate: { on: true, thresh: -60, release: 70 }, drive: { on: true, mode: 'od', drive: 1, tone: 6, level: 7 }, amp: A('brit800', 7, 5, 6.5, 6.5, 6.5, 4.5, 5, 5), cab: METAL_CAB({ micA: M({ x: 0.27 }) }), doubler: { on: true, width: 90, time: 18 }, reverb: { on: true, mode: 'plate', decay: 1.4, mix: 10 } } },
  { cat: 'rock', name: "Guns N' Roses – Sweet Child O' Mine (štýl)",
    desc: "Rovnaký prenajatý Marshall Super Lead ako na celom Appetite, hraný na krkovom snímači Les Paulu s mierne ubraným tónom; zisk je stredný. Na sólo zapni wah (Slash hrá na Cry Baby) a nechaj ho stáť zhruba v polovici.",
    p: { gate: { on: true, thresh: -60, release: 70 }, wah: { on: false, mode: 'wah', pedal: 5.5, q: 6, rate: 1, mix: 100 }, amp: A('hotrod', 5, 4, 6, 7.5, 6, 4, 6, 4.7), cab: CAB('4x12', 'greenback', { lowCut: 70, highCut: 9500, micA: M({ x: 0.3 }) }), delay: { on: true, mode: 'analog', time: 360, feedback: 15, mix: 8, tone: 4 }, reverb: { on: true, mode: 'plate', decay: 1.6, mix: 12 } } },
  { cat: 'rock', name: "Gary Moore – Still Got the Blues (štýl)",
    desc: "Podľa jeho dlhoročného technika Grahama Lilleyho: Les Paul z roku 1959, reedícia Marshall JTM45 (1989) a pedál Marshall Guv'nor; sólo je prvý záber. Tu Guv'nor do Marshallu JTM, jemný delay a sála na spevavé, dlhé tóny.",
    p: { gate: { on: true, thresh: -64, release: 110 }, drive: { on: true, mode: 'dist', drive: 4.5, tone: 6, level: 6.5 }, amp: A('britcrunch', 5.5, 5, 6.5, 6, 5.5, 4, 6, 4.1), cab: CAB('4x12', 'greenback', { lowCut: 70, highCut: 9000, micA: M({ x: 0.3 }) }), delay: { on: true, mode: 'analog', time: 420, feedback: 20, mix: 12, tone: 4 }, reverb: { on: true, mode: 'hall', decay: 2, mix: 14 } } },
  { cat: 'other', name: "Buckethead – killswitch (štýl)",
    desc: "Buckethead hrá na podpisovom Gibson Les Paul s killswitchmi (okrúhle tlačidlá z hracích automatov) cez hlavy Mesa/Boogie Triple Rectifier a používa DigiTech Whammy. Tu Rectifier a Modulácia v režime Killswitch, ktorá zvuk rytmicky seká – Tempo nastav podľa skladby, na bežné sólo Moduláciu vypni.",
    p: { gate: { on: true, thresh: -60, release: 60 }, amp: A('calirecto', 7, 5.5, 5.5, 6.5, 6, 5, 5, 5.7), cab: METAL_CAB({ micA: M({ x: 0.27 }) }), mod: { on: true, mode: 'stutter', rate: 6, depth: 10, mix: 5 }, delay: { on: true, mode: 'stereo', time: 340, feedback: 18, mix: 10, tone: 5 }, reverb: { on: true, mode: 'room', decay: 1, mix: 8 } } },
  { cat: 'clean', name: "Jeff Buckley – Hallelujah (štýl)",
    desc: "Jeff Buckley hral na Telecasteri cez čistý Fender a reverb do Hallelujah je z racku Alesis Quadraverb – upravená predvoľba „Taj Mahal“; na skreslenie mal Mesa/Boogie Dual Rectifier Trem-O-Verb a na sóla Big Muff. Tu čistý Fender a dlhá, priestorná sála.",
    p: { gate: { on: true, thresh: -66, release: 120 }, amp: A('usclean', 3.5, 5, 5, 6.5, 6, 3, 5, 7.5), cab: CAB('2x12o', 'jensen', { lowCut: 70, highCut: 11000, micA: M({ x: 0.3, dist: 0.02 }) }), reverb: { on: true, mode: 'hall', decay: 4.5, predelay: 40, tone: 5.5, mix: 32 } } },
  { cat: 'clean', name: "Chris Isaak – Wicked Game (štýl)",
    desc: "James Calvin Wilsey nahral Wicked Game na bielom Stratocasteri (reedícia z roku 1962) cez Fender Deluxe z roku 1964; podľa neho hral pomerne „nasucho“ a delay s reverbom pridali až v mixe. Vlnenie tónov robí páka tremola na gitare. Tu čistý Fender, delay a reverb.",
    p: { gate: { on: true, thresh: -66, release: 120 }, amp: A('usclean', 3.5, 4.5, 5, 6, 5.5, 3, 5, 8.2), cab: CAB('1x12o', 'jensen', { lowCut: 70, highCut: 10000, micA: M({ x: 0.3, dist: 0.02 }) }), delay: { on: true, mode: 'analog', time: 380, feedback: 25, mix: 18, tone: 4 }, reverb: { on: true, mode: 'plate', decay: 2.6, mix: 22 } } },
  { cat: 'clean', name: "Cigarettes After Sex (štýl)",
    desc: "Zdroje sa rozchádzajú: podľa jedného rozboru Greg Gonzalez hrá na gitarách Parker Fly do zosilňovačov Ampeg SVT s reverbom Neunaber Wet a delayom Boss DD-3, podľa iných na Stratocasteri do Fender Twin. Zhodujú sa na čistom zvuku s veľkým reverbom a delayom – tu presne to, tmavšie a mäkko.",
    p: { gate: { on: true, thresh: -66, release: 120 }, comp: { on: true, sustain: 3, attack: 12, level: 0 }, amp: A('usclean', 3, 5.5, 4.5, 4.5, 4, 3, 5, 7), cab: CAB('2x12o', 'jensen', { lowCut: 60, highCut: 7000, micA: M({ x: 0.35, dist: 0.03 }) }), delay: { on: true, mode: 'stereo', time: 450, feedback: 30, mix: 22, tone: 4 }, reverb: { on: true, mode: 'hall', decay: 5, predelay: 30, tone: 4, mix: 36 } } },
  { cat: 'clean', name: "The Neighbourhood (štýl)",
    desc: "Zach Abels hrá na Fender Jazzmaster z roku 1978 (MusicRadar) cez Fender Hot Rod DeVille; kapela na stránke Boss hovorí, že „kompresor a reverb sú v podstate jadro zvuku“ (Boss CS-3, RV-5, DD-7). Tu kompresor, čistý Fender a veľký reverb.",
    p: { gate: { on: true, thresh: -66, release: 120 }, comp: { on: true, sustain: 6, attack: 8, level: 0 }, amp: A('usclean', 3.5, 4.5, 5, 6, 5.5, 3, 5, 5), cab: CAB('2x12o', 'jensen', { lowCut: 70, highCut: 10000, micA: M({ x: 0.3, dist: 0.02 }) }), delay: { on: true, mode: 'stereo', time: 400, feedback: 22, mix: 12, tone: 5 }, reverb: { on: true, mode: 'hall', decay: 3, mix: 26 } } },
  { cat: 'clean', name: "Chase Atlantic (štýl)",
    desc: "Gitarová zostava Chase Atlantic takmer nie je zdokumentovaná (podľa Equipboard biela gitara Supro a možno kombo Vox AC15) a v ich hudbe prevládajú produkcia a elektronika. Priblíženie: čistý, temný alt-R&B zvuk s chorusom, ping-pong delayom a sálou.",
    p: { gate: { on: true, thresh: -66, release: 120 }, comp: { on: true, sustain: 4, attack: 10, level: 0 }, amp: A('chime', 3, 4.5, 5, 5, 4.5, 2.5, 5, 6.1), cab: CAB('1x12o', 'blue', { lowCut: 80, highCut: 8000, micA: M({ x: 0.32, dist: 0.02 }) }), mod: { on: true, mode: 'chorus', rate: 0.4, depth: 5, mix: 4 }, delay: { on: true, mode: 'pingpong', time: 420, feedback: 28, mix: 16, tone: 4 }, reverb: { on: true, mode: 'hall', decay: 3.5, mix: 26 } } },
  { cat: 'alt', name: "Coldplay – Jonny Buckland (štýl)",
    desc: "Jonny Buckland hrá hlavne na Telecaster Thinline z roku 1972 cez Vox AC30; ich gitarový technik o jednom zvuku: „vintage RAT, potom trochu delayu do refrénov“ (na doske mal aj Line 6 DL4). Tu jemný RAT do AC30 s delayom a sálou.",
    p: { gate: { on: true, thresh: -64, release: 100 }, drive: { on: true, mode: 'dist', drive: 3, tone: 5.5, level: 6 }, amp: A('chime', 4.5, 4.5, 6, 6.5, 6, 3, 6, 4.2), cab: CAB('2x12o', 'blue', { lowCut: 80, highCut: 10500, micA: M({ x: 0.3, dist: 0.02 }) }), delay: { on: true, mode: 'stereo', time: 380, feedback: 30, mix: 20, tone: 5 }, reverb: { on: true, mode: 'hall', decay: 2, mix: 13 } } },
  { cat: 'alt', name: "The Smiths – Johnny Marr (štýl)",
    desc: "Zvonivý zvuk Johnnyho Marra: Rickenbacker 330 z roku 1983 a Fender Twin Reverb; na This Charming Man podľa neho kompresovaný Telecaster cez veľmi hlasný Twin, zdvojený s Rickenbackerom. Tu kompresor, čistý Twin a pružinový reverb.",
    p: { gate: { on: true, thresh: -66, release: 120 }, comp: { on: true, sustain: 5, attack: 6, level: 0 }, amp: A('usclean', 3.5, 4, 5.5, 7, 6.5, 2.5, 5, 4.1), cab: CAB('2x12o', 'jensen', { lowCut: 90, highCut: 11000, micA: M({ x: 0.28, dist: 0.02 }) }), doubler: { on: true, width: 70, time: 16 }, reverb: { on: true, mode: 'spring', decay: 1.6, mix: 13 } } },
  { cat: 'alt', name: "The Smiths – How Soon Is Now (tremolo)",
    desc: "Rytmickú gitaru pustili cez štyri Fender Twin so zapnutým tremolom nastaveným na tempo (125 a 375 úderov za minútu) a reverb zosilňovačov pridal pulzu dĺžku. Tu Twin s tremolom 6,25 Hz (375 za minútu) a pružinovým reverbom – na skladbu nastav Tempo podľa hrania.",
    p: { gate: { on: true, thresh: -66, release: 120 }, amp: A('usclean', 4.5, 5, 5.5, 6, 5.5, 3, 5, 7.3), cab: CAB('2x12o', 'jensen', { lowCut: 70, highCut: 10000, micA: M({ x: 0.3, dist: 0.02 }) }), mod: { on: true, mode: 'tremolo', rate: 6.25, depth: 9, mix: 3 }, reverb: { on: true, mode: 'spring', decay: 2.2, mix: 24 } } },
  { cat: 'alt', name: "Fontaines D.C. – post-punk (štýl)",
    desc: "Conor Curley a Carlos O'Connell hrajú na Fender Twin Reverb s rovným EQ ako čistom základe pre pedále; O'Connell má na skreslenie predzosilňovač Soundgas 636p (zlom ako mikrofónny predzosilňovač Grampian) a pružinový reverb, Curley na hlučné party Echo Degrader. Tu surový zlom do čistého Twinu, pružina a špinavý delay.",
    p: { gate: { on: true, thresh: -62, release: 90 }, drive: { on: true, mode: 'boost', drive: 6.5, tone: 6.5, level: 6 }, amp: A('usclean', 4.5, 5, 5, 5, 5, 3, 6, 3.8), cab: CAB('2x12o', 'jensen', { lowCut: 80, highCut: 10000, micA: M({ x: 0.3, dist: 0.02 }) }), delay: { on: true, mode: 'tape', time: 320, feedback: 35, mix: 15, tone: 4 }, reverb: { on: true, mode: 'spring', decay: 1.8, mix: 16 } } },
  { cat: 'alt', name: "Superheaven – Jar (štýl)",
    desc: "Taylor Madison vo videu Run For Cover: Jar nahrali cez hlavu Hiwatt Custom 100, obaja gitaristi s fuzzom Way Huge Swollen Pickle a Big Muff (na Jar „Op-Amp“ Big Muff), na rytmy Keeley RAT; gitary Jazzmaster. Tu Big Muff do britského zosilňovača s rezervou – hutný fuzz grunge.",
    p: { gate: { on: true, thresh: -60, release: 70 }, drive: { on: true, mode: 'muff', drive: 7, tone: 5, level: 6 }, amp: A('britcrunch', 4.5, 5.5, 6, 5.5, 5.5, 4.5, 6, 3.4), cab: METAL_CAB({ highCut: 8500, micA: M({ x: 0.3, y: 0.05 }) }), doubler: { on: true, width: 95, time: 19 }, reverb: { on: true, mode: 'room', decay: 1.2, mix: 10 } } },
  { cat: 'alt', name: "Have a Nice Life – Deathconsciousness (štýl)",
    desc: "Album stál menej ako 1000 dolárov a veľa z neho Dan Barrett nahral cez malý vstavaný mikrofón notebooku – odtiaľ jeho povestný lo-fi zvuk (gitary podľa Tima Macugu vo vani). Tu fuzz, chorus, „notebookový“ zúžený zvuk a veľká, tmavá sála.",
    p: { gate: { on: false }, drive: { on: true, mode: 'muff', drive: 6, tone: 4, level: 6 }, amp: A('britcrunch', 4.5, 5, 6, 5, 4.5, 4, 6, 4.2), cab: CAB('1x12o', 'jensen', { lowCut: 220, highCut: 4200, micA: M({ x: 0.4, dist: 0.08 }) }), mod: { on: true, mode: 'chorus', rate: 0.5, depth: 6, mix: 5 }, reverb: { on: true, mode: 'hall', decay: 4.5, predelay: 15, tone: 3.5, mix: 34 } } },
  { cat: 'alt', name: "Modern Baseball – emo (štýl)",
    desc: "Jake Ewald hrá na Telecasteroch a jeho stránka uvádza Fender Bandmaster Reverb z roku 1968, Brendan Lukens hral na Fender Twin Reverb (zdroje sú komunitné). Tu Fender na hranici zlomu – chrumkavý, priezračný emo a indie crunch.",
    p: { gate: { on: true, thresh: -64, release: 100 }, amp: A('usclean', 6.5, 4.5, 6, 6.5, 6, 3, 6, 3.7), cab: CAB('2x12o', 'jensen', { lowCut: 80, highCut: 10500, micA: M({ x: 0.3, dist: 0.02 }) }), doubler: { on: true, width: 80, time: 18 }, reverb: { on: true, mode: 'room', decay: 1, mix: 10 } } },
  // ---- DSBM: Blade and Bath and Decalius (their gear is unpublished; built from reviews, tabs and descriptions) ----
  { cat: 'dsbm', name: "Blade and Bath – Rotten in Loneliness (štýl)",
    desc: "Výbavu Denis Nidzelskiy nikde nezverejnil, preto je to zostavené podľa recenzií: od Rotten in Loneliness je tón namiesto „štrkového“ skreslenia hladší, čistejšie nahratý a menej skomprimovaný, piesne stoja na pomalých až stredných tremolo riffoch a gitary sú vrstvené. Ladenie E štandard (podľa tabulatúr). Tu hladký high-gain bez ostrých výšok, široko zdvojený, so sálou.",
    p: { gate: { on: true, thresh: -58, release: 55 }, amp: A('slo', 7, 5.5, 6, 5.5, 5, 5, 5, 5.3), cab: METAL_CAB({ lowCut: 85, highCut: 7800, micA: M({ x: 0.3, y: 0.05 }) }), doubler: { on: true, width: 100, time: 21 }, reverb: { on: true, mode: 'hall', decay: 2.6, predelay: 20, tone: 4.5, mix: 15 } } },
  { cat: 'dsbm', name: "Blade and Bath – čisté intro (štýl)",
    desc: "Takmer každá skladba na Chains of Depression začína dlhým čistým alebo akustickým introm a Shot otvára „bezútešné“ brnkanie na čistú gitaru; na Brutal Fantasies sú čisté gitary primiešané aj pod skreslené. Efekty nie sú zdokumentované – tu čistý zosilňovač s mäkkými výškami, jemným delayom a veľkou sálou.",
    p: { gate: { on: true, thresh: -68, release: 140 }, comp: { on: true, sustain: 3, attack: 12, level: 0 }, amp: A('usclean', 3, 5, 5, 5, 4.5, 3, 5, 6.8), cab: CAB('2x12o', 'jensen', { lowCut: 70, highCut: 8500, micA: M({ x: 0.32, dist: 0.02 }) }), delay: { on: true, mode: 'stereo', time: 420, feedback: 25, mix: 12, tone: 4 }, reverb: { on: true, mode: 'hall', decay: 3.8, predelay: 25, tone: 4.5, mix: 30 } } },
  { cat: 'dsbm', name: "Blade and Bath – sólo (štýl)",
    desc: "Recenzie Brutal Fantasies chvália „snové“ vedúce melódie a emotívne sóla, fanúšikovia ich prirovnávajú ku Gilmourovi. Tu spevavé, hladké sólo s dlhým sustainom, delayom okolo 480 ms a sálou – zostavené podľa opisov, nie podľa známej výbavy.",
    p: { gate: { on: true, thresh: -64, release: 100 }, comp: { on: true, sustain: 4, attack: 8, level: 0 }, amp: A('slo', 7.5, 5, 6.5, 5.5, 5, 4.5, 5, 5), cab: METAL_CAB({ lowCut: 90, highCut: 8000, micA: M({ x: 0.3 }) }), delay: { on: true, mode: 'analog', time: 480, feedback: 32, mix: 20, tone: 4 }, reverb: { on: true, mode: 'hall', decay: 3, predelay: 25, tone: 4.5, mix: 20 } } },
  { cat: 'dsbm', name: "Blade and Bath – Chains of Depression (štýl)",
    desc: "Staršie albumy podľa recenzií: lo-fi produkcia, „takmer štrkové“ skreslenie, gitary nahlas a s obaľujúcim, až dusivým tónom, ktorý zakrýva detaily, a blackgaze atmosféra. Tu hrubšie skreslenie z pedála, zúžený lo-fi zvuk a hustá sála.",
    p: { gate: { on: true, thresh: -58, release: 55 }, drive: { on: true, mode: 'dist', drive: 6, tone: 5, level: 6 }, amp: A('brit800', 5.5, 5.5, 6.5, 5, 4.5, 4.5, 5, 4.4), cab: METAL_CAB({ lowCut: 110, highCut: 6500, micA: M({ x: 0.35, y: 0.06 }) }), doubler: { on: true, width: 95, time: 20 }, reverb: { on: true, mode: 'hall', decay: 3, predelay: 15, tone: 4, mix: 22 } } },
  { cat: 'dsbm', name: "Decalius – Dehumanizing Loneliness (štýl)",
    desc: "Braulio Avelar Rodriguez nahráva všetko sám a výbavu nezverejnil. Recenzie: pomalé až stredné tempo s jednou opakovanou melódiou, „takmer heavy metalový“ gitarový tón v „zaprášenom“ lo-fi mixe, ktorý znie čisto nahratý a potom silno skomprimovaný. Ladenie E štandard (oficiálna tabulatúra Loneliness). Tu stredový Marshall, silný kompresor a zúžený zvuk so sálou.",
    p: { gate: { on: true, thresh: -58, release: 55 }, comp: { on: true, sustain: 7, attack: 5, level: 0 }, amp: A('brit800', 6.5, 5, 6.5, 6, 5.5, 4.5, 5, 4.7), cab: METAL_CAB({ lowCut: 95, highCut: 7000, micA: M({ x: 0.3, y: 0.05 }) }), doubler: { on: true, width: 95, time: 19 }, reverb: { on: true, mode: 'hall', decay: 2.4, predelay: 15, tone: 4.5, mix: 16 } } },
  { cat: 'dsbm', name: "Decalius – sólo (štýl)",
    desc: "Sólo v štýle Decalius: spevavý, saturovaný tón s dlhým sustainom, delayom a sálou. Hodnoty zosilňovača vychádzajú z odhadu ToneAdapt pre sólo Hated by Life Itself (gain 8, výšky 7, mierne vyhĺbené stredy), ktorý sám uvádza, že presná výbava nie je známa.",
    p: { gate: { on: true, thresh: -62, release: 90 }, amp: A('brit800', 8, 5.5, 5, 7, 6, 4.5, 5, 5), cab: METAL_CAB({ lowCut: 90, highCut: 8000, micA: M({ x: 0.3 }) }), delay: { on: true, mode: 'stereo', time: 450, feedback: 30, mix: 18, tone: 4.5 }, reverb: { on: true, mode: 'hall', decay: 2.8, predelay: 20, tone: 4.5, mix: 18 } } },
];

function migrate(obj) {
  if (obj && obj.amp && obj.amp.model && MODEL_MIGRATE[obj.amp.model]) obj.amp.model = MODEL_MIGRATE[obj.amp.model];
  if (obj && obj.amp && !AMP_LIST.some(([id]) => id === obj.amp.model)) obj.amp.model = 'brit800';
  return obj;
}
function presetParams(src) { const o = {}; PRESET_KEYS.forEach((k) => { o[k] = clone(src[k]); }); return o; }
function factoryState(i) {
  const s = clone(DEFAULT);
  mergeDeep(s, clone(FACTORY[i].p));
  return s;
}
const DEFAULT_PRESET = 'f:' + FACTORY.findIndex((p) => p.name.startsWith('Megadeth'));
function loadState() {
  const s = factoryState(+DEFAULT_PRESET.slice(2));
  try {
    const raw = LS.get(K_STATE) || LS.get(K_STATE_V1);
    if (raw) { const o = JSON.parse(raw); if (o && o.cab && !o.cab.micA) delete o.cab; mergeDeep(s, o); migrate(s); }
  } catch (e) { /* ignore broken storage */ }
  return s;
}

let state = loadState();
let presetSel = LS.get('gitamp.presetSel') || DEFAULT_PRESET;
let dirty = false, muted = false, tunerOn = false;
let ctx = null, nodes = null, inStream = null, running = false;
let irRaw = null, irName = '', irBuf = null;
let activeMic = 'micA';
// Live mode: the page was opened by the low-latency engine on this PC (live/engine.mjs). The sound
// then runs in that program (ASIO / WASAPI) and this page is only its control panel.
const LIVE = /^https?:$/.test(location.protocol) && /^(127\.0\.0\.1|localhost)$/.test(location.hostname) && new URLSearchParams(location.search).has('live');
const LIVE_APP = LIVE && new URLSearchParams(location.search).has('app'); // inside the Vitrium.exe window
const LIVE_NAME = LIVE_APP ? 'Vitrium' : 'Vitrium Live';
const Live = { es: null, apis: [], info: null, rate: 48000, connected: false, stats: null, tunerBusy: false, retrying: false, missing: [] };

// ---------------- knobs & controls ----------------
const refreshers = [];
function refreshAll() { refreshers.forEach((f) => f()); }
function fmtVal(d, v) { if (d.fmt) return d.fmt(v); const dec = d.dec !== undefined ? d.dec : 1; return v.toFixed(dec) + (d.unit || ''); }
function arcPath(a0, a1, r = 25) {
  const pt = (a) => { const t = a * Math.PI / 180; return [32 + r * Math.sin(t), 32 - r * Math.cos(t)]; };
  const [x0, y0] = pt(a0), [x1, y1] = pt(a1);
  return `M${x0.toFixed(2)} ${y0.toFixed(2)} A${r} ${r} 0 ${a1 - a0 > 180 ? 1 : 0} 1 ${x1.toFixed(2)} ${y1.toFixed(2)}`;
}
function makeKnob(d, get, set, size) {
  const w = el('div', 'knob ' + (size || ''));
  w.tabIndex = 0; w.setAttribute('role', 'slider'); w.setAttribute('aria-label', tr(d.label));
  if (d.title) w.title = tr(d.title);
  w.innerHTML = `<svg viewBox="0 0 64 64"><path class="k-trk" d="${arcPath(-135, 135)}"/><path class="k-val"/>` +
    `<circle class="k-cap" cx="32" cy="32" r="18"/><line class="k-ptr" x1="32" y1="32" x2="32" y2="18"/></svg>` +
    `<div class="k-lbl">${tr(d.label)}</div><div class="k-v"></div>`;
  const valP = w.querySelector('.k-val'), ptr = w.querySelector('.k-ptr'), vt = w.querySelector('.k-v');
  const toN = (v) => d.log ? Math.log(v / d.min) / Math.log(d.max / d.min) : (v - d.min) / (d.max - d.min);
  const fromN = (t) => {
    t = Math.min(1, Math.max(0, t));
    let v = d.log ? d.min * Math.pow(d.max / d.min, t) : d.min + t * (d.max - d.min);
    if (d.step) v = Math.round(v / d.step) * d.step;
    return +Math.min(d.max, Math.max(d.min, v)).toFixed(4);
  };
  const render = () => {
    const v = get();
    const t = Math.min(1, Math.max(0, toN(v)));
    const a = -135 + 270 * t;
    valP.setAttribute('d', t > 0.004 ? arcPath(-135, a) : 'M0 0');
    ptr.setAttribute('transform', `rotate(${a.toFixed(2)} 32 32)`);
    vt.textContent = fmtVal(d, v);
    w.setAttribute('aria-valuenow', String(v));
  };
  const apply = (v) => { set(v); render(); };
  let drag = null;
  w.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    e.preventDefault(); w.focus(); w.setPointerCapture(e.pointerId);
    drag = { y: e.clientY, t: toN(get()) }; w.classList.add('drag'); dragging(true);
  });
  w.addEventListener('pointermove', (e) => { if (drag) apply(fromN(drag.t + (drag.y - e.clientY) / (e.shiftKey ? 900 : 220))); });
  const end = () => { if (drag) { drag = null; w.classList.remove('drag'); dragging(false); } };
  w.addEventListener('pointerup', end);
  w.addEventListener('pointercancel', end);
  w.addEventListener('wheel', (e) => { e.preventDefault(); apply(fromN(toN(get()) - Math.sign(e.deltaY) * (e.shiftKey ? 0.005 : 0.025))); }, { passive: false });
  w.addEventListener('dblclick', () => apply(d.def));
  w.addEventListener('keydown', (e) => {
    const s = e.shiftKey ? 0.005 : 0.02; let t = toN(get());
    if (e.key === 'ArrowUp' || e.key === 'ArrowRight') t += s; else if (e.key === 'ArrowDown' || e.key === 'ArrowLeft') t -= s; else return;
    e.preventDefault(); apply(fromN(t));
  });
  refreshers.push(render); render();
  return w;
}
function setParam(sec, key, v) { if (sec === 'gate' && key === 'thresh') gateUser = true; state[sec][key] = v; changed(PRESET_KEYS.includes(sec)); }
function bindSelect(sel, get, set) { sel.addEventListener('change', () => set(sel.value)); refreshers.push(() => { sel.value = get(); }); }
function options(sel, list) { list.forEach(([v, t]) => { const o = el('option', null, t); o.value = v; sel.append(o); }); return sel; }
const K10 = (k, label, def) => ({ k, label, min: 0, max: 10, def: def !== undefined ? def : 5 });
function fmtDb(v) { return (v > 0 ? '+' : '') + (Math.round(v * 10) / 10); }

// ---------------- pedals ----------------
const PRE = [
  { id: 'gate', title: 'Noise gate', cls: 'p-gate', knobs: [
    { k: 'thresh', label: 'Prah', min: -90, max: -20, def: -62, dec: 0, unit: ' dB' },
    { k: 'release', label: 'Doznie', min: 10, max: 400, def: 80, dec: 0, unit: ' ms', log: true }] },
  { id: 'comp', title: 'Kompresor', cls: 'p-comp', knobs: [
    K10('sustain', 'Sustain', 4), { k: 'attack', label: 'Attack', min: 1, max: 50, def: 10, dec: 0, unit: ' ms', log: true },
    { k: 'level', label: 'Level', min: -12, max: 12, def: 0, unit: ' dB' }] },
  { id: 'wah', title: 'Wah / filter', cls: 'p-wah', modes: [['wah', 'Wah (pedál)'], ['autowah', 'Auto-wah'], ['autofilter', 'Auto filter']],
    knobs: [{ ...K10('pedal', 'Pedál'), byMode: { autowah: 'Citliv.', autofilter: 'Hĺbka' } }, K10('q', 'Rezon.', 6),
      { k: 'rate', label: 'Tempo', min: 0.05, max: 8, def: 1, dec: 2, unit: ' Hz', log: true, onlyIn: ['autofilter'] },
      { k: 'mix', label: 'Mix', min: 0, max: 100, def: 100, dec: 0, unit: ' %' }] },
  { id: 'pitch', title: 'Pitch / oktáva', cls: 'p-pitch',
    modes: [['octdown', 'Oktáva dole'], ['octup', 'Oktáva hore'], ['dual', 'Obe oktávy'], ['fifth', 'Kvinta +7'], ['shift', 'Vlastný posun'], ['detune', 'Detune (zdvojenie)']],
    knobs: [{ k: 'interval', label: 'Interval', min: -12, max: 12, def: 7, step: 1, fmt: (v) => (v > 0 ? '+' : '') + Math.round(v) + tr(' pt'), onlyIn: ['shift'] },
      { k: 'mix', label: 'Mix', min: 0, max: 100, def: 50, dec: 0, unit: ' %' }] },
  { id: 'drive', title: 'Drive', cls: 'p-drive',
    modes: [['boost', 'Boost'], ['od', 'Overdrive'], ['klon', 'Transparent OD'], ['dist', 'Distortion'], ['metal', 'Metal'], ['fuzz', 'Fuzz'], ['muff', 'Sustain fuzz'], ['octfuzz', 'Octave fuzz']],
    knobs: [K10('drive', 'Drive', 3), K10('tone', 'Tone'), K10('level', 'Level', 6)] },
];
const POST = [
  { id: 'eq', title: 'EQ', cls: 'p-eq', eq: true, knobs: [{ k: 'level', label: 'Level', min: -12, max: 12, def: 0, unit: ' dB' }] },
  { id: 'doubler', title: 'Doubler', cls: 'p-dbl', knobs: [
    { k: 'width', label: 'Šírka', min: 0, max: 100, def: 80, dec: 0, unit: ' %' },
    { k: 'time', label: 'Posun', min: 8, max: 35, def: 18, dec: 0, unit: ' ms' }] },
  { id: 'mod', title: 'Modulácia', cls: 'p-mod',
    modes: [['chorus', 'Chorus'], ['flanger', 'Flanger'], ['phaser', 'Phaser'], ['tremolo', 'Tremolo'], ['vibrato', 'Vibrato'], ['univibe', 'Vibe'],
      ['rotary', 'Rotačný reproduktor'], ['autopan', 'Auto-pan'], ['ring', 'Ring mod'], ['stutter', 'Killswitch (sekanie)']],
    knobs: [{ k: 'rate', label: 'Tempo', byMode: { ring: 'Nosná', rotary: 'Rýchlosť' }, min: 0.05, max: 8, def: 0.8, dec: 2, unit: ' Hz', log: true }, K10('depth', 'Hĺbka'), { ...K10('mix', 'Mix'), byMode: { stutter: 'Otvorené' } }] },
  { id: 'delay', title: 'Delay', cls: 'p-delay', tap: true,
    modes: [['stereo', 'Digitálny'], ['pingpong', 'Ping-pong'], ['analog', 'Analógový'], ['tape', 'Páskový'], ['reverse', 'Reverzný']],
    knobs: [{ k: 'time', label: 'Čas', min: 20, max: 1500, def: 380, dec: 0, unit: ' ms', log: true },
      { k: 'feedback', label: 'Opakov.', min: 0, max: 95, def: 30, dec: 0, unit: ' %' },
      { k: 'mix', label: 'Mix', min: 0, max: 100, def: 25, dec: 0, unit: ' %' }, K10('tone', 'Tone', 6)] },
  { id: 'reverb', title: 'Reverb', cls: 'p-rev', modes: [['room', 'Izba'], ['hall', 'Sála'], ['plate', 'Plate'], ['spring', 'Pružinový'], ['shimmer', 'Shimmer']],
    knobs: [{ k: 'decay', label: 'Dĺžka', min: 0.3, max: 10, def: 1.8, dec: 1, unit: ' s', log: true },
      { k: 'predelay', label: 'Predelay', min: 0, max: 200, def: 15, dec: 0, unit: ' ms' },
      K10('tone', 'Tone', 6), { k: 'mix', label: 'Mix', min: 0, max: 100, def: 15, dec: 0, unit: ' %' }] },
];
const EQ_LABELS = ['100', '200', '400', '800', '1.6k', '3.2k', '6.4k'];
const pedalInfo = {};
function vslider(label, get, set, min, max) {
  const c = el('div', 'eqb');
  const r = el('input'); r.type = 'range'; r.min = min; r.max = max; r.step = 0.5; r.title = label;
  const val = el('span', null, '0');
  r.addEventListener('input', () => { set(+r.value); val.textContent = fmtDb(+r.value); });
  r.addEventListener('dblclick', () => { r.value = 0; r.dispatchEvent(new Event('input')); });
  c.append(val, r, el('span', null, label));
  refreshers.push(() => { r.value = get(); val.textContent = fmtDb(get()); });
  return c;
}
function buildPedal(d) {
  const p = el('div', 'pedal ' + d.cls + ' k' + d.knobs.length);
  p.append(el('div', 'ptitle', d.title));
  const led = el('div', 'led'); p.append(led);
  if (d.modes) { const s = options(el('select'), d.modes); s.setAttribute('aria-label', tr(d.title)); bindSelect(s, () => state[d.id].mode, (v) => { state[d.id].mode = v; changed(true); refreshAll(); }); p.append(s); }
  if (d.eq) {
    const box = el('div', 'eqs');
    EQ_LABELS.forEach((lab, b) => box.append(vslider(lab, () => state.eq.bands[b], (v) => { state.eq.bands[b] = v; changed(true); }, -12, 12)));
    p.append(box);
    const tm = el('button', 'tm-btn', 'Zladiť podľa nahrávky'); tm.type = 'button'; tm.title = tr('Nastaví EQ tak, aby tvoj zvuk sedel na nahrávku');
    tm.addEventListener('click', openToneMatch); p.append(tm);
  }
  const kb = el('div', 'knobs');
  d.knobs.forEach((k) => {
    const kn = makeKnob(k, () => state[d.id][k.k], (v) => setParam(d.id, k.k, v), 's');
    if (k.byMode || k.onlyIn) refreshers.push(() => { // label follows the mode; knobs that do nothing in this mode fade out
      const mode = state[d.id].mode;
      if (k.byMode) { const lab = tr((k.byMode[mode]) || k.label); kn.querySelector('.k-lbl').textContent = lab; kn.setAttribute('aria-label', lab); }
      if (k.onlyIn) kn.classList.toggle('dim', !k.onlyIn.includes(mode));
    });
    kb.append(kn);
  });
  p.append(kb);
  if (d.tap) {
    const t = el('button', 'tap', 'Tap'); t.title = tr('Ťukni do rytmu – nastaví čas delayu');
    let taps = [];
    t.addEventListener('click', () => {
      const now = performance.now();
      if (taps.length && now - taps[taps.length - 1] > 2000) taps = [];
      taps.push(now); if (taps.length > 4) taps.shift();
      if (taps.length >= 2) { setParam('delay', 'time', Math.round(Math.min(1500, Math.max(20, (taps[taps.length - 1] - taps[0]) / (taps.length - 1))))); refreshAll(); }
    });
    p.append(t);
  }
  const info = el('div', 'pinfo'); p.append(info); pedalInfo[d.id] = info;
  const fsw = el('button', 'fs'); fsw.title = tr('Zapnúť / vypnúť'); fsw.setAttribute('aria-label', tr(d.title) + ': ' + tr('Zapnúť / vypnúť'));
  fsw.addEventListener('click', () => { state[d.id].on = !state[d.id].on; changed(true); refreshAll(); });
  p.append(fsw);
  refreshers.push(() => { const on = !!state[d.id].on; led.classList.toggle('on', on); p.classList.toggle('off', !on); });
  return p;
}

// ---------------- amp head ----------------
function buildAmp() {
  const a = el('div', 'amp'), f = el('div', 'face'), head = el('div', 'head');
  head.append(el('div', 'logo', 'Vitrium'));
  const models = el('div', 'models');
  AMP_LIST.forEach(([v, t, desc]) => {
    const b = el('button', null, t); b.title = tr(desc);
    b.addEventListener('click', () => { state.amp.model = v; changed(true); refreshAll(); });
    refreshers.push(() => b.classList.toggle('sel', state.amp.model === v));
    models.append(b);
  });
  head.append(models); f.append(head);
  const desc = el('div', 'ampdesc');
  refreshers.push(() => {
    const m = AMP_LIST.find(([id]) => id === state.amp.model); desc.textContent = m ? tr(m[2]) : '';
    // the background glow takes the colours of the selected amp
    const c = AMP_TINT[state.amp.model] || AMP_TINT.brit800, rs = document.documentElement.style;
    rs.setProperty('--tintA', c[0]); rs.setProperty('--tintB', c[1]);
  });
  f.append(desc);
  const kb = el('div', 'knobs');
  kb.append(makeKnob({ k: 'gain', label: 'Vstup', min: -12, max: 24, def: 0, unit: ' dB', title: 'Citlivosť vstupu – silnejší vstup = viac skreslenia' }, () => state.input.gain, (v) => setParam('input', 'gain', v), 's'));
  [['gain', 'Gain'], ['bass', 'Bass'], ['mid', 'Middle'], ['treble', 'Treble'], ['presence', 'Presence'], ['depth', 'Depth'], ['master', 'Master'], ['level', 'Level']]
    .forEach(([k, lab]) => kb.append(makeKnob(K10(k, lab, k === 'depth' ? 4 : 5), () => state.amp[k], (v) => setParam('amp', k, v), 'l')));
  f.append(kb);
  const opts = el('div', 'ampopts');
  const paL = el('label', null, 'Koncové elektrónky ');
  const pa = options(el('select'), [['auto', 'podľa zosilňovača'], ['EL34', 'EL34 (britské)'], ['6L6', '6L6 (americké)'], ['EL84', 'EL84 (malé britské kombá)'],
    ['6V6', '6V6 (malé americké kombá)'], ['KT88', 'KT88 (veľká rezerva)'], ['6550', '6550 (veľká rezerva)']]);
  bindSelect(pa, () => state.amp.pa, (v) => { state.amp.pa = v; changed(true); });
  paL.append(pa); opts.append(paL);
  const geq = el('div', 'geq'); geq.append(el('span', 'ttl', '5-pásmový EQ'));
  ['80', '240', '750', '2.2k', '6.6k'].forEach((lab, i) => geq.append(vslider(lab, () => state.amp.geq[i], (v) => { state.amp.geq[i] = v; changed(true); }, -12, 12)));
  refreshers.push(() => { geq.hidden = state.amp.model !== 'calimark'; });
  opts.append(geq);
  f.append(opts);
  a.append(f);
  return a;
}

// ---------------- cabinet & microphones ----------------
const curMic = () => state.cab[activeMic];
let cabView, spkView, respSvg, respLine, irLabel, micPosTxt;
function buildCab() {
  const C = CabSim;
  const p = el('div', 'cabpanel');
  // column 1: cab, speaker, overview
  const c1 = el('div', 'cabcol');
  c1.append(el('div', 'ptitle', 'Reprobox'));
  const modeL = el('label', null, 'Režim');
  const modeS = options(el('select'), [['sim', 'Simulácia s mikrofónmi'], ['ir', 'Vlastný IR súbor (.wav)'], ['off', 'Vypnutý (priamy signál)']]);
  bindSelect(modeS, () => state.cab.mode, (v) => { state.cab.mode = v; changed(true); applyCabRouting(); requestIR(true); refreshAll(); });
  modeL.append(modeS); c1.append(modeL);
  const cabL = el('label', null, 'Box');
  const cabS = options(el('select'), Object.entries(C.CABINETS).map(([id, c]) => [id, c.name]));
  bindSelect(cabS, () => state.cab.cab, (v) => {
    state.cab.cab = v; state.cab.speaker = C.CABINETS[v].speaker;
    const n = C.CABINETS[v].spk.length;
    ['micA', 'micB'].forEach((m) => { if (state.cab[m].spk >= n) state.cab[m].spk = 0; });
    cabChanged(); refreshAll();
  });
  cabL.append(cabS); c1.append(cabL);
  const spkL = el('label', null, 'Reproduktory');
  const spkS = options(el('select'), Object.entries(C.SPEAKERS).map(([id, s]) => [id, s.name]));
  bindSelect(spkS, () => state.cab.speaker, (v) => { state.cab.speaker = v; cabChanged(); });
  spkL.append(spkS); c1.append(spkL);
  cabView = sv('svg', { class: 'cabview', viewBox: '0 0 760 760' });
  c1.append(cabView, el('div', 'muted', 'Klikni na reproduktor, na ktorý má mieriť vybraný mikrofón.'));
  // column 2: zoomed speaker with draggable microphones
  const c2 = el('div', 'cabcol');
  c2.append(el('div', 'ptitle', 'Poloha mikrofónu'));
  spkView = sv('svg', { class: 'spkview', viewBox: '-200 -200 400 400' });
  c2.append(spkView);
  const pb = el('div', 'posbtns');
  [['Stred', 0, 0], ['Okraj capu', 0.28, 0], ['Kužeľ', 0.6, 0], ['Okraj', 0.95, 0], ['Mimo', 1.3, 0]].forEach(([t, x, y]) => {
    const b = el('button', null, t);
    b.addEventListener('click', () => { if (activeMic === 'room') return; curMic().x = x; curMic().y = y; cabChanged(); });
    pb.append(b);
  });
  micPosTxt = el('div', 'micpos');
  c2.append(pb, micPosTxt);
  // column 3: microphone tabs + controls
  const c3 = el('div', 'cabcol');
  const tabs = el('div', 'mictabs');
  [['micA', 'Mikrofón A', 'a'], ['micB', 'Mikrofón B', 'b'], ['room', 'Room', 'r']].forEach(([id, t, cls]) => {
    const b = el('button', cls);
    b.addEventListener('click', () => { activeMic = id; refreshAll(); drawCab(); });
    refreshers.push(() => { b.classList.toggle('sel', activeMic === id); b.innerHTML = `${tr(t)} <span class="st">${tr(state.cab[id].on ? 'zap.' : 'vyp.')}</span>`; });
    tabs.append(b);
  });
  c3.append(tabs);
  const micBox = el('div', 'cabcol'), roomBox = el('div', 'cabcol');
  // mic controls
  const onL = el('label', 'chk'); const onC = el('input'); onC.type = 'checkbox'; onL.append(onC, document.createTextNode(tr('zapnutý')));
  onC.addEventListener('change', () => { curMic().on = onC.checked; cabChanged(); refreshAll(); });
  refreshers.push(() => { if (activeMic !== 'room') onC.checked = !!curMic().on; });
  const typeL = el('label', null, 'Typ mikrofónu');
  const typeS = options(el('select'), Object.entries(C.MICS).map(([id, m]) => [id, m.name]));
  bindSelect(typeS, () => (activeMic === 'room' ? 'd57' : curMic().type), (v) => { curMic().type = v; cabChanged(); });
  typeL.append(typeS);
  const side = el('div', 'seg');
  const bFront = el('button', null, 'Spredu'), bBack = el('button', null, 'Zozadu');
  bFront.addEventListener('click', () => { curMic().back = false; cabChanged(); refreshAll(); });
  bBack.addEventListener('click', () => { curMic().back = true; cabChanged(); refreshAll(); });
  refreshers.push(() => { if (activeMic === 'room') return; bFront.classList.toggle('sel', !curMic().back); bBack.classList.toggle('sel', !!curMic().back); });
  side.append(bFront, bBack);
  const mk = el('div', 'knobs');
  mk.append(makeKnob({ label: 'Odstup', min: 0, max: 0.5, def: 0.01, fmt: (v) => (v * 100).toFixed(v < 0.1 ? 1 : 0) + ' cm', title: 'Vzdialenosť mikrofónu od mriežky' },
    () => (activeMic === 'room' ? 0 : curMic().dist), (v) => { curMic().dist = v; cabChanged(); }, 's'));
  mk.append(makeKnob({ label: 'Náklon', min: 0, max: 60, def: 0, dec: 0, unit: '°', title: 'Náklon mikrofónu smerom do stredu reproduktora' },
    () => (activeMic === 'room' ? 0 : curMic().tilt), (v) => { curMic().tilt = v; cabChanged(); }, 's'));
  mk.append(makeKnob({ label: 'Úroveň', min: -24, max: 6, def: 0, unit: ' dB' },
    () => (activeMic === 'room' ? 0 : curMic().level), (v) => { curMic().level = v; cabChanged(); }, 's'));
  const invL = el('label', 'chk'); const invC = el('input'); invC.type = 'checkbox'; invL.append(invC, document.createTextNode(tr('otočiť fázu')));
  invC.addEventListener('change', () => { curMic().invert = invC.checked; cabChanged(); });
  refreshers.push(() => { if (activeMic !== 'room') invC.checked = !!curMic().invert; });
  micBox.append(onL, typeL, side, mk, invL);
  // room controls
  const rOnL = el('label', 'chk'); const rOn = el('input'); rOn.type = 'checkbox'; rOnL.append(rOn, document.createTextNode(tr('zapnutý')));
  rOn.addEventListener('change', () => { state.cab.room.on = rOn.checked; cabChanged(); refreshAll(); });
  refreshers.push(() => { rOn.checked = !!state.cab.room.on; });
  const rSize = el('div', 'seg');
  [['small', 'malá'], ['medium', 'stredná'], ['large', 'veľká']].forEach(([v, t]) => {
    const b = el('button', null, t);
    b.addEventListener('click', () => { state.cab.room.size = v; cabChanged(); refreshAll(); });
    refreshers.push(() => b.classList.toggle('sel', state.cab.room.size === v));
    rSize.append(b);
  });
  const rk = el('div', 'knobs');
  rk.append(makeKnob({ label: 'Úroveň', min: -40, max: 0, def: -12, dec: 0, unit: ' dB' }, () => state.cab.room.level, (v) => { state.cab.room.level = v; cabChanged(); }, 's'));
  rk.append(makeKnob({ label: 'Odstup', min: 0.5, max: 4, def: 2, dec: 1, unit: ' m' }, () => state.cab.room.dist, (v) => { state.cab.room.dist = v; cabChanged(); }, 's'));
  roomBox.append(rOnL, el('div', 'muted', 'Veľkosť miestnosti'), rSize, rk, el('div', 'muted', 'Mikrofón v miestnosti pridá priestor a „vzduch“.'));
  refreshers.push(() => { micBox.hidden = activeMic === 'room'; roomBox.hidden = activeMic !== 'room'; });
  const alL = el('label', 'chk'); const alC = el('input'); alC.type = 'checkbox'; alL.append(alC, document.createTextNode(tr('zarovnať fázu mikrofónov A a B')));
  alC.addEventListener('change', () => { state.cab.align = alC.checked; cabChanged(); });
  refreshers.push(() => { alC.checked = !!state.cab.align; });
  c3.append(micBox, roomBox, alL);
  // column 4: response graph, cut filters, IR file
  const c4 = el('div', 'cabcol');
  c4.append(el('div', 'ptitle', 'Frekvenčná odozva'));
  respSvg = sv('svg', { class: 'resp', viewBox: '0 0 300 130' });
  drawRespGrid();
  c4.append(respSvg);
  const ck = el('div', 'knobs');
  ck.append(makeKnob({ label: 'Low cut', min: 20, max: 300, def: 40, dec: 0, unit: ' Hz', log: true, title: 'Odstráni hlboké basy (metal: 80–100 Hz)' }, () => state.cab.lowCut, (v) => { state.cab.lowCut = v; changed(true); drawResp(); }, 's'));
  ck.append(makeKnob({ label: 'High cut', min: 2000, max: 20000, def: 12000, dec: 0, unit: ' Hz', log: true, fmt: (v) => (v / 1000).toFixed(1) + ' kHz', title: 'Odstráni ostré výšky (metal: 8–10 kHz)' }, () => state.cab.highCut, (v) => { state.cab.highCut = v; changed(true); drawResp(); }, 's'));
  ck.append(makeKnob({ label: 'IR hlas.', min: -18, max: 18, def: 0, unit: ' dB', title: 'Hlasitosť vlastného IR súboru' }, () => state.cab.irLevel, (v) => { state.cab.irLevel = v; changed(true); applyCabRouting(); }, 's'));
  c4.append(ck);
  const irBtn = el('button', 'small-btn', 'Načítať IR súbor…');
  const fi = el('input'); fi.type = 'file'; fi.accept = '.wav,audio/wav,audio/x-wav,audio/*'; fi.hidden = true;
  irBtn.addEventListener('click', () => fi.click());
  fi.addEventListener('change', async () => {
    const file = fi.files && fi.files[0]; fi.value = '';
    if (!file) return;
    try {
      const ab = await file.arrayBuffer();
      irRaw = ab; irName = file.name; storeIR(ab, file.name);
      if (ctx || (LIVE && running)) await decodeIR();
      state.cab.mode = 'ir'; changed(true); refreshAll(); applyCabRouting();
      status(tr('IR „{name}“ načítaný.', { name: file.name }));
    } catch (e) { status(tr('IR sa nepodarilo načítať: {err}', { err: e.message }), true); }
  });
  irLabel = el('div', 'irname');
  c4.append(irBtn, fi, irLabel);
  p.append(c1, c2, c3, c4);
  setupSpkDrag();
  return p;
}

function cabChanged() { changed(true); drawCab(); requestIR(false); }

function drawCab() {
  if (!cabView) return;
  const C = CabSim, cab = C.CABINETS[state.cab.cab] || C.CABINETS['4x12'];
  const W = state.cab.cab === '1x12o' ? 480 : 760, H = state.cab.cab === '4x12' ? 760 : 480;
  cabView.setAttribute('viewBox', `0 0 ${W} ${H}`);
  cabView.innerHTML = '';
  sv('rect', { class: 'box', x: 4, y: 4, width: W - 8, height: H - 8, rx: 26 }, cabView);
  sv('rect', { class: 'grill', x: 34, y: 34, width: W - 68, height: H - 68, rx: 12 }, cabView);
  const cx = W / 2, cy = H / 2;
  const micSpk = activeMic === 'room' ? -1 : curMic().spk;
  cab.spk.forEach((s, i) => {
    const c = sv('circle', { class: 'spk' + (i === micSpk ? ' sel' : ''), cx: cx + s[0] * 1000, cy: cy - s[1] * 1000, r: 150 }, cabView);
    c.addEventListener('click', () => { if (activeMic === 'room') return; curMic().spk = i; cabChanged(); refreshAll(); });
    sv('title', {}, c).textContent = tr(cab.labels[i]);
  });
  ['micA', 'micB'].forEach((m) => {
    const mc = state.cab[m];
    if (!mc.on || mc.back) return;
    const s = cab.spk[Math.min(mc.spk, cab.spk.length - 1)];
    sv('circle', { class: 'dot', cx: cx + s[0] * 1000 + mc.x * 120, cy: cy - s[1] * 1000 - mc.y * 120, r: 26, fill: m === 'micA' ? 'var(--micA)' : 'var(--micB)', 'pointer-events': 'none' }, cabView);
  });
  drawSpk();
}

function drawSpk() {
  if (!spkView) return;
  spkView.innerHTML = '';
  sv('circle', { class: 'frame', cx: 0, cy: 0, r: 172 }, spkView);
  sv('circle', { class: 'surround', cx: 0, cy: 0, r: 132 }, spkView);
  sv('circle', { class: 'cone', cx: 0, cy: 0, r: 122, fill: 'url(#coneFill)' }, spkView);
  for (let i = 0; i < 12; i++) { const a = i * Math.PI / 6; sv('line', { x1: 38 * Math.cos(a), y1: 38 * Math.sin(a), x2: 118 * Math.cos(a), y2: 118 * Math.sin(a), stroke: '#202020', 'stroke-width': 1 }, spkView); }
  sv('circle', { class: 'cap', cx: 0, cy: 0, r: 33 }, spkView);
  if (activeMic === 'room') {
    const t = sv('text', { class: 'hint', x: 0, y: 190 }, spkView); t.textContent = tr('Room mikrofón: {d} m od boxu', { d: state.cab.room.dist.toFixed(1) });
    micPosTxt.textContent = tr('Room mikrofón stojí v miestnosti pred boxom.');
    return;
  }
  const spk = curMic().spk;
  ['micB', 'micA'].forEach((m) => {
    const mc = state.cab[m];
    if (!mc.on || mc.spk !== spk || mc.back) return;
    const g = sv('g', { class: 'mk' + (m === activeMic ? '' : ' dim'), transform: `translate(${mc.x * 120} ${-mc.y * 120})` }, spkView);
    sv('circle', { r: m === activeMic ? 17 : 13, fill: m === 'micA' ? 'var(--micA)' : 'var(--micB)' }, g);
    sv('text', { x: 0, y: 1 }, g).textContent = m === 'micA' ? 'A' : 'B';
  });
  const mc = curMic();
  if (mc.back) { const t = sv('text', { class: 'hint', x: 0, y: 190 }, spkView); t.textContent = tr('Mikrofón je ZA boxom (zozadu)'); }
  else if (!mc.on) { const t = sv('text', { class: 'hint', x: 0, y: 190 }, spkView); t.textContent = tr('Mikrofón je vypnutý'); }
  micPosTxt.textContent = describePos(mc);
}

function describePos(m) {
  const r = Math.hypot(m.x, m.y);
  const where = tr(r < 0.18 ? 'stred (dust cap) – najjasnejší' : r < 0.36 ? 'okraj dust capu – vyvážený' : r < 0.75 ? 'kužeľ – tmavší, plnší' : r <= 1.02 ? 'okraj kužeľa – tmavý' : 'mimo reproduktora – veľmi tmavý');
  const dir = [];
  if (m.y > 0.12) dir.push(tr('hore')); else if (m.y < -0.12) dir.push(tr('dole'));
  if (m.x > 0.12) dir.push(tr('vpravo')); else if (m.x < -0.12) dir.push(tr('vľavo'));
  const cab = CabSim.CABINETS[state.cab.cab];
  return tr('{spk} reproduktor • {where}{dir} • {x} / {y} cm od stredu • {side} {dist} cm', {
    spk: tr(cab.labels[Math.min(m.spk, cab.labels.length - 1)]), where, dir: dir.length ? ' • ' + dir.join(' ') : '',
    x: (m.x * 12).toFixed(1), y: (m.y * 12).toFixed(1), side: tr(m.back ? 'zozadu' : 'spredu'), dist: (m.dist * 100).toFixed(1),
  });
}

function setupSpkDrag() {
  let drag = false;
  const toXY = (e) => {
    const pt = spkView.createSVGPoint(); pt.x = e.clientX; pt.y = e.clientY;
    const q = pt.matrixTransform(spkView.getScreenCTM().inverse());
    let x = q.x / 120, y = -q.y / 120;
    const r = Math.hypot(x, y); if (r > 1.6) { x *= 1.6 / r; y *= 1.6 / r; }
    return [Math.round(x * 100) / 100, Math.round(y * 100) / 100];
  };
  const move = (e) => {
    if (activeMic === 'room') return;
    const [x, y] = toXY(e);
    const m = curMic(); m.x = x; m.y = y; if (!m.on) m.on = true; if (m.back) m.back = false;
    cabChanged();
    if (activeMic === 'micB') refreshAll();
  };
  spkView.addEventListener('pointerdown', (e) => { if (e.button !== 0 || activeMic === 'room') return; drag = true; spkView.setPointerCapture(e.pointerId); dragging(true); move(e); });
  spkView.addEventListener('pointermove', (e) => { if (drag) move(e); });
  const end = () => { if (drag) { drag = false; dragging(false); requestIR(true); } };
  spkView.addEventListener('pointerup', end); spkView.addEventListener('pointercancel', end);
}

// response graph
const RX = (f) => 28 + 266 * Math.log(f / 40) / Math.log(16000 / 40);
const RY = (db) => 8 + (18 - Math.max(-30, Math.min(18, db))) * (108 / 48);
function drawRespGrid() {
  respSvg.innerHTML = '';
  [100, 1000, 10000].forEach((f) => sv('line', { class: 'grid', x1: RX(f), y1: 6, x2: RX(f), y2: 118 }, respSvg));
  [50, 200, 500, 2000, 5000].forEach((f) => sv('line', { class: 'grid', x1: RX(f), y1: 6, x2: RX(f), y2: 118, 'stroke-dasharray': '2 3' }, respSvg));
  [12, 0, -12, -24].forEach((d) => { sv('line', { class: 'grid', x1: 28, y1: RY(d), x2: 296, y2: RY(d) }, respSvg); const t = sv('text', { class: 'axis', x: 2, y: RY(d) + 3 }, respSvg); t.textContent = (d > 0 ? '+' : '') + d; });
  [[100, '100'], [1000, '1k'], [10000, '10k']].forEach(([f, t]) => { const x = sv('text', { class: 'axis', x: RX(f) - 6, y: 128 }, respSvg); x.textContent = t; });
  respLine = sv('polyline', { class: 'curve', points: '' }, respSvg);
}
let lastCurve = null;
function drawResp(curve) {
  if (curve) lastCurve = curve;
  if (!lastCurve || !respLine) return;
  const lc = state.cab.lowCut, hc = state.cab.highCut;
  const pts = CabSim.CURVE_F.map((f, i) => {
    let db = lastCurve[i];
    const xl = f / lc, xh = f / hc;
    db += 20 * Math.log10(xl * xl / Math.sqrt((1 - xl * xl) ** 2 + 2 * xl * xl) + 1e-9);
    db += 20 * Math.log10(1 / Math.sqrt((1 - xh * xh) ** 2 + 2 * xh * xh) + 1e-9);
    return RX(f).toFixed(1) + ',' + RY(db).toFixed(1);
  });
  respLine.setAttribute('points', pts.join(' '));
}

// ---------------- looper ----------------
// the buttons are numbered commands; the last few go with every parameter update (see FxProcessor)
let loopN = 0, loopHist = [], loopInfo = { m: 0, len: 0, pos: 0, max: 60 }, loopView = null;
function loopSend(act) { loopN++; loopHist = loopHist.concat({ n: loopN, act }).slice(-8); sendParams(); }
// a new audio start makes a new (empty) looper; old commands stay numbered, so they are never replayed
function loopReset() { loopInfo = { m: 0, len: 0, pos: 0, max: loopInfo.max }; }
function buildLooper() {
  const p = el('div', 'pedal p-loop looper');
  p.append(el('div', 'ptitle', 'Looper'));
  const led = el('div', 'led'); p.append(led);
  const stat = el('div', 'loopstat');
  const bar = el('div', 'loopbar'), fill = el('i'); bar.append(fill);
  const prog = el('div', 'loopprog'); prog.append(stat, bar);
  const btns = el('div', 'loopbtns');
  const main = el('button', 'small-btn loopmain'); main.addEventListener('click', () => loopSend('main'));
  const stop = el('button', 'small-btn', 'Stop'); stop.addEventListener('click', () => loopSend('stop'));
  const clr = el('button', 'small-btn', 'Vymazať'); clr.addEventListener('click', () => loopSend('clear'));
  btns.append(main, stop, clr);
  const kb = el('div', 'knobs');
  kb.append(makeKnob({ k: 'level', label: 'Level', min: 0, max: 150, def: 100, dec: 0, unit: ' %' }, () => state.looper.level, (v) => setParam('looper', 'level', v), 's'));
  p.append(btns, prog, kb);
  const MAIN = ['● Nahrávať', '▶ Prehrávať', '● Dohrávať', '▶ Prehrávať', '▶ Prehrávať'];
  const setText = (e, t) => { if (e.textContent !== t) e.textContent = t; };
  let lastW = '';
  loopView = () => { // called from the meter loop; touches the DOM only when something changed
    const i = running ? loopInfo : { m: 0, len: 0, pos: 0, max: loopInfo.max };
    setText(main, tr(MAIN[i.m] || MAIN[0]));
    if (main.disabled === running) [main, stop, clr].forEach((b) => { b.disabled = !running; });
    const s1 = i.pos.toFixed(1), s2 = i.len.toFixed(1);
    setText(stat, !running ? tr('Zapni zvuk a nahraj frázu.') : i.m === 0 ? tr('Prázdny – najviac {max} s', { max: Math.round(i.max) })
      : i.m === 1 ? tr('Nahráva… {t} s', { t: s1 }) : i.m === 2 ? tr('Hrá {t} / {len} s', { t: s1, len: s2 })
        : i.m === 3 ? tr('Dohráva {t} / {len} s', { t: s1, len: s2 }) : tr('Zastavený ({len} s)', { len: s2 }));
    const w = (i.m === 1 ? 100 * i.pos / i.max : i.len > 0 ? 100 * i.pos / i.len : 0).toFixed(1) + '%';
    if (w !== lastW) { fill.style.width = w; lastW = w; }
    led.classList.toggle('on', i.m === 1 || i.m === 2 || i.m === 3);
    led.classList.toggle('green', i.m === 2);
    p.classList.toggle('off', i.m === 0 || i.m === 4);
  };
  return p;
}

// ---------------- master ----------------
function buildMaster() {
  const m = el('div', 'master');
  m.append(el('div', 'ptitle', 'Hlasitosť'));
  m.append(makeKnob({ k: 'volume', label: 'Master', min: -40, max: 6, def: -8, unit: ' dB' }, () => state.master.volume, (v) => setParam('master', 'volume', v), 'l'));
  const lim = el('div', 'limit', 'Limit'); lim.id = 'limLed'; lim.title = tr('Svieti, keď ochranný limiter stláča príliš hlasný zvuk');
  m.append(lim);
  return m;
}

function buildUI() {
  const rowPre = $('#rowPre'), rowAmp = $('#rowAmp'), rowCab = $('#rowCab'), rowPost = $('#rowPost');
  rowPre.append(el('div', 'flowlabel', 'Vstup ▸'));
  PRE.forEach((d) => rowPre.append(buildPedal(d)));
  rowAmp.append(buildAmp());
  rowCab.append(buildCab());
  POST.forEach((d) => rowPost.append(buildPedal(d)));
  rowPost.append(buildLooper(), buildMaster());
  $('#chSel').addEventListener('change', (e) => { state.io.channel = e.target.value; changed(false); applyChannel(); });
  refreshers.push(() => { $('#chSel').value = state.io.channel; });
  refreshAll(); drawCab(); updateIrLabel();
}

// ---------------- state changes -> audio ----------------
let sendPending = false, saveTimer = 0, dragCount = 0;
function dragging(on) { dragCount = Math.max(0, dragCount + (on ? 1 : -1)); }
function workletParams() {
  const p = clone(state);
  p.master.mute = muted || (tunerOn && $('#tMute').checked);
  p.looper = { level: state.looper.level, cmd: loopN, hist: loopHist };
  return p;
}
function sendParams() {
  if (sendPending) return;
  sendPending = true;
  setTimeout(() => {
    sendPending = false;
    if (LIVE) { if (running) liveSendParams(); return; }
    if (!nodes) return;
    const p = workletParams();
    nodes.amp.port.postMessage({ type: 'params', params: p });
    nodes.fx.port.postMessage({ type: 'params', params: p });
  }, 0);
}
function changed(isTone) {
  sendParams();
  if (isTone && !dirty) { dirty = true; $('#pDirty').textContent = tr('● zmenené'); }
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => LS.set(K_STATE, JSON.stringify(state)), 400);
}

// ---------------- cabinet IR scheduling (A/B convolvers with crossfade) ----------------
let irTimer = 0, irBusyUntil = 0, irLoads = 0;
function requestIR(now) {
  if (irTimer) { if (!now) return; clearTimeout(irTimer); }
  const wait = Math.max(now ? 0 : (dragCount ? 70 : 25), irBusyUntil - performance.now());
  irTimer = setTimeout(runIR, wait);
}
function runIR() {
  irTimer = 0;
  if (state.cab.mode !== 'sim') { applyCabRouting(); return; }
  const fs = LIVE ? Live.rate : ctx ? ctx.sampleRate : 48000;
  let res;
  try { res = CabSim.build(state.cab, fs); } catch (e) { console.error(e); status(tr('Chyba simulácie reproboxu: {err}', { err: e.message }), true); return; }
  drawResp(res.curve);
  if (LIVE) { if (running) { liveSendIR('sim', res.ir); irLoads++; irBusyUntil = performance.now() + 60; } }
  else if (ctx && nodes) loadSimIR(res.ir);
}
function rampTo(param, v, t) {
  if (param.cancelAndHoldAtTime) param.cancelAndHoldAtTime(t); else { param.cancelScheduledValues(t); param.setValueAtTime(param.value, t); }
  param.linearRampToValueAtTime(v, t + 0.04);
}
function loadSimIR(ir) {
  const buf = ctx.createBuffer(1, ir.length, ctx.sampleRate);
  buf.copyToChannel(ir, 0);
  const t = ctx.currentTime + 0.005;
  const next = nodes.cabActive === 'A' ? 'B' : 'A';
  const conv = next === 'A' ? nodes.convA : nodes.convB;
  conv.buffer = buf;
  rampTo((next === 'A' ? nodes.gA : nodes.gB).gain, 1, t);
  rampTo((next === 'A' ? nodes.gB : nodes.gA).gain, 0, t);
  nodes.cabActive = next; irLoads++;
  irBusyUntil = performance.now() + 60;
  // after the crossfade, free the old convolver so only one convolution runs
  const old = next === 'A' ? nodes.convB : nodes.convA, n0 = nodes;
  setTimeout(() => { if (nodes === n0 && nodes.cabActive === next) { try { old.buffer = null; } catch (e) { /* ignore */ } } }, 120);
}
function applyCabRouting() {
  updateIrLabel();
  if (LIVE) { sendParams(); return; } // the engine routes sim IR / own IR / direct from the params
  if (!nodes) return;
  const t = ctx.currentTime, mode = state.cab.mode;
  const useIR = mode === 'ir' && !!irBuf;
  nodes.gD.gain.setTargetAtTime(mode === 'off' || (mode === 'ir' && !irBuf) ? 1 : 0, t, 0.01);
  nodes.gU.gain.setTargetAtTime(useIR ? db2lin(state.cab.irLevel) : 0, t, 0.01);
  if (mode !== 'sim') { nodes.gA.gain.setTargetAtTime(0, t, 0.01); nodes.gB.gain.setTargetAtTime(0, t, 0.01); }
  else {
    const act = nodes.cabActive === 'A' ? nodes.gA : nodes.gB;
    if ((nodes.cabActive === 'A' ? nodes.convA : nodes.convB).buffer) act.gain.setTargetAtTime(1, t, 0.01);
  }
  sendParams();
}
function updateIrLabel() {
  if (!irLabel) return;
  const wantIR = state.cab.mode === 'ir';
  irLabel.classList.toggle('warn', wantIR && !irRaw);
  irLabel.textContent = irRaw ? tr('IR súbor: {name}', { name: irName }) : tr(wantIR ? 'Najprv načítaj IR súbor (.wav)' : 'Vlastný IR súbor nie je načítaný');
}

// ---------------- audio engine ----------------
function status(msg, err) { const s = $('#status'); s.textContent = tr(msg); s.classList.toggle('err', !!err); }

async function loadWorklet(context) {
  const src = $('#worklet-src').textContent;
  // Chrome refuses blob: worklet modules on file:// pages (origin "null"), but accepts data: URLs.
  const dataUrl = () => 'data:application/javascript;base64,' + btoa(unescape(encodeURIComponent(src)));
  if (location.protocol === 'file:') { await context.audioWorklet.addModule(dataUrl()); return; }
  const blobUrl = URL.createObjectURL(new Blob([src], { type: 'application/javascript' }));
  try { await context.audioWorklet.addModule(blobUrl); }
  catch (e) { await context.audioWorklet.addModule(dataUrl()); }
  finally { URL.revokeObjectURL(blobUrl); }
}

function buildGraph() {
  const n = {};
  n.split = ctx.createChannelSplitter(2);
  n.gL = ctx.createGain(); n.gR = ctx.createGain();
  n.mix = ctx.createGain(); n.mix.channelCount = 1; n.mix.channelCountMode = 'explicit';
  n.split.connect(n.gL, 0); n.split.connect(n.gR, 1);
  n.gL.connect(n.mix); n.gR.connect(n.mix);
  const p = workletParams();
  n.amp = new AudioWorkletNode(ctx, 'gitamp-amp', { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [1], channelCount: 1, channelCountMode: 'explicit', processorOptions: { params: p } });
  n.fx = new AudioWorkletNode(ctx, 'gitamp-fx', { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [2], channelCount: 1, channelCountMode: 'explicit', processorOptions: { params: p } });
  n.mix.connect(n.amp);
  n.an = ctx.createAnalyser(); n.an.fftSize = 4096; n.mix.connect(n.an);
  const conv = () => { const c = ctx.createConvolver(); c.normalize = false; return c; };
  n.convA = conv(); n.convB = conv(); n.convU = conv();
  n.gA = ctx.createGain(); n.gB = ctx.createGain(); n.gU = ctx.createGain(); n.gD = ctx.createGain();
  n.gA.gain.value = 0; n.gB.gain.value = 0; n.gU.gain.value = 0; n.gD.gain.value = 0;
  n.amp.connect(n.convA); n.convA.connect(n.gA); n.gA.connect(n.fx);
  n.amp.connect(n.convB); n.convB.connect(n.gB); n.gB.connect(n.fx);
  n.amp.connect(n.convU); n.convU.connect(n.gU); n.gU.connect(n.fx);
  n.amp.connect(n.gD); n.gD.connect(n.fx);
  n.cabActive = 'B';
  n.fx.connect(ctx.destination);
  n.rec = new AudioWorkletNode(ctx, 'gitamp-rec', { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [1], channelCount: 2, channelCountMode: 'explicit' });
  n.recSink = ctx.createGain(); n.recSink.gain.value = 0; // keeps the recorder running, adds nothing to the sound
  n.fx.connect(n.rec); n.rec.connect(n.recSink); n.recSink.connect(ctx.destination);
  n.rec.port.onmessage = onRecPort;
  n.amp.port.onmessage = (e) => onMeter('amp', e.data);
  n.fx.port.onmessage = (e) => onMeter('fx', e.data);
  nodes = n;
  applyChannel();
}
function applyChannel() {
  if (!nodes) return;
  const c = state.io.channel, t = ctx.currentTime;
  const [l, r] = c === 'R' ? [0, 1] : c === 'LR' ? [0.5, 0.5] : [1, 0];
  nodes.gL.gain.setTargetAtTime(l, t, 0.01);
  nodes.gR.gain.setTargetAtTime(r, t, 0.01);
}
async function openInput(id) {
  if (inStream) { inStream.getTracks().forEach((t) => t.stop()); inStream = null; }
  if (nodes && nodes.src) { nodes.src.disconnect(); nodes.src = null; }
  const c = { echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: { ideal: 2 }, latency: { ideal: 0 } };
  if (id) c.deviceId = { exact: id };
  try { inStream = await navigator.mediaDevices.getUserMedia({ audio: c }); }
  catch (e) {
    if (!id || !(e.name === 'OverconstrainedError' || e.name === 'NotFoundError')) throw e;
    delete c.deviceId; state.io.inputId = '';
    inStream = await navigator.mediaDevices.getUserMedia({ audio: c });
  }
  nodes.src = ctx.createMediaStreamSource(inStream);
  nodes.src.connect(nodes.split);
}
const canSink = () => typeof AudioContext !== 'undefined' && 'setSinkId' in AudioContext.prototype;
async function refreshDevices() {
  let list = [];
  try { list = await navigator.mediaDevices.enumerateDevices(); } catch (e) { return; }
  const fill = (sel, kind, cur) => {
    sel.innerHTML = '';
    const d0 = el('option', null, '(predvolený)'); d0.value = ''; sel.append(d0);
    list.filter((d) => d.kind === kind && d.deviceId && d.deviceId !== 'default' && d.deviceId !== 'communications')
      .forEach((d, i) => sel.append(textOpt(d.label || `${tr(kind === 'audioinput' ? 'Vstup' : 'Výstup')} ${i + 1}`, d.deviceId)));
    sel.value = cur || ''; if (sel.value !== (cur || '')) sel.value = '';
  };
  fill($('#inSel'), 'audioinput', state.io.inputId);
  if (canSink()) fill($('#outSel'), 'audiooutput', state.io.outputId);
}
async function powerOn() {
  if (LIVE) return livePowerOn();
  status('Spúšťam…');
  try {
    if (!window.AudioContext || !window.AudioWorkletNode) throw new Error(tr('Tento prehliadač nepodporuje AudioWorklet. Použi aktuálny Chrome alebo Edge.'));
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) throw new Error(tr('Prehliadač nedovolil prístup k vstupu zvuku. Otvor súbor v Chrome alebo Edge.'));
    ctx = new AudioContext({ latencyHint: 'interactive' });
    await loadWorklet(ctx);
    buildGraph();
    await openInput(state.io.inputId);
    if (irRaw) { try { await decodeIR(); } catch (e) { status('Uložený IR súbor sa nepodarilo načítať.', true); } }
    if (canSink() && state.io.outputId) { try { await ctx.setSinkId(state.io.outputId); } catch (e) { state.io.outputId = ''; } }
    await ctx.resume();
    running = true;
    setPowerBtn(true);
    applyCabRouting(); requestIR(true); sendParams();
    await refreshDevices();
    const trk = inStream.getAudioTracks()[0];
    status(tr('Beží • {input} • {rate} Hz. Brnkni a sleduj pruh Vstup.', { input: trk && trk.label ? trk.label : tr('vstup'), rate: ctx.sampleRate }));
    updateLatency();
    if (tunerOn) startTuner();
  } catch (e) {
    console.error(e);
    let msg = e && e.message ? e.message : String(e);
    if (e && e.name === 'NotAllowedError') msg = tr('Prístup k vstupu bol zamietnutý. Klikni na ikonu zámku/kamery vedľa adresy a povoľ mikrofón, potom skús znova.');
    if (e && e.name === 'NotFoundError') msg = tr('Nenašiel som žiadny vstup zvuku. Pripoj zvukovku (alebo mikrofón) a skús znova.');
    status(tr('Chyba: {msg}', { msg }), true);
    await powerOff(true);
  }
}
function setPowerBtn(on) { const b = $('#powerBtn'); b.textContent = tr(on ? 'Vypnúť' : 'Zapnúť'); b.classList.toggle('on', on); setTimeout(recView, 0); }
async function powerOff(keepStatus) {
  if (LIVE) return livePowerOff(keepStatus);
  if (Rec.on) browserRec(false);
  running = false; loopReset(); stopTuner();
  if (inStream) { inStream.getTracks().forEach((t) => t.stop()); inStream = null; }
  if (ctx) { try { await ctx.close(); } catch (e) { /* ignore */ } }
  ctx = null; nodes = null; irBuf = null;
  setPowerBtn(false);
  $('#latency').textContent = '';
  if (!keepStatus) status('Vypnuté.');
}
function updateLatency() {
  if (LIVE) {
    const lat = $('#latency'), i = Live.info, s = Live.stats;
    if (!running || !i) { lat.textContent = ''; return; }
    lat.textContent = `~${Math.round(s && s.latencyMs ? s.latencyMs : i.latencyMs)} ms`;
    lat.title = tr('{name} • {api} • buffer {frames} • {how} vrátane 1 buffra na výpočet', { name: LIVE_NAME, api: i.apiName, frames: i.frames, how: tr(i.latencyExact ? 'oneskorenie podľa ovládača' : 'odhad') }) +
      (s ? tr(' • procesor {cpu} % • výpadky {x}', { cpu: s.cpu.toFixed(0), x: s.xruns + s.drops }) : '');
    return;
  }
  if (!ctx) return;
  let s = (ctx.baseLatency || 0) + (ctx.outputLatency || 0);
  try { const st = inStream.getAudioTracks()[0].getSettings(); if (typeof st.latency === 'number') s += st.latency; } catch (e) { /* ignore */ }
  $('#latency').textContent = s > 0 ? `~${Math.round(s * 1000)} ms` : '';
}

// ---------------- sound engine client (Vitrium app / Vitrium Live: live/engine.mjs on this PC) ----------------
async function livePost(path, body, binary) {
  const r = await fetch(path, { method: 'POST', headers: { 'X-Vitrium': '1', 'Content-Type': binary ? 'application/octet-stream' : 'application/json' }, body: binary ? body : JSON.stringify(body || {}) });
  if (!r.ok) throw new Error(`${LIVE_NAME}: HTTP ${r.status}`);
  return r.json();
}
// one request at a time per kind and the newest data wins, so knob changes never arrive out of order
const liveQ = {};
function liveSend(key, fn) {
  const q = liveQ[key] || (liveQ[key] = { busy: false, next: null });
  q.next = fn;
  if (q.busy) return;
  const run = () => {
    const f = q.next; q.next = null;
    if (!f) { q.busy = false; return; }
    q.busy = true;
    f().catch((e) => console.warn(e)).finally(run);
  };
  run();
}
function liveSendParams() { liveSend('params', () => livePost('/api/params', workletParams())); }
function liveSendIR(kind, f32) { const rate = Live.rate; liveSend('ir-' + kind, () => livePost(`/api/ir?kind=${kind}&rate=${rate}`, f32, true)); }
const liveHasAsio = () => Live.apis.some((a) => a.id === 'asio' && a.devices && a.devices.length);
function liveConnect() {
  if (Live.es) return;
  const es = new EventSource('/api/events');
  Live.es = es;
  es.addEventListener('hello', (e) => {
    const d = JSON.parse(e.data);
    Live.connected = true; Live.apis = d.apis || [];
    livePost('/api/lang', { lang: I18N.lang }).catch(() => { /* older engine */ }); // engine messages in our language
    sendPrefs();
    fillLiveDevices();
    if (!state.io.setupShown && !d.running) { state.io.setupShown = true; changed(false); setTimeout(() => openSettings(true), 400); }
    if (d.rec) onRec(d.rec);
    if (d.running && d.info) { liveAttach(d.info); return; }
    if (running) liveDetach();
    if (d.retrying) { liveWaiting(''); return; }
    if (!Live.missing.length) liveReadyStatus();
  });
  // a device was plugged in or out: the lists follow without restarting
  es.addEventListener('devices', (e) => {
    Live.apis = JSON.parse(e.data).apis || [];
    fillLiveDevSel();
    if (!running && !Live.retrying && !Live.missing.length) liveReadyStatus();
  });
  es.addEventListener('warn', (e) => { status(JSON.parse(e.data).msg, true); });
  es.addEventListener('rec', (e) => onRec(JSON.parse(e.data)));
  es.addEventListener('meter', (e) => { const d = JSON.parse(e.data); if (d.amp) onMeter('amp', { type: 'meter', ...d.amp }); if (d.fx) onMeter('fx', { type: 'meter', ...d.fx }); });
  es.addEventListener('stats', (e) => { Live.stats = JSON.parse(e.data); });
  es.addEventListener('status', (e) => {
    const d = JSON.parse(e.data);
    if (d.running && d.info) liveAttach(d.info);
    else if (!d.running && d.retrying) { if (running) liveDetach(); liveWaiting(d.reason); }
    else if (!d.running && (running || Live.retrying)) { liveDetach(); status(d.reason ? tr('Zvuk sa zastavil: {reason}', { reason: d.reason }) : 'Vypnuté.', !!d.reason); }
  });
  es.onerror = () => {
    if (!Live.connected) {
      status(LIVE_APP ? 'Zvukový engine Vitrium neodpovedá – zatvor Vitrium a otvor ho znova.' : 'Nedá sa spojiť s programom Vitrium Live. Beží jeho okno? (spusti „Vitrium Live.cmd“)', true);
      return;
    }
    Live.connected = false;
    if (running) liveDetach();
    status(LIVE_APP ? 'Spojenie so zvukovým enginom sa prerušilo – skúšam sa znova pripojiť…' : 'Spojenie s Vitrium Live sa prerušilo – beží ešte jeho okno? Skúšam sa znova pripojiť…', true);
  };
}
// ---------------- input calibration: noise -> gate, hardest strum -> input level (and Windows' mic level) ----------------
let calRun = null;
const dbOf = (x) => 20 * Math.log10(Math.max(x, 1e-6));
function liveInName() { // the input device chosen now (running or not)
  if (Live.info) return Live.info.api === 'asio' ? '' : Live.info.inName;
  const api = $('#apiSel').value, o = $('#inSel').selectedOptions[0];
  return api === 'asio' || !o ? '' : o.textContent;
}
async function liveMic(db) { // Windows' level of the input device (Vitrium Direct / WASAPI only)
  const name = LIVE ? liveInName() : '';
  if (!name) return null;
  try {
    if (db === undefined) {
      const r = await fetch('/api/miclevel?name=' + encodeURIComponent(name), { cache: 'no-store' });
      const j = await r.json(); return j.ok ? j : null;
    }
    const j = await livePost('/api/miclevel', { name, db }); return j.ok ? j : null;
  } catch (e) { return null; }
}

// ---------------- recording what you play ----------------
const Rec = { on: false, seconds: 0, dir: '', t0: 0, chunks: null, rate: 48000, last: null };
const fmtTime = (s) => { s = Math.max(0, Math.floor(s)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
function recView() {
  const b = $('#recBtn'), t = Rec.on ? fmtTime(Rec.seconds) : tr('Nahrávať');
  b.classList.toggle('on', Rec.on); b.disabled = !running && !Rec.on;
  if ($('#recTxt').textContent !== t) $('#recTxt').textContent = t;
  b.setAttribute('aria-pressed', String(Rec.on));
  b.title = tr(Rec.on ? 'Zastaviť nahrávanie' : 'Nahrá to, čo počuješ, do súboru WAV');
}
function recDone(d) {
  if (d.error) status(d.error, true);
  if (!d.name) return;
  Rec.last = d.file || null;
  $('#recMsg').textContent = tr('Nahrávka uložená: {name} ({t})', { name: d.name, t: fmtTime(d.seconds) });
  $('#recOpen').hidden = !LIVE || !d.file;
  $('#recInfo').hidden = false;
}
function onRec(d) { // from the engine (event or reply)
  const was = Rec.on;
  Rec.on = !!d.on; Rec.seconds = d.seconds || 0; if (d.dir) Rec.dir = d.dir;
  if (was && !d.on) recDone(d);
  recView();
}
async function toggleRec() {
  if (!LIVE) { browserRec(!Rec.on); return; }
  try { const r = await livePost('/api/record', { on: !Rec.on }); if (r.ok) onRec(r); else status(r.error || tr('neznáma chyba'), true); }
  catch (e) { status(e.message, true); }
}
// browser: a small worklet collects the output, the page writes the WAV and downloads it
function browserRec(on) {
  if (on) {
    if (!nodes || !nodes.rec || !running) { status('Najprv zapni zvuk – nahráva sa to, čo počuješ.', true); return; }
    Rec.chunks = []; Rec.rate = ctx.sampleRate; Rec.t0 = performance.now(); Rec.on = true; Rec.seconds = 0;
    nodes.rec.port.postMessage({ type: 'rec', on: true });
  } else if (Rec.on) { Rec.on = false; if (nodes && nodes.rec) nodes.rec.port.postMessage({ type: 'rec', on: false }); else finishBrowserRec(); }
  recView();
}
function onRecPort(e) {
  const d = e.data;
  if (Cap) { if (d.type === 'chunk') Cap.chunks.push([d.L, d.R]); else if (d.type === 'end') finishCapture(); return; } // tone match
  if (d.type === 'chunk' && Rec.chunks) { Rec.chunks.push([d.L, d.R]); if (Rec.chunks.length * 16384 > Rec.rate * 1800) browserRec(false); } // 30 min at most
  else if (d.type === 'end') finishBrowserRec();
}
function finishBrowserRec() {
  const ch = Rec.chunks || []; Rec.chunks = null;
  const n = ch.reduce((a, c) => a + c[0].length, 0);
  if (!n) return;
  const buf = new ArrayBuffer(44 + n * 6), v = new DataView(buf), u = new Uint8Array(buf), rate = Rec.rate;
  const str = (o, s) => { for (let i = 0; i < s.length; i++) u[o + i] = s.charCodeAt(i); };
  str(0, 'RIFF'); v.setUint32(4, 36 + n * 6, true); str(8, 'WAVE'); str(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 2, true);
  v.setUint32(24, rate, true); v.setUint32(28, rate * 6, true); v.setUint16(32, 6, true); v.setUint16(34, 24, true); str(36, 'data'); v.setUint32(40, n * 6, true);
  let o = 44;
  for (const [L, R] of ch) for (let i = 0; i < L.length; i++) for (const x of [L[i], R[i]]) { const s = x >= 1 ? 8388607 : x <= -1 ? -8388608 : Math.round(x * 8388607); u[o++] = s & 255; u[o++] = (s >> 8) & 255; u[o++] = (s >> 16) & 255; }
  const d = new Date(), z = (x) => String(x).padStart(2, '0');
  const name = `Vitrium ${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())} ${z(d.getHours())}-${z(d.getMinutes())}-${z(d.getSeconds())}.wav`;
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([buf], { type: 'audio/wav' })); a.download = name;
  document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  recDone({ name, seconds: n / rate });
}

// ---------------- automatic input ----------------
// The calibration (or, without one, the player's own playing) is remembered per input device. Every preset's noise
// gate is lifted above that noise, a follower notices when the noise changes, sound card clipping turns Windows'
// level down, and the Windows level of the input is held where it was set (other programs like to change it).
const inDevKey = () => (LIVE ? 'live:' + (liveInName() || '') : 'web:' + (state.io.inputId || 'default'));
function inCal() { const c = state.io.inCal; return c && c.dev === inDevKey() ? c : null; }
function saveInCal(o) { state.io.inCal = { ...(inCal() || {}), ...o, dev: inDevKey(), t: Date.now() }; changed(false); }
const hasNoise = (c) => c && Number.isFinite(c.noiseDb);
let gateBase = null, gateUser = false; // the preset's own gate threshold; the player turned that knob by hand
function adaptGate() {
  if (gateBase === null) gateBase = state.gate.thresh;
  const c = inCal();
  if (!hasNoise(c) || state.io.autoInput === false || !state.gate.on || gateUser) return false;
  const g = state.input.gain || 0, floor = c.noiseDb + g + 8, cap = Number.isFinite(c.peakDb) ? c.peakDb + g - 30 : -30;
  const thr = Math.round(Math.max(-90, Math.min(-30, Math.max(gateBase, Math.min(floor, cap)))));
  if (thr === state.gate.thresh) return false;
  state.gate.thresh = thr; refreshAll(); changed(false);
  return true;
}
const inHist = []; // [time, raw input peak] of the last 30 s
let inAutoT = 0, clipHits = [];
function trackInput(pk) {
  const t = performance.now();
  inHist.push([t, pk]);
  while (inHist.length && t - inHist[0][0] > 30000) inHist.shift();
  if (pk >= 0.98) clipHits.push(t);
  if (t - inAutoT > 2000) { inAutoT = t; inputAutoTick().catch(() => {}); }
}
function inputStats() { // the loudest moment of every quarter second: the quiet ones are the noise, the loud ones the playing
  if (inHist.length < 2) return null;
  const t0 = inHist[0][0], secs = (inHist[inHist.length - 1][0] - t0) / 1000, ch = [];
  let cur = -1, mx = 0;
  for (const [t, p] of inHist) { const k = Math.floor((t - t0) / 250); if (k !== cur) { if (cur >= 0) ch.push(mx); cur = k; mx = 0; } if (p > mx) mx = p; }
  ch.push(mx);
  const db = ch.map(dbOf).sort((a, b) => a - b), q = (p) => db[Math.min(db.length - 1, Math.floor(p * db.length))];
  return { secs, noise: q(0.15), play: q(0.85), peak: db[db.length - 1] };
}
async function inputAutoTick() {
  if (!running || calRun || state.io.autoInput === false) return;
  const now = performance.now();
  clipHits = clipHits.filter((x) => now - x < 10000);
  if (clipHits.length >= 3 && LIVE) { // the sound card clips again and again: turn Windows' level down by 3 dB
    clipHits = [];
    const m = await liveMic(), c = inCal();
    if (m && m.db - 3 >= m.min) {
      const r = await liveMic(m.db - 3);
      if (r) {
        const d = r.db - m.db; micTarget = r.db;
        state.input.gain = Math.max(-12, Math.min(24, (state.input.gain || 0) - d));
        saveInCal({ micDb: r.db, ...(hasNoise(c) ? { noiseDb: c.noiseDb + d, peakDb: c.peakDb + d } : {}) });
        inHist.length = 0; refreshAll(); adaptGate();
        status(tr('Zvukovka orezávala – stíšil som mikrofón vo Windows na {db} dB a Vstup zosilnil, zvuk ostáva rovnaký.', { db: r.db.toFixed(1) }));
      }
    }
    return;
  }
  const s = inputStats();
  if (!s || s.secs < 12 || s.play - s.noise < 20 || s.play < -50) return; // no clear pauses between playing yet
  const c = inCal();
  if (!hasNoise(c)) { // never set up on this input: do it from the playing
    const gain = Math.max(-12, Math.min(24, Math.round(2 * (-12 - s.peak)) / 2));
    state.input.gain = gain; gateUser = false;
    saveInCal({ noiseDb: s.noise, peakDb: s.peak, auto: true });
    adaptGate(); changed(false);
    refreshAll();
    status(tr('Vstup som nastavil sám podľa tvojho hrania: Vstup {g} dB, noise gate {t} dB. Presnejšie to urobí Nastavenia → Nastaviť vstup.', { g: (gain > 0 ? '+' : '') + gain, t: state.gate.thresh }));
    return;
  }
  const upd = {};
  if (Math.abs(s.noise - c.noiseDb) > 4) upd.noiseDb = s.noise;
  if (s.peak > c.peakDb + 3) upd.peakDb = s.peak;
  if (!Object.keys(upd).length) return;
  saveInCal(upd);
  if (adaptGate() && upd.noiseDb !== undefined) status(tr('Šum na vstupe sa zmenil (teraz {n} dB) – noise gate som posunul na {t} dB.', { n: upd.noiseDb.toFixed(0), t: state.gate.thresh }));
}
let micTarget = null, micTargetDev = '';
async function micGuard() {
  if (!LIVE || !running || calRun || state.io.lockMic === false) return;
  const m = await liveMic(); if (!m) return;
  const dev = inDevKey(), c = inCal();
  if (micTarget === null || micTargetDev !== dev) {
    micTargetDev = dev; micTarget = c && Number.isFinite(c.micDb) ? c.micDb : m.db;
    if (!c || !Number.isFinite(c.micDb)) saveInCal({ micDb: micTarget });
  }
  if (Math.abs(m.db - micTarget) <= 0.75) return;
  const r = await liveMic(micTarget);
  if (r) status(tr('Úroveň mikrofónu vo Windows zmenil iný program ({b} dB) – vrátil som ju na {a} dB. Ak sa to opakuje, vypni automatické nastavovanie mikrofónu v Discorde, Teams alebo Zoome.', { a: micTarget.toFixed(1), b: m.db.toFixed(1) }));
}
setInterval(() => { micGuard().catch(() => {}); }, 2500);

// ---------------- tone match: EQ settings from a reference recording ----------------
// 1) a reference file (decoded in the page, never uploaded), 2) a few seconds of the player's own sound,
// 3) ToneMatch (tonematch.js) compares the two average spectra and proposes the 7 EQ bands.
const TMS = { buf: null, name: '', ref: null, mine: null, mineEq: null, result: null, busy: false };
let Cap = null; // browser: the recording worklet's chunks go here while capturing
async function captureOutput(secs) {
  if (LIVE) {
    const r = await fetch('/api/capture', { method: 'POST', headers: { 'X-Vitrium': '1', 'Content-Type': 'application/json' }, body: JSON.stringify({ secs }) });
    if (!r.ok) throw new Error(`${LIVE_NAME}: HTTP ${r.status}`);
    if ((r.headers.get('Content-Type') || '').includes('json')) { const j = await r.json(); throw new Error(j.error === 'busy' ? tr('Nahrávanie pre zladenie už beží.') : j.error || tr('neznáma chyba')); }
    return { x: new Float32Array(await r.arrayBuffer()), fs: Number(r.headers.get('X-Rate')) || 48000 };
  }
  if (!nodes || !nodes.rec || !running) throw new Error(tr('Najprv zapni zvuk – nahráva sa to, čo počuješ.'));
  if (Rec.on || Cap) throw new Error(tr('Počas nahrávania to nejde – najprv ho zastav.'));
  return new Promise((resolve) => {
    Cap = { chunks: [], fs: ctx.sampleRate, resolve };
    nodes.rec.port.postMessage({ type: 'rec', on: true });
    setTimeout(() => { if (nodes && nodes.rec) nodes.rec.port.postMessage({ type: 'rec', on: false }); else finishCapture(); }, secs * 1000);
  });
}
function finishCapture() {
  const c = Cap; Cap = null; if (!c) return;
  const n = c.chunks.reduce((a, k) => a + k[0].length, 0), x = new Float32Array(n);
  let o = 0; for (const [L, R] of c.chunks) for (let i = 0; i < L.length; i++) x[o++] = 0.5 * (L[i] + R[i]);
  c.resolve({ x, fs: c.fs });
}
function tmSection() {
  const b = TMS.buf; if (!b) return null;
  const from = Math.max(0, Math.min(b.duration - 1, Number($('#tmFrom').value) || 0)), len = Math.max(3, Math.min(60, Number($('#tmLen').value) || 20));
  const a = Math.floor(from * b.sampleRate), e = Math.min(b.length, a + Math.floor(len * b.sampleRate));
  const x = new Float32Array(Math.max(0, e - a));
  for (let c = 0; c < b.numberOfChannels; c++) { const d = b.getChannelData(c); for (let i = 0; i < x.length; i++) x[i] += d[a + i] / b.numberOfChannels; }
  return { x, fs: b.sampleRate, from, len: x.length / b.sampleRate };
}
function tmAnalyseRef() { const s = tmSection(); TMS.ref = s && s.x.length ? ToneMatch.averageSpectrum(s.x, s.fs) : null; tmUpdate(); }
async function tmLoadFile(file) {
  if (!file) return;
  $('#tmFileInfo').textContent = tr('Načítavam…');
  try {
    const data = await file.arrayBuffer();
    const buf = await new OfflineAudioContext(1, 1, 44100).decodeAudioData(data);
    TMS.buf = buf; TMS.name = file.name;
    $('#tmFrom').max = String(Math.max(0, Math.floor(buf.duration - 3)));
    if (Number($('#tmFrom').value) > buf.duration - 3) $('#tmFrom').value = '0';
    $('#tmLen').value = String(Math.min(Number($('#tmLen').value) || 20, Math.max(3, Math.floor(buf.duration))));
    $('#tmFileInfo').textContent = `${file.name} · ${fmtTime(buf.duration)}`;
    tmAnalyseRef();
  } catch (e) {
    TMS.buf = null; TMS.ref = null; $('#tmFileInfo').textContent = tr('Tento súbor sa nedá prečítať (skús WAV, MP3 alebo FLAC).'); tmUpdate();
  }
}
let tmPlayer = null;
function tmPreview() {
  if (tmPlayer) { try { tmPlayer.stop(); } catch (e) { /* already ended */ } tmPlayer = null; $('#tmPlay').textContent = tr('Prehrať úsek'); return; }
  const s = tmSection(); if (!s || !s.x.length) return;
  const ac = new AudioContext(), b = ac.createBuffer(1, s.x.length, s.fs); b.copyToChannel(s.x, 0);
  const src = ac.createBufferSource(); src.buffer = b; src.connect(ac.destination); src.start();
  src.onended = () => { ac.close(); if (tmPlayer === src) { tmPlayer = null; $('#tmPlay').textContent = tr('Prehrať úsek'); } };
  tmPlayer = src; $('#tmPlay').textContent = tr('Zastaviť');
}
async function tmCapture() {
  if (TMS.busy) return;
  const secs = 10, btn = $('#tmRec'), info = $('#tmRecInfo');
  TMS.busy = true; btn.disabled = true;
  const t0 = performance.now(), tick = setInterval(() => { info.textContent = tr('Hraj… zostáva {s} s', { s: Math.max(0, Math.ceil(secs - (performance.now() - t0) / 1000)) }); }, 200);
  try {
    const eqNow = state.eq.on ? state.eq.bands.slice() : [0, 0, 0, 0, 0, 0, 0];
    const { x, fs } = await captureOutput(secs);
    let e = 0; for (let i = 0; i < x.length; i++) e += x[i] * x[i];
    const rmsDb = 10 * Math.log10(e / Math.max(1, x.length) + 1e-12);
    const sp = x.length > 4 * 8192 && rmsDb > -55 ? ToneMatch.averageSpectrum(x, fs) : null;
    if (!sp) throw new Error(tr('Nepočul som skoro nič – zapni zvuk a hraj počas nahrávania.'));
    TMS.mine = sp; TMS.mineEq = eqNow;
    clearInterval(tick); info.textContent = tr('Nahraté ({s} s).', { s: (x.length / fs).toFixed(1) });
  } catch (err) { clearInterval(tick); info.textContent = err.message; }
  TMS.busy = false; btn.disabled = false;
  tmUpdate();
}
function tmUpdate() {
  const ok = TMS.ref && TMS.mine, strength = Number($('#tmStrength').value) / 100;
  $('#tmStrengthV').textContent = `${Math.round(strength * 100)} %`;
  TMS.result = ok ? ToneMatch.match(TMS.ref, TMS.mine, { current: TMS.mineEq, strength }) : null;
  $('#tmApply').disabled = !TMS.result;
  const r = TMS.result, out = $('#tmResult');
  if (!r) out.textContent = TMS.ref ? tr('Teraz nahraj svoj zvuk (krok 2).') : tr('Vyber nahrávku (krok 1).');
  else {
    const before = ToneMatch.distance(r.refDb, r.mineDb), after = ToneMatch.distance(r.refDb, r.afterDb);
    out.textContent = tr('Rozdiel od nahrávky: {a} dB → {b} dB. EQ: {eq}', { a: before.toFixed(1), b: after.toFixed(1),
      eq: ToneMatch.EQ_F.map((f, i) => `${f >= 1000 ? f / 1000 + 'k' : f} ${r.bands[i] > 0 ? '+' : ''}${r.bands[i]}`).join(' · ') });
  }
  tmDraw();
}
function tmDraw() {
  const cv = $('#tmChart'), g = cv.getContext('2d'), W = cv.width, H = cv.height, r = TMS.result;
  g.clearRect(0, 0, W, H);
  const fx = (f) => 30 + (W - 40) * Math.log(f / 70) / Math.log(10000 / 70), fy = (d) => H / 2 - 7 - d * (H - 30) / 40;
  g.strokeStyle = 'rgba(255,255,255,.08)'; g.fillStyle = 'rgba(255,255,255,.45)'; g.font = '10px system-ui, sans-serif'; g.lineWidth = 1;
  for (const f of [100, 200, 500, 1000, 2000, 5000, 10000]) { g.beginPath(); g.moveTo(fx(f), 4); g.lineTo(fx(f), H - 16); g.stroke(); g.fillText(f >= 1000 ? f / 1000 + 'k' : String(f), fx(f) - 8, H - 4); }
  for (const d of [-12, 0, 12]) { g.beginPath(); g.moveTo(30, fy(d)); g.lineTo(W - 10, fy(d)); g.stroke(); g.fillText((d > 0 ? '+' : '') + d, 4, fy(d) + 3); }
  const line = (arr, col, dash) => { if (!arr) return; g.strokeStyle = col; g.lineWidth = 2; g.setLineDash(dash || []); g.beginPath(); arr.forEach((v, i) => { const X = fx(ToneMatch.POINTS[i]), Y = fy(Math.max(-19, Math.min(19, v))); if (i) g.lineTo(X, Y); else g.moveTo(X, Y); }); g.stroke(); g.setLineDash([]); };
  const pts = (sp) => { if (!sp) return null; const d = ToneMatch.pointsDb(sp), m = d.reduce((a, v) => a + v, 0) / d.length; return d.map((v) => v - m); };
  if (r) { line(r.eqCurve, 'rgba(167,176,192,.6)', [4, 4]); line(r.mineDb, '#9aa0aa'); line(r.afterDb, '#7dd3fc'); line(r.refDb, '#f9a8d4'); }
  else { line(pts(TMS.ref), '#f9a8d4'); line(pts(TMS.mine), '#9aa0aa'); }
}
function tmApply() {
  const r = TMS.result; if (!r) return;
  state.eq.on = true; state.eq.bands = r.bands.slice();
  changed(true); refreshAll();
  status(tr('EQ nastavený podľa nahrávky – ulož si to ako vlastnú predvoľbu.'));
  $('#tmDlg').close();
}
function openToneMatch() { tmUpdate(); $('#tmDlg').showModal(); }
function setupToneMatch() {
  $('#tmFile').addEventListener('change', (e) => tmLoadFile(e.target.files[0]));
  $('#tmFrom').addEventListener('change', tmAnalyseRef); $('#tmLen').addEventListener('change', tmAnalyseRef);
  $('#tmPlay').addEventListener('click', tmPreview);
  $('#tmRec').addEventListener('click', tmCapture);
  $('#tmStrength').addEventListener('input', tmUpdate);
  $('#tmApply').addEventListener('click', tmApply);
  $('#tmCancel').addEventListener('click', () => $('#tmDlg').close());
  $('#tmDlg').addEventListener('close', () => { if (tmPlayer) tmPreview(); });
  $('#tmOpen').addEventListener('click', () => { openSettings(false); openToneMatch(); });
}

// ---------------- optional support (Vitrium is free; the button only opens the donation page) ----------------
const SUPPORT_URL = 'https://revolut.me/mopoou'; // the author's Revolut page; the buttons stay hidden if this is empty
function openSupport() {
  if (!SUPPORT_URL) return;
  if (LIVE) livePost('/api/open', { url: SUPPORT_URL }).catch(() => {});
  else window.open(SUPPORT_URL, '_blank', 'noopener');
}
function setupSupport() {
  const on = !!SUPPORT_URL;
  $('#supportFoot').hidden = !on; $('#supportRow').hidden = !on; $('#supportNote').hidden = !on;
  $('#supportBtn').addEventListener('click', openSupport); $('#supportBtn2').addEventListener('click', openSupport);
}

// ---------------- settings panel ----------------
let setOpen = false, micTimer = 0;
function openSettings(open) {
  const p = $('#settings'), sc = $('#scrim');
  setOpen = open !== undefined ? open : !setOpen;
  $('#setBtn').setAttribute('aria-expanded', String(setOpen));
  if (setOpen) {
    p.hidden = false; sc.hidden = false;
    requestAnimationFrame(() => { p.classList.add('open'); sc.classList.add('open'); });
    refreshSettings();
    setTimeout(() => { const f = p.querySelector('select, button, input'); if (f) f.focus(); }, 60);
  } else {
    p.classList.remove('open'); sc.classList.remove('open');
    setTimeout(() => { if (!setOpen) { p.hidden = true; sc.hidden = true; } }, 330);
    $('#setBtn').focus();
  }
}
async function refreshSettings() {
  $('#recDirRow').hidden = !LIVE;
  $('#recDirNote').textContent = LIVE ? tr('Nahrávky (WAV, 24 bit) sa ukladajú do: {dir}', { dir: Rec.dir || '…' }) : tr('V prehliadači sa nahrávka po zastavení stiahne ako súbor WAV.');
  $('#awakeWrap').hidden = !LIVE;
  $('#awakeChk').checked = state.io.keepAwake !== false;
  $('#autoInChk').checked = state.io.autoInput !== false; $('#lockMicChk').checked = state.io.lockMic !== false;
  $('#glowChk').checked = state.ui.glow !== false;
  $('#scaleSel').value = String(state.ui.scale || 100);
  const s = Live.stats, i = Live.info;
  $('#setAudioInfo').textContent = LIVE && running && i ? tr('Beží: odozva ~{ms} ms • procesor {cpu} % • výpadky {x}', { ms: Math.round(s && s.latencyMs ? s.latencyMs : i.latencyMs), cpu: s ? s.cpu.toFixed(0) : '–', x: s ? s.xruns + s.drops : 0 })
    : LIVE ? tr('Vyber, kam máš zapojenú gitaru (Vstup) a slúchadlá (Výstup).') : tr('V prehliadači sa zvukovka vyberá pri zapnutí zvuku; najmenšie oneskorenie má aplikácia Vitrium.');
  const m = await liveMic();
  const w = $('#micWrap'); w.hidden = !m;
  if (m) { const r = $('#micLvl'); r.min = String(m.min); r.max = String(m.max); r.step = '0.5'; r.value = String(m.db); $('#micVal').textContent = m.db.toFixed(1) + ' dB'; }
}
function applyUi() {
  document.body.classList.toggle('noglow', state.ui.glow === false);
  document.body.style.zoom = String((state.ui.scale || 100) / 100);
}
function sendPrefs() { if (LIVE && Live.connected) livePost('/api/prefs', { keepAwake: state.io.keepAwake !== false }).catch(() => { /* older engine */ }); }
function setupSettings() {
  $('#setBtn').addEventListener('click', () => openSettings());
  $('#recBtn').addEventListener('click', toggleRec);
  $('#recOpen').addEventListener('click', () => livePost('/api/reveal', { file: Rec.last }).catch(() => {}));
  $('#recHide').addEventListener('click', () => { $('#recInfo').hidden = true; });
  $('#recDirBtn').addEventListener('click', () => livePost('/api/reveal', {}).catch(() => {}));
  document.addEventListener('keydown', (e) => { if (e.key === 'r' && e.ctrlKey && !e.shiftKey && !e.altKey) { e.preventDefault(); if (running || Rec.on) toggleRec(); } });
  $('#setClose').addEventListener('click', () => openSettings(false));
  $('#scrim').addEventListener('click', () => openSettings(false));
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && setOpen) openSettings(false); });
  $('#awakeChk').addEventListener('change', (e) => { state.io.keepAwake = e.target.checked; changed(false); sendPrefs(); });
  $('#autoInChk').addEventListener('change', (e) => { state.io.autoInput = e.target.checked; if (e.target.checked) { gateUser = false; adaptGate(); } changed(false); });
  $('#lockMicChk').addEventListener('change', (e) => { state.io.lockMic = e.target.checked; micTarget = null; changed(false); });
  $('#glowChk').addEventListener('change', (e) => { state.ui.glow = e.target.checked; changed(false); applyUi(); });
  $('#scaleSel').addEventListener('change', (e) => { state.ui.scale = +e.target.value; changed(false); applyUi(); });
  $('#micLvl').addEventListener('input', (e) => {
    const db = +e.target.value; $('#micVal').textContent = db.toFixed(1) + ' dB';
    clearTimeout(micTimer); micTimer = setTimeout(async () => {
      const c = inCal(), old = c && Number.isFinite(c.micDb) ? c.micDb : null, r = await liveMic(db); if (!r) return;
      micTarget = r.db; micTargetDev = inDevKey();
      const d = old === null ? 0 : r.db - old;
      saveInCal({ micDb: r.db, ...(hasNoise(c) && d ? { noiseDb: c.noiseDb + d, peakDb: c.peakDb + d } : {}) }); adaptGate();
    }, 120);
  });
  applyUi();
}
async function calibrateInput() {
  if (calRun) return;
  if (!running) { status('Najprv zapni zvuk (Zapnúť), potom nastav vstup.', true); return; }
  const btn = $('#calBtn'); btn.disabled = true;
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const measure = async (ms) => { calRun = { pk: 0 }; await wait(250); calRun.pk = 0; await wait(ms); return calRun.pk; };
  try {
    status('1/2: Nehraj a stlm struny dlaňou – meriam šum…');
    let noise = await measure(2000);
    let peak = 0, lowered = 0, mic = null;
    for (let round = 0; ; round++) {
      status('2/2: Teraz brnkaj naplno – tak silno, ako najsilnejšie hráš… (5 s)');
      peak = await measure(5000);
      if (peak < 0.97 || round >= 3) break;
      // the sound card clips: turn Windows' microphone level down and measure again
      mic = mic || await liveMic();
      if (!mic || mic.db - 0.5 <= mic.min) break;
      const step = round === 0 ? 12 : 8, r = await liveMic(Math.max(mic.min, mic.db - step));
      if (!r) break;
      lowered += mic.db - r.db; noise *= Math.pow(10, -(mic.db - r.db) / 20); mic.db = r.db;
      status(tr('Zvukovka orezávala – stíšil som mikrofón vo Windows na {db} dB. Ešte raz…', { db: r.db.toFixed(1) }));
      await wait(1800);
    }
    if (peak < 0.003) { status('Nepočul som gitaru – skontroluj Vstup a Kanál hore a skús znova.', true); return; }
    const pkDb = dbOf(peak), nDb = dbOf(noise);
    const gain = Math.max(-12, Math.min(24, Math.round(2 * (-10 - pkDb)) / 2));
    const thr = Math.max(-90, Math.min(-30, Math.round(Math.min(nDb + gain + 8, pkDb + gain - 30))));
    const micNow = await liveMic();
    state.input.gain = gain; state.gate.on = true; gateUser = false;
    if (gateBase === null) gateBase = thr;
    saveInCal({ noiseDb: nDb, peakDb: pkDb, auto: false, ...(micNow ? { micDb: micNow.db } : {}) });
    if (micNow) { micTarget = micNow.db; micTargetDev = inDevKey(); }
    inHist.length = 0;
    if (state.io.autoInput === false || !adaptGate()) state.gate.thresh = state.io.autoInput === false ? thr : state.gate.thresh;
    changed(true); refreshAll();
    const clip = peak >= 0.97;
    status(tr('Hotovo: šum {n} dB, najsilnejší úder {p} dB → Vstup {g} dB, noise gate {t} dB.', { n: nDb.toFixed(0), p: pkDb.toFixed(0), g: (gain > 0 ? '+' : '') + gain, t: state.gate.thresh }) +
      (lowered ? tr(' Mikrofón vo Windows som stíšil o {d} dB (platí aj pre iné programy).', { d: lowered.toFixed(0) }) : '') +
      (clip ? tr(' Zvukovka stále orezáva: vo Windows stíš mikrofón a vypni „zosilnenie mikrofónu“ (Nastavenia → Zvuk → vstup).') : ''), clip);
  } finally { calRun = null; btn.disabled = false; }
}

function liveReadyStatus() {
  const any = Live.apis.some((a) => a.devices && a.devices.length);
  status(any ? tr('{name} je pripravený: vyber ovládač a zvukovku, potom klikni na Zapnúť.', { name: LIVE_NAME }) +
    (liveHasAsio() || Live.apis.some((a) => a.id === 'direct' && a.devices.length) ? '' : tr(' Tip: s ovládačom ASIO4ALL (zadarmo) bude oneskorenie ešte menšie – pozri Návod.')) : tr('{name} nenašiel žiadnu zvukovku.', { name: LIVE_NAME }), !any);
}
// the sound card was lost (sleep, unplugged, driver reset): the engine keeps trying, the button stays on so it can be stopped
function liveWaiting(reason) {
  Live.retrying = true; setPowerBtn(true);
  status(tr('Zvukovka sa odmlčala{reason} – čakám, kým bude znova k dispozícii, zvuk sa obnoví sám.', { reason: reason ? ' (' + reason + ')' : '' }), true);
}
function liveAttach(info) {
  Live.retrying = false;
  const i0 = Live.info;
  const same = running && i0 && ['api', 'inId', 'outId', 'rate', 'frames'].every((k) => i0[k] === info[k]);
  Live.info = info; Live.rate = info.rate;
  running = true;
  setPowerBtn(true);
  if (!same) { // a new stream (or this page was reloaded): send everything
    liveSendParams();
    requestIR(true);
    if (irRaw) decodeIR().catch((e) => status(tr('IR súbor sa nepodarilo načítať: {err}', { err: e.message }), true));
  }
  const excl = info.api === 'direct' ? tr(' Zvukovky má teraz Vitrium len pre seba – iné programy ich počas hrania nepočujú.') : '';
  status(tr('{name} • {api} • {dev} • {rate} Hz • buffer {frames} ({ms} ms). Brnkni a sleduj pruh Vstup.', {
    name: LIVE_NAME, api: tr(info.apiName), dev: tr(info.inName) + (info.outName !== info.inName ? ' → ' + tr(info.outName) : ''),
    rate: info.rate, frames: info.frames, ms: (1000 * info.frames / info.rate).toFixed(1),
  }) + excl);
  updateLatency();
  if (tunerOn) startTuner();
}
function liveDetach() {
  running = false; Live.retrying = false; Live.info = null; loopReset(); stopTuner();
  setPowerBtn(false);
  $('#latency').textContent = '';
}
async function livePowerOn() {
  if (!Live.connected) { status(LIVE_APP ? 'Zvukový engine ešte nie je pripravený – skús to o chvíľu znova.' : 'Vitrium Live nebeží – spusti „Vitrium Live.cmd“ a otvor stránku, ktorú otvorí.', true); return; }
  status('Spúšťam zvuk…');
  try {
    const r = await livePost('/api/start', { api: $('#apiSel').value, inId: $('#inSel').value, outId: $('#outSel').value, frames: +$('#bufSel').value || 0 });
    if (!r.ok) throw new Error(r.error || tr('neznáma chyba'));
    state.io.liveApi = r.api; state.io.liveIn = String(r.inId); state.io.liveOut = String(r.outId); state.io.liveFrames = r.frames;
    rememberDevNames(); changed(false);
    liveAttach(r);
    fillLiveDevSel();
  } catch (e) { status(tr('Chyba: {msg}', { msg: e.message }), true); }
}
async function livePowerOff(keepStatus) {
  try { await livePost('/api/stop'); } catch (e) { /* engine gone */ }
  liveDetach();
  if (!keepStatus) status('Vypnuté.');
}
function rememberDevNames() {
  const api = Live.apis.find((a) => a.id === state.io.liveApi) || Live.apis.find((a) => a.id === $('#apiSel').value);
  const name = (id) => { const d = api && api.devices.find((x) => String(x.id) === String(id)); return d ? d.name : ''; };
  state.io.liveInName = name(state.io.liveIn); state.io.liveOutName = name(state.io.liveOut);
}
function fillLiveDevices() {
  const apiSel = $('#apiSel');
  const apis = Live.apis.filter((a) => a.devices && a.devices.length);
  apiSel.innerHTML = '';
  apis.forEach((a) => apiSel.append(textOpt(tr(a.name), a.id)));
  // Vitrium Direct (own exclusive WASAPI) needs no ASIO4ALL set-up: offer it once, even if ASIO was chosen before
  if (!state.io.directSeen && apis.some((a) => a.id === 'direct')) { state.io.directSeen = true; state.io.liveApi = 'direct'; changed(false); }
  const want = apis.find((a) => a.id === state.io.liveApi) || apis.find((a) => a.id === 'direct') || apis.find((a) => a.id === 'asio') || apis[0];
  if (want) apiSel.value = want.id;
  fillLiveDevSel();
}
function fillLiveDevSel() {
  const api = Live.apis.find((a) => a.id === $('#apiSel').value);
  const inSel = $('#inSel'), outSel = $('#outSel'), bufSel = $('#bufSel');
  inSel.innerHTML = ''; outSel.innerHTML = ''; bufSel.innerHTML = '';
  if (!api) return;
  const asio = api.id === 'asio';
  // device numbers change when a device is plugged in or out, so the saved name decides; the number is only a fallback
  const fill = (sel, ok, cur, name, def) => {
    const list = api.devices.filter(ok);
    list.forEach((d) => sel.append(textOpt(tr(d.name), String(d.id))));
    const byName = name && list.find((d) => d.name === name);
    if (name && !byName && !missing.includes(name)) missing.push(name);
    sel.value = byName ? String(byName.id) : name ? '' : String(cur);
    if (sel.selectedIndex < 0) sel.value = String(def);
    if (sel.selectedIndex < 0 && sel.options.length) sel.selectedIndex = 0;
  };
  const missing = [];
  fill(inSel, (d) => asio || d.inputChannels > 0, state.io.liveIn, state.io.liveInName, api.defIn);
  fill(outSel, (d) => d.outputChannels > 0, state.io.liveOut, state.io.liveOutName, api.defOut);
  Live.missing = missing;
  if (missing.length && !running && !Live.retrying) status(tr('Zariadenie „{name}“ teraz nie je pripojené – skontroluj Vstup a Výstup.', { name: missing.map((n) => tr(n)).join(', ') }), true);
  $('#outWrap').style.display = asio ? 'none' : ''; // ASIO: one driver does input and output
  $('#inLbl').textContent = tr(asio ? 'Zariadenie' : 'Vstup');
  // WASAPI (shared mode) works in 10 ms periods, smaller buffers would not lower the delay there
  const direct = api.id === 'direct';
  const sizes = asio ? [32, 64, 128, 256, 512] : direct ? [0, 240, 480] : [480, 960], def = asio ? 128 : direct ? 0 : 480, rate = Live.rate || 48000;
  sizes.forEach((n) => { const o = el('option', null, n === 0 ? 'najkratší (3 ms)' : `${n} (${(1000 * n / rate).toFixed(1)} ms)`); o.value = String(n); bufSel.append(o); });
  bufSel.value = String(sizes.includes(state.io.liveFrames) ? state.io.liveFrames : def);
}

// ---------------- user IR file ----------------
function storeIR(ab, name) {
  if (ab.byteLength > 2.5 * 1024 * 1024) { LS.del(K_IR); return; }
  const bytes = new Uint8Array(ab); let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  if (!LS.set(K_IR, JSON.stringify({ name, b64: btoa(s) }))) LS.del(K_IR);
}
function restoreIR() {
  try {
    const raw = LS.get(K_IR); if (!raw) return;
    const o = JSON.parse(raw); const bin = atob(o.b64);
    const u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
    irRaw = u.buffer; irName = o.name || 'IR';
  } catch (e) { irRaw = null; }
}
function irPassbandDb(x, fs) {
  let sum = 0, cnt = 0;
  for (let f = 200; f <= 3000; f *= 1.12) {
    const w = 2 * Math.PI * f / fs, c = Math.cos(w), s = Math.sin(w);
    let re = 0, im = 0, pr = 1, pi = 0;
    for (let n = 0; n < x.length; n++) { re += x[n] * pr; im -= x[n] * pi; const npr = pr * c - pi * s; pi = pr * s + pi * c; pr = npr; }
    sum += 10 * Math.log10(re * re + im * im + 1e-20); cnt++;
  }
  return sum / cnt;
}
// first channel, max 1 s, short fade at the end, passband normalised to 0 dB
function prepIR(buf, rate) {
  const len = Math.min(buf.length, Math.round(rate * 1.0));
  const x = new Float32Array(len); x.set(buf.getChannelData(0).subarray(0, len));
  const fade = Math.min(len, Math.round(rate * 0.01));
  for (let i = 0; i < fade; i++) x[len - 1 - i] *= i / fade;
  const k = Math.pow(10, -Math.max(-40, Math.min(40, irPassbandDb(x, rate))) / 20);
  for (let i = 0; i < len; i++) x[i] *= k;
  return x;
}
async function decodeIR() {
  if (!irRaw) return;
  if (LIVE) { // decode at the engine's sample rate and send it there
    if (!running) return;
    const rate = Live.rate, buf = await new OfflineAudioContext(1, 1, rate).decodeAudioData(irRaw.slice(0));
    liveSendIR('user', prepIR(buf, rate));
    applyCabRouting();
    return;
  }
  if (!ctx) return;
  const buf = await ctx.decodeAudioData(irRaw.slice(0));
  const x = prepIR(buf, ctx.sampleRate);
  const ab = ctx.createBuffer(1, x.length, ctx.sampleRate); ab.copyToChannel(x, 0);
  irBuf = ab;
  if (nodes) nodes.convU.buffer = ab;
  applyCabRouting();
}

// ---------------- meters ----------------
const mtr = { inPk: 0, out: 0, clipT: 0, lim: 0, gr: 0, gate: 1 };
function onMeter(src, d) {
  if (!d || d.type !== 'meter') return;
  if (src === 'amp') { if (running) trackInput(d.inPk); if (calRun) calRun.pk = Math.max(calRun.pk, d.inPk); mtr.inPk = Math.max(mtr.inPk, d.inPk); if (d.inPk >= 0.98) mtr.clipT = performance.now(); mtr.gr = Math.max(mtr.gr * 0.85, d.gr); mtr.gate = d.gate; }
  else { mtr.out = Math.max(mtr.out, d.pkL, d.pkR); if (d.lim) mtr.lim = performance.now(); if (d.loop) loopInfo = d.loop; }
}
const toW = (pk) => Math.max(0, Math.min(100, (20 * Math.log10(pk + 1e-9) + 60) / 60 * 100));
function meterLoop() {
  const now = performance.now();
  $('#mIn').style.width = toW(mtr.inPk) + '%';
  $('#mOut').style.width = toW(mtr.out) + '%';
  $('#clipIn').classList.toggle('on', now - mtr.clipT < 1200);
  const lim = $('#limLed'); if (lim) lim.classList.toggle('on', now - mtr.lim < 300);
  mtr.inPk *= 0.88; mtr.out *= 0.88;
  if (pedalInfo.comp) pedalInfo.comp.textContent = running && state.comp.on ? tr('stláča −{x} dB', { x: mtr.gr.toFixed(1) }) : '';
  if (pedalInfo.gate) pedalInfo.gate.textContent = running && state.gate.on ? tr(mtr.gate > 0.5 ? 'otvorený' : 'zavretý') : '';
  if (loopView) loopView();
  if (Rec.on && !LIVE) { Rec.seconds = (performance.now() - Rec.t0) / 1000; recView(); }
  requestAnimationFrame(meterLoop);
}

// ---------------- tuner (YIN) ----------------
let tunerTimer = 0, tBuf = null, tD = null, tHist = [];
const NOTES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
function yin(buf, sr) {
  const N = buf.length;
  let rms = 0; for (let i = 0; i < N; i++) rms += buf[i] * buf[i];
  if (Math.sqrt(rms / N) < 0.002) return 0;
  const tauMin = Math.floor(sr / 1200), tauMax = Math.min(Math.floor(sr / 60), (N >> 1) - 2);
  const W = N - tauMax - 2;
  if (!tD || tD.length < tauMax + 2) tD = new Float64Array(tauMax + 2);
  const d = tD;
  for (let tau = 1; tau <= tauMax + 1; tau++) { let s = 0; for (let j = 0; j < W; j++) { const df = buf[j] - buf[j + tau]; s += df * df; } d[tau] = s; }
  let run = 0; d[0] = 1;
  for (let tau = 1; tau <= tauMax + 1; tau++) { run += d[tau]; d[tau] = run > 0 ? d[tau] * tau / run : 1; }
  let tau = -1;
  for (let t = Math.max(2, tauMin); t <= tauMax; t++) { if (d[t] < 0.15) { while (t + 1 <= tauMax && d[t + 1] < d[t]) t++; tau = t; break; } }
  if (tau < 0) return 0;
  const x0 = d[tau - 1], x1 = d[tau], x2 = d[tau + 1], den = x0 + x2 - 2 * x1;
  const sh = Math.abs(den) > 1e-12 ? 0.5 * (x0 - x2) / den : 0;
  return sr / (tau + Math.max(-1, Math.min(1, sh)));
}
function tunerTick() {
  if (LIVE) { // the engine keeps the last 4096 input samples
    if (!running || Live.tunerBusy) return;
    Live.tunerBusy = true;
    fetch('/api/tuner', { cache: 'no-store' })
      .then((r) => (r.status === 200 ? r.arrayBuffer() : null))
      .then((ab) => { if (ab && ab.byteLength >= 4096 && tunerOn) tunerShow(new Float32Array(ab), Live.rate); })
      .catch(() => { /* engine gone: shown elsewhere */ })
      .finally(() => { Live.tunerBusy = false; });
    return;
  }
  if (!nodes || !ctx) return;
  if (!tBuf || tBuf.length !== nodes.an.fftSize) tBuf = new Float32Array(nodes.an.fftSize);
  nodes.an.getFloatTimeDomainData(tBuf);
  tunerShow(tBuf, ctx.sampleRate);
}
function tunerShow(buf, sr) {
  const f = yin(buf, sr);
  if (!f) { tHist = []; $('#tNeedle').classList.remove('ok'); return; }
  tHist.push(f); if (tHist.length > 5) tHist.shift();
  const fm = tHist.slice().sort((a, b) => a - b)[tHist.length >> 1];
  const midi = 69 + 12 * Math.log2(fm / 440), nn = Math.round(midi), cents = (midi - nn) * 100;
  $('#tNote').innerHTML = `${NOTES[((nn % 12) + 12) % 12]}<sub>${Math.floor(nn / 12) - 1}</sub>`;
  $('#tHz').textContent = fm.toFixed(1) + ' Hz';
  $('#tCents').textContent = tr('{c} centov', { c: (cents > 0 ? '+' : '') + cents.toFixed(0) });
  const nd = $('#tNeedle'); nd.style.left = (50 + Math.max(-50, Math.min(50, cents))) + '%'; nd.classList.toggle('ok', Math.abs(cents) < 4);
}
function startTuner() { stopTuner(); if (nodes || (LIVE && running)) tunerTimer = setInterval(tunerTick, 60); }
function stopTuner() { clearInterval(tunerTimer); tunerTimer = 0; }

// ---------------- small dialogs (prompt() and confirm() do not exist inside the desktop app) ----------------
// ask({ title, text, value (text field when given), ok, danger }) -> the text / true, or null when cancelled
function ask(o) {
  return new Promise((resolve) => {
    const d = $('#dlg'), inp = $('#dlgInput'), okB = $('#dlgOk'), noB = $('#dlgCancel');
    $('#dlgTitle').textContent = o.title; $('#dlgText').textContent = o.text || ''; $('#dlgText').hidden = !o.text;
    inp.hidden = o.value === undefined; inp.value = o.value || '';
    okB.textContent = o.ok || 'OK'; noB.textContent = tr('Zrušiť'); okB.classList.toggle('danger', !!o.danger);
    const done = (r) => { okB.onclick = noB.onclick = inp.onkeydown = d.oncancel = null; d.close(); resolve(r); };
    okB.onclick = () => { if (o.value === undefined) done(true); else if (inp.value.trim()) done(inp.value.trim().slice(0, 50)); else inp.focus(); };
    noB.onclick = () => done(null);
    d.oncancel = (e) => { e.preventDefault(); done(null); };
    inp.onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); okB.click(); } };
    d.showModal();
    if (o.value !== undefined) { inp.focus(); inp.select(); } else okB.focus();
  });
}

// ---------------- presets ----------------
function userPresets() { try { const a = JSON.parse(LS.get(K_PRESETS) || '[]'); return Array.isArray(a) ? a : []; } catch (e) { return []; } }
function saveUserPresets(a) { if (!LS.set(K_PRESETS, JSON.stringify(a))) status('Predvoľby sa nepodarilo uložiť (prehliadač nepovolil úložisko).', true); }
function renderPresets() {
  const s = $('#presetSel'); s.innerHTML = '';
  const groups = [['basic', 'Základ'], ['thrash', 'Thrash metal'], ['heavy', 'Heavy a power metal'], ['extreme', 'Black, death a doom metal'], ['dsbm', 'DSBM (depresívny black metal)'],
    ['modern', 'Moderný a nu metal'], ['rock', 'Rock a blues'], ['alt', 'Grunge, alternatíva a indie'], ['clean', 'Čisté a ambient'], ['other', 'Sóla a špeciálne']];
  groups.forEach(([cat, label]) => {
    const g = el('optgroup'); g.label = tr(label);
    FACTORY.forEach((p, i) => { if (p.cat === cat) g.append(textOpt(tr(p.name), 'f:' + i)); });
    s.append(g);
  });
  const up = userPresets();
  // names of own/imported presets are plain text (never HTML)
  if (up.length) { const g = el('optgroup'); g.label = tr('Moje'); up.forEach((p, i) => g.append(textOpt(String(p.name), 'u:' + i))); s.append(g); }
  s.value = presetSel;
  if (s.value !== presetSel) { s.value = DEFAULT_PRESET; presetSel = DEFAULT_PRESET; }
  $('#pSave').disabled = !presetSel.startsWith('u:');
  $('#pDel').disabled = !presetSel.startsWith('u:'); $('#pRename').disabled = !presetSel.startsWith('u:');
  const [t, i] = presetSel.split(':');
  $('#pDesc').textContent = t === 'f' && FACTORY[+i] ? tr(FACTORY[+i].desc) : '';
}
function applyPresetParams(params) {
  PRESET_KEYS.forEach((k) => { state[k] = clone(DEFAULT[k]); });
  mergeDeep(state, migrate(clone(params)));
  gateBase = state.gate.thresh; gateUser = false; adaptGate();
  dirty = false; $('#pDirty').textContent = '';
  refreshAll(); drawCab(); applyCabRouting(); requestIR(true); changed(false);
}
function selectPreset(v) {
  presetSel = v; LS.set('gitamp.presetSel', v);
  const [t, i] = v.split(':');
  if (t === 'f' && FACTORY[+i]) applyPresetParams(FACTORY[+i].p);
  else if (t === 'u') { const up = userPresets()[+i]; if (up) applyPresetParams(up.params); }
  renderPresets();
}
function setupPresets() {
  renderPresets();
  $('#presetSel').addEventListener('change', (e) => selectPreset(e.target.value));
  $('#pSaveAs').addEventListener('click', async () => {
    const up = userPresets();
    const name = await ask({ title: tr('Uložiť ako novú predvoľbu'), text: tr('Daj jej vlastný názov – vlastných predvolieb môžeš mať koľko chceš.'), value: tr('Môj zvuk {n}', { n: up.length + 1 }), ok: tr('Uložiť') });
    if (!name) return;
    let i = up.findIndex((p) => String(p.name).toLowerCase() === name.toLowerCase());
    if (i >= 0 && !(await ask({ title: tr('Prepísať predvoľbu?'), text: tr('Predvoľba „{name}“ už existuje. Prepísať ju týmto zvukom?', { name: up[i].name }), ok: tr('Prepísať') }))) return;
    if (i >= 0) up[i] = { name, params: presetParams(state) }; else { up.push({ name, params: presetParams(state) }); i = up.length - 1; }
    saveUserPresets(up);
    presetSel = 'u:' + i; LS.set('gitamp.presetSel', presetSel);
    dirty = false; $('#pDirty').textContent = ''; renderPresets(); status(tr('Uložené do „{name}“.', { name }));
  });
  $('#pRename').addEventListener('click', async () => {
    if (!presetSel.startsWith('u:')) return;
    const up = userPresets(), i = +presetSel.slice(2);
    if (!up[i]) return;
    const name = await ask({ title: tr('Premenovať predvoľbu'), value: String(up[i].name), ok: tr('Premenovať') });
    if (!name) return;
    up[i].name = name; saveUserPresets(up); renderPresets();
  });
  $('#pSave').addEventListener('click', () => {
    if (!presetSel.startsWith('u:')) return;
    const up = userPresets(), i = +presetSel.slice(2);
    if (!up[i]) return;
    up[i].params = presetParams(state); saveUserPresets(up);
    dirty = false; $('#pDirty').textContent = ''; status(tr('Uložené do „{name}“.', { name: up[i].name }));
  });
  $('#pDel').addEventListener('click', async () => {
    if (!presetSel.startsWith('u:')) return;
    const up = userPresets(), i = +presetSel.slice(2);
    if (!up[i] || !(await ask({ title: tr('Zmazať predvoľbu?'), text: tr('„{name}“ sa natrvalo zmaže.', { name: up[i].name }), ok: tr('Zmazať'), danger: true }))) return;
    up.splice(i, 1); saveUserPresets(up); presetSel = DEFAULT_PRESET; LS.set('gitamp.presetSel', presetSel); renderPresets();
  });
  $('#pExport').addEventListener('click', () => {
    const opt = $('#presetSel').selectedOptions[0];
    const data = { app: 'Vitrium', version: 2, presets: [{ name: opt ? opt.textContent : 'Preset', params: presetParams(state) }, ...userPresets()] };
    const a = el('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
    a.download = I18N.lang === 'sk' ? 'vitrium-predvolby.json' : 'vitrium-presets.json'; document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  });
  $('#pImport').addEventListener('click', () => $('#pImportFile').click());
  $('#pImportFile').addEventListener('change', async (e) => {
    const f = e.target.files && e.target.files[0]; e.target.value = '';
    if (!f) return;
    try {
      const o = JSON.parse(await f.text());
      const list = Array.isArray(o.presets) ? o.presets : (o.params ? [o] : []);
      const ok = list.filter((p) => p && typeof p.name === 'string' && p.params && typeof p.params === 'object');
      if (!ok.length) throw new Error(tr('v súbore nie sú žiadne predvoľby'));
      const up = userPresets();
      ok.forEach((p) => up.push({ name: p.name.slice(0, 50), params: presetParams(migrate(mergeDeep(clone(DEFAULT), p.params))) }));
      saveUserPresets(up); renderPresets(); status(tr('Importované predvoľby: {n}.', { n: ok.length }));
    } catch (err) { status(tr('Import zlyhal: {err}', { err: err.message }), true); }
  });
}

// ---------------- wire up ----------------
function init() {
  I18N.translateDom(document); // static texts of the page
  document.title = tr('Vitrium – gitarový zosilňovač a efekty');
  document.querySelectorAll('#langSw button').forEach((b) => {
    b.classList.toggle('sel', b.dataset.l === I18N.lang);
    b.setAttribute('aria-pressed', String(b.dataset.l === I18N.lang));
    b.addEventListener('click', () => { if (b.dataset.l !== I18N.lang) I18N.setLang(b.dataset.l); });
  });
  if (LIVE_APP) document.body.classList.add('app'); // own window: custom title bar
  restoreIR();
  buildUI();
  setupPresets();
  requestIR(true);
  $('#powerBtn').addEventListener('click', () => (running || Live.retrying ? powerOff() : powerOn()));
  if (LIVE) {
    document.body.classList.add('live');
    $('#apiWrap').style.display = ''; $('#bufWrap').style.display = '';
    $('.brand small').innerHTML = tr('gitarový zosilňovač a efekty') + ' • <b class="livetag">LIVE</b>';
    const restart = () => { if (running) livePowerOn(); };
    $('#apiSel').addEventListener('change', (e) => { state.io.liveApi = e.target.value; changed(false); fillLiveDevSel(); restart(); });
    $('#inSel').addEventListener('change', (e) => { state.io.liveIn = e.target.value; rememberDevNames(); changed(false); restart(); });
    $('#outSel').addEventListener('change', (e) => { state.io.liveOut = e.target.value; rememberDevNames(); changed(false); restart(); });
    $('#bufSel').addEventListener('change', (e) => { state.io.liveFrames = +e.target.value; changed(false); restart(); });
    status('Pripájam sa k zvukovému enginu…');
    liveConnect();
  } else {
    if (!canSink()) $('#outWrap').style.display = 'none';
    $('#inSel').addEventListener('change', async (e) => {
      state.io.inputId = e.target.value; changed(false);
      if (running) { try { await openInput(state.io.inputId); status('Vstup zmenený.'); } catch (err) { status(tr('Vstup sa nepodarilo otvoriť: {err}', { err: err.message }), true); } }
    });
    $('#outSel').addEventListener('change', async (e) => {
      state.io.outputId = e.target.value; changed(false);
      if (ctx && canSink()) { try { await ctx.setSinkId(state.io.outputId); updateLatency(); } catch (err) { status(tr('Výstup sa nepodarilo zmeniť: {err}', { err: err.message }), true); } }
    });
  }
  $('#muteBtn').addEventListener('click', () => { muted = !muted; $('#muteBtn').classList.toggle('on', muted); $('#muteBtn').textContent = tr(muted ? 'Stlmené' : 'Stlmiť'); sendParams(); });
  $('#calBtn').addEventListener('click', () => calibrateInput());
  setupSettings();
  setupSupport();
  setupToneMatch();
  $('#tunerBtn').addEventListener('click', () => {
    tunerOn = !tunerOn; $('#tuner').hidden = !tunerOn; $('#tunerBtn').classList.toggle('on', tunerOn);
    if (tunerOn) startTuner(); else stopTuner();
    sendParams();
  });
  $('#tMute').addEventListener('change', sendParams);
  if (!LIVE && navigator.mediaDevices && navigator.mediaDevices.addEventListener) navigator.mediaDevices.addEventListener('devicechange', () => { if (running) refreshDevices(); });
  setInterval(updateLatency, 2000);
  requestAnimationFrame(meterLoop);
}
init();

// hooks for automated tests (harmless in normal use)
window.Vitrium = {
  lang: () => I18N.lang, liveConnected: () => Live.connected,
  DEFAULT, FACTORY, PRESET_KEYS, AMP_LIST, factoryState, workletParams, mergeDeep, clone, yin, loadWorklet,
  workletSource: () => $('#worklet-src').textContent,
  getState: () => state, isRunning: () => running, meters: () => ({ ...mtr }),
  buildIR: (cab, fs) => CabSim.build(cab, fs), cabActive: () => (nodes ? nodes.cabActive : null), irLoads: () => irLoads,
  selectPreset, setActiveMic: (m) => { activeMic = m; refreshAll(); drawCab(); },
  looper: (act) => loopSend(act), looperInfo: () => ({ ...loopInfo }), recInfo: () => ({ on: Rec.on, seconds: Rec.seconds, last: Rec.last, dir: Rec.dir }), tr: (s, v) => tr(s, v),
  inputAuto: () => ({ cal: inCal(), stats: inputStats(), gateBase, gateUser, micTarget }), inputAutoTick: () => { inAutoT = 0; return inputAutoTick(); },
  captureOutput, toneMatch: () => ({ ref: !!TMS.ref, mine: !!TMS.mine, result: TMS.result }),
  toneMatchMine: (x, fs) => { TMS.mine = ToneMatch.averageSpectrum(Float32Array.from(x), fs); TMS.mineEq = state.eq.on ? state.eq.bands.slice() : [0, 0, 0, 0, 0, 0, 0]; tmUpdate(); },
  isLive: () => LIVE, isApp: () => LIVE_APP, liveInfo: () => Live.info, liveStats: () => Live.stats,
};
})();
