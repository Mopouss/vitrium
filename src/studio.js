// ===================== Vitrium Studio – the page side (views "Štúdio" and "Taby") =====================
// The engine (live/studio.mjs) owns the project and plays it; the page draws it and sends commands
// (POST /api/studio). Events: "studioState" (the whole project after every change) and "studio" (playhead and
// meters ~10x per second; the page moves the playhead smoothly in between).
// build.py splices three files into app.js at //@STUDIO@ (they share app.js's scope, in this order):
//   studio_dock.js – the editors under the timeline (clip, drum steps, piano roll, track effects, library, mix)
//   studio_tabs.js – the guitar tab editor (view "Taby")
//   studio.js      – this file: views, transport, track heads, the timeline, keyboard and MIDI; starts it all
// From app.js: $, tr, ask, livePost, liveSend, LIVE, LIVE_APP, Live, running, presetSel, FACTORY, userPresets,
// presetParams, applyPresetParams, state, dirty.
const Studio = {
  st: null, sel: 0, selTrack: 0, selMark: 0, peaks: new Map(), pending: new Set(), colors: new Map(),
  playing: false, rec: false, count: false, pos: 0, posT: 0, meters: [], mDisp: [], meterEls: new Map(),
  view: 'amp', zoom: 60, drag: null, raf: 0, recFrom: 0, recTrack: 0, hover: null, hoverKey: '', badges: new Map(), flags: [],
  typing: false, octave: 4, vel: 0.8, held: new Map(), midi: null, midiAsked: false, midiNotes: new Map(), liveQ: null,
  theme: null, menu: null, drop: null, keyLabels: null,
};
// the ruler: marker lane (0..ST_MK), loop strip (ST_MK..ST_LPB), bar numbers (ST_LPB..ST_RULER); then one lane per track
const ST_MK = 16, ST_LPB = 30, ST_RULER = 46, ST_LANE = 74, ST_ADD = 46, ST_HEAD = 16;
const ST_KINDS = ['guitar', 'bass', 'voice', 'keys', 'drums', 'fx', 'audio'];
const ST_KIND = {
  guitar: { c: '#ffb547', n: 'Gitara', d: 'nahrávaš cez zosilňovač' },
  bass: { c: '#bf5af2', n: 'Basa', d: 'cez zosilňovač, s basovou predvoľbou' },
  voice: { c: '#ff6482', n: 'Hlas', d: 'mikrofón, efekty a autotune' },
  keys: { c: '#32d74b', n: 'Klávesy', d: 'klavír, organ, syntezátory – myšou, klávesnicou PC alebo MIDI' },
  drums: { c: '#5ac8fa', n: 'Bicie', d: 'hotové rytmy podľa žánru alebo vlastné' },
  fx: { c: '#ffd60a', n: 'Efekty', d: 'činely, whoosh, riser, impact…' },
  audio: { c: '#64d2ff', n: 'Zvuk', d: 'prázdna stopa na zvuk alebo súbor' },
};
const ST_ICON = {
  guitar: '<path d="M10 17.4c-1.3 0-6.5-6.4-6.5-10.1C3.5 4.6 6.3 2.6 10 2.6s6.5 2 6.5 4.7c0 3.7-5.2 10.1-6.5 10.1z"/><path d="M10 6.2v4.6"/>',
  bass: '<path d="M4.4 7.6a4.5 4.5 0 0 1 9-.3c0 4.7-3.7 8.3-9 10.2"/><circle cx="5.7" cy="7.7" r="1.5" fill="currentColor"/><circle cx="16.3" cy="5.3" r=".6" fill="currentColor"/><circle cx="16.3" cy="9.7" r=".6" fill="currentColor"/>',
  voice: '<rect x="7" y="2.4" width="6" height="10" rx="3"/><path d="M4.4 9.6a5.6 5.6 0 0 0 11.2 0M10 15.2v2.6M7.2 17.8h5.6"/>',
  keys: '<rect x="2.6" y="4" width="14.8" height="12" rx="1.6"/><path d="M7.5 10.6V16M12.5 10.6V16"/><path d="M6.1 4h2.8v6.6H6.1zM11.1 4h2.8v6.6h-2.8z" fill="currentColor"/>',
  drums: '<ellipse cx="10" cy="9.4" rx="6.6" ry="2.6"/><path d="M3.4 9.4v4.8c0 1.5 3 2.7 6.6 2.7s6.6-1.2 6.6-2.7V9.4M4.8 2.8l4 5M15.2 2.8l-4 5"/>',
  fx: '<path d="M8.6 2.8l1.6 4.4 4.4 1.6-4.4 1.6-1.6 4.4L7 10.4 2.6 8.8 7 7.2zM15 12.2l.8 2.1 2.1.8-2.1.8-.8 2.1-.8-2.1-2.1-.8 2.1-.8z"/>',
  audio: '<path d="M2.8 10h1.4M5.8 7v6M8.8 3.6v12.8M11.8 6.6v6.8M14.8 4.8v10.4M17.4 10h-.4"/>',
};
const stIcon = (k, cls) => `<svg class="st-ki${cls ? ' ' + cls : ''}" viewBox="0 0 20 20" aria-hidden="true">${ST_ICON[k] || ST_ICON.audio}</svg>`;
const ST_SVG = { // small UI glyphs
  more: '<svg viewBox="0 0 20 20" aria-hidden="true"><circle cx="4.5" cy="10" r="1.6"/><circle cx="10" cy="10" r="1.6"/><circle cx="15.5" cy="10" r="1.6"/></svg>',
  play: '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M6 3.6v12.8c0 .6.7 1 1.2.7l10-6.4c.5-.3.5-1.1 0-1.4l-10-6.4C6.7 2.6 6 3 6 3.6z"/></svg>',
  pause: '<svg viewBox="0 0 20 20" aria-hidden="true"><rect x="4.5" y="3.5" width="4" height="13" rx="1"/><rect x="11.5" y="3.5" width="4" height="13" rx="1"/></svg>',
  stop: '<svg viewBox="0 0 20 20" aria-hidden="true"><rect x="4.5" y="4.5" width="11" height="11" rx="2"/></svg>',
};

// ---------------- small helpers ----------------
const stEsc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
function stA(c, a) { // '#rrggbb' + alpha -> rgba()
  const m = /^#([0-9a-f]{6})$/i.exec(String(c).trim());
  if (!m) return c;
  const v = parseInt(m[1], 16);
  return `rgba(${v >> 16},${(v >> 8) & 255},${v & 255},${a})`;
}
function stShift(hex, n) { // the n-th track of one kind: a neighbouring shade of the kind's colour
  const v = parseInt(hex.slice(1), 16), r = (v >> 16) / 255, g = ((v >> 8) & 255) / 255, b = (v & 255) / 255;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2, d = mx - mn;
  let h = 0, s = 0;
  if (d) { s = d / (1 - Math.abs(2 * l - 1)); h = 60 * (mx === r ? ((g - b) / d + 6) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4); }
  h = (h + (n % 2 ? 1 : -1) * 18 * Math.ceil(n / 2) + 720) % 360;
  const l2 = Math.max(0.45, Math.min(0.76, l + (n % 2 ? 0.07 : -0.05)));
  const c = (1 - Math.abs(2 * l2 - 1)) * s, x = c * (1 - Math.abs((h / 60) % 2 - 1)), m = l2 - c / 2;
  const [r1, g1, b1] = h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x];
  const hx = (u) => Math.round(Math.max(0, Math.min(1, u + m)) * 255).toString(16).padStart(2, '0');
  return '#' + hx(r1) + hx(g1) + hx(b1);
}
function stTrackColor(t) {
  const base = (ST_KIND[t.kind] || ST_KIND.audio).c;
  let n = 0;
  for (const x of Studio.st.proj.tracks) { if (x.id === t.id) break; if (x.kind === t.kind) n++; }
  return n ? stShift(base, n) : base;
}
const stDb = (v) => (v <= -60 ? '−∞' : (v > 0 ? '+' : '') + (Math.round(v * 10) / 10).toString().replace('-', '−') + ' dB');
const stClock = (t) => { t = Math.max(0, t); const m = Math.floor(t / 60), s = t - 60 * m; return `${m}:${s.toFixed(1).padStart(4, '0')}`; };
const stTrack = (id) => Studio.st && Studio.st.proj.tracks.find((t) => t.id === id);
const stClipById = (id) => Studio.st && Studio.st.proj.clips.find((k) => k.id === id);
const stToggle = (b, on) => { if (!b) return; b.classList.toggle('on', !!on); b.setAttribute('aria-pressed', String(!!on)); };
const stCanRec = (t) => !!t && t.kind !== 'drums' && t.kind !== 'fx';
const stFits = (k, t) => !!t && (k.type === 'drums' ? t.kind === 'drums' : k.type === 'notes' ? t.kind === 'keys' : t.kind !== 'drums' && t.kind !== 'keys');
function stTheme() { // colours for the canvases, read once per theme
  const key = document.documentElement.dataset.theme || 'glass';
  if (Studio.theme && Studio.theme.key === key) return Studio.theme;
  const css = getComputedStyle(document.documentElement), v = (n, d) => css.getPropertyValue(n).trim() || d;
  Studio.theme = { key, accent: v('--accent', '#ffb547'), accent2: v('--accent2', '#ffd58f'), text: v('--text', '#f5f3f0'), led: v('--led', '#ff453a'),
    r: Math.max(2, Math.min(6, parseFloat(v('--r-sm', '11')) || 6)), font: getComputedStyle(document.body).fontFamily || 'system-ui, sans-serif',
    gothic: key === 'gothic' };
  return Studio.theme;
}

function stCmd(op, extra) {
  return livePost('/api/studio', { op, ...(extra || {}) }).then((r) => {
    if (!r.ok) { stMsg(r.error || tr('neznáma chyba'), true); return null; }
    stApply(r);
    return r;
  }).catch((e) => { stMsg(e.message, true); return null; });
}
function stMsg(text, err) {
  const m = $('#stMsg');
  m.textContent = text ? tr(text) : '';
  m.classList.toggle('err', !!err);
  clearTimeout(stMsg.t);
  if (text) stMsg.t = setTimeout(() => { m.textContent = ''; m.classList.remove('err'); }, err ? 9000 : 6000);
  if (Studio.view === 'tabs' && typeof tbMsg === 'function') tbMsg(text, err);
}

// ---------------- switching between the amp, the studio and the tabs ----------------
function stShowView(v) {
  Studio.view = v;
  document.body.classList.toggle('v-studio', v === 'studio');
  document.body.classList.toggle('v-tabs', v === 'tabs');
  $('#studio').hidden = v !== 'studio';
  $('#tabs').hidden = v !== 'tabs';
  for (const b of document.querySelectorAll('#views button')) { const on = b.dataset.v === v; b.classList.toggle('sel', on); b.setAttribute('aria-selected', String(on)); }
  try { localStorage.setItem('vitrium.view', v); } catch (e) { /* ignore */ }
  if (v !== 'studio') stTypingSet(false);
  stMenuClose();
  stCmd('view', { v }).then(() => {
    if (v === 'studio') { requestAnimationFrame(stResize); if (LIVE_APP) stMidi(); }
    if (v === 'tabs') tbShown();
  });
}

// ---------------- engine events ----------------
function studioListen(es) {
  es.addEventListener('studioState', (e) => stApply(JSON.parse(e.data)));
  es.addEventListener('studio', (e) => {
    const d = JSON.parse(e.data);
    if (d.mode === 'tab') { tbPos(d); return; }
    tbPos(null); // a tab that played has stopped
    const wasRec = Studio.rec;
    Studio.playing = d.playing; Studio.rec = d.rec; Studio.count = d.count; Studio.pos = d.pos; Studio.posT = performance.now();
    if (d.meters) Studio.meters = d.meters;
    if (d.rec && !wasRec && Studio.st) { Studio.recFrom = Studio.st.proj.cursor; Studio.recTrack = Studio.st.proj.arm; }
    stTransportView();
    stMeters();
    if (Studio.playing) stLoop(); else { stDraw(); dkTick(); }
  });
}
function stApply(s) {
  if (!s || !s.proj) return;
  const first = !Studio.st || Studio.st.proj.name !== s.proj.name;
  Studio.st = s;
  const P = s.proj;
  if (Studio.drag && Studio.drag.done) Studio.drag = null; // the clip that was dragged is now really there
  if (first) {
    Studio.zoom = P.zoom || 60; Studio.sel = 0; Studio.selMark = 0;
    Studio.selTrack = P.arm || (P.tracks[0] ? P.tracks[0].id : 0);
    $('#stZoom').value = stZoomToSlider(Studio.zoom);
    Studio.peaks.clear();
  }
  if (!s.playing || s.mode === 'tab') { Studio.pos = P.cursor; Studio.playing = false; Studio.rec = false; Studio.count = false; }
  if (Studio.sel && !P.clips.some((k) => k.id === Studio.sel)) Studio.sel = 0;
  if (Studio.selMark && !P.marks.some((m) => m.id === Studio.selMark)) Studio.selMark = 0;
  if (!stTrack(Studio.selTrack)) Studio.selTrack = P.arm || (P.tracks[0] ? P.tracks[0].id : 0);
  Studio.colors = new Map(P.tracks.map((t) => [t.id, stTrackColor(t)]));
  // project list
  const sel = $('#stProj');
  const names = s.projects.includes(P.name) ? s.projects : [P.name, ...s.projects];
  if (sel.dataset.list !== names.join('\n')) {
    sel.innerHTML = '';
    for (const n of names) sel.append(new Option(n, n));
    sel.dataset.list = names.join('\n');
  }
  sel.value = P.name;
  if (document.activeElement !== $('#stBpm')) $('#stBpm').value = P.bpm;
  $('#stBeats').value = String(P.beats);
  stToggle($('#stMetro'), P.metro);
  stToggle($('#stCount'), P.countIn);
  stToggle($('#stLoop'), P.loop.on && P.loop.b - P.loop.a >= 0.1);
  $('#stUndo').disabled = !s.canUndo; $('#stRedo').disabled = !s.canRedo;
  for (const k of P.clips) if (k.type === 'audio' && !Studio.peaks.has(k.file)) stLoadPeaks(k.file);
  if (s.tabs) tbList(s.tabs);
  stHeads();
  stTransportView();
  stResize();
  dkRender();
  if (LIVE_APP && Studio.view === 'studio' && P.tracks.some((t) => t.kind === 'keys' || t.kind === 'drums')) stMidi();
}
async function stLoadPeaks(file) {
  if (Studio.pending.has(file)) return;
  Studio.pending.add(file);
  try {
    const r = await fetch('/api/studio/peaks?file=' + encodeURIComponent(file), { cache: 'no-store' });
    if (r.ok) Studio.peaks.set(file, new Uint8Array(await r.arrayBuffer()));
  } catch (e) { /* drawn without a waveform */ }
  Studio.pending.delete(file);
  stDraw();
}

// ---------------- track heads (left column) ----------------
function stHeads() {
  const box = $('#stHeads'), s = Studio.st, P = s.proj;
  const sig = P.tracks.map((t) => t.id + t.kind).join(',');
  if (box.dataset.sig !== sig) { // rebuild only when tracks were added, removed, moved or changed kind
    box.dataset.sig = sig;
    box.innerHTML = '';
    const rh = document.createElement('div');
    rh.className = 'st-rulerhead';
    rh.innerHTML = `<span title="${tr('Dvojklik v páse = nová značka (Intro, Refrén…)')}">${tr('Značky')}</span><span title="${tr('Ťahaj v páse = nastaviť slučku')}">${tr('Slučka')}</span><span>${tr('Takty')}</span>`;
    box.append(rh);
    Studio.meterEls = new Map();
    for (const t of P.tracks) box.append(stHead(t));
    const add = document.createElement('div');
    add.className = 'st-addrow';
    add.innerHTML = `<button id="stAddTrack" class="st-add" aria-haspopup="menu"><span aria-hidden="true">+</span> ${tr('Stopa')}</button><small>${tr('{n} z 16', { n: P.tracks.length })}</small>`;
    add.querySelector('button').onclick = (e) => stAddTrackMenu(e.currentTarget);
    box.append(add);
    box.append(Object.assign(document.createElement('i'), { className: 'st-dropline' }));
  }
  $('#stAddTrack').disabled = P.tracks.length >= 16;
  const anySolo = P.tracks.some((x) => x.solo);
  for (const t of P.tracks) {
    const h = box.querySelector(`.st-head[data-id="${t.id}"]`);
    if (!h) continue;
    h.style.setProperty('--tc', Studio.colors.get(t.id));
    const nm = h.querySelector('.st-name'); if (document.activeElement !== nm) nm.value = t.name;
    stToggle(h.querySelector('.st-arm'), P.arm === t.id);
    stToggle(h.querySelector('.st-mute'), t.mute);
    stToggle(h.querySelector('.st-solo'), t.solo);
    const vol = h.querySelector('.st-vol'); if (document.activeElement !== vol) vol.value = t.vol;
    h.querySelector('.st-volv').textContent = stDb(t.vol);
    const pan = h.querySelector('.st-pan'); if (document.activeElement !== pan) pan.value = t.pan;
    h.classList.toggle('muted', t.mute || (anySolo && !t.solo));
    h.classList.toggle('sel', t.id === Studio.selTrack);
    h.classList.toggle('armed', P.arm === t.id && stCanRec(t));
  }
}
function stHead(t) {
  const h = document.createElement('div'), id = t.id, kind = ST_KIND[t.kind] || ST_KIND.audio;
  h.className = 'st-head'; h.dataset.id = id;
  const arm = stCanRec(t) ? `<button class="st-arm" title="${tr('Nahrávať na túto stopu')}" aria-label="${tr('Nahrávať na túto stopu')}"><i></i></button>` : '<span class="st-arm st-arm-off" aria-hidden="true"></span>';
  h.innerHTML = `<div class="st-hrow"><button class="st-kind" title="${tr('{kind} – ťahaj hore/dole = presunúť stopu', { kind: tr(kind.n) })}" aria-label="${tr(kind.n)}">${stIcon(t.kind)}</button>
      <input class="st-name" maxlength="30" spellcheck="false" aria-label="${tr('Názov stopy')}">${arm}
      <button class="st-ms st-mute" title="${tr('Stlmiť stopu')}">M</button><button class="st-ms st-solo" title="${tr('Sólo – počuť len túto stopu')}">S</button>
      <button class="st-more" title="${tr('Ďalšie možnosti stopy')}" aria-label="${tr('Ďalšie možnosti stopy')}" aria-haspopup="menu">${ST_SVG.more}</button></div>
    <div class="st-hrow st-mix"><input class="st-vol" type="range" min="-60" max="6" step="0.5" aria-label="${tr('Hlasitosť')}" title="${tr('Hlasitosť (dvojklik = 0 dB)')}"><output class="st-volv"></output>
      <input class="st-pan" type="range" min="-1" max="1" step="0.05" aria-label="${tr('Panoráma')}" title="${tr('Panoráma (dvojklik = stred)')}"></div>
    <div class="st-meter" aria-hidden="true"><i></i></div>`;
  Studio.meterEls.set(id, h.querySelector('.st-meter i'));
  const armB = h.querySelector('button.st-arm');
  if (armB) armB.onclick = () => stCmd('arm', { id });
  const nm = h.querySelector('.st-name');
  nm.onchange = () => stCmd('track-set', { id, name: nm.value.trim() || tr(kind.n) });
  nm.onkeydown = (e) => { if (e.key === 'Enter' || e.key === 'Escape') nm.blur(); };
  h.querySelector('.st-mute').onclick = () => { const tt = stTrack(id); if (tt) stCmd('track-set', { id, mute: !tt.mute }); };
  h.querySelector('.st-solo').onclick = () => { const tt = stTrack(id); if (tt) stCmd('track-set', { id, solo: !tt.solo }); };
  h.querySelector('.st-more').onclick = (e) => { const r = e.currentTarget.getBoundingClientRect(); stTrackMenu(id, r.left, r.bottom + 4); };
  const vol = h.querySelector('.st-vol'), pan = h.querySelector('.st-pan');
  vol.oninput = () => { h.querySelector('.st-volv').textContent = stDb(+vol.value); const tt = stTrack(id); if (tt) tt.vol = +vol.value; liveSend('st-vol-' + id, () => livePost('/api/studio', { op: 'track-set', id, vol: +vol.value, quiet: true })); };
  vol.ondblclick = () => { vol.value = 0; vol.oninput(); };
  pan.oninput = () => { const tt = stTrack(id); if (tt) tt.pan = +pan.value; liveSend('st-pan-' + id, () => livePost('/api/studio', { op: 'track-set', id, pan: +pan.value, quiet: true })); };
  pan.ondblclick = () => { pan.value = 0; pan.oninput(); };
  h.addEventListener('pointerdown', (e) => { if (!e.target.closest('button, input[type=range]')) stSelectTrack(id, true); }); // the name field selects too (heads are not rebuilt)
  h.addEventListener('contextmenu', (e) => { if (e.target.closest('input')) return; e.preventDefault(); stTrackMenu(id, e.clientX, e.clientY); });
  stHeadDrag(h, h.querySelector('.st-kind'), id);
  return h;
}
function stHeadDrag(h, grip, id) { // drag the kind icon up/down to move the track
  grip.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    e.preventDefault();
    grip.setPointerCapture(e.pointerId);
    const P = Studio.st.proj, from = P.tracks.findIndex((t) => t.id === id), y0 = e.clientY, line = $('#stHeads .st-dropline');
    let to = from, moved = false;
    const move = (ev) => {
      const dy = ev.clientY - y0;
      if (!moved && Math.abs(dy) < 4) return;
      moved = true;
      h.classList.add('dragging');
      h.style.transform = `translateY(${dy}px)`;
      to = Math.max(0, Math.min(P.tracks.length - 1, from + Math.round(dy / ST_LANE)));
      line.style.display = 'block';
      line.style.top = (ST_RULER + (to > from ? to + 1 : to) * ST_LANE - 1) + 'px';
    };
    const up = () => {
      grip.removeEventListener('pointermove', move); grip.removeEventListener('pointerup', up); grip.removeEventListener('pointercancel', up);
      h.classList.remove('dragging'); h.style.transform = ''; line.style.display = '';
      if (!moved) { stSelectTrack(id, true); return; }
      if (to !== from) stCmd('track-move', { id, to });
    };
    grip.addEventListener('pointermove', move); grip.addEventListener('pointerup', up); grip.addEventListener('pointercancel', up);
  });
}
function stSelectTrack(id, open) {
  if (Studio.selTrack !== id) { Studio.selTrack = id; stHeads(); stDraw(); }
  if (open) { Dock.tab = 'track'; }
  dkRender();
}
function stSelectClip(id, open) {
  const k = stClipById(id);
  Studio.sel = id;
  if (k && Studio.selTrack !== k.track) { Studio.selTrack = k.track; stHeads(); }
  if (open !== false) Dock.tab = 'clip';
  dkRender();
  stDraw();
}
function stTrackMenu(id, x, y) {
  const P = Studio.st.proj, t = stTrack(id), i = P.tracks.findIndex((q) => q.id === id);
  if (!t) return;
  stSelectTrack(id, false);
  stMenu(x, y, [
    { head: t.name },
    { label: tr('Zvuk a efekty stopy'), act: () => { Dock.tab = 'track'; dkRender(); } },
    stCanRec(t) ? { label: tr('Nahrávať na túto stopu'), on: P.arm === id, act: () => stCmd('arm', { id }) } : null,
    { label: tr('Premenovať'), act: () => { const nm = $(`#stHeads .st-head[data-id="${id}"] .st-name`); if (nm) { nm.focus(); nm.select(); } } },
    '-',
    { label: tr('Posunúť vyššie'), disabled: i <= 0, act: () => stCmd('track-move', { id, to: i - 1 }) },
    { label: tr('Posunúť nižšie'), disabled: i >= P.tracks.length - 1, act: () => stCmd('track-move', { id, to: i + 1 }) },
    '-',
    { label: tr('Zmazať stopu'), danger: true, act: () => stDeleteTrack(id) },
  ]);
}
function stDeleteTrack(id) {
  const has = Studio.st.proj.clips.some((k) => k.track === id);
  if (!has) { stCmd('track-del', { id }); return; }
  ask({ title: tr('Zmazať stopu „{name}“?', { name: stTrack(id).name }), text: tr('Zmažú sa aj jej klipy. Dá sa to vrátiť tlačidlom Späť.'), ok: tr('Zmazať'), danger: true })
    .then((ok) => { if (ok) stCmd('track-del', { id }); });
}
function stAddTrackMenu(btn) {
  const r = btn.getBoundingClientRect(), P = Studio.st.proj;
  stMenu(r.left, r.bottom + 6, [{ head: tr('Nová stopa') }, ...ST_KINDS.map((k) => ({
    icon: `<span class="st-mi" style="--tc:${ST_KIND[k].c}">${stIcon(k)}</span>`, label: tr(ST_KIND[k].n), hint: tr(ST_KIND[k].d),
    act: () => {
      const same = P.tracks.filter((t) => t.kind === k).length, name = tr(ST_KIND[k].n) + (same ? ' ' + (same + 1) : '');
      stCmd('track-add', { kind: k, name }).then((res) => {
        if (!res || !res.id) return;
        Studio.selTrack = res.id;
        Dock.tab = k === 'fx' ? 'lib' : 'track';
        if (k === 'fx') Dock.libTab = 'fx';
        stHeads(); dkRender(); stDraw();
        if (k === 'keys') stMsg('Klávesy: hraj myšou v klipe, klávesnicou PC (tlačidlo Klávesnica) alebo MIDI klávesami. Dvojklik na stopu = nový klip s notami.');
        if (k === 'drums') stMsg('Bicie: vyber rytmus v Knižnici alebo dvojklikni na stopu a naklikaj vlastný.');
      });
    },
  }))], 'st-menu-wide');
}

// ---------------- meters ----------------
const stMeterPos = (v) => (v <= 0.0005 ? 0 : Math.max(0, Math.min(1, 1 + 20 * Math.log10(v) / 54))); // −54..0 dB
function stMeters() {
  if (!Studio.st) return;
  const m = Studio.meters || [], disp = Studio.mDisp;
  Studio.st.proj.tracks.forEach((t, i) => {
    const v = m[2 + i] || 0;
    disp[i] = Math.max(v, (disp[i] || 0) * 0.55);
    const el = Studio.meterEls.get(t.id);
    if (el) el.style.transform = `scaleX(${(1 - stMeterPos(disp[i])).toFixed(3)})`;
  });
  dkMeters(m);
  clearTimeout(stMeters.t);
  stMeters.t = setTimeout(() => { Studio.meters = []; Studio.mDisp.fill(0); for (const el of Studio.meterEls.values()) el.style.transform = 'scaleX(1)'; dkMeters([]); }, 400);
}

// ---------------- transport ----------------
function stNow() { // playhead in seconds, moved smoothly between the engine's updates
  if (!Studio.playing) return Studio.pos;
  return Studio.pos + (performance.now() - Studio.posT) / 1000;
}
function stTransportView() {
  const s = Studio.st;
  const play = $('#stPlay');
  play.classList.toggle('on', Studio.playing && !Studio.rec);
  play.innerHTML = Studio.playing ? ST_SVG.pause : ST_SVG.play;
  play.title = tr(Studio.playing ? 'Zastaviť (medzerník)' : 'Prehrať (medzerník)');
  $('#stRec').classList.toggle('on', Studio.rec);
  $('#stRec').title = tr(Studio.rec ? 'Zastaviť nahrávanie (R)' : 'Nahrávať na vybranú stopu (R)');
  const off = !running;
  play.disabled = off && !Studio.playing; $('#stRec').disabled = off && !Studio.rec;
  $('#studio').classList.toggle('nosound', off);
  $('#studio').classList.toggle('recording', Studio.rec);
  if (s) stTimeView();
}
function stTimeView() {
  const P = Studio.st.proj, t = stNow(), beat = 60 / P.bpm;
  const tm = $('#stTime'), sec = $('#stSec');
  if (Studio.count) {
    const n = Math.max(1, Math.min(P.beats, Math.ceil((Studio.recFrom - t) / beat - 1e-6)));
    tm.textContent = String(n); tm.classList.add('count');
    sec.textContent = tr('odpočítavanie');
    return;
  }
  tm.classList.remove('count');
  const b = Math.floor(Math.max(0, t) / beat + 1e-6);
  tm.textContent = `${Math.floor(b / P.beats) + 1}.${(b % P.beats) + 1}`;
  sec.textContent = stClock(t);
}
function stPlay() {
  if (Studio.rec) { stRecord(); return; } // stopping a take: same as the record button
  if (Studio.playing) { stCmd('pause'); return; }
  if (!running) { stMsg('Najprv zapni zvuk – štúdio hrá cez zvukovku.', true); return; }
  stCmd('play');
}
function stAmpPreset() { // the amp sound a guitar or bass take was recorded with (to load it again later)
  try {
    const [t, i] = String(presetSel || '').split(':'), up = t === 'u' ? userPresets()[+i] : null;
    const name = t === 'f' && FACTORY[+i] ? tr(FACTORY[+i].name) : up ? up.name : tr('Vlastný zvuk');
    return { name: name + (dirty ? ' *' : ''), params: presetParams(state) };
  } catch (e) { return null; }
}
async function stRecord() {
  if (Studio.rec) {
    const r = await stCmd('pause');
    if (r && r.take) { Studio.sel = r.take.id; dkRender(); stDraw(); stMsg(tr('Nahrané: {name}', { name: r.take.name }) + (r.take.takes ? ' ' + tr('(ďalší take – vyberieš ho v karte Klip)') : '')); }
    return;
  }
  if (!running) { stMsg('Najprv zapni zvuk – štúdio hrá cez zvukovku.', true); return; }
  const a = stTrack(Studio.st.proj.arm);
  if (a && a.kind === 'keys' && !Studio.typing && !(Studio.midi && Studio.midi.inputs.size)) stTypingSet(true);
  stCmd('record', a && (a.kind === 'guitar' || a.kind === 'bass') ? { preset: stAmpPreset() } : {});
}
function stLoopToggle() {
  const P = Studio.st.proj;
  if (P.loop.b - P.loop.a >= 0.1) { stCmd('loop', { on: !P.loop.on }); return; }
  const bar = 60 / P.bpm * P.beats, a = Math.floor(P.cursor / bar + 1e-6) * bar; // no loop yet: four bars from the playhead
  stCmd('loop', { a, b: a + 4 * bar, on: true });
  stMsg('Slučka: 4 takty od prehrávania. Okraje posunieš ťahaním v páse Slučka nad taktami.');
}
function stLoop() {
  if (Studio.raf) return;
  const step = () => {
    Studio.raf = 0;
    if (Studio.view !== 'studio') return;
    stTimeView();
    stFollow();
    stDraw();
    dkTick();
    if (Studio.playing) Studio.raf = requestAnimationFrame(step);
  };
  Studio.raf = requestAnimationFrame(step);
}
function stFollow() { // keep the playhead in view while playing
  if (Studio.drag) return;
  const lanes = $('#stLanes'), x = stNow() * Studio.zoom, w = lanes.clientWidth;
  if (x < lanes.scrollLeft || x > lanes.scrollLeft + w - 40) lanes.scrollLeft = Math.max(0, x - 60);
}

// ---------------- markers (song sections) ----------------
const ST_SECTIONS = ['Intro', 'Sloha', 'Predrefrén', 'Refrén', 'Mostík', 'Sólo', 'Outro'];
const ST_SECTION_COL = [[/^(intro)/i, '#64d2ff'], [/^(sloha|verse)/i, '#30d158'], [/^(predrefr|pre-?chorus)/i, '#ffd60a'], [/^(refr|chorus)/i, '#ff9f0a'],
  [/^(most|bridge)/i, '#bf5af2'], [/^(sólo|solo)/i, '#ff6482'], [/^(outro|koniec|end)/i, '#a1a1aa']];
function stMarkColor(name) {
  for (const [re, c] of ST_SECTION_COL) if (re.test(name)) return c;
  return stTheme().gothic ? '#ece6da' : '#ffd58f';
}
function stMarkName(base) {
  const names = new Set(Studio.st.proj.marks.map((m) => m.name));
  if (!names.has(base)) return base;
  for (let i = 2; ; i++) if (!names.has(`${base} ${i}`)) return `${base} ${i}`;
}
function stAddMarkMenu(x, y, t) {
  stMenu(x, y, [{ head: tr('Značka na {time}', { time: stClock(t) }) }, ...ST_SECTIONS.map((n) => ({ label: tr(n), icon: `<i class="st-dot" style="--tc:${stMarkColor(tr(n))}"></i>`, act: () => stAddMark(t, stMarkName(tr(n))) })),
    '-', { label: tr('Vlastný názov…'), act: async () => { const name = await ask({ title: tr('Nová značka'), text: tr('Názov časti skladby'), value: stMarkName(tr('Značka')), ok: tr('Pridať') }); if (name) stAddMark(t, name.slice(0, 24)); } }]);
}
function stAddMark(t, name) { stCmd('mark-add', { t, name }).then((r) => { if (r && r.id) { Studio.selMark = r.id; stDraw(); } }); }
async function stRenameMark(mk) {
  const name = await ask({ title: tr('Premenovať značku'), value: mk.name, ok: tr('Premenovať') });
  if (name && name !== mk.name) stCmd('mark-set', { id: mk.id, name: name.slice(0, 24) });
}

// ---------------- the timeline canvas ----------------
const stZoomToSlider = (z) => Math.round(100 * Math.log(z / 5) / Math.log(800 / 5));
const stSliderToZoom = (v) => 5 * Math.pow(800 / 5, v / 100);
function stSongLen() {
  const s = Studio.st;
  if (!s) return 0;
  const P = s.proj;
  let m = P.clips.reduce((a, k) => Math.max(a, k.start + (k.loop || k.len)), 0);
  for (const mk of P.marks) m = Math.max(m, mk.t);
  if (P.loop.b - P.loop.a >= 0.1) m = Math.max(m, P.loop.b);
  return m;
}
function stResize() {
  if (!Studio.st || Studio.view !== 'studio') return;
  const lanes = $('#stLanes'), cv = $('#stCanvas'), dpr = window.devicePixelRatio || 1;
  const w = lanes.clientWidth, h = ST_RULER + ST_LANE * Studio.st.proj.tracks.length + ST_ADD;
  const total = Math.max(w, (Math.max(stSongLen(), stNow()) + 30) * Studio.zoom);
  $('#stSpace').style.width = total + 'px';
  lanes.style.height = (h + 12) + 'px';
  if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) {
    cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr);
    cv.style.width = w + 'px'; cv.style.height = h + 'px';
  }
  stDraw();
}
function stRound(g, x, y, w, h, r) {
  r = Math.max(0, Math.min(r, w / 2, h / 2));
  g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath();
}
function stFit(g, text, w) { // text cut with an ellipsis to fit w pixels
  if (w <= 8) return '';
  if (g.measureText(text).width <= w) return text;
  let a = 0, b = text.length;
  while (a < b) { const m = (a + b + 1) >> 1; if (g.measureText(text.slice(0, m) + '…').width <= w) a = m; else b = m - 1; }
  return a ? text.slice(0, a) + '…' : '';
}
function stView(k) { // a clip as it is drawn: its saved values, or the values while it is dragged
  const d = Studio.drag;
  if (d && d.kind === 'clip' && d.id === k.id && d.moved) return { ...k, ...d.now, lane: d.now.track };
  return { ...k, lane: Studio.st.proj.tracks.findIndex((t) => t.id === k.track) };
}
function stDraw() {
  const s = Studio.st;
  if (!s || Studio.view !== 'studio') return;
  const cv = $('#stCanvas'), g = cv.getContext('2d'), dpr = window.devicePixelRatio || 1, th = stTheme();
  const W = cv.width / dpr, H = cv.height / dpr, z = Studio.zoom, x0 = $('#stLanes').scrollLeft;
  const P = s.proj, tracks = P.tracks, beat = 60 / P.bpm, bar = beat * P.beats, d = Studio.drag;
  const X = (t) => t * z - x0, lanesEnd = ST_RULER + tracks.length * ST_LANE, font = th.font;
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.clearRect(0, 0, W, H);
  // ruler
  g.fillStyle = 'rgba(255,255,255,.04)'; g.fillRect(0, 0, W, ST_RULER);
  g.fillStyle = 'rgba(0,0,0,.16)'; g.fillRect(0, ST_MK, W, ST_LPB - ST_MK);
  g.fillStyle = 'rgba(255,255,255,.07)'; g.fillRect(0, ST_MK, W, 1); g.fillRect(0, ST_LPB, W, 1);
  // lanes
  const anySolo = tracks.some((t) => t.solo);
  tracks.forEach((t, i) => {
    const y = ST_RULER + i * ST_LANE;
    g.fillStyle = i % 2 ? 'rgba(255,255,255,.018)' : 'rgba(255,255,255,.036)'; g.fillRect(0, y, W, ST_LANE);
    if (t.id === Studio.selTrack) { g.fillStyle = stA(Studio.colors.get(t.id) || '#ffffff', 0.05); g.fillRect(0, y, W, ST_LANE); }
    if (P.arm === t.id && stCanRec(t)) { g.fillStyle = 'rgba(255,69,58,.05)'; g.fillRect(0, y, W, ST_LANE); }
    g.fillStyle = 'rgba(255,255,255,.055)'; g.fillRect(0, y + ST_LANE - 1, W, 1);
  });
  // loop: a band in its strip, shading over the lanes while it is on
  let L = P.loop;
  if (d && d.kind === 'loop' && d.moved) L = { on: true, a: d.now.a, b: d.now.b };
  if (L.b - L.a >= 0.01) {
    const a = X(L.a), b = X(L.b), on = L.on || (d && d.kind === 'loop' && d.moved);
    if (on) { g.fillStyle = stA(th.accent, 0.06); g.fillRect(a, ST_RULER, b - a, lanesEnd - ST_RULER); }
    g.fillStyle = on ? stA(th.accent, 0.5) : 'rgba(255,255,255,.13)';
    stRound(g, a, ST_MK + 3, b - a, ST_LPB - ST_MK - 5, 3); g.fill();
    g.fillStyle = on ? th.accent : 'rgba(255,255,255,.38)';
    g.fillRect(Math.round(a), ST_MK + 2, 2, ST_LPB - ST_MK - 3); g.fillRect(Math.round(b) - 2, ST_MK + 2, 2, ST_LPB - ST_MK - 3);
    if (on) { g.fillStyle = stA(th.accent, 0.4); g.fillRect(Math.round(a), ST_RULER, 1, lanesEnd - ST_RULER); g.fillRect(Math.round(b) - 1, ST_RULER, 1, lanesEnd - ST_RULER); }
    if (b - a > 70) {
      g.font = `600 10px ${font}`; g.textBaseline = 'middle'; g.fillStyle = on ? (th.gothic ? '#fff' : '#1a1306') : 'rgba(255,255,255,.6)';
      const nb = Math.round((L.b - L.a) / bar * 10) / 10;
      g.fillText(stFit(g, nb === 1 ? tr('slučka 1 takt') : tr('slučka {n} t.', { n: nb }), b - a - 14), a + 7, (ST_MK + ST_LPB) / 2 + 0.5);
    }
  }
  // grid: bars (and beats when there is room)
  const t0 = x0 / z, t1 = (x0 + W) / z, showBeats = beat * z >= 12;
  let barStep = 1; while (bar * barStep * z < 46) barStep *= 2;
  g.font = `600 11px ${font}`; g.textBaseline = 'middle';
  for (let b = Math.max(0, Math.floor(t0 / bar)); b * bar <= t1; b++) {
    const x = Math.round(b * bar * z - x0) + 0.5;
    g.fillStyle = b % barStep === 0 ? 'rgba(255,255,255,.15)' : 'rgba(255,255,255,.08)'; g.fillRect(x - 0.5, ST_RULER, 1, lanesEnd - ST_RULER);
    if (b % barStep === 0) { g.fillStyle = 'rgba(236,237,245,.72)'; g.fillText(String(b + 1), x + 4, (ST_LPB + ST_RULER) / 2 + 0.5); g.fillStyle = 'rgba(255,255,255,.35)'; g.fillRect(x - 0.5, ST_LPB + 1, 1, ST_RULER - ST_LPB - 1); }
    if (showBeats) for (let k = 1; k < P.beats; k++) {
      const xb = Math.round((b * bar + k * beat) * z - x0);
      g.fillStyle = 'rgba(255,255,255,.045)'; g.fillRect(xb, ST_RULER, 1, lanesEnd - ST_RULER);
      g.fillStyle = 'rgba(255,255,255,.2)'; g.fillRect(xb, ST_RULER - 5, 1, 5);
    }
  }
  g.fillStyle = 'rgba(255,255,255,.16)'; g.fillRect(0, ST_RULER - 1, W, 1);
  // markers: a flag in the marker lane and a thin line down through the lanes
  Studio.flags = [];
  g.font = `650 10.5px ${font}`; g.textBaseline = 'middle';
  for (const mk of P.marks) {
    const t = d && d.kind === 'mark' && d.id === mk.id && d.moved ? d.now : mk.t;
    const x = Math.round(X(t)) + 0.5, col = stMarkColor(mk.name), sel = mk.id === Studio.selMark;
    if (x < -160 || x > W + 4) continue;
    g.strokeStyle = stA(col, sel ? 0.75 : 0.38); g.lineWidth = 1; g.setLineDash([3, 4]);
    g.beginPath(); g.moveTo(x, ST_MK); g.lineTo(x, lanesEnd); g.stroke(); g.setLineDash([]);
    const label = stFit(g, mk.name, 140), w = g.measureText(label).width + 12;
    g.fillStyle = sel ? col : stA(col, 0.82);
    stRound(g, x, 1.5, w, ST_MK - 3, 3); g.fill();
    g.fillRect(x - 0.5, 1.5, 1.5, ST_MK - 1);
    g.fillStyle = '#16110a'; g.fillText(label, x + 6, ST_MK / 2 + 0.5);
    if (sel) { g.strokeStyle = th.text; g.lineWidth = 1.2; stRound(g, x, 1.5, w, ST_MK - 3, 3); g.stroke(); }
    Studio.flags.push({ id: mk.id, x0: x - 3, x1: x + w });
  }
  // clips
  Studio.badges = new Map();
  for (const k0 of P.clips) {
    const k = stView(k0);
    if (k.lane < 0) continue;
    const x = X(k.start), w = (k.loop || k.len) * z;
    if (x + w < -2 || x > W + 2) continue;
    const t = tracks[k.lane], muted = t && (t.mute || (anySolo && !t.solo));
    stClip(g, k, x, ST_RULER + k.lane * ST_LANE + 4, w, ST_LANE - 9, Studio.colors.get(k0.track) || '#ffb547', k.id === Studio.sel, muted, th, W);
  }
  // the take being recorded grows on its track
  if (Studio.rec && !Studio.count) {
    const ti = tracks.findIndex((t) => t.id === Studio.recTrack);
    if (ti >= 0) {
      const a = Studio.recFrom, b = stNow(), x = X(a), w = Math.max(0, (b - a) * z), y = ST_RULER + ti * ST_LANE + 4;
      g.fillStyle = 'rgba(255,69,58,.24)'; g.strokeStyle = 'rgba(255,69,58,.95)'; g.lineWidth = 1.5;
      stRound(g, x, y, w, ST_LANE - 9, th.r); g.fill(); g.stroke();
      if (w > 60) { g.fillStyle = '#fff'; g.font = `650 11px ${font}`; g.textBaseline = 'middle'; g.fillText('● ' + tr('nahrávam'), Math.max(x, 0) + 8, y + 10); }
    }
  }
  // empty project: say what to do
  if (!P.clips.length && tracks.length && !Studio.rec) {
    g.fillStyle = 'rgba(236,237,245,.42)'; g.font = `500 12.5px ${font}`; g.textBaseline = 'middle';
    const t0k = tracks[0], y = ST_RULER + ST_LANE / 2;
    const msg = stCanRec(t0k) ? tr('Klikni ● pri stope a stlač R – nahrá sa to, čo hráš. Alebo pridaj bicie a klávesy cez + Stopa.') : tr('Dvojklikni na stopu a vytvor klip, alebo vyber hotový rytmus v Knižnici.');
    g.fillText(stFit(g, msg, W - 32), 16, y);
  }
  // under the tracks: where files and library sounds can be dropped
  g.fillStyle = 'rgba(236,237,245,.25)'; g.font = `500 11.5px ${font}`; g.textBaseline = 'middle';
  g.fillText(stFit(g, tr('Sem pusti zvukový súbor (WAV, MP3…) alebo efekt z knižnice – vznikne nová stopa.'), W - 32), 16, lanesEnd + ST_ADD / 2);
  // a sound being dragged in
  const dr = Studio.drop;
  if (dr) {
    const x = Math.round(X(dr.t)) + 0.5, y = dr.lane >= 0 ? ST_RULER + dr.lane * ST_LANE : lanesEnd, h = dr.lane >= 0 ? ST_LANE : ST_ADD;
    g.fillStyle = stA(th.accent, 0.16); g.fillRect(x, y + 3, Math.max(40, 1.2 * z), h - 7);
    g.fillStyle = th.accent; g.fillRect(x - 1, y + 2, 2, h - 5);
  }
  // playhead
  const px = Math.round(stNow() * z - x0) + 0.5;
  if (px >= -2 && px <= W + 2) {
    g.fillStyle = Studio.rec ? th.led : th.accent;
    g.fillRect(px - 1, ST_MK, 2, H - ST_MK);
    g.beginPath(); g.moveTo(px - 6, ST_LPB); g.lineTo(px + 6, ST_LPB); g.lineTo(px + 6, ST_LPB + 6); g.lineTo(px, ST_LPB + 12); g.lineTo(px - 6, ST_LPB + 6); g.closePath(); g.fill();
  }
}
// one clip: header with the name, content by type (waveform, drum hits, notes), repeats, fades and handles
function stClip(g, k, x, y, w, h, col, sel, dim, th, W) {
  const z = Studio.zoom, P = Studio.st.proj, beat = 60 / P.bpm, segW = k.len * z, reps = k.loop ? Math.ceil(k.loop / k.len - 1e-9) : 1;
  const hot = Studio.hover && Studio.hover.id === k.id, H1 = ST_HEAD, by = y + H1, bh = h - H1;
  g.save();
  if (dim) g.globalAlpha = 0.42;
  stRound(g, x, y, w, h, th.r);
  g.fillStyle = stA(col, sel ? 0.27 : 0.17); g.fill();
  g.save(); g.clip();
  g.fillStyle = stA(col, sel ? 0.62 : 0.4); g.fillRect(x, y, w, H1);
  const xa = Math.max(x, -2), xb = Math.min(x + w, W + 2);
  for (let r = 0; r < reps; r++) {
    const sx = x + r * segW, ex = Math.min(sx + segW, x + w);
    if (ex < xa || sx > xb) continue;
    if (r > 0) { // a repeat: lighter, with a notch where it starts
      g.fillStyle = 'rgba(0,0,0,.18)'; g.fillRect(sx, by, ex - sx, bh);
      g.fillStyle = stA(col, 0.85); g.fillRect(Math.round(sx), y, 1, h);
    }
    g.save();
    g.beginPath(); g.rect(sx, by, ex - sx, bh); g.clip();
    g.globalAlpha *= r > 0 ? 0.62 : 1;
    if (k.type === 'audio') stClipWave(g, k, sx, by + 2, bh - 4, col, Math.max(sx, xa), Math.min(ex, xb), r * k.len);
    else if (k.type === 'drums') stClipDrums(g, k, sx, by + 2, bh - 4, col, beat);
    else if (k.type === 'notes') stClipNotes(g, k, sx, by + 2, bh - 4, col, beat);
    g.restore();
  }
  // fades (audio): darken outside the fade line
  if (k.type === 'audio' && (k.fadeIn > 0 || k.fadeOut > 0)) {
    const T = (k.loop || k.len) * z;
    g.strokeStyle = 'rgba(255,255,255,.75)'; g.lineWidth = 1;
    if (k.fadeIn > 0) { const fw = Math.min(T, k.fadeIn * z); g.fillStyle = 'rgba(0,0,0,.32)'; g.beginPath(); g.moveTo(x, by); g.lineTo(x + fw, by); g.lineTo(x, y + h); g.closePath(); g.fill(); g.beginPath(); g.moveTo(x, y + h); g.quadraticCurveTo(x + fw * 0.5, by + bh * 0.1, x + fw, by); g.stroke(); }
    if (k.fadeOut > 0) { const fw = Math.min(T, k.fadeOut * z), e = x + T; g.fillStyle = 'rgba(0,0,0,.32)'; g.beginPath(); g.moveTo(e, by); g.lineTo(e - fw, by); g.lineTo(e, y + h); g.closePath(); g.fill(); g.beginPath(); g.moveTo(e, y + h); g.quadraticCurveTo(e - fw * 0.5, by + bh * 0.1, e - fw, by); g.stroke(); }
  }
  // header text: name on the left (kept in view), badges on the right
  g.font = `650 11px ${th.font}`; g.textBaseline = 'middle';
  let right = x + w - 6;
  const badge = (text, key) => {
    const bw = g.measureText(text).width + 10;
    if (right - bw < Math.max(x, 0) + 40) return;
    g.fillStyle = 'rgba(0,0,0,.3)'; stRound(g, right - bw, y + 2.5, bw, H1 - 5, 4); g.fill();
    g.fillStyle = 'rgba(255,255,255,.92)'; g.fillText(text, right - bw + 5, y + H1 / 2 + 0.5);
    if (key) Studio.badges.set(k.id, [right - bw, right]);
    right -= bw + 4;
  };
  if (k.takes && k.takes.length > 1) badge(`⧉ ${(k.ti || 0) + 1}/${k.takes.length}`, true);
  if (k.loop) badge(`↻ ${Math.round(k.loop / k.len * 10) / 10}×`);
  if (k.rev) badge('◂');
  const nx = Math.max(x, 0) + (k.type === 'audio' ? 11 : 7), name = k.name || k.file || '';
  g.fillStyle = 'rgba(255,255,255,.95)';
  if (w > 26) g.fillText(stFit(g, name, right - nx - 2), nx, y + H1 / 2 + 0.5);
  // handles on the selected or hovered clip
  if ((sel || hot) && w > 30 && !(Studio.drag && Studio.drag.kind === 'clip' && Studio.drag.moved)) {
    g.fillStyle = 'rgba(255,255,255,.9)';
    const T = (k.loop || k.len) * z;
    if (k.type === 'audio' && w > 46) {
      const fi = x + Math.max(4, Math.min(T / 2, k.fadeIn * z)), fo = x + T - Math.max(4, Math.min(T / 2, k.fadeOut * z));
      for (const hx of [fi, fo]) { stRound(g, hx - 3.5, y + 1, 7, 7, 2); g.fill(); g.strokeStyle = stA(col, 1); g.lineWidth = 1; g.stroke(); }
    }
    // repeat handle (upper right) and trim grip (lower right)
    const ex = x + w;
    g.fillStyle = 'rgba(255,255,255,.85)'; g.font = `700 12px ${th.font}`;
    if (w > 40) g.fillText('↻', ex - 13, by + Math.min(12, bh * 0.28));
    g.fillStyle = 'rgba(255,255,255,.55)';
    g.fillRect(ex - 4, y + h - 15, 1.5, 10); g.fillRect(x + 2.5, y + h - 15, 1.5, 10);
    if (k.loop) g.fillRect(x + segW - 0.75, y + h - 15, 1.5, 10);
  }
  g.restore();
  stRound(g, x, y, w, h, th.r);
  g.lineWidth = sel ? 1.6 : 1; g.strokeStyle = sel ? th.text : stA(col, hot ? 0.95 : 0.7); g.stroke();
  g.restore();
}
function stClipWave(g, k, sx, y, h, col, a, b, repOff) {
  const pk = Studio.peaks.get(k.file);
  if (!pk) { g.fillStyle = stA(col, 0.35); g.fillRect(a, y + h / 2 - 0.5, b - a, 1); return; }
  const z = Studio.zoom, mid = y + h / 2, amp = h / 2, gain = Math.min(2, Math.pow(10, (k.gain || 0) / 20));
  const T = k.loop || k.len, fi = k.fadeIn || 0, fo = k.fadeOut || 0;
  g.fillStyle = stA(col, 0.95);
  for (let px = Math.floor(a); px < b; px++) {
    const u0 = (px - sx) / z, u1 = (px + 1 - sx) / z; // seconds into this repeat
    let t0 = k.off + u0, t1 = k.off + u1;
    if (k.rev) { t0 = k.off + k.len - u1; t1 = k.off + k.len - u0; }
    const i0 = Math.max(0, Math.floor(t0 * 200)), i1 = Math.max(i0 + 1, Math.floor(t1 * 200));
    let m = 0; for (let i = i0; i < i1 && i < pk.length; i++) if (pk[i] > m) m = pk[i];
    if (!m) continue;
    const at = repOff + u0; // seconds from the clip start (fades)
    let f = 1;
    if (fi > 0 && at < fi) { const q = at / fi; f = q * q * (3 - 2 * q); }
    if (fo > 0 && at > T - fo) { const q = (T - at) / fo; f *= Math.max(0, q * q * (3 - 2 * q)); }
    const hh = Math.max(0.5, Math.min(1, m / 255 * gain) * amp * f);
    g.fillRect(px, mid - hh, 1, 2 * hh);
  }
}
const ST_DRUM_ROW = [9, 8, 7, 3, 2, 4, 5, 6, 0, 1]; // lane -> row from the top (cymbals up, kick down)
function stClipDrums(g, k, sx, y, h, col, beat) {
  const p = k.pat; if (!p) return;
  const z = Studio.zoom, stepSec = beat / p.div, P = p.steps * stepSec, sw = (p.swing || 0) / 100 * stepSec / 3, rowH = h / 10;
  const w = Math.max(2, Math.min(7, stepSec * z * 0.62));
  g.fillStyle = col;
  for (let rep = Math.floor(k.off / P); rep * P < k.off + k.len; rep++) {
    for (const [lane, step, vel] of p.hits) {
      const ct = rep * P + step * stepSec + (step % 2 ? sw : 0);
      if (ct < k.off || ct >= k.off + k.len) continue;
      const x = sx + (ct - k.off) * z;
      g.globalAlpha = 0.35 + 0.65 * vel;
      g.fillRect(x, y + ST_DRUM_ROW[lane] * rowH + rowH * 0.15, w, Math.max(1.5, rowH * 0.7));
    }
  }
  g.globalAlpha = 1;
}
function stClipNotes(g, k, sx, y, h, col, beat) {
  const list = k.notes || [];
  if (!list.length) return;
  let lo = 127, hi = 0;
  for (const n of list) { if (n[2] < lo) lo = n[2]; if (n[2] > hi) hi = n[2]; }
  if (hi - lo < 12) { const c = (hi + lo) / 2; lo = Math.floor(c - 6); hi = lo + 12; }
  const z = Studio.zoom, rowH = h / (hi - lo + 1), nh = Math.max(2, Math.min(6, rowH * 0.9));
  g.fillStyle = col;
  for (const [b, dur, note, vel] of list) {
    const ct = b * beat;
    if (ct < k.off - 1e-9 || ct >= k.off + k.len) continue;
    const x = sx + (ct - k.off) * z, w = Math.max(2, Math.min(dur * beat, k.off + k.len - ct) * z - 1);
    g.globalAlpha = 0.45 + 0.55 * vel;
    g.fillRect(x, y + (hi - note) * rowH + (rowH - nh) / 2, w, nh);
  }
  g.globalAlpha = 1;
}

// ---------------- mouse on the timeline ----------------
function stHit(e) {
  const cv = $('#stCanvas'), r = cv.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top, z = Studio.zoom, x0 = $('#stLanes').scrollLeft;
  const t = (x + x0) / z, P = Studio.st.proj, X = (s) => s * z - x0;
  const h = { x, y, t, zone: '', lane: -1, track: null, clip: null, part: '', mark: null, loopPart: '' };
  if (y < ST_MK) {
    h.zone = 'mark';
    for (let i = Studio.flags.length - 1; i >= 0; i--) { const f = Studio.flags[i]; if (x >= f.x0 && x <= f.x1) { h.mark = P.marks.find((m) => m.id === f.id) || null; break; } }
    return h;
  }
  if (y < ST_LPB) {
    h.zone = 'loop';
    const L = P.loop;
    if (L.b - L.a >= 0.01) { const a = X(L.a), b = X(L.b); h.loopPart = Math.abs(x - a) <= 6 ? 'a' : Math.abs(x - b) <= 6 ? 'b' : x > a && x < b ? 'mid' : ''; }
    return h;
  }
  if (y < ST_RULER) { h.zone = 'bars'; return h; }
  const lane = Math.floor((y - ST_RULER) / ST_LANE);
  if (lane >= P.tracks.length) { h.zone = 'add'; return h; }
  h.zone = 'lane'; h.lane = lane; h.track = P.tracks[lane];
  for (let i = P.clips.length - 1; i >= 0; i--) { // the topmost (latest) clip first
    const k = P.clips[i];
    if (k.track !== h.track.id) continue;
    const xa = X(k.start), xb = X(k.start + (k.loop || k.len)), xs = X(k.start + k.len), w = xb - xa;
    if (x < xa - 2 || x > xb + 2) continue;
    h.clip = k;
    const cy = y - (ST_RULER + lane * ST_LANE + 4), ch = ST_LANE - 9, ew = Math.max(3, Math.min(7, w / 5));
    const bd = Studio.badges.get(k.id);
    if (k.type === 'audio' && w > 46 && cy <= 10) {
      const T = w, fi = xa + Math.max(4, Math.min(T / 2, k.fadeIn * z)), fo = xa + T - Math.max(4, Math.min(T / 2, k.fadeOut * z));
      if (Math.abs(x - fi) <= 6) { h.part = 'fi'; return h; }
      if (Math.abs(x - fo) <= 6) { h.part = 'fo'; return h; }
    }
    if (x >= xb - ew) h.part = k.loop || cy < ch * 0.5 ? 'rep' : 'R';
    else if (k.loop && Math.abs(x - xs) <= 4 && cy > ch * 0.5) h.part = 'R';
    else if (x <= xa + ew) h.part = 'L';
    else if (bd && cy <= ST_HEAD && x >= bd[0] && x <= bd[1]) h.part = 'takes';
    else h.part = 'move';
    return h;
  }
  return h;
}
function stSnap(t, e) { // to the beat grid (a bar when zoomed far out) unless Shift is held
  if ((e && e.shiftKey) || !Studio.st) return t;
  const P = Studio.st.proj, beat = 60 / P.bpm, step = beat * Studio.zoom >= 16 ? beat : beat * P.beats;
  return Math.round(t / step) * step;
}
function stPointerDown(e) {
  if (!Studio.st || e.button !== 0) return;
  stMenuClose();
  const h = stHit(e), P = Studio.st.proj, cv = $('#stCanvas');
  cv.setPointerCapture(e.pointerId);
  const base = { x: e.clientX, y: e.clientY, t: h.t, moved: false };
  if (h.zone === 'mark') {
    if (h.mark) { Studio.selMark = h.mark.id; Studio.drag = { ...base, kind: 'mark', id: h.mark.id, now: h.mark.t }; }
    else { Studio.selMark = 0; Studio.drag = { ...base, kind: 'scrub', snap: true }; stSeek(Math.max(0, stSnap(h.t, e)), true); }
    stDraw(); return;
  }
  if (h.zone === 'loop') {
    const L = P.loop;
    if (h.loopPart) Studio.drag = { ...base, kind: 'loop', part: h.loopPart, orig: { a: L.a, b: L.b }, now: { a: L.a, b: L.b } };
    else { const a = Math.max(0, stSnap(h.t, e)); Studio.drag = { ...base, kind: 'loop', part: 'new', orig: { a, b: a }, now: { a, b: a } }; }
    return;
  }
  if (!h.clip) {
    if (h.zone === 'lane') stSelectTrack(h.track.id, false);
    if (Studio.sel) { Studio.sel = 0; dkRender(); }
    Studio.selMark = 0;
    Studio.drag = { ...base, kind: 'scrub', snap: h.zone === 'bars' };
    stSeek(Math.max(0, h.zone === 'bars' ? stSnap(h.t, e) : h.t), true);
    return;
  }
  const k = h.clip;
  stSelectClip(k.id);
  const o = { start: k.start, len: k.len, off: k.off, loop: k.loop || 0, fadeIn: k.fadeIn || 0, fadeOut: k.fadeOut || 0, lane: h.lane };
  Studio.drag = { ...base, kind: 'clip', id: k.id, mode: h.part === 'takes' ? 'move' : h.part, orig: o, now: { ...o, track: h.lane } };
  stDraw();
}
function stPointerMove(e) {
  const d = Studio.drag;
  if (!Studio.st) return;
  if (!d || d.done) { stHover(e); return; }
  if (!d.moved && Math.abs(e.clientX - d.x) < 3 && Math.abs(e.clientY - d.y) < 3) return;
  d.moved = true;
  const h = stHit(e), P = Studio.st.proj, beat = 60 / P.bpm;
  if (d.kind === 'scrub') { stSeek(Math.max(0, d.snap ? stSnap(h.t, e) : h.t), true); return; }
  if (d.kind === 'mark') { d.now = Math.max(0, stSnap(h.t, e)); stDraw(); return; }
  if (d.kind === 'loop') {
    const o = d.orig, t = Math.max(0, stSnap(h.t, e)), min = beat;
    if (d.part === 'mid') { let dl = stSnap(o.a + h.t - d.t, e) - o.a; if (o.a + dl < 0) dl = -o.a; d.now = { a: o.a + dl, b: o.b + dl }; }
    else if (d.part === 'a') d.now = { a: Math.min(t, o.b - min), b: o.b };
    else if (d.part === 'b') d.now = { a: o.a, b: Math.max(t, o.a + min) };
    else d.now = { a: Math.min(o.a, t), b: Math.max(o.a, t) };
    stDraw(); return;
  }
  // a clip
  const k = stClipById(d.id), o = d.orig, dt = h.t - d.t;
  if (!k) return;
  const n = d.now;
  if (d.mode === 'move') {
    n.start = Math.max(0, stSnap(o.start + dt, e));
    const lane = Math.max(0, Math.min(P.tracks.length - 1, Math.floor((h.y - ST_RULER) / ST_LANE)));
    if (stFits(k, P.tracks[lane])) n.track = lane;
    $('#stCanvas').style.cursor = 'grabbing';
  } else if (d.mode === 'L') {
    let delta = stSnap(o.start + dt, e) - o.start;
    delta = Math.max(-o.off, Math.min(o.len - 0.05, delta));
    if (o.start + delta < 0) delta = -o.start;
    n.start = o.start + delta; n.off = o.off + delta; n.len = o.len - delta; n.loop = o.loop ? Math.max(n.len, o.loop - delta) : 0;
  } else if (d.mode === 'R') {
    n.len = Math.max(0.05, stSnap(o.start + o.len + dt, e) - o.start);
    if (k.type === 'audio' && Studio.peaks.get(k.file)) n.len = Math.min(n.len, Studio.peaks.get(k.file).length / 200 - o.off);
    if (o.loop && o.loop < n.len + 0.01) n.loop = 0; else n.loop = o.loop;
  } else if (d.mode === 'rep') {
    let total = Math.max(o.len, stSnap(o.start + (o.loop || o.len) + dt, e) - o.start);
    const reps = Math.round(total / o.len);
    if (Math.abs(total - reps * o.len) * Studio.zoom < 10) total = reps * o.len; // whole repeats are magnetic
    n.loop = total > o.len + 0.01 ? total : 0;
  } else if (d.mode === 'fi') {
    n.fadeIn = Math.max(0, Math.min((o.loop || o.len) - o.fadeOut, o.fadeIn + dt));
  } else if (d.mode === 'fo') {
    n.fadeOut = Math.max(0, Math.min((o.loop || o.len) - o.fadeIn, o.fadeOut - dt));
  }
  stDraw();
}
function stPointerUp() {
  const d = Studio.drag;
  if (!d || d.done) return;
  Studio.drag = null;
  const P = Studio.st.proj;
  if (d.kind === 'scrub') { stCmd('cursor', { t: Studio.pos }); return; }
  if (d.kind === 'mark') {
    const mk = P.marks.find((m) => m.id === d.id);
    if (d.moved) { Studio.drag = { ...d, done: true }; stCmd('mark-set', { id: d.id, t: d.now }).then((r) => { if (!r) { Studio.drag = null; stDraw(); } }); }
    else if (mk) { stSeek(mk.t); }
    return;
  }
  if (d.kind === 'loop') {
    if (!d.moved) { if (d.part === 'mid') stCmd('loop', { on: !P.loop.on }); stDraw(); return; }
    const { a, b } = d.now;
    if (b - a < 0.1) { stDraw(); return; }
    Studio.drag = { ...d, done: true };
    stCmd('loop', { a, b, on: true }).then((r) => { if (!r) { Studio.drag = null; stDraw(); } });
    return;
  }
  if (d.kind !== 'clip') return;
  if (!d.moved) { stDraw(); return; }
  const n = d.now, o = d.orig, t = P.tracks[n.track], body = { id: d.id };
  if (d.mode === 'move') { body.start = n.start; if (t && n.track !== o.lane) body.track = t.id; }
  else if (d.mode === 'L') body.trimL = n.start - o.start;
  else if (d.mode === 'R') { body.len = n.len; if (o.loop && !n.loop) body.loop = 0; }
  else if (d.mode === 'rep') body.loop = n.loop;
  else if (d.mode === 'fi') body.fadeIn = n.fadeIn;
  else if (d.mode === 'fo') body.fadeOut = n.fadeOut;
  Studio.drag = { ...d, done: true }; // keep drawing it where it was dropped until the new state arrives
  stCmd('clip-set', body).then((r) => { if (!r) { Studio.drag = null; stDraw(); } });
}
function stHover(e) {
  const h = stHit(e), cv = $('#stCanvas');
  let cur = 'default', tip = '';
  if (h.zone === 'mark') { cur = h.mark ? 'grab' : 'copy'; tip = h.mark ? tr('{name}: klik = skok sem, ťahaj = posunúť, dvojklik = premenovať, Delete = zmazať', { name: h.mark.name }) : tr('Dvojklik = pridať značku (Intro, Refrén…)'); }
  else if (h.zone === 'loop') { cur = h.loopPart === 'a' || h.loopPart === 'b' ? 'ew-resize' : h.loopPart ? 'grab' : 'crosshair'; tip = h.loopPart ? tr('Slučka: klik = zapnúť/vypnúť, ťahaj = posunúť, okraje = dĺžka') : tr('Ťahaj = nastaviť slučku (opakuje sa pri prehrávaní aj nahrávaní)'); }
  else if (h.zone === 'bars') { cur = 'pointer'; tip = tr('Klik = presunúť prehrávanie (so Shiftom presne)'); }
  else if (h.clip) {
    const tips = { L: tr('Ťahaj = skrátiť začiatok'), R: tr('Ťahaj = skrátiť / predĺžiť'), rep: tr('Ťahaj = opakovať klip (slučka)'), fi: tr('Ťahaj = nábeh (fade-in)'), fo: tr('Ťahaj = doznenie (fade-out)'), takes: tr('Take-y – vyber najlepší v karte Klip'), move: tr('Ťahaj = presunúť (Shift = bez prichytávania), pravý klik = možnosti') };
    cur = { L: 'ew-resize', R: 'ew-resize', rep: 'e-resize', fi: 'col-resize', fo: 'col-resize', takes: 'pointer' }[h.part] || 'grab';
    tip = tips[h.part] || '';
  } else if (h.zone === 'lane') { cur = 'text'; tip = h.track.kind === 'drums' || h.track.kind === 'keys' ? tr('Dvojklik = nový klip') : h.track.kind === 'fx' ? tr('Dvojklik = knižnica efektov') : ''; }
  else if (h.zone === 'add') tip = tr('Sem pusti zvukový súbor alebo efekt z knižnice');
  cv.style.cursor = cur;
  if (cv.title !== tip) cv.title = tip;
  const key = h.clip ? h.clip.id + ':' + h.part : '';
  if (key !== Studio.hoverKey) { Studio.hoverKey = key; Studio.hover = h.clip ? { id: h.clip.id, part: h.part } : null; stDraw(); }
}
function stDblClick(e) {
  const h = stHit(e), P = Studio.st.proj;
  if (h.zone === 'mark') { if (h.mark) stRenameMark(h.mark); else stAddMarkMenu(e.clientX, e.clientY, Math.max(0, stSnap(h.t, e))); return; }
  if (h.zone !== 'lane') return;
  if (h.clip) { stSelectClip(h.clip.id); return; }
  if (h.track.kind === 'drums' || h.track.kind === 'keys') {
    const bar = 60 / P.bpm * P.beats;
    stNewClip(h.track, Math.floor(Math.max(0, h.t) / bar + 1e-6) * bar);
  } else if (h.track.kind === 'fx') { Dock.tab = 'lib'; Dock.libTab = 'fx'; dkRender(); }
}
function stNewClip(t, start) {
  if (start === undefined) start = Studio.st.proj.cursor;
  stCmd('clip-add', { track: t.id, start }).then((r) => { if (r && r.id) stSelectClip(r.id); });
}
function stContext(e) {
  e.preventDefault();
  const h = stHit(e), P = Studio.st.proj, x = e.clientX, y = e.clientY;
  if (h.clip) { stSelectClip(h.clip.id); stMenu(x, y, stClipMenu(h.clip, h.t)); return; }
  if (h.zone === 'mark' && h.mark) {
    const mk = h.mark, next = P.marks.find((m) => m.t > mk.t + 1e-6);
    Studio.selMark = mk.id; stDraw();
    stMenu(x, y, [{ head: mk.name }, { label: tr('Skočiť sem'), act: () => stSeek(mk.t) }, { label: tr('Premenovať'), act: () => stRenameMark(mk) },
      { label: next ? tr('Slučka po značku {name}', { name: next.name }) : tr('Slučka: 4 takty odtiaľto'), act: () => stCmd('loop', { a: mk.t, b: next ? next.t : mk.t + 4 * 60 / P.bpm * P.beats, on: true }) },
      '-', { label: tr('Zmazať značku'), danger: true, act: () => stCmd('mark-del', { id: mk.id }) }]);
    return;
  }
  const bar = 60 / P.bpm * P.beats, b0 = Math.floor(Math.max(0, h.t) / bar + 1e-6) * bar, hasLoop = P.loop.b - P.loop.a >= 0.1;
  const common = [{ label: tr('Pridať značku tu'), act: () => stAddMarkMenu(x, y, Math.max(0, stSnap(h.t, e))) },
    { label: tr('Slučka na tento takt'), act: () => stCmd('loop', { a: b0, b: b0 + bar, on: true }) },
    hasLoop ? { label: P.loop.on ? tr('Vypnúť slučku') : tr('Zapnúť slučku'), act: () => stCmd('loop', { on: !P.loop.on }) } : null];
  if (h.zone === 'lane') {
    const t = h.track, items = [{ head: t.name }];
    stSelectTrack(t.id, false);
    if (t.kind === 'drums') items.push({ label: tr('Nový rytmus tu'), act: () => stNewClip(t, b0) }, { label: tr('Rytmus z knižnice…'), act: () => { Dock.tab = 'lib'; Dock.libTab = 'drums'; dkRender(); } });
    else if (t.kind === 'keys') items.push({ label: tr('Nové noty tu'), act: () => stNewClip(t, b0) });
    else if (t.kind === 'fx') items.push({ label: tr('Vložiť efekt z knižnice…'), act: () => { stSeek(Math.max(0, stSnap(h.t, e))); Dock.tab = 'lib'; Dock.libTab = 'fx'; dkRender(); } });
    else items.push({ label: tr('Pridať zvukový súbor sem…'), act: () => { stSeek(Math.max(0, stSnap(h.t, e))); Studio.importTrack = t.id; $('#stImport').click(); } });
    items.push({ label: tr('Zvuk a efekty stopy'), act: () => { Dock.tab = 'track'; dkRender(); } }, '-', ...common);
    stMenu(x, y, items);
    return;
  }
  stMenu(x, y, [{ head: tr('Takt {n}', { n: Math.floor(b0 / bar + 1e-6) + 1 }) }, ...common]);
}
function stClipMenu(k, t) {
  const P = Studio.st.proj, tk = stTrack(k.track), inside = t > k.start + 0.01 && t < k.start + (k.loop || k.len) - 0.01;
  const rep = (n) => ({ label: n === 1 ? tr('Bez opakovania') : tr('Opakovať {n}×', { n }), on: n === 1 ? !k.loop : Math.abs((k.loop || 0) - n * k.len) < 1e-3, act: () => stCmd('clip-set', { id: k.id, loop: n === 1 ? 0 : n * k.len }) });
  return [
    { head: k.name || '' },
    k.type !== 'audio' ? { label: tr('Upraviť'), act: () => { Dock.tab = 'clip'; dkRender(); } } : null,
    { label: tr('Premenovať'), act: async () => { const name = await ask({ title: tr('Premenovať klip'), value: k.name || '', ok: tr('Premenovať') }); if (name) stCmd('clip-set', { id: k.id, name }); } },
    { label: tr('Duplikovať'), key: 'Ctrl+D', act: () => stDup(k.id) },
    { label: tr('Strihnúť tu'), key: 'S', disabled: !inside, act: () => stCmd('clip-split', { id: k.id, t: stSnap(t, null) > k.start && stSnap(t, null) < k.start + (k.loop || k.len) ? stSnap(t, null) : t }) },
    '-', rep(1), rep(2), rep(4), rep(8),
    k.type === 'audio' ? '-' : null,
    k.type === 'audio' ? { label: tr('Otočiť (prehrávať odzadu)'), on: !!k.rev, act: () => stCmd('clip-set', { id: k.id, rev: !k.rev }) } : null,
    k.type === 'audio' && k.takes && k.takes.length > 1 ? { label: tr('Take-y ({n})…', { n: k.takes.length }), act: () => { Dock.tab = 'clip'; dkRender(); } } : null,
    k.type === 'audio' && tk && (tk.kind === 'guitar' || tk.kind === 'bass' || tk.kind === 'audio') ? { label: tr('Zapísať do tabu'), act: () => tbFromClip(k.id) } : null,
    '-',
    { label: tr('Zmazať'), key: 'Del', danger: true, act: () => stCmd('clip-del', { id: k.id }) },
  ];
}
function stDup(id) { stCmd('clip-dup', { id }).then((r) => { if (r && r.id) stSelectClip(r.id); }); }
function stSeek(t, local) {
  Studio.pos = t; Studio.posT = performance.now();
  if (!local) stCmd('cursor', { t });
  stTimeView(); stDraw(); dkTick();
}

// ---------------- dragging sounds in: files from the computer and effects from the library ----------------
function stDropInfo(e) {
  const dt = e.dataTransfer;
  if (!dt) return null;
  const types = [...dt.types];
  const fx = types.includes('text/x-vitrium-fx'), file = types.includes('Files');
  if (!fx && !file) return null;
  const h = stHit(e), P = Studio.st.proj;
  let lane = h.zone === 'lane' ? h.lane : -1;
  if (lane >= 0) { const t = P.tracks[lane]; if (fx ? t.kind !== 'fx' : t.kind === 'drums' || t.kind === 'keys' || t.kind === 'fx') lane = -1; }
  return { fx, file, lane, t: Math.max(0, stSnap(h.t, e)) };
}
function stDragOver(e) {
  if (!Studio.st) return;
  const i = stDropInfo(e);
  if (!i) return;
  e.preventDefault();
  e.dataTransfer.dropEffect = 'copy';
  if (!Studio.drop || Studio.drop.t !== i.t || Studio.drop.lane !== i.lane) { Studio.drop = i; stDraw(); }
}
function stDrop(e) {
  const i = stDropInfo(e);
  Studio.drop = null;
  if (!i) { stDraw(); return; }
  e.preventDefault();
  const P = Studio.st.proj, t = i.lane >= 0 ? P.tracks[i.lane] : null;
  if (i.fx) {
    const id = e.dataTransfer.getData('text/x-vitrium-fx');
    stCmd('fx-add', { id, track: t ? t.id : 0, t: i.t }).then((r) => { if (r && r.id) stSelectClip(r.id); });
  } else {
    const f = e.dataTransfer.files && e.dataTransfer.files[0];
    if (f) stImport(f, t ? t.id : 0, i.t);
  }
  stDraw();
}

// ---------------- popup menu ----------------
function stMenu(x, y, items, cls) {
  stMenuClose();
  const m = document.createElement('div');
  m.className = 'st-menu' + (cls ? ' ' + cls : '');
  m.setAttribute('role', 'menu');
  for (const it of items) {
    if (!it) continue;
    if (it === '-') { if (m.lastChild && m.lastChild.tagName !== 'HR') m.append(document.createElement('hr')); continue; }
    if (it.head !== undefined) { const h = document.createElement('div'); h.className = 'st-menu-h'; h.textContent = it.head; m.append(h); continue; }
    const b = document.createElement('button');
    b.type = 'button'; b.setAttribute('role', it.on !== undefined ? 'menuitemcheckbox' : 'menuitem');
    if (it.on !== undefined) b.setAttribute('aria-checked', String(!!it.on));
    b.className = (it.danger ? 'danger' : '') + (it.on ? ' on' : '');
    b.disabled = !!it.disabled;
    b.innerHTML = `${it.icon || (it.on !== undefined ? '<i class="st-chk"></i>' : '')}<span class="st-ml"><b>${stEsc(it.label)}</b>${it.hint ? `<small>${stEsc(it.hint)}</small>` : ''}</span>${it.key ? `<kbd>${stEsc(it.key)}</kbd>` : ''}`;
    b.onclick = () => { stMenuClose(); it.act(); };
    m.append(b);
  }
  if (m.lastChild && m.lastChild.tagName === 'HR') m.lastChild.remove();
  document.body.append(m);
  const r = m.getBoundingClientRect();
  m.style.left = Math.max(8, Math.min(x, innerWidth - r.width - 8)) + 'px';
  m.style.top = (y + r.height > innerHeight - 8 ? Math.max(8, y - r.height) : y) + 'px';
  Studio.menu = m;
  m.addEventListener('keydown', (e) => {
    const bs = [...m.querySelectorAll('button:not(:disabled)')], i = bs.indexOf(document.activeElement);
    if (e.key === 'ArrowDown') { e.preventDefault(); (bs[i + 1] || bs[0]).focus(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); (bs[i - 1] || bs[bs.length - 1]).focus(); }
    else if (e.key === 'Escape' || e.key === 'Tab') { e.preventDefault(); stMenuClose(); }
  });
  setTimeout(() => { document.addEventListener('pointerdown', stMenuOutside, true); window.addEventListener('blur', stMenuClose); }, 0);
  const first = m.querySelector('button:not(:disabled)');
  if (first) first.focus({ preventScroll: true });
}
function stMenuOutside(e) { if (Studio.menu && !Studio.menu.contains(e.target)) stMenuClose(); }
function stMenuClose() {
  if (!Studio.menu) return;
  Studio.menu.remove(); Studio.menu = null;
  document.removeEventListener('pointerdown', stMenuOutside, true);
  window.removeEventListener('blur', stMenuClose);
}

// ---------------- import / export ----------------
async function stImport(file, trackId, at) {
  if (!file) return;
  stMsg(tr('Načítavam {name}…', { name: file.name }));
  try {
    const rate = (Live.info && Live.info.rate) || 48000;
    const ac = new OfflineAudioContext(2, 1, rate);
    const ab = await ac.decodeAudioData(await file.arrayBuffer());
    const n = ab.length, L = ab.getChannelData(0), R = ab.numberOfChannels > 1 ? ab.getChannelData(1) : L, f = new Float32Array(2 * n);
    for (let i = 0; i < n; i++) { f[2 * i] = L[i]; f[2 * i + 1] = R[i]; }
    if (at !== undefined) await stCmd('cursor', { t: at });
    const r = await livePost(`/api/studio/import?rate=${ab.sampleRate}&name=${encodeURIComponent(file.name)}&track=${trackId || 0}`, f, true);
    if (!r.ok) { stMsg(r.error || tr('neznáma chyba'), true); return; }
    stApply(r);
    const k = r.proj.clips[r.proj.clips.length - 1];
    if (k) stSelectClip(k.id);
    stMsg(tr('Pridané: {name}', { name: file.name }));
  } catch (e) { stMsg(tr('Tento súbor neviem prečítať ({err}).', { err: e.message }), true); }
}
// export formats: WAV and FLAC in full quality (24 bit), MP3 for sending and the web (LAME, in the engine)
const ST_FMTS = [['wav', 'WAV (24 bit)', 'WAV'], ['flac', 'FLAC (bezstratový, 24 bit)', 'FLAC'], ['mp3', 'MP3 320 kb/s', 'MP3'], ['mp3-192', 'MP3 192 kb/s (menší)', 'MP3']];
function stFmt() { const f = localStorage.getItem('gitamp.exportFmt'); return ST_FMTS.some(([v]) => v === f) ? f : 'wav'; }
function stFmtShow() { const f = ST_FMTS.find(([v]) => v === stFmt()), l = $('#stExport .st-lbl'); if (l) l.textContent = 'Export ' + f[2]; }
function stSetFmt(v) { localStorage.setItem('gitamp.exportFmt', v); stFmtShow(); }
// re-amping: new takes from the clean input (DI) with the amp as it is set now; o: { track } or { clip }
async function stReamp(o) {
  const p = stAmpPreset();
  stMsg(tr('Nahrávam s aktuálnym zvukom…'));
  const r = await stCmd('reamp', { ...o, preset: p ? { name: p.name } : null });
  if (r && r.reamped) stMsg(tr('Hotovo: {n}× nový take so zvukom „{name}“. Pôvodné nahrávky ostali na výber v klipe.', { n: r.reamped.clips, name: r.reamped.tone }));
}
const stHasDi = (k) => !!(k && Studio.st && Studio.st.proj.di && Studio.st.proj.di[k.file]);
async function stExport() {
  const fmt = stFmt();
  stMsg(tr('Exportujem {fmt}…', { fmt: tr(ST_FMTS.find(([v]) => v === fmt)[1]) }));
  const r = await stCmd('export', { fmt });
  if (r && r.exported) {
    Studio.lastExport = r.exported.file;
    stMsg(tr('Uložené: {name}', { name: r.exported.name }) + (r.exported.quieter ? ' ' + tr('(stíšené, aby neskreslilo)') : ''));
    livePost('/api/studio', { op: 'reveal', file: r.exported.file }).catch(() => {});
  }
}

// ---------------- playing notes: the PC keyboard and MIDI ----------------
// physical keys (layout-independent): the home row plays white keys, the row above the black ones
const ST_KEYS = { KeyA: 0, KeyW: 1, KeyS: 2, KeyE: 3, KeyD: 4, KeyF: 5, KeyT: 6, KeyG: 7, KeyY: 8, KeyH: 9, KeyU: 10, KeyJ: 11, KeyK: 12, KeyO: 13, KeyL: 14, KeyP: 15, Semicolon: 16, Quote: 17 };
const ST_PADS = ['KeyA', 'KeyS', 'KeyD', 'KeyF', 'KeyG', 'KeyH', 'KeyJ', 'KeyK', 'KeyL', 'Semicolon']; // drum lanes 0..9
const ST_GM = { 35: 0, 36: 0, 37: 1, 38: 1, 40: 1, 39: 2, 42: 3, 44: 3, 46: 4, 48: 5, 50: 5, 45: 6, 47: 6, 41: 7, 43: 7, 49: 8, 52: 8, 55: 8, 57: 8, 51: 9, 53: 9, 59: 9 };
function stKeyLabel(code) { // what is printed on that key in the user's layout (QWERTZ: Y and Z swap)
  const m = Studio.keyLabels;
  const v = m && m.get(code);
  if (v) return v.toUpperCase();
  return { Semicolon: ';', Quote: "'" }[code] || code.replace('Key', '');
}
function stTypeTarget() { // where played notes go: the armed track, else the chosen one, else the first keys/drums track
  if (!Studio.st) return null;
  const P = Studio.st.proj, ok = (t) => t && (t.kind === 'keys' || t.kind === 'drums');
  const a = stTrack(P.arm), s = stTrack(Studio.selTrack);
  return ok(a) ? a : ok(s) ? s : P.tracks.find((t) => t.kind === 'keys') || P.tracks.find((t) => t.kind === 'drums') || null;
}
function stLive(track, ev, n, v) { // one request after another, so a note-off never overtakes its note-on
  Studio.liveQ = (Studio.liveQ || Promise.resolve()).then(() => livePost('/api/studio', { op: 'live', track, e: ev, n, v })).catch(() => {});
}
function stAllOff() {
  for (const [, x] of Studio.held) stLive(x.track, 'off', x.n, 0);
  Studio.held.clear();
  for (const [, x] of Studio.midiNotes) stLive(x.track, 'off', x.n, 0);
  Studio.midiNotes.clear();
  dkKeysLit();
}
function stTypingSet(on) {
  on = !!on;
  if (Studio.typing === on) return;
  Studio.typing = on;
  stToggle($('#stType'), on);
  if (!on) stAllOff();
  if (on && navigator.keyboard && navigator.keyboard.getLayoutMap && !Studio.keyLabels) navigator.keyboard.getLayoutMap().then((m) => { Studio.keyLabels = m; dkRender(true); }).catch(() => {});
  if (on) {
    const t = stTypeTarget();
    if (!t) stMsg('Klávesnica PC hrá na stopu Klávesy alebo Bicie – pridaj ju cez + Stopa.');
    else stMsg(t.kind === 'drums'
      ? tr('Klávesnica PC hrá bicie na stopu {name}: {keys}.', { name: t.name, keys: ST_PADS.map(stKeyLabel).join(' ') })
      : tr('Klávesnica PC hrá na stopu {name}: rad {white} = biele klávesy, {black} = čierne, {down}/{up} = oktáva.', { name: t.name, white: 'A S D F G H J K L', black: ['KeyW', 'KeyE', 'KeyT', 'KeyY', 'KeyU'].map(stKeyLabel).join(' '), down: stKeyLabel('KeyZ'), up: stKeyLabel('KeyX') }));
  }
  dkRender();
}
function stTypeKey(e, down) {
  if (!Studio.typing || e.ctrlKey || e.metaKey || e.altKey) return false;
  const code = e.code;
  if (!down) { // release what this key started, wherever it went
    const x = Studio.held.get(code);
    if (!x) return code in ST_KEYS || ST_PADS.includes(code);
    Studio.held.delete(code);
    if (x.n >= 0) stLive(x.track, 'off', x.n, 0);
    dkKeysLit();
    return true;
  }
  const t = stTypeTarget();
  if (!t) return false;
  if (t.kind === 'drums') {
    const lane = ST_PADS.indexOf(code);
    if (lane < 0) return false;
    e.preventDefault();
    if (!e.repeat) { stLive(t.id, 'hit', lane, e.shiftKey ? 1 : Studio.vel); dkPadFlash(lane); }
    return true;
  }
  if (code === 'KeyZ' || code === 'KeyX') {
    e.preventDefault();
    if (!e.repeat) { stAllOff(); Studio.octave = Math.max(1, Math.min(7, Studio.octave + (code === 'KeyZ' ? -1 : 1))); stMsg(tr('Oktáva: C{n}', { n: Studio.octave })); dkKeysLit(); }
    return true;
  }
  if (code === 'KeyC' || code === 'KeyV') {
    e.preventDefault();
    if (!e.repeat) { Studio.vel = Math.max(0.2, Math.min(1, Math.round((Studio.vel + (code === 'KeyC' ? -0.1 : 0.1)) * 10) / 10)); stMsg(tr('Sila úderu: {v} %', { v: Math.round(Studio.vel * 100) })); }
    return true;
  }
  if (!(code in ST_KEYS)) return false;
  e.preventDefault();
  if (e.repeat || Studio.held.has(code)) return true;
  const n = 12 * (Studio.octave + 1) + ST_KEYS[code];
  if (n > 127) return true;
  Studio.held.set(code, { track: t.id, n });
  stLive(t.id, 'on', n, Studio.vel);
  dkKeysLit();
  return true;
}
function stMidi() { // Web MIDI: keyboards and pads (asked once; the desktop app allows it without a prompt)
  if (Studio.midiAsked || !navigator.requestMIDIAccess) return;
  Studio.midiAsked = true;
  navigator.requestMIDIAccess().then((acc) => {
    Studio.midi = acc;
    const hook = () => { for (const inp of acc.inputs.values()) inp.onmidimessage = stMidiMsg; dkRender(true); };
    acc.onstatechange = hook;
    hook();
  }).catch(() => { Studio.midi = null; });
}
function stMidiMsg(e) {
  const [st, a, b] = e.data, cmd = st & 0xf0;
  if (cmd === 0x80 || (cmd === 0x90 && b === 0)) {
    const x = Studio.midiNotes.get(a);
    if (x) { Studio.midiNotes.delete(a); stLive(x.track, 'off', a, 0); dkKeysLit(); }
    return;
  }
  const t = stTypeTarget();
  if (!t) return;
  if (cmd === 0x90) {
    if (t.kind === 'drums') { const lane = ST_GM[a]; if (lane !== undefined) { stLive(t.id, 'hit', lane, Math.max(0.05, b / 127)); dkPadFlash(lane); } return; }
    Studio.midiNotes.set(a, { track: t.id, n: a });
    stLive(t.id, 'on', a, Math.max(0.05, b / 127));
    dkKeysLit();
  } else if (cmd === 0xb0 && a === 64 && t.kind === 'keys') stLive(t.id, 'sus', 0, b >= 64 ? 1 : 0);
}

// ---------------- keyboard ----------------
function stKey(e) {
  if (Studio.view !== 'studio' || !Studio.st) return;
  const tag = (e.target && e.target.tagName) || '';
  if (/^(INPUT|SELECT|TEXTAREA)$/.test(tag) || e.target.isContentEditable || document.querySelector('dialog[open]') || !$('#settings').hidden) return;
  if (Studio.menu) return;
  if (prKey(e)) return; // the piano roll has focus
  if (stTypeKey(e, true)) return;
  const k = e.key.toLowerCase(), mod = e.ctrlKey || e.metaKey, P = Studio.st.proj;
  if (k === ' ') { e.preventDefault(); stPlay(); }
  else if (k === 'r' && !mod) { e.preventDefault(); stRecord(); }
  else if (k === 'k' && mod) { e.preventDefault(); stTypingSet(!Studio.typing); }
  else if ((k === 'delete' || k === 'backspace') && Studio.sel) { e.preventDefault(); const id = Studio.sel; Studio.sel = 0; stCmd('clip-del', { id }); }
  else if ((k === 'delete' || k === 'backspace') && Studio.selMark) { e.preventDefault(); const id = Studio.selMark; Studio.selMark = 0; stCmd('mark-del', { id }); }
  else if (k === 's' && !mod) { e.preventDefault(); stSplit(); }
  else if (k === 'd' && mod && Studio.sel) { e.preventDefault(); stDup(Studio.sel); }
  else if (k === 'z' && mod) { e.preventDefault(); stCmd(e.shiftKey ? 'redo' : 'undo'); }
  else if (k === 'y' && mod) { e.preventDefault(); stCmd('redo'); }
  else if (k === 'home' || k === 'enter') { e.preventDefault(); $('#stHome').click(); }
  else if (k === 'm' && !mod) { e.preventDefault(); $('#stMetro').click(); }
  else if (k === 'l' && !mod) { e.preventDefault(); stLoopToggle(); }
  else if ((k === 'arrowleft' || k === 'arrowright') && !mod && !Studio.playing) {
    e.preventDefault();
    const beat = 60 / P.bpm, step = e.shiftKey ? beat : beat * P.beats, dir = k === 'arrowleft' ? -1 : 1;
    const t = Math.max(0, (Math.round(P.cursor / step + 1e-6) + dir) * step);
    stSeek(t);
  }
  else if ((k === '+' || k === '=') && !mod) { e.preventDefault(); stZoomTo(Studio.zoom * 1.25); }
  else if (k === '-' && !mod) { e.preventDefault(); stZoomTo(Studio.zoom / 1.25); }
}

// ---------------- setup ----------------
function stInit() {
  if (!LIVE) return; // the studio needs the sound engine (Vitrium app / Vitrium Live)
  $('#views').hidden = false;
  $('#stMsg').dataset.off = tr('Zvuk je vypnutý – zapni ho hore tlačidlom Zapnúť, štúdio hrá cez zvukovku.');
  for (const b of document.querySelectorAll('#views button')) b.onclick = () => stShowView(b.dataset.v);
  $('#stPlay').onclick = stPlay;
  $('#stRec').onclick = stRecord;
  $('#stHome').onclick = () => { Studio.pos = 0; stCmd('home'); $('#stLanes').scrollLeft = 0; };
  $('#stBpm').onchange = () => stCmd('set', { bpm: +$('#stBpm').value });
  $('#stBeats').onchange = () => stCmd('set', { beats: +$('#stBeats').value });
  $('#stMetro').onclick = () => stCmd('set', { metro: !Studio.st.proj.metro });
  $('#stCount').onclick = () => stCmd('set', { countIn: !Studio.st.proj.countIn });
  $('#stLoop').onclick = stLoopToggle;
  $('#stType').onclick = () => stTypingSet(!Studio.typing);
  $('#stMark').onclick = (e) => { const r = e.currentTarget.getBoundingClientRect(); stAddMarkMenu(r.left, r.bottom + 6, Studio.st.proj.cursor); };
  $('#stUndo').onclick = () => stCmd('undo');
  $('#stRedo').onclick = () => stCmd('redo');
  $('#stSplit').onclick = stSplit;
  $('#stExport').onclick = stExport;
  stFmtShow();
  $('#stImport').onchange = (e) => { const tid = Studio.importTrack || 0; Studio.importTrack = 0; stImport(e.target.files[0], tid); e.target.value = ''; };
  $('#stProj').onchange = () => stCmd('open', { name: $('#stProj').value });
  $('#stProjMore').onclick = (e) => stProjMenu(e.currentTarget);
  // the canvases read their colours once per look: repaint them as soon as the look changes (Settings → App)
  new MutationObserver(() => { if (Studio.st) { stDraw(); prDraw(); } }).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  $('#stZoom').oninput = () => stZoomTo(stSliderToZoom(+$('#stZoom').value));
  const cv = $('#stCanvas');
  cv.addEventListener('pointerdown', stPointerDown);
  cv.addEventListener('pointermove', stPointerMove);
  cv.addEventListener('pointerup', stPointerUp);
  cv.addEventListener('pointercancel', () => { Studio.drag = null; stDraw(); });
  cv.addEventListener('pointerleave', () => { if (!Studio.drag && Studio.hover) { Studio.hover = null; Studio.hoverKey = ''; stDraw(); } });
  cv.addEventListener('dblclick', stDblClick);
  cv.addEventListener('contextmenu', stContext);
  cv.addEventListener('dragover', stDragOver);
  cv.addEventListener('dragleave', () => { if (Studio.drop) { Studio.drop = null; stDraw(); } });
  cv.addEventListener('drop', stDrop);
  $('#stLanes').addEventListener('scroll', () => stDraw(), { passive: true });
  $('#stLanes').addEventListener('wheel', (e) => { // Ctrl + wheel = zoom around the mouse
    if (!e.ctrlKey) return;
    e.preventDefault();
    const r = cv.getBoundingClientRect(), x = e.clientX - r.left;
    stZoomTo(Studio.zoom * (e.deltaY < 0 ? 1.18 : 1 / 1.18), x);
  }, { passive: false });
  new ResizeObserver(() => stResize()).observe($('#stLanes'));
  document.addEventListener('keydown', (e) => { if (Studio.view === 'studio') stKey(e); else if (Studio.view === 'tabs') tbKey(e); });
  document.addEventListener('keyup', (e) => { if (Studio.view === 'studio') stTypeKey(e, false); });
  window.addEventListener('blur', () => { if (Studio.held.size) stAllOff(); });
  dkInit();
  tbInit();
  let v = 'amp'; try { v = localStorage.getItem('vitrium.view') || 'amp'; } catch (e) { /* ignore */ }
  stShowView(['studio', 'tabs'].includes(v) ? v : 'amp');
  setInterval(() => { if (Studio.view === 'studio') stTransportView(); if (Studio.view === 'tabs') tbTransport(); }, 1000); // the sound was switched on/off
}
function stProjMenu(btn) {
  const r = btn.getBoundingClientRect();
  stMenu(r.left, r.bottom + 6, [
    { head: Studio.st ? Studio.st.proj.name : tr('Projekt') },
    { label: tr('Nový projekt…'), hint: tr('prázdna pesnička s vlastným priečinkom'), act: async () => {
      const name = await ask({ title: tr('Nový projekt'), text: tr('Názov projektu'), value: tr('Pesnička {n}', { n: (Studio.st ? Studio.st.projects.length : 0) + 1 }), ok: tr('Vytvoriť') });
      if (name) { Studio.peaks.clear(); stCmd('new', { name }); }
    } },
    { label: tr('Premenovať…'), act: async () => {
      const name = await ask({ title: tr('Premenovať projekt'), value: Studio.st.proj.name, ok: tr('Premenovať') });
      if (name && name !== Studio.st.proj.name) stCmd('rename', { name });
    } },
    '-',
    { label: tr('Pridať zvukový súbor…'), hint: tr('WAV, MP3, FLAC… na miesto prehrávania'), act: () => { Studio.importTrack = 0; $('#stImport').click(); } },
    { label: tr('Otvoriť priečinok projektu'), hint: tr('nahrávky a exporty'), act: () => stCmd('reveal') },
  ]);
}
function stZoomTo(z, anchorX) {
  z = Math.max(5, Math.min(800, z));
  const lanes = $('#stLanes'), ax = anchorX === undefined ? lanes.clientWidth / 2 : anchorX, t = (lanes.scrollLeft + ax) / Studio.zoom;
  Studio.zoom = z;
  $('#stZoom').value = stZoomToSlider(z);
  stResize();
  lanes.scrollLeft = Math.max(0, t * z - ax);
  stDraw();
  clearTimeout(stZoomTo.t);
  stZoomTo.t = setTimeout(() => livePost('/api/studio', { op: 'set', zoom: Studio.zoom }).catch(() => {}), 600);
}
function stSplit() {
  const k = stClipById(Studio.sel);
  if (!k) { stMsg('Vyber klip (klikni naň) a daj prehrávanie na miesto strihu.'); return; }
  const t = stNow();
  if (t <= k.start || t >= k.start + (k.loop || k.len)) { stMsg('Prehrávanie nie je v tomto klipe – klikni do klipu tam, kde ho chceš strihnúť.'); return; }
  stCmd('clip-split', { id: k.id, t });
}
stInit();
window.VitriumStudio = { S: Studio, now: stNow, Dock, Band, BAND, Tabs: typeof Tabs !== 'undefined' ? Tabs : null, geo: { ST_RULER, ST_LANE, ST_MK, ST_LPB, ST_ADD } }; // for tests
