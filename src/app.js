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
const K_STATE = 'gitamp.state.v2', K_STATE_V1 = 'gitamp.state.v1', K_PRESETS = 'gitamp.presets.v1', K_IR = 'gitamp.ir.v1', K_NAM = 'gitamp.nam.v1';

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
function sv(tag, attrs, parent) { const e = document.createElementNS(SVGNS, tag); for (const k in attrs) if (attrs[k] != null) e.setAttribute(k, attrs[k]); if (parent) parent.appendChild(e); return e; }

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
  ['ssmetal', 'Solid Metal', 'Tranzistorová metalová hlava (v štýle Randall RG100ES): tvrdé diódové orezanie, tesné basy, agresívne horné stredy, bez elektrónkového stláčania.'],
  ['modern', 'Modern','Veľmi vysoký zisk a tesné basy (v štýle moderných high-gain hláv), 6L6.'],
  ['m51', 'Modern 51', 'Moderný americký high-gain (v štýle Peavey 5150): päť kaskádových stupňov, veľmi tesné basy, 6L6.'],
  ['german', 'German HG', 'Nemecký high-gain (v štýle Engl / Diezel): tesný, stredový, s veľkým koncovým stupňom 6550.'],
  // bass amps (their own group in the amp head), also from clean to dirty
  ['b15', 'Flip Top', 'Vintage basové kombo s preklápacou hlavou (v štýle Ampeg B-15 Portaflex z roku 1960, 25 W): okrúhly, teplý zvuk šesťdesiatych rokov, pri vytočení sa mäkko zahryzne.', 'bass'],
  ['gkbass', 'Bass Punch', 'Tranzistorová basová hlava (v štýle Gallien-Krueger 800RB): čistý, úderný a jasný zvuk s obrovskou rezervou, 5-pásmový EQ.', 'bass'],
  ['svt', 'Bass 300', 'Veľká celoelektrónková basová hlava (v štýle Ampeg SVT: 300 W, šesť koncových 6550): mohutný rockový zvuk, ktorý sa pri vyššom zisku zahryzne.', 'bass'],
  ['bassdi', 'Bass DI', 'Basový predzosilňovač a DI box s emuláciou elektrónkového zosilňovača (v štýle Tech 21 SansAmp Bass Driver DI): od hlbokého čistého zvuku po hranatý crunch – znie dobre aj priamo, bez boxu.', 'bass'],
  ['britbass', 'Brit Bass', 'Britská basová hlava 70. rokov (v štýle Marshall Super Bass, 100 W, EL34): stredový zvuk, ktorý sa pri vytočení chlpato skreslí.', 'bass'],
  // your own capture: a Neural Amp Modeler file (src/dsp_nam.js plays it), its own group
  ['nam', 'NAM capture', 'Tvoj vlastný „capture“ zosilňovača zo súboru Neural Amp Modeler (.nam, napr. z TONE3000). Pedále, box a efekty Vitria zostávajú okolo neho.', 'nam'],
];
// amps with the 5-band graphic EQ, and the cab each bass amp brings along when you switch from a guitar amp
const AMP_GEQ = new Set(['calimark', 'gkbass']);
const AMP_BASS_CAB = { b15: '1x15', gkbass: '4x10', svt: '8x10', bassdi: '4x10', britbass: '4x15' };
const MODEL_MIGRATE = { clean: 'usclean', crunch: 'britcrunch', lead: 'calimark' };
// background glow colours per amp (liquid glass look)
const AMP_TINT = {
  jc: ['#2aa7e0', '#55657d'], usclean: ['#1f7fd1', '#0fa3a0'], tweed: ['#c98b3c', '#6e4320'], chime: ['#d9a632', '#8f1f3a'],
  britcrunch: ['#d2802a', '#7a3412'], ods: ['#219c8e', '#3b2a78'], citrus: ['#f07a18', '#93300f'], brit800: ['#c9302a', '#5b2378'],
  hotrod: ['#e0204f', '#4b1fa0'], slo: ['#c2620e', '#1f3d93'], calimark: ['#7c46ea', '#c92e5d'], calirecto: ['#a3163c', '#3e2290'],
  ssmetal: ['#8a8f99', '#b3121f'], modern: ['#0f9486', '#2448b8'], m51: ['#d42020', '#2a1a4a'], german: ['#2a6ed8', '#24384f'],
  b15: ['#3b78c9', '#1c2b55'], gkbass: ['#cfa63a', '#2d2b33'], svt: ['#5577b8', '#6b1d2c'], bassdi: ['#9aa7b3', '#1e5f4b'], britbass: ['#c08a2c', '#4b1010'],
  nam: ['#17b890', '#40307f'],
};

// ---------------- default settings ----------------
const MIC_DEF = { on: true, type: 'd57', x: 0.25, y: 0.08, dist: 0.01, tilt: 0, back: false, spk: 0, level: 0, invert: false };
const DEFAULT = {
  io: { inputId: '', outputId: '', channel: 'L', liveApi: '', liveIn: '', liveOut: '', liveInName: '', liveOutName: '', liveFrames: 0, directSeen: false, setupShown: false, keepAwake: true, spill: true },
  ui: { glow: true, scale: 100, theme: 'glass' },
  input: { gain: 0, nr: 5 },
  gate: { on: true, thresh: -62, release: 80, mode: 'gate', swell: 600 },
  comp: { on: false, sustain: 4, attack: 10, level: 0 },
  drive: { on: false, mode: 'od', drive: 3, tone: 5, level: 6 },
  amp: { model: 'brit800', gain: 5, bass: 5, mid: 5, treble: 5, presence: 5, depth: 4, master: 5, level: 5, pa: 'auto', geq: [0, 0, 0, 0, 0], nam: '' }, // nam: id of the NAM model
  // dual amp: B gets the same pedals; mix = how much of B is heard (0 = only A), inv flips B's polarity against the automatic choice
  amp2: { on: false, model: 'usclean', gain: 5, bass: 5, mid: 5, treble: 5, presence: 5, depth: 4, master: 5, level: 5, pa: 'auto', geq: [0, 0, 0, 0, 0], mix: 50, inv: false },
  cab: {
    mode: 'sim', cab: '4x12', speaker: 'v30', align: true, lowCut: 40, highCut: 12000, irLevel: 0,
    micA: { ...MIC_DEF },
    micB: { ...MIC_DEF, on: false, type: 'r121', x: 0.45, y: -0.1, dist: 0.04, level: -3 },
    room: { on: false, level: -12, size: 'medium', dist: 2 },
  },
  wah: { on: false, mode: 'wah', pedal: 5, q: 6, rate: 1, mix: 100 },
  pitch: { on: false, mode: 'octdown', interval: 7, key: 0, pos: 10, filter: 5, sweep: 5, mix: 50 },
  eq: { on: false, bands: [0, 0, 0, 0, 0, 0, 0], level: 0 },
  doubler: { on: false, width: 80, time: 18 },
  freeze: { on: false, mix: 80, attack: 120, release: 1500 },
  mod: { on: false, mode: 'chorus', rate: 0.8, depth: 5, mix: 5 },
  delay: { on: false, mode: 'stereo', time: 380, feedback: 30, mix: 25, tone: 6 },
  reverb: { on: true, mode: 'hall', decay: 1.8, predelay: 15, tone: 6, mix: 15 },
  scomp: { on: false, input: 4, output: 0, attack: 0.2, release: 300, ratio: '4', mix: 100 }, // studio compressor (rack.js)
  looper: { level: 100 },
  master: { volume: -8 },
  scenes: { cur: 0, list: [], names: [] }, // scenes of the preset (see sceneGo)
  order: { pre: ['comp', 'wah', 'pitch', 'drive'], post: ['eq', 'doubler', 'mod', 'delay', 'reverb', 'freeze'] }, // pedal order (see movePedal)
};
const PRESET_KEYS = ['gate', 'comp', 'wah', 'pitch', 'drive', 'amp', 'amp2', 'cab', 'eq', 'doubler', 'mod', 'delay', 'reverb', 'freeze', 'scomp', 'order'];

//@PRESETS@ (factory presets live in src/presets.js; build.py puts them here)

function migrate(obj) {
  if (obj && obj.amp && obj.amp.model && MODEL_MIGRATE[obj.amp.model]) obj.amp.model = MODEL_MIGRATE[obj.amp.model];
  if (obj && obj.amp && !AMP_LIST.some(([id]) => id === obj.amp.model)) obj.amp.model = 'brit800';
  return obj;
}
// scenes: up to 4 versions of one preset (like the snapshots of a hardware modeler). Each keeps the pedals on/off
// and every knob; the amp model, NAM capture, cab and the gate threshold (it follows the input) stay for the whole
// preset. The sound on screen is always the current scene; switching only changes parameters, so it has no gap and
// delay / reverb tails ring on (spillover).
const SCENE_N = 4, SCENE_L = ['A', 'B', 'C', 'D'], SCENE_KEYS = ['gate', 'comp', 'wah', 'pitch', 'drive', 'amp', 'amp2', 'eq', 'doubler', 'mod', 'delay', 'reverb', 'freeze', 'scomp'];
function sceneSnap(src) {
  const o = {}; SCENE_KEYS.forEach((k) => { o[k] = clone(src[k]); });
  delete o.amp.model; delete o.amp.nam; delete o.amp2.model; delete o.gate.thresh;
  return o;
}
function presetParams(src) {
  const o = {}; PRESET_KEYS.forEach((k) => { o[k] = clone(src[k]); });
  const S = src.scenes;
  if (S && Array.isArray(S.list) && S.list.some((x, i) => x && i !== S.cur)) {
    o.scenes = { cur: S.cur, names: (S.names || []).slice(0, SCENE_N), list: S.list.slice(0, SCENE_N).map((x, i) => (i === S.cur ? sceneSnap(src) : x ? clone(x) : null)) };
  }
  return o;
}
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
// knob labels too long for the 56 px under a knob in some languages: the same kind of short form the Slovak labels use
// (Rezon., Opakov.); the full word stays in the tooltip and in aria-label
const KNOB_SHORT = {
  'Vzdálenost': 'Vzdál.', 'Zpětná vazba': 'Zp. vazba',
  'Inclinación': 'Inclin.', 'Corte de graves': 'Corte gr.', 'Nivel del IR': 'Nivel IR', 'Profundidad': 'Profund.', 'Realimentación': 'Realim.',
  'Narastanie': 'Narast.', 'Nachylenie': 'Nachyl.', 'Obcięcie basu': 'Obc. basu', 'Przesunięcie': 'Przesun.', 'Głębokość': 'Głęb.', 'Sprzężenie': 'Sprzęż.',
  'Velocidade': 'Veloc.', 'Geschwindigkeit': 'Geschw.', 'Profundidade': 'Profund.', 'Deslocamento': 'Desloc.', 'Realimentação': 'Realim.' };
function makeKnob(d, get, set, size, mid) { // mid = { id, group }: the knob can be driven by MIDI (midi.js)
  const w = el('div', 'knob ' + (size || ''));
  w.tabIndex = 0; w.setAttribute('role', 'slider'); w.setAttribute('aria-label', tr(d.label));
  if (d.title) w.title = tr(d.title);
  w.innerHTML = `<svg viewBox="0 0 64 64"><path class="k-trk" d="${arcPath(-135, 135)}"/><path class="k-val"/>` +
    `<circle class="k-cap" cx="32" cy="32" r="18"/><line class="k-ptr" x1="32" y1="32" x2="32" y2="18"/></svg>` +
    `<div class="k-lbl"${KNOB_SHORT[tr(d.label)] ? ` title="${tr(d.label)}"` : ''}>${KNOB_SHORT[tr(d.label)] || tr(d.label)}</div><div class="k-v"></div>`;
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
  if (mid) midiKnob(w, mid, d.label, fromN, apply, render);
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
// harmony in a key (pitch pedal): the key knob 0-11 = C-B major, 12-23 = C-B minor; the interval knob in semitones is
// shown as the step along the scale it becomes (+3 or +4 semitones = a third up, in key)
const KEY_NAMES = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];
const keyName = (v) => { v = Math.round(v); return tr(v >= 12 ? '{n} mol' : '{n} dur', { n: KEY_NAMES[v % 12] }); };
const harmName = (v) => { v = Math.round(Math.max(-12, Math.min(12, v))); const st = (v < 0 ? -1 : 1) * [0, 1, 1, 2, 2, 3, 4, 4, 5, 5, 6, 6, 7][Math.abs(v)]; // = harmSteps in dsp_common.js
  return (st > 0 ? '+' : st < 0 ? '−' : '') + tr(HARM_NAMES[Math.abs(st)]); };
const HARM_NAMES = ['prima', 'sekunda', 'tercia', 'kvarta', 'kvinta', 'sexta', 'septima', 'oktáva'];
const PRE = [
  { id: 'gate', title: 'Gate / swell', cls: 'p-gate', modes: [['gate', 'Noise gate'], ['swell', 'Swell (nábeh)']], knobs: [ // swell = each note fades in (gain after the amp)
    { k: 'thresh', label: 'Prah', min: -90, max: -20, def: -62, dec: 0, unit: ' dB' },
    { k: 'release', label: 'Doznie', min: 10, max: 400, def: 80, dec: 0, unit: ' ms', log: true, onlyIn: ['gate'] },
    { k: 'swell', label: 'Nábeh', min: 30, max: 4000, def: 600, dec: 0, unit: ' ms', log: true, onlyIn: ['swell'] }] },
  { id: 'comp', title: 'Kompresor', cls: 'p-comp', knobs: [
    K10('sustain', 'Sustain', 4), { k: 'attack', label: 'Attack', min: 1, max: 50, def: 10, dec: 0, unit: ' ms', log: true },
    { k: 'level', label: 'Level', min: -12, max: 12, def: 0, unit: ' dB' }] },
  { id: 'wah', title: 'Wah / filter', cls: 'p-wah', modes: [['wah', 'Wah (pedál)'], ['autowah', 'Auto-wah'], ['autofilter', 'Auto filter']],
    knobs: [{ ...K10('pedal', 'Pedál'), byMode: { autowah: 'Citliv.', autofilter: 'Hĺbka' } }, K10('q', 'Rezon.', 6),
      { k: 'rate', label: 'Tempo', min: 0.05, max: 8, def: 1, dec: 2, unit: ' Hz', log: true, onlyIn: ['autofilter'] },
      { k: 'mix', label: 'Mix', min: 0, max: 100, def: 100, dec: 0, unit: ' %' }] },
  { id: 'pitch', title: 'Pitch / oktáva', cls: 'p-pitch',
    modes: [['octdown', 'Oktáva dole'], ['bass', 'Basa z gitary'], ['octup', 'Oktáva hore'], ['dual', 'Obe oktávy'], ['fifth', 'Kvinta +7'], ['shift', 'Vlastný posun'], ['detune', 'Detune (zdvojenie)'], ['harmony', 'Harmónia v tónine'], ['whammy', 'Whammy (pedálom)'], ['synth', 'Synth (lead)'], ['synthbass', 'Synth (basa)']],
    knobs: [{ k: 'interval', label: 'Interval', min: -24, max: 24, def: 7, step: 1, onlyIn: ['shift', 'harmony', 'whammy'],
        fmt: (v) => (state.pitch.mode === 'harmony' ? harmName(v) : (v > 0 ? '+' : '') + Math.round(v) + tr(' pt')) },
      { k: 'key', label: 'Tónina', min: 0, max: 23, def: 0, step: 1, fmt: keyName, onlyIn: ['harmony'] },
      { k: 'pos', label: 'Pedál', min: 0, max: 10, def: 10, dec: 1, onlyIn: ['whammy'] }, // whammy foot position (expression pedal)
      { ...K10('filter', 'Filter', 5), onlyIn: ['synth', 'synthbass'] }, // guitar synth: base of the resonant low-pass
      { ...K10('sweep', 'Sweep', 5), onlyIn: ['synth', 'synthbass'] }, // how far each pick opens it
      { k: 'mix', label: 'Mix', min: 0, max: 100, def: 50, dec: 0, unit: ' %' }] },
  { id: 'drive', title: 'Drive', cls: 'p-drive',
    modes: [['boost', 'Boost'], ['od', 'Overdrive'], ['klon', 'Transparent OD'], ['dist', 'Distortion'], ['metal', 'Metal'], ['fuzz', 'Fuzz'], ['muff', 'Sustain fuzz'], ['octfuzz', 'Octave fuzz'], ['acoustic', 'Akustická gitara']],
    knobs: [{ ...K10('drive', 'Drive', 3), byMode: { acoustic: 'Telo' } }, { ...K10('tone', 'Tone'), byMode: { acoustic: 'Výšky' } }, K10('level', 'Level', 6)] },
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
  // freeze: switching it on holds the sound of that moment (worklet Freeze); the footswitch is the hold
  { id: 'freeze', title: 'Freeze', cls: 'p-frz', knobs: [
    { k: 'mix', label: 'Mix', min: 0, max: 100, def: 80, dec: 0, unit: ' %' },
    { k: 'attack', label: 'Nábeh', min: 5, max: 3000, def: 120, dec: 0, unit: ' ms', log: true },
    { k: 'release', label: 'Doznenie', min: 20, max: 8000, def: 1500, dec: 0, unit: ' ms', log: true }] },
];
const PEDAL_TITLE = Object.fromEntries([...PRE, ...POST].map((d) => [d.id, d.title]));
const EQ_LABELS = ['100', '200', '400', '800', '1.6k', '3.2k', '6.4k'];
// plain names of the 7 EQ bands (shown on the EQ pedal and in tone match)
const TM_BANDS = ['Spodok', 'Hutnosť', 'Nízke stredy', 'Stredy', 'Horné stredy', 'Ostrosť', 'Výšky'];
const pedalInfo = {};
// ---------------- pedal order ----------------
// The pedals before the amp (all but the gate, which listens to the input) and after the cab go in any order: drag
// a pedal by its name, or focus the name and press Alt + left / right. The order belongs to the preset (state.order);
// the sound engine follows it (preOrder / postOrder in worklet.js).
const ORDER_IDS = { pre: ['comp', 'wah', 'pitch', 'drive'], post: ['eq', 'doubler', 'mod', 'delay', 'reverb', 'freeze'] };
const pedalEls = {};
let pedalDrag = null;
function orderOf(row) {
  const ids = ORDER_IDS[row], l = (state.order && Array.isArray(state.order[row])) ? state.order[row] : [];
  const out = l.filter((id, i) => ids.includes(id) && l.indexOf(id) === i);
  ids.forEach((id) => { if (!out.includes(id)) out.push(id); });
  return out;
}
function movePedal(row, id, to) {
  const l = orderOf(row).filter((x) => x !== id);
  l.splice(Math.max(0, Math.min(l.length, to)), 0, id);
  if (l.join() === orderOf(row).join()) return;
  state.order = { ...state.order, [row]: l }; changed(true); placePedals(); flowRender();
  status(tr('Poradie: {list}', { list: l.map((x) => tr(PEDAL_TITLE[x])).join(' → ') }));
}
function placePedals() { // the pedals on screen in the order of the preset
  let ref = pedalEls.gate;
  orderOf('pre').forEach((id) => { const p = pedalEls[id]; if (ref.nextElementSibling !== p) ref.after(p); ref = p; });
  ref = null;
  orderOf('post').forEach((id) => { const p = pedalEls[id]; if (ref ? ref.nextElementSibling !== p : $('#rowPost').firstElementChild !== p) { if (ref) ref.after(p); else $('#rowPost').prepend(p); } ref = p; });
}
function orderHandle(p, t, row, d) {
  const id = d.id, clear = () => document.querySelectorAll('.pedal.drop-before, .pedal.drop-after').forEach((x) => x.classList.remove('drop-before', 'drop-after'));
  t.draggable = true; t.tabIndex = 0; t.classList.add('handle');
  t.title = tr('Potiahni za názov a presuň pedál inam v reťazci (alebo Alt + ← / →)');
  t.setAttribute('aria-label', tr(d.title) + ' – ' + tr('presunúť: Alt + ← / →'));
  t.addEventListener('dragstart', (e) => { pedalDrag = { row, id }; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', id); p.classList.add('dragging'); });
  t.addEventListener('dragend', () => { pedalDrag = null; p.classList.remove('dragging'); clear(); });
  const side = (e) => { const r = p.getBoundingClientRect(); return e.clientX > r.left + r.width / 2; };
  p.addEventListener('dragover', (e) => {
    if (!pedalDrag || pedalDrag.row !== row || pedalDrag.id === id) return;
    e.preventDefault(); e.dataTransfer.dropEffect = 'move';
    const after = side(e); clear(); p.classList.add(after ? 'drop-after' : 'drop-before');
  });
  p.addEventListener('dragleave', (e) => { if (!p.contains(e.relatedTarget)) p.classList.remove('drop-before', 'drop-after'); });
  p.addEventListener('drop', (e) => {
    if (!pedalDrag || pedalDrag.row !== row) return;
    e.preventDefault();
    const l = orderOf(row).filter((x) => x !== pedalDrag.id);
    movePedal(row, pedalDrag.id, l.indexOf(id) + (side(e) ? 1 : 0));
    clear();
  });
  t.addEventListener('keydown', (e) => {
    if (!e.altKey || (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight')) return;
    e.preventDefault();
    movePedal(row, id, orderOf(row).indexOf(id) + (e.key === 'ArrowLeft' ? -1 : 1));
    t.focus();
  });
}
let taps = [];
function tapDelay() { // the Tap button and a MIDI switch: the delay time follows the last taps
  const now = performance.now();
  if (taps.length && now - taps[taps.length - 1] > 2000) taps = [];
  taps.push(now); if (taps.length > 4) taps.shift();
  if (taps.length >= 2) { setParam('delay', 'time', Math.round(Math.min(1500, Math.max(20, (taps[taps.length - 1] - taps[0]) / (taps.length - 1))))); refreshAll(); }
}
function vslider(label, get, set, min, max, name) {
  const c = el('div', 'eqb');
  const r = el('input'); r.type = 'range'; r.min = min; r.max = max; r.step = 0.5;
  r.title = (name ? tr(name) + ' ' : '') + label + (name ? ' Hz' : '') + ' – ' + tr('dvojklik = 0');
  r.setAttribute('aria-label', r.title);
  const val = el('span', 'eqv', '0');
  const show = (v) => { val.textContent = fmtDb(v); c.classList.toggle('up', v > 0); c.classList.toggle('down', v < 0); };
  r.addEventListener('input', () => { set(+r.value); show(+r.value); });
  r.addEventListener('dblclick', () => { r.value = 0; r.dispatchEvent(new Event('input')); });
  c.append(val, r);
  // the band's frequency under the fader, as on real graphic EQ pedals; its name (Spodok, Hutnosť…) is in the tooltip –
  // the names did not fit a 32 px column in every language (they broke mid-word)
  if (name) c.title = r.title;
  c.append(el('span', 'eqhz', label));
  refreshers.push(() => { r.value = get(); show(get()); });
  return c;
}
// the EQ's frequency response drawn behind the faders (same peaking filters as the DSP, via ToneMatch.peakDb)
function eqCurve(svg) {
  const W = 300, H = 100, f0 = 70, f1 = 9000, path = sv('path', { class: 'eqcurve' }, svg), fill = sv('path', { class: 'eqfill' }, svg);
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`); svg.setAttribute('preserveAspectRatio', 'none');
  svg.prepend(sv('line', { x1: 0, x2: W, y1: H / 2, y2: H / 2, class: 'eqzero' }));
  const draw = () => {
    const on = state.eq.on, pts = [];
    for (let i = 0; i <= 60; i++) {
      const f = f0 * Math.pow(f1 / f0, i / 60);
      let db = 0; ToneMatch.EQ_F.forEach((fc, b) => { const g = Number(state.eq.bands[b]) || 0; if (g) db += ToneMatch.peakDb(fc, g, f); });
      pts.push([(i / 60) * W, H / 2 - Math.max(-14, Math.min(14, db)) / 14 * (H / 2 - 4)]);
    }
    const d = pts.map(([x, y], i) => (i ? 'L' : 'M') + x.toFixed(1) + ' ' + y.toFixed(1)).join('');
    path.setAttribute('d', d); fill.setAttribute('d', d + `L${W} ${H / 2}L0 ${H / 2}Z`);
    svg.classList.toggle('off', !on);
  };
  refreshers.push(draw);
  return draw;
}
function buildPedal(d) {
  const p = el('div', 'pedal ' + d.cls + ' k' + d.knobs.length);
  p.append(el('div', 'ptitle', d.title));
  const led = el('div', 'led'); p.append(led);
  if (d.modes) { const s = options(el('select'), d.modes); s.setAttribute('aria-label', tr(d.title)); bindSelect(s, () => state[d.id].mode, (v) => { state[d.id].mode = v; changed(true); refreshAll(); }); p.append(s); }
  if (d.eq) {
    const box = el('div', 'eqs'), svg = sv('svg', { class: 'eqgraph', 'aria-hidden': 'true' });
    box.append(svg);
    const redraw = eqCurve(svg);
    EQ_LABELS.forEach((lab, b) => box.append(vslider(lab, () => state.eq.bands[b], (v) => { state.eq.bands[b] = v; changed(true); redraw(); }, -12, 12, TM_BANDS[b])));
    p.append(box);
    const acts = el('div', 'eqacts');
    const flat = el('button', 'small-btn', 'Vyrovnať'); flat.type = 'button'; flat.title = tr('Všetky pásma na 0 dB');
    flat.addEventListener('click', () => { state.eq.bands = [0, 0, 0, 0, 0, 0, 0]; changed(true); refreshAll(); });
    const tm = el('button', 'tm-btn', 'Zladiť podľa nahrávky'); tm.type = 'button'; tm.title = tr('Nastaví EQ tak, aby tvoj zvuk sedel na nahrávku');
    tm.addEventListener('click', openToneMatch);
    acts.append(flat, tm); p.append(acts);
  }
  const kb = el('div', 'knobs');
  d.knobs.forEach((k) => {
    const kn = makeKnob(k, () => state[d.id][k.k], (v) => setParam(d.id, k.k, v), 's', { id: 'k:' + d.id + '.' + k.k, group: d.title,
      qset: (d.id === 'wah' && k.k === 'pedal') || (d.id === 'pitch' && k.k === 'pos') ? (v) => { state[d.id][k.k] = v; changed(false); } : null }); // a pedal moved by foot is no edit
    if (k.byMode || k.onlyIn) refreshers.push(() => { // label follows the mode; knobs that do nothing in this mode fade out
      const mode = state[d.id].mode;
      if (k.byMode) { const lab = tr((k.byMode[mode]) || k.label), kl = kn.querySelector('.k-lbl'); kl.textContent = KNOB_SHORT[lab] || lab; kl.title = KNOB_SHORT[lab] ? lab : ''; kn.setAttribute('aria-label', lab); }
      if (k.onlyIn) kn.classList.toggle('dim', !k.onlyIn.includes(mode));
    });
    kb.append(kn);
  });
  p.append(kb);
  if (d.tap) {
    const t = el('button', 'tap', 'Tap'); t.title = tr('Ťukni do rytmu – nastaví čas delayu');
    t.addEventListener('click', tapDelay); midiLearnOn(t, 'a:tap');
    p.append(t);
  }
  const info = el('div', 'pinfo'); p.append(info); pedalInfo[d.id] = info;
  pedalEls[d.id] = p;
  const row = ORDER_IDS.pre.includes(d.id) ? 'pre' : ORDER_IDS.post.includes(d.id) ? 'post' : '';
  if (row) orderHandle(p, p.querySelector('.ptitle'), row, d);
  const fsw = el('button', 'fs'); fsw.title = tr('Zapnúť / vypnúť'); fsw.setAttribute('aria-label', tr(d.title) + ': ' + tr('Zapnúť / vypnúť'));
  fsw.addEventListener('click', () => { state[d.id].on = !state[d.id].on; changed(true); refreshAll(); });
  p.append(fsw);
  midiTarget('sw:' + d.id, { kind: 'sw', group: d.title, label: 'Zapnúť / vypnúť',
    run: () => { fsw.click(); return tr(d.title) + ' ' + tr(state[d.id].on ? 'zap.' : 'vyp.'); } });
  midiLearnOn(fsw, 'sw:' + d.id); midiLearnOn(p.querySelector('.ptitle'), 'sw:' + d.id);
  refreshers.push(() => { const on = !!state[d.id].on; led.classList.toggle('on', on); p.classList.toggle('off', !on); });
  return p;
}

// ---------------- amp head ----------------
// dual amp: the head shows A or B (the A | B tabs); AS() is the state key the knobs, models and options work on
let ampEdit = 'amp';
const AS = () => (ampEdit === 'amp2' && state.amp2.on ? 'amp2' : 'amp');
// switching between a guitar and a bass amp also swaps a cab of the other kind, so the sound is right at once
function pickAmp(v) {
  if (AS() === 'amp2') { // amp B shares the cab of A: only its model changes
    state.amp2.model = v; changed(true); refreshAll();
    if (v === 'nam') status(tr(namModel ? 'Zosilňovač B hrá ten istý NAM capture ako A.' : 'NAM capture: načítaj súbor .nam tlačidlom pod gombíkmi – dovtedy je zosilňovač tichý.'));
    return;
  }
  const wasBass = !!AMP_BASS_CAB[state.amp.model], isBass = !!AMP_BASS_CAB[v], C = CabSim.CABINETS;
  state.amp.model = v;
  const cabBass = !!(C[state.cab.cab] || {}).bass;
  if (wasBass !== isBass && cabBass !== isBass && state.cab.mode === 'sim') {
    const c = isBass ? AMP_BASS_CAB[v] : '4x12';
    state.cab.cab = c; state.cab.speaker = C[c].speaker;
    ['micA', 'micB'].forEach((m) => { if (state.cab[m].spk >= C[c].spk.length) state.cab[m].spk = 0; });
    // the main mic moves too: a 421-type a few cm off a bass cab, the usual 57 right at the grille of a guitar cab
    Object.assign(state.cab.micA, isBass ? { type: 'd421', x: 0.3, y: 0, dist: 0.05, tilt: 0, back: false }
      : { type: MIC_DEF.type, x: MIC_DEF.x, y: MIC_DEF.y, dist: MIC_DEF.dist, tilt: 0, back: false });
    if (isBass) state.cab.lowCut = Math.min(state.cab.lowCut, 30);
    status(tr(isBass ? 'Basový zosilňovač – box sa prepol na {cab}, mikrofón na basové nastavenie.' : 'Gitarový zosilňovač – box sa prepol na {cab}, mikrofón na gitarové nastavenie.', { cab: tr(C[c].name) }));
    cabChanged();
  } else changed(true);
  refreshAll();
  if (v === 'nam' && !namModel) status(tr('NAM capture: načítaj súbor .nam tlačidlom pod gombíkmi – dovtedy je zosilňovač tichý.'));
}
const NAM_TIPS = {
  gain: 'NAM capture: koľko signálu ide do modelu (±12 dB)', bass: 'NAM capture: ekvalizér za modelom', mid: 'NAM capture: ekvalizér za modelom',
  treble: 'NAM capture: ekvalizér za modelom', presence: 'NAM capture: ekvalizér za modelom',
  depth: 'S NAM capture nič nerobí – model má vlastný koncový stupeň', master: 'S NAM capture nič nerobí – model má vlastný koncový stupeň',
};
function buildAmp() {
  const a = el('div', 'amp'), f = el('div', 'face'), head = el('div', 'head');
  head.append(el('div', 'logo', 'Vitrium'));
  const models = el('div', 'models');
  const groups = {}; // bass amps and your own NAM capture get a labelled group each
  AMP_LIST.forEach(([v, t, desc, kind]) => {
    const b = el('button', null, t); b.title = tr(desc);
    b.addEventListener('click', () => pickAmp(v));
    refreshers.push(() => b.classList.toggle('sel', state[AS()].model === v));
    if (!kind) { models.append(b); return; }
    if (!groups[kind]) { groups[kind] = el('span', 'mgroup'); groups[kind].append(el('span', 'mlabel', kind === 'bass' ? 'Basa' : 'Vlastný')); models.append(groups[kind]); }
    groups[kind].append(b);
  });
  head.append(models); f.append(head);
  const desc = el('div', 'ampdesc');
  refreshers.push(() => {
    const m = AMP_LIST.find(([id]) => id === state[AS()].model); desc.textContent = m ? tr(m[2]) : '';
    a.classList.toggle('editB', AS() === 'amp2');
    // the background glow takes the colours of the selected amp
    const c = AMP_TINT[state.amp.model] || AMP_TINT.brit800, rs = document.documentElement.style;
    rs.setProperty('--tintA', c[0]); rs.setProperty('--tintB', c[1]);
  });
  f.append(desc);
  const kb = el('div', 'knobs');
  kb.append(makeKnob({ k: 'gain', label: 'Vstup', min: -12, max: 24, def: 0, unit: ' dB', title: 'Citlivosť vstupu – silnejší vstup = viac skreslenia' }, () => state.input.gain, (v) => setParam('input', 'gain', v), 's', { id: 'k:input.gain', group: 'Zosilňovač' }));
  [['gain', 'Gain'], ['bass', 'Bass'], ['mid', 'Middle'], ['treble', 'Treble'], ['presence', 'Presence'], ['depth', 'Depth'], ['master', 'Master'], ['level', 'Level']]
    .forEach(([k, lab]) => {
      const kn = makeKnob(K10(k, lab, k === 'depth' ? 4 : 5), () => state[AS()][k], (v) => setParam(AS(), k, v), 'l', { id: 'k:amp.' + k, group: 'Zosilňovač' });
      // with a NAM capture: Depth and Master do nothing (the model has its own power amp), the others explain themselves
      refreshers.push(() => {
        const nam = state[AS()].model === 'nam', tip = nam ? NAM_TIPS[k] : '';
        if (k === 'depth' || k === 'master') kn.classList.toggle('dim', nam);
        kn.title = tip ? tr(tip) : '';
      });
      kb.append(kn);
    });
  f.append(kb);
  const opts = el('div', 'ampopts');
  const paL = el('label', null, 'Koncové elektrónky ');
  const pa = options(el('select'), [['auto', 'podľa zosilňovača'], ['EL34', 'EL34 (britské)'], ['6L6', '6L6 (americké)'], ['EL84', 'EL84 (malé britské kombá)'],
    ['6V6', '6V6 (malé americké kombá)'], ['KT88', 'KT88 (veľká rezerva)'], ['6550', '6550 (veľká rezerva)']]);
  bindSelect(pa, () => state[AS()].pa, (v) => { state[AS()].pa = v; changed(true); });
  paL.append(pa); opts.append(paL);
  refreshers.push(() => { paL.hidden = state[AS()].model === 'nam'; });
  opts.append(buildDual(), buildNam());
  const geq = el('div', 'geq'); geq.append(el('span', 'ttl', '5-pásmový EQ'));
  ['80', '240', '750', '2.2k', '6.6k'].forEach((lab, i) => geq.append(vslider(lab, () => state[AS()].geq[i], (v) => { state[AS()].geq[i] = v; changed(true); }, -12, 12)));
  refreshers.push(() => { geq.hidden = !AMP_GEQ.has(state[AS()].model); });
  opts.append(geq);
  f.append(opts);
  a.append(f);
  return a;
}

// dual amp: on / off, which one the head edits, Mix A-B and the polarity of B. Both amps get the same pedals and go
// through the same cab; B's polarity is matched to A automatically (AMP_PH in the worklet), Ø flips that choice.
function buildDual() {
  const d = el('div', 'dual'), on = el('button', 'dual-on', 'Dva zosilňovače');
  on.title = tr('Druhý zosilňovač B hrá popri A – ako dve hlavy za ABY boxom');
  on.addEventListener('click', () => {
    state.amp2.on = !state.amp2.on; ampEdit = state.amp2.on ? 'amp2' : 'amp'; changed(true); refreshAll();
    if (state.amp2.on) status(tr('Dva zosilňovače: teraz upravuješ B. Prepínaj A | B, Mix určuje, koľko B počuť.'));
  });
  midiLearnOn(on, 'sw:amp2');
  const seg = el('span', 'dual-ab');
  const tab = (key, L) => { const b = el('button', null, L); b.title = tr('Upravovať zosilňovač {x}', { x: L }); b.addEventListener('click', () => { ampEdit = key; refreshAll(); }); refreshers.push(() => b.classList.toggle('sel', AS() === key)); return b; };
  seg.append(tab('amp', 'A'), tab('amp2', 'B'));
  const mixL = el('label', 'dual-mix'), mix = el('input'), mv = el('span', 'dual-v');
  mix.type = 'range'; mix.min = 0; mix.max = 100; mix.step = 1; mix.setAttribute('aria-label', tr('Mix A–B'));
  mix.title = tr('Mix A–B: vľavo len A, vpravo len B');
  mix.addEventListener('input', () => { state.amp2.mix = +mix.value; changed(true); mv.textContent = ampMixText(); });
  mixL.append(el('span', null, 'A'), mix, el('span', null, 'B'), mv);
  midiLearnOn(mixL, 'v:ampmix');
  const inv = el('button', 'dual-inv', 'Ø'); inv.title = tr('Otočiť fázu B – ak dva zosilňovače spolu znejú tenko');
  inv.addEventListener('click', () => { state.amp2.inv = !state.amp2.inv; changed(true); refreshAll(); });
  d.append(on, seg, mixL, inv);
  refreshers.push(() => {
    const o = !!state.amp2.on; on.classList.toggle('sel', o); on.setAttribute('aria-pressed', String(o));
    seg.hidden = mixL.hidden = inv.hidden = !o; mix.value = state.amp2.mix; mv.textContent = ampMixText();
    inv.classList.toggle('sel', !!state.amp2.inv); inv.setAttribute('aria-pressed', String(!!state.amp2.inv));
  });
  return d;
}
const ampMixText = () => { const m = Math.round(state.amp2.mix); return m <= 0 ? 'A' : m >= 100 ? 'B' : (100 - m) + ' / ' + m; };

// ---------------- NAM capture (amp 'nam') ----------------
// A small library of models, remembered in localStorage: the list (K_NAMLIB: file, info, spec without the weights) and
// each model's weights as float32 bytes under a key of their own. state.amp.nam is the id of the model that plays, so a
// saved preset (or a studio track) brings its capture back. The page checks a file (NAM.parse) and measures once how
// loud it plays (NAM.measure, the amp evens that out); the audio side plays it: the worklet in the browser, the engine
// in the app (/api/nam).
const K_NAMLIB = 'gitamp.namlib.v1', K_NAMW = 'gitamp.namw.', NAM_MAX = 30;
let namLib = []; // [{ id, file, info, spec: { architecture, config, sampleRate, loudness, inputDbu, level } }]
let namModel = null; // the one that plays: { id, file, info, spec: { ...the same, weights: Float32Array } }
let namLabel = null, namSel = null, namDel = null, namSelKey = '';
const namName = (m) => (m.info && m.info.name) || String(m.file || 'model.nam').replace(/\.(nam|json)$/i, '');
const namTitle = () => (namModel ? namName(namModel) : '');
const f32bytes = (w) => new Uint8Array(w.buffer, w.byteOffset, w.byteLength);
function namId(spec) { // the same model loaded twice is one entry (FNV-1a of the weights + their size)
  const u8 = f32bytes(spec.weights); let h = 0x811c9dc5;
  for (let i = 0; i < u8.length; i++) { h ^= u8[i]; h = Math.imul(h, 0x01000193); }
  return (h >>> 0).toString(16).padStart(8, '0') + '-' + u8.length.toString(16);
}
function toB64(u8) { let b = ''; for (let i = 0; i < u8.length; i += 0x8000) b += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(b); }
function fromB64(s) { const bin = atob(s), u8 = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i); return new Float32Array(u8.buffer); }
const specMeta = (s) => ({ architecture: s.architecture, config: s.config, sampleRate: s.sampleRate, loudness: s.loudness, inputDbu: s.inputDbu, level: s.level });
const saveNamLib = () => LS.set(K_NAMLIB, JSON.stringify(namLib));
function storeNamModel(m) { // into the library; false when it does not fit (it plays now but is not remembered)
  const i = namLib.findIndex((e) => e.id === m.id);
  if (!LS.set(K_NAMW + m.id, toB64(f32bytes(m.spec.weights)))) return false;
  const e = { id: m.id, file: m.file, info: m.info, spec: specMeta(m.spec) };
  if (i >= 0) namLib[i] = e; else namLib.push(e);
  if (saveNamLib()) return true;
  if (i < 0) { namLib.pop(); LS.del(K_NAMW + m.id); }
  return false;
}
function namFromLib(id) { // the model with its weights, or null when it is missing or broken
  const e = namLib.find((x) => x.id === id);
  if (!e) return null;
  try {
    const raw = LS.get(K_NAMW + id); if (!raw) return null;
    const spec = Object.assign({}, e.spec, { weights: fromB64(raw) });
    NAM.plan(spec); // still a model this version can play
    if (typeof spec.level !== 'number') { spec.level = namLevel(spec); e.spec.level = spec.level; saveNamLib(); } // remembered before it was measured
    return { id, file: e.file, info: e.info, spec };
  } catch (err) { return null; }
}
function useNam(m) { namModel = m; state.amp.nam = m ? m.id : ''; sendNam(); }
function buildNam() {
  const box = el('div', 'nambox');
  namSel = el('select', 'namsel');
  namSel.addEventListener('change', () => selectNam(namSel.value));
  const btn = el('button', 'small-btn', 'Načítať .nam súbor…');
  const fi = el('input'); fi.type = 'file'; fi.accept = '.nam,.json,application/json'; fi.hidden = true;
  btn.addEventListener('click', () => fi.click());
  fi.addEventListener('change', () => {
    const file = fi.files && fi.files[0]; fi.value = '';
    if (file) loadNamFile(file);
  });
  namDel = el('button', 'small-btn', 'Odstrániť');
  namDel.title = tr('Odstrániť tento model z knižnice Vitria (súbor v počítači zostane)');
  namDel.addEventListener('click', removeNam);
  const capBtn = el('button', 'small-btn', 'Nahrať môj zosilňovač…');
  capBtn.title = tr('Vitrium nahrá tvoj skutočný zosilňovač cez zvukovku a naučí sa z neho model NAM (bez internetu)');
  capBtn.addEventListener('click', capOpen);
  const help = el('button', 'small-btn', 'Čo je NAM a kde ho zohnať?');
  help.addEventListener('click', () => $('#namDlg').showModal());
  $('#namDlgClose').addEventListener('click', () => $('#namDlg').close());
  namLabel = el('div', 'namname');
  box.append(namSel, btn, namDel, capBtn, help, fi, namLabel);
  refreshers.push(() => { box.hidden = state[AS()].model !== 'nam'; updateNamUI(); });
  return box;
}
function updateNamUI() {
  if (namSel) { // the list is rebuilt only when it changes (not on every knob move)
    const kept = namModel && namLib.some((e) => e.id === namModel.id);
    const key = namLib.map((e) => e.id + namName(e)).join('|') + '#' + (namModel ? namModel.id : '') + kept + I18N.lang;
    if (key !== namSelKey) {
      namSelKey = key; namSel.innerHTML = '';
      for (const e of namLib) namSel.append(textOpt(namName(e), e.id));
      if (namModel && !kept) namSel.append(textOpt(namTitle() + ' ' + tr('(nezapamätaný)'), namModel.id));
      namSel.value = namModel ? namModel.id : '';
      namSel.hidden = !namSel.options.length;
      namSel.title = tr('Tvoje NAM modely ({n}) – vyber, ktorý hrá', { n: namLib.length });
      namSel.setAttribute('aria-label', namSel.title);
    }
  }
  if (namDel) namDel.hidden = !namModel;
  updateNamLabel();
}
async function loadNamFile(file) {
  try {
    if (file.size > 20 * 1024 * 1024) throw Object.assign(new Error('NAM big'), { code: 'big' });
    const { spec, info } = NAM.parse(await file.text());
    const id = namId(spec);
    if (!namLib.some((e) => e.id === id) && namLib.length >= NAM_MAX) throw Object.assign(new Error('NAM full'), { code: 'full' });
    spec.level = namLevel(spec);
    const m = { id, file: file.name, info, spec }, kept = storeNamModel(m);
    useNam(m);
    if (state[AS()].model !== 'nam') pickAmp('nam'); else { changed(true); refreshAll(); }
    status(tr('NAM model „{name}“ načítaný.', { name: namTitle() }) + namWarn() +
      (kept ? '' : ' ' + tr('Je príliš veľký na zapamätanie – po reštarte ho načítaj znova.')));
  } catch (e) { status(tr('NAM súbor sa nepodarilo načítať: {err}', { err: namErr(e) }), true); }
}
function selectNam(id) { // picked from the list
  if (namModel && namModel.id === id) return;
  const m = namFromLib(id);
  if (!m) { status(tr('Tento NAM model sa nepodarilo načítať z pamäte – načítaj jeho súbor znova.'), true); namSelKey = ''; refreshAll(); return; }
  useNam(m); changed(true); refreshAll();
  status(tr('Hrá NAM model „{name}“.', { name: namTitle() }) + namWarn());
}
async function removeNam() {
  if (!namModel) return;
  const t = namTitle(), id = namModel.id;
  if (!(await ask({ title: tr('Odstrániť NAM model?'), text: tr('„{name}“ zmizne z knižnice Vitria. Súbor .nam v počítači zostane, kedykoľvek ho môžeš načítať znova.', { name: t }), ok: tr('Odstrániť'), danger: true }))) return;
  namLib = namLib.filter((e) => e.id !== id); saveNamLib(); LS.del(K_NAMW + id);
  let next = null; // the last one added of the others, or none (the amp is silent then)
  for (let i = namLib.length - 1; i >= 0 && !next; i--) next = namFromLib(namLib[i].id);
  useNam(next); changed(true); refreshAll();
  status(tr('NAM model „{name}“ je odstránený z knižnice.', { name: t }) + (next ? ' ' + tr('Hrá NAM model „{name}“.', { name: namTitle() }) : ''));
}
// a preset (or studio track) saved with a NAM model brings it back; the others keep the model that plays
function namFollowPreset(cur) {
  const want = state.amp.nam;
  state.amp.nam = cur;
  if (!want || want === cur) return;
  const m = namFromLib(want);
  if (m) useNam(m);
  else if (state.amp.model === 'nam' || (state.amp2.on && state.amp2.model === 'nam')) status(tr('Táto predvoľba bola uložená s NAM modelom, ktorý už nie je v knižnici – hrá ten, ktorý je vybraný.'), true);
}
function namLevel(spec) { // dB: how loud the model plays Vitrium's reference guitar (null if it cannot be measured)
  try { return NAM.measure(spec); } catch (e) { return null; }
}
function namErr(e) {
  switch (e && e.code) {
    case 'json': return tr('to nie je súbor Neural Amp Modeler (.nam)');
    case 'arch': return tr('typ modelu „{a}“ Vitrium zatiaľ nevie prehrať', { a: e.a });
    case 'a2': return tr('model používa voľbu formátu A2, ktorú Vitrium zatiaľ nevie prehrať ({d}) – skús iný model alebo jeho verziu A1', { d: e.a });
    case 'big': return tr('súbor je príliš veľký');
    case 'full': return tr('knižnica je plná ({n} modelov) – najprv nejaký odstráň', { n: NAM_MAX });
    default: return tr('súbor je poškodený alebo neúplný ({d})', { d: e && e.message ? String(e.message).replace(/^NAM /, '') : '?' });
  }
}
const namRate = () => (LIVE ? (running ? Live.rate : 0) : ctx ? ctx.sampleRate : 0);
function namWarn() { // things worth knowing about the loaded model, as one or two sentences (or '')
  if (!namModel) return '';
  const i = namModel.info;
  let s = '';
  if (/cab/i.test(i.gearType)) s += ' ' + tr('Tento capture obsahuje aj reprobox – v sekcii Reprobox daj režim Vypnutý.');
  return s;
}
function updateNamLabel() { // the name is in the list; here the rest
  if (!namLabel) return;
  namLabel.classList.toggle('warn', !namModel);
  if (!namModel) { namLabel.textContent = tr('Žiadny model – načítaj súbor .nam (zosilňovač je zatiaľ tichý).'); return; }
  const i = namModel.info, gear = [i.make, i.model].filter(Boolean).join(' '), t = namTitle();
  const parts = [];
  if (gear && gear !== t) parts.push(gear);
  if (i.author) parts.push(tr('autor: {a}', { a: i.author }));
  const r = namRate(); // at another rate the amp resamples to the model's own (src/dsp_nam.js, AtRate)
  parts.push(`${i.arch}, ${tr('{n} parametrov', { n: i.weights })}, ${i.rate} Hz` + (r && Math.abs(r - i.rate) > 1 ? ' ' + tr('(zvuk beží pri {r} Hz – Vitrium ho prevzorkuje)', { r }) : ''));
  namLabel.textContent = parts.join(' • ');
  const w = namWarn();
  if (w) { const d = el('div', 'warn'); d.textContent = w.trim(); namLabel.append(d); }
}
function restoreNam() {
  try { const l = JSON.parse(LS.get(K_NAMLIB) || '[]'); namLib = Array.isArray(l) ? l.filter((e) => e && typeof e.id === 'string' && e.spec && e.info) : []; } catch (e) { namLib = []; }
  // the single model that earlier versions remembered joins the library
  let legacy = null;
  const old = LS.get(K_NAM);
  if (old) {
    try {
      const o = JSON.parse(old), spec = Object.assign({}, o.spec, { weights: fromB64(o.w) });
      NAM.plan(spec);
      if (typeof spec.level !== 'number') spec.level = namLevel(spec);
      legacy = { id: namId(spec), file: o.file || 'model.nam', info: o.info, spec };
    } catch (e) { legacy = null; }
    LS.del(K_NAM); // (frees its room first; if the library has none, it still plays this time)
    if (legacy) { storeNamModel(legacy); if (!state.amp.nam) state.amp.nam = legacy.id; }
  }
  namModel = (state.amp.nam && namFromLib(state.amp.nam)) || (legacy && legacy.id === state.amp.nam ? legacy : null);
  if (!namModel && namLib.length) namModel = namFromLib(namLib[namLib.length - 1].id);
  state.amp.nam = namModel ? namModel.id : '';
}
// to the audio side; also whenever the sound starts
function sendNam() {
  const s = namModel ? namModel.spec : null;
  updateNamLabel(); // the sound's rate may be new (the label says when the model is resampled)
  if (LIVE) {
    if (!running) return;
    liveSend('nam', () => livePost('/api/nam', s ? { architecture: s.architecture, config: s.config, weights: Array.from(s.weights), sampleRate: s.sampleRate, loudness: s.loudness, level: s.level } : {}));
    return;
  }
  if (nodes) nodes.amp.port.postMessage({ type: 'nam', model: s });
}
function onNamAck(d) { // the worklet built (or could not build) the model
  if (!d.ok) status(tr('NAM model sa nepodarilo spustiť ({c}).', { c: d.code }), true);
  else if (d.kind === 'js') status(tr('Tento prehliadač nevie WebAssembly SIMD – NAM model beží v pomalšom režime a viac zaťaží procesor.'), true);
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

// the rendered looks of the cab panel (tools/gear3d: speaker(); the tolex and grille cloth of the amp head, so the cab
// matches the amp). Data URLs come from the CSS variables build.py makes; dark / gothic themes keep the flat drawing.
const gearUrl = (name, from = document.documentElement) => {
  const v = getComputedStyle(from).getPropertyValue(name).trim(), m = /^url\((["']?)(.*)\1\)$/.exec(v);
  return m ? m[2] : '';
};
let cabLookKey = '';
function cabLook() {
  const th = document.documentElement.dataset.theme, amp = $('.amp');
  if (th === 'dark' || th === 'gothic' || !amp) return null;
  const cs = getComputedStyle(amp), tolex = cs.getPropertyValue('--tolex').trim() || '#141416';
  return { tolex, grain: gearUrl('--tgrain', amp), grille: gearUrl('--grille', amp) };
}
refreshers.push(() => { const L = cabLook(), k = L ? L.tolex + L.grain.length + L.grille.length : ''; if (k !== cabLookKey) drawCab(); });

function drawCab() {
  if (!cabView) return;
  const C = CabSim, cab = C.CABINETS[state.cab.cab] || C.CABINETS['4x12'];
  // 1000 units per metre; big cabs are drawn smaller and tall ones sit in a square, so the view keeps its size
  const sc = Math.min(1, 760 / Math.max(cab.w * 1000, cab.h * 1000)), k = 1000 * sc;
  const cw = cab.w * k, ch = cab.h * k, W = Math.max(cw, ch), H = ch, ox = (W - cw) / 2, gm = 34 * sc;
  cabView.setAttribute('viewBox', `0 0 ${W} ${H}`);
  cabView.innerHTML = '';
  const L = cabLook(), spkImg = L && gearUrl('--gear-speaker');
  cabLookKey = L ? L.tolex + L.grain.length + L.grille.length : '';
  cabView.classList.toggle('real', !!L);
  if (L) { // tolex box, grille cloth baffle (tiles in cab units: about the size they have on the amp head)
    const defs = sv('defs', {}, cabView), pat = (id, url, t, col) => {
      const p = sv('pattern', { id, patternUnits: 'userSpaceOnUse', width: t, height: t }, defs);
      if (col) sv('rect', { width: t, height: t, fill: col }, p);
      if (url) sv('image', { href: url, width: t, height: t, preserveAspectRatio: 'none' }, p);
    };
    pat('cabTolex', L.grain, 300 * sc, L.tolex); pat('cabGrille', L.grille, 190 * sc);
    const sh = sv('linearGradient', { id: 'cabShade', x1: 0, y1: 0, x2: 0, y2: 1 }, defs);
    sv('stop', { offset: 0, 'stop-color': '#fff', 'stop-opacity': 0.1 }, sh); sv('stop', { offset: 0.35, 'stop-color': '#000', 'stop-opacity': 0 }, sh);
    sv('stop', { offset: 1, 'stop-color': '#000', 'stop-opacity': 0.35 }, sh);
  }
  sv('rect', { class: 'box', x: ox + 4, y: 4, width: cw - 8, height: ch - 8, rx: 26 * sc }, cabView);
  sv('rect', { class: 'grill', x: ox + gm, y: gm, width: cw - 2 * gm, height: ch - 2 * gm, rx: 12 * sc }, cabView);
  if (L) {
    sv('rect', { class: 'shade', x: ox + gm, y: gm, width: cw - 2 * gm, height: ch - 2 * gm, rx: 12 * sc }, cabView);
    sv('rect', { class: 'shadeb', x: ox + 4, y: 4, width: cw - 8, height: ch - 8, rx: 26 * sc }, cabView);
  }
  const cx = W / 2, cy = H / 2, rs = (cab.rs || 0.15) * k, rc = (cab.rc || C.R_CONE) * k;
  const micSpk = activeMic === 'room' ? -1 : curMic().spk;
  cab.spk.forEach((s, i) => {
    // the render: frame r = 152.5 of a 400-unit square, so the frame lands on rs
    if (spkImg) { const iw = rs * 400 / 152.5; sv('image', { href: spkImg, x: cx + s[0] * k - iw / 2, y: cy - s[1] * k - iw / 2, width: iw, height: iw, 'pointer-events': 'none' }, cabView); }
    const c = sv('circle', { class: 'spk' + (i === micSpk ? ' sel' : ''), cx: cx + s[0] * k, cy: cy - s[1] * k, r: rs }, cabView);
    c.addEventListener('click', () => { if (activeMic === 'room') return; curMic().spk = i; cabChanged(); refreshAll(); });
    sv('title', {}, c).textContent = tr(cab.labels[i]);
  });
  ['micA', 'micB'].forEach((m) => {
    const mc = state.cab[m];
    if (!mc.on || mc.back) return;
    const s = cab.spk[Math.min(mc.spk, cab.spk.length - 1)];
    sv('circle', { class: 'dot', cx: cx + s[0] * k + mc.x * rc, cy: cy - s[1] * k - mc.y * rc, r: 26 * Math.max(0.75, sc), fill: m === 'micA' ? 'var(--micA)' : 'var(--micB)', 'pointer-events': 'none' }, cabView);
  });
  drawSpk();
}

function drawSpk() {
  if (!spkView) return;
  spkView.innerHTML = '';
  const spkImg = gearUrl('--gear-speaker');
  if (spkImg) sv('image', { href: spkImg, x: -200, y: -200, width: 400, height: 400, 'pointer-events': 'none' }, spkView); // cone r = 122, as the mic positions
  else {
    sv('circle', { class: 'frame', cx: 0, cy: 0, r: 172 }, spkView);
    sv('circle', { class: 'surround', cx: 0, cy: 0, r: 132 }, spkView);
    sv('circle', { class: 'cone', cx: 0, cy: 0, r: 122, fill: 'url(#coneFill)' }, spkView);
    for (let i = 0; i < 12; i++) { const a = i * Math.PI / 6; sv('line', { x1: 38 * Math.cos(a), y1: 38 * Math.sin(a), x2: 118 * Math.cos(a), y2: 118 * Math.sin(a), stroke: '#202020', 'stroke-width': 1 }, spkView); }
    sv('circle', { class: 'cap', cx: 0, cy: 0, r: 33 }, spkView);
  }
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
  const cab = CabSim.CABINETS[state.cab.cab], cm = (cab.rc || CabSim.R_CONE) * 100; // positions are in cone radii
  // a single-speaker cab needs no "which speaker" word (it read "reproduktor reproduktor")
  return tr('{spk} reproduktor • {where}{dir} • {x} / {y} cm od stredu • {side} {dist} cm', {
    spk: cab.spk.length > 1 ? tr(cab.labels[Math.min(m.spk, cab.labels.length - 1)]) : '', where, dir: dir.length ? ' • ' + dir.join(' ') : '',
    x: (m.x * cm).toFixed(1), y: (m.y * cm).toFixed(1), side: tr(m.back ? 'zozadu' : 'spredu'), dist: (m.dist * 100).toFixed(1),
  }).trim();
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
  midiLearnOn(main, 'a:loop'); midiLearnOn(stop, 'a:loopstop'); midiLearnOn(clr, 'a:loopclr');
  const kb = el('div', 'knobs');
  kb.append(makeKnob({ k: 'level', label: 'Level', min: 0, max: 150, def: 100, dec: 0, unit: ' %' }, () => state.looper.level, (v) => setParam('looper', 'level', v), 's', { id: 'k:looper.level', group: 'Looper' }));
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
  m.append(makeKnob({ k: 'volume', label: 'Master', min: -40, max: 6, def: -8, unit: ' dB' }, () => state.master.volume, (v) => setParam('master', 'volume', v), 'l', { id: 'k:master.volume', group: 'Hlasitosť' }));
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
  rowPost.append(buildRack(), buildLooper(), buildMaster());
  refreshers.push(placePedals);
  buildChainStrip();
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
  p.master.pedal = Midi.vol; // MIDI volume pedal (1 = open)
  p.spill = state.io.spill !== false; delete p.scenes; // the DSP needs none of the scene copies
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
  if (isTone) histTouch();
  flowSoon();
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
  n.an = ctx.createAnalyser(); n.an.fftSize = 32768; // the tuner: the last 4096 for one string, all of it for all strings n.mix.connect(n.an);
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
  n.amp.port.onmessage = (e) => { const d = e.data; if (d && d.type === 'nam') onNamAck(d); else onMeter('amp', d); };
  n.fx.port.onmessage = (e) => onMeter('fx', e.data);
  nodes = n;
  plGraph(n);
  sendNam();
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
  plPowerOff();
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
  studioListen(es); // the studio's own events (src/studio.js)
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
  es.addEventListener('update', (e) => { if (!$('#updInstall').disabled) return; updProgress(JSON.parse(e.data)); }); // download progress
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
const TMS = { buf: null, name: '', ref: null, mine: null, mineEq: null, result: null, busy: false, trial: null };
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
function tmAnalyseRef() {
  $('#tmFromV').textContent = fmtTime(Number($('#tmFrom').value) || 0);
  const s = tmSection(); TMS.ref = s && s.x.length ? ToneMatch.averageSpectrum(s.x, s.fs) : null; tmUpdate();
}
// the loudest stretch of the song (riffs and choruses are loud, intros and pauses quiet) as the starting section
function tmLoudestStart(b, len) {
  const fs = b.sampleRate, n = Math.floor(b.duration), e = new Float64Array(n);
  for (let c = 0; c < b.numberOfChannels; c++) { const d = b.getChannelData(c); for (let s = 0; s < n; s++) { let a = 0; for (let i = s * fs, k = i + fs; i < k; i += 8) a += d[i] * d[i]; e[s] += a; } }
  const w = Math.min(n, Math.max(1, Math.round(len)));
  let best = 0, sum = 0, top = -1;
  for (let s = 0; s < n; s++) { sum += e[s]; if (s >= w) sum -= e[s - w]; if (s >= w - 1 && sum > top) { top = sum; best = s - w + 1; } }
  return best;
}
const tmScore = (d) => Math.round(Math.max(0, Math.min(100, 100 - 10 * d)));
function tmTrial(on) {
  if (on && !TMS.trial && TMS.result) { TMS.trial = { on: state.eq.on, bands: state.eq.bands.slice() }; state.eq.on = true; state.eq.bands = TMS.result.bands.slice(); }
  else if (!on && TMS.trial) { state.eq.on = TMS.trial.on; state.eq.bands = TMS.trial.bands; TMS.trial = null; }
  else return;
  changed(false); refreshAll();
  $('#tmTry').textContent = tr(TMS.trial ? 'Späť na pôvodný' : 'Vypočuť s EQ'); $('#tmTry').classList.toggle('on', !!TMS.trial);
}
async function tmLoadFile(file) {
  if (!file) return;
  $('#tmFileInfo').textContent = tr('Načítavam…');
  try {
    const data = await file.arrayBuffer();
    const buf = await new OfflineAudioContext(1, 1, 44100).decodeAudioData(data);
    TMS.buf = buf; TMS.name = file.name;
    $('#tmFrom').max = String(Math.max(0, Math.floor(buf.duration - 3)));
    $('#tmLen').value = String(Math.min(Number($('#tmLen').value) || 20, Math.max(3, Math.floor(buf.duration))));
    $('#tmFrom').value = String(Math.min(Number($('#tmFrom').max), tmLoudestStart(buf, Number($('#tmLen').value))));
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
  tmTrial(false); // record with the player's own EQ, not the trial one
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
  if (TMS.trial && TMS.result) { state.eq.bands = TMS.result.bands.slice(); changed(false); refreshAll(); }
  if (TMS.trial && !TMS.result) tmTrial(false);
  $('#tmApply').disabled = !TMS.result; $('#tmTry').disabled = !TMS.result;
  $('#tmStep1').classList.toggle('done', !!TMS.ref); $('#tmStep2').classList.toggle('done', !!TMS.mine);
  const r = TMS.result, out = $('#tmResult'), bandsEl = $('#tmBands');
  $('#tmScore').hidden = !r; bandsEl.hidden = !r;
  if (!r) { out.textContent = TMS.ref ? tr('Teraz zahraj svoj zvuk (krok 2).') : tr('Vyber skladbu (krok 1).'); delete out.dataset.before; }
  else {
    const before = ToneMatch.distance(r.refDb, r.mineDb), after = ToneMatch.distance(r.refDb, r.afterDb);
    out.dataset.before = before.toFixed(2); out.dataset.after = after.toFixed(2);
    $('#tmScoreA').textContent = tmScore(before) + ' %'; $('#tmScoreB').textContent = tmScore(after) + ' %';
    // one column per EQ band: the new value, with the change drawn as a bar from the middle
    bandsEl.textContent = '';
    ToneMatch.EQ_F.forEach((f, i) => {
      const c = r.change[i], col = el('div', 'tm-band' + (c > 0.25 ? ' up' : c < -0.25 ? ' down' : ''));
      const bar = el('div', 'tm-bar'), fill = el('i'); fill.style.height = Math.min(50, Math.abs(c) / 12 * 50) + '%';
      bar.append(fill);
      const v = el('b'); v.textContent = (c > 0 ? '+' : c < 0 ? '−' : '') + Math.abs(c).toFixed(Math.abs(c) % 1 ? 1 : 0);
      const nm = el('span', '', TM_BANDS[i]), hz = el('small'); hz.textContent = f >= 1000 ? f / 1000 + 'k' : String(f);
      col.title = `${tr(TM_BANDS[i])} ${hz.textContent} Hz: ${r.bands[i] > 0 ? '+' : ''}${r.bands[i]} dB`;
      col.append(v, bar, nm, hz); bandsEl.append(col);
    });
    // plain-language summary: the two biggest moves, and advice when the EQ cannot close the gap
    const big = r.change.map((c, i) => [c, i]).filter(([c]) => Math.abs(c) >= 1).sort((a, b) => Math.abs(b[0]) - Math.abs(a[0])).slice(0, 2);
    const parts = [];
    if (!big.length) parts.push(tr('Tvoj zvuk už má farbu ako nahrávka – EQ skoro netreba meniť.'));
    else parts.push(tr('Najviac sa mení: {list}.', { list: big.map(([c, i]) => `${tr(TM_BANDS[i]).toLowerCase()} ${c > 0 ? '+' : '−'}${Math.abs(c)} dB`).join(', ') }));
    if (tmScore(after) < 70) parts.push(tr('EQ to celé nedorovná – zvyšok rozdielu je v skreslení alebo zosilňovači. Skús predvoľbu s iným zosilňovačom alebo iný gain a nahraj znova.'));
    else parts.push(tr('Klikni Vypočuť s EQ a porovnaj. Ak sa ti to páči, Použiť na EQ.'));
    out.textContent = parts.join(' ');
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
  TMS.trial = null; $('#tmTry').textContent = tr('Vypočuť s EQ'); $('#tmTry').classList.remove('on');
  state.eq.on = true; state.eq.bands = r.bands.slice();
  changed(true); refreshAll();
  status(tr('EQ nastavený podľa nahrávky – ulož si to ako vlastnú predvoľbu.'));
  $('#tmDlg').close();
}
function openToneMatch() { tmUpdate(); $('#tmDlg').showModal(); }
function setupToneMatch() {
  $('#tmFile').addEventListener('change', (e) => tmLoadFile(e.target.files[0]));
  $('#tmFrom').addEventListener('input', () => { $('#tmFromV').textContent = fmtTime(Number($('#tmFrom').value) || 0); });
  $('#tmFrom').addEventListener('change', tmAnalyseRef); $('#tmLen').addEventListener('change', tmAnalyseRef);
  $('#tmPlay').addEventListener('click', tmPreview);
  $('#tmRec').addEventListener('click', tmCapture);
  $('#tmStrength').addEventListener('input', tmUpdate);
  $('#tmApply').addEventListener('click', tmApply);
  $('#tmTry').addEventListener('click', () => tmTrial(!TMS.trial));
  $('#tmCancel').addEventListener('click', () => $('#tmDlg').close());
  $('#tmDlg').addEventListener('close', () => { if (tmPlayer) tmPreview(); tmTrial(false); });
  $('#tmOpen').addEventListener('click', () => { openSettings(false); openToneMatch(); });
}

// ---------------- updates: checked only when the player clicks the button, never by itself ----------------
const APP_VERSION = '@APP_VERSION@';
const UPDATE_REPO = 'Mopouss/vitrium'; // where new versions are published (GitHub "owner/repository", its Releases page)
const verCmp = (a, b) => {
  const p = (v) => String(v).replace(/^v/i, '').split(/[.-]/).map((x) => parseInt(x, 10) || 0), x = p(a), y = p(b);
  for (let i = 0; i < Math.max(x.length, y.length); i++) { const d = (x[i] || 0) - (y[i] || 0); if (d) return Math.sign(d); }
  return 0;
};
let updUrl = '';
async function checkUpdates() {
  const btn = $('#updBtn'), msg = $('#updMsg');
  btn.disabled = true; msg.hidden = false; msg.textContent = tr('Zisťujem…'); $('#updGetRow').hidden = true; updProgress(null);
  upd.ver = ''; upd.full = false;
  let r;
  try {
    if (LIVE) r = await fetch('/api/latest?repo=' + encodeURIComponent(UPDATE_REPO), { cache: 'no-store' }).then((x) => x.json());
    else {
      const x = await fetch(`https://api.github.com/repos/${UPDATE_REPO}/releases/latest`, { headers: { Accept: 'application/vnd.github+json' }, cache: 'no-store' });
      const j = x.ok ? await x.json() : null;
      r = x.status === 404 ? { ok: false, error: 'none' } : j ? { ok: true, tag: j.tag_name, name: j.name, url: j.html_url, notes: String(j.body || '').slice(0, 600) } : { ok: false, error: 'http' };
    }
  } catch (e) { r = { ok: false, error: 'offline' }; }
  btn.disabled = false;
  if (!r.ok) { msg.textContent = tr(r.error === 'none' ? 'Zatiaľ nie je zverejnená žiadna verzia.' : 'Nepodarilo sa spojiť s GitHubom – skontroluj internet a skús znova.'); return; }
  const v = String(r.tag || '').replace(/^v/i, '');
  if (verCmp(v, APP_VERSION) > 0) {
    const note = String(r.notes || '').split('\n').map((l) => l.trim()).filter(Boolean).slice(0, 3).join(' ');
    // the desktop app installs it itself: just the new files (small), or the whole program when the app itself changed
    const u = (LIVE && r.update) || {}, can = !!(u.canInstall || u.canFull);
    upd.full = !u.canInstall && !!u.canFull; upd.ver = can ? u.version : '';
    const size = u.size ? ` (${mb(u.size)})` : '';
    const how = u.canInstall ? tr('Stiahnu sa len zmenené súbory{size} – nastavenia aj tvoje presety ostanú.', { size })
      : upd.full ? tr('Stiahne sa nová verzia programu{size}, Vitrium sa samo nainštaluje a znova otvorí – nastavenia aj tvoje presety ostanú.', { size })
        : u.reason === 'installer' ? tr('Táto verzia potrebuje nový inštalátor.') : '';
    msg.textContent = [tr('Je dostupná nová verzia {v} (máš {cur}).', { v, cur: APP_VERSION }), note, how].filter(Boolean).join(' ');
    updUrl = r.url || `https://github.com/${UPDATE_REPO}/releases/latest`;
    $('#updInstall').hidden = !can; $('#updRestart').hidden = true; $('#updGet').hidden = can; $('#updGet').classList.add('on');
    $('#updGetRow').hidden = false;
  } else msg.textContent = tr('Máš najnovšiu verziu ({cur}).', { cur: APP_VERSION });
}
const upd = { ver: '', full: false };
const mb = (n) => (n >= 1048576 ? (n / 1048576).toFixed(n >= 10485760 ? 0 : 1) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' kB');
// the glass progress bar under the message: d = { got, total } from the engine, null = hide
function updProgress(d) {
  const p = $('#updProg');
  if (!d) { p.hidden = true; return; }
  p.hidden = false;
  const f = d.total ? Math.min(1, d.got / d.total) : 0;
  p.querySelector('i').style.transform = `scaleX(${f.toFixed(4)})`;
  p.querySelector('span').textContent = d.total ? `${mb(d.got)} / ${mb(d.total)}` : mb(d.got);
}
async function installUpdateNow() {
  const b = $('#updInstall'), msg = $('#updMsg');
  b.disabled = true; $('#updBtn').disabled = true;
  msg.textContent = tr(upd.full ? 'Sťahujem novú verziu programu…' : 'Sťahujem a overujem aktualizáciu…');
  updProgress({ got: 0, total: 0 });
  let r;
  try { r = await livePost('/api/update', { repo: UPDATE_REPO, full: upd.full }); } catch (e) { r = { ok: false, error: 'offline' }; }
  b.disabled = false; $('#updBtn').disabled = false; updProgress(null);
  if (r.ok) {
    msg.textContent = r.full ? tr('Verzia {v} je stiahnutá a overená. Vitrium sa zavrie, nainštaluje a o chvíľu sa samo otvorí.', { v: r.version || upd.ver })
      : tr('Aktualizácia {v} je pripravená. Použije sa po reštarte Vitria.', { v: r.version || upd.ver });
    $('#updRestart').textContent = tr(r.full ? 'Reštartovať a nainštalovať' : 'Reštartovať Vitrium');
    b.hidden = true; $('#updGet').hidden = true; $('#updRestart').hidden = false; upd.ready = r.full ? 'full' : 'files';
    return;
  }
  msg.textContent = tr(r.error === 'sig' || r.error === 'hash' || r.error === 'format' ? 'Aktualizácia neprešla kontrolou podpisu, nič sa nezmenilo. Stiahni novú verziu z GitHubu.'
    : r.error === 'installer' ? 'Táto verzia potrebuje nový inštalátor.' : r.error === 'write' ? 'Aktualizáciu sa nepodarilo uložiť na disk.'
    : 'Aktualizáciu sa nepodarilo stiahnuť – skontroluj internet a skús znova.');
  b.hidden = true; $('#updGet').hidden = false;
}
function restartApp() {
  $('#updMsg').textContent = tr(upd.ready === 'full' ? 'Zatváram Vitrium a inštalujem…' : 'Reštartujem…'); $('#updRestart').disabled = true;
  livePost('/api/restart', { installer: upd.ready === 'full' }).catch(() => {});
}
function openUpdatePage() {
  if (!updUrl) return;
  if (LIVE) livePost('/api/open', { url: updUrl }).catch(() => {});
  else window.open(updUrl, '_blank', 'noopener');
}
// ---------------- VST3 plugin (vst/, live/plugin_bridge.mjs): install it for this user, show how many DAW tracks use it ----------------
async function vstRefresh() {
  let s = null;
  try { s = await (await fetch('/api/vst')).json(); } catch (e) { return; }
  $('#vstSec').hidden = !s.available;
  if (!s.available) return;
  $('#vstState').textContent = !s.installed ? tr('Nie je nainštalovaný') : s.plugins ? tr('Nainštalovaný – v DAW hrá {n}×', { n: s.plugins }) : tr('Nainštalovaný');
  $('#vstBtn').textContent = tr(!s.installed ? 'Nainštalovať VST3 plugin' : s.current ? 'Nainštalovať znova' : 'Aktualizovať plugin');
  $('#vstBtn').dataset.dir = s.dir || '';
}
async function vstInstall() {
  const m = $('#vstMsg'); m.hidden = false; m.classList.remove('err');
  try {
    const r = await livePost('/api/vst/install', {});
    if (r.ok) m.textContent = tr('Plugin je v priečinku {dir}. V DAW obnov zoznam pluginov (ak ho tvoj DAW nenájde, pridaj tento priečinok do jeho ciest k VST3) a daj Vitrium na stopu s gitarou.', { dir: r.dir });
    else { m.textContent = r.error === 'busy' ? tr('Plugin sa nedá prepísať – zavri DAW, ktorý ho používa, a skús znova.') : tr('Inštalácia sa nepodarila: {err}', { err: r.error }); m.classList.add('err'); }
  } catch (e) { m.textContent = tr('Inštalácia sa nepodarila: {err}', { err: e.message }); m.classList.add('err'); }
  vstRefresh();
}
function setupVst() {
  if (!LIVE_APP) return;
  $('#vstBtn').addEventListener('click', vstInstall);
  vstRefresh();
  setInterval(() => { if (!$('#settings').hidden) vstRefresh(); }, 2000);
}
function setupUpdates() {
  $('#verTxt').textContent = APP_VERSION;
  $('#updBtn').addEventListener('click', checkUpdates);
  $('#updGet').addEventListener('click', openUpdatePage);
  $('#updInstall').addEventListener('click', installUpdateNow);
  $('#updRestart').addEventListener('click', restartApp);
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
  midiDevs();
  $('#recDirRow').hidden = !LIVE;
  $('#recDirNote').textContent = LIVE ? tr('Nahrávky (WAV, 24 bit) sa ukladajú do: {dir}', { dir: Rec.dir || '…' }) : tr('V prehliadači sa nahrávka po zastavení stiahne ako súbor WAV.');
  $('#awakeWrap').hidden = !LIVE;
  $('#awakeChk').checked = state.io.keepAwake !== false;
  $('#spillChk').checked = state.io.spill !== false;
  $('#autoInChk').checked = state.io.autoInput !== false; $('#lockMicChk').checked = state.io.lockMic !== false;
  $('#nrLvl').value = String(state.input.nr ?? 5); $('#nrVal').textContent = nrText(state.input.nr ?? 5);
  $('#glowChk').checked = state.ui.glow !== false;
  $('#scaleSel').value = String(state.ui.scale || 100);
  $('#themeSel').value = state.ui.theme || 'glass';
  const s = Live.stats, i = Live.info;
  $('#setAudioInfo').textContent = LIVE && running && i ? tr('Beží: odozva ~{ms} ms • procesor {cpu} % • výpadky {x}', { ms: Math.round(s && s.latencyMs ? s.latencyMs : i.latencyMs), cpu: s ? s.cpu.toFixed(0) : '–', x: s ? s.xruns + s.drops : 0 })
    : LIVE ? tr('Vyber, kam máš zapojenú gitaru (Vstup) a slúchadlá (Výstup).') : tr('V prehliadači sa zvukovka vyberá pri zapnutí zvuku; najmenšie oneskorenie má aplikácia Vitrium.');
  const m = await liveMic();
  const w = $('#micWrap'); w.hidden = !m;
  if (m) { const r = $('#micLvl'); r.min = String(m.min); r.max = String(m.max); r.step = '0.5'; r.value = String(m.db); $('#micVal').textContent = m.db.toFixed(1) + ' dB'; }
}
const nrText = (v) => (+v ? `${v} (−${Math.round(2.4 * v)} dB)` : tr('vyp.'));
function applyUi() {
  document.body.classList.toggle('noglow', state.ui.glow === false);
  document.documentElement.dataset.theme = state.ui.theme || 'glass'; // look: glass / dark / gothic (style.css, end)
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
  $('#spillChk').addEventListener('change', (e) => { state.io.spill = e.target.checked; changed(false); });
  $('#nrLvl').addEventListener('input', (e) => { state.input.nr = +e.target.value; $('#nrVal').textContent = nrText(state.input.nr); changed(false); });
  $('#autoInChk').addEventListener('change', (e) => { state.io.autoInput = e.target.checked; if (e.target.checked) { gateUser = false; adaptGate(); } changed(false); });
  $('#lockMicChk').addEventListener('change', (e) => { state.io.lockMic = e.target.checked; micTarget = null; changed(false); });
  $('#glowChk').addEventListener('change', (e) => { state.ui.glow = e.target.checked; changed(false); applyUi(); });
  $('#scaleSel').addEventListener('change', (e) => { state.ui.scale = +e.target.value; changed(false); applyUi(); });
  $('#themeSel').addEventListener('change', (e) => { state.ui.theme = e.target.value; changed(false); applyUi(); });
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
    sendNam();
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
// an output that goes to a monitor or a TV (HDMI / DisplayPort of the graphics card): often no speakers there – the most common "no sound"
function outIsScreen(name) { return /NVIDIA High Definition Audio|AMD High Definition Audio|Intel\(R\) Display Audio|Display Audio|HDMI|DisplayPort/i.test(name || ''); }
function outHint() {
  const h = $('#outHint'), sel = $('#outSel'); if (!h || !sel) return;
  const o = sel.options[sel.selectedIndex], show = LIVE && $('#outWrap').style.display !== 'none' && o && outIsScreen(o.textContent);
  h.hidden = !show;
  if (show) h.textContent = tr('Tento výstup ide do monitora alebo televízora (HDMI / DisplayPort). Ak máš slúchadlá alebo reproduktory v zvukovke či v počítači, vyber ich tu.');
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
  outHint();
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
const mtr = { inPk: 0, out: 0, clipT: 0, lim: 0, gr: 0, gate: 1, sgr: 0 };
function onMeter(src, d) {
  if (!d || d.type !== 'meter') return;
  if (src === 'amp') { if (running) trackInput(d.inPk); if (calRun) calRun.pk = Math.max(calRun.pk, d.inPk); mtr.inPk = Math.max(mtr.inPk, d.inPk); if (d.inPk >= 0.98) mtr.clipT = performance.now(); mtr.gr = Math.max(mtr.gr * 0.85, d.gr); mtr.gate = d.gate; }
  else { mtr.out = Math.max(mtr.out, d.pkL, d.pkR); if (d.lim) mtr.lim = performance.now(); if (d.sgr) mtr.sgr = Math.max(mtr.sgr, d.sgr); if (d.loop) loopInfo = d.loop; }
}
const toW = (pk) => Math.max(0, Math.min(100, (20 * Math.log10(pk + 1e-9) + 60) / 60 * 100));
function meterLoop() {
  const now = performance.now();
  $('#mIn').style.width = toW(mtr.inPk) + '%';
  $('#mOut').style.width = toW(mtr.out) + '%';
  $('#clipIn').classList.toggle('on', now - mtr.clipT < 1200);
  const lim = $('#limLed'); if (lim) lim.classList.toggle('on', now - mtr.lim < 300);
  rackMeter();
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
    if (!running || Live.tunerBusy || (TUN.mode === 'poly' && ++TUN.tick % 3)) return; // all strings: ~0.7 s of input, 5 times a second
    Live.tunerBusy = true;
    fetch(TUN.mode === 'poly' ? '/api/tuner?n=32768' : '/api/tuner', { cache: 'no-store' })
      .then((r) => (r.status === 200 ? r.arrayBuffer() : null))
      .then((ab) => { if (ab && ab.byteLength >= 4096 && tunerOn) tunerShow(new Float32Array(ab), Live.rate); })
      .catch(() => { /* engine gone: shown elsewhere */ })
      .finally(() => { Live.tunerBusy = false; });
    return;
  }
  if (!nodes || !ctx || (TUN.mode === 'poly' && ++TUN.tick % 3)) return;
  if (!tBuf || tBuf.length !== nodes.an.fftSize) tBuf = new Float32Array(nodes.an.fftSize);
  nodes.an.getFloatTimeDomainData(tBuf);
  tunerShow(tBuf, ctx.sampleRate);
}
function tunerShow(buf, sr) {
  if (TUN.mode === 'poly') { tunPolyShow(buf, sr); return; }
  if (buf.length > 4096) buf = buf.subarray(buf.length - 4096);
  const f = yin(buf, sr);
  if (!f) { tHist = []; $('#tNeedle').classList.remove('ok'); tunFeed(null); return; }
  tHist.push(f); if (tHist.length > 5) tHist.shift();
  const fm = tHist.slice().sort((a, b) => a - b)[tHist.length >> 1];
  const midi = 69 + 12 * Math.log2(fm / TUN.a4), nn = Math.round(midi), cents = (midi - nn) * 100;
  $('#tNote').innerHTML = `${NOTES[((nn % 12) + 12) % 12]}<sub>${Math.floor(nn / 12) - 1}</sub>`;
  $('#tHz').textContent = fm.toFixed(1) + ' Hz';
  $('#tCents').textContent = tr('{c} centov', { c: (cents > 0 ? '+' : '') + cents.toFixed(0) });
  const nd = $('#tNeedle'); nd.style.left = (50 + Math.max(-50, Math.min(50, cents))) + '%'; nd.classList.toggle('ok', Math.abs(cents) < 4);
  tunFeed(cents);
}
function startTuner() { stopTuner(); if (nodes || (LIVE && running)) tunerTimer = setInterval(tunerTick, 60); }
function stopTuner() { clearInterval(tunerTimer); tunerTimer = 0; }
//@TUNER@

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
const PRESET_GROUPS = [['basic', 'Základ'], ['thrash', 'Thrash metal'], ['heavy', 'Heavy a power metal'], ['extreme', 'Black, death a doom metal'], ['dsbm', 'DSBM (depresívny black metal)'],
    ['modern', 'Moderný a nu metal'], ['rock', 'Rock a blues'], ['alt', 'Grunge, alternatíva a indie'], ['clean', 'Čisté a ambient'], ['bass', 'Basa'], ['other', 'Sóla a špeciálne']];
function renderPresets() {
  const s = $('#presetSel'); s.innerHTML = '';
  const groups = PRESET_GROUPS;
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
  const grp = t === 'f' && FACTORY[+i] ? groups.find((g) => g[0] === FACTORY[+i].cat) : null;
  $('#pCat').textContent = t === 'u' ? tr('Moje') : grp ? tr(grp[1]) : '';
}
function stepPreset(d) { // the arrows go through the list in its order and wrap around
  const opts = [...$('#presetSel').options], i = opts.findIndex((o) => o.value === presetSel);
  if (opts.length) selectPreset(opts[(i + d + opts.length) % opts.length].value);
}
function applyPresetParams(params) {
  const nam0 = namModel ? namModel.id : '';
  PRESET_KEYS.forEach((k) => { state[k] = clone(DEFAULT[k]); });
  state.scenes = clone(DEFAULT.scenes);
  mergeDeep(state, migrate(clone(params)));
  namFollowPreset(nam0);
  gateBase = state.gate.thresh; gateUser = false; adaptGate();
  dirty = false; $('#pDirty').textContent = '';
  refreshAll(); drawCab(); applyCabRouting(); requestIR(true); changed(false);
  brLoaded(); // a step for undo, and the saved sound to compare with
}
// ---------------- scenes ----------------
function sceneLoad(snap) {
  SCENE_KEYS.forEach((k) => {
    if (!snap[k]) return;
    const keep = k === 'amp' ? { model: state.amp.model, nam: state.amp.nam } : k === 'amp2' ? { model: state.amp2.model } : k === 'gate' ? { thresh: state.gate.thresh } : {};
    state[k] = Object.assign(mergeDeep(clone(DEFAULT[k]), clone(snap[k])), keep);
  });
}
// scene names: the factory presets' own names are translated, names the player typed stay as typed
const FACTORY_SCENE_NAMES = new Set(FACTORY.flatMap((f) => (f.p.scenes && f.p.scenes.names) || []));
const sceneName = (n) => (FACTORY_SCENE_NAMES.has(n) ? tr(n) : n);
const sceneLabel = (i) => SCENE_L[i] + (state.scenes.names[i] ? ' – ' + sceneName(state.scenes.names[i]) : '');
function sceneGo(j) {
  const S = state.scenes;
  if (j === S.cur || !(j >= 0 && j < SCENE_N)) return;
  S.list[S.cur] = sceneSnap(state);
  const fresh = !S.list[j];
  if (fresh) S.list[j] = sceneSnap(state);
  const keepT = SL.hold ? state.delay.time : 0; // a setlist song keeps its delay tempo in every scene
  sceneLoad(S.list[j]); S.cur = j;
  if (keepT) state.delay.time = keepT;
  for (let i = 0; i < SCENE_N; i++) if (S.list[i] === undefined) S.list[i] = null;
  refreshAll(); changed(fresh); // a new scene is a change of the preset, switching is not
  status(tr(fresh ? 'Scéna {s}: zatiaľ kópia zvuku – zmeň v nej, čo chceš, a ulož predvoľbu.' : 'Scéna {s}', { s: sceneLabel(j) }));
}
function setupScenes() {
  const box = $('#pScenes'), btns = [...box.querySelectorAll('button')];
  box.setAttribute('aria-label', tr('Scény'));
  btns.forEach((b, i) => {
    b.addEventListener('click', () => sceneGo(i));
    b.addEventListener('dblclick', async () => {
      const name = await ask({ title: tr('Názov scény {s}', { s: SCENE_L[i] }), text: tr('Napríklad Rytmika, Sólo alebo Refrén.'), value: state.scenes.names[i] || '', ok: tr('Premenovať') });
      if (!name) return;
      state.scenes.names[i] = name.slice(0, 24); changed(true); refreshAll();
    });
    midiLearnOn(b, 'a:scene' + i);
  });
  refreshers.push(() => {
    const S = state.scenes;
    btns.forEach((b, i) => {
      const cur = i === S.cur, has = cur || !!S.list[i];
      b.classList.toggle('pri', cur); b.classList.toggle('empty', !has); b.setAttribute('aria-pressed', String(cur));
      b.title = tr(has ? 'Scéna {s} – klik prepne, dvojklik premenuje, pravý klik priradí MIDI' : 'Scéna {s} – prázdna: klik ju vytvorí ako kópiu terajšieho zvuku', { s: sceneLabel(i) });
    });
  });
}
function selectPreset(v) {
  presetSel = v; LS.set('gitamp.presetSel', v); SL.hold = false; brRecent(v);
  const [t, i] = v.split(':');
  if (t === 'f' && FACTORY[+i]) applyPresetParams(FACTORY[+i].p);
  else if (t === 'u') { const up = userPresets()[+i]; if (up) applyPresetParams(up.params); }
  renderPresets();
}
function setupPresets() {
  renderPresets();
  $('#presetSel').addEventListener('change', (e) => selectPreset(e.target.value));
  $('#pPrev').addEventListener('click', () => stepPreset(-1)); $('#pNext').addEventListener('click', () => stepPreset(1));
  [['#pPrev', 'Predošlá predvoľba'], ['#pNext', 'Ďalšia predvoľba']].forEach(([id, t]) => { $(id).title = tr(t); $(id).setAttribute('aria-label', tr(t)); });
  $('.presets').setAttribute('aria-label', tr('Predvoľby'));
  $('#pSaveAs').addEventListener('click', async () => {
    const up = userPresets();
    const name = await ask({ title: tr('Uložiť ako novú predvoľbu'), text: tr('Daj jej vlastný názov – vlastných predvolieb môžeš mať koľko chceš.'), value: tr('Môj zvuk {n}', { n: up.length + 1 }), ok: tr('Uložiť') });
    if (!name) return;
    let i = up.findIndex((p) => String(p.name).toLowerCase() === name.toLowerCase());
    if (i >= 0 && !(await ask({ title: tr('Prepísať predvoľbu?'), text: tr('Predvoľba „{name}“ už existuje. Prepísať ju týmto zvukom?', { name: up[i].name }), ok: tr('Prepísať') }))) return;
    if (i >= 0) up[i] = { name, params: presetParams(state) }; else { up.push({ name, params: presetParams(state) }); i = up.length - 1; }
    saveUserPresets(up);
    presetSel = 'u:' + i; LS.set('gitamp.presetSel', presetSel);
    dirty = false; $('#pDirty').textContent = ''; renderPresets(); brSaved(); status(tr('Uložené do „{name}“.', { name }));
  });
  $('#pRename').addEventListener('click', async () => {
    if (!presetSel.startsWith('u:')) return;
    const up = userPresets(), i = +presetSel.slice(2);
    if (!up[i]) return;
    const name = await ask({ title: tr('Premenovať predvoľbu'), value: String(up[i].name), ok: tr('Premenovať') });
    if (!name) return;
    presetRenamed(String(up[i].name), name); up[i].name = name; saveUserPresets(up); renderPresets(); brBar();
  });
  $('#pSave').addEventListener('click', () => {
    if (!presetSel.startsWith('u:')) return;
    const up = userPresets(), i = +presetSel.slice(2);
    if (!up[i]) return;
    up[i].params = presetParams(state); saveUserPresets(up);
    dirty = false; $('#pDirty').textContent = ''; brSaved(); status(tr('Uložené do „{name}“.', { name: up[i].name }));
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
//@MIDI@
//@PLAYER@
//@CAPTURE@
//@SETLIST@
//@BROWSE@
//@PEDALART@
//@RACK@
//@CHAIN@
//@TONEWORDS@
//@HELPER@
//@FRETBOARD@
//@TRAINER@
//@JAM@
//@STEMS@
// the header in one row: if the buttons would wrap (a longer language, a narrow window), make it tight (CSS .top.tight).
// Measured without .tight first; watched only for width changes of the header and of what .tight does not touch.
function fitTop() {
  const top = $('.top'), act = $('.actions'), pw = $('#powerBtn'), sb = $('#setBtn');
  if (!top || !act || !pw) return;
  const steps = ['tight', 'tighter', 'nohelp', 'nojam']; // 1) Nastavenia as its gear, smaller gaps 2) shorter meters 3) Pomocník as its icon 4) Jam as its icon
  top.classList.remove(...steps, 'wrapped');
  const under = () => act.offsetTop > pw.offsetTop + pw.offsetHeight / 2, wraps = under();
  for (const c of steps) { if (!under()) break; top.classList.add(c); }
  // still on a second row: that row has room, so the words come back
  if (under()) { top.classList.remove('nohelp', 'nojam'); top.classList.add('wrapped'); }
  if (sb) { if (wraps) sb.title = sb.textContent.trim(); else sb.removeAttribute('title'); }
}
function fitTopSetup() {
  fitTop();
  if (typeof ResizeObserver !== 'function') return;
  let w = -1, raf = 0;
  const ro = new ResizeObserver((ents) => {
    const tw = Math.round($('.top').clientWidth);
    if (ents.every((e) => e.target.classList.contains('top')) && tw === w) return; // only the height changed (our own toggle)
    w = tw;
    cancelAnimationFrame(raf); raf = requestAnimationFrame(fitTop);
  });
  ['.top', '.brand', '#views', '#powerBtn', '#recBtn'].forEach((s) => { const e = $(s); if (e) ro.observe(e); });
}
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
  restoreNam();
  buildUI();
  fitTopSetup();
  setupPresets();
  setupScenes();
  midiSetup();
  slSetup(); tunSetup();
  brSetup();
  setupHelper();
  fbSetup();
  trnSetup();
  jamSetup();
  stmSetup();
  requestIR(true);
  $('#powerBtn').addEventListener('click', () => (running || Live.retrying ? powerOff() : powerOn()));
  if (LIVE) {
    document.body.classList.add('live');
    $('#apiWrap').style.display = ''; $('#bufWrap').style.display = '';
    $('.brand small').innerHTML = tr('gitarový zosilňovač a efekty') + ' • <b class="livetag">LIVE</b>';
    const restart = () => { if (running) livePowerOn(); };
    $('#apiSel').addEventListener('change', (e) => { state.io.liveApi = e.target.value; changed(false); fillLiveDevSel(); restart(); });
    $('#inSel').addEventListener('change', (e) => { state.io.liveIn = e.target.value; rememberDevNames(); changed(false); restart(); });
    $('#outSel').addEventListener('change', (e) => { state.io.liveOut = e.target.value; rememberDevNames(); changed(false); outHint(); restart(); });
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
  setupUpdates();
  plSetup();
  capSetup();
  setupVst();
  $('#tunerBtn').addEventListener('click', () => {
    tunerOn = !tunerOn; $('#tuner').hidden = !tunerOn; $('#tunerBtn').classList.toggle('on', tunerOn);
    if (tunerOn) startTuner(); else stopTuner();
    tunKick(); sendParams();
  });
  $('#tMute').addEventListener('change', sendParams);
  if (!LIVE && navigator.mediaDevices && navigator.mediaDevices.addEventListener) navigator.mediaDevices.addEventListener('devicechange', () => { if (running) refreshDevices(); });
  setInterval(updateLatency, 2000);
  requestAnimationFrame(meterLoop);
}
init();

// hooks for automated tests (harmless in normal use)
//@STUDIO@
window.Vitrium = {
  outIsScreen, outHint, // the monitor / HDMI output warning (tests)
  lang: () => I18N.lang, liveConnected: () => Live.connected,
  DEFAULT, FACTORY, PRESET_KEYS, AMP_LIST, factoryState, workletParams, mergeDeep, clone, yin, loadWorklet,
  workletSource: () => $('#worklet-src').textContent,
  getState: () => state, isRunning: () => running, meters: () => ({ ...mtr }),
  capture: () => ({ busy: CAP.busy, json: CAP.json, msg: $('#capMsg').textContent, level: $('#capLevelMsg').textContent }), captureTest: (o) => { CAP.test = o; CAP.sig = null; CAP.loaded = false; },
  player: () => ({ ...PLY, now: plNow(), L: undefined, R: undefined, D: undefined, peaks: undefined }), playerNode: () => PLY.node, playerSeek: (sec) => { plSeek(sec * PLY.rate); plChordShow(); },
  buildIR: (cab, fs) => CabSim.build(cab, fs), cabActive: () => (nodes ? nodes.cabActive : null), irLoads: () => irLoads,
  selectPreset, setActiveMic: (m) => { activeMic = m; refreshAll(); drawCab(); },
  looper: (act) => loopSend(act), looperInfo: () => ({ ...loopInfo }), recInfo: () => ({ on: Rec.on, seconds: Rec.seconds, last: Rec.last, dir: Rec.dir }), tr: (s, v) => tr(s, v),
  inputAuto: () => ({ cal: inCal(), stats: inputStats(), gateBase, gateUser, micTarget }), inputAutoTick: () => { inAutoT = 0; return inputAutoTick(); },
  captureOutput, toneMatch: () => ({ ref: !!TMS.ref, mine: !!TMS.mine, result: TMS.result }),
  toneMatchMine: (x, fs) => { TMS.mine = ToneMatch.averageSpectrum(Float32Array.from(x), fs); TMS.mineEq = state.eq.on ? state.eq.bands.slice() : [0, 0, 0, 0, 0, 0, 0]; tmUpdate(); },
  isLive: () => LIVE, isApp: () => LIVE_APP, liveInfo: () => Live.info, liveStats: () => Live.stats,
  sceneGo, scenes: () => clone(state.scenes), presetParams: () => presetParams(state),
  jam: () => ({ part: JAM.part, secs: jamSecs(), now: plNow(), bar: JAM.last ? JAM.last.bar * JAM.last.rate : 0 }),
  jamBank: () => jamBankGet(plRate()).then((b) => (b ? { n: Object.keys(b.idx).length, len: b.data.length, kick: b.idx.kick14_1 } : null)), // recorded Jam instruments (tests)
  midiIn: (...bytes) => midiMsg(bytes), midiCfg: () => clone(Midi.cfg), midiVol: () => Midi.vol, midiLearn, midiTargets: () => [...MIDI_T.keys()],
};
})();
