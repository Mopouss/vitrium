// ==================== SETLISTS AND GIG MODE ====================
// Spliced into app.js at //@SETLIST@ (shares its scope). A setlist = songs in order; each song has a preset (kept by its
// name, so it survives new factory presets and own presets being deleted or moved), a scene, a tempo for the delay and
// notes for the stage. The gig view shows the song in big letters; the next / previous song by keyboard (arrows,
// PageUp / PageDown, space – what Bluetooth page turners and foot switches send) or MIDI (actions a:slnext / a:slprev).
// Everything stays in this computer (localStorage); a setlist can be exported to a file together with the own presets it uses.
const K_SETLISTS = 'gitamp.setlists.v1';
const SL_DIVS = [[1, '♩'], [0.75, '♪.'], [0.5, '♪'], [1 / 3, '♪³']]; // delay = this part of a beat
const SL = { data: null, gig: false, hold: false, wake: null };

function slLoad() {
  let d = null;
  try { d = JSON.parse(LS.get(K_SETLISTS) || 'null'); } catch (e) { d = null; }
  if (!d || !Array.isArray(d.lists)) d = { cur: 0, lists: [] };
  d.lists = d.lists.filter((L) => L && typeof L.name === 'string' && Array.isArray(L.songs)).map(slFixList);
  d.cur = Math.max(0, Math.min(d.lists.length - 1, d.cur | 0));
  return d;
}
function slFixList(L) {
  const songs = L.songs.filter((s) => s && typeof s === 'object').slice(0, 200).map((s) => ({
    title: String(s.title || '').slice(0, 80),
    preset: s.preset && (s.preset.t === 'f' || s.preset.t === 'u') && typeof s.preset.name === 'string' ? { t: s.preset.t, name: s.preset.name.slice(0, 80) } : null,
    scene: Number.isInteger(s.scene) && s.scene >= -1 && s.scene < SCENE_N ? s.scene : -1,
    bpm: +s.bpm >= 30 && +s.bpm <= 300 ? Math.round(+s.bpm * 10) / 10 : 0,
    div: SL_DIVS.some(([v]) => Math.abs(v - s.div) < 1e-6) ? +s.div : 1,
    notes: String(s.notes || '').slice(0, 1000),
  }));
  return { name: String(L.name).slice(0, 50) || 'Setlist', at: Math.max(0, Math.min(songs.length - 1, L.at | 0)), songs };
}
function slSave() { if (!LS.set(K_SETLISTS, JSON.stringify(SL.data))) status('Setlist sa nepodarilo uložiť (prehliadač nepovolil úložisko).', true); }
const slList = () => SL.data.lists[SL.data.cur] || null;

// presets are kept by name: { t: 'f' | 'u', name } <-> the value in the preset list ('f:12', 'u:3')
function slRef(v) {
  const [t, i] = String(v).split(':');
  if (t === 'f' && FACTORY[+i]) return { t, name: FACTORY[+i].name };
  if (t === 'u') { const u = userPresets()[+i]; if (u) return { t, name: String(u.name) }; }
  return null;
}
function slVal(ref) {
  if (!ref) return '';
  const i = ref.t === 'f' ? FACTORY.findIndex((p) => p.name === ref.name) : userPresets().findIndex((p) => String(p.name) === ref.name);
  return i >= 0 ? ref.t + ':' + i : '';
}
const slRefName = (ref) => (!ref ? '' : ref.t === 'f' ? tr(ref.name) : ref.name);
const slDelayMs = (s) => Math.round(Math.min(1500, Math.max(20, 60000 / s.bpm * (s.div || 1))));
const slDivLabel = (v) => (SL_DIVS.find(([x]) => Math.abs(x - v) < 1e-6) || SL_DIVS[0])[1];

// one song: its preset, its scene, its tempo for the delay (the tempo stays when scenes change during the song)
function slApply(s) {
  const v = slVal(s.preset);
  if (v) selectPreset(v);
  else if (s.preset) status(tr('Predvoľba „{name}“ chýba – zvuk ostáva taký, aký je.', { name: slRefName(s.preset) }), true);
  const S = state.scenes;
  if (s.scene >= 0 && s.scene !== S.cur && S.list[s.scene]) sceneGo(s.scene);
  if (s.bpm > 0) { state.delay.time = slDelayMs(s); SL.hold = true; changed(false); refreshAll(); }
}
function slGo(i) {
  const L = slList();
  if (!L || !L.songs[i]) return;
  L.at = i; slSave();
  slApply(L.songs[i]);
  slGigRender(); slDlgMark();
}
function slStep(d) { // stops at the ends: on stage a wrap to song 1 would be a surprise
  const L = slList();
  if (!L || !L.songs.length) return tr('Setlist je prázdny');
  const i = Math.max(0, Math.min(L.songs.length - 1, (L.at | 0) + d));
  slGo(i);
  return (i + 1) + '. ' + (L.songs[i].title || slRefName(L.songs[i].preset));
}
function slNewSong() {
  const ref = slRef(presetSel), sp = state.scenes;
  return { title: ref ? slRefName(ref) : '', preset: ref, scene: sp.list.some((x, i) => i > 0 && x) ? sp.cur : -1, bpm: 0, div: 1, notes: '' };
}

// ---------------- the editor ----------------
function slDlgBuild() {
  const d = el('dialog', 'dlg sldlg'); d.id = 'slDlg'; d.setAttribute('aria-labelledby', 'slTitle');
  d.innerHTML = '<h3 id="slTitle"></h3><p id="slIntro"></p>' +
    '<div class="sl-bar"><select id="slPick"></select><div class="p-group"><button id="slNew" type="button"></button><button id="slRen" type="button"></button><button id="slDel" type="button"></button></div>' +
    '<div class="p-group"><button id="slExp" type="button">Export</button><button id="slImp" type="button">Import</button></div><input type="file" id="slImpFile" accept=".json,application/json" hidden></div>' +
    '<div class="sl-head" aria-hidden="true"><span>#</span><span id="slHTitle"></span><span id="slHPreset"></span><span id="slHScene"></span><span id="slHTempo"></span><span id="slHDelay"></span><span></span></div>' +
    '<div class="sl-songs" id="slSongs"></div><p class="sl-empty" id="slEmpty"></p>' +
    '<div class="dlg-btns"><button class="small-btn" id="slAdd" type="button"></button><span class="sl-sp"></span><button class="small-btn" id="slClose" type="button"></button><button class="small-btn on" id="slGigGo" type="button"></button></div>';
  document.body.append(d);
  const T = { '#slTitle': 'Setlisty', '#slIntro': 'Pesničky v poradí, v akom ich hráš. Každá si pamätá predvoľbu, scénu, tempo delayu a poznámky. Na pódiu prepínaš šípkami, PageUp / PageDown, medzerníkom alebo nožným spínačom cez MIDI.',
    '#slNew': 'Nový', '#slRen': 'Premenovať', '#slDel': 'Zmazať', '#slHTitle': 'Pesnička', '#slHPreset': 'Predvoľba', '#slHScene': 'Scéna', '#slHTempo': 'BPM', '#slHDelay': 'Delay',
    '#slAdd': '+ Pridať pesničku s terajším zvukom', '#slClose': 'Zavrieť', '#slGigGo': 'Na pódium ▶' };
  Object.entries(T).forEach(([s, t]) => { $(s).textContent = tr(t); });
  $('#slPick').setAttribute('aria-label', tr('Setlist'));
  $('#slPick').addEventListener('change', (e) => { SL.data.cur = +e.target.value; slSave(); slDlgRender(); });
  $('#slNew').addEventListener('click', async () => {
    const name = await ask({ title: tr('Nový setlist'), text: tr('Napríklad názov koncertu alebo kapely.'), value: tr('Setlist {n}', { n: SL.data.lists.length + 1 }), ok: tr('Vytvoriť') });
    if (!name) return;
    SL.data.lists.push({ name, at: 0, songs: [] }); SL.data.cur = SL.data.lists.length - 1; slSave(); slDlgRender();
  });
  $('#slRen').addEventListener('click', async () => {
    const L = slList(); if (!L) return;
    const name = await ask({ title: tr('Premenovať setlist'), value: L.name, ok: tr('Premenovať') });
    if (!name) return;
    L.name = name; slSave(); slDlgRender();
  });
  $('#slDel').addEventListener('click', async () => {
    const L = slList(); if (!L) return;
    if (!(await ask({ title: tr('Zmazať setlist?'), text: tr('„{name}“ sa natrvalo zmaže. Predvoľby ostanú.', { name: L.name }), ok: tr('Zmazať'), danger: true }))) return;
    SL.data.lists.splice(SL.data.cur, 1); SL.data.cur = Math.max(0, SL.data.cur - 1); slSave(); slDlgRender();
  });
  $('#slAdd').addEventListener('click', () => {
    if (!slList()) { SL.data.lists.push({ name: tr('Môj setlist'), at: 0, songs: [] }); SL.data.cur = SL.data.lists.length - 1; }
    const L = slList(); L.songs.push(slNewSong()); slSave(); slDlgRender();
    const ins = $('#slSongs').querySelectorAll('.sl-title'); if (ins.length) { ins[ins.length - 1].focus(); ins[ins.length - 1].select(); }
  });
  $('#slExp').addEventListener('click', slExport);
  $('#slImp').addEventListener('click', () => $('#slImpFile').click());
  $('#slImpFile').addEventListener('change', async (e) => {
    const f = e.target.files && e.target.files[0]; e.target.value = '';
    if (f) slImport(await f.text());
  });
  $('#slClose').addEventListener('click', () => d.close());
  $('#slGigGo').addEventListener('click', () => { d.close(); slGig(true); });
}
function slDlgRender() {
  const pick = $('#slPick'), L = slList();
  pick.innerHTML = '';
  SL.data.lists.forEach((x, i) => pick.append(textOpt(x.name + ' (' + x.songs.length + ')', String(i))));
  pick.value = String(SL.data.cur); pick.disabled = !L;
  ['#slRen', '#slDel', '#slExp'].forEach((s) => { $(s).disabled = !L; });
  $('#slGigGo').disabled = !L || !L.songs.length;
  const box = $('#slSongs'); box.innerHTML = '';
  $('#slEmpty').textContent = tr(!L ? 'Zatiaľ nemáš žiadny setlist. Pridaj pesničku – setlist sa vytvorí sám.' : !L.songs.length ? 'Setlist je prázdny. Nastav zvuk a pridaj pesničku.' : '');
  $('#slEmpty').hidden = !!(L && L.songs.length);
  $('.sldlg .sl-head').hidden = !(L && L.songs.length);
  if (!L) return;
  const presetHtml = $('#presetSel').innerHTML; // the same list as the preset bar (names were set as text, so this is safe)
  L.songs.forEach((s, i) => {
    const r = el('div', 'sl-song'); r.dataset.i = i;
    const num = el('span', 'sl-num'); num.textContent = i + 1;
    const ti = el('input', 'sl-title'); ti.type = 'text'; ti.maxLength = 80; ti.value = s.title; ti.placeholder = tr('Názov pesničky'); ti.setAttribute('aria-label', tr('Názov pesničky {n}', { n: i + 1 }));
    ti.addEventListener('input', () => { s.title = ti.value; slSave(); });
    const pr = el('select', 'sl-preset'); pr.innerHTML = presetHtml; pr.setAttribute('aria-label', tr('Predvoľba'));
    const v = slVal(s.preset);
    if (!v) pr.prepend(textOpt(s.preset ? tr('chýba: {name}', { name: slRefName(s.preset) }) : tr('– bez predvoľby –'), ''));
    pr.value = v;
    pr.addEventListener('change', () => { s.preset = slRef(pr.value) || s.preset; slSave(); });
    const sc = el('select', 'sl-scene'); sc.setAttribute('aria-label', tr('Scéna'));
    sc.append(textOpt(tr('ako uložená'), '-1')); SCENE_L.forEach((x, j) => sc.append(textOpt(x, String(j))));
    sc.value = String(s.scene); sc.title = tr('Scéna, ktorou pesnička začne (ak ju predvoľba má)');
    sc.addEventListener('change', () => { s.scene = +sc.value; slSave(); });
    const bp = el('input', 'sl-bpm'); bp.type = 'number'; bp.min = 30; bp.max = 300; bp.step = 1; bp.placeholder = 'BPM'; bp.value = s.bpm || '';
    bp.setAttribute('aria-label', tr('Tempo (BPM)')); bp.title = tr('Tempo pesničky – nastaví čas delayu. Prázdne = čas z predvoľby.');
    bp.addEventListener('change', () => { const x = +bp.value; s.bpm = x >= 30 && x <= 300 ? Math.round(x * 10) / 10 : 0; bp.value = s.bpm || ''; slSave(); });
    const dv = el('select', 'sl-div'); dv.setAttribute('aria-label', tr('Delay na dobu'));
    dv.title = tr('Delay: štvrťová, bodkovaná osminová, osminová alebo trioly');
    SL_DIVS.forEach(([x, t]) => dv.append(textOpt(t, String(x)))); dv.value = String(SL_DIVS.find(([x]) => Math.abs(x - s.div) < 1e-6)[0]);
    dv.addEventListener('change', () => { s.div = +dv.value; slSave(); });
    const btns = el('div', 'sl-btns');
    const mk = (t, title, fn, dis) => { const b = el('button', 'small-btn'); b.type = 'button'; b.textContent = t; b.title = tr(title); b.setAttribute('aria-label', tr(title)); b.disabled = !!dis; b.addEventListener('click', fn); btns.append(b); return b; };
    mk('▶', 'Zahrať túto pesničku', () => slGo(i));
    mk('↑', 'Posunúť vyššie', () => { L.songs.splice(i - 1, 0, L.songs.splice(i, 1)[0]); if (L.at === i) L.at--; else if (L.at === i - 1) L.at++; slSave(); slDlgRender(); }, i === 0);
    mk('↓', 'Posunúť nižšie', () => { L.songs.splice(i + 1, 0, L.songs.splice(i, 1)[0]); if (L.at === i) L.at++; else if (L.at === i + 1) L.at--; slSave(); slDlgRender(); }, i === L.songs.length - 1);
    mk('✕', 'Odstrániť zo setlistu', () => { L.songs.splice(i, 1); if (L.at >= L.songs.length) L.at = Math.max(0, L.songs.length - 1); else if (L.at > i) L.at--; slSave(); slDlgRender(); });
    const no = el('textarea', 'sl-notes'); no.rows = 1; no.maxLength = 1000; no.value = s.notes; no.placeholder = tr('Poznámky na pódium: tónina, capo, kto začína…'); no.setAttribute('aria-label', tr('Poznámky'));
    no.addEventListener('input', () => { s.notes = no.value; slSave(); });
    r.append(num, ti, pr, sc, bp, dv, btns, no);
    box.append(r);
  });
  slDlgMark();
}
function slDlgMark() { // the song that plays now
  const L = slList(), d = $('#slDlg');
  if (!d || !L) return;
  d.querySelectorAll('.sl-song').forEach((r) => r.classList.toggle('cur', +r.dataset.i === L.at));
}
function slOpen() { slDlgRender(); $('#slDlg').showModal(); }

// ---------------- export / import (with the own presets the setlist uses) ----------------
function slExport() {
  const L = slList(); if (!L) return;
  const used = new Set(L.songs.filter((s) => s.preset && s.preset.t === 'u').map((s) => s.preset.name));
  const data = { app: 'Vitrium', version: 1, setlist: { name: L.name, songs: L.songs }, presets: userPresets().filter((p) => used.has(String(p.name))) };
  const a = el('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
  a.download = 'vitrium-setlist-' + L.name.replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-+|-+$/g, '').toLowerCase().slice(0, 40) + '.json';
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
function slImport(text) {
  try {
    const o = JSON.parse(text);
    if (!o || !o.setlist || !Array.isArray(o.setlist.songs)) throw new Error(tr('v súbore nie je setlist'));
    const up = userPresets(), have = new Set(up.map((p) => String(p.name)));
    let added = 0;
    (Array.isArray(o.presets) ? o.presets : []).forEach((p) => {
      if (!p || typeof p.name !== 'string' || !p.params || typeof p.params !== 'object' || have.has(p.name.slice(0, 50))) return;
      up.push({ name: p.name.slice(0, 50), params: presetParams(migrate(mergeDeep(clone(DEFAULT), p.params))) }); have.add(p.name.slice(0, 50)); added++;
    });
    if (added) { saveUserPresets(up); renderPresets(); }
    const L = slFixList({ name: String(o.setlist.name || 'Setlist'), songs: o.setlist.songs, at: 0 });
    SL.data.lists.push(L); SL.data.cur = SL.data.lists.length - 1; slSave();
    if ($('#slDlg').open) slDlgRender();
    status(tr('Importovaný setlist „{name}“: {n} pesničiek, nové predvoľby: {p}.', { name: L.name, n: L.songs.length, p: added }));
  } catch (err) { status(tr('Import zlyhal: {err}', { err: err.message }), true); }
}

// ---------------- gig mode: big text for the stage ----------------
function slGigBuild() {
  const g = el('div', 'gig'); g.id = 'gigView'; g.hidden = true; g.tabIndex = -1;
  g.setAttribute('role', 'dialog'); g.setAttribute('aria-modal', 'true');
  g.innerHTML = '<div class="gig-top"><span class="gig-list" id="gigList"></span><span class="gig-pos" id="gigPos"></span><span class="gig-sp"></span>' +
    '<button class="small-btn" id="gigTuner" type="button"></button><button class="small-btn" id="gigMute" type="button"></button><button class="small-btn" id="gigFull" type="button"></button><button class="small-btn" id="gigExit" type="button"></button></div>' +
    '<div class="gig-main"><div class="gig-title" id="gigTitle"></div><div class="gig-sound" id="gigSound"></div><div class="gig-notes" id="gigNotes"></div></div>' +
    '<div class="gig-bottom"><button class="gig-step" id="gigPrev" type="button"></button><div class="gig-next" id="gigNext"></div><button class="gig-step" id="gigNextBtn" type="button"></button></div>' +
    '<div class="gig-keys" id="gigKeys"></div>';
  document.body.append(g);
  g.setAttribute('aria-label', tr('Na pódium'));
  $('#gigPrev').textContent = '‹ ' + tr('Predošlá'); $('#gigNextBtn').textContent = tr('Ďalšia') + ' ›';
  $('#gigPrev').addEventListener('click', () => slStep(-1)); $('#gigNextBtn').addEventListener('click', () => slStep(1));
  $('#gigTuner').addEventListener('click', () => { $('#tunerBtn').click(); slGigRender(); });
  $('#gigMute').addEventListener('click', () => { $('#muteBtn').click(); slGigRender(); });
  $('#gigFull').addEventListener('click', () => { if (document.fullscreenElement) document.exitFullscreen().catch(() => {}); else document.documentElement.requestFullscreen().catch(() => {}); });
  document.addEventListener('fullscreenchange', slGigRender);
  $('#gigExit').addEventListener('click', () => slGig(false));
  $('#gigKeys').textContent = tr('→ / PageDown / medzera: ďalšia   ← / PageUp: predošlá   1–4: scéna A–D   T: ladička   M: stlmiť   Esc: koniec');
  document.addEventListener('keydown', (e) => {
    if (!SL.gig || e.ctrlKey || e.altKey || e.metaKey || document.querySelector('dialog[open]')) return;
    const k = e.key, go = (fn) => { e.preventDefault(); e.stopPropagation(); fn(); };
    if (k === 'ArrowRight' || k === 'ArrowDown' || k === 'PageDown' || k === ' ' || k === 'Enter') go(() => slStep(1));
    else if (k === 'ArrowLeft' || k === 'ArrowUp' || k === 'PageUp' || k === 'Backspace') go(() => slStep(-1));
    else if (k === 'Escape') go(() => slGig(false));
    else if (k >= '1' && k <= String(SCENE_N)) go(() => { const j = +k - 1; if (state.scenes.list[j] || j === state.scenes.cur) sceneGo(j); slGigRender(); }); // only scenes the preset has
    else if (k === 't' || k === 'T') go(() => $('#gigTuner').click());
    else if (k === 'm' || k === 'M') go(() => $('#gigMute').click());
  }, true);
  refreshers.push(() => { if (SL.gig) slGigRender(); }); // a scene from a MIDI switch, the tuner, mute
}
function slGigRender() {
  if (!SL.gig) return;
  const L = slList();
  if (!L || !L.songs.length) { slGig(false); return; }
  const i = L.at, s = L.songs[i], nx = L.songs[i + 1];
  $('#gigList').textContent = L.name;
  $('#gigPos').textContent = tr('{i} / {n}', { i: i + 1, n: L.songs.length });
  $('#gigTitle').textContent = s.title || slRefName(s.preset) || tr('Pesnička {n}', { n: i + 1 });
  const S = state.scenes, has = S.list.some((x, j) => j !== S.cur && x);
  const pn = slRefName(s.preset), title = $('#gigTitle').textContent;
  const sound = pn && pn === title ? [] : [pn || tr('bez predvoľby')]; // the song named after its preset: no second copy of the name
  if (has || S.cur) sound.push(tr('scéna {s}', { s: sceneLabel(S.cur) }));
  if (s.bpm > 0) sound.push(tr('{bpm} BPM, delay {d} = {ms} ms', { bpm: s.bpm, d: slDivLabel(s.div), ms: Math.round(state.delay.time) }));
  $('#gigSound').textContent = sound.join('  ·  '); $('#gigSound').hidden = !sound.length;
  $('#gigNotes').textContent = s.notes; $('#gigNotes').hidden = !s.notes;
  $('#gigNext').textContent = nx ? tr('Ďalej: {t}', { t: nx.title || slRefName(nx.preset) }) : tr('Posledná pesnička');
  $('#gigPrev').disabled = i === 0; $('#gigNextBtn').disabled = !nx;
  $('#gigTuner').textContent = tr('Ladička'); $('#gigTuner').classList.toggle('on', tunerOn);
  $('#gigMute').textContent = tr(muted ? 'Stlmené' : 'Stlmiť'); $('#gigMute').classList.toggle('on', muted);
  $('#gigFull').textContent = tr(document.fullscreenElement ? 'Okno' : 'Celá obrazovka');
  $('#gigExit').textContent = tr('Koniec (Esc)');
}
async function slGig(on) {
  const L = slList();
  if (on && (!L || !L.songs.length)) { status('Setlist je prázdny – pridaj doň pesničky.', true); return; }
  SL.gig = !!on;
  $('#gigView').hidden = !on;
  document.body.classList.toggle('gig-on', !!on);
  if (on) {
    slGo(Math.max(0, Math.min(L.songs.length - 1, L.at | 0)));
    $('#gigView').focus();
    try { SL.wake = navigator.wakeLock ? await navigator.wakeLock.request('screen') : null; } catch (e) { SL.wake = null; } // the screen stays on during the gig
  } else {
    if (SL.wake) { SL.wake.release().catch(() => {}); SL.wake = null; }
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  }
}

function slSetup() {
  SL.data = slLoad();
  slDlgBuild(); slGigBuild();
  $('#pSetlist').addEventListener('click', slOpen);
  $('#pGig').addEventListener('click', () => (slList() && slList().songs.length ? slGig(true) : slOpen()));
  $('#pSetlist').title = tr('Setlisty: pesničky v poradí s predvoľbami, tempom a poznámkami');
  $('#pGig').title = tr('Na pódium: veľké písmo, ďalšia pesnička šípkou, PageDown alebo nožným spínačom');
}
