// ===================== Vitrium Studio – the dock under the timeline =====================
// Tabs: Klip (the selected clip: audio settings and takes, the drum step grid, the piano roll), Stopa (the
// track's sound: instrument, kit, microphone, effects, autotune), Knižnica (drum patterns by genre and sound
// effects) and Mix (master, reverb, delay, metronome, export).
// Spliced into app.js before studio.js (build.py); uses Studio, stCmd, stMsg… from studio.js at run time only.
const Dock = {
  tab: 'clip', sig: '', ctls: [], und: {}, libTab: 'drums', genre: 'Rock', pv: '', pvT: 0, open: true,
  grid: null, prCv: null, padEls: [], keyEls: null, mm: null, mDisp: [0, 0],
  pr: { id: 0, top: 79, snapI: 2, len: 0.5, vel: 0.8, sel: new Set(), notes: [], drag: null, zx: 1, sx: 0, held: null },
};
const DK_LANES = ['Kopák', 'Virbel', 'Tlesk', 'Hi-hat zatvorený', 'Hi-hat otvorený', 'Tom 1', 'Tom 2', 'Kotol', 'Crash', 'Ride'];
const DK_PAD_SHORT = { 'Hi-hat zatvorený': 'HH', 'Hi-hat otvorený': 'HH otv.' }; // what fits on a small pad
const DK_LANE_KEY = { K: 0, S: 1, C: 2, H: 3, O: 4, T1: 5, T2: 6, T3: 7, X: 8, R: 9 };
const DK_KITS = [['rock', 'Rock', 'plný, prirodzený zvuk'], ['metal', 'Metal', 'tvrdý kopák, ostrý virbel'], ['funk', 'Funk', 'suchý a tesný'], ['jazz', 'Jazz', 'mäkký, s ride činelom'], ['electro', 'Electro', 'bicí automat, syntetické zvuky']];
const DK_INST = [['piano', 'Klavír', 'pianíno'], ['epiano', 'Elektrické piano', 'mäkké, zvonivé'], ['organ', 'Organ', 'jazzový, s perkusiou'], ['rockorgan', 'Rockový organ', 'plný, drsný'],
  ['lead', 'Syntezátor – lead', 'sólová linka'], ['synbass', 'Syntezátorová basa', 'hlboká a úderná'], ['pad', 'Pad', 'plochy a akordy'], ['strings', 'Sláčiky', 'sekcia'],
  ['bells', 'Zvonkohra', 'kovový, zvonivý tón'], ['guitar', 'Akustická gitara', 'nylonové struny'], ['eguitar', 'Elektrická gitara', 'čistý snímač'],
  ['bass', 'Basgitara', 'prstami, nahratá'], ['brass', 'Trúbka', 'dlhé tóny'], ['stabs', 'Dychová sekcia', 'krátke údery (funk)'], ['sax', 'Tenor saxofón', 'blues, funk, soul']];
const DK_FX = [['crash', 'Činel', 'úder na začiatok časti'], ['revcrash', 'Reverzný činel', 'nábeh 1 takt – končí na kurzore'], ['whooshup', 'Whoosh hore', 'prechod nahor'], ['whooshdown', 'Whoosh dole', 'prechod nadol'],
  ['riser', 'Riser (2 takty)', 'stúpanie – vrchol na kurzore'], ['downlifter', 'Downlifter', 'klesanie po vrchole (1 takt)'], ['impact', 'Úder (impact)', 'mohutný úder'], ['subdrop', 'Sub drop', 'hlboký pád basov'],
  ['snareroll', 'Vírenie (2 takty)', 'zrýchľujúci virbel – končí na kurzore'], ['laser', 'Laser', 'syntetický „pew“'], ['chime', 'Zvončeky', 'jemné stúpajúce cinknutie'], ['gong', 'Gong', 'dlhý kovový dozvuk']];
const DK_ENV = { // tiny pictures of how each effect sounds (48 x 24)
  crash: '<path d="M2 22V4c6 0 12 12 44 17v1z"/>', revcrash: '<path d="M2 22v-1C34 16 40 4 46 4v18z"/>',
  whooshup: '<path d="M2 22C16 22 24 3 33 3c6 0 9 19 13 19z"/>', whooshdown: '<path d="M2 22C6 22 9 3 15 3c9 0 17 19 31 19z"/>',
  riser: '<path d="M2 22 46 3v19z"/>', downlifter: '<path d="M2 3 46 22H2z"/>', impact: '<path d="M2 22V2c2 0 4 17 44 19v1z"/>',
  subdrop: '<path class="ln" d="M2 12C4 3 6 3 8 12s4 9 7 0 5-9 9 0 7 9 11 0 7-7 9 0"/>',
  snareroll: '<path class="ln" d="M4 20v-3M10 20v-4M15 20v-5M19 20v-6M23 20v-8M26 20v-9M29 20v-11M31.5 20V7M34 20V6M36.5 20V5M39 20V4M41.5 20V3M44 20V2"/>',
  laser: '<path class="ln" d="M2 4l6 16 5-14 5 12 5-10 5 9 5-7 5 6 4-4"/>',
  chime: '<circle cx="8" cy="8" r="2.4"/><circle cx="17" cy="14" r="2"/><circle cx="26" cy="7" r="2.2"/><circle cx="34" cy="15" r="1.6"/><circle cx="41" cy="10" r="1.4"/>',
  gong: '<path class="ln" d="M2 12C5 0 8 24 11 12s6-9 9 0 6 6 9 0 6-4 9 0 5 3 8 0"/>',
};
const DK_GENRES = ['Rock', 'Metal', 'Punk', 'Funk', 'Pop', 'Disco', 'Blues', 'Reggae', 'Hip-hop', 'Jazz', 'Iné'];
// drum patterns: one string per drum (K kick, S snare, C clap, H closed / O open hi-hat, T1 T2 T3 toms, X crash, R ride);
// x = hit, X = accent, g = soft (ghost) note. d = steps per beat (4 = sixteenths, 3 = triplets), b = beats, sw = swing %
const DK_PATTERNS = [
  { g: 'Rock', n: 'Základný rytmus', K: 'x.......x.x.....', S: '....x.......x...', H: 'x.x.x.x.x.x.x.x.' },
  { g: 'Rock', n: 'Refrén s ride činelom', X: 'x...............', K: 'x.....x.x.x.....', S: '....X.......X...', R: 'x.x.x.x.x.x.x.x.' },
  { g: 'Rock', n: 'Prechod cez tomy', fill: 1, K: 'x.......x.......', S: '....x.........XX', H: 'x.x.x.x.........', T1: '........xx......', T2: '..........xx....', T3: '............xx..' },
  { g: 'Metal', n: 'Dvojkopák', K: 'xxxxxxxxxxxxxxxx', S: '....X.......X...', X: 'x...............', R: '....x...x...x...' },
  { g: 'Metal', n: 'Blast beat', K: 'x.x.x.x.x.x.x.x.', S: '.x.x.x.x.x.x.x.x', X: 'x.x.x.x.x.x.x.x.' },
  { g: 'Metal', n: 'Galop', K: 'x.xxx.xxx.xxx.xx', S: '....X.......X...', R: 'x...x...x...x...' },
  { g: 'Metal', n: 'Half-time riff', K: 'x.xx..x.x.xx..x.', S: '........X.......', X: 'x...x...x...x...' },
  { g: 'Punk', n: 'Priamy beat', K: 'x.......x.x.....', S: '....x.......x...', O: 'x.x.x.x.x.x.x.x.' },
  { g: 'Punk', n: 'Polka (skate punk)', K: 'x...x...x...x...', S: '..x...x...x...x.', X: 'x...x...x...x...' },
  { g: 'Funk', n: 'Synkopy s ghost notami', K: 'x.x....x..x.....', S: '....x..g.g..x..g', H: 'xgxgxgxgxgxgxgxg' },
  { g: 'Funk', n: 'Otvorený hi-hat', K: 'x.....x.x.....x.', S: '....x.......x...', H: 'x.x.x.x.x.x.x...', O: '..............x.' },
  { g: 'Pop', n: 'Základný rytmus', K: 'x.....x.x.......', S: '....x.......x...', C: '....x.......x...', H: 'x.x.x.x.x.x.x.x.' },
  { g: 'Pop', n: 'Four on the floor', K: 'x...x...x...x...', C: '....x.......x...', H: 'x...x...x...x...', O: '..x...x...x...x.' },
  { g: 'Pop', n: 'Balada (polovičné tempo)', K: 'x.........x.....', S: '........x.......', H: 'x.x.x.x.x.x.x.x.' },
  { g: 'Disco', n: 'Disco', K: 'x...x...x...x...', S: '....x.......x...', H: 'xx.xxx.xxx.xxx.x', O: '..x...x...x...x.' },
  { g: 'Disco', n: 'Disco s tlieskaním', K: 'x...x...x...x...', C: '....x.......x...', H: 'xxxxxxxxxxxxxxxx' },
  { g: 'Blues', n: 'Shuffle', d: 3, K: 'x.....x.....', S: '...x.....x..', H: 'x.xx.xx.xx.x' },
  { g: 'Blues', n: 'Pomalý blues (12/8)', d: 3, K: 'x.....x.....', S: '...x.....x..', H: 'xxxxxxxxxxxx' },
  { g: 'Reggae', n: 'One drop', sw: 35, K: '........x.......', S: '........g.......', H: 'x.x.x.x.x.x.x.x.' },
  { g: 'Reggae', n: 'Steppers', K: 'x...x...x...x...', S: '........x.......', H: '..x...x...x...x.' },
  { g: 'Hip-hop', n: 'Boom bap', sw: 30, K: 'x......x..x.....', S: '....x.......x...', H: 'x.x.x.x.x.x.x.x.' },
  { g: 'Hip-hop', n: 'Trap', d: 8, K: 'x.................x.....x.......', C: '................x...............', H: 'x...x...x...x...x...x...x.x.x.xx' },
  { g: 'Jazz', n: 'Swing (ride)', d: 3, R: 'x..x.xx..x.x', H: '...x.....x..', K: 'g..g..g..g..' },
  { g: 'Jazz', n: 'Bossa nova', K: 'x..xx..xx..xx..xx..xx..xx..xx..x', S: 'g..g..g...g..g....g..g...g..g...', H: 'g.g.g.g.g.g.g.g.g.g.g.g.g.g.g.g.' },
  { g: 'Iné', n: 'Valčík (3/4)', b: 3, K: 'x...........', S: '....x...x...', H: 'x...x...x...' },
  { g: 'Iné', n: 'Balada (6/8)', b: 6, d: 2, K: 'x.......x...', S: '......x.....', H: 'x.x.x.x.x.x.' },
  { g: 'Iné', n: 'Prechod – virbel', fill: 1, K: 'x...............', S: '........xxxxXXXX', H: 'x.x.x.x.........' },
  { g: 'Iné', n: 'Zastavenie (stop)', fill: 1, K: 'x.....x.........', X: 'x.....x.........' },
];
const DK_VOICE = [ // starting points for vocals (generic mixing settings)
  ['Čistý', { eq: { on: true, hp: 90, lo: 0, mid: 0, mf: 1500, hi: 1.5 }, comp: { on: true, amt: 0.35 }, chorus: { on: false }, tune: { on: false }, rev: 0.12, dly: 0 }],
  ['Pop', { eq: { on: true, hp: 100, lo: -1, mid: -2, mf: 400, hi: 3 }, comp: { on: true, amt: 0.55 }, chorus: { on: false }, tune: { on: true, speed: 0.35, amt: 0.8 }, rev: 0.2, dly: 0.12 }],
  ['Rock', { eq: { on: true, hp: 110, lo: 0, mid: 2.5, mf: 2000, hi: 2 }, comp: { on: true, amt: 0.65 }, chorus: { on: false }, tune: { on: false }, rev: 0.15, dly: 0.16 }],
  ['Rádio', { eq: { on: true, hp: 380, lo: -12, mid: 6, mf: 1800, hi: -12 }, comp: { on: true, amt: 0.7 }, chorus: { on: false }, tune: { on: false }, rev: 0.04, dly: 0 }],
  ['Robot', { eq: { on: true, hp: 90, lo: 0, mid: 0, mf: 1500, hi: 2 }, comp: { on: true, amt: 0.5 }, chorus: { on: true, amt: 0.35 }, tune: { on: true, speed: 0, amt: 1 }, rev: 0.14, dly: 0.1 }],
];
const DK_KEYNAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const DK_SCALES = [['major', 'Dur'], ['minor', 'Mol'], ['pentatonic', 'Pentatonika'], ['blues', 'Blues'], ['chromatic', 'Všetky tóny (chromaticky)']];
const PR_SNAPS = [[1, '1/4'], [0.5, '1/8'], [0.25, '1/16'], [1 / 3, '1/8 triola'], [0.125, '1/32']];
const DK_DLY = [['1/4', '1/4'], ['1/8', '1/8'], ['1/8d', '1/8 s bodkou'], ['1/16', '1/16'], ['1/4t', '1/4 triola'], ['1/2', '1/2']];

// ---------------- building blocks ----------------
function dkEl(tag, cls, html) { const e = document.createElement(tag); if (cls) e.className = cls; if (html !== undefined) e.innerHTML = html; return e; }
function dkBtn(label, act, cls, title) {
  const b = dkEl('button', 'small-btn' + (cls ? ' ' + cls : ''), label);
  b.type = 'button'; b.onclick = act;
  if (title) b.title = title;
  return b;
}
function dkSec(title, ...kids) {
  const s = dkEl('section', 'dk-sec');
  if (title) s.append(dkEl('h4', '', stEsc(title)));
  s.append(...kids.filter(Boolean));
  return s;
}
function dkNote(text) { return dkEl('p', 'dk-note', text); }
function dkRange(o) { // { label, min, max, step, def, get, set(v, phase 'start'|'drag'|'end'), fmt, title, max2() }
  const w = dkEl('label', 'dk-range');
  w.innerHTML = `<span class="dk-l">${stEsc(o.label)}</span><input type="range" min="${o.min}" max="${o.max}" step="${o.step || 1}"><output></output>`;
  if (o.title) w.title = o.title;
  const inp = w.querySelector('input'), out = w.querySelector('output');
  let busy = false;
  const fmt = () => { out.textContent = o.fmt ? o.fmt(+inp.value) : inp.value; };
  inp.addEventListener('input', () => { fmt(); o.set(+inp.value, busy ? 'drag' : 'start'); busy = true; });
  inp.addEventListener('change', () => { busy = false; o.set(+inp.value, 'end'); });
  inp.addEventListener('dblclick', () => { if (o.def === undefined) return; inp.value = o.def; fmt(); o.set(+inp.value, 'start'); o.set(+inp.value, 'end'); });
  w.upd = () => { if (o.max2) inp.max = o.max2(); if (!busy) inp.value = o.get(); fmt(); };
  Dock.ctls.push(w);
  return w;
}
function dkSelect(o) { // { label, opts: [[value, text]] or [[group, [[value, text]]]], get, set }
  const w = dkEl('label', 'dk-sel');
  w.innerHTML = `<span class="dk-l">${stEsc(o.label)}</span><select></select>`;
  const s = w.querySelector('select');
  for (const [v, t] of o.opts) {
    if (Array.isArray(t)) { const g = document.createElement('optgroup'); g.label = v; for (const [v2, t2] of t) g.append(new Option(t2, v2)); s.append(g); }
    else s.append(new Option(t, v));
  }
  if (o.placeholder) { s.prepend(new Option(o.placeholder, '')); }
  s.onchange = () => { if (s.value !== '') o.set(s.value); if (o.placeholder) s.value = ''; };
  w.upd = () => { if (!o.placeholder && document.activeElement !== s) s.value = String(o.get()); };
  Dock.ctls.push(w);
  return w;
}
function dkSwitch(o) { // an on/off switch in a card header
  const b = dkEl('button', 'dk-sw', '<i></i>');
  b.type = 'button'; b.setAttribute('role', 'switch'); b.title = o.title || tr('Zapnúť / vypnúť');
  b.onclick = () => o.set(!o.get());
  b.upd = () => { const on = !!o.get(); b.classList.toggle('on', on); b.setAttribute('aria-checked', String(on)); const c = b.closest('.dk-card'); if (c) c.classList.toggle('off', !on); };
  Dock.ctls.push(b);
  return b;
}
function dkCard(title, sw, ...kids) {
  const c = dkEl('div', 'dk-card');
  const h = dkEl('div', 'dk-card-h', `<b>${stEsc(title)}</b>`);
  if (sw) h.append(dkSwitch(sw));
  c.append(h, ...kids.filter(Boolean));
  return c;
}
function dkSeg(items, get, set, cls) { // a row of choice buttons
  const w = dkEl('div', 'seg dk-seg' + (cls ? ' ' + cls : ''));
  for (const [v, label, title] of items) {
    const b = dkEl('button', '', stEsc(label)); b.type = 'button'; b.dataset.v = v;
    if (title) b.title = title;
    b.onclick = () => set(v);
    w.append(b);
  }
  w.upd = () => { const cur = String(get()); for (const b of w.children) b.classList.toggle('sel', b.dataset.v === cur); };
  Dock.ctls.push(w);
  return w;
}
// changes while a control is dragged go "quiet" (no state back, no undo step); the first and the last one count
function dkSend(key, op, body, phase) {
  const q = 'dk-' + key;
  if (phase === 'once') { liveSend(q, () => stCmd(op, body)); return; }
  if (phase === 'start') Dock.und[key] = true;
  liveSend(q, () => {
    const und = !!Dock.und[key];
    Dock.und[key] = false;
    const m = { ...body, noUndo: !und };
    return phase === 'end' ? stCmd(op, m) : livePost('/api/studio', { op, ...m, quiet: true });
  });
}
function dkFx(id, part, key, v, ph) {
  const t = stTrack(id);
  if (!t) return;
  if (part) t.fx[part][key] = v; else t.fx[key] = v;
  dkSend('fx' + id + (part || '') + key, 'track-set', { id, fx: part ? { [part]: { [key]: v } } : { [key]: v } }, ph);
}
const dkPct = (v) => Math.round(v) + ' %';
const dkHz = (v) => (v >= 1000 ? (Math.round(v / 100) / 10).toString() + ' kHz' : Math.round(v) + ' Hz');
const dkDbS = (v) => (v > 0 ? '+' : '') + (Math.round(v * 10) / 10).toString().replace('-', '−') + ' dB';
function dkHit(lane, vel) { const t = stTrack(Studio.selTrack); const d = t && t.kind === 'drums' ? t : Studio.st.proj.tracks.find((x) => x.kind === 'drums'); if (d) { stLive(d.id, 'hit', lane, vel); dkPadFlash(lane); } }

// ---------------- the dock itself ----------------
function dkInit() {
  for (const b of document.querySelectorAll('#stDock .st-dtabs button[data-d]')) b.onclick = () => { Dock.tab = b.dataset.d; if (!Dock.open) dkOpenSet(true); dkRender(); };
  $('#stDockToggle').onclick = () => dkOpenSet(!Dock.open);
  try { Dock.open = localStorage.getItem('vitrium.dock') !== '0'; } catch (e) { /* ignore */ }
  dkOpenSet(Dock.open);
  new ResizeObserver(() => { if (Dock.prCv) prResize(); }).observe($('#stDBody'));
  document.addEventListener('pointerup', () => { if (Dock.grid && Dock.grid.paint) dgPaintEnd(); });
}
function dkOpenSet(on) {
  Dock.open = on;
  $('#stDock').classList.toggle('closed', !on);
  $('#stDockToggle').setAttribute('aria-expanded', String(on));
  $('#stDockToggle').title = tr(on ? 'Skryť panel' : 'Ukázať panel');
  try { localStorage.setItem('vitrium.dock', on ? '1' : '0'); } catch (e) { /* ignore */ }
  if (on) dkRender(true);
}
function dkSig() {
  const P = Studio.st.proj;
  if (Dock.tab === 'clip') {
    const k = stClipById(Studio.sel), t = stTrack(Studio.selTrack);
    if (k && k.type === 'drums') return `clip:${k.id}:drums:${k.pat.steps}:${k.pat.div}:${P.beats}`;
    return k ? `clip:${k.id}:${k.type}:${k.takes ? k.takes.length : 0}` : `clip:none:${t ? t.id + t.kind : ''}:${P.clips.length ? 1 : 0}`;
  }
  if (Dock.tab === 'track') { const t = stTrack(Studio.selTrack); return 'track:' + (t ? t.id + ':' + t.kind : 'none'); }
  if (Dock.tab === 'lib') return `lib:${Dock.libTab}:${Dock.genre}:${stClipById(Studio.sel) && stClipById(Studio.sel).type === 'drums' ? 1 : 0}`;
  return 'mix';
}
function dkRender(force) {
  if (!Studio.st) return;
  for (const b of document.querySelectorAll('#stDock .st-dtabs button[data-d]')) { const on = b.dataset.d === Dock.tab; b.classList.toggle('sel', on); b.setAttribute('aria-selected', String(on)); }
  $('#stDTitle').textContent = dkTitle();
  if (!Dock.open) return;
  const body = $('#stDBody'), sig = dkSig();
  if (force || sig !== Dock.sig) {
    Dock.sig = sig; Dock.ctls = []; Dock.prCv = null; Dock.grid = null; Dock.padEls = []; Dock.keyEls = null; Dock.mm = null;
    body.innerHTML = '';
    const el = Dock.tab === 'clip' ? dkClipPanel() : Dock.tab === 'track' ? dkTrackPanel() : Dock.tab === 'lib' ? dkLibPanel() : dkMixPanel();
    body.append(el);
    body.scrollTop = 0;
  }
  dkUpdate();
}
const dkSameKind = (t) => t.name.startsWith(tr((ST_KIND[t.kind] || ST_KIND.audio).n)); // "Drums 2" needs no "· Drums"
function dkTitle() {
  if (Dock.tab === 'clip') { const k = stClipById(Studio.sel); const t = k && stTrack(k.track); return k ? `${k.name || ''} · ${t ? t.name : ''}` : ''; }
  if (Dock.tab === 'track') { const t = stTrack(Studio.selTrack); return t ? (dkSameKind(t) ? t.name : `${t.name} · ${tr((ST_KIND[t.kind] || ST_KIND.audio).n)}`) : ''; }
  return '';
}
function dkUpdate() {
  for (const c of Dock.ctls) if (c.upd) c.upd();
  if (Dock.grid) dgUpdate();
  if (Dock.prCv) prSync();
  dkKeysLit();
}
function dkTick() { // ~60x per second while playing: the step and the note under the playhead
  if (Dock.grid) dgNow();
  if (Dock.prCv) prDraw();
}
function dkMeters(m) {
  if (!Dock.mm) return;
  for (let i = 0; i < 2; i++) {
    Dock.mDisp[i] = Math.max(m[i] || 0, Dock.mDisp[i] * 0.55);
    Dock.mm[i].style.transform = `scaleX(${(1 - stMeterPos(Dock.mDisp[i])).toFixed(3)})`;
  }
  const pk = Math.max(m[0] || 0, m[1] || 0);
  if (Dock.mmPk) { if (pk >= 0.94) { Dock.mmPk.classList.add('hot'); clearTimeout(Dock.mmT); Dock.mmT = setTimeout(() => Dock.mmPk.classList.remove('hot'), 1500); } }
}
function dkOpen(tab, lib) { Dock.tab = tab; if (lib) Dock.libTab = lib; if (!Dock.open) dkOpenSet(true); dkRender(); }

// ---------------- tab "Klip" ----------------
function dkClipPanel() {
  const k = stClipById(Studio.sel);
  if (!k) return dkEmptyClip();
  const t = stTrack(k.track);
  if (k.type === 'drums') return dgPanel(k, t);
  if (k.type === 'notes') return prPanel(k, t);
  return dkAudioClip(k, t);
}
function dkEmptyClip() {
  const P = Studio.st.proj, t = stTrack(Studio.selTrack), kind = t ? t.kind : 'guitar';
  const box = dkEl('div', 'dk-empty');
  let title = '', text = '', acts = [];
  if (kind === 'drums') {
    title = tr('Bicie'); text = tr('Vyber hotový rytmus podľa žánru v Knižnici, alebo vytvor prázdny a naklikaj si údery v mriežke.');
    acts = [[tr('Knižnica rytmov'), () => dkOpen('lib', 'drums'), 'on'], [tr('+ Prázdny rytmus'), () => stNewClip(t)]];
  } else if (kind === 'keys') {
    title = tr('Klávesy'); text = tr('Vytvor klip a kresli noty myšou, alebo nahrávaj: zapni Klávesnicu (Ctrl+K) či pripoj MIDI klávesy, klikni ● a R.');
    acts = [[tr('+ Prázdne noty'), () => stNewClip(t), 'on'], [tr('Hrať na klávesnici PC'), () => stTypingSet(true)]];
  } else if (kind === 'fx') {
    title = tr('Efekty'); text = tr('Činel na začiatok refrénu, riser pred drop, whoosh na prechod. Vyber v knižnici a vlož na miesto prehrávania, alebo ho pretiahni myšou.');
    acts = [[tr('Knižnica efektov'), () => dkOpen('lib', 'fx'), 'on']];
  } else if (kind === 'voice') {
    title = tr('Hlas'); text = tr('Zapoj mikrofón, klikni ● pri stope a stlač R. Počas nahrávania sa počuješ aj s efektmi; autotune a efekty hlasu sú v karte Stopa.');
    acts = [[tr('Efekty hlasu a autotune'), () => dkOpen('track'), 'on']];
  } else {
    title = P.clips.length ? tr('Nič nie je vybrané') : tr('Prvá nahrávka');
    text = tr('Klikni ● pri stope a stlač R (alebo veľké červené tlačidlo) – zaznie odpočítanie a nahrá sa to, čo hrá zosilňovač. Klip potom vyberieš kliknutím a tu ho upravíš.');
    acts = [[tr('Pridať zvukový súbor'), () => $('#stImport').click()], [tr('Zvuk stopy'), () => dkOpen('track')]];
  }
  const col = t ? Studio.colors.get(t.id) : ST_KIND.guitar.c;
  box.innerHTML = `<span class="dk-bigicon" style="--tc:${col}">${stIcon(kind)}</span><div class="dk-empty-t"><h4>${stEsc(title)}</h4><p>${stEsc(text)}</p><div class="dk-row"></div></div>`;
  const row = box.querySelector('.dk-row');
  for (const [label, act, cls] of acts) row.append(dkBtn(stEsc(label), act, cls));
  return box;
}
function dkAudioClip(k, t) {
  const id = k.id, cur = () => stClipById(id) || k;
  const wrap = dkEl('div', 'dk-cols');
  const name = dkEl('input', 'dk-name');
  name.maxLength = 40; name.spellcheck = false; name.setAttribute('aria-label', tr('Názov klipu'));
  name.onchange = () => stCmd('clip-set', { id, name: name.value.trim() || cur().name });
  name.onkeydown = (e) => { if (e.key === 'Enter' || e.key === 'Escape') name.blur(); };
  name.upd = () => { if (document.activeElement !== name) name.value = cur().name || ''; };
  Dock.ctls.push(name);
  const total = () => (cur().loop || cur().len);
  const reps = dkSeg([['1', '1×'], ['2', '2×'], ['4', '4×'], ['8', '8×']], () => { const c = cur(); return c.loop ? String(Math.round(c.loop / c.len * 100) / 100) : '1'; },
    (v) => stCmd('clip-set', { id, loop: v === '1' ? 0 : +v * cur().len }), 'dk-reps');
  const rev = dkBtn(tr('Otočiť (odzadu)'), () => stCmd('clip-set', { id, rev: !cur().rev }), 'dk-tg', tr('Prehrá klip odzadu – typický „reverse“ efekt'));
  rev.upd = () => stToggle(rev, cur().rev); Dock.ctls.push(rev);
  const left = dkSec(tr('Klip'),
    dkEl('div', 'dk-row dk-namerow', ''),
    dkRange({ label: tr('Hlasitosť'), min: -30, max: 12, step: 0.5, def: 0, get: () => cur().gain || 0, fmt: dkDbS, set: (v, ph) => { cur().gain = v; dkSend('cg' + id, 'clip-set', { id, gain: v }, ph); stDraw(); } }),
    dkRange({ label: tr('Nábeh (fade-in)'), min: 0, max: 4000, step: 10, def: 0, max2: () => Math.round(Math.min(20, total()) * 1000), get: () => Math.round((cur().fadeIn || 0) * 1000), fmt: (v) => (v ? v + ' ms' : tr('bez')), set: (v, ph) => { cur().fadeIn = v / 1000; dkSend('cfi' + id, 'clip-set', { id, fadeIn: v / 1000 }, ph); stDraw(); } }),
    dkRange({ label: tr('Doznenie (fade-out)'), min: 0, max: 4000, step: 10, def: 0, max2: () => Math.round(Math.min(20, total()) * 1000), get: () => Math.round((cur().fadeOut || 0) * 1000), fmt: (v) => (v ? v + ' ms' : tr('bez')), set: (v, ph) => { cur().fadeOut = v / 1000; dkSend('cfo' + id, 'clip-set', { id, fadeOut: v / 1000 }, ph); stDraw(); } }),
    dkEl('div', 'dk-row dk-reprow', `<span class="dk-l">${tr('Opakovať')}</span>`),
  );
  left.querySelector('.dk-namerow').append(name);
  left.querySelector('.dk-reprow').append(reps, rev);
  if (stHasDi(k)) { // a take through the amp: which sound, and a new take with the amp as it is now
    const tone = dkEl('p', 'dk-preset');
    tone.upd = () => { const i = Studio.st.proj.di[cur().file]; tone.innerHTML = i ? `${tr('Nahraté so zvukom')} <b>${stEsc(i.tone || tr('neznámy'))}</b>` : ''; };
    Dock.ctls.push(tone);
    left.append(tone);
  }
  const acts = dkEl('div', 'dk-row dk-acts');
  acts.append(dkBtn(tr('Duplikovať'), () => stDup(id), '', 'Ctrl+D'), dkBtn(tr('Strihnúť na prehrávaní'), () => stSplit(), '', 'S'));
  if (t && (t.kind === 'guitar' || t.kind === 'bass' || t.kind === 'audio')) acts.append(dkBtn(tr('Zapísať do tabu'), () => tbFromClip(id), '', tr('Vitrium vypočuje tóny a urobí z nich tab (najlepšie ide čistý zvuk a jednotlivé tóny)')));
  if (stHasDi(k)) acts.append(dkBtn(tr('Nový take s aktuálnym zvukom'), () => stReamp({ clip: id }), 'dk-reamp-clip', tr('Pustí čistý signál (DI) tohto klipu cez zosilňovač, ako je nastavený teraz – pôvodný take ostane na výber')));
  acts.append(dkBtn(tr('Zmazať'), () => stCmd('clip-del', { id }), 'dk-danger', 'Delete'));
  left.append(acts);
  wrap.append(left, dkTakes(k));
  return wrap;
}
function dkTakes(k) {
  const id = k.id, sec = dkSec(tr('Take-y'));
  if (!k.takes) {
    sec.append(dkNote(tr('Keď to isté miesto nahráš znova, alebo nahrávaš so zapnutou slučkou, každý pokus sa uloží ako take. Tu si potom vyberieš najlepší – nič sa nestratí.')));
    return sec;
  }
  const list = dkEl('div', 'dk-takes');
  sec.append(list, dkNote(tr('▶ = vypočuť take od začiatku klipu. Vybraný take hrá; ostatné zostávajú v projekte, kým ich nezmažeš.')));
  sec.upd = () => {
    const kk = stClipById(id);
    if (!kk || !kk.takes) return;
    const sig = kk.ti + ':' + kk.takes.map((x) => x.file).join('|');
    if (list.dataset.sig === sig) return;
    list.dataset.sig = sig;
    list.innerHTML = '';
    kk.takes.forEach((x, i) => {
      const on = i === kk.ti, row = dkEl('div', 'dk-take' + (on ? ' on' : ''));
      row.innerHTML = `<button class="dk-take-use" type="button" aria-pressed="${on}"><i></i><span>${stEsc(x.name)}</span></button>
        <button class="dk-take-play" type="button" title="${tr('Vypočuť')}" aria-label="${tr('Vypočuť')}">${ST_SVG.play}</button>
        <button class="dk-take-del" type="button" title="${tr(on ? 'Hrajúci take sa nedá zmazať' : 'Zmazať take')}" aria-label="${tr('Zmazať take')}"${on ? ' disabled' : ''}>×</button>`;
      row.querySelector('.dk-take-use').onclick = () => { if (!on) stCmd('clip-take', { id, i }); };
      row.querySelector('.dk-take-play').onclick = async () => {
        if (!running) { stMsg('Najprv zapni zvuk – štúdio hrá cez zvukovku.', true); return; }
        if (i !== stClipById(id).ti) { const r = await stCmd('clip-take', { id, i }); if (!r) return; }
        const c = stClipById(id);
        await stCmd('cursor', { t: c.start });
        if (!Studio.playing) stCmd('play');
      };
      row.querySelector('.dk-take-del').onclick = () => stCmd('take-del', { id, i });
      list.append(row);
    });
  };
  Dock.ctls.push(sec);
  return sec;
}

// ---------------- the drum step grid ----------------
function dgPanel(k, t) {
  const id = k.id, cur = () => stClipById(id) || k, P = Studio.st.proj;
  const wrap = dkEl('div', 'dg-wrap'), main = dkEl('div', 'dg-main'), side = dkEl('div', 'dg-side');
  const grid = dkEl('div', 'dg');
  grid.setAttribute('role', 'grid'); grid.setAttribute('aria-label', tr('Mriežka úderov'));
  main.append(grid, dkNote(tr('Klik = úder, ťahaním kreslíš viac naraz. Shift = dôraz, Ctrl = jemný úder (ghost), pravý klik = zmeniť silu. Klik na názov = vypočuť.')));
  Dock.grid = { el: grid, id, hits: new Map(), cells: [], now: -1, paint: null, col: Studio.colors.get(k.track) || ST_KIND.drums.c };
  dgBuild(cur());
  grid.addEventListener('pointerdown', (e) => {
    const c = e.target.closest('.dg-c');
    if (!c || e.button !== 0) return;
    e.preventDefault();
    const G = Dock.grid, key = +c.dataset.l * 100 + +c.dataset.s, has = G.hits.has(key);
    const vel = e.shiftKey ? 1 : (e.ctrlKey || e.altKey) ? 0.45 : 0.8;
    G.paint = { add: !has || e.shiftKey || e.ctrlKey || e.altKey, vel, changed: false };
    dgPaint(c);
  });
  grid.addEventListener('pointerover', (e) => { if (!Dock.grid || !Dock.grid.paint) return; const c = e.target.closest('.dg-c'); if (c) dgPaint(c); });
  grid.addEventListener('contextmenu', (e) => {
    const c = e.target.closest('.dg-c');
    if (!c) return;
    e.preventDefault();
    const G = Dock.grid, key = +c.dataset.l * 100 + +c.dataset.s, v = G.hits.get(key);
    G.hits.set(key, v === undefined ? 0.8 : v < 0.6 ? 0.8 : v < 0.95 ? 1 : 0.45);
    dgCell(c, G.hits.get(key));
    dkHit(+c.dataset.l, G.hits.get(key));
    dgCommit();
  });
  // side: kit, length, grid, swing, library
  const kit = dkSelect({ label: tr('Súprava'), opts: DK_KITS.map(([v, n]) => [v, tr(n)]), get: () => (stTrack(t.id) || t).kit, set: (v) => stCmd('track-set', { id: t.id, kit: v }) });
  const per = () => P.beats * cur().pat.div;
  const lens = [1, 2, 4].filter((b) => b * per() <= 64 || b === 1).map((b) => [String(b), b === 1 ? tr('1 takt') : tr('{n} takty', { n: b })]);
  const len = dkSelect({ label: tr('Dĺžka vzoru'), opts: lens, get: () => String(Math.max(1, Math.round(cur().pat.steps / per()))), set: (v) => dgSetLen(cur(), +v) });
  const div = dkSelect({ label: tr('Mriežka'), opts: [['2', '1/8'], ['4', '1/16'], ['3', tr('1/8 triola')], ['6', tr('1/16 triola')], ['8', '1/32']], get: () => String(cur().pat.div), set: (v) => dgSetDiv(cur(), +v) });
  const swing = dkRange({ label: tr('Swing'), min: 0, max: 100, step: 1, def: 0, get: () => cur().pat.swing || 0, fmt: dkPct,
    title: tr('Posunie každý druhý úder neskôr – „hojdavý“ pocit (shuffle, hip-hop)'),
    set: (v, ph) => { cur().pat.swing = v; if (ph === 'end') stCmd('clip-set', { id, pat: cur().pat }); stDraw(); } });
  const lib = dkSelect({ label: tr('Rytmus z knižnice'), placeholder: tr('Vybrať a nahradiť…'), opts: DK_GENRES.map((g) => [tr(g), DK_PATTERNS.map((p, i) => [p, i]).filter(([p]) => p.g === g).map(([p, i]) => [String(i), tr(p.n)])]),
    get: () => '', set: (v) => { const p = DK_PATTERNS[+v]; if (p) stCmd('clip-set', { id, pat: dkPat(p), name: dkPatName(p) }); } });
  const btns = dkEl('div', 'dk-row');
  const pv = dkBtn(`${ST_SVG.play}<span>${tr('Vypočuť vzor')}</span>`, () => dkPreviewPat(cur().pat, 'clip' + id), 'dk-pv', tr('Zahrá len tento vzor (2×), bez ostatných stôp'));
  pv.upd = () => { const on = Dock.pv === 'clip' + id; pv.classList.toggle('on', on); pv.querySelector('svg').outerHTML = on ? ST_SVG.stop : ST_SVG.play; };
  Dock.ctls.push(pv);
  btns.append(pv, dkBtn(tr('Vymazať'), () => stCmd('clip-set', { id, pat: { ...cur().pat, hits: [] } }), 'dk-danger'));
  side.append(kit, len, div, swing, lib, btns);
  wrap.append(main, side);
  return wrap;
}
function dgBuild(k) {
  const G = Dock.grid, p = k.pat, steps = p.steps, el = G.el, per = Studio.st.proj.beats * p.div;
  el.innerHTML = '';
  el.style.setProperty('--steps', steps);
  el.style.setProperty('--tc', G.col);
  G.cells = [];
  el.append(dkEl('span', 'dg-corner'));
  for (let s = 0; s < steps; s++) { // step numbers: beat numbers on beats
    const n = dkEl('span', 'dg-n' + (s % per === 0 ? ' bar' : ''), s % p.div === 0 ? String(Math.floor((s % per) / p.div) + 1) : '·');
    el.append(n);
  }
  for (let lane = 0; lane < 10; lane++) {
    const lab = dkEl('button', 'dg-lab', `<span>${stEsc(tr(DK_LANES[lane]))}</span>`);
    lab.type = 'button'; lab.title = tr('Klik = vypočuť');
    lab.onclick = () => dkHit(lane, 0.9);
    el.append(lab);
    const row = [];
    for (let s = 0; s < steps; s++) {
      const c = dkEl('button', 'dg-c');
      c.type = 'button'; c.dataset.l = lane; c.dataset.s = s;
      c.setAttribute('aria-label', `${tr(DK_LANES[lane])} ${s + 1}`);
      if (Math.floor(s / p.div) % 2) c.classList.add('alt');
      if (s % p.div === 0) c.classList.add('b0');
      if (s % per === 0 && s) c.classList.add('bar0');
      el.append(c); row.push(c);
    }
    G.cells.push(row);
  }
  G.steps = steps; G.div = p.div; G.now = -1;
}
function dgCell(c, v) {
  if (v === undefined) { c.classList.remove('on', 'acc', 'gh'); c.style.removeProperty('--v'); c.setAttribute('aria-pressed', 'false'); return; }
  c.classList.add('on'); c.classList.toggle('acc', v >= 0.95); c.classList.toggle('gh', v < 0.6);
  c.style.setProperty('--v', (0.4 + 0.6 * v).toFixed(2)); c.setAttribute('aria-pressed', 'true');
}
function dgUpdate() {
  const G = Dock.grid, k = stClipById(G.id);
  if (!k || !k.pat) return;
  if (G.paint) return;
  if (k.pat.steps !== G.steps || k.pat.div !== G.div) { G.col = Studio.colors.get(k.track) || G.col; dgBuild(k); }
  G.hits = new Map(k.pat.hits.map(([l, s, v]) => [l * 100 + s, v]));
  G.cells.forEach((row, lane) => row.forEach((c, s) => dgCell(c, G.hits.get(lane * 100 + s))));
}
function dgPaint(c) {
  const G = Dock.grid, lane = +c.dataset.l, key = lane * 100 + +c.dataset.s, cur = G.hits.get(key);
  if (G.paint.add) {
    if (cur === G.paint.vel) return;
    G.hits.set(key, G.paint.vel);
    if (cur === undefined) dkHit(lane, G.paint.vel);
  } else {
    if (cur === undefined) return;
    G.hits.delete(key);
  }
  G.paint.changed = true;
  dgCell(c, G.hits.get(key));
}
function dgPaintEnd() {
  const G = Dock.grid, ch = G.paint.changed;
  G.paint = null;
  if (ch) dgCommit();
}
function dgCommit() {
  const G = Dock.grid, k = stClipById(G.id);
  if (!k) return;
  const hits = [...G.hits].map(([key, v]) => [Math.floor(key / 100), key % 100, v]);
  k.pat = { ...k.pat, hits };
  stDraw();
  stCmd('clip-set', { id: k.id, pat: k.pat });
}
function dgNow() { // light the column under the playhead
  const G = Dock.grid, k = stClipById(G.id);
  if (!k || !k.pat) return;
  const P = Studio.st.proj, now = stNow(), beat = 60 / P.bpm, stepSec = beat / k.pat.div, period = k.pat.steps * stepSec;
  let s = -1;
  if (Studio.playing && now >= k.start && now < k.start + (k.loop || k.len)) {
    const ct = ((now - k.start) % k.len) + k.off;
    s = Math.floor((ct % period) / stepSec + 1e-6);
  }
  if (s === G.now) return;
  for (const row of G.cells) { if (G.now >= 0 && row[G.now]) row[G.now].classList.remove('now'); if (s >= 0 && row[s]) row[s].classList.add('now'); }
  G.now = s;
}
function dgSetLen(k, bars) {
  const p = k.pat, P = Studio.st.proj, per = P.beats * p.div, steps = Math.max(4, Math.min(64, bars * per)), hits = [];
  if (steps > p.steps) { for (let s0 = 0; s0 < steps; s0 += p.steps) for (const [l, s, v] of p.hits) if (s0 + s < steps) hits.push([l, s0 + s, v]); } // the new bars start as copies
  else for (const h of p.hits) if (h[1] < steps) hits.push(h);
  const beat = 60 / P.bpm, oldLen = p.steps * beat / p.div, newLen = steps * beat / p.div;
  stCmd('clip-set', { id: k.id, pat: { ...p, steps, hits }, ...(Math.abs(k.len - oldLen) < 1e-3 && !k.loop ? { len: newLen } : {}) });
}
function dgSetDiv(k, div) {
  const p = k.pat, f = div / p.div, steps = Math.max(4, Math.min(64, Math.round(p.steps * f))), seen = new Set(), hits = [];
  for (const [l, s, v] of p.hits) { const s2 = Math.round(s * f); if (s2 >= steps || seen.has(l * 100 + s2)) continue; seen.add(l * 100 + s2); hits.push([l, s2, v]); }
  stCmd('clip-set', { id: k.id, pat: { ...p, steps, div, hits } });
}
function dkPat(p) { // a library entry -> the engine's pattern
  const steps = Math.max(...Object.keys(DK_LANE_KEY).filter((x) => p[x]).map((x) => p[x].length)), hits = [];
  for (const [key, lane] of Object.entries(DK_LANE_KEY)) {
    const s = p[key];
    if (!s) continue;
    for (let i = 0; i < s.length; i++) if (s[i] !== '.') hits.push([lane, i, s[i] === 'X' ? 1 : s[i] === 'g' ? 0.45 : 0.8]);
  }
  return { steps, div: p.d || 4, swing: p.sw || 0, hits };
}
const dkPatName = (p) => `${tr(p.g)} – ${tr(p.n)}`;
function dkPreviewPat(pat, key) {
  if (Dock.pv === key) { dkPreviewStop(); return; }
  if (!running) { stMsg('Najprv zapni zvuk – štúdio hrá cez zvukovku.', true); return; }
  const t = stTrack(Studio.selTrack), d = t && t.kind === 'drums' ? t : Studio.st.proj.tracks.find((x) => x.kind === 'drums');
  stCmd('pat-preview', { pat, kit: d ? d.kit : 'rock' }).then((r) => { if (r) dkPreviewOn(key, (pat.steps * 60 / Studio.st.proj.bpm / pat.div) * (pat.steps * 60 / Studio.st.proj.bpm / pat.div < 3 ? 2 : 1) + 0.6); });
}
function dkPreviewOn(key, sec) {
  Dock.pv = key; dkUpdate();
  clearTimeout(Dock.pvT);
  Dock.pvT = setTimeout(() => { if (Dock.pv === key) { Dock.pv = ''; dkUpdate(); } }, sec * 1000);
}
function dkPreviewStop() { Dock.pv = ''; clearTimeout(Dock.pvT); livePost('/api/studio', { op: 'fx-preview', id: null }).catch(() => {}); dkUpdate(); }

// ---------------- the piano roll ----------------
const PR_KW = 52, PR_RH = 20, PR_ROW = 12;
const prBlack = (n) => [1, 3, 6, 8, 10].includes(((n % 12) + 12) % 12);
function prPanel(k, t) {
  const id = k.id, pr = Dock.pr;
  if (pr.id !== id) { pr.id = id; pr.sel = new Set(); pr.sx = 0; pr.zx = 1; pr.top = prDefaultTop(k); }
  pr.notes = k.notes.map((n) => n.slice());
  const wrap = dkEl('div', 'pr-wrap'), bar = dkEl('div', 'pr-bar');
  const inst = dkSelect({ label: tr('Nástroj'), opts: DK_INST.map(([v, n]) => [v, tr(n)]), get: () => (stTrack(t.id) || t).inst, set: (v) => stCmd('track-set', { id: t.id, inst: v }) });
  const snap = dkSelect({ label: tr('Mriežka'), opts: PR_SNAPS.map(([, n], i) => [String(i), tr(n)]), get: () => String(pr.snapI), set: (v) => { pr.snapI = +v; pr.len = Math.max(PR_SNAPS[pr.snapI][0], Math.min(pr.len, 4)); prDraw(); } });
  const vel = dkRange({ label: tr('Dynamika'), min: 5, max: 100, step: 1, def: 80, title: tr('Sila vybraných nôt (alebo nových, keď nie je nič vybrané)'),
    get: () => { if (!pr.sel.size) return Math.round(pr.vel * 100); let s = 0; for (const i of pr.sel) s += pr.notes[i] ? pr.notes[i][3] : 0; return Math.round(s / pr.sel.size * 100); },
    fmt: dkPct, set: (v, ph) => { if (!pr.sel.size) { pr.vel = v / 100; return; } for (const i of pr.sel) if (pr.notes[i]) pr.notes[i][3] = v / 100; prDraw(); if (ph === 'end') prCommit(); } });
  bar.append(inst, snap, vel,
    dkBtn(tr('Kvantizovať'), () => prQuantize(), '', tr('Zarovná začiatky nôt na mriežku (vybrané, alebo všetky)')),
    dkBtn(tr('Zmazať vybrané'), () => prDelete(), 'dk-danger', 'Delete'),
    dkEl('span', 'dk-hint', tr('klik = nota · ťahaj = posun · okraj = dĺžka · pravý klik = zmazať · koliesko = výška, Ctrl = priblíženie')));
  const box = dkEl('div', 'pr-box'), cv = dkEl('canvas', 'pr-cv');
  cv.tabIndex = 0; cv.setAttribute('aria-label', tr('Piano roll – noty klipu'));
  box.append(cv);
  wrap.append(bar, box);
  Dock.prCv = cv;
  cv.addEventListener('pointerdown', prDown);
  cv.addEventListener('pointermove', prMove);
  cv.addEventListener('pointerup', prUp);
  cv.addEventListener('pointercancel', prUp);
  cv.addEventListener('contextmenu', (e) => { e.preventDefault(); const h = prHit(e); if (h && h.i >= 0) { pr.notes.splice(h.i, 1); pr.sel.clear(); prCommit(); } });
  cv.addEventListener('dblclick', (e) => { const h = prHit(e); if (h && h.i >= 0) { pr.notes.splice(h.i, 1); pr.sel.clear(); prCommit(); } });
  cv.addEventListener('wheel', (e) => {
    e.preventDefault();
    const G = prGeo();
    if (!G) return;
    if (e.ctrlKey) { pr.zx = Math.max(1, Math.min(8, pr.zx * (e.deltaY < 0 ? 1.2 : 1 / 1.2))); }
    else if (e.shiftKey || Math.abs(e.deltaX) > Math.abs(e.deltaY)) { pr.sx = Math.max(0, Math.min(Math.max(0, G.beats - (G.W - PR_KW) / G.ppb), pr.sx + (e.deltaX || e.deltaY) / G.ppb)); }
    else pr.top = Math.max(G.rows - 1, Math.min(127, pr.top + (e.deltaY < 0 ? 2 : -2)));
    prDraw();
  }, { passive: false });
  requestAnimationFrame(prResize);
  return wrap;
}
function prDefaultTop(k) {
  if (!k.notes || !k.notes.length) return 79; // G5 at the top: about C4 in the middle
  let lo = 127, hi = 0;
  for (const n of k.notes) { if (n[2] < lo) lo = n[2]; if (n[2] > hi) hi = n[2]; }
  return Math.min(127, Math.round((lo + hi) / 2) + 9);
}
function prResize() {
  const cv = Dock.prCv;
  if (!cv || !cv.isConnected) return;
  const dpr = window.devicePixelRatio || 1, w = cv.parentElement.clientWidth, h = cv.parentElement.clientHeight;
  if (w < 10 || h < 10) return;
  if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) { cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); cv.style.width = w + 'px'; cv.style.height = h + 'px'; }
  prDraw();
}
function prGeo() {
  const cv = Dock.prCv, k = stClipById(Dock.pr.id);
  if (!cv || !k) return null;
  const dpr = window.devicePixelRatio || 1, P = Studio.st.proj, beat = 60 / P.bpm, W = cv.width / dpr, H = cv.height / dpr;
  const b0 = k.off / beat, beats = k.len / beat, ppb = Math.max(16, (W - PR_KW - 6) / beats) * Dock.pr.zx;
  return { W, H, k, beat, b0, beats, ppb, rows: Math.floor((H - PR_RH) / PR_ROW), bar: P.beats };
}
const prX = (G, b) => PR_KW + (b - G.b0 - Dock.pr.sx) * G.ppb;
const prY = (n) => PR_RH + (Dock.pr.top - n) * PR_ROW;
function prSync() { // new notes from the engine (undo, recording) unless a drag is going on
  const pr = Dock.pr, k = stClipById(pr.id);
  if (!k || pr.drag) { prDraw(); return; }
  const a = JSON.stringify(k.notes);
  if (a !== JSON.stringify(pr.notes)) { pr.notes = k.notes.map((n) => n.slice()); pr.sel = new Set([...pr.sel].filter((i) => i < pr.notes.length)); }
  prDraw();
}
function prDraw() {
  const cv = Dock.prCv;
  if (!cv || !cv.isConnected) return;
  const G = prGeo();
  if (!G) return;
  const g = cv.getContext('2d'), dpr = window.devicePixelRatio || 1, th = stTheme(), pr = Dock.pr, k = G.k, col = Studio.colors.get(k.track) || ST_KIND.keys.c;
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.clearRect(0, 0, G.W, G.H);
  const lit = new Set([...Studio.held.values(), ...Studio.midiNotes.values()].filter((x) => x.track === k.track).map((x) => x.n));
  // rows and the keyboard
  g.font = `600 9.5px ${th.font}`; g.textBaseline = 'middle';
  for (let n = pr.top, y = PR_RH; y < G.H && n >= 0; n--, y += PR_ROW) {
    const black = prBlack(n);
    g.fillStyle = black ? 'rgba(0,0,0,.24)' : 'rgba(255,255,255,.035)'; g.fillRect(PR_KW, y, G.W - PR_KW, PR_ROW);
    g.fillStyle = n % 12 === 0 ? 'rgba(255,255,255,.14)' : 'rgba(255,255,255,.04)'; g.fillRect(PR_KW, y + PR_ROW - 1, G.W - PR_KW, 1);
    g.fillStyle = lit.has(n) ? th.accent : black ? '#24252b' : '#e4e1da';
    g.fillRect(0, y, black ? PR_KW * 0.62 : PR_KW - 2, PR_ROW - 1);
    if (black) { g.fillStyle = lit.has(n) ? th.accent : '#e4e1da'; g.fillRect(PR_KW * 0.62, y, PR_KW * 0.38 - 2, PR_ROW - 1); }
    if (n % 12 === 0) { g.fillStyle = '#2a2a30'; g.fillText('C' + (n / 12 - 1), PR_KW - 22, y + PR_ROW / 2); }
  }
  // grid: snap lines, beats, bars; the ruler on top
  const snapB = PR_SNAPS[pr.snapI][0], end = G.b0 + G.beats;
  g.fillStyle = 'rgba(255,255,255,.05)'; g.fillRect(PR_KW, 0, G.W - PR_KW, PR_RH);
  g.font = `600 10px ${th.font}`;
  if (snapB * G.ppb >= 7) for (let b = Math.ceil(G.b0 / snapB) * snapB; b < end; b += snapB) { const x = Math.round(prX(G, b)); if (x >= PR_KW) { g.fillStyle = 'rgba(255,255,255,.035)'; g.fillRect(x, PR_RH, 1, G.H - PR_RH); } }
  const P = Studio.st.proj, barSec = G.beat * G.bar;
  for (let b = Math.ceil(G.b0 - 1e-9); b < end; b++) {
    const x = Math.round(prX(G, b));
    if (x < PR_KW) continue;
    const abs = k.start + (b - G.b0) * G.beat, isBar = Math.abs(abs / barSec - Math.round(abs / barSec)) < 1e-6;
    g.fillStyle = isBar ? 'rgba(255,255,255,.2)' : 'rgba(255,255,255,.08)'; g.fillRect(x, isBar ? 0 : PR_RH - 6, 1, G.H);
    if (isBar) { g.fillStyle = 'rgba(236,237,245,.72)'; g.fillText(String(Math.round(abs / barSec) + 1), x + 4, PR_RH / 2); }
  }
  // the clip's end
  const xe = prX(G, end);
  if (xe < G.W) { g.fillStyle = 'rgba(0,0,0,.35)'; g.fillRect(xe, PR_RH, G.W - xe, G.H - PR_RH); }
  // notes
  g.save(); g.beginPath(); g.rect(PR_KW, PR_RH, G.W - PR_KW, G.H - PR_RH); g.clip();
  pr.notes.forEach(([b, dur, n, v], i) => {
    const x = prX(G, b), w = Math.max(3, dur * G.ppb - 1), y = prY(n);
    if (x > G.W || x + w < PR_KW || y > G.H || y + PR_ROW < PR_RH) return;
    const sel = pr.sel.has(i);
    g.fillStyle = stA(col, 0.5 + 0.5 * v);
    stRound(g, x + 0.5, y + 1, w, PR_ROW - 2, 2.5); g.fill();
    g.fillStyle = 'rgba(255,255,255,.35)'; g.fillRect(x + 1.5, y + 2, Math.max(1, Math.min(w - 2, 3)), PR_ROW - 4);
    if (sel) { g.strokeStyle = th.text; g.lineWidth = 1.5; stRound(g, x + 0.5, y + 1, w, PR_ROW - 2, 2.5); g.stroke(); }
  });
  g.restore();
  // playhead
  const now = stNow();
  if ((Studio.playing || now > k.start) && now >= k.start && now < k.start + (k.loop || k.len)) {
    const b = G.b0 + ((now - k.start) % k.len) / G.beat, x = Math.round(prX(G, b)) + 0.5;
    if (x >= PR_KW) { g.fillStyle = Studio.rec ? th.led : th.accent; g.fillRect(x - 1, 0, 2, G.H); }
  }
  g.fillStyle = 'rgba(255,255,255,.12)'; g.fillRect(PR_KW - 1, 0, 1, G.H); g.fillRect(0, PR_RH - 1, G.W, 1);
}
function prHit(e) {
  const G = prGeo();
  if (!G) return null;
  const r = Dock.prCv.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
  const b = G.b0 + Dock.pr.sx + (x - PR_KW) / G.ppb, n = Dock.pr.top - Math.floor((y - PR_RH) / PR_ROW);
  let i = -1, edge = false;
  for (let j = Dock.pr.notes.length - 1; j >= 0; j--) {
    const [nb, dur, nn] = Dock.pr.notes[j];
    if (nn !== n) continue;
    const x0 = prX(G, nb), x1 = x0 + Math.max(3, dur * G.ppb - 1);
    if (x >= x0 - 1 && x <= x1 + 1) { i = j; edge = x1 - x <= 5 && dur * G.ppb > 10; break; }
  }
  return { G, x, y, b, n, i, edge, keys: x < PR_KW, ruler: y < PR_RH };
}
function prSnap(b, e) { const s = PR_SNAPS[Dock.pr.snapI][0]; return e && e.shiftKey ? b : Math.round(b / s) * s; }
function prAudition(track, n, ms) { stLive(track, 'on', n, 0.75); setTimeout(() => stLive(track, 'off', n, 0), ms || 220); }
function prDown(e) {
  const h = prHit(e), pr = Dock.pr;
  if (!h) return;
  Dock.prCv.focus({ preventScroll: true });
  if (e.button !== 0) return;
  const k = h.G.k;
  if (h.ruler) { stSeek(Math.max(0, k.start + (h.b - h.G.b0) * h.G.beat)); return; }
  if (h.keys) { pr.held = { track: k.track, n: h.n }; stLive(k.track, 'on', h.n, 0.8); Dock.prCv.setPointerCapture(e.pointerId); return; }
  Dock.prCv.setPointerCapture(e.pointerId);
  if (h.i >= 0) {
    if (e.shiftKey) { if (pr.sel.has(h.i)) pr.sel.delete(h.i); else pr.sel.add(h.i); }
    else if (!pr.sel.has(h.i)) pr.sel = new Set([h.i]);
    pr.drag = { mode: h.edge ? 'len' : 'move', b: h.b, n: h.n, orig: pr.notes.map((x) => x.slice()), moved: false, last: h.n };
    if (!h.edge) prAudition(k.track, h.n);
  } else {
    if (!e.shiftKey) pr.sel.clear();
    const s = PR_SNAPS[pr.snapI][0], start = e.shiftKey ? h.b : Math.floor(h.b / s + 1e-6) * s;
    if (start >= h.G.b0 + h.G.beats - 1e-6) return;
    pr.notes.push([Math.max(0, start), Math.min(pr.len, h.G.b0 + h.G.beats - start), h.n, pr.vel]);
    const i = pr.notes.length - 1;
    pr.sel = new Set([i]);
    pr.drag = { mode: 'new', b: start, n: h.n, orig: pr.notes.map((x) => x.slice()), moved: true, last: h.n, i };
    prAudition(k.track, h.n);
  }
  prDraw();
  dkUpdate();
}
function prMove(e) {
  const pr = Dock.pr, h = prHit(e);
  if (!h) return;
  if (!pr.drag) { Dock.prCv.style.cursor = h.keys ? 'pointer' : h.ruler ? 'pointer' : h.i >= 0 ? (h.edge ? 'ew-resize' : 'grab') : 'crosshair'; return; }
  const d = pr.drag, G = h.G, s = PR_SNAPS[pr.snapI][0];
  if (d.mode === 'move') {
    const db = prSnap(h.b - d.b, e), dn = h.n - d.n;
    if (!d.moved && Math.abs(h.b - d.b) * G.ppb < 3 && dn === 0) return;
    d.moved = true;
    for (const i of pr.sel) { const o = d.orig[i]; if (!o) continue; pr.notes[i] = [Math.max(0, o[0] + db), o[1], Math.max(0, Math.min(127, o[2] + dn)), o[3]]; }
    if (h.n !== d.last && pr.sel.size === 1) { d.last = h.n; prAudition(G.k.track, Math.max(0, Math.min(127, d.orig[[...pr.sel][0]][2] + dn)), 160); }
    Dock.prCv.style.cursor = 'grabbing';
  } else { // 'len' or a note being drawn
    d.moved = true;
    const db = h.b - d.b;
    for (const i of pr.sel) {
      const o = d.orig[i]; if (!o) continue;
      const endB = e.shiftKey ? o[0] + o[1] + db : Math.round((o[0] + o[1] + db) / s) * s;
      pr.notes[i][1] = Math.max(e.shiftKey ? 1 / 64 : s / 2, Math.min(G.b0 + G.beats - o[0], endB - o[0]));
    }
  }
  prDraw();
}
function prUp() {
  const pr = Dock.pr;
  if (pr.held) { stLive(pr.held.track, 'off', pr.held.n, 0); pr.held = null; }
  const d = pr.drag;
  pr.drag = null;
  if (!d) return;
  if (d.mode === 'new' && d.i !== undefined && pr.notes[d.i]) pr.len = pr.notes[d.i][1];
  if (d.moved || d.mode === 'new') prCommit();
}
function prCommit() { // sort like the engine does and keep the selection on the same notes
  const pr = Dock.pr, k = stClipById(pr.id);
  if (!k) return;
  const idx = pr.notes.map((n, i) => i).sort((a, b) => pr.notes[a][0] - pr.notes[b][0] || pr.notes[a][2] - pr.notes[b][2]);
  const sel = new Set();
  pr.notes = idx.map((i, j) => { if (pr.sel.has(i)) sel.add(j); return pr.notes[i]; });
  pr.sel = sel;
  k.notes = pr.notes.map((n) => n.slice());
  stDraw(); prDraw();
  stCmd('clip-set', { id: k.id, notes: k.notes });
}
function prQuantize() {
  const pr = Dock.pr, s = PR_SNAPS[pr.snapI][0], all = !pr.sel.size;
  pr.notes.forEach((n, i) => { if (all || pr.sel.has(i)) n[0] = Math.max(0, Math.round(n[0] / s) * s); });
  prCommit();
  stMsg(tr('Noty zarovnané na mriežku {g}.', { g: PR_SNAPS[pr.snapI][1] }));
}
function prDelete() {
  const pr = Dock.pr;
  if (!pr.sel.size) { stMsg('Vyber noty (klik, so Shiftom viac).'); return; }
  pr.notes = pr.notes.filter((n, i) => !pr.sel.has(i));
  pr.sel.clear();
  prCommit();
}
function prKey(e) { // keys while the piano roll has focus
  if (!Dock.prCv || document.activeElement !== Dock.prCv) return false;
  const pr = Dock.pr, k = e.key, mod = e.ctrlKey || e.metaKey;
  if (k === 'Delete' || k === 'Backspace') { e.preventDefault(); prDelete(); return true; }
  if (k === 'Escape') { pr.sel.clear(); prDraw(); return true; }
  if (k.toLowerCase() === 'a' && mod) { e.preventDefault(); pr.sel = new Set(pr.notes.map((n, i) => i)); prDraw(); dkUpdate(); return true; }
  if (!pr.sel.size || !k.startsWith('Arrow')) return false;
  e.preventDefault();
  const s = PR_SNAPS[pr.snapI][0];
  for (const i of pr.sel) {
    const n = pr.notes[i];
    if (k === 'ArrowUp') n[2] = Math.min(127, n[2] + (e.shiftKey ? 12 : 1));
    if (k === 'ArrowDown') n[2] = Math.max(0, n[2] - (e.shiftKey ? 12 : 1));
    if (k === 'ArrowLeft') n[0] = Math.max(0, n[0] - s);
    if (k === 'ArrowRight') n[0] += s;
  }
  if (pr.sel.size === 1 && (k === 'ArrowUp' || k === 'ArrowDown')) prAudition(stClipById(pr.id).track, pr.notes[[...pr.sel][0]][2], 160);
  prCommit();
  return true;
}

// ---------------- tab "Stopa" ----------------
function dkTrackPanel() {
  const t = stTrack(Studio.selTrack);
  if (!t) return dkEl('div', 'dk-empty', `<div class="dk-empty-t"><p>${tr('Vyber stopu kliknutím na jej hlavičku vľavo.')}</p></div>`);
  const id = t.id, cur = () => stTrack(id) || t;
  const wrap = dkEl('div', 'dk-track'), left = dkEl('div', 'dk-tl'), right = dkEl('div', 'dk-fxgrid');
  // what kind of track this is
  const kind = ST_KIND[t.kind] || ST_KIND.audio;
  const head = dkEl('div', 'dk-thead', `<span class="dk-bigicon" style="--tc:${Studio.colors.get(id)}">${stIcon(t.kind)}</span><div><b>${stEsc(t.name)}</b><small title="${stEsc(tr(kind.d))}">${stEsc(dkSameKind(t) ? tr(kind.d) : tr(kind.n))}</small></div>`);
  if (stCanRec(t)) {
    const arm = dkBtn(`<i class="dk-recdot"></i>${tr('Nahrávať sem')}`, () => stCmd('arm', { id }), 'dk-arm', tr('Vybrať stopu na nahrávanie'));
    arm.upd = () => stToggle(arm, Studio.st.proj.arm === id);
    Dock.ctls.push(arm);
    head.append(arm);
  }
  left.append(head);
  if (t.kind === 'guitar' || t.kind === 'bass') left.append(dkAmpSec(t), dkReampSec(t));
  else if (t.kind === 'voice') left.append(dkVoiceSec(t));
  else if (t.kind === 'keys') { left.append(dkKeysSec(t)); right.append(dkKbCard(t)); }
  else if (t.kind === 'drums') { left.append(dkKitSec(t)); right.append(dkPadsCard(t)); }
  else if (t.kind === 'fx') left.append(dkSec('', dkNote(tr('Zvuky z knižnice: činely, whoosh, riser, impact… Vlož ich na miesto prehrávania alebo pretiahni na časovú os.')), dkBtn(tr('Otvoriť knižnicu efektov'), () => dkOpen('lib', 'fx'), 'on')));
  else left.append(dkSec('', dkNote(tr('Stopa na zvuk: nahrávka cez zosilňovač alebo zvukový súbor (WAV, MP3…), ktorý pustíš na časovú os. Autotune funguje aj tu.'))), dkReampSec(t));
  // effects
  const fx = (part, key) => (v, ph) => dkFx(id, part, key, v, ph);
  const sw = (part) => ({ get: () => cur().fx[part].on, set: (v) => { cur().fx[part].on = v; dkSend('fx' + id + part + 'on', 'track-set', { id, fx: { [part]: { on: v } } }, 'once'); } });
  right.append(dkCard(tr('Ekvalizér'), sw('eq'),
    dkRange({ label: tr('Orezať basy'), min: 0, max: 400, step: 5, def: 0, get: () => cur().fx.eq.hp, fmt: (v) => (v ? dkHz(v) : tr('vyp.')), set: fx('eq', 'hp'), title: tr('Hornopriepustný filter: odstráni dunenie a hučanie pod touto frekvenciou') }),
    dkRange({ label: tr('Basy'), min: -15, max: 15, step: 0.5, def: 0, get: () => cur().fx.eq.lo, fmt: dkDbS, set: fx('eq', 'lo') }),
    dkRange({ label: tr('Stredy'), min: -15, max: 15, step: 0.5, def: 0, get: () => cur().fx.eq.mid, fmt: dkDbS, set: fx('eq', 'mid') }),
    dkRange({ label: tr('… na frekvencii'), min: 200, max: 6000, step: 10, def: 1500, get: () => cur().fx.eq.mf, fmt: dkHz, set: fx('eq', 'mf') }),
    dkRange({ label: tr('Výšky'), min: -15, max: 15, step: 0.5, def: 0, get: () => cur().fx.eq.hi, fmt: dkDbS, set: fx('eq', 'hi') })));
  right.append(dkCard(tr('Kompresor'), sw('comp'),
    dkRange({ label: tr('Sila'), min: 0, max: 100, step: 1, def: 40, get: () => Math.round(cur().fx.comp.amt * 100), fmt: dkPct, set: (v, ph) => dkFx(id, 'comp', 'amt', v / 100, ph), title: tr('Vyrovná hlasité a tiché miesta – hlas či basa znejú stálejšie') }),
    dkNote(tr('Vyrovná hlasitosť: tiché miesta vytiahne, špičky stlmí.'))));
  right.append(dkCard(tr('Chorus'), sw('chorus'),
    dkRange({ label: tr('Sila'), min: 0, max: 100, step: 1, def: 40, get: () => Math.round(cur().fx.chorus.amt * 100), fmt: dkPct, set: (v, ph) => dkFx(id, 'chorus', 'amt', v / 100, ph) }),
    dkNote(tr('Zdvojí a rozšíri zvuk do strán.'))));
  if (t.kind === 'voice' || t.kind === 'audio') {
    right.append(dkCard(tr('Autotune'), sw('tune'),
      dkSelect({ label: tr('Tónina'), opts: DK_KEYNAMES.map((n) => [n, n]), get: () => cur().fx.tune.key, set: (v) => { cur().fx.tune.key = v; dkSend('fx' + id + 'tunekey', 'track-set', { id, fx: { tune: { key: v } } }, 'once'); } }),
      dkSelect({ label: tr('Stupnica'), opts: DK_SCALES.map(([v, n]) => [v, tr(n)]), get: () => cur().fx.tune.scale, set: (v) => { cur().fx.tune.scale = v; dkSend('fx' + id + 'tunescale', 'track-set', { id, fx: { tune: { scale: v } } }, 'once'); } }),
      dkRange({ label: tr('Rýchlosť korekcie'), min: 0, max: 100, step: 1, def: 25, get: () => Math.round(cur().fx.tune.speed * 100), fmt: (v) => (v <= 5 ? tr('robot') : v >= 75 ? tr('prirodzene') : v + ' %'), set: (v, ph) => dkFx(id, 'tune', 'speed', v / 100, ph), title: tr('0 = okamžitý skok na tón (robotický efekt), viac = jemná, prirodzená korekcia') }),
      dkRange({ label: tr('Sila'), min: 0, max: 100, step: 1, def: 100, get: () => Math.round(cur().fx.tune.amt * 100), fmt: dkPct, set: (v, ph) => dkFx(id, 'tune', 'amt', v / 100, ph) })));
  }
  right.append(dkCard(tr('Priestor'), null,
    dkRange({ label: tr('Dozvuk'), min: 0, max: 100, step: 1, def: 0, get: () => Math.round(cur().fx.rev * 100), fmt: dkPct, set: (v, ph) => dkFx(id, null, 'rev', v / 100, ph), title: tr('Koľko zo stopy ide do spoločného dozvuku (nastavíš ho v karte Mix)') }),
    dkRange({ label: tr('Ozvena'), min: 0, max: 100, step: 1, def: 0, get: () => Math.round(cur().fx.dly * 100), fmt: dkPct, set: (v, ph) => dkFx(id, null, 'dly', v / 100, ph), title: tr('Koľko zo stopy ide do ozveny v rytme skladby (karta Mix)') }),
    dkNote(tr('Spoločný dozvuk a ozvena pre všetky stopy – typ nastavíš v karte Mix.'))));
  const rbox = dkEl('div', 'dk-tr'); // the effect cards scroll on their own, next to the track's own controls
  rbox.append(right);
  wrap.append(left, rbox);
  return wrap;
}
function dkAmpSec(t) {
  const id = t.id, sec = dkSec(tr('Zvuk zosilňovača'));
  const info = dkEl('p', 'dk-preset');
  const load = dkBtn(tr('Načítať do zosilňovača'), () => {
    const tt = stTrack(id);
    if (!tt || !tt.preset || !tt.preset.params) return;
    applyPresetParams(tt.preset.params);
    stMsg(tr('V zosilňovači je teraz zvuk „{name}“ – môžeš nahrávať ďalej s rovnakým zvukom.', { name: tt.preset.name }));
  }, '', tr('Nastaví zosilňovač presne tak, ako bol pri poslednom nahrávaní tejto stopy'));
  info.upd = () => { const tt = stTrack(id); info.innerHTML = tt && tt.preset ? `${tr('Naposledy nahraté so zvukom')} <b>${stEsc(tt.preset.name)}</b>` : tr('Zatiaľ bez nahrávky – zvuk sa uloží pri prvom nahrávaní.'); load.disabled = !(tt && tt.preset && tt.preset.params); };
  Dock.ctls.push(info);
  sec.append(info, dkEl('div', 'dk-row'), dkNote(t.kind === 'bass'
    ? tr('Basa sa nahráva cez zosilňovač: v zobrazení Zosilňovač vyber basovú predvoľbu (kategória Basa) – alebo „Basa z gitary“, ak máš len gitaru.')
    : tr('Gitara sa nahráva cez zosilňovač – zvuk nastavíš v zobrazení Zosilňovač. Vitrium si pri nahrávaní zapamätá predvoľbu, aby si ju vedel neskôr vrátiť.')));
  sec.querySelector('.dk-row').append(load, dkBtn(tr('Otvoriť zosilňovač'), () => stShowView('amp')));
  return sec;
}
// re-amping: every take through the amp keeps the guitar's clean input (DI); the track can be heard through the amp as it
// is set now (live, while you turn the knobs), and "use this sound" makes new takes of it (the old ones stay choices)
function dkReampSec(t) {
  const id = t.id, cur = () => stTrack(id) || t, sec = dkSec(tr('Zmeniť zvuk po nahratí'));
  sec.id = 'dkReamp';
  const n = () => Studio.st.proj.clips.filter((k) => k.track === id && k.type === 'audio' && stHasDi(k)).length;
  const info = dkEl('p', 'dk-preset');
  const live = dkBtn(tr('Počúvať cez aktuálny zosilňovač'), () => {
    const on = !cur().reamp;
    stCmd('track-set', { id, reamp: on });
    if (on) stMsg(tr('Stopa hrá cez zosilňovač: spusti prehrávanie, prepni na Zosilňovač a meň predvoľbu, gombíky alebo NAM – počuješ to hneď.'));
  }, 'dk-tg', tr('Pri prehrávaní ide čistý signál nahrávok do zosilňovača namiesto nahratého zvuku'));
  const use = dkBtn(tr('Použiť tento zvuk'), () => stReamp({ track: id }), 'on', tr('Nahrá všetky takey stopy znova s aktuálnym zvukom zosilňovača (pôvodné ostanú na výber)'));
  live.classList.add('dk-reamp-live'); use.classList.add('dk-reamp-use');
  info.upd = () => {
    const k = n();
    info.innerHTML = k ? tr('{n}× nahrávka s čistým signálom (DI) – zvuk sa dá zmeniť aj teraz.', { n: k }) : tr('Zatiaľ žiadna nahrávka s čistým signálom – ukladá sa pri každej novej nahrávke cez zosilňovač.');
    live.disabled = !k; use.disabled = !k;
    stToggle(live, !!cur().reamp);
  };
  Dock.ctls.push(info);
  const row = dkEl('div', 'dk-row'); row.append(live, use);
  sec.append(info, row, dkNote(tr('Netreba hrať znova: Vitrium si pri nahrávaní ukladá aj čistý zvuk gitary. Zapni počúvanie, nastav zvuk, a keď sa ti páči, použi ho.')));
  return sec;
}
function dkVoiceSec(t) {
  const id = t.id, cur = () => stTrack(id) || t;
  const inCh = dkSeg([['0', tr('Vstup 1')], ['1', tr('Vstup 2')], ['2', tr('1 + 2')]], () => cur().inCh, (v) => stCmd('track-set', { id, inCh: +v }));
  const mon = dkBtn(tr('Počuť sa v slúchadlách'), () => stCmd('track-set', { id, mon: !cur().mon }), 'dk-tg', tr('Kým je stopa vybraná na nahrávanie, počuješ mikrofón aj s efektmi (zosilňovač je vtedy stíšený)'));
  mon.upd = () => stToggle(mon, cur().mon);
  Dock.ctls.push(mon);
  const presets = dkEl('div', 'dk-row dk-presets');
  for (const [name, fx] of DK_VOICE) presets.append(dkBtn(stEsc(tr(name)), () => { stCmd('track-set', { id, fx }); stMsg(tr('Hlas: predvoľba {name}.', { name: tr(name) })); }));
  const inRow = dkEl('div', 'dk-row', `<span class="dk-l">${tr('Vstup zvukovky')}</span>`), monRow = dkEl('div', 'dk-row');
  inRow.append(inCh);
  monRow.append(mon);
  return dkSec(tr('Mikrofón'), inRow, monRow,
    dkNote(tr('Kým je hlasová stopa vybraná na nahrávanie (●), zosilňovač je stíšený a počuješ hlas s efektmi.')),
    dkEl('h4', '', tr('Predvoľby hlasu')), presets);
}
function dkChips(list, get, set) { // a wrap of small choice buttons + a line naming the chosen one
  const box = dkEl('div', 'dk-chips'), desc = dkEl('p', 'dk-note dk-chipdesc');
  for (const [v, n, d] of list) {
    const b = dkEl('button', 'dk-chip', stEsc(tr(n)));
    b.type = 'button'; b.dataset.v = v; b.title = tr(d);
    b.onclick = () => set(v);
    box.append(b);
  }
  box.upd = () => {
    const v = get(), it = list.find((x) => x[0] === v) || list[0];
    for (const b of box.children) { const on = b.dataset.v === it[0]; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); }
    desc.innerHTML = `<b>${stEsc(tr(it[1]))}</b> – ${stEsc(tr(it[2]))}`;
  };
  Dock.ctls.push(box);
  return [box, desc];
}
function dkTypingBtn() {
  const b = dkBtn(tr('Hrať na klávesnici PC'), () => stTypingSet(!Studio.typing), 'dk-tg', 'Ctrl+K');
  b.upd = () => stToggle(b, Studio.typing);
  Dock.ctls.push(b);
  return b;
}
function dkKeysSec(t) {
  const id = t.id, cur = () => stTrack(id) || t;
  return dkSec(tr('Nástroj'), ...dkChips(DK_INST, () => cur().inst, (v) => stCmd('track-set', { id, inst: v })));
}
function dkKbCard(t) { // the PC keyboard as a little piano (the mouse plays it too)
  const id = t.id;
  const kb = dkEl('div', 'dk-kb'), whites = ['KeyA', 'KeyS', 'KeyD', 'KeyF', 'KeyG', 'KeyH', 'KeyJ', 'KeyK', 'KeyL', 'Semicolon', 'Quote'], blacks = { KeyW: 0, KeyE: 1, KeyT: 3, KeyY: 4, KeyU: 5, KeyO: 7, KeyP: 8 };
  Dock.keyEls = new Map();
  const play = (el, code) => {
    el.onpointerdown = (e) => {
      if (e.button !== 0 || Studio.held.has(code)) return;
      const n = 12 * (Studio.octave + 1) + ST_KEYS[code];
      if (n > 127) return;
      el.setPointerCapture(e.pointerId);
      Studio.held.set(code, { track: id, n });
      stLive(id, 'on', n, Studio.vel);
      dkKeysLit();
    };
    el.onpointerup = el.onpointercancel = () => {
      const x = Studio.held.get(code);
      if (!x) return;
      Studio.held.delete(code);
      stLive(x.track, 'off', x.n, 0);
      dkKeysLit();
    };
  };
  whites.forEach((code) => { const w = dkEl('span', 'w', `<i>${stEsc(stKeyLabel(code))}</i>`); play(w, code); kb.append(w); Dock.keyEls.set(code, w); });
  for (const [code, i] of Object.entries(blacks)) { const b = dkEl('span', 'b', `<i>${stEsc(stKeyLabel(code))}</i>`); b.style.left = `calc(${(i + 1) * (100 / 11)}% - 3.3%)`; play(b, code); kb.append(b); Dock.keyEls.set(code, b); }
  const oct = dkEl('p', 'dk-note dk-oct');
  oct.upd = () => { oct.textContent = tr('oktáva C{n} · {down}/{up} mení · {vd}/{vu} sila {v} %', { n: Studio.octave, down: stKeyLabel('KeyZ'), up: stKeyLabel('KeyX'), vd: stKeyLabel('KeyC'), vu: stKeyLabel('KeyV'), v: Math.round(Studio.vel * 100) }); };
  Dock.ctls.push(oct);
  const midi = dkEl('p', 'dk-note');
  midi.upd = () => {
    const ins = Studio.midi ? [...Studio.midi.inputs.values()].map((x) => x.name) : [];
    midi.innerHTML = ins.length ? `${tr('MIDI')}: <b>${stEsc(ins.join(', '))}</b>` : Studio.midi ? tr('MIDI: žiadne zariadenie – pripoj klávesy cez USB.') : '';
    midi.hidden = !midi.innerHTML;
    if (!Studio.midi && !LIVE_APP && navigator.requestMIDIAccess && !midi.querySelector('button')) { const b = dkBtn(tr('Pripojiť MIDI klávesy'), () => stMidi()); midi.append(b); midi.hidden = false; }
  };
  Dock.ctls.push(midi);
  const row = dkEl('div', 'dk-row');
  row.append(dkTypingBtn());
  return dkCard(tr('Klávesnica PC'), null, kb, oct, row, midi);
}
function dkKitSec(t) {
  const id = t.id, cur = () => stTrack(id) || t;
  const row = dkEl('div', 'dk-row');
  row.append(dkBtn(tr('Knižnica rytmov'), () => dkOpen('lib', 'drums')));
  return dkSec(tr('Súprava'), ...dkChips(DK_KITS, () => cur().kit, (v) => stCmd('track-set', { id, kit: v })), row);
}
function dkPadsCard(t) {
  const id = t.id, pads = dkEl('div', 'dk-pads');
  Dock.padEls = [];
  DK_LANES.forEach((n, lane) => {
    const b = dkEl('button', 'dk-pad', `<b>${stEsc(tr(DK_PAD_SHORT[n] || n))}</b><kbd>${stEsc(stKeyLabel(ST_PADS[lane]))}</kbd>`);
    b.type = 'button'; b.title = tr(n);
    b.onpointerdown = (e) => { if (e.button === 0) { stLive(id, 'hit', lane, e.shiftKey ? 1 : 0.85); dkPadFlash(lane); } };
    pads.append(b); Dock.padEls.push(b);
  });
  const row = dkEl('div', 'dk-row');
  row.append(dkTypingBtn(), dkEl('span', 'dk-hint', tr('Shift = silnejší úder')));
  return dkCard(tr('Pady'), null, pads, row);
}
function dkPadFlash(lane) {
  const b = Dock.padEls[lane];
  if (!b) return;
  b.classList.remove('hit'); void b.offsetWidth; b.classList.add('hit');
}
function dkKeysLit() {
  if (!Dock.keyEls) return;
  const on = new Set([...Studio.held.keys()]);
  for (const [code, el] of Dock.keyEls) el.classList.toggle('on', on.has(code));
  if (Dock.prCv) prDraw();
}

// ---------------- tab "Knižnica" ----------------
function dkLibPanel() {
  const wrap = dkEl('div', 'dk-lib');
  const sub = dkSeg([['drums', tr('Rytmy bicích')], ['fx', tr('Zvukové efekty')], ['band', tr('Sprievodná kapela')]], () => Dock.libTab, (v) => { Dock.libTab = v; dkRender(); }, 'dk-subtabs');
  const top = dkEl('div', 'dk-libtop');
  top.append(sub);
  wrap.append(top);
  if (Dock.libTab === 'band') { top.append(dkEl('span', 'dk-hint', stEsc(tr('Bicie, basa a klávesy podľa akordov – od miesta prehrávania')))); wrap.append(dkBandPanel()); return wrap; }
  if (Dock.libTab === 'fx') {
    top.append(dkEl('span', 'dk-hint', tr('▶ vypočuť · Vložiť = na miesto prehrávania · alebo pretiahni na časovú os')));
    const grid = dkEl('div', 'dk-cards');
    for (const [id, n, d] of DK_FX) {
      const c = dkEl('div', 'dk-fc');
      c.draggable = true;
      c.innerHTML = `<svg class="dk-env" viewBox="0 0 48 24" aria-hidden="true">${DK_ENV[id] || ''}</svg><div class="dk-fct"><b>${stEsc(tr(n))}</b><small>${stEsc(tr(d))}</small></div>`;
      c.addEventListener('dragstart', (e) => { e.dataTransfer.setData('text/x-vitrium-fx', id); e.dataTransfer.effectAllowed = 'copy'; });
      const pv = dkBtn(ST_SVG.play, () => dkPreviewFx(id), 'dk-pvb', tr('Vypočuť'));
      pv.setAttribute('aria-label', tr('Vypočuť'));
      pv.upd = () => { const on = Dock.pv === 'fx:' + id; pv.classList.toggle('on', on); pv.innerHTML = on ? ST_SVG.stop : ST_SVG.play; };
      Dock.ctls.push(pv);
      const add = dkBtn(tr('Vložiť'), () => dkAddFx(id), 'on');
      const row = dkEl('div', 'dk-fcb'); row.append(pv, add);
      c.append(row);
      grid.append(c);
    }
    wrap.append(grid);
    return wrap;
  }
  const chips = dkSeg(DK_GENRES.map((g) => [g, tr(g)]), () => Dock.genre, (v) => { Dock.genre = v; dkRender(); }, 'dk-genres');
  top.append(chips);
  const sel = stClipById(Studio.sel), canReplace = sel && sel.type === 'drums';
  const grid = dkEl('div', 'dk-cards');
  DK_PATTERNS.forEach((p, i) => {
    if (p.g !== Dock.genre) return;
    const pat = dkPat(p), beats = p.b || 4, bars = pat.steps / pat.div / beats;
    const c = dkEl('div', 'dk-pc');
    c.innerHTML = `${dkPatSvg(pat)}<div class="dk-fct"><b>${stEsc(tr(p.n))}</b><small>${beats === 6 ? '6/8' : beats + '/4'} · ${bars === 1 ? tr('1 takt') : tr('{n} takty', { n: bars })}${p.fill ? ' · ' + tr('prechod') : ''}${p.sw ? ' · swing' : ''}</small></div>`;
    const pv = dkBtn(ST_SVG.play, () => dkPreviewPat(pat, 'pat' + i), 'dk-pvb', tr('Vypočuť'));
    pv.setAttribute('aria-label', tr('Vypočuť'));
    pv.upd = () => { const on = Dock.pv === 'pat' + i; pv.classList.toggle('on', on); pv.innerHTML = on ? ST_SVG.stop : ST_SVG.play; };
    Dock.ctls.push(pv);
    const row = dkEl('div', 'dk-fcb');
    row.append(pv, dkBtn(tr('Vložiť'), () => dkInsertPat(p), 'on', tr('Vloží rytmus na miesto prehrávania (4 takty, prechod 1 takt) a posunie prehrávanie za neho')));
    if (canReplace) row.append(dkBtn(tr('Nahradiť'), () => { stCmd('clip-set', { id: sel.id, pat, name: dkPatName(p) }); stMsg(tr('Vybraný klip hrá: {name}', { name: dkPatName(p) })); }, '', tr('Nahradí rytmus vo vybranom klipe')));
    c.append(row);
    grid.append(c);
  });
  wrap.append(grid);
  return wrap;
}
function dkPatSvg(pat) { // a small picture of the pattern: cymbals up, kick down
  const W = 120, H = 34, sw = W / pat.steps, rh = H / 10;
  let s = '';
  for (const [lane, step, v] of pat.hits) s += `<rect x="${(step * sw + 0.5).toFixed(1)}" y="${(ST_DRUM_ROW[lane] * rh + 0.4).toFixed(1)}" width="${Math.max(1.5, sw - 1).toFixed(1)}" height="${(rh - 0.8).toFixed(1)}" rx="1" opacity="${(0.4 + 0.6 * v).toFixed(2)}"/>`;
  for (let b = 0; b < pat.steps; b += pat.div) s += `<rect class="bl" x="${(b * sw).toFixed(1)}" y="0" width=".6" height="${H}"/>`;
  return `<svg class="dk-patsvg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true">${s}</svg>`;
}
async function dkInsertPat(p) {
  const P = Studio.st.proj, pat = dkPat(p);
  let t = stTrack(Studio.selTrack);
  if (!t || t.kind !== 'drums') t = P.tracks.find((x) => x.kind === 'drums');
  if (!t) {
    const r = await stCmd('track-add', { kind: 'drums', name: tr('Bicie') });
    if (!r || !r.id) return;
    t = stTrack(r.id);
  }
  const bar = 60 / P.bpm * P.beats, start = Math.floor(P.cursor / bar + 1e-6) * bar, bars = p.fill ? 1 : 4;
  const r = await stCmd('clip-add', { track: t.id, start, pat, bars, name: dkPatName(p), replace: true });
  if (!r || !r.id) return;
  Studio.sel = r.id; Studio.selTrack = t.id;
  stHeads();
  await stCmd('cursor', { t: start + bars * bar });
  stMsg(tr('Vložené: {name} ({len}). Prehrávanie je za ním – ďalší rytmus sa pridá hneď za.', { name: dkPatName(p), len: bars === 1 ? tr('1 takt') : tr('{n} takty', { n: bars }) }));
}
function dkPreviewFx(id) {
  if (Dock.pv === 'fx:' + id) { dkPreviewStop(); return; }
  if (!running) { stMsg('Najprv zapni zvuk – štúdio hrá cez zvukovku.', true); return; }
  stCmd('fx-preview', { id }).then((r) => { if (r) dkPreviewOn('fx:' + id, ['riser', 'snareroll'].includes(id) ? 2 * 4 * 60 / Studio.st.proj.bpm + 0.5 : ['gong', 'revcrash', 'downlifter'].includes(id) ? 4.5 : 2.6); });
}
function dkAddFx(id) {
  const P = Studio.st.proj, t = stTrack(Studio.selTrack);
  stCmd('fx-add', { id, track: t && t.kind === 'fx' ? t.id : 0, t: P.cursor }).then((r) => {
    if (!r || !r.id) return;
    Studio.sel = r.id; stDraw();
    const k = stClipById(r.id);
    stMsg(tr('Vložené: {name}', { name: k ? k.name : id }) + (k && k.start + k.len <= P.cursor + 0.01 + k.len && k.start < P.cursor - 0.01 ? ' ' + tr('(končí na mieste prehrávania)') : ''));
  });
}

// ---------------- tab "Mix" ----------------
function dkMixPanel() {
  const P = () => Studio.st.proj;
  const wrap = dkEl('div', 'dk-fxgrid dk-mix');
  const mm = dkEl('div', 'dk-mm', '<span>L</span><div class="dk-mmb"><i></i></div><span>R</span><div class="dk-mmb"><i></i></div><b class="dk-pk" title="">●</b>');
  Dock.mm = [...mm.querySelectorAll('.dk-mmb i')];
  Dock.mmPk = mm.querySelector('.dk-pk');
  Dock.mmPk.title = tr('Rozsvieti sa, keď mix siaha k maximu – limiter ho vtedy drží pod skreslením');
  wrap.append(dkCard(tr('Master'), null,
    dkRange({ label: tr('Hlasitosť'), min: -30, max: 6, step: 0.5, def: 0, get: () => P().master, fmt: dkDbS, set: (v, ph) => { P().master = v; dkSend('master', 'set', { master: v }, ph); } }),
    mm, dkNote(tr('Na konci je limiter: mix neskreslí, ani keď stopy spolu hrajú nahlas.'))));
  wrap.append(dkCard(tr('Dozvuk (reverb)'), null,
    dkRange({ label: tr('Veľkosť miestnosti'), min: 0, max: 100, step: 1, def: 60, get: () => Math.round(P().rev.size * 100), fmt: dkPct, set: (v, ph) => { P().rev.size = v / 100; dkSend('rev', 'set', { rev: { size: v / 100 } }, ph); } }),
    dkRange({ label: tr('Tlmenie výšok'), min: 0, max: 100, step: 1, def: 40, get: () => Math.round(P().rev.damp * 100), fmt: dkPct, set: (v, ph) => { P().rev.damp = v / 100; dkSend('revd', 'set', { rev: { damp: v / 100 } }, ph); } }),
    dkNote(tr('Koľko z ktorej stopy ide do dozvuku, nastavíš v karte Stopa → Priestor.'))));
  wrap.append(dkCard(tr('Ozvena (delay)'), null,
    dkSelect({ label: tr('Rytmus'), opts: DK_DLY.map(([v, n]) => [v, tr(n)]), get: () => P().dly.div, set: (v) => stCmd('set', { dly: { div: v } }) }),
    dkRange({ label: tr('Opakovania'), min: 0, max: 85, step: 1, def: 35, get: () => Math.round(P().dly.fb * 100), fmt: dkPct, set: (v, ph) => { P().dly.fb = v / 100; dkSend('dly', 'set', { dly: { fb: v / 100 } }, ph); } }),
    dkNote(tr('Ozvena ide v tempe skladby a strieda ľavú a pravú stranu.'))));
  const lat = dkEl('label', 'dk-range dk-num');
  lat.innerHTML = `<span class="dk-l">${tr('Posun nahrávok')}</span><input type="number" min="-500" max="500" step="1"><output>ms</output>`;
  lat.title = tr('Ak nahrávky sedia mimo dobu, posuň ich: kladné číslo = skôr, záporné = neskôr. Oneskorenie zvukovky Vitrium vyrovnáva samo.');
  const li = lat.querySelector('input');
  li.onchange = () => stCmd('set', { latComp: +li.value });
  lat.upd = () => { if (document.activeElement !== li) li.value = Math.round(P().latComp || 0); };
  Dock.ctls.push(lat);
  const latInfo = dkEl('p', 'dk-note');
  latInfo.upd = () => { const l = Studio.st.latencyMs; latInfo.textContent = l ? tr('Oneskorenie zvukovky: {ms} ms – nahrávky sa posúvajú samy.', { ms: Math.round(l) }) : tr('Oneskorenie zvukovky sa vyrovná samo, keď je zvuk zapnutý.'); };
  Dock.ctls.push(latInfo);
  wrap.append(dkCard(tr('Metronóm a nahrávanie'), null,
    dkRange({ label: tr('Metronóm'), min: 0, max: 100, step: 1, def: 50, get: () => Math.round(P().metroVol * 100), fmt: dkPct, set: (v, ph) => { P().metroVol = v / 100; dkSend('mvol', 'set', { metroVol: v / 100 }, ph); } }),
    lat, latInfo));
  const fmt = dkSelect({ label: tr('Formát'), opts: ST_FMTS.map(([v, t]) => [v, tr(t)]), get: stFmt, set: stSetFmt });
  fmt.id = 'dkExportFmt';
  const ex = dkCard(tr('Hotová pesnička'), null, dkNote(tr('Export zmieša všetky stopy aj s dozvukmi do jedného súboru v priečinku projektu. WAV a FLAC majú plnú kvalitu (24 bit; FLAC je bezstratový a asi o tretinu menší), MP3 je na posielanie a web.')), fmt, dkEl('div', 'dk-row'));
  ex.lastChild.append(dkBtn(tr('Exportovať'), () => stExport(), 'on'), dkBtn(tr('Priečinok projektu'), () => stCmd('reveal')));
  wrap.append(ex);
  return wrap;
}
