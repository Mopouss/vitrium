// ==================== PRESET BROWSER, FAVOURITES, RECENT, COMPARE, UNDO / REDO ====================
// Spliced into app.js at //@BROWSE@ (shares its scope; uses slRef / slVal of src/setlist.js – presets are kept by name).
// Browser: search over names, descriptions and groups (Slovak and English, without diacritics), favourites (★),
// recently used, own presets, groups; arrow keys audition the presets one by one. Undo / redo: every change of the sound
// (knobs, pedals, scenes, a preset loaded) is a step – Ctrl+Z / Ctrl+Y or the ↶ ↷ buttons. Compare: the edited sound
// against the saved preset, back and forth, without losing the edits.
const K_FAV = 'gitamp.presetFav.v1', K_RECENT = 'gitamp.presetRecent.v1', BR_RECENT_N = 15, HIST_N = 100;
const BR = { filter: 'all', q: '', at: -1 };
const HIST = { list: [], i: -1, t: 0, mute: 0, saved: '', savedBy: {} }; // snapshots: JSON of { sel, p: presetParams(state) }; saved = the preset as loaded / saved
const CMP = { on: false, edit: '' };

const brRead = (k) => { try { const a = JSON.parse(LS.get(k) || '[]'); return Array.isArray(a) ? a.filter((r) => r && (r.t === 'f' || r.t === 'u') && typeof r.name === 'string') : []; } catch (e) { return []; } };
const brSame = (a, b) => a && b && a.t === b.t && a.name === b.name;
const brFavs = () => brRead(K_FAV);
const brIsFav = (ref) => !!ref && brFavs().some((r) => brSame(r, ref));
function brFavToggle(v) {
  const ref = slRef(v); if (!ref) return;
  const f = brFavs(), i = f.findIndex((r) => brSame(r, ref));
  if (i >= 0) f.splice(i, 1); else f.push(ref);
  LS.set(K_FAV, JSON.stringify(f)); brBar(); if ($('#brDlg').open) brRender();
}
function brRecent(v) { // selectPreset: the newest first
  const ref = slRef(v); if (!ref) return;
  const r = brRead(K_RECENT).filter((x) => !brSame(x, ref)); r.unshift(ref);
  LS.set(K_RECENT, JSON.stringify(r.slice(0, BR_RECENT_N)));
}
function presetRenamed(from, to) { // an own preset got a new name: favourites, recent and setlists follow it
  const fix = (r) => { if (r && r.t === 'u' && r.name === from) r.name = to; };
  [K_FAV, K_RECENT].forEach((k) => { const a = brRead(k); a.forEach(fix); LS.set(k, JSON.stringify(a)); });
  if (SL.data) { SL.data.lists.forEach((L) => L.songs.forEach((s) => fix(s.preset))); slSave(); }
}

// ---------------- the browser ----------------
const brFold = (s) => String(s).normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
function brItems() {
  const own = userPresets().map((p, i) => ({ v: 'u:' + i, name: String(p.name), cat: tr('Moje'), desc: '', key: brFold(p.name), own: true }));
  const fac = FACTORY.map((p, i) => {
    const g = PRESET_GROUPS.find((x) => x[0] === p.cat);
    return { v: 'f:' + i, name: tr(p.name), cat: g ? tr(g[1]) : '', desc: tr(p.desc || ''), cat0: p.cat, key: brFold([p.name, tr(p.name), p.desc, tr(p.desc || ''), g ? g[1] + ' ' + tr(g[1]) : ''].join(' ')) };
  });
  return fac.concat(own);
}
function brList() {
  let a = brItems();
  const F = BR.filter;
  if (F === 'fav') { const f = brFavs(); a = f.map((r) => a.find((x) => x.v === slVal(r))).filter(Boolean); }
  else if (F === 'recent') { const r = brRead(K_RECENT); a = r.map((x) => a.find((y) => y.v === slVal(x))).filter(Boolean); }
  else if (F === 'own') a = a.filter((x) => x.own);
  else if (F !== 'all') a = a.filter((x) => x.cat0 === F);
  const words = brFold(BR.q).split(/\s+/).filter(Boolean);
  if (words.length) a = a.filter((x) => words.every((w) => x.key.includes(w)));
  return a;
}
function brBuild() {
  const d = el('dialog', 'dlg brdlg'); d.id = 'brDlg'; d.setAttribute('aria-labelledby', 'brTitle');
  d.innerHTML = '<h3 id="brTitle"></h3><input type="search" id="brQ" autocomplete="off" spellcheck="false"><div class="br-chips" id="brChips" role="group"></div>' +
    '<div class="br-list" id="brList" role="listbox" tabindex="-1"></div><div class="dlg-btns"><span class="br-count" id="brCount"></span><span class="sl-sp"></span><button class="small-btn on" id="brClose" type="button"></button></div>';
  document.body.append(d);
  $('#brTitle').textContent = tr('Prehliadač predvolieb');
  $('#brClose').textContent = tr('Zavrieť');
  const q = $('#brQ');
  q.placeholder = tr('Hľadať: kapela, štýl, zosilňovač…'); q.setAttribute('aria-label', tr('Hľadať predvoľbu'));
  q.addEventListener('input', () => { BR.q = q.value; brRender(); BR.at = -1; }); // a new search: the arrows start at its top
  q.addEventListener('keydown', (e) => {
    const rows = [...$('#brList').children];
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { // audition one by one
      e.preventDefault(); if (!rows.length) return;
      BR.at = Math.max(0, Math.min(rows.length - 1, BR.at + (e.key === 'ArrowDown' ? 1 : -1)));
      brPick(rows[BR.at].dataset.v);
    } else if (e.key === 'Enter') { e.preventDefault(); if (BR.at < 0 && rows.length) brPick(rows[0].dataset.v); d.close(); }
  });
  const chips = [['all', 'Všetky'], ['fav', '★ Obľúbené'], ['recent', 'Naposledy použité'], ['own', 'Moje'], ...PRESET_GROUPS];
  chips.forEach(([k, t]) => {
    const b = el('button', 'br-chip'); b.type = 'button'; b.textContent = tr(t); b.dataset.f = k;
    b.addEventListener('click', () => { BR.filter = k; BR.at = -1; brRender(); q.focus(); });
    $('#brChips').append(b);
  });
  $('#brClose').addEventListener('click', () => d.close());
}
function brPick(v) {
  if (v !== presetSel) selectPreset(v);
  const rows = [...$('#brList').children];
  BR.at = rows.findIndex((r) => r.dataset.v === v);
  rows.forEach((r, i) => { r.classList.toggle('cur', i === BR.at); r.setAttribute('aria-selected', String(i === BR.at)); });
  if (rows[BR.at]) rows[BR.at].scrollIntoView({ block: 'nearest' });
}
function brRender() {
  $('#brChips').querySelectorAll('button').forEach((b) => { const on = b.dataset.f === BR.filter; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); });
  const a = brList(), box = $('#brList'), favs = brFavs();
  box.innerHTML = '';
  a.forEach((x, i) => {
    const r = el('div', 'br-row'); r.dataset.v = x.v; r.setAttribute('role', 'option');
    const cur = x.v === presetSel; if (cur) { r.classList.add('cur'); BR.at = i; } r.setAttribute('aria-selected', String(cur));
    const fav = el('button', 'br-fav'); fav.type = 'button';
    const isF = favs.some((f) => slVal(f) === x.v);
    fav.textContent = isF ? '★' : '☆'; fav.classList.toggle('on', isF);
    fav.title = tr(isF ? 'Odobrať z obľúbených' : 'Pridať medzi obľúbené'); fav.setAttribute('aria-label', fav.title + ': ' + x.name);
    fav.addEventListener('click', (e) => { e.stopPropagation(); brFavToggle(x.v); });
    const t = el('div', 'br-txt'), n = el('b'), c = el('span', 'br-cat'), ds = el('span', 'br-desc');
    n.textContent = x.name; c.textContent = x.cat; ds.textContent = x.desc;
    t.append(n, c, ds);
    r.append(fav, t);
    r.addEventListener('click', () => brPick(x.v));
    r.addEventListener('dblclick', () => $('#brDlg').close());
    box.append(r);
  });
  if (!a.length) box.append(el('p', 'br-none', BR.filter === 'fav' && !BR.q ? 'Zatiaľ nemáš obľúbené – klikni na ☆ pri predvoľbe.' : BR.filter === 'recent' && !BR.q ? 'Zatiaľ žiadne.' : 'Nič sa nenašlo.'));
  $('#brCount').textContent = tr('Predvolieb: {n}', { n: a.length });
}
function brOpen() {
  BR.q = ''; $('#brQ').value = ''; BR.at = -1;
  brRender(); $('#brDlg').showModal(); $('#brQ').focus();
  const c = $('#brList .cur'); if (c) c.scrollIntoView({ block: 'center' });
}

// ---------------- undo / redo ----------------
const histNow = () => JSON.stringify({ sel: presetSel, p: presetParams(state) });
function histPush(js) {
  if (HIST.list[HIST.i] === js) return;
  HIST.list.splice(HIST.i + 1); HIST.list.push(js);
  if (HIST.list.length > HIST_N) HIST.list.shift();
  HIST.i = HIST.list.length - 1; brBar();
}
function histFlush() { if (HIST.t) { clearTimeout(HIST.t); HIST.t = 0; histPush(histNow()); } }
function histTouch() { // changed(true): a knob turned, a pedal switched… one step when it stops moving
  if (HIST.mute) return;
  if (CMP.on) { CMP.on = false; CMP.edit = ''; } // editing while comparing: go on from the saved sound (the edits stay in the history)
  clearTimeout(HIST.t); HIST.t = setTimeout(() => { HIST.t = 0; histPush(histNow()); }, 350);
  brBar();
}
function brLoaded() { // applyPresetParams: a preset was loaded
  if (HIST.mute) return;
  histFlush();
  HIST.saved = HIST.savedBy[presetSel] = histNow(); CMP.on = false; CMP.edit = '';
  histPush(HIST.saved);
}
function brSaved() { HIST.saved = HIST.savedBy[presetSel] = histNow(); CMP.on = false; brRecent(presetSel); brBar(); } // the preset was saved as it sounds now
function histRestore(js) {
  HIST.mute++;
  const o = JSON.parse(js);
  try {
    if (o.sel !== presetSel) { presetSel = o.sel; LS.set('gitamp.presetSel', presetSel); } // a step back over a preset change: that preset again
    applyPresetParams(o.p); renderPresets();
  } finally { HIST.mute--; }
  HIST.saved = HIST.savedBy[presetSel] || '';
  if (js !== HIST.saved) { dirty = true; $('#pDirty').textContent = tr('● zmenené'); }
}
function histStep(d) {
  histFlush();
  const j = HIST.i + d;
  if (j < 0 || j >= HIST.list.length) return false;
  HIST.i = j; CMP.on = false; CMP.edit = '';
  histRestore(HIST.list[j]); brBar();
  status(tr(d < 0 ? 'Späť: krok {i} z {n}' : 'Znova: krok {i} z {n}', { i: j + 1, n: HIST.list.length }));
  return true;
}
// ---------------- compare with the saved preset ----------------
function brCompare() {
  histFlush();
  if (!CMP.on) {
    if (!dirty || !HIST.saved) return;
    CMP.edit = histNow(); CMP.on = true;
    histRestore(HIST.saved); dirty = false;
    $('#pDirty').textContent = tr('◐ počúvaš uloženú');
  } else {
    CMP.on = false;
    histRestore(CMP.edit); CMP.edit = '';
  }
  brBar();
}

function brBar() { // the buttons in the preset bar
  const f = $('#pFav'); if (!f) return;
  const isF = brIsFav(slRef(presetSel));
  f.textContent = isF ? '★' : '☆'; f.classList.toggle('on', isF);
  f.title = tr(isF ? 'Odobrať z obľúbených' : 'Pridať medzi obľúbené'); f.setAttribute('aria-label', f.title);
  $('#pUndo').disabled = !(HIST.i > 0 || HIST.t);
  $('#pRedo').disabled = HIST.i >= HIST.list.length - 1 || !!HIST.t;
  const c = $('#pCmp'); c.disabled = !CMP.on && !dirty; c.classList.toggle('pri', CMP.on); c.setAttribute('aria-pressed', String(CMP.on));
}
function brSetup() {
  brBuild();
  const tip = (s, t) => { $(s).title = tr(t); $(s).setAttribute('aria-label', tr(t)); };
  tip('#pFind', 'Hľadať predvoľbu (Ctrl+F)'); tip('#pUndo', 'Späť (Ctrl+Z)'); tip('#pRedo', 'Znova (Ctrl+Y)'); tip('#pCmp', 'Porovnať úpravy s uloženou predvoľbou');
  $('#pFav').addEventListener('click', () => brFavToggle(presetSel));
  $('#pFind').addEventListener('click', brOpen);
  $('#pUndo').addEventListener('click', () => histStep(-1));
  $('#pRedo').addEventListener('click', () => histStep(1));
  $('#pCmp').addEventListener('click', brCompare);
  document.addEventListener('keydown', (e) => {
    if (!(e.ctrlKey || e.metaKey) || e.altKey || (typeof Studio !== 'undefined' && Studio.view !== 'amp') || document.querySelector('dialog[open]') || (typeof SL !== 'undefined' && SL.gig)) return;
    const t = e.target, typing = t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) && !(t.type === 'range' || t.type === 'checkbox'));
    const k = e.key.toLowerCase();
    if (k === 'f' && !e.shiftKey) { e.preventDefault(); brOpen(); return; }
    if (typing) return;
    if (k === 'z' && !e.shiftKey) { e.preventDefault(); histStep(-1); }
    else if (k === 'y' || (k === 'z' && e.shiftKey)) { e.preventDefault(); histStep(1); }
  });
  if (HIST.i < 0) { HIST.saved = HIST.savedBy[presetSel] = histNow(); histPush(HIST.saved); }
  brBar();
}
