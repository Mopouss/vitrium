// ===================== Vitrium – guitar tabs (view "Taby") =====================
// Spliced into app.js between studio_dock.js and studio.js (build.py); shares app.js's scope.
// A tab is a small JSON document the engine keeps in Music\Vitrium\Taby (live/studio_tabs.mjs):
//   { name (the file), title, artist, bpm, beats, div (grid steps per beat), tuning, capo, bars,
//     notes: [{ s: step, str: string (0 = the highest), f: fret, d: length in steps, t: techniques, b: bend }] }
// t: l = hammer-on / pull-off, s = slide, b = bend (b in whole steps: ½, full, 1½), v = vibrato, m = palm mute,
// x = dead note. Compound meters (6/8, 9/8, 12/8) use div 3 or 6: a beat is then a dotted quarter.
// The sheet is SVG drawn from the document. Editing is keyboard first (digits = frets, arrows move, letters =
// techniques), the page keeps its own undo and saves a moment after every change (tab-save). Playing goes
// through the studio's mixer (tab-play): through the amp or as an acoustic guitar, with metronome, count-in,
// slow-down and a loop of bars.
const Tabs = {
  doc: null, names: [], namesSig: null, cur: { s: 0, str: 0 }, anchor: -1, sel: null, dur: 4, undo: [], redo: [],
  saveT: 0, saving: Promise.resolve(), typed: null, opening: false,
  playing: false, count: false, pos: 0, posT: 0, play: null, step: -1, raf: 0, followRow: -1,
  speed: 1, metro: true, countIn: true, loop: false, amp: true,
  L: null, el: {}, noteEls: [], lit: new Set(), drag: null, clip: null, msgT: 0, savedT: 0, need: false,
};
const TB_SP = 13, TB_TOP = 46, TB_BOT = 38, TB_GAP = 18, TB_LEFT = 48;
const TB_TUNINGS = { // the same notes as TUNINGS in live/studio_tabs.mjs (MIDI, the highest string first)
  std: ['Štandard (E A D G B E)', [64, 59, 55, 50, 45, 40]],
  dropd: ['Drop D (D A D G B E)', [64, 59, 55, 50, 45, 38]],
  eb: ['Eb – o pol tónu nižšie', [63, 58, 54, 49, 44, 39]],
  d: ['D – o celý tón nižšie', [62, 57, 53, 48, 43, 38]],
  dropc: ['Drop C (C G C F A D)', [62, 57, 53, 48, 43, 36]],
  dadgad: ['DADGAD', [62, 57, 55, 50, 45, 38]],
  openg: ['Open G (D G D G B D)', [62, 59, 55, 50, 43, 38]],
  bass: ['Basa (E A D G)', [43, 38, 33, 28]],
};
const TB_NN = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];
const TB_SHAPES = ['std', 'eb', 'd']; // tunings where the usual chord shapes work
const TB_CHORDS = [ // frets from the highest string down, -1 = not played
  ['Durové a molové', [['C', [0, 1, 0, 2, 3, -1]], ['D', [2, 3, 2, 0, -1, -1]], ['Dm', [1, 3, 2, 0, -1, -1]], ['E', [0, 0, 1, 2, 2, 0]], ['Em', [0, 0, 0, 2, 2, 0]],
    ['F', [1, 1, 2, 3, 3, 1]], ['G', [3, 0, 0, 0, 2, 3]], ['A', [0, 2, 2, 2, 0, -1]], ['Am', [0, 1, 2, 2, 0, -1]], ['Bm', [2, 3, 4, 4, 2, -1]]]],
  ['Septakordy', [['A7', [0, 2, 0, 2, 0, -1]], ['B7', [2, 0, 2, 1, 2, -1]], ['C7', [0, 1, 3, 2, 3, -1]], ['D7', [2, 1, 2, 0, -1, -1]], ['E7', [0, 0, 1, 0, 2, 0]], ['G7', [1, 0, 0, 0, 2, 3]]]],
  ['Power chordy', [['E5', [-1, -1, -1, 2, 2, 0]], ['F5', [-1, -1, -1, 3, 3, 1]], ['G5', [-1, -1, -1, 5, 5, 3]], ['A5', [-1, -1, 2, 2, 0, -1]],
    ['B5', [-1, -1, 4, 4, 2, -1]], ['C5', [-1, -1, 5, 5, 3, -1]], ['D5', [-1, 3, 2, 0, -1, -1]]]],
];
const TB_TECH = [ // [letter in the document, button label, title, icon, name in menus, key]
  ['l', 'H/P', 'Hammer-on / pull-off – tón bez úderu trsátkom (H)', '<path d="M3.5 14C6 6.5 14 6.5 16.5 14"/>', 'Hammer-on / pull-off', 'H'],
  ['s', 'Slide', 'Slide – sklz prstom po strune (S)', '<path d="M3.5 15.5 16.5 5.5"/>', 'Slide', 'S'],
  ['b', 'Bend', 'Bend – vytiahnutie struny: plný, ½, 1½ (B)', '<path d="M3.5 16c6 0 8-2 8-8V4"/><path d="M8.5 6.5 11.5 3.5l3 3"/>', 'Bend', 'B'],
  ['v', 'Vibrato', 'Vibrato (V)', '<path d="M2 10c1.5-3.4 3-3.4 4 0s2.5 3.4 4 0 2.5-3.4 4 0 2.5 3.4 4 0"/>', 'Vibrato', 'V'],
  ['m', 'P.M.', 'Palm mute – stlmenie hranou dlane (M)', '<path d="M4 15V6h3.6a2.6 2.6 0 0 1 0 5.2H4M11 15V6l2.5 5 2.5-5v9"/>', 'Palm mute', 'M'],
  ['x', 'Mŕtva', 'Mŕtva nota – len cvaknutie, bez tónu (X)', '<path d="M5.5 5.5l9 9M14.5 5.5l-9 9"/>', 'Mŕtva nota', 'X'],
];
const TB_ICON = '<svg class="tb-ic" viewBox="0 0 20 20" aria-hidden="true"><path d="M2.5 4.5h15M2.5 8.2h15M2.5 11.9h15M2.5 15.6h15" opacity=".5"/><rect x="5" y="6.2" width="4" height="4" rx="1" fill="currentColor" stroke="none"/><rect x="11.5" y="9.9" width="4" height="4" rx="1" fill="currentColor" stroke="none"/></svg>';
const TB_UNDO = '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M7.5 5 3.5 9l4 4"/><path d="M4 9h7.5a5 5 0 0 1 0 10H9"/></svg>';
const TB_REDO = '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M12.5 5l4 4-4 4"/><path d="M16 9H8.5a5 5 0 0 0 0 10H11"/></svg>';

// ---------------- small helpers ----------------
const tbTun = (D) => TB_TUNINGS[D.tuning] || TB_TUNINGS.std;
const tbSpb = (D) => D.beats * D.div;
const tbTotal = (D) => D.bars * D.beats * D.div;
const tbMeter = (D) => (D.div % 3 ? `${D.beats}/4` : `${D.beats * 3}/8`);
const tbAt = (s, str) => Tabs.doc.notes.findIndex((n) => n.s === s && n.str === str);
const tbBendLabel = (b) => (b === 1 ? 'full' : b === 0.5 ? '½' : b === 1.5 ? '1½' : b === 0.25 ? '¼' : String(b).replace('.', ','));
function tbStrNames(D) { const m = tbTun(D)[1]; return m.map((n, i) => { const s = TB_NN[n % 12]; return i === 0 && m.length === 6 ? s.toLowerCase() : s; }); }
function tbDurs(div) { // note lengths that fit the grid: { st (steps), kind (-2 whole, -1 half, 0 quarter, 1 eighth, 2 16th, 3 32nd) }
  const E = div % 3 ? div / 2 : div / 3, out = [];
  for (const [mul, kind] of [[8, -2], [4, -1], [2, 0], [1, 1], [0.5, 2], [0.25, 3]]) { const st = E * mul; if (st >= 1 && st <= 64 && Number.isInteger(st)) out.push({ st, kind }); }
  return out;
}
function tbDurVals(div) { const v = new Set(); for (const { st } of tbDurs(div)) { v.add(st); if (Number.isInteger(st * 1.5) && st * 1.5 <= 64) v.add(st * 1.5); } return [...v].sort((a, b) => a - b); }
function tbDurOf(d, div) { // how a length is written: the exact plain or dotted value, else the longest that fits
  const ds = tbDurs(div);
  for (const x of ds) { if (x.st === d) return { kind: x.kind, dot: false, st: x.st }; if (x.st * 1.5 === d) return { kind: x.kind, dot: true, st: x.st }; }
  const x = ds.find((y) => y.st <= d) || ds[ds.length - 1];
  return { kind: x.kind, dot: false, st: x.st };
}
const TB_DUR_NAMES = { '-2': 'celá', '-1': 'polová', 0: 'štvrťová', 1: 'osminová', 2: 'šestnástinová', 3: 'tridsaťdvojková' };
function tbGlyph(kind, dot) { // a small note picture for the length buttons
  let s = `<ellipse cx="7.2" cy="15.6" rx="4.3" ry="3.1" transform="rotate(-24 7.2 15.6)" ${kind >= 0 ? 'fill="currentColor" stroke="none"' : 'fill="none" stroke-width="1.5"'}/>`;
  if (kind >= -1) s += '<path d="M11.2 14.6V2.6" stroke-width="1.4"/>';
  for (let i = 0; i < kind; i++) s += `<path d="M11.2 ${2.6 + i * 3.4}c.4 2.6 4.8 3 4.2 7.2" fill="none" stroke-width="1.4"/>`;
  if (dot) s += '<circle cx="16.4" cy="15.6" r="1.5" fill="currentColor" stroke="none"/>';
  return `<svg viewBox="0 0 20 22" aria-hidden="true">${s}</svg>`;
}
function tbPrefs() { try { localStorage.setItem('vitrium.tabplay', JSON.stringify({ speed: Tabs.speed, metro: Tabs.metro, countIn: Tabs.countIn, amp: Tabs.amp, loop: Tabs.loop })); } catch (e) { /* ignore */ } }
function tbMsg(text, err) {
  const m = Tabs.el.msg;
  if (!m) return;
  m.textContent = text ? tr(text) : '';
  m.classList.toggle('err', !!err);
  clearTimeout(Tabs.msgT);
  if (text) Tabs.msgT = setTimeout(() => { m.textContent = ''; m.classList.remove('err'); }, err ? 9000 : 6000);
}
function tbFocus() { const s = Tabs.el.sheet; if (s && document.activeElement !== s && Studio.view === 'tabs') s.focus({ preventScroll: true }); }

// ---------------- the page ----------------
function tbInit() {
  const root = $('#tabs');
  if (!root) return;
  try { const p = JSON.parse(localStorage.getItem('vitrium.tabplay') || '{}'); for (const k of ['speed', 'metro', 'countIn', 'amp', 'loop']) if (k in p) Tabs[k] = p[k]; } catch (e) { /* ignore */ }
  Tabs.speed = Math.max(0.25, Math.min(1, +Tabs.speed || 1));
  const T = (s) => stEsc(tr(s));
  const tg = (id, label, title) => `<button id="${id}" class="st-tg" type="button" aria-pressed="false" title="${T(title)}">${T(label)}</button>`;
  root.innerHTML = `
  <div class="tb-bar">
    <div class="tb-file">
      ${TB_ICON}
      <select id="tbPick" aria-label="${T('Otvorený tab')}"></select>
      <button id="tbNew" class="small-btn" type="button">${T('+ Nový tab')}</button>
      <button id="tbMore" class="small-btn tb-iconbtn" type="button" aria-haspopup="menu" title="${T('Ďalšie: z nahrávky, premenovať, takty, zmazať')}" aria-label="${T('Ďalšie')}">${ST_SVG.more}</button>
      <span class="tb-saved" id="tbSaved" aria-live="polite"></span>
    </div>
    <div class="tb-transport">
      <button id="tbPlay" class="tb-play" type="button">${ST_SVG.play}</button>
      <span class="tb-count" id="tbCount" aria-live="polite"></span>
      <label class="tb-speed" title="${T('Spomalenie na cvičenie – výška tónov sa nemení. Dvojklik = 100 %')}"><span>${T('Rýchlosť')}</span><input id="tbSpeed" type="range" min="25" max="100" step="5"><output id="tbSpeedV"></output></label>
      ${tg('tbMetro', 'Metronóm', 'Metronóm počas hrania')}
      ${tg('tbCountIn', 'Odpočítanie', 'Pred hraním odráta jeden takt')}
      ${tg('tbLoop', 'Slučka', 'Opakuje vybrané takty (alebo takt s kurzorom) – na nacvičenie ťažkého miesta (L)')}
      <div class="seg tb-sound" id="tbSound" role="group" aria-label="${T('Zvuk')}"><button type="button" data-v="amp" title="${T('Hrá cez zosilňovač s tvojím aktuálnym zvukom')}">${T('Zosilňovač')}</button><button type="button" data-v="ac" title="${T('Čistý zvuk akustickej gitary')}">${T('Akustická')}</button></div>
    </div>
    <div class="tb-out">
      <button id="tbTxt" class="small-btn" type="button" title="${T('Uloží tab ako text (TXT) – dá sa poslať aj vložiť do správy')}">TXT</button>
      <button id="tbPdf" class="small-btn" type="button" title="${T('Uloží tab ako PDF na tlač')}">PDF</button>
    </div>
  </div>
  <div class="tb-pal" id="tbPal">
    <div class="tb-grp" role="group" aria-label="${T('Dĺžka noty')}"><span class="tb-gl">${T('Dĺžka')}</span><span class="tb-durs" id="tbDurs"></span></div>
    <div class="tb-grp" role="group" aria-label="${T('Technika')}"><span class="tb-gl">${T('Technika')}</span><span class="tb-techs" id="tbTechs"></span></div>
    <div class="tb-grp"><button id="tbChord" class="small-btn tb-chordbtn" type="button" aria-haspopup="menu" title="${T('Vloží akord na miesto kurzora')}">${T('Akord')} <span aria-hidden="true">▾</span></button></div>
    <div class="tb-grp tb-ur"><button id="tbUndo" class="small-btn tb-iconbtn" type="button" title="${T('Späť (Ctrl+Z)')}" aria-label="${T('Späť (Ctrl+Z)')}">${TB_UNDO}</button><button id="tbRedo" class="small-btn tb-iconbtn" type="button" title="${T('Znova (Ctrl+Y)')}" aria-label="${T('Znova (Ctrl+Y)')}">${TB_REDO}</button></div>
  </div>
  <div class="tb-sheet" id="tbSheet" tabindex="-1">
    <div class="tb-paper" id="tbPaper" hidden>
      <header class="tb-head">
        <input id="tbTitle" class="tb-title" maxlength="80" spellcheck="false" aria-label="${T('Názov skladby')}">
        <input id="tbArtist" class="tb-artist" maxlength="80" spellcheck="false" placeholder="${T('Interpret')}" aria-label="${T('Interpret')}">
        <div class="tb-meta">
          <label>${T('Ladenie')} <select id="tbTuning"></select></label>
          <label>${T('Kapodaster')} <select id="tbCapo"></select></label>
          <label><span class="tb-q" aria-hidden="true">♩ =</span><span class="tb-sr">${T('Tempo')}</span> <input id="tbBpm" type="number" min="30" max="300" step="1"> BPM</label>
          <label>${T('Takt')} <select id="tbMeter"></select></label>
          <label>${T('Mriežka')} <select id="tbGrid"></select></label>
        </div>
      </header>
      <div class="tb-svgbox" id="tbSvgBox"><svg id="tbSvg" class="tb-svg" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="${T('Tabulatúra')}"></svg></div>
      <button id="tbAddBar" class="tb-addbar" type="button">${T('+ Takt')}</button>
    </div>
    <div class="tb-empty" id="tbEmpty" hidden>
      <span class="tb-empty-ic" aria-hidden="true">${TB_ICON}</span>
      <h3>${T('Taby')}</h3>
      <p>${T('Zapíš si riff, sólo alebo celú pieseň. Vitrium ti ho zahrá v tvojom tempe – aj spomalene, so slučkou na ťažké miesta – a uložíš ho ako TXT alebo PDF.')}</p>
      <div class="dk-row"><button id="tbNew2" class="small-btn on" type="button">${T('+ Nový tab')}</button><button id="tbRec2" class="small-btn" type="button">${T('Z nahrávky v štúdiu')}</button></div>
      <p class="dk-note">${T('Čísla sú pražce, vodorovné čiary struny (hore najtenšia). Píšeš klávesnicou: šípky, čísla 0–24 a písmená H, S, B, V, M, X pre techniky.')}</p>
    </div>
  </div>
  <div class="tb-foot">
    <p class="tb-msg" id="tbMsg" role="status"></p>
    <p class="tb-keys">${[['0–24', 'pražec'], ['← →', 'ďalšia doba'], ['↑ ↓', 'struna'], ['Shift+←→', 'výber'], ['H S B V M X', 'techniky'], ['+ −', 'dĺžka'], ['Ctrl+C / V', 'kopírovať'], [tr('Medzerník'), 'hrať']].map(([k, d]) => `<span><kbd>${stEsc(k)}</kbd> ${T(d)}</span>`).join('')}</p>
  </div>`;
  const E = Tabs.el;
  for (const id of ['tbPick', 'tbNew', 'tbMore', 'tbSaved', 'tbPlay', 'tbCount', 'tbSpeed', 'tbSpeedV', 'tbMetro', 'tbCountIn', 'tbLoop', 'tbSound', 'tbTxt', 'tbPdf', 'tbDurs', 'tbTechs',
    'tbChord', 'tbUndo', 'tbRedo', 'tbSheet', 'tbPaper', 'tbTitle', 'tbArtist', 'tbTuning', 'tbCapo', 'tbBpm', 'tbMeter', 'tbGrid', 'tbSvgBox', 'tbSvg', 'tbAddBar', 'tbEmpty', 'tbMsg']) {
    E[id.slice(2, 3).toLowerCase() + id.slice(3)] = $('#' + id);
  }
  // the length and technique buttons
  for (const kind of [-2, -1, 0, 1, 2, 3]) {
    const b = dkEl('button', 'tb-dur', tbGlyph(kind, false));
    b.type = 'button'; b.dataset.k = kind;
    b.title = tr('{name} nota', { name: tr(TB_DUR_NAMES[kind]) });
    b.setAttribute('aria-label', b.title);
    b.onclick = () => { const d = tbDurs(Tabs.doc ? Tabs.doc.div : 4).find((x) => x.kind === kind); if (d) tbDurSet(d.st); tbFocus(); };
    E.durs.append(b);
  }
  const dot = dkEl('button', 'tb-dur tb-dot', '<svg viewBox="0 0 20 22" aria-hidden="true"><circle cx="10" cy="13" r="2.4" fill="currentColor" stroke="none"/></svg>');
  dot.type = 'button'; dot.title = tr('Bodka – predĺži notu o polovicu (.)'); dot.setAttribute('aria-label', dot.title);
  dot.onclick = () => { tbDot(); tbFocus(); };
  E.durs.append(dot);
  E.dot = dot;
  for (const [ch, label, title, icon] of TB_TECH) {
    const b = dkEl('button', 'tb-tech', `<svg viewBox="0 0 20 20" aria-hidden="true">${icon}</svg><span>${stEsc(tr(label))}</span>`);
    b.type = 'button'; b.dataset.t = ch; b.title = tr(title); b.setAttribute('aria-pressed', 'false');
    b.onclick = () => { tbTech(ch); tbFocus(); };
    E.techs.append(b);
  }
  // selects in the sheet's header
  for (const [k, [name]] of Object.entries(TB_TUNINGS)) E.tuning.append(new Option(tr(name), k));
  for (let c = 0; c <= 12; c++) E.capo.append(new Option(c ? tr('{n}. pražec', { n: c }) : tr('bez'), String(c)));
  for (const b of [2, 3, 4, 5, 6, 7]) E.meter.append(new Option(`${b}/4`, `${b}:s`));
  for (const b of [2, 3, 4]) E.meter.append(new Option(`${b * 3}/8`, `${b}:c`));
  E.tuning.onchange = () => { tbSetTuning(E.tuning.value); tbFocus(); };
  E.capo.onchange = () => { tbEdit((D) => { D.capo = +E.capo.value; }); tbFocus(); };
  E.bpm.onchange = () => { const v = Math.round(+E.bpm.value); if (v >= 30 && v <= 300) tbEdit((D) => { D.bpm = v; }); else E.bpm.value = Tabs.doc.bpm; };
  E.bpm.onkeydown = (e) => { if (e.key === 'Enter') { E.bpm.blur(); tbFocus(); } };
  E.meter.onchange = () => { const [b, c] = E.meter.value.split(':'); tbSetMeter(+b, c === 'c'); tbFocus(); };
  E.grid.onchange = () => { tbSetGrid(+E.grid.value); tbFocus(); };
  E.title.onchange = () => tbEdit((D) => { D.title = E.title.value.trim(); });
  E.artist.onchange = () => tbEdit((D) => { D.artist = E.artist.value.trim(); });
  for (const inp of [E.title, E.artist]) inp.onkeydown = (e) => { if (e.key === 'Enter' || e.key === 'Escape') { inp.blur(); tbFocus(); } };
  // the bar on top
  E.pick.onchange = () => tbOpen(E.pick.value);
  E.new.onclick = tbNew;
  $('#tbNew2').onclick = tbNew;
  $('#tbRec2').onclick = (e) => tbRecMenu(e.currentTarget);
  E.more.onclick = (e) => tbMoreMenu(e.currentTarget);
  E.play.onclick = () => { tbPlay(); tbFocus(); };
  E.speed.oninput = () => { Tabs.speed = +E.speed.value / 100; E.speedV.textContent = E.speed.value + ' %'; };
  E.speed.onchange = () => { tbPrefs(); tbRestart(); };
  E.speed.ondblclick = () => { E.speed.value = 100; Tabs.speed = 1; E.speedV.textContent = '100 %'; tbPrefs(); tbRestart(); };
  E.metro.onclick = () => { Tabs.metro = !Tabs.metro; tbPrefs(); tbTransport(); tbRestart(); tbFocus(); };
  E.countIn.onclick = () => { Tabs.countIn = !Tabs.countIn; tbPrefs(); tbTransport(); tbFocus(); };
  E.loop.onclick = () => { tbLoopToggle(); tbFocus(); };
  for (const b of E.sound.children) b.onclick = () => { Tabs.amp = b.dataset.v === 'amp'; tbPrefs(); tbTransport(); tbRestart(); tbFocus(); };
  E.txt.onclick = tbTxt;
  E.pdf.onclick = tbPdf;
  E.chord.onclick = (e) => tbChordMenu(e.currentTarget);
  E.undo.onclick = () => { tbUndo(false); tbFocus(); };
  E.redo.onclick = () => { tbUndo(true); tbFocus(); };
  E.addBar.onclick = () => { tbEdit((D) => { D.bars = Math.min(400, D.bars + 1); }); tbScrollTo(Tabs.L ? Tabs.L.rows - 1 : 0); };
  // the sheet: click = cursor, drag = select, right click = menu
  E.svg.addEventListener('pointerdown', tbDown);
  E.svg.addEventListener('pointermove', tbMove);
  E.svg.addEventListener('pointerup', tbUp);
  E.svg.addEventListener('pointercancel', tbUp);
  E.svg.addEventListener('contextmenu', tbContext);
  new ResizeObserver(() => { if (Studio.view === 'tabs') tbRender(); else Tabs.need = true; }).observe(E.sheet);
  window.addEventListener('pagehide', () => { // a change typed just before closing the app
    if (!Tabs.saveT || !Tabs.doc) return;
    try { fetch('/api/studio', { method: 'POST', keepalive: true, headers: { 'X-Vitrium': '1', 'Content-Type': 'application/json' }, body: JSON.stringify({ op: 'tab-save', doc: Tabs.doc }) }); } catch (e) { /* ignore */ }
  });
  tbTransport();
  tbRender();
}
function tbShown() {
  if (!Tabs.doc && Tabs.names.length && !Tabs.opening) tbOpen(tbLast());
  else tbRender();
  tbTransport();
  tbFocus();
}
function tbLast() { let n = ''; try { n = localStorage.getItem('vitrium.tab') || ''; } catch (e) { /* ignore */ } return Tabs.names.includes(n) ? n : Tabs.names[0]; }
function tbList(names) { // the tab files, the newest first (from every studio state)
  const sig = names.join('\n');
  if (sig === Tabs.namesSig) return;
  Tabs.names = names.slice(); Tabs.namesSig = sig;
  tbPickFill();
  if (Studio.view === 'tabs' && !Tabs.doc && names.length && !Tabs.opening) tbOpen(tbLast());
  else if (!Tabs.doc) tbRender();
}
function tbPickFill() {
  const s = Tabs.el.pick;
  if (!s) return;
  const names = Tabs.names.slice();
  if (Tabs.doc && !names.includes(Tabs.doc.name)) names.unshift(Tabs.doc.name);
  s.innerHTML = '';
  if (!names.length) s.append(new Option(tr('Zatiaľ žiadne taby'), ''));
  for (const n of names) s.append(new Option(n, n));
  s.value = Tabs.doc ? Tabs.doc.name : '';
  s.disabled = !names.length;
}
async function tbOpen(name) {
  if (!name || Tabs.opening || (Tabs.doc && Tabs.doc.name === name)) return;
  Tabs.opening = true;
  await tbFlush();
  if (Tabs.playing) stCmd('tab-stop');
  const r = await stCmd('tab-open', { name });
  Tabs.opening = false;
  if (r && r.doc) tbSetDoc(r.doc);
  else tbPickFill();
}
function tbSetDoc(doc) {
  Tabs.doc = doc;
  Tabs.undo = []; Tabs.redo = []; Tabs.sel = null; Tabs.anchor = -1; Tabs.typed = null; Tabs.cur = { s: 0, str: 0 };
  const q = tbDurs(doc.div).find((x) => x.kind === 0);
  Tabs.dur = q ? q.st : doc.div;
  try { localStorage.setItem('vitrium.tab', doc.name); } catch (e) { /* ignore */ }
  tbPickFill();
  if (Tabs.el.sheet) Tabs.el.sheet.scrollTop = 0;
  tbRender();
  tbFocus();
}
async function tbNew() {
  let n = Tabs.names.length + 1, def = tr('Tab {n}', { n });
  while (Tabs.names.includes(def)) def = tr('Tab {n}', { n: ++n });
  const name = await ask({ title: tr('Nový tab'), text: tr('Názov tabu (aj názov súboru)'), value: def, ok: tr('Vytvoriť') });
  if (!name) return;
  await tbFlush();
  const r = await stCmd('tab-new', { name });
  if (r && r.doc) { tbSetDoc(r.doc); tbMsg('Napíš číslo pražca (0–24) – nota sa zapíše na strunu pod kurzorom. Šípkami sa posúvaš.'); }
}
async function tbRename() {
  const D = Tabs.doc;
  if (!D) return;
  const name = await ask({ title: tr('Premenovať tab'), value: D.name, ok: tr('Premenovať') });
  if (!name || name === D.name) return;
  await tbFlush();
  const from = D.name, r = await stCmd('tab-save', { doc: { ...D, name }, from });
  if (r && r.doc) { D.name = r.doc.name; try { localStorage.setItem('vitrium.tab', D.name); } catch (e) { /* ignore */ } tbPickFill(); tbRender(); }
}
async function tbDuplicate() {
  const D = Tabs.doc;
  if (!D) return;
  let n = 2, name = tr('{name} (kópia)', { name: D.name });
  while (Tabs.names.includes(name)) name = tr('{name} (kópia {n})', { name: D.name, n: n++ });
  await tbFlush();
  const r = await stCmd('tab-new', { name, doc: { ...D, name } });
  if (r && r.doc) { tbSetDoc(r.doc); tbMsg(tr('Vytvorená kópia: {name}', { name: r.doc.name })); }
}
async function tbDelete() {
  const D = Tabs.doc;
  if (!D) return;
  const ok = await ask({ title: tr('Zmazať tab „{name}“?', { name: D.name }), text: tr('Súbor sa zmaže z priečinka Taby. Nedá sa to vrátiť.'), ok: tr('Zmazať'), danger: true });
  if (!ok) return;
  clearTimeout(Tabs.saveT); Tabs.saveT = 0;
  if (Tabs.playing) stCmd('tab-stop');
  const name = D.name;
  Tabs.doc = null; Tabs.L = null;
  const r = await stCmd('tab-del', { name });
  if (r) tbMsg(tr('Zmazané: {name}', { name }));
  const next = Tabs.names.find((x) => x !== name);
  if (next) tbOpen(next); else { tbPickFill(); tbRender(); }
}

// ---------------- saving and undo ----------------
function tbEdit(fn, merge) { // one change = one undo step (merge: part of the previous one, like the 2nd digit of 12)
  const D = Tabs.doc;
  if (!D) return false;
  const before = JSON.stringify(D);
  fn(D);
  tbNormalize(D);
  if (JSON.stringify(D) === before) { tbRender(); return false; }
  if (!merge || !Tabs.undo.length) { Tabs.undo.push(before); if (Tabs.undo.length > 200) Tabs.undo.shift(); }
  Tabs.redo = [];
  tbRender();
  tbSaveSoon();
  return true;
}
function tbNormalize(D) {
  const n = tbTun(D)[1].length;
  D.bars = Math.max(1, Math.min(400, D.bars | 0));
  const total = tbTotal(D), seen = new Set();
  D.notes = D.notes.filter((x) => x.str < n && x.s >= 0 && x.s < total).sort((a, b) => a.s - b.s || a.str - b.str)
    .filter((x) => { const k = x.s * 8 + x.str; if (seen.has(k)) return false; seen.add(k); return true; });
  for (const x of D.notes) { x.f = Math.max(0, Math.min(24, x.f | 0)); x.d = Math.max(1, Math.min(64, total - x.s, x.d | 0)); if (!x.t.includes('b')) x.b = 0; }
  if (Tabs.cur.s >= total) Tabs.cur.s = total - 1;
  if (Tabs.cur.str >= n) Tabs.cur.str = n - 1;
  if (Tabs.sel && Tabs.sel.b >= total) Tabs.sel = Tabs.sel.a < total ? { a: Tabs.sel.a, b: total - 1 } : null;
}
function tbUndo(redo) {
  const from = redo ? Tabs.redo : Tabs.undo, to = redo ? Tabs.undo : Tabs.redo;
  if (!from.length || !Tabs.doc) return;
  to.push(JSON.stringify(Tabs.doc));
  const d = JSON.parse(from.pop());
  d.name = Tabs.doc.name; // a rename stays (it is a file name)
  Tabs.doc = d;
  Tabs.typed = null;
  tbNormalize(d);
  tbRender();
  tbSaveSoon();
}
function tbSaveSoon() {
  clearTimeout(Tabs.saveT);
  Tabs.saveT = setTimeout(tbSave, 650);
  tbSavedView('…');
}
function tbSave() {
  clearTimeout(Tabs.saveT); Tabs.saveT = 0;
  const D = Tabs.doc;
  if (!D) return Tabs.saving;
  const body = { op: 'tab-save', doc: JSON.parse(JSON.stringify(D)) };
  Tabs.saving = new Promise((res) => liveSend('tb-save:' + D.name, () => livePost('/api/studio', body)
    .then((r) => { if (!r.ok) tbMsg(r.error || 'Tab sa nepodarilo uložiť.', true); else if (!Tabs.saveT) tbSavedView('ok'); })
    .catch((e) => tbMsg(e.message, true)).finally(res)));
  return Tabs.saving;
}
function tbFlush() { return Tabs.saveT ? tbSave() : Tabs.saving; }
function tbSavedView(st) {
  const s = Tabs.el.saved;
  if (!s) return;
  clearTimeout(Tabs.savedT);
  s.textContent = st === 'ok' ? tr('Uložené') : tr('Ukladám…');
  s.classList.toggle('ok', st === 'ok');
  if (st === 'ok') Tabs.savedT = setTimeout(() => { s.textContent = ''; }, 2500);
}

// ---------------- drawing ----------------
function tbLayout(D, W) {
  const n = tbTun(D)[1].length, spb = tbSpb(D), minStep = D.div >= 6 ? 10.5 : 13.5;
  const per = Math.max(1, Math.min(8, Math.floor((W - TB_LEFT - 4) / (spb * minStep + 20))));
  const barW = (W - TB_LEFT - 4) / per, padL = 14, padR = 7, stepW = (barW - padL - padR) / spb;
  const rows = Math.ceil(D.bars / per), staff = (n - 1) * TB_SP, sysH = TB_TOP + staff + TB_BOT;
  return { W, n, spb, per, barW, padL, padR, stepW, rows, staff, sysH, H: rows * (sysH + TB_GAP) - TB_GAP + 2, total: D.bars * spb };
}
function tbX(L, s) { const bar = Math.floor(s / L.spb), col = bar % L.per; return TB_LEFT + col * L.barW + L.padL + (s - bar * L.spb + 0.5) * L.stepW; }
const tbRowOf = (L, s) => Math.floor(Math.floor(s / L.spb) / L.per);
const tbTop = (L, row) => row * (L.sysH + TB_GAP);
const tbYs = (L, row, str) => tbTop(L, row) + TB_TOP + str * TB_SP;
const f1 = (v) => (Math.round(v * 10) / 10).toString();
function tbPrevs(D) { // for each note: the note before it on the same string (hammer-ons and slides start there)
  const last = new Map(), out = new Array(D.notes.length).fill(-1);
  D.notes.forEach((n, i) => { if (last.has(n.str)) out[i] = last.get(n.str); last.set(n.str, i); });
  return out;
}
// one line of the sheet (a "system"): strings, bar lines, notes, techniques and the rhythm under it
function tbRowSvg(D, L, row, names, prev) {
  const y0 = tbTop(L, row), yS = (str) => y0 + TB_TOP + str * TB_SP, yT = yS(0), yB = yS(L.n - 1);
  const b0 = row * L.per, b1 = Math.min(D.bars, b0 + L.per), xEnd = TB_LEFT + (b1 - b0) * L.barW;
  let s = '';
  names.forEach((nm, i) => { s += `<text class="tb-sn" x="12" y="${f1(yS(i) + 3.6)}">${nm}</text>`; });
  const mid = (yT + yB) / 2, sp = (yB - yT) / 3.3, cf = L.n > 4 ? 13 : 10.5;
  ['T', 'A', 'B'].forEach((c, i) => { s += `<text class="tb-clef" x="${TB_LEFT - 12}" y="${f1(mid + (i - 1) * sp + cf * 0.36)}" font-size="${cf}">${c}</text>`; });
  for (let i = 0; i < L.n; i++) s += `<line class="tb-str" x1="${TB_LEFT}" x2="${f1(xEnd)}" y1="${yS(i)}" y2="${yS(i)}"/>`;
  for (let b = b0; b <= b1; b++) {
    const x = TB_LEFT + (b - b0) * L.barW;
    if (b === D.bars) s += `<line class="tb-bl" x1="${f1(x - 5)}" x2="${f1(x - 5)}" y1="${yT}" y2="${yB}"/><rect class="tb-blb" x="${f1(x - 2.6)}" y="${yT}" width="2.6" height="${yB - yT}"/>`;
    else s += `<line class="tb-bl" x1="${f1(x)}" x2="${f1(x)}" y1="${yT}" y2="${yB}"/>`;
    if (b < b1) s += `<text class="tb-bn" x="${f1(x + 2)}" y="${yT - 7}">${b + 1}</text>`;
  }
  const idx = [];
  D.notes.forEach((n, i) => { const bar = Math.floor(n.s / L.spb); if (bar >= b0 && bar < b1) idx.push(i); });
  const onsets = new Map(); // step -> { d, m }
  for (const i of idx) { const n = D.notes[i], o = onsets.get(n.s) || { d: 0, m: false }; o.d = Math.max(o.d, n.d); o.m = o.m || n.t.includes('m'); onsets.set(n.s, o); }
  const os = [...onsets.keys()].sort((a, b) => a - b);
  // techniques (under the numbers, whose backgrounds cover the line ends)
  for (const i of idx) {
    const n = D.notes[i], x = tbX(L, n.s), y = yS(n.str), p = prev[i] >= 0 ? D.notes[prev[i]] : null, pIn = p && tbRowOf(L, p.s) === row, px = pIn ? tbX(L, p.s) : 0;
    if (n.t.includes('l')) {
      const x1 = pIn ? px + 4.5 : x - 15, x2 = x - 4.5, cy = y - 7, h = Math.min(8, 3 + (x2 - x1) * 0.1);
      s += `<path class="tb-arc" d="M${f1(x1)} ${cy}Q${f1((x1 + x2) / 2)} ${f1(cy - 2 * h)} ${f1(x2)} ${cy}"/>`;
      if (!n.t.includes('x')) s += `<text class="tb-tl" x="${f1((x1 + x2) / 2)}" y="${f1(cy - h - 2.5)}">${p && n.f < p.f ? 'P' : 'H'}</text>`;
    }
    if (n.t.includes('s')) {
      const up = !p || n.f >= p.f, x1 = pIn ? px + 6.5 : x - 16, x2 = x - 6.5;
      s += `<path class="tb-slide" d="M${f1(x1)} ${f1(y + (up ? 3.4 : -3.4))}L${f1(x2)} ${f1(y + (up ? -3.4 : 3.4))}"/>`;
    }
    if (n.t.includes('b') && n.b > 0) {
      const bx = x + 12, top = y0 + 14;
      s += `<path class="tb-tech" d="M${f1(x + 5)} ${y}Q${f1(bx)} ${y} ${f1(bx)} ${y - 9}V${top + 6}"/><path class="tb-arrow" d="M${f1(bx - 3.2)} ${top + 6.5}L${f1(bx)} ${top}L${f1(bx + 3.2)} ${top + 6.5}Z"/><text class="tb-tl" x="${f1(bx)}" y="${top - 3}">${tbBendLabel(n.b)}</text>`;
    }
    if (n.t.includes('v')) {
      const vy = y0 + 26, len = Math.max(12, n.d * L.stepW - 6);
      let d = `M${f1(x - 3)} ${vy}`;
      for (let k = 0; k * 4 < len; k++) d += `q2 ${k % 2 ? 2.6 : -2.6} 4 0`;
      s += `<path class="tb-vib" d="${d}"/>`;
    }
  }
  // palm mute: "P.M." and a dashed line over the muted run
  let g = null;
  const pmEnd = () => {
    if (!g) return;
    const x1 = tbX(L, g.a) - 7, x2 = tbX(L, g.b) + Math.max(5, g.d * L.stepW - 8), py = y0 + 16;
    s += `<text class="tb-pm" x="${f1(x1)}" y="${py}">P.M.</text>`;
    if (x2 - x1 > 34) s += `<path class="tb-pml" d="M${f1(x1 + 25)} ${py - 3.5}H${f1(x2)}v4"/>`;
    g = null;
  };
  for (const st of os) { const o = onsets.get(st); if (o.m) { if (g) { g.b = st; g.d = o.d; } else g = { a: st, b: st, d: o.d }; } else pmEnd(); }
  pmEnd();
  // rhythm: stems under the staff, beams within a beat
  const r1 = yB + 9, r2 = yB + 28, rh = os.map((st) => ({ st, x: tbX(L, st), beat: Math.floor(st / D.div), ...tbDurOf(onsets.get(st).d, D.div) }));
  for (const o of rh) {
    if (o.kind <= -2) { s += `<ellipse class="tb-whole" cx="${f1(o.x)}" cy="${r2 - 3}" rx="3.4" ry="2.3"/>`; continue; }
    s += `<line class="tb-stem" x1="${f1(o.x)}" x2="${f1(o.x)}" y1="${o.kind === -1 ? r1 + 9 : r1}" y2="${r2}"/>`;
    if (o.dot) s += `<circle class="tb-dot" cx="${f1(o.x + 4.5)}" cy="${r2 - 6}" r="1.4"/>`;
  }
  let grp = [];
  const beamEnd = () => {
    if (grp.length === 1) { const o = grp[0]; for (let k = 0; k < o.kind; k++) s += `<path class="tb-flag" d="M${f1(o.x)} ${f1(r2 - k * 4)}q5 -1.6 4.6 -7"/>`; }
    else if (grp.length > 1) {
      const a = grp[0].x, b = grp[grp.length - 1].x;
      s += `<rect class="tb-beam" x="${f1(a - 0.6)}" y="${r2 - 2.6}" width="${f1(b - a + 1.2)}" height="2.6"/>`;
      for (let lv = 2; lv <= 3; lv++) {
        const yb = r2 - 2.6 - (lv - 1) * 4;
        grp.forEach((o, j) => {
          if (o.kind < lv) return;
          const nx = grp[j + 1], pv = grp[j - 1];
          if (nx && nx.kind >= lv) s += `<rect class="tb-beam" x="${f1(o.x - 0.6)}" y="${yb}" width="${f1(nx.x - o.x + 1.2)}" height="2.6"/>`;
          else if (!(pv && pv.kind >= lv)) s += `<rect class="tb-beam" x="${f1(nx ? o.x - 0.6 : o.x - 5.6)}" y="${yb}" width="6.2" height="2.6"/>`;
        });
      }
    }
    grp = [];
  };
  for (const o of rh) {
    if (o.kind >= 1 && grp.length && o.beat === grp[0].beat) { grp.push(o); continue; }
    beamEnd();
    if (o.kind >= 1) grp = [o];
  }
  beamEnd();
  // the fret numbers, on a background that cuts the string line
  for (const i of idx) {
    const n = D.notes[i], x = tbX(L, n.s), y = yS(n.str), dead = n.t.includes('x'), lab = dead ? 'x' : String(n.f), w = lab.length > 1 ? 14.5 : 8.8;
    s += `<g class="tb-n${dead ? ' dead' : ''}" data-i="${i}"><rect class="tb-ko" x="${f1(x - w / 2)}" y="${y - 6.5}" width="${w}" height="13" rx="2.5"/><text x="${f1(x)}" y="${f1(y + 4.1)}">${lab}</text></g>`;
  }
  return s;
}
function tbRender() {
  const D = Tabs.doc, E = Tabs.el;
  if (!E.svg) return;
  E.empty.hidden = !!D || Tabs.opening;
  E.paper.hidden = !D;
  tbPalUpdate();
  if (!D) { Tabs.L = null; Tabs.noteEls = []; return; }
  // the header of the sheet
  if (document.activeElement !== E.title) E.title.value = D.title || '';
  E.title.placeholder = D.name;
  if (document.activeElement !== E.artist) E.artist.value = D.artist || '';
  E.tuning.value = D.tuning; E.capo.value = String(D.capo || 0);
  if (document.activeElement !== E.bpm) E.bpm.value = D.bpm;
  const comp = D.div % 3 === 0, mv = `${D.beats}:${comp ? 'c' : 's'}`;
  if (![...E.meter.options].some((o) => o.value === mv)) E.meter.append(new Option(tbMeter(D), mv)); // an unusual meter from a file
  E.meter.value = mv;
  if (E.grid.dataset.comp !== String(comp)) {
    E.grid.dataset.comp = String(comp);
    E.grid.innerHTML = '';
    for (const [v, t] of comp ? [[3, '1/8'], [6, '1/16']] : [[2, '1/8'], [4, '1/16'], [8, '1/32']]) E.grid.append(new Option(t, String(v)));
  }
  E.grid.value = String(D.div);
  const W = Math.floor(E.svgBox.clientWidth);
  if (W < 200) { Tabs.need = true; return; } // hidden: drawn when the view is shown
  Tabs.need = false;
  const L = Tabs.L = tbLayout(D, W), names = tbStrNames(D), prev = tbPrevs(D);
  let s = '<g id="tbUnder"></g>';
  for (let r = 0; r < L.rows; r++) s += tbRowSvg(D, L, r, names, prev);
  s += '<g id="tbOver"></g><line id="tbPh" class="tb-ph" x1="0" x2="0" y1="0" y2="0" visibility="hidden"/>';
  E.svg.setAttribute('viewBox', `0 0 ${L.W} ${L.H}`);
  E.svg.setAttribute('width', L.W); E.svg.setAttribute('height', L.H);
  E.svg.innerHTML = s;
  E.under = E.svg.querySelector('#tbUnder'); E.over = E.svg.querySelector('#tbOver'); E.ph = E.svg.querySelector('#tbPh');
  Tabs.noteEls = [];
  for (const g of E.svg.querySelectorAll('.tb-n')) Tabs.noteEls[+g.dataset.i] = g;
  Tabs.lit = new Set();
  E.addBar.hidden = D.bars >= 400;
  tbOverlay();
  if (Tabs.playing) tbPh();
}
// what changes often: cursor, selection, loop band (no redraw of the notes)
function tbOverlay() {
  const L = Tabs.L, D = Tabs.doc, E = Tabs.el;
  if (!L || !D || !E.under) return;
  let u = '', o = '';
  const band = (a, b, cls) => {
    for (let s = a; s <= b;) {
      const row = tbRowOf(L, s), end = Math.min(b, (row + 1) * L.per * L.spb - 1);
      const x1 = tbX(L, s) - L.stepW / 2 - 2, x2 = tbX(L, end) + L.stepW / 2 + 2, y = tbYs(L, row, 0) - 11;
      u += `<rect class="${cls}" x="${f1(x1)}" y="${y}" width="${f1(x2 - x1)}" height="${L.staff + 22}" rx="4"/>`;
      s = end + 1;
    }
  };
  if (Tabs.loop) { const lp = Tabs.play && Tabs.play.loop ? Tabs.play.loop : tbLoopRange(); band(lp[0], lp[1] - 1, 'tb-loopband'); }
  if (Tabs.sel) band(Tabs.sel.a, Tabs.sel.b, 'tb-selband');
  const c = Tabs.cur, cx = tbX(L, c.s), row = tbRowOf(L, c.s), cy = tbYs(L, row, c.str);
  u += `<rect class="tb-curcol" x="${f1(cx - L.stepW / 2)}" y="${tbYs(L, row, 0) - 11}" width="${f1(L.stepW)}" height="${L.staff + 22}" rx="2.5"/>`;
  const has = tbAt(c.s, c.str) >= 0, w = has && String(D.notes[tbAt(c.s, c.str)].f).length > 1 ? 20 : 16;
  o += `<rect class="tb-cur${Tabs.typed ? ' typing' : ''}" x="${f1(cx - w / 2)}" y="${cy - 8}" width="${w}" height="16" rx="4.5"/>`;
  E.under.innerHTML = ''; E.over.innerHTML = u + o; // the bands lie over the numbers like a highlighter (see .tb-selband)
  const sel = Tabs.sel;
  Tabs.noteEls.forEach((g, i) => {
    if (!g) return;
    const n = D.notes[i];
    g.classList.toggle('sel', !!sel && n.s >= sel.a && n.s <= sel.b);
    g.classList.toggle('cur', n.s === c.s && n.str === c.str);
  });
}
function tbPalUpdate() {
  const E = Tabs.el, D = Tabs.doc;
  if (!E.durs) return;
  const ok = !!D;
  for (const b of E.durs.children) b.disabled = !ok;
  for (const b of E.techs.children) b.disabled = !ok;
  for (const b of [E.chord, E.txt, E.pdf, E.play, E.metro, E.countIn, E.loop, E.speed]) b.disabled = !ok;
  for (const b of E.sound.children) b.disabled = !ok;
  E.undo.disabled = !ok || !Tabs.undo.length; E.redo.disabled = !ok || !Tabs.redo.length;
  E.more.disabled = false;
  if (!ok) return;
  const chord = tbTargets(true), one = tbAt(Tabs.cur.s, Tabs.cur.str), n = one >= 0 ? D.notes[one] : null;
  const d = chord.length ? D.notes[chord[0]].d : Tabs.dur, w = tbDurOf(d, D.div), exact = tbDurVals(D.div).includes(d);
  const valid = new Set(tbDurs(D.div).map((x) => x.kind));
  for (const b of E.durs.children) {
    if (b === E.dot) continue;
    const k = +b.dataset.k;
    b.hidden = !valid.has(k);
    const on = exact && k === w.kind;
    b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on));
  }
  stToggle(E.dot, exact && w.dot);
  for (const b of E.techs.children) {
    const t = b.dataset.t, on = !!n && n.t.includes(t);
    stToggle(b, on);
    if (t === 'b') b.querySelector('span').textContent = on ? `${tr('Bend')} ${tbBendLabel(n.b)}` : tr('Bend');
  }
  E.chord.disabled = !TB_SHAPES.includes(D.tuning);
  E.chord.title = E.chord.disabled ? tr('Akordy sú pre štandardné ladenie (aj Eb a D o tón nižšie)') : tr('Vloží akord na miesto kurzora');
}

// ---------------- the cursor and editing ----------------
function tbTargets(chord) { // the notes a command works on: the selection, else the chord (or the note) at the cursor
  const D = Tabs.doc, sel = Tabs.sel, c = Tabs.cur, out = [];
  if (!D) return out;
  D.notes.forEach((n, i) => {
    if (sel ? n.s >= sel.a && n.s <= sel.b : n.s === c.s && (chord || n.str === c.str)) out.push(i);
  });
  return out;
}
function tbCursor(s, str, mode) { // mode: 'clear' (drop the selection), 'extend' (Shift), 'keep'
  const D = Tabs.doc;
  if (!D) return;
  const total = tbTotal(D), n = tbTun(D)[1].length;
  s = Math.max(0, Math.min(total - 1, s)); str = Math.max(0, Math.min(n - 1, str));
  if (mode === 'extend') { if (Tabs.anchor < 0) Tabs.anchor = Tabs.cur.s; Tabs.sel = { a: Math.min(Tabs.anchor, s), b: Math.max(Tabs.anchor, s) }; }
  else if (mode === 'clear') { Tabs.anchor = -1; Tabs.sel = null; }
  if (Tabs.typed && (Tabs.typed.s !== s || Tabs.typed.str !== str)) Tabs.typed = null;
  Tabs.cur = { s, str };
  tbOverlay();
  tbPalUpdate();
  if (Tabs.L) tbScrollTo(tbRowOf(Tabs.L, s));
}
function tbArrow(dir, e) {
  const D = Tabs.doc, c = Tabs.cur;
  let s;
  if (e.ctrlKey || e.metaKey || e.altKey) s = c.s + dir; // one grid step
  else if (dir > 0) { // to the next note, or one length further on
    const here = D.notes.filter((n) => n.s === c.s), len = here.length ? Math.max(...here.map((n) => n.d)) : Tabs.dur;
    const next = D.notes.find((n) => n.s > c.s);
    s = Math.min(c.s + len, next ? next.s : Infinity);
  } else {
    let prev = -1;
    for (const n of D.notes) { if (n.s >= c.s) break; prev = n.s; }
    s = Math.max(c.s - Tabs.dur, prev, 0);
    if (s >= c.s) s = c.s - 1;
  }
  if (s >= tbTotal(D) && !e.shiftKey) { // past the end: one more bar, if the last one has notes
    const spb = tbSpb(D);
    if (D.bars >= 400 || !D.notes.some((n) => n.s >= (D.bars - 1) * spb)) { tbCursor(tbTotal(D) - 1, c.str, 'clear'); return; }
    tbEdit((x) => { x.bars++; });
  }
  tbCursor(s, c.str, e.shiftKey ? 'extend' : 'clear');
}
function tbDigit(d) {
  const D = Tabs.doc, c = Tabs.cur, now = performance.now(), T = Tabs.typed;
  let f = d, merge = false;
  if (T && T.s === c.s && T.str === c.str && now - T.t < 1000 && T.v >= 1 && T.v <= 2 && T.v * 10 + d <= 24) { f = T.v * 10 + d; merge = true; }
  if (Tabs.sel) { Tabs.sel = null; Tabs.anchor = -1; }
  Tabs.typed = { s: c.s, str: c.str, v: f, t: now };
  tbEdit((x) => {
    const i = x.notes.findIndex((n) => n.s === c.s && n.str === c.str);
    if (i >= 0) { x.notes[i].f = f; x.notes[i].t = x.notes[i].t.replace('x', ''); }
    else x.notes.push({ s: c.s, str: c.str, f, d: Math.min(Tabs.dur, tbTotal(x) - c.s), t: '', b: 0 });
  }, merge);
  clearTimeout(tbDigit.t);
  tbDigit.t = setTimeout(() => { if (Tabs.typed && performance.now() - Tabs.typed.t >= 990) { Tabs.typed = null; tbOverlay(); } }, 1000);
}
function tbDelete() {
  const D = Tabs.doc, sel = Tabs.sel, c = Tabs.cur;
  Tabs.typed = null;
  if (sel) { tbEdit((x) => { x.notes = x.notes.filter((n) => n.s < sel.a || n.s > sel.b); }); return; }
  if (tbAt(c.s, c.str) >= 0) tbEdit((x) => { x.notes = x.notes.filter((n) => !(n.s === c.s && n.str === c.str)); });
  else if (D.notes.some((n) => n.s === c.s)) tbMsg('Na tejto strune nič nie je – Delete maže notu pod kurzorom (struny ↑ ↓), výber Shift+šípkami.');
}
function tbTech(ch, amount) {
  const D = Tabs.doc;
  if (!D) return;
  const idx = tbTargets(false);
  if (!idx.length) { tbMsg('Najprv napíš číslo pražca – technika sa pridá k note pod kurzorom.'); return; }
  if (ch === 'b') { // none -> full -> ½ -> 1½ -> none
    const n0 = D.notes[idx[0]], cur = n0.t.includes('b') ? n0.b : 0;
    const next = amount !== undefined ? amount : cur === 0 ? 1 : cur === 1 ? 0.5 : cur === 0.5 ? 1.5 : 0;
    tbEdit((x) => { for (const i of idx) { const n = x.notes[i]; n.t = n.t.replace('b', '') + (next ? 'b' : ''); n.b = next; } });
    return;
  }
  const allOn = idx.every((i) => D.notes[i].t.includes(ch));
  tbEdit((x) => {
    for (const i of idx) {
      const n = x.notes[i];
      if (allOn) { n.t = n.t.replace(ch, ''); continue; }
      if (n.t.includes(ch)) continue;
      n.t += ch;
      if (ch === 'l') n.t = n.t.replace('s', '');
      if (ch === 's') n.t = n.t.replace('l', '');
    }
  });
  if (!allOn && (ch === 'l' || ch === 's') && idx.some((i) => tbPrevs(D)[i] < 0)) tbMsg(ch === 'l' ? 'Hammer-on / pull-off ide z predchádzajúcej noty na tej istej strune – napíš ju pred túto.' : 'Slide bez noty pred ním sa zapíše ako nájazd (slide in).');
}
function tbDurSet(st) {
  const D = Tabs.doc;
  Tabs.dur = st;
  const idx = tbTargets(true);
  if (idx.length) tbEdit((x) => { const total = tbTotal(x); for (const i of idx) x.notes[i].d = Math.max(1, Math.min(st, total - x.notes[i].s)); });
  else if (D) tbPalUpdate();
}
function tbDurStep(dir) {
  const D = Tabs.doc, vals = tbDurVals(D.div), idx = tbTargets(true), d = idx.length ? D.notes[idx[0]].d : Tabs.dur;
  const v = dir > 0 ? vals.find((x) => x > d) : [...vals].reverse().find((x) => x < d);
  if (v) tbDurSet(v);
}
function tbDot() {
  const D = Tabs.doc;
  if (!D) return;
  const idx = tbTargets(true), d = idx.length ? D.notes[idx[0]].d : Tabs.dur, w = tbDurOf(d, D.div);
  if (w.dot) tbDurSet(w.st);
  else if (Number.isInteger(w.st * 1.5) && w.st * 1.5 <= 64) tbDurSet(w.st * 1.5);
  else tbMsg('Táto dĺžka sa v tejto mriežke nedá predĺžiť bodkou – zvoľ jemnejšiu mriežku.');
}
function tbTranspose(dir) { // Ctrl+↑/↓: a fret up or down
  const D = Tabs.doc, idx = tbTargets(true);
  if (!idx.length) return;
  if (idx.some((i) => D.notes[i].f + dir < 0 || D.notes[i].f + dir > 24)) { tbMsg('Ďalej to nejde – pražce sú od 0 do 24.'); return; }
  tbEdit((x) => { for (const i of idx) x.notes[i].f += dir; });
}
function tbMoveString(dir) { // Alt+↑/↓: the same tones on the next string (another fingering)
  const D = Tabs.doc, base = tbTun(D)[1], idx = tbTargets(false);
  if (!idx.length) return;
  const moved = new Set(idx.map((i) => D.notes[i].s * 8 + D.notes[i].str)), keys = new Set(D.notes.map((n) => n.s * 8 + n.str));
  const out = [];
  for (const i of idx) {
    const n = D.notes[i], str = n.str + dir;
    if (str < 0 || str >= base.length) { tbMsg('Tam už struna nie je.'); return; }
    const f = base[n.str] + n.f - base[str];
    if (f < 0 || f > 24 || (keys.has(n.s * 8 + str) && !moved.has(n.s * 8 + str))) { tbMsg('Ten istý tón sa na tú strunu nezmestí.'); return; }
    out.push([i, str, f]);
  }
  tbEdit((x) => { for (const [i, str, f] of out) { x.notes[i].str = str; x.notes[i].f = f; } });
  tbCursor(Tabs.cur.s, Tabs.cur.str + dir, 'keep');
}
function tbCopy(cut) {
  const D = Tabs.doc, sel = Tabs.sel || { a: Tabs.cur.s, b: Tabs.cur.s };
  const notes = D.notes.filter((n) => n.s >= sel.a && n.s <= sel.b);
  if (!notes.length) { tbMsg(Tabs.sel ? 'Vo výbere nie sú žiadne noty.' : 'Na tomto mieste nie sú noty – výber urobíš Shift+šípkami alebo ťahaním myšou.'); return; }
  Tabs.clip = { len: sel.b - sel.a + 1, notes: notes.map((n) => ({ ...n, s: n.s - sel.a })) };
  if (cut) tbEdit((x) => { x.notes = x.notes.filter((n) => n.s < sel.a || n.s > sel.b); });
  tbMsg(tr(cut ? 'Vystrihnuté ({n} nôt) – vlož ich Ctrl+V na miesto kurzora.' : 'Skopírované ({n} nôt) – vlož ich Ctrl+V na miesto kurzora.', { n: notes.length }));
}
function tbPaste() {
  const C = Tabs.clip;
  if (!C) { tbMsg('Najprv niečo skopíruj: vyber takty (Shift+šípky alebo myšou) a stlač Ctrl+C.'); return; }
  const at = Tabs.cur.s;
  tbEdit((x) => {
    const spb = tbSpb(x), need = Math.ceil((at + C.len) / spb), nStr = tbTun(x)[1].length;
    if (need > x.bars) x.bars = Math.min(400, need);
    x.notes = x.notes.filter((n) => n.s < at || n.s >= at + C.len);
    for (const n of C.notes) if (n.str < nStr) x.notes.push({ ...n, s: at + n.s });
  });
  tbCursor(Math.min(at + C.len, tbTotal(Tabs.doc) - 1), Tabs.cur.str, 'clear');
}
function tbBarAt() { return Math.floor(Tabs.cur.s / tbSpb(Tabs.doc)); }
function tbInsertBar(bar) {
  tbEdit((x) => { const spb = tbSpb(x); if (x.bars >= 400) return; for (const n of x.notes) if (n.s >= bar * spb) n.s += spb; x.bars++; });
}
function tbDeleteBar(bar) {
  const D = Tabs.doc;
  if (D.bars <= 1) { tbEdit((x) => { x.notes = []; }); return; }
  tbEdit((x) => { const spb = tbSpb(x), a = bar * spb, b = a + spb; x.notes = x.notes.filter((n) => n.s < a || n.s >= b); for (const n of x.notes) if (n.s >= b) n.s -= spb; x.bars--; });
}
function tbRemap(x, div) { // the same music on another grid
  if (div === x.div) return;
  const f = div / x.div, total = x.bars * x.beats * div, seen = new Set(), out = [];
  for (const n of x.notes) {
    const s = Math.round(n.s * f), k = s * 8 + n.str;
    if (s >= total || seen.has(k)) continue;
    seen.add(k);
    out.push({ ...n, s, d: Math.max(1, Math.min(64, Math.round(n.d * f))) });
  }
  x.notes = out; x.div = div;
  Tabs.cur.s = Math.round(Tabs.cur.s * f);
  Tabs.dur = Math.max(1, Math.round(Tabs.dur * f));
}
function tbSetMeter(beats, compound) {
  Tabs.sel = null; Tabs.anchor = -1;
  tbEdit((x) => {
    if (compound !== (x.div % 3 === 0)) tbRemap(x, compound ? (x.div <= 2 ? 3 : 6) : (x.div === 3 ? 2 : 4));
    const length = tbTotal(x), end = Math.max(0, ...x.notes.map((n) => n.s + n.d)); // the music keeps its length, the bar lines move
    x.beats = beats;
    x.bars = Math.max(1, Math.ceil(Math.max(end, length) / tbSpb(x)));
  });
  if (!tbDurVals(Tabs.doc.div).includes(Tabs.dur)) { const q = tbDurs(Tabs.doc.div).find((y) => y.kind === 0); Tabs.dur = q ? q.st : Tabs.doc.div; }
  tbPalUpdate();
}
function tbSetGrid(div) {
  Tabs.sel = null; Tabs.anchor = -1;
  tbEdit((x) => { tbRemap(x, div); });
  if (!tbDurVals(div).includes(Tabs.dur)) { const q = tbDurs(div).find((y) => y.kind === 0); Tabs.dur = q ? q.st : div; }
  tbPalUpdate();
}
function tbSetTuning(t) {
  const D = Tabs.doc, n = TB_TUNINGS[t][1].length, lost = D.notes.filter((x) => x.str >= n).length;
  tbEdit((x) => { x.tuning = t; });
  if (lost) tbMsg(tr('Basa má 4 struny – {n} nôt na 5. a 6. strune sa odstránilo (Ctrl+Z ich vráti).', { n: lost }));
}
function tbInsertChord(shape, name) {
  const D = Tabs.doc, c = Tabs.cur;
  tbEdit((x) => {
    x.notes = x.notes.filter((n) => n.s !== c.s);
    const d = Math.min(Tabs.dur, tbTotal(x) - c.s);
    shape.forEach((f, str) => { if (f >= 0) x.notes.push({ s: c.s, str, f, d, t: '', b: 0 }); });
  });
  tbMsg(tr('Akord {name} – šípkou → ideš ďalej.', { name }));
  const next = c.s + Tabs.dur;
  if (next < tbTotal(D)) tbCursor(next, c.str, 'clear');
}
function tbLoopRange() { // whole bars: the selection's, else the cursor's
  const D = Tabs.doc, spb = tbSpb(D), a = Tabs.sel ? Tabs.sel.a : Tabs.cur.s, b = Tabs.sel ? Tabs.sel.b : Tabs.cur.s;
  return [Math.floor(a / spb) * spb, Math.min(tbTotal(D), (Math.floor(b / spb) + 1) * spb)];
}
function tbLoopToggle() {
  Tabs.loop = !Tabs.loop;
  tbPrefs(); tbTransport(); tbOverlay();
  if (Tabs.loop) { const [a, b] = tbLoopRange(), spb = tbSpb(Tabs.doc); tbMsg(tr('Slučka: takty {a}–{b}. Iné takty vyber Shift+šípkami alebo myšou.', { a: a / spb + 1, b: b / spb })); }
  tbRestart();
}

// ---------------- mouse ----------------
function tbHit(e) {
  const L = Tabs.L, D = Tabs.doc;
  if (!L || !D) return null;
  const r = Tabs.el.svg.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
  const row = Math.max(0, Math.min(L.rows - 1, Math.floor(y / (L.sysH + TB_GAP))));
  const yIn = y - tbTop(L, row), str = Math.max(0, Math.min(L.n - 1, Math.round((yIn - TB_TOP) / TB_SP)));
  const col = Math.max(0, Math.min(L.per - 1, Math.floor((x - TB_LEFT) / L.barW)));
  const bar = Math.min(D.bars - 1, row * L.per + col);
  const st = Math.max(0, Math.min(L.spb - 1, Math.floor((x - TB_LEFT - (bar - row * L.per) * L.barW - L.padL) / L.stepW)));
  return { s: bar * L.spb + st, str, row };
}
function tbDown(e) {
  const h = tbHit(e);
  if (!h || e.button !== 0) return;
  e.preventDefault();
  tbFocus();
  Tabs.el.svg.setPointerCapture(e.pointerId);
  if (e.shiftKey) { tbCursor(h.s, h.str, 'extend'); Tabs.drag = { from: Tabs.anchor }; return; }
  tbCursor(h.s, h.str, 'clear');
  Tabs.anchor = h.s;
  Tabs.drag = { from: h.s };
}
function tbMove(e) {
  if (!Tabs.drag) return;
  const h = tbHit(e);
  if (!h) return;
  if (h.s === Tabs.drag.from && !Tabs.sel) return;
  Tabs.anchor = Tabs.drag.from;
  tbCursor(h.s, h.str, 'extend');
}
function tbUp() { Tabs.drag = null; }
function tbContext(e) {
  const h = tbHit(e), D = Tabs.doc;
  if (!h) return;
  e.preventDefault();
  if (!Tabs.sel || h.s < Tabs.sel.a || h.s > Tabs.sel.b) tbCursor(h.s, h.str, 'clear');
  const i = tbAt(Tabs.cur.s, Tabs.cur.str), n = i >= 0 ? D.notes[i] : null, any = !!Tabs.sel || !!n;
  const bar = tbBarAt(), base = tbTun(D)[1];
  const items = [{ head: Tabs.sel ? tr('Výber: takty {a}–{b}', { a: Math.floor(Tabs.sel.a / tbSpb(D)) + 1, b: Math.floor(Tabs.sel.b / tbSpb(D)) + 1 }) : tr('Takt {bar} · struna {s} ({name})', { bar: bar + 1, s: Tabs.cur.str + 1, name: tbStrNames(D)[Tabs.cur.str] }) }];
  if (any) {
    for (const [ch, , , , name, key] of TB_TECH) {
      if (ch === 'b') {
        for (const [b, l] of [[1, tr('plný')], [0.5, '½'], [1.5, '1½']]) items.push({ label: `${tr('Bend')} ${l}`, key: b === 1 ? key : '', on: !!n && n.t.includes('b') && n.b === b, act: () => tbTech('b', n && n.t.includes('b') && n.b === b ? 0 : b) });
      } else items.push({ label: tr(name), key, on: !!n && n.t.includes(ch), act: () => tbTech(ch) });
    }
    items.push('-');
  }
  items.push({ label: tr('Kopírovať'), key: 'Ctrl+C', disabled: !any, act: () => tbCopy(false) },
    { label: tr('Vystrihnúť'), key: 'Ctrl+X', disabled: !any, act: () => tbCopy(true) },
    { label: tr('Prilepiť'), key: 'Ctrl+V', disabled: !Tabs.clip, act: tbPaste },
    { label: tr(Tabs.sel ? 'Zmazať výber' : 'Zmazať notu'), key: 'Delete', danger: true, disabled: !any, act: tbDelete }, '-',
    { label: tr('Hrať od tohto taktu'), act: () => { if (Tabs.playing) stCmd('tab-stop'); tbStart(bar * tbSpb(D), Tabs.countIn); } },
    { label: tr('Vložiť prázdny takt sem'), act: () => tbInsertBar(bar) },
    { label: tr('Zmazať takt {n}', { n: bar + 1 }), danger: true, act: () => tbDeleteBar(bar) });
  if (base.length && n && !Tabs.sel) items.splice(1, 0, { label: tr('Tón: {name}', { name: TB_NN[(base[n.str] + (D.capo || 0) + n.f) % 12] + (Math.floor((base[n.str] + (D.capo || 0) + n.f) / 12) - 1) }), disabled: true, act: () => {} });
  stMenu(e.clientX, e.clientY, items);
}

// ---------------- menus ----------------
function tbMoreMenu(btn) {
  const r = btn.getBoundingClientRect(), D = Tabs.doc, bar = D ? tbBarAt() : 0;
  stMenu(r.left, r.bottom + 6, [
    { label: tr('Z nahrávky v štúdiu…'), hint: tr('Vitrium vypočuje tóny gitary a zapíše ich'), act: () => tbRecMenu(btn) },
    { label: tr('Duplikovať'), disabled: !D, act: tbDuplicate },
    { label: tr('Premenovať'), disabled: !D, act: tbRename }, '-',
    { head: tr('Takty') },
    { label: tr('Pridať takt na koniec'), disabled: !D, act: () => tbEdit((x) => { x.bars = Math.min(400, x.bars + 1); }) },
    { label: tr('Vložiť takt pred takt {n}', { n: bar + 1 }), disabled: !D, act: () => tbInsertBar(bar) },
    { label: tr('Zmazať takt {n}', { n: bar + 1 }), disabled: !D, danger: true, act: () => tbDeleteBar(bar) }, '-',
    { label: tr('Priečinok s tabmi'), disabled: !(Studio.st && Studio.st.tabsDir) || !Tabs.names.length, act: () => stCmd('reveal', { file: Studio.st.tabsDir }) },
    { label: tr('Zmazať tab'), disabled: !D, danger: true, act: tbDelete },
  ]);
}
function tbRecMenu(btn) {
  const r = btn.getBoundingClientRect(), P = Studio.st && Studio.st.proj;
  const clips = P ? P.clips.filter((k) => { const t = stTrack(k.track); return k.type === 'audio' && t && ['guitar', 'bass', 'audio'].includes(t.kind); }) : [];
  const items = [{ head: tr('Projekt „{name}“', { name: P ? P.name : '' }) }];
  for (const k of clips.slice(0, 14)) { const t = stTrack(k.track); items.push({ label: k.name || tr('Nahrávka'), hint: `${t.name} · ${stClock(k.start)} · ${stClock(k.loop || k.len)}`, icon: stIcon(t.kind), act: () => tbFromClip(k.id) }); }
  if (!clips.length) items.push({ label: tr('V projekte nie je nahrávka gitary'), hint: tr('Nahraj ju v Štúdiu a vráť sa sem'), disabled: true, act: () => {} });
  items.push('-', { label: tr('Najlepšie ide čistý zvuk a jednotlivé tóny (nie akordy).'), disabled: true, act: () => {} });
  stMenu(r.left, r.bottom + 6, items, 'st-menu-wide');
}
function tbChordMenu(btn) {
  const r = btn.getBoundingClientRect(), items = [];
  for (const [group, list] of TB_CHORDS) {
    items.push({ head: tr(group) });
    for (const [name, shape] of list) items.push({ label: name, hint: [...shape].reverse().map((f) => (f < 0 ? 'x' : f)).join(''), act: () => tbInsertChord(shape, name) });
  }
  stMenu(r.left, r.bottom + 6, items, 'tb-chords');
}
function tbFromClip(id) {
  const k = stClipById(id);
  stMsg(tr('Počúvam „{name}“ a zapisujem tóny…', { name: k ? k.name : '' }));
  stCmd('tab-from-clip', { id }).then((r) => {
    if (!r || !r.doc) return;
    if (Studio.view !== 'tabs') stShowView('tabs');
    tbSetDoc(r.doc);
    tbMsg(tr('Hotovo: „{name}“ – {n} tónov. Prepis z nahrávky nie je dokonalý, skontroluj ho a uprav.', { name: r.doc.name, n: r.doc.notes.length }));
  });
}

// ---------------- playing ----------------
function tbStart(from, countIn) {
  const D = Tabs.doc;
  if (!D) return;
  if (!running) { tbMsg('Najprv zapni zvuk – tab hrá cez zvukovku.', true); return; }
  const loop = Tabs.loop ? tbLoopRange() : null;
  if (loop && (from < loop[0] || from >= loop[1])) from = loop[0];
  const beatSec = 60 / (D.bpm * Tabs.speed);
  Tabs.play = { stepSec: beatSec / D.div, beatSec, from, loop, beats: D.beats, total: tbTotal(D) };
  Tabs.step = from; Tabs.followRow = -1;
  tbSave();
  stCmd('tab-play', { doc: D, speed: Tabs.speed, metro: Tabs.metro, countIn: !!countIn, loop, from, amp: Tabs.amp }).then((r) => { if (!r && !Tabs.playing) { Tabs.play = null; tbTransport(); } });
}
function tbPlay() {
  if (!Tabs.doc) return;
  if (Tabs.playing) { stCmd('tab-stop'); return; }
  const spb = tbSpb(Tabs.doc);
  tbStart(Math.floor(Tabs.cur.s / spb) * spb, Tabs.countIn);
}
function tbRestart() { // a setting changed while playing: carry on from the current bar with it
  if (!Tabs.playing || !Tabs.play || !Tabs.doc) return;
  const spb = tbSpb(Tabs.doc);
  tbStart(Math.floor(Math.max(0, Tabs.step) / spb) * spb, false);
}
function tbPos(d) { // "studio" events while a tab plays (d), or null when the studio plays / stopped
  if (!d) {
    if (!Tabs.playing) return;
    Tabs.playing = false; Tabs.count = false; Tabs.play = null; Tabs.step = -1;
    tbLit(-1); tbPh(); tbTransport(); tbOverlay();
    return;
  }
  Tabs.playing = !!d.playing; Tabs.count = !!d.count; Tabs.pos = d.pos; Tabs.posT = performance.now();
  if (!Tabs.play && Tabs.doc) { const b = 60 / Tabs.doc.bpm; Tabs.play = { stepSec: b / Tabs.doc.div, beatSec: b, from: 0, loop: null, beats: Tabs.doc.beats, total: tbTotal(Tabs.doc) }; }
  tbTransport();
  if (Tabs.playing && !Tabs.raf) Tabs.raf = requestAnimationFrame(tbLoop);
}
function tbLoop() {
  Tabs.raf = 0;
  const P = Tabs.play;
  if (!Tabs.playing || !P) return;
  const t = Tabs.pos + (performance.now() - Tabs.posT) / 1000;
  let step = t / P.stepSec;
  if (P.loop && step >= P.loop[1]) step = P.loop[0] + ((step - P.loop[0]) % (P.loop[1] - P.loop[0]));
  Tabs.step = step;
  const E = Tabs.el;
  if (Tabs.count) { // the count-in bar before the first note
    const k = Math.floor((t - (P.from * P.stepSec - P.beats * P.beatSec)) / P.beatSec) + 1;
    E.count.textContent = Math.max(1, Math.min(P.beats, k));
    E.count.classList.add('on');
  } else if (E.count.textContent) { E.count.textContent = ''; E.count.classList.remove('on'); }
  tbPh();
  tbLit(Tabs.count ? -1 : step);
  if (!Tabs.count && Tabs.L) tbFollow(tbRowOf(Tabs.L, Math.floor(step)));
  Tabs.raf = requestAnimationFrame(tbLoop);
}
function tbPh() { // the playhead line
  const L = Tabs.L, ph = Tabs.el.ph;
  if (!ph) return;
  if (!L || !Tabs.playing || Tabs.count || Tabs.step < 0 || Tabs.step >= L.total) { ph.setAttribute('visibility', 'hidden'); return; }
  const row = tbRowOf(L, Math.floor(Tabs.step)), x = f1(tbX(L, Tabs.step - 0.5));
  ph.setAttribute('x1', x); ph.setAttribute('x2', x);
  ph.setAttribute('y1', tbYs(L, row, 0) - 14); ph.setAttribute('y2', tbYs(L, row, L.n - 1) + 14);
  ph.setAttribute('visibility', 'visible');
}
function tbLit(step) { // the numbers that sound right now light up
  const D = Tabs.doc, now = new Set();
  if (D && step >= 0) for (let i = 0; i < D.notes.length; i++) { const n = D.notes[i]; if (n.s > step) break; if (step < n.s + Math.max(1, n.d)) now.add(i); }
  for (const i of Tabs.lit) if (!now.has(i) && Tabs.noteEls[i]) Tabs.noteEls[i].classList.remove('on');
  for (const i of now) if (!Tabs.lit.has(i) && Tabs.noteEls[i]) Tabs.noteEls[i].classList.add('on');
  Tabs.lit = now;
}
function tbFollow(row) {
  if (row === Tabs.followRow) return;
  Tabs.followRow = row;
  tbScrollTo(row, true);
}
function tbScrollTo(row, smooth) { // keep a line of the sheet in view
  const E = Tabs.el, L = Tabs.L;
  if (!L || !E.sheet) return;
  const top = E.svg.getBoundingClientRect().top - E.sheet.getBoundingClientRect().top + E.sheet.scrollTop + tbTop(L, row);
  const view = E.sheet.clientHeight, cur = E.sheet.scrollTop;
  if (top - 8 < cur) E.sheet.scrollTo({ top: Math.max(0, top - 24), behavior: smooth ? 'smooth' : 'auto' });
  else if (top + L.sysH + 8 > cur + view) E.sheet.scrollTo({ top: top + L.sysH - view + 24, behavior: smooth ? 'smooth' : 'auto' });
}
function tbTransport() {
  const E = Tabs.el;
  if (!E.play) return;
  const on = Tabs.playing;
  E.play.innerHTML = on ? ST_SVG.stop : ST_SVG.play;
  E.play.classList.toggle('on', on);
  E.play.classList.toggle('nosound', !running);
  const t = tr(on ? 'Zastaviť (medzerník)' : running ? 'Prehrať od taktu s kurzorom (medzerník)' : 'Zvuk je vypnutý – zapni ho hore tlačidlom Zapnúť, tab hrá cez zvukovku.');
  E.play.title = t; E.play.setAttribute('aria-label', t);
  stToggle(E.metro, Tabs.metro); stToggle(E.countIn, Tabs.countIn); stToggle(E.loop, Tabs.loop);
  for (const b of E.sound.children) { const sel = (b.dataset.v === 'amp') === Tabs.amp; b.classList.toggle('sel', sel); b.setAttribute('aria-pressed', String(sel)); }
  if (document.activeElement !== E.speed) E.speed.value = Math.round(Tabs.speed * 100);
  E.speedV.textContent = Math.round(Tabs.speed * 100) + ' %';
  if (!Tabs.count && E.count.textContent) { E.count.textContent = ''; E.count.classList.remove('on'); }
}

// ---------------- export ----------------
async function tbTxt() {
  if (!Tabs.doc) return;
  await tbFlush();
  const r = await stCmd('tab-text', { doc: Tabs.doc });
  if (r && r.name) tbMsg(tr('Uložené: {name}', { name: r.name }));
}
const TB_PRINT_CSS = `body{font-family:"Segoe UI",Arial,sans-serif;color:#141414;margin:0}header{text-align:center;margin:0 0 16px}
h1{font-family:Georgia,"Times New Roman",serif;font-weight:400;font-size:27px;margin:0;letter-spacing:.01em}.artist{font-size:14px;margin:4px 0 0;color:#333}
.info{font-size:10.5px;color:#555;margin:7px 0 0;letter-spacing:.02em}svg.row{display:block;margin:0 auto;break-inside:avoid;page-break-inside:avoid}
.tb-str{stroke:#9b9b9b;stroke-width:.8}.tb-bl{stroke:#444;stroke-width:1}.tb-blb{fill:#222}.tb-bn{font-size:8.5px;fill:#888}
.tb-sn{font-size:10px;fill:#444;text-anchor:middle;font-weight:600}.tb-clef{font-weight:800;fill:#222;text-anchor:middle}.tb-ko{fill:#fff}
.tb-n text{font-size:11.5px;font-weight:700;fill:#111;text-anchor:middle}.tb-n.dead text{fill:#555}
.tb-arc,.tb-slide,.tb-tech,.tb-vib,.tb-pml,.tb-stem,.tb-flag{fill:none;stroke:#222;stroke-width:1}.tb-pml{stroke-dasharray:3 2}
.tb-arrow,.tb-beam,.tb-dot{fill:#222}.tb-whole{fill:none;stroke:#222;stroke-width:1.1}.tb-tl{font-size:9px;fill:#222;text-anchor:middle;font-weight:700}
.tb-pm{font-size:9px;font-weight:700;fill:#222}footer{margin-top:20px;font-size:9px;color:#999;text-align:center}`;
function tbInfoText(D) {
  return [`${tr('Ladenie')}: ${tr(tbTun(D)[0])}`, D.capo ? tr('Kapodaster: {n}. pražec', { n: D.capo }) : '', `♩ = ${D.bpm}`, tbMeter(D)].filter(Boolean).join('  ·  ');
}
function tbPrintHtml(D) {
  const W = 690, L = tbLayout(D, W), names = tbStrNames(D), prev = tbPrevs(D);
  let rows = '';
  for (let r = 0; r < L.rows; r++) rows += `<svg class="row" xmlns="http://www.w3.org/2000/svg" viewBox="0 ${tbTop(L, r)} ${W} ${L.sysH}" width="${W}" height="${L.sysH}">${tbRowSvg(D, L, r, names, prev)}</svg>`;
  const title = stEsc(D.title || D.name);
  return `<!DOCTYPE html><html lang="${I18N.lang}"><head><meta charset="utf-8"><title>${title}</title><style>${TB_PRINT_CSS}</style></head><body><header><h1>${title}</h1>`
    + `${D.artist ? `<p class="artist">${stEsc(D.artist)}</p>` : ''}<p class="info">${stEsc(tbInfoText(D))}</p></header>${rows}<footer>${stEsc(tr('Zapísané vo Vitriu'))}</footer></body></html>`;
}
async function tbPdf() {
  const D = Tabs.doc;
  if (!D) return;
  await tbFlush();
  const html = tbPrintHtml(D);
  tbMsg('Pripravujem PDF…');
  const r = await livePost('/api/pdf', { name: D.name, html }).catch((e) => ({ ok: false, error: e.message }));
  if (r.ok) tbMsg(tr('Uložené: {name}', { name: r.name }));
  else if (r.fallback) { // not in the desktop app: the browser's print dialog ("Save as PDF")
    const w = window.open('', '_blank', 'width=820,height=1000');
    if (!w) { tbMsg('Prehliadač zablokoval okno na tlač – povoľ vyskakovacie okná.', true); return; }
    w.document.open(); w.document.write(html); w.document.close();
    setTimeout(() => { w.focus(); w.print(); }, 300);
    tbMsg('V okne tlače vyber „Uložiť ako PDF“.');
  } else tbMsg(r.error || 'PDF sa nepodarilo vytvoriť.', true);
}

// ---------------- keyboard ----------------
function tbKey(e) {
  if (Studio.view !== 'tabs') return;
  const tag = (e.target && e.target.tagName) || '';
  if (/^(INPUT|SELECT|TEXTAREA)$/.test(tag) || (e.target && e.target.isContentEditable) || document.querySelector('dialog[open]') || !$('#settings').hidden || Studio.menu) return;
  const k = e.key, lk = k.toLowerCase(), mod = e.ctrlKey || e.metaKey, D = Tabs.doc;
  if (k === ' ') { e.preventDefault(); tbPlay(); return; }
  if (!D) return;
  if (mod && !e.altKey) {
    if (lk === 'z') { e.preventDefault(); tbUndo(e.shiftKey); }
    else if (lk === 'y') { e.preventDefault(); tbUndo(true); }
    else if (lk === 'c') { e.preventDefault(); tbCopy(false); }
    else if (lk === 'x') { e.preventDefault(); tbCopy(true); }
    else if (lk === 'v') { e.preventDefault(); tbPaste(); }
    else if (lk === 'a') { e.preventDefault(); Tabs.anchor = 0; Tabs.sel = { a: 0, b: tbTotal(D) - 1 }; tbOverlay(); tbPalUpdate(); }
    else if (lk === 's') { e.preventDefault(); tbSave().then(() => tbMsg('Uložené.')); }
    else if (k === 'ArrowUp' || k === 'ArrowDown') { e.preventDefault(); tbTranspose(k === 'ArrowUp' ? 1 : -1); }
    else if (k === 'ArrowLeft' || k === 'ArrowRight') { e.preventDefault(); tbArrow(k === 'ArrowRight' ? 1 : -1, e); }
    else if (k === 'Home') { e.preventDefault(); tbCursor(0, Tabs.cur.str, 'clear'); }
    else if (k === 'End') { e.preventDefault(); const last = D.notes.length ? D.notes[D.notes.length - 1].s : 0; tbCursor(last, Tabs.cur.str, 'clear'); }
    return;
  }
  const digit = /^(?:Digit|Numpad)([0-9])$/.exec(e.code);
  if (digit && !e.altKey) { e.preventDefault(); tbDigit(+digit[1]); return; }
  if (k === 'ArrowLeft' || k === 'ArrowRight') { e.preventDefault(); tbArrow(k === 'ArrowRight' ? 1 : -1, e); return; }
  if (k === 'ArrowUp' || k === 'ArrowDown') {
    e.preventDefault();
    const dir = k === 'ArrowUp' ? -1 : 1;
    if (e.altKey) tbMoveString(dir); else tbCursor(Tabs.cur.s, Tabs.cur.str + dir, 'keep');
    return;
  }
  if (k === 'Delete' || k === 'Backspace') { e.preventDefault(); tbDelete(); return; }
  if (k === 'Escape') { if (Tabs.sel || Tabs.typed) { Tabs.sel = null; Tabs.anchor = -1; Tabs.typed = null; tbOverlay(); tbPalUpdate(); } return; }
  if (k === 'Home') { e.preventDefault(); tbCursor(tbBarAt() * tbSpb(D), Tabs.cur.str, e.shiftKey ? 'extend' : 'clear'); return; }
  if (k === 'End') { e.preventDefault(); tbCursor((tbBarAt() + 1) * tbSpb(D) - 1, Tabs.cur.str, e.shiftKey ? 'extend' : 'clear'); return; }
  if (e.code === 'NumpadAdd' || k === '+' || e.code === 'BracketRight') { e.preventDefault(); tbDurStep(1); return; }
  if (e.code === 'NumpadSubtract' || k === '-' || e.code === 'BracketLeft') { e.preventDefault(); tbDurStep(-1); return; }
  if (e.code === 'Period' || e.code === 'NumpadDecimal') { e.preventDefault(); tbDot(); return; }
  if (e.altKey) return;
  const tech = { h: 'l', p: 'l', s: 's', b: 'b', v: 'v', m: 'm', x: 'x' }[lk];
  if (tech) { e.preventDefault(); tbTech(tech); return; }
  if (lk === 'l') { e.preventDefault(); tbLoopToggle(); }
}
