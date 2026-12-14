// ---------------- practice player ----------------
// A song to play along with: slower without a change of key (40-125 %), the key ±12 semitones, an A-B loop.
// The sound is PracticePlayer in src/worklet.js: in the browser a 'gitamp-player' node next to the amp, in the app the
// engine (/api/player*), which adds it after the recorder, so a take holds only the guitar.
// Spliced into app.js at //@PLAYER@ (shares its scope).
const K_PLAYER = 'gitamp.player.v1', PL_MAXB = 512 << 20, PL_PEAKS = 1600, PL_SP = [0.4, 1.25];
const PLY = {
  name: '', rate: 48000, len: 0, peaks: null, L: null, R: null, D: null, node: null,
  pos: 0, at: 0, hold: 0, play: false, loop: false, a: 0, b: 0, end: 0, seek: 0,
  speed: 1, pitch: 0, vol: 1, poll: 0, raf: 0, drag: null, msgT: 0, open: false,
  ch: null, chOn: false, chId: 0, chBusy: false, // chords of the song (src/chords.js): result, shown, which analysis is current
};
try { const s = JSON.parse(LS.get(K_PLAYER) || '{}'); if (s.vol >= 0 && s.vol <= 1.5) PLY.vol = s.vol; PLY.chOn = !!s.ch; } catch (e) { /* ignore */ }
const plSave = () => LS.set(K_PLAYER, JSON.stringify({ vol: PLY.vol, ch: PLY.chOn }));
const PL_ICON = {
  play: '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path fill="currentColor" d="M8 5.5v13a1 1 0 0 0 1.5.86l10.4-6.5a1 1 0 0 0 0-1.72L9.5 4.64A1 1 0 0 0 8 5.5z"/></svg>',
  pause: '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><rect fill="currentColor" x="6.5" y="5" width="4" height="14" rx="1"/><rect fill="currentColor" x="13.5" y="5" width="4" height="14" rx="1"/></svg>',
};

const plFmt = (fr) => { const s = Math.max(0, Math.floor(fr / PLY.rate)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
// the song position now: the last report plus the time since (reports come ~30x a second in the browser, ~8x in the app)
function plNow() {
  if (!PLY.play || !PLY.len) return PLY.pos;
  let p = PLY.pos + Math.min(400, performance.now() - PLY.at) / 1000 * PLY.rate * PLY.speed;
  if (PLY.loop && PLY.b > PLY.a && p >= PLY.b) p = PLY.a + (p - PLY.b) % (PLY.b - PLY.a);
  return Math.min(p, PLY.len);
}
// a position report from the player (the end counter says the song ran out by itself)
function plReport(pos, end) {
  if (end !== PLY.end) { PLY.end = end; PLY.play = false; PLY.pos = pos; plUi(); plKick(); return; }
  if (performance.now() < PLY.hold) return; // just sent a jump / play: older reports are on their way
  PLY.pos = pos; PLY.at = performance.now();
}
function plMsg(t, warn) {
  const m = $('#plName'); clearTimeout(PLY.msgT);
  m.textContent = t || PLY.name || tr('Pretiahni sem skladbu alebo klikni na Otvoriť skladbu…');
  m.classList.toggle('warn', !!(t && warn)); m.classList.toggle('hint', !t && !PLY.name);
  if (t && warn) PLY.msgT = setTimeout(() => plMsg(''), 4000);
}

// controls: in the browser straight to the node, in the app one request at a time with everything changed since
const PL_KEYS = { play: 'PLAY', speed: 'SPEED', pitch: 'PITCH', vol: 'VOL', loop: 'LOOP', a: 'A', b: 'B', jto: 'JTO', jat: 'JAT' };
const plPend = {};
function plSend(c) {
  if (!LIVE) {
    if (!PLY.node) return;
    const m = {};
    for (const k of Object.keys(c)) if (PL_KEYS[k]) m[PL_KEYS[k]] = +c[k];
    if ('pos' in c) { m.POS = c.pos; m.SEEK = ++PLY.seek; }
    PLY.node.port.postMessage({ type: 'ctl', c: m });
    return;
  }
  Object.assign(plPend, c);
  liveSend('player', () => { const b = { ...plPend }; Object.keys(plPend).forEach((k) => delete plPend[k]); return livePost('/api/player', b); });
}
// browser: the decoded song goes to the node (copies, so it can be sent again after the sound is switched off and on)
function plSendSong() {
  const nd = PLY.node; if (!nd) return;
  if (!PLY.L) { nd.port.postMessage({ type: 'song', L: null, R: null, D: null }); return; }
  const L = PLY.L.slice(), R = PLY.R.slice(), D = PLY.D.slice();
  nd.port.postMessage({ type: 'song', L: L.buffer, R: R.buffer, D: D.buffer }, [L.buffer, R.buffer, D.buffer]);
  nd.port.postMessage({ type: 'ctl', c: { RATE: PLY.rate, SPEED: PLY.speed, PITCH: PLY.pitch, VOL: PLY.vol, LOOP: PLY.loop ? 1 : 0, A: PLY.a, B: PLY.b, PLAY: 0, POS: PLY.pos, SEEK: ++PLY.seek } });
}
function plDecimate(L, R) { // as PracticePlayer.decimate: 4x, mono (for the grain alignment search)
  const n = L.length >> 2, D = new Float32Array(n);
  for (let j = 0, i = 0; j < n; j++, i += 4) D[j] = 0.125 * (L[i] + L[i + 1] + L[i + 2] + L[i + 3] + R[i] + R[i + 1] + R[i + 2] + R[i + 3]);
  return D;
}

// browser: called by buildGraph – the node goes straight to the output, not into the recorder
function plGraph(n) {
  try { n.player = new AudioWorkletNode(ctx, 'gitamp-player', { numberOfInputs: 0, numberOfOutputs: 1, outputChannelCount: [2] }); } catch (e) { console.warn(e); return; }
  n.player.connect(ctx.destination);
  n.player.port.onmessage = (e) => { const d = e.data; if (d && d.type === 'pos') plReport(d.pos, d.end); };
  PLY.node = n.player; PLY.play = false; PLY.end = 0;
  if (PLY.len) plSendSong();
  plUi(); plKick();
}
// the sound is switched off: the song pauses where it is
function plPowerOff() {
  if (PLY.play) { PLY.pos = plNow(); PLY.play = false; if (LIVE) plSend({ play: false }); }
  PLY.node = null; plUi(); plKick();
}

async function plLoad(file) {
  if (!file) return;
  plMsg(tr('Načítavam {name}…', { name: file.name }));
  try {
    const rate = plRate();
    const ab = await new OfflineAudioContext(2, 1, rate).decodeAudioData(await file.arrayBuffer());
    const n = ab.length, L = ab.getChannelData(0), R = ab.numberOfChannels > 1 ? ab.getChannelData(1) : L;
    if (!n) throw new Error(tr('prázdny súbor'));
    if (8 * n > PL_MAXB) throw new Error(tr('najviac {min} min', { min: Math.floor(PL_MAXB / 8 / ab.sampleRate / 60) }));
    await plLoadPcm(file.name, L, R, ab.sampleRate);
  } catch (e) { plMsg(tr('Tento súbor neviem prečítať ({err}).', { err: e.message }), true); }
}
const plRate = () => (LIVE ? ((Live.info && Live.info.rate) || Live.rate || 48000) : (ctx ? ctx.sampleRate : 48000)); // the rate a song is decoded / made at
// a song as samples (a decoded file, or a Jam loop with its chords already known: ch = { key, segs })
async function plLoadPcm(name, L, R, rate, ch) {
  {
    const n = L.length, ab = { sampleRate: rate };
    if (PLY.play) plPlay(false);
    const pk = new Float32Array(PL_PEAKS), per = n / PL_PEAKS; let top = 1e-4;
    for (let k = 0; k < PL_PEAKS; k++) {
      let m = 0; const i1 = Math.min(n, Math.round((k + 1) * per));
      for (let i = Math.round(k * per); i < i1; i++) { const v = Math.max(Math.abs(L[i]), Math.abs(R[i])); if (v > m) m = v; }
      pk[k] = m; if (m > top) top = m;
    }
    for (let k = 0; k < PL_PEAKS; k++) pk[k] /= top;
    if (LIVE) {
      // 16-bit: half the bytes (a page → engine upload runs at only ~12 MB/s, and a song or a Jam is minutes long)
      const f = new Int16Array(2 * n), q = (x) => (x > 1 ? 32767 : x < -1 ? -32767 : Math.round(x * 32767) || 0);
      for (let i = 0; i < n; i++) { f[2 * i] = q(L[i]); f[2 * i + 1] = q(R[i]); }
      const r = await livePost(`/api/player/load?rate=${ab.sampleRate}&fmt=s16`, f, true);
      if (!r.ok) throw new Error(r.error || tr('neznáma chyba'));
      PLY.end = r.end;
      PLY.L = PLY.R = PLY.D = null;
    } else { PLY.L = L; PLY.R = R; PLY.D = plDecimate(L, R); }
    Object.assign(PLY, { name, rate: ab.sampleRate, len: n, peaks: pk, pos: 0, at: performance.now(), play: false, loop: false, a: 0, b: 0 });
    if (LIVE) plSend({ speed: PLY.speed, pitch: PLY.pitch, vol: PLY.vol, loop: false, a: 0, b: 0 });
    else plSendSong();
    if (ch) { PLY.chId++; PLY.ch = ch; PLY.chBusy = false; } else plChordsRun(L, R, ab.sampleRate);
    stmReset(); // the engine let the old song's instruments go
    plMsg(''); plUi(); plKick();
  }
}

// chords: found once per song on their own thread; shown in the bar (now + next) and over the waveform
function plChordsRun(L, R, rate) {
  const id = ++PLY.chId;
  PLY.ch = null; PLY.chBusy = true;
  chordsOf(L, R, rate).then((r) => { if (id === PLY.chId) { PLY.ch = r; PLY.chBusy = false; plUi(); plKick(); } })
    .catch(() => { if (id === PLY.chId) { PLY.chBusy = false; plUi(); } });
}
function plChordAt(sec) { // the segment playing at this second (a binary search)
  const S = PLY.ch && PLY.ch.segs; if (!S || !S.length) return -1;
  let lo = 0, hi = S.length - 1;
  while (lo < hi) { const m = (lo + hi + 1) >> 1; if (S[m].t0 <= sec) lo = m; else hi = m - 1; }
  return lo;
}
function plChordShow() {
  const b = $('#plChords'); if (!b) return;
  if (!PLY.chOn || !PLY.len) { $('#plChNow').textContent = tr('Akordy'); $('#plChNext').textContent = ''; return; }
  if (!PLY.ch) { $('#plChNow').textContent = PLY.chBusy ? '…' : '–'; $('#plChNext').textContent = ''; return; }
  const S = PLY.ch.segs, i = plChordAt(plNow() / PLY.rate);
  const s = S[i], same = (x) => x && s && x.root === s.root && x.minor === s.minor && (x.q || '') === (s.q || '');
  let j = i + 1; while (same(S[j])) j++;
  const nx = S[j] || (PLY.loop && PLY.ch.jam && !same(S[0]) ? S[0] : null); // a Jam loop starts over
  const nm = (x) => (x.name && !PLY.pitch ? x.name : chName(x.root, x.minor, PLY.pitch) + (x.q || '')); // a Jam chord comes spelled in its key
  $('#plChNow').textContent = s ? nm(s) : '–';
  $('#plChNext').textContent = nx ? '→ ' + nm(nx) : '';
}
function plPlay(on) {
  if (!PLY.len) return;
  if (on && !running) { plMsg(tr('Prehrávač hrá cez zosilňovač – najprv zapni zvuk (Zapnúť).'), true); return; }
  PLY.pos = plNow(); PLY.at = performance.now(); PLY.hold = PLY.at + 250; PLY.play = on;
  plSend({ play: on });
  plUi(); plKick();
}
function plSeek(fr) {
  if (!PLY.len) return;
  PLY.pos = Math.max(0, Math.min(PLY.len - 1, Math.round(fr))); PLY.at = performance.now(); PLY.hold = PLY.at + 250;
  plSend({ pos: PLY.pos }); plKick();
}
function plSetLoop(on, a, b) {
  if (on && !(b > a)) { a = 0; b = PLY.len; } // no section marked: the whole song over and over
  PLY.loop = on; if (a !== undefined) { PLY.a = a; PLY.b = b; }
  plSend({ loop: on, a: PLY.a, b: PLY.b }); plUi(); plKick();
}
function plStep(kind, d) {
  PLY.pos = plNow(); PLY.at = performance.now();
  if (kind === 'speed') PLY.speed = d === 0 ? 1 : Math.round(Math.max(PL_SP[0], Math.min(PL_SP[1], PLY.speed + d)) * 100) / 100;
  else PLY.pitch = d === 0 ? 0 : Math.max(-12, Math.min(12, PLY.pitch + d));
  if (kind === 'speed') plSend({ speed: PLY.speed }); else plSend({ pitch: PLY.pitch });
  plUi();
}
function plShow(on) {
  PLY.open = on; $('#player').hidden = !on; document.body.classList.toggle('pl-open', on);
  $('#playerBtn').classList.toggle('on', on); $('#playerBtn').setAttribute('aria-expanded', on);
  if (!on && PLY.play) plPlay(false);
  if (!on) { if (typeof jamShow === 'function') jamShow(false); for (const id of ['#trPop', '#stmPop']) { const t = $(id); if (t) t.hidden = true; } } // its cards go with it
  plKick();
}

function plUi() {
  const has = PLY.len > 0, pb = $('#plPlay');
  pb.disabled = !has; $('#plStop').disabled = !has; $('#plLoop').disabled = !has;
  pb.innerHTML = PLY.play ? PL_ICON.pause : PL_ICON.play; pb.classList.toggle('on', PLY.play);
  pb.title = tr(PLY.play ? 'Pauza' : 'Hrať'); pb.setAttribute('aria-label', pb.title);
  $('#plLoop').classList.toggle('on', PLY.loop); $('#plLoop').setAttribute('aria-pressed', String(PLY.loop));
  $('#plSpeed').textContent = Math.round(PLY.speed * 100) + ' %';
  $('#plPitch').textContent = (PLY.pitch > 0 ? '+' : '') + PLY.pitch;
  $('#plVol').value = Math.round(PLY.vol * 100);
  $('#player').classList.toggle('empty', !has);
  const cb = $('#plChords'), K = PLY.ch && PLY.ch.key;
  cb.disabled = !has; cb.classList.toggle('on', PLY.chOn); $('#player').classList.toggle('chords', !!(has && PLY.chOn && PLY.ch)); cb.setAttribute('aria-pressed', String(PLY.chOn));
  cb.title = tr('Akordy skladby – len odhad: s čistou gitarou alebo klavírom a basou väčšinou sedia, v hustom mixe so skreslenými gitarami sa často pomýli dur a mol. Rozoznáva durové a molové akordy.')
    + (K ? '\n' + tr('Tónina (odhad): {k}', { k: chName(K.root, K.minor, PLY.pitch).replace(/m$/, '') + ' ' + tr(K.minor ? 'mol' : 'dur') }) + (PLY.ch.tuning ? ' · ' + tr('naladenie {c} centov', { c: (PLY.ch.tuning > 0 ? '+' : '') + PLY.ch.tuning }) : '') : '');
  cb.setAttribute('aria-label', tr('Akordy (odhad)'));
  plChordShow(); trnStatus(); jamStatus(); stmUi(); // the speed trainer, Jam and instrument cards follow the song
}
// one frame of the waveform, the A-B section, the playhead and the time; runs on while the song plays or a drag is on
function plKick() { if (!PLY.raf) PLY.raf = requestAnimationFrame(plFrame); }
function plFrame() {
  PLY.raf = 0;
  if (!PLY.open) { plPoll(false); return; }
  plDraw(); plChordShow();
  $('#plTime').textContent = plFmt(plNow()) + ' / ' + plFmt(PLY.len);
  plPoll(LIVE && PLY.play);
  if (PLY.play || PLY.drag) plKick();
}
function plPoll(on) { // the app: the engine's position while it plays
  if (on && !PLY.poll) PLY.poll = setInterval(() => {
    fetch('/api/player/state').then((r) => r.json()).then((s) => { if (s && Number.isFinite(s.pos)) plReport(s.pos, s.end); }).catch(() => {});
  }, 120);
  else if (!on && PLY.poll) { clearInterval(PLY.poll); PLY.poll = 0; }
}
function plDraw() {
  const cv = $('#plWave'), r = cv.getBoundingClientRect(), dpr = window.devicePixelRatio || 1;
  const w = Math.max(1, Math.round(r.width * dpr)), h = Math.max(1, Math.round(r.height * dpr));
  if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
  const g = cv.getContext('2d'); g.clearRect(0, 0, w, h);
  if (!PLY.peaks) return;
  const X = (fr) => fr / PLY.len * w, d = PLY.drag;
  const a = d && d.moved ? Math.min(d.f0, d.f1) : PLY.a, b = d && d.moved ? Math.max(d.f0, d.f1) : PLY.b;
  const P = PLY.peaks, n = P.length, xp = X(plNow()), mid = h / 2;
  for (let x = 0; x < w; x++) {
    const i0 = Math.floor(x / w * n), i1 = Math.max(i0 + 1, Math.floor((x + 1) / w * n)); let m = 0;
    for (let i = i0; i < i1 && i < n; i++) if (P[i] > m) m = P[i];
    const y = Math.max(dpr * 0.5, m * mid * 0.92);
    g.fillStyle = x < xp ? '#ffb547' : 'rgba(236, 237, 245, .38)';
    g.fillRect(x, mid - y, 1, 2 * y);
  }
  if (b > a) { // the A-B section on top: a light band with its two edges
    const on = PLY.loop || (d && d.moved), xa = Math.round(X(a)), xb = Math.round(X(b)), lw = Math.ceil(dpr * 1.5);
    g.fillStyle = on ? 'rgba(255, 255, 255, .16)' : 'rgba(255, 255, 255, .07)'; g.fillRect(xa, 0, Math.max(1, xb - xa), h);
    g.fillStyle = on ? '#ffd58f' : 'rgba(255, 213, 143, .45)'; g.fillRect(xa, 0, lw, h); g.fillRect(Math.max(xa, xb - lw), 0, lw, h);
  }
  if (PLY.chOn && PLY.ch) { // the chords along the top: a tick where one starts, its name if there is room
    const fsz = Math.round(10 * dpr), sec = PLY.len / PLY.rate; let lastX = -1e9;
    g.font = `600 ${fsz}px "Instrument Sans", "Segoe UI", sans-serif`; g.textBaseline = 'top';
    PLY.ch.segs.forEach((s, i) => {
      const pv = i && PLY.ch.segs[i - 1];
      if (s.root < 0 || (pv && pv.root === s.root && pv.minor === s.minor && (pv.q || '') === (s.q || ''))) return;
      const x0 = s.t0 / sec * w, name = s.name && !PLY.pitch ? s.name : chName(s.root, s.minor, PLY.pitch) + (s.q || ''), tw = g.measureText(name).width;
      g.fillStyle = 'rgba(255, 213, 143, .55)'; g.fillRect(Math.round(x0), 0, Math.max(1, Math.round(dpr)), Math.round(4 * dpr));
      if (x0 - lastX < tw + 6 * dpr) return;
      g.fillStyle = 'rgba(0, 0, 0, .55)'; g.fillRect(x0 + 2 * dpr, dpr, tw + 4 * dpr, fsz + 2 * dpr);
      g.fillStyle = '#ffd58f'; g.fillText(name, x0 + 4 * dpr, 2 * dpr); lastX = x0;
    });
  }
  const sr = typeof STM === 'object' && STM.st && STM.st.song && STM.st.busy ? STM.st.ready : 0;
  if (sr > 0) { g.fillStyle = 'rgba(126, 220, 160, .8)'; g.fillRect(0, h - Math.ceil(2 * dpr), Math.round(X(Math.min(PLY.len, sr))), Math.ceil(2 * dpr)); } // the part with its instruments ready
  g.fillStyle = '#fff'; g.fillRect(Math.min(w - Math.ceil(dpr), Math.round(xp)), 0, Math.ceil(dpr), h);
}

function plSetup() {
  const cv = $('#plWave'), dock = $('#player'), file = $('#plFile');
  $('#playerBtn').setAttribute('aria-label', tr('Prehrávač'));
  $('#playerBtn').addEventListener('click', () => plShow(!PLY.open));
  $('#plClose').addEventListener('click', () => plShow(false));
  $('#plOpen').addEventListener('click', () => file.click());
  file.addEventListener('change', () => { const f = file.files[0]; file.value = ''; plLoad(f); });
  $('#plPlay').addEventListener('click', () => plPlay(!PLY.play));
  $('#plStop').addEventListener('click', () => { if (PLY.play) plPlay(false); plSeek(PLY.loop && PLY.b > PLY.a ? PLY.a : 0); });
  $('#plLoop').addEventListener('click', () => plSetLoop(!PLY.loop, PLY.a, PLY.b));
  $('#plChords').addEventListener('click', () => { PLY.chOn = !PLY.chOn; plSave(); plUi(); plKick(); });
  dock.querySelectorAll('[data-pl]').forEach((bt) => bt.addEventListener('click', () => plStep(bt.dataset.pl, Number(bt.dataset.d))));
  $('#plSpeed').addEventListener('dblclick', () => plStep('speed', 0));
  $('#plPitch').addEventListener('dblclick', () => plStep('pitch', 0));
  $('#plVol').addEventListener('input', (e) => {
    PLY.vol = Number(e.target.value) / 100; plSend({ vol: PLY.vol }); plSave();
  });
  // the waveform: click = jump there, drag = mark an A-B section (it loops), double-click = no section
  const frAt = (e) => { const r = cv.getBoundingClientRect(); return Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)) * PLY.len; };
  cv.addEventListener('pointerdown', (e) => {
    if (!PLY.len || e.button !== 0) return;
    cv.setPointerCapture(e.pointerId); PLY.drag = { x0: e.clientX, f0: frAt(e), f1: frAt(e), moved: false }; plKick();
  });
  cv.addEventListener('pointermove', (e) => {
    const d = PLY.drag; if (!d) return;
    d.f1 = frAt(e); if (Math.abs(e.clientX - d.x0) > 4) d.moved = true;
  });
  const up = () => {
    const d = PLY.drag; if (!d) return;
    PLY.drag = null;
    if (!d.moved) { plSeek(d.f0); return; }
    let a = Math.min(d.f0, d.f1), b = Math.max(d.f0, d.f1);
    if (b - a < 0.2 * PLY.rate) b = Math.min(PLY.len, a + 0.2 * PLY.rate);
    plSetLoop(true, Math.round(a), Math.round(b)); plSeek(a);
  };
  cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', () => { PLY.drag = null; plKick(); });
  cv.addEventListener('dblclick', () => { if (PLY.len) plSetLoop(false, 0, 0); });
  // a file dropped anywhere on the bar
  dock.addEventListener('dragover', (e) => { if (e.dataTransfer && [...e.dataTransfer.types].includes('Files')) { e.preventDefault(); dock.classList.add('drop'); } });
  dock.addEventListener('dragleave', (e) => { if (!dock.contains(e.relatedTarget)) dock.classList.remove('drop'); });
  dock.addEventListener('drop', (e) => { e.preventDefault(); dock.classList.remove('drop'); const f = e.dataTransfer.files[0]; if (f) { if (!PLY.open) plShow(true); plLoad(f); } });
  window.addEventListener('resize', plKick);
  plMsg(''); plUi();
  // the app: a song the engine still holds from before this page was loaded has no name or waveform here – drop it
  if (LIVE) livePost('/api/player/load', new Float32Array(0), true).catch(() => {});
}
