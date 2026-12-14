// ---------------- instruments of the song (practice player, desktop app) ----------------
// The chip "Nástroje" on the player's waveform (next to Jam) opens the card #stmPop. The engine splits the song into
// drums, bass, guitar, vocals, piano and the rest with Demucs (live/stems.mjs, all on this computer); then any of them
// can be muted while the song plays – the engine rewrites the song in place, so a change is heard at once, and the
// first part is ready long before the rest. A split song is kept (the engine's cache), so it comes back in seconds
// when it is opened again; "Uložiť stopy" writes the parts (and the mix as it plays) to Music\Vitrium. The model file (htdemucs_6s, 55 MB, research-only weights from Meta) is
// the user's own: Vitrium never ships it, the engine keeps a copy once loaded.
// Spliced at //@STEMS@ (shares app.js scope: PLY, LIVE, livePost, popPlace, plMsg, jamLoaded).
const STM_NAMES = { guitar: 'Gitara', vocals: 'Spev', drums: 'Bicie', bass: 'Basa', piano: 'Klavír', other: 'Ostatné' };
const STM_URL = 'https://dl.fbaipublicfiles.com/demucs/hybrid_transformer/5c90dfd2-34c22ccb.th';
const STM = { st: null, timer: 0, gains: {}, busy: '', err: '', note: '', auto: null, fmt: 'flac' };
const K_STM = 'gitamp.stems.v1';
try { const o = JSON.parse(LS.get(K_STM) || '{}'); if (o.fmt === 'wav' || o.fmt === 'flac') STM.fmt = o.fmt; } catch (e) { /* defaults */ }

const stmOn = () => !!$('#plStm');
const stmSources = () => (STM.st && (STM.st.sources || (STM.st.model && STM.st.model.sources))) || [];
const stmMuted = () => Object.values(STM.gains).some((g) => g === 0);
async function stmFetch() {
  try { STM.st = await (await fetch('/api/stems/state')).json(); } catch (e) { STM.st = null; }
  stmUi(); plKick(); // the waveform shows how far the parts are ready
}
function stmPoll() {
  clearTimeout(STM.timer);
  if (STM.st && (STM.st.busy || STM.st.saving)) STM.timer = setTimeout(async () => { await stmFetch(); stmPoll(); }, 600);
}
function stmErr(e) {
  const m = String(e || '');
  if (m === 'notmodel' || m === 'empty') return tr('Toto nie je model Demucs (súbor .th).');
  if (m === 'notht' || m.startsWith('unsupported')) return tr('Tento model Vitrium nevie použiť – potrebuje htdemucs_6s (Hybrid Transformer Demucs).');
  if (m === 'nosong') return tr('Najprv otvor skladbu.');
  if (m === 'notready') return tr('Najprv nechaj skladbu rozdeliť.');
  return tr('Nepodarilo sa ({err}).', { err: m });
}
async function stmOp(op, body) {
  if (op === 'stop') STM.gains = {};
  try {
    const r = await livePost('/api/stems/' + op, body || {});
    STM.st = r; STM.err = r.ok === false && r.error ? stmErr(r.error) : '';
  } catch (e) { STM.err = stmErr(e.message); }
  stmUi(); stmPoll();
}
const stmSong = () => String(PLY.name || '').replace(/\.[a-z0-9]{1,5}$/i, '');
function stmRun() { STM.gains = {}; STM.err = ''; STM.note = ''; stmOp('run', { name: stmSong() }); }
// the parts as files: Music\Vitrium\<Nástroje>\<song>\<Gitara>.flac …, plus the mix as it plays when something is muted
async function stmSave() {
  const srcs = stmSources(), muted = srcs.filter((n) => STM.gains[n] === 0).map((n) => tr(STM_NAMES[n] || n));
  STM.busy = 'save'; STM.err = ''; STM.note = ''; stmUi();
  try {
    const r = await livePost('/api/stems/save', { fmt: STM.fmt, folder: tr('Nástroje'), name: stmSong(), names: srcs.map((n) => tr(STM_NAMES[n] || n)), mixName: tr('Mix – stlmené {n}', { n: muted.join(', ') }) });
    if (r.ok) STM.note = tr('Uložené do priečinka {dir}', { dir: r.dir }); else STM.err = stmErr(r.error);
  } catch (e) { STM.err = stmErr(e.message); }
  STM.busy = ''; stmUi();
}
function stmSend() {
  const g = stmSources().map((s) => (STM.gains[s] === 0 ? 0 : 1));
  liveSend('stems', () => livePost('/api/stems/gains', { gains: g }).then((r) => { STM.st = r; stmUi(); }));
}
function stmSet(name, on) { STM.gains[name] = on ? 1 : 0; stmSend(); stmUi(); }
function stmOnly(name) { for (const s of stmSources()) STM.gains[s] = name === null || s === name ? 1 : 0; stmSend(); stmUi(); }
function stmWithout(name) { for (const s of stmSources()) STM.gains[s] = s === name ? 0 : 1; stmSend(); stmUi(); }
// a new song in the player: the engine has dropped the old parts
function stmReset() { if (!stmOn()) return; STM.gains = {}; STM.err = ''; STM.note = ''; STM.auto = null; stmFetch().then(stmAuto); }
// a song split before comes back from the cache by itself while the card is open (once per song)
function stmAuto() {
  const st = STM.st, p = $('#stmPop');
  if (p && !p.hidden && st && st.cached && !st.song && !st.busy && STM.auto !== PLY.name + PLY.len) { STM.auto = PLY.name + PLY.len; stmRun(); }
}
async function stmModel(f) {
  if (!f) return;
  STM.busy = 'model'; STM.err = ''; stmUi();
  try {
    const r = await livePost('/api/stems/model?name=' + encodeURIComponent(f.name), f, true);
    if (!r.ok) STM.err = stmErr(r.error);
  } catch (e) { STM.err = stmErr(e.message); }
  STM.busy = ''; await stmFetch();
}
function stmFmt(sec) { sec = Math.max(0, Math.round(sec)); return sec < 60 ? tr('{s} s', { s: sec }) : tr('{m} min', { m: Math.ceil(sec / 60) }); }
function stmUi() {
  const chip = $('#plStm'); if (!chip) return;
  const st = STM.st, has = PLY.len > 0, jam = typeof jamLoaded === 'function' && jamLoaded();
  chip.hidden = !has || jam;
  const mine = !!(st && st.song), busy = !!(mine && st.busy), done = !!(mine && !st.busy && st.sources && st.ready >= st.len && st.len);
  const cached = !!(st && st.cached && !mine);
  const pct = busy && st.total ? Math.floor(100 * st.done / st.total) : 0;
  chip.querySelector('.stm-p').textContent = busy ? pct + ' %' : '';
  chip.classList.toggle('on', mine && stmMuted());
  chip.classList.toggle('busy', busy);
  const p = $('#stmPop'); if (!p || p.hidden) return;
  const model = st && st.model;
  $('#stmNeed').hidden = !!model || STM.busy === 'model';
  $('#stmMain').hidden = !model && STM.busy !== 'model';
  let t;
  if (STM.busy === 'model') t = tr('Kontrolujem model…');
  else if (STM.busy === 'save') t = tr('Ukladám stopy…');
  else if (STM.err) t = STM.err;
  else if (st && st.error) t = stmErr(st.error);
  else if (!has) t = tr('Najprv otvor skladbu.');
  else if (busy && st.fromCache) t = tr('Táto skladba už bola rozdelená – načítavam ju z pamäte… {p} %', { p: pct });
  else if (busy) {
    const rate = PLY.rate || 48000, ready = st.ready / rate;
    t = st.done ? tr('Rozdeľujem… {p} % · zostáva asi {t}', { p: pct, t: stmFmt(st.sec / st.done * (st.total - st.done)) }) : tr('Rozdeľujem… prvá časť bude hotová o chvíľu.');
    if (ready >= 1) t += ' ' + tr('Hotových je prvých {t} – tie už môžeš stlmiť.', { t: stmFmt(ready) });
  } else if (done) {
    t = st.fromCache ? tr('Načítané z pamäte. Klikni na nástroj, ktorý chceš stlmiť.') : tr('Hotovo za {t}. Klikni na nástroj, ktorý chceš stlmiť.', { t: stmFmt(st.sec) });
    if (!st.fromCache) t += ' ' + tr(st.saving ? 'Ukladám ju aj na nabudúce…' : st.kept ? 'Nabudúce sa načíta hneď.' : '');
    if (STM.note) t = STM.note;
  } else if (cached) t = tr('Táto skladba už bola rozdelená – načíta sa z pamäte za pár sekúnd.');
  else t = tr('Skladba ešte nie je rozdelená. Trvá to asi pol až celú dĺžku skladby, začiatok je hotový skôr – skladba môže medzitým hrať.');
  const s = $('#stmStatus'); s.textContent = t; s.classList.toggle('warn', !!(STM.err || (st && st.error)));
  const bar = $('#stmBar'); bar.hidden = !busy; bar.firstChild.style.width = pct + '%';
  const srcs = stmSources(), grid = $('#stmGrid'), can = mine && !!st.sources && st.ready > 0;
  if (grid.dataset.k !== srcs.join()) { // the model's instruments, guitar first
    grid.dataset.k = srcs.join(); grid.textContent = '';
    const order = Object.keys(STM_NAMES);
    [...srcs].sort((a, b) => (order.indexOf(a) + 1 || 99) - (order.indexOf(b) + 1 || 99)).forEach((n) => {
      const b = el('button', null, STM_NAMES[n] || n); b.type = 'button'; b.dataset.src = n;
      b.addEventListener('click', () => stmSet(n, STM.gains[n] === 0));
      b.addEventListener('dblclick', () => stmOnly(n));
      grid.append(b);
    });
  }
  for (const b of grid.children) {
    const on = STM.gains[b.dataset.src] !== 0;
    b.disabled = !can; b.setAttribute('aria-pressed', String(on));
    b.title = tr(on ? 'Hrá: {n} – klikni a stlmí sa (dvojklik: len tento nástroj)' : 'Stlmené: {n} – klikni a zase hrá', { n: tr(STM_NAMES[b.dataset.src] || b.dataset.src) });
  }
  const hasG = srcs.includes('guitar');
  $('#stmNoGtr').hidden = $('#stmGtr').hidden = !hasG;
  for (const id of ['#stmNoGtr', '#stmGtr', '#stmAll']) $(id).disabled = !can;
  $('#stmNoGtr').classList.toggle('on', can && hasG && STM.gains.guitar === 0 && srcs.every((n) => n === 'guitar' || STM.gains[n] !== 0));
  const go = $('#stmGo');
  go.hidden = done || STM.busy === 'model';
  go.disabled = !has || !model;
  go.textContent = tr(busy ? 'Zrušiť' : cached ? 'Načítať nástroje' : 'Rozdeliť skladbu'); go.classList.toggle('on', busy);
  $('#stmSave').hidden = !done;
  $('#stmSaveGo').disabled = STM.busy === 'save'; $('#stmFmt').value = STM.fmt;
  $('#stmName').textContent = model ? model.name : '';
}
function stmShow(on) {
  const p = $('#stmPop'); if (!p) return;
  on = on === undefined ? p.hidden : !!on;
  p.hidden = !on; $('#plStm').setAttribute('aria-expanded', String(on));
  if (on) {
    popPlace(p, $('#plStm'));
    stmFetch().then(() => { popPlace(p, $('#plStm')); stmAuto(); stmPoll(); });
  }
}
function stmSetup() {
  if (!LIVE) return; // the separation runs in the desktop app's engine
  // three faders; the word goes when the waveform is narrow (it must leave room to click and seek)
  const chip = el('button', 'pl-jam pl-stm', '<svg viewBox="0 0 12 12" width="11" height="11" aria-hidden="true"><path d="M2 1v10M6 1v10M10 1v10" stroke="currentColor" stroke-width="1.2" opacity=".55"/><path d="M.5 7.5h3M4.5 3.5h3M8.5 6h3" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg><span class="stm-t"></span><span class="stm-p"></span>');
  chip.id = 'plStm'; chip.type = 'button'; chip.hidden = true; chip.querySelector('.stm-t').textContent = tr('Nástroje');
  chip.title = tr('Nástroje – stlm gitaru (alebo spev, bicie…) a hraj ju sám'); chip.setAttribute('aria-label', tr('Nástroje')); chip.setAttribute('aria-expanded', 'false'); chip.setAttribute('aria-controls', 'stmPop');
  if (window.ResizeObserver) new ResizeObserver(([e]) => chip.classList.toggle('icon', e.contentRect.width < 250)).observe($('#plWave'));
  chip.addEventListener('click', (e) => { e.stopPropagation(); stmShow(); });
  chip.addEventListener('pointerdown', (e) => e.stopPropagation());
  $('#plWave').parentElement.append(chip);
  const p = el('div', 'trpop stmpop'); p.id = 'stmPop'; p.hidden = true; p.setAttribute('role', 'dialog'); p.setAttribute('aria-label', tr('Nástroje'));
  const head = el('div', 'tr-head'); head.append(el('b', null, 'Nástroje v skladbe'));
  const x = el('button', 'pl-btn', '×'); x.type = 'button'; x.setAttribute('aria-label', tr('Zavrieť')); x.addEventListener('click', () => stmShow(false)); head.append(x);
  p.append(head, el('p', 'tr-desc', 'Vitrium rozdelí skladbu na nástroje a ty ktorýkoľvek stlmíš – napríklad gitaru, a zahráš ju sám.'));
  const file = el('input'); file.type = 'file'; file.accept = '.th'; file.hidden = true; file.id = 'stmFile';
  file.addEventListener('change', () => { const f = file.files[0]; file.value = ''; stmModel(f); });
  const need = el('div', 'stm-need'); need.id = 'stmNeed';
  need.append(el('p', null, 'Potrebuje model Demucs htdemucs_6s (55 MB) od Meta. Je určený len na výskum, preto ho Vitrium nemá v sebe – stiahni si ho a načítaj. Potom všetko beží len v tvojom počítači.'));
  const nb = el('div', 'stm-quick'), dl = el('button', 'small-btn', 'Stiahnuť model'), ld = el('button', 'small-btn tr-go', 'Načítať model…');
  dl.type = ld.type = 'button'; dl.id = 'stmDl'; ld.id = 'stmLoad';
  dl.title = tr('Otvorí stiahnutie v prehliadači (dl.fbaipublicfiles.com)');
  dl.addEventListener('click', () => livePost('/api/open', { url: STM_URL }).catch(() => {}));
  ld.addEventListener('click', () => file.click());
  nb.append(dl, ld); need.append(nb);
  const main = el('div', 'stm-main'); main.id = 'stmMain';
  const status = el('div', 'tr-status stm-status'); status.id = 'stmStatus'; status.setAttribute('aria-live', 'polite');
  const bar = el('div', 'stm-bar'); bar.id = 'stmBar'; bar.hidden = true; bar.append(el('i'));
  const grid = el('div', 'stm-grid'); grid.id = 'stmGrid'; grid.setAttribute('role', 'group'); grid.setAttribute('aria-label', tr('Nástroje'));
  const quick = el('div', 'stm-quick');
  for (const [id, lab, fn] of [['stmNoGtr', 'Bez gitary', () => stmWithout('guitar')], ['stmGtr', 'Len gitara', () => stmOnly('guitar')], ['stmAll', 'Všetko', () => stmOnly(null)]]) {
    const b = el('button', 'small-btn', lab); b.type = 'button'; b.id = id; b.addEventListener('click', fn); quick.append(b);
  }
  const go = el('button', 'small-btn tr-go', 'Rozdeliť skladbu'); go.id = 'stmGo'; go.type = 'button';
  go.addEventListener('click', () => (STM.st && STM.st.song && STM.st.busy ? stmOp('stop') : stmRun()));
  const mrow = el('div', 'stm-model'), nm = el('span'), other = el('button', 'stm-link', 'Iný model…');
  nm.id = 'stmName'; other.type = 'button'; other.addEventListener('click', () => file.click());
  mrow.append(nm, other);
  const save = el('div', 'stm-quick stm-save'); save.id = 'stmSave'; save.hidden = true;
  const fmt = el('select'); fmt.id = 'stmFmt'; fmt.setAttribute('aria-label', tr('Formát'));
  for (const [v, n] of [['flac', 'FLAC'], ['wav', 'WAV']]) { const o = el('option', null, n); o.value = v; fmt.append(o); }
  fmt.addEventListener('change', () => { STM.fmt = fmt.value; LS.set(K_STM, JSON.stringify({ fmt: STM.fmt })); });
  const sg = el('button', 'small-btn', 'Uložiť stopy'); sg.id = 'stmSaveGo'; sg.type = 'button';
  sg.title = tr('Uloží každý nástroj do vlastného súboru (a mix, ako práve hrá) do Hudba\\Vitrium');
  sg.addEventListener('click', stmSave);
  save.append(fmt, sg);
  main.append(status, bar, grid, quick, save, go, mrow);
  p.append(need, main, file);
  document.body.append(p);
  p.addEventListener('keydown', (e) => { if (e.key === 'Escape') { stmShow(false); chip.focus(); } });
  stmFetch();
}
