// ---------------- MIDI control ----------------
// A MIDI footswitch, pedalboard or controller drives Vitrium: pedal on/off, any knob (CC 0-127 sweeps its range),
// an expression pedal (volume, wah that switches itself on), presets (Program Change or a switch), looper, tuner,
// tap tempo. Right-click a control to assign it ("MIDI learn"); Settings -> MIDI shows the list. Kept apart from
// the sound: presets do not carry it. build.py splices this file into app.js at //@MIDI@ (it shares app.js's scope).
const K_MIDI = 'gitamp.midi.v1';
const MIDI_T = new Map(); // target id -> { kind: 'val' | 'sw' | 'act', group, label, ... }
const Midi = {
  cfg: { on: true, ch: 0, pc: 'user', maps: [], granted: false },
  acc: null, asking: false, hooked: new WeakSet(), last: new Map(), learn: null,
  vol: 1, wahT: 0, seen: '', devT: 0, refreshQ: false,
};
try {
  const o = JSON.parse(LS.get(K_MIDI) || 'null');
  if (o && typeof o === 'object') {
    Object.assign(Midi.cfg, o);
    Midi.cfg.maps = Array.isArray(o.maps) ? o.maps.filter((m) => m && typeof m.src === 'string' && typeof m.t === 'string') : [];
  }
} catch (e) { /* ignore broken storage */ }
function midiSave() { LS.set(K_MIDI, JSON.stringify(Midi.cfg)); }

function midiTarget(id, o) { MIDI_T.set(id, o); }
function midiName(id) { const t = MIDI_T.get(id); return t ? (t.group ? tr(t.group) + ' – ' : '') + tr(t.label) : id; }
function midiLearnOn(elm, id) { if (elm) elm.addEventListener('contextmenu', (e) => { e.preventDefault(); e.stopPropagation(); midiLearn(id); }); }
// every knob made with an id registers itself here (see makeKnob)
function midiKnob(w, mid, label, fromN, apply, render) {
  midiTarget(mid.id, { kind: 'val', group: mid.group, label, fromN, apply, render, qset: mid.qset });
  midiLearnOn(w, mid.id);
}
const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
function midiSrcText(src) {
  const [k, n] = src.split(':'), v = +n;
  if (k === 'cc') return 'CC ' + v;
  if (k === 'pc') return 'PC ' + (v + 1);
  return tr('Nota {n}', { n: NOTE_NAMES[v % 12] + (Math.floor(v / 12) - 1) });
}
function midiRefresh() {
  if (Midi.refreshQ) return;
  Midi.refreshQ = true;
  requestAnimationFrame(() => { Midi.refreshQ = false; refreshAll(); });
}
const presetText = () => { const o = $('#presetSel').selectedOptions[0]; return o ? o.textContent : ''; };

function midiBuiltins() {
  const act = (id, group, label, run) => midiTarget(id, { kind: 'act', group, label, run });
  act('a:prev', '', 'Predošlá predvoľba', () => { stepPreset(-1); return presetText(); });
  act('a:next', '', 'Ďalšia predvoľba', () => { stepPreset(1); return presetText(); });
  act('a:tuner', '', 'Ladička', () => { $('#tunerBtn').click(); return tr('Ladička') + ' ' + tr(tunerOn ? 'zap.' : 'vyp.'); });
  act('a:mute', '', 'Stlmiť', () => { $('#muteBtn').click(); return tr(muted ? 'Stlmené' : 'Zvuk zapnutý'); });
  act('a:tap', 'Delay', 'Tap tempo', () => { tapDelay(); return tr('Delay: {ms} ms', { ms: Math.round(state.delay.time) }); });
  act('a:loop', 'Looper', 'Nahrávať / prehrávať', () => { loopSend('main'); });
  act('a:loopstop', 'Looper', 'Stop', () => { loopSend('stop'); });
  act('a:loopclr', 'Looper', 'Vymazať', () => { loopSend('clear'); });
  act('a:rec', '', 'Nahrávanie zap. / vyp.', () => { if (running || Rec.on) toggleRec(); });
  act('a:pplay', '', 'Prehrávač: hrať / pauza', () => {
    if (!PLY.len) return tr('Prehrávač: žiadna skladba');
    plPlay(!PLY.play); return tr(PLY.play ? 'Prehrávač hrá' : 'Prehrávač stojí');
  });
  act('a:slnext', 'Setlist', 'Ďalšia pesnička', () => slStep(1));
  act('a:slprev', 'Setlist', 'Predošlá pesnička', () => slStep(-1));
  SCENE_L.forEach((L, i) => act('a:scene' + i, 'Scény', 'Scéna ' + L, () => { sceneGo(i); return tr('Scéna {s}', { s: sceneLabel(i) }); }));
  act('a:scenenext', 'Scény', 'Ďalšia scéna', () => {
    const S = state.scenes; let j = (S.cur + 1) % SCENE_N; // only scenes that exist (A always does)
    while (j !== S.cur && !S.list[j]) j = (j + 1) % SCENE_N;
    sceneGo(j); return tr('Scéna {s}', { s: sceneLabel(state.scenes.cur) });
  });
  // expression pedal: volume after everything (not saved), wah that switches itself on and off at the heel
  midiTarget('v:vol', { kind: 'val', group: 'Expression pedál', label: 'Volume pedál', set: (x) => { Midi.vol = x < 0.004 ? 0 : Math.pow(x, 2.5); sendParams(); } });
  midiTarget('v:wah', { kind: 'val', group: 'Expression pedál', label: 'Wah (sám sa zapne)', set: midiWah });
  midiTarget('v:whammy', { kind: 'val', group: 'Expression pedál', label: 'Whammy (pedál Pitch sa zapne v režime Whammy)', set: midiWhammy });
  // dual amp: B on / off, and Mix A-B on a pedal (a morph from one amp to the other)
  midiTarget('sw:amp2', { kind: 'sw', group: 'Zosilňovač', label: 'Dva zosilňovače', run: () => { state.amp2.on = !state.amp2.on; changed(true); refreshAll(); return tr('Dva zosilňovače') + ' ' + tr(state.amp2.on ? 'zap.' : 'vyp.'); } });
  midiTarget('v:ampmix', { kind: 'val', group: 'Expression pedál', label: 'Mix zosilňovačov A–B', set: (x) => { state.amp2.mix = Math.round(x * 100); changed(false); midiRefresh(); } });
}
function midiWhammy(x) { // an expression pedal as the whammy foot: the Pitch pedal switches to whammy mode and on
  state.pitch.pos = Math.round(x * 1000) / 100;
  if (state.pitch.mode !== 'whammy' || !state.pitch.on) { state.pitch.mode = 'whammy'; state.pitch.on = true; changed(false); midiRefresh(); }
  else changed(false);
  const k = MIDI_T.get('k:pitch.pos'); if (k) k.render();
}
function midiWah(x) {
  state.wah.pedal = Math.round(x * 1000) / 100; changed(false);
  const k = MIDI_T.get('k:wah.pedal'); if (k) k.render();
  clearTimeout(Midi.wahT);
  if (x > 0.04 && !state.wah.on) { state.wah.on = true; changed(false); midiRefresh(); }
  else if (x <= 0.04 && state.wah.on) {
    Midi.wahT = setTimeout(() => { if (state.wah.pedal <= 0.4 && state.wah.on) { state.wah.on = false; changed(false); midiRefresh(); } }, 600);
  }
}

// ---------------- incoming messages ----------------
function midiStart(user) {
  if (!Midi.cfg.on || Midi.acc || Midi.asking || !navigator.requestMIDIAccess) return;
  Midi.denied = false;
  if (!user && !LIVE_APP && !Midi.cfg.granted) return; // a web browser asks first: only once the user turned MIDI on
  Midi.asking = true;
  navigator.requestMIDIAccess().then((acc) => {
    Midi.acc = acc;
    if (!Midi.cfg.granted) { Midi.cfg.granted = true; midiSave(); }
    acc.addEventListener('statechange', midiHook);
    midiHook();
  }).catch(() => { Midi.denied = true; status('MIDI nie je povolené – povoľ ho v prehliadači pri adrese stránky.', true); })
    .finally(() => { Midi.asking = false; midiDevs(); });
}
function midiHook() {
  for (const inp of Midi.acc.inputs.values()) {
    if (Midi.hooked.has(inp)) continue;
    Midi.hooked.add(inp);
    inp.addEventListener('midimessage', (e) => midiMsg(e.data)); // the studio's keyboard handler keeps working too
    if (inp.open) inp.open().catch(() => { /* busy in another program */ });
  }
  midiDevs();
}
function midiMsg(data) {
  const st = data[0];
  if (!Midi.cfg.on || !(st >= 0x80 && st < 0xf0)) return; // clock, active sensing and sysex are not for us
  const cmd = st & 0xf0, ch = (st & 15) + 1, a = data[1] & 127, b = (data[2] | 0) & 127;
  if (Midi.cfg.ch && ch !== Midi.cfg.ch) return;
  if (cmd !== 0xb0 && cmd !== 0x90 && cmd !== 0xc0) return; // note off, aftertouch, pitch bend
  midiSeen(cmd === 0xb0 ? tr('CC {n} = {v}', { n: a, v: b }) : cmd === 0xc0 ? 'PC ' + (a + 1) : midiSrcText('n:' + a), ch);
  if (Midi.learn) { midiLearnGot(cmd, a, b); if (cmd === 0xb0) Midi.last.set('cc:' + a, b); return; }
  if (cmd === 0xc0) {
    const maps = Midi.cfg.maps.filter((m) => m.src === 'pc:' + a);
    if (maps.length) maps.forEach((m) => midiRun(m, 127, -1)); else midiProgram(a);
    return;
  }
  if (cmd === 0x90 && b === 0) return; // note on with velocity 0 = note off
  const src = (cmd === 0xb0 ? 'cc:' : 'n:') + a, prev = Midi.last.has(src) ? Midi.last.get(src) : -1;
  if (cmd === 0xb0) Midi.last.set(src, b);
  for (const m of Midi.cfg.maps.slice()) if (m.src === src) midiRun(m, cmd === 0xb0 ? b : 127, cmd === 0xb0 ? prev : -1);
}
function midiRun(m, v, prev) {
  const t = MIDI_T.get(m.t);
  if (!t) return;
  if (t.kind === 'val') {
    if (!m.src.startsWith('cc:')) return;
    const x = v / 127;
    if (t.set) t.set(x);
    else { const val = t.fromN(x); if (t.qset) { t.qset(val); t.render(); } else t.apply(val); }
    return;
  }
  // a switch: a momentary button acts when pressed (its value goes over 63), a latching one on every change
  const fire = m.sw === 'latch' ? v !== prev : v >= 64 && prev < 64;
  if (!fire) return;
  const msg = t.run();
  status('MIDI: ' + (typeof msg === 'string' && msg ? msg : midiName(m.t)));
}
function midiProgram(n) {
  if (Midi.cfg.pc === 'off') return;
  const list = Midi.cfg.pc === 'all' ? [...$('#presetSel').options].map((o) => o.value) : userPresets().map((p, i) => 'u:' + i);
  const v = list[n];
  if (!v) { status(tr('MIDI: predvoľba č. {n} neexistuje.', { n: n + 1 }), true); return; }
  if (v !== presetSel) selectPreset(v);
  status('MIDI: ' + presetText());
}

// ---------------- MIDI learn ----------------
function midiLearn(id) {
  const t = MIDI_T.get(id);
  if (!t) return;
  if (!Midi.cfg.on) { Midi.cfg.on = true; midiSave(); $('#midiChk').checked = true; }
  midiStart(true);
  const cur = Midi.cfg.maps.filter((m) => m.t === id);
  Midi.learn = { id, wait: -1, timer: 0 };
  $('#midiDlgName').textContent = midiName(id);
  $('#midiDlgText').textContent = tr(t.kind === 'val' ? 'Pohni gombíkom alebo expression pedálom na MIDI ovládači.' : 'Stlač tlačidlo na MIDI pedalboarde alebo ovládači.');
  $('#midiDlgGot').textContent = cur.length ? tr('Teraz: {src}', { src: cur.map((m) => midiSrcText(m.src)).join(', ') }) : midiDevText();
  $('#midiDlgDel').hidden = !cur.length;
  $('#midiDlg').showModal();
}
function midiLearnGot(cmd, a, b) {
  const L = Midi.learn, t = MIDI_T.get(L.id), got = $('#midiDlgGot');
  if (L.wait >= 0) { // a CC button was pressed: if it lets go (value under 64) it is momentary
    if (cmd === 0xb0 && a === L.wait && b < 64) midiLearnDone('cc:' + a, 'mom');
    return;
  }
  if (cmd === 0xb0) {
    if (t.kind === 'val') { midiLearnDone('cc:' + a); return; }
    if (b < 64) { midiLearnDone('cc:' + a, 'latch'); return; } // a latching switch going off
    L.wait = a; got.textContent = tr('CC {n} – zisťujem, či je to tlačidlo alebo prepínač…', { n: a });
    L.timer = setTimeout(() => midiLearnDone('cc:' + a, 'latch'), 1200);
    return;
  }
  if (t.kind === 'val') { if (cmd === 0x90 && b === 0) return; got.textContent = tr('Toto je tlačidlo – na plynulé ovládanie pohni gombíkom alebo pedálom (CC).'); return; }
  if (cmd === 0x90 && b > 0) midiLearnDone('n:' + a);
  else if (cmd === 0xc0) midiLearnDone('pc:' + a);
}
function midiLearnDone(src, sw) {
  const id = Midi.learn.id;
  Midi.cfg.maps = Midi.cfg.maps.filter((m) => m.t !== id).concat(sw ? { src, t: id, sw } : { src, t: id });
  midiSave(); midiLearnEnd(); midiRenderMaps();
  status(tr('MIDI: {src} ovláda „{name}“.', { src: midiSrcText(src), name: midiName(id) }));
}
function midiLearnEnd() {
  if (Midi.learn) clearTimeout(Midi.learn.timer);
  Midi.learn = null;
  const d = $('#midiDlg'); if (d.open) d.close();
}

// ---------------- settings ----------------
function midiDevText() {
  if (!navigator.requestMIDIAccess) return tr('Tento prehliadač nevie MIDI.');
  if (!Midi.cfg.on) return tr('MIDI ovládanie je vypnuté.');
  if (!Midi.acc) return tr(Midi.asking ? 'Pripájam MIDI…' : Midi.denied ? 'MIDI nie je povolené – povoľ ho v prehliadači pri adrese stránky.' : 'MIDI sa pripojí, keď niečo priradíš.');
  const names = [...Midi.acc.inputs.values()].filter((i) => i.state !== 'disconnected').map((i) => i.name);
  return names.length ? tr('Pripojené: {list}', { list: names.join(', ') }) : tr('Žiadne MIDI zariadenie – pripoj pedalboard alebo ovládač cez USB.');
}
function midiSeen(what, ch) {
  Midi.seen = tr('Posledná správa: {what} (kanál {ch})', { what, ch });
  if (!setOpen || Midi.devT) return;
  Midi.devT = setTimeout(() => { Midi.devT = 0; midiDevs(); }, 120);
}
function midiDevs() {
  const p = $('#midiDevs');
  if (p) p.textContent = midiDevText() + (Midi.seen && Midi.cfg.on ? ' • ' + Midi.seen : '');
}
function midiRenderMaps() {
  const box = $('#midiMaps');
  box.innerHTML = '';
  if (!Midi.cfg.maps.length) { box.append(el('p', 'set-note', 'Zatiaľ nič nie je priradené.')); return; }
  Midi.cfg.maps.forEach((m, i) => {
    const t = MIDI_T.get(m.t), row = el('div', 'midimap');
    const src = el('b'); src.textContent = midiSrcText(m.src);
    const name = el('span'); name.textContent = midiName(m.t);
    row.append(src, name);
    if (t && t.kind !== 'val' && m.src.startsWith('cc:')) {
      const s = options(el('select'), [['mom', 'Tlačidlo'], ['latch', 'Prepínač']]);
      s.value = m.sw === 'latch' ? 'latch' : 'mom'; s.title = tr('Tlačidlo pošle správu pri stlačení aj pustení, prepínač drží polohu');
      s.setAttribute('aria-label', tr('Druh tlačidla'));
      s.addEventListener('change', () => { m.sw = s.value; midiSave(); });
      row.append(s);
    }
    const x = el('button', 'small-btn', '✕'); x.type = 'button';
    x.title = tr('Zrušiť priradenie'); x.setAttribute('aria-label', tr('Zrušiť priradenie') + ': ' + name.textContent);
    x.addEventListener('click', () => { Midi.cfg.maps.splice(i, 1); midiSave(); midiRenderMaps(); });
    row.append(x);
    box.append(row);
  });
}
function midiSetup() {
  midiBuiltins();
  const chk = $('#midiChk'), ch = $('#midiCh'), pc = $('#midiPc'), add = $('#midiAddSel');
  options(ch, [['0', 'Všetky']].concat(Array.from({ length: 16 }, (_, i) => [String(i + 1), String(i + 1)])));
  chk.checked = Midi.cfg.on; ch.value = String(Midi.cfg.ch || 0); pc.value = Midi.cfg.pc;
  chk.addEventListener('change', () => { Midi.cfg.on = chk.checked; midiSave(); if (Midi.cfg.on) midiStart(true); midiDevs(); });
  ch.addEventListener('change', () => { Midi.cfg.ch = +ch.value; midiSave(); });
  pc.addEventListener('change', () => { Midi.cfg.pc = pc.value; midiSave(); });
  const groups = [['sw:', 'Pedále zap. / vyp.'], ['a:scene', 'Scény'], ['k:', 'Gombíky'], ['v:', 'Expression pedál'], ['a:', 'Predvoľby, looper a ďalšie']];
  groups.forEach(([pre, label]) => {
    const g = el('optgroup'); g.label = tr(label);
    for (const id of MIDI_T.keys()) if (id.startsWith(pre) && !(pre === 'a:' && id.startsWith('a:scene'))) g.append(textOpt(midiName(id), id));
    add.append(g);
  });
  add.setAttribute('aria-label', tr('Čo ovládať'));
  $('#midiAddBtn').addEventListener('click', () => midiLearn(add.value));
  $('#midiDlgCancel').addEventListener('click', midiLearnEnd);
  $('#midiDlg').addEventListener('cancel', (e) => { e.preventDefault(); midiLearnEnd(); });
  $('#midiDlgDel').addEventListener('click', () => {
    const id = Midi.learn && Midi.learn.id;
    Midi.cfg.maps = Midi.cfg.maps.filter((m) => m.t !== id); midiSave(); midiLearnEnd(); midiRenderMaps();
  });
  [['#pPrev', 'a:prev'], ['#pNext', 'a:next'], ['#tunerBtn', 'a:tuner'], ['#muteBtn', 'a:mute']].forEach(([s, id]) => midiLearnOn($(s), id));
  midiRenderMaps(); midiDevs();
  midiStart(false);
}
