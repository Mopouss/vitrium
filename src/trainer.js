// ---------------- speed trainer (practice player) ----------------
// The ramp button next to Rýchlosť opens a small card: start %, step %, after how many passes, target %. Štart turns
// the loop on (the marked section, or the whole song), jumps to its start, plays at the start speed and counts the
// passes: each time the loop wraps around, and after the set number of passes it gets one step faster, up to the target
// (then it keeps looping there). Counts only while the player is open (that is when the app reports the position).
// Spliced at //@TRAINER@ (shares app.js scope: PLY, plNow, plSend, plSeek, plPlay, plSetLoop, plUi).
const K_TRN = 'gitamp.trainer.v1';
const TRN = { start: 70, step: 5, every: 2, target: 100, on: false, speed: 0, pass: 0, last: 0, timer: 0, done: false };
const TRN_LIM = { start: [40, 125, 5], step: [1, 20, 1], every: [1, 10, 1], target: [40, 125, 5] };
try { const o = JSON.parse(LS.get(K_TRN) || '{}'); for (const k in TRN_LIM) if (Number.isFinite(o[k])) TRN[k] = Math.max(TRN_LIM[k][0], Math.min(TRN_LIM[k][1], Math.round(o[k]))); } catch (e) { /* defaults */ }
const trnSave = () => LS.set(K_TRN, JSON.stringify({ start: TRN.start, step: TRN.step, every: TRN.every, target: TRN.target }));
function trnSpeed(pct) { // set the player speed (like the − / + buttons)
  PLY.pos = plNow(); PLY.at = performance.now();
  PLY.speed = Math.max(PL_SP[0], Math.min(PL_SP[1], pct / 100));
  plSend({ speed: PLY.speed }); plUi();
}
function trnStatus() {
  const s = $('#trStatus'); if (!s) return;
  let t;
  if (!PLY.len) t = tr('Najprv otvor skladbu.');
  else if (TRN.done) t = tr('Cieľ {s} % – výborne! Slučka hrá ďalej.', { s: TRN.speed });
  else if (TRN.on) t = tr('Kolo {i} z {n} pri {s} %', { i: Math.min(TRN.pass + 1, TRN.every), n: TRN.every, s: TRN.speed });
  else t = tr('Ťahaním na vlnovke označ úsek, inak sa opakuje celá skladba.');
  s.textContent = t;
  const go = $('#trGo'); go.textContent = tr(TRN.on ? 'Stop' : 'Štart'); go.classList.toggle('on', TRN.on); go.disabled = !PLY.len;
  const b = $('#plTrain'); b.classList.toggle('on', TRN.on); b.setAttribute('aria-pressed', String(TRN.on));
}
function trnTick() { // counts the loop passes
  if (!TRN.on) return;
  if (!PLY.len) { trnStop(); return; }
  const p = plNow(), len = PLY.b - PLY.a;
  if (PLY.play && PLY.loop && len > 0 && PLY.open && performance.now() > PLY.hold + 60 && p < TRN.last - len * 0.5) {
    TRN.pass++;
    if (!TRN.done && TRN.pass >= TRN.every) {
      TRN.pass = 0;
      TRN.speed = Math.min(TRN.target, TRN.speed + TRN.step);
      trnSpeed(TRN.speed);
      if (TRN.speed >= TRN.target) TRN.done = true;
    }
    trnStatus();
  }
  TRN.last = p;
}
function trnStart() {
  if (!PLY.len) { trnStatus(); return; }
  if (!running) { plMsg(tr('Prehrávač hrá cez zosilňovač – najprv zapni zvuk (Zapnúť).'), true); return; }
  if (TRN.target < TRN.start) TRN.target = TRN.start;
  Object.assign(TRN, { on: true, speed: TRN.start, pass: 0, done: TRN.start >= TRN.target });
  plSetLoop(true, PLY.a, PLY.b);
  trnSpeed(TRN.speed);
  plSeek(PLY.a); TRN.last = PLY.a;
  if (!PLY.play) plPlay(true);
  clearInterval(TRN.timer); TRN.timer = setInterval(trnTick, 60);
  trnSync(); trnStatus();
}
function trnStop() { TRN.on = false; TRN.done = false; clearInterval(TRN.timer); TRN.timer = 0; trnStatus(); }
function trnSync() {
  for (const k in TRN_LIM) { const o = $('#tr_' + k); if (o) o.textContent = k === 'every' ? TRN[k] + '×' : (k === 'step' ? '+' : '') + TRN[k] + ' %'; }
}
function trnShow(on) {
  const p = $('#trPop'); if (!p) return;
  on = on === undefined ? p.hidden : !!on;
  p.hidden = !on; $('#plTrain').setAttribute('aria-expanded', String(on));
  if (on) {
    popPlace(p, $('#plTrain'));
    trnSync(); trnStatus();
  }
}
function popPlace(p, btn) { // a card from the player bar: over its button, above the bar – or above the fretboard when that is open
  if (!p || p.hidden || !btn) return;
  const r = btn.getBoundingClientRect(), w = p.offsetWidth, fb = $('#fbPanel'), top = fb && !fb.hidden ? fb.getBoundingClientRect().top : $('#player').getBoundingClientRect().top;
  p.style.left = Math.max(8, Math.min(innerWidth - w - 8, r.left + r.width / 2 - w / 2)) + 'px';
  p.style.bottom = (innerHeight - top + 10) + 'px';
}
function popPlaceAll() { popPlace($('#trPop'), $('#plTrain')); popPlace($('#jamPop'), $('#plJam')); popPlace($('#stmPop'), $('#plStm')); }
function trnSetup() {
  const b = el('button', 'pl-btn pl-train', '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" d="M3 19h4v-4h4v-4h4V7h4V3"/><path fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" d="M15 3h4v4"/></svg>');
  b.id = 'plTrain'; b.type = 'button'; b.title = tr('Tréner rýchlosti – slučka sa postupne zrýchľuje');
  b.setAttribute('aria-label', tr('Tréner rýchlosti')); b.setAttribute('aria-pressed', 'false'); b.setAttribute('aria-expanded', 'false'); b.setAttribute('aria-controls', 'trPop');
  b.addEventListener('click', () => trnShow());
  $('#plSpeed').closest('.pl-step').after(b);
  const p = el('div', 'trpop'); p.id = 'trPop'; p.hidden = true; p.setAttribute('role', 'dialog'); p.setAttribute('aria-label', tr('Tréner rýchlosti'));
  const head = el('div', 'tr-head'); head.append(el('b', null, 'Tréner rýchlosti'));
  const x = el('button', 'pl-btn', '×'); x.type = 'button'; x.setAttribute('aria-label', tr('Zavrieť')); x.addEventListener('click', () => trnShow(false)); head.append(x);
  p.append(head, el('p', 'tr-desc', 'Slučka sa opakuje a po niekoľkých kolách sa sama trochu zrýchli.'));
  const rows = el('div', 'tr-rows');
  for (const [k, lab] of [['start', 'Začiatok'], ['step', 'Krok'], ['every', 'Zrýchliť po'], ['target', 'Cieľ']]) {
    const row = el('div', 'tr-row'), [lo, hi, d] = TRN_LIM[k];
    const m = el('button', null, '−'), o = el('output'), pl = el('button', null, '+');
    m.type = pl.type = 'button'; o.id = 'tr_' + k;
    m.setAttribute('aria-label', tr(lab) + ' −'); pl.setAttribute('aria-label', tr(lab) + ' +');
    const bump = (s) => { TRN[k] = Math.max(lo, Math.min(hi, TRN[k] + s * d)); trnSave(); trnSync(); };
    m.addEventListener('click', () => bump(-1)); pl.addEventListener('click', () => bump(1));
    row.append(el('span', 'tr-lbl', lab), m, o, pl); rows.append(row);
  }
  const st = el('div', 'tr-status'); st.id = 'trStatus'; st.setAttribute('aria-live', 'polite');
  const go = el('button', 'small-btn tr-go', 'Štart'); go.id = 'trGo'; go.type = 'button';
  go.addEventListener('click', () => (TRN.on ? trnStop() : trnStart()));
  p.append(rows, st, go);
  document.body.append(p);
  p.addEventListener('keydown', (e) => { if (e.key === 'Escape') { trnShow(false); b.focus(); } });
  trnSync();
}
