// ==================== OWN AMP CAPTURE: record the user's amp and train a NAM model of it ====================
// Spliced into app.js at //@CAPTURE@ (shares its scope). The engine plays the capture signal (NAMTrain.signal) out of
// the sound card and records the amp's answer at the same sample index (/api/reamp*, LiveChain.reamp); the page finds
// the round trip (NAMTrain.align) and trains a WaveNet in Web Workers (NAMTrain.Trainer, own WebAssembly SIMD). The
// result is an ordinary .nam file: it goes into the NAM library and plays at once.
// epochs: a 100-epoch standard run on a brit800 target reached ESR 0.0018 after 80 and 0.0015 after 100 (6 cores, 13 / 16 min)
const CAP_SIZES = { standard: { epochs: 80, ns: 4100 }, lite: { epochs: 100, ns: 2400 }, feather: { epochs: 120, ns: 1100 } };
const CAP = { busy: '', sig: null, trainer: null, poll: 0, heard: -120, file: null, json: '', stop: false, test: null }; // test: { play, val, epochs } (tests only)
let NAMTrainLib = null;
function capLib() { // the training code: its source sits in the page as text, so the workers can start from the same text
  if (!NAMTrainLib) NAMTrainLib = new Function($('#namtrain-src').textContent + '\nreturn NAMTrain;')();
  return NAMTrainLib;
}
function capSpawn() {
  if (!CAP.workerUrl) CAP.workerUrl = URL.createObjectURL(new Blob([$('#namtrain-src').textContent + '\nNAMTrain.workerMain(self);'], { type: 'application/javascript' }));
  return new Worker(CAP.workerUrl);
}
const capWorkers = () => Math.max(1, Math.min(8, Math.floor((navigator.hardwareConcurrency || 4) / 2)));
const capDb = (v) => (v > 1e-6 ? 20 * Math.log10(v) : -120);
const capMin = (ms) => Math.max(1, Math.round(ms / 60000));
function capEstimate(size) { // minutes for the training: ~140 s of audio per epoch, each segment computes its receptive field too
  const s = CAP_SIZES[size], rate = Live.rate || 48000;
  return capMin(s.epochs * 140 * rate * 2.1 * s.ns * 1e-6 / capWorkers()); // 2.1: receptive field + validation (measured)
}
function capMsg(text, err) { const p = $('#capMsg'); p.textContent = text; p.classList.toggle('err', !!err); }
function capBar(f) { const b = $('#capBar'); b.hidden = f === null; if (f !== null) b.firstElementChild.style.width = (100 * Math.max(0, Math.min(1, f))).toFixed(1) + '%'; }
function capUi() {
  const busy = CAP.busy, live = LIVE && running;
  $('#capCheck').disabled = !live || (busy && busy !== 'check');
  $('#capCheck').textContent = tr(busy === 'check' ? 'Zastaviť test' : 'Test úrovne');
  $('#capGo').disabled = !live || (busy && busy !== 'check');
  $('#capStop').hidden = busy !== 'rec' && busy !== 'train';
  $('#capStop').textContent = tr(busy === 'train' ? 'Zastaviť a použiť' : 'Zrušiť');
  for (const id of ['#capIn', '#capSize', '#capName']) $(id).disabled = busy === 'rec' || busy === 'train';
  $('#capSave').hidden = !CAP.json || !!busy;
  $('#capNeed').hidden = live;
  $('#capNeed').textContent = !LIVE ? tr('Nahrávanie zosilňovača potrebuje aplikáciu Vitrium (zvuk cez zvukovku, nie cez prehliadač).') : tr('Najprv zapni zvuk (Zapnúť).');
  for (const o of $('#capSize').options) o.textContent = tr(o.dataset.label) + ' – ' + tr('asi {n} min', { n: capEstimate(o.value) });
}
async function capSignal() { // the capture signal at the engine's rate, loaded into the engine
  const NT = capLib(), rate = Live.rate || 48000;
  const mk = (fs) => NT.signal(fs, 2026, CAP.test || {});
  if (!CAP.sig || CAP.sig.fs !== rate) CAP.sig = mk(rate);
  let r = await livePost(`/api/reamp/load?rate=${rate}&tail=1`, CAP.sig.x, true);
  if (!r.ok && r.error === 'rate' && r.rate) { Live.rate = r.rate; CAP.sig = mk(r.rate); r = await livePost(`/api/reamp/load?rate=${r.rate}&tail=1`, CAP.sig.x, true); }
  if (!r.ok) throw new Error(r.error || 'reamp');
  CAP.loaded = true;
}
const capGain = () => Math.pow(10, Number($('#capGain').value) / 20);
function capLevel(s) { // the input meter and what to do about the level
  const db = capDb(s.peakIn), m = $('#capMeter');
  m.style.width = Math.max(0, Math.min(100, (db + 60) / 60 * 100)).toFixed(1) + '%';
  m.classList.toggle('hot', db > -3 || s.clips > 0); m.classList.toggle('low', db < -30);
  $('#capMeterV').textContent = db <= -119 ? '−∞ dB' : db.toFixed(1).replace('-', '−') + ' dB';
  CAP.heard = Math.max(CAP.heard, db);
  const msg = s.clips > 0 || db > -1 ? tr('Príliš silné – vstup zvukovky sa prebudil. Zníž Výstup alebo gain vstupu na zvukovke.')
    : db < -40 ? tr('Nič sa nevracia – skontroluj zapojenie, vstup ({n}) a či je zosilňovač zapnutý.', { n: Number($('#capIn').value) + 1 })
    : db < -18 ? tr('Slabé – zvýš Výstup alebo gain vstupu na zvukovke (cieľ −18 až −3 dB).') : tr('Úroveň je dobrá.');
  $('#capLevelMsg').textContent = msg;
}
async function capCheck() {
  if (CAP.busy === 'check') { CAP.busy = ''; clearInterval(CAP.poll); await livePost('/api/reamp', { mode: 'stop' }).catch(() => {}); capUi(); return; }
  try {
    CAP.busy = 'check'; capUi(); capMsg('');
    if (!CAP.loaded) { capMsg(tr('Pripravujem signál…')); await capSignal(); capMsg(''); }
    await livePost('/api/reamp', { mode: 'check', ch: Number($('#capIn').value), gain: capGain(), a: CAP.sig.loud, b: CAP.sig.loudEnd });
    clearInterval(CAP.poll);
    CAP.poll = setInterval(async () => {
      if (CAP.busy !== 'check') return;
      try { const s = await (await fetch('/api/reamp/state')).json(); if (s.state === 3) capLevel(s); } catch (e) { /* next time */ }
    }, 150);
  } catch (e) { CAP.busy = ''; capMsg(tr('Nepodarilo sa spustiť: {err}', { err: e.message }), true); }
  capUi();
}
async function capRecord() { // plays the signal, records the amp; resolves with the aligned recording or throws
  if (CAP.busy === 'check') { clearInterval(CAP.poll); }
  CAP.busy = 'rec'; CAP.stop = false; capUi();
  if (!CAP.loaded) { capMsg(tr('Pripravujem signál…')); await capSignal(); }
  const sig = CAP.sig, r = await livePost('/api/reamp', { mode: 'rec', ch: Number($('#capIn').value), gain: capGain() });
  if (!r.ok) throw new Error(r.error || 'reamp');
  let s = r, clips = 0, peak = 0;
  for (;;) {
    await new Promise((res) => setTimeout(res, 250));
    if (CAP.stop) { await livePost('/api/reamp', { mode: 'stop' }).catch(() => {}); throw Object.assign(new Error('stopped'), { code: 'stop' }); }
    s = await (await fetch('/api/reamp/state')).json();
    clips += s.clips || 0; peak = Math.max(peak, s.peakIn || 0);
    capLevel({ peakIn: peak, clips }); // the loudest so far (the signal has quiet parts)
    if (s.state !== 1) break;
    capBar(s.pos / s.len);
    capMsg(tr('Nahrávam zosilňovač… ešte {s} s', { s: Math.ceil((s.len - s.pos) / s.rate) }));
  }
  if (s.state !== 2) throw new Error(tr('nahrávanie sa prerušilo (zvuk sa vypol alebo zvukovka sa reštartovala)'));
  const res = await fetch('/api/reamp/take'), y = new Float32Array(await res.arrayBuffer());
  await livePost('/api/reamp', { mode: 'stop' }).catch(() => {});
  const al = capLib().align(sig, y);
  if (!al.ok) throw new Error(tr('signál sa nevrátil – skontroluj zapojenie a vstup (nájdené {q} %)', { q: Math.round(100 * Math.min(al.q0, al.q1)) }));
  return { y: al.y, latencyMs: al.latencyMs, driftPpm: al.driftPpm, clips, peak };
}
async function capGo() {
  const NT = capLib(), size = $('#capSize').value, name = ($('#capName').value || '').trim() || tr('Môj zosilňovač');
  CAP.json = ''; CAP.abort = false; capUi();
  let rec;
  try { rec = await capRecord(); } catch (e) {
    CAP.busy = ''; capBar(null); capUi();
    capMsg(e.code === 'stop' ? tr('Nahrávanie zrušené.') : tr('Nahrávanie sa nepodarilo: {err}', { err: e.message }), e.code !== 'stop');
    return;
  }
  const g = capGain(), sig = CAP.sig, x = Float32Array.from(sig.x, (v) => g * v); // the model's input = what went out
  const warn = rec.clips ? ' ' + tr('Pozor: vstup sa {n}× prebudil, model bude menej verný – zváž nižšiu úroveň a nové nahranie.', { n: rec.clips }) : '';
  CAP.busy = 'train'; capUi(); capBar(0);
  const t0 = Date.now(), epochs = (CAP.test && CAP.test.epochs) || CAP_SIZES[size].epochs;
  capMsg(tr('Nahraté (oneskorenie {ms} ms). Učím sa zosilňovač…', { ms: rec.latencyMs.toFixed(1) }) + warn);
  try {
    CAP.trainer = new NT.Trainer({ x, y: rec.y, fs: sig.fs, size, epochs, workers: capWorkers(), spawn: capSpawn,
      train: [sig.trainStart, sig.trainEnd], val: [sig.valStart, sig.valEnd],
      onProgress: (i) => {
        const end = i.step === i.steps, done = end ? i.epoch / i.epochs : (i.epoch + i.step / i.steps) / i.epochs; // mid-epoch reports count from 0
        capBar(done);
        const left = done > 0.01 ? (Date.now() - t0) * (1 - done) / done : 0;
        capMsg(tr('Učím sa zosilňovač: epocha {e} z {n}, presnosť (ESR) {esr}, zostáva asi {m} min', { e: end ? i.epoch : i.epoch + 1, n: i.epochs, esr: i.best.toFixed(4), m: capMin(left) }) + warn);
      } });
    const r = await CAP.trainer.run();
    CAP.trainer = null;
    if (CAP.abort) { CAP.busy = ''; return; } // the dialog was closed: thrown away
    const nam = NT.toNam(r.cfg, r.W, sig.fs, { name, gear_type: 'amp', training: { validation_esr: r.esr, epochs: r.epochs, latency_ms: rec.latencyMs } });
    CAP.json = JSON.stringify(nam); CAP.file = name.replace(/[\\/:*?"<>|]+/g, '_') + '.nam';
    await loadNamFile(new File([CAP.json], CAP.file, { type: 'application/json' }));
    const q = r.esr < 0.01 ? tr('výborná') : r.esr < 0.03 ? tr('dobrá') : r.esr < 0.1 ? tr('použiteľná') : tr('slabá – skontroluj zapojenie a úroveň a nahraj znova');
    capMsg(tr('Hotovo za {m} min: model „{name}“ hrá a je v tvojej knižnici NAM. Vernosť {q} (ESR {esr}).', { m: capMin(Date.now() - t0), name, q, esr: r.esr.toFixed(4) }) + warn, r.esr >= 0.1);
    capBar(1);
  } catch (e) { CAP.trainer = null; capBar(null); capMsg(tr('Učenie sa nepodarilo: {err}', { err: e.message }), true); }
  CAP.busy = ''; capUi();
}
function capSave() {
  if (!CAP.json) return;
  const a = el('a'); a.href = URL.createObjectURL(new Blob([CAP.json], { type: 'application/json' })); a.download = CAP.file;
  a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
async function capClose() {
  if (CAP.busy === 'rec' || CAP.busy === 'train') {
    if (!(await ask({ title: tr('Zrušiť nahrávanie zosilňovača?'), text: tr('Rozrobené nahrávanie alebo učenie sa stratí.'), ok: tr('Zrušiť'), danger: true }))) return;
    CAP.stop = true; CAP.abort = true; if (CAP.trainer) { CAP.trainer.stop(); CAP.trainer.o.onProgress = null; }
  }
  if (CAP.busy === 'check') { CAP.busy = ''; clearInterval(CAP.poll); }
  if (CAP.loaded && LIVE) livePost('/api/reamp/load', new Float32Array(0), true).catch(() => {}); // the normal sound comes back
  CAP.loaded = false;
  $('#capDlg').close();
}
function capOpen() {
  capMsg(''); capBar(null); $('#capLevelMsg').textContent = ''; $('#capMeter').style.width = '0';
  $('#capMeterV').textContent = ''; $('#capName').placeholder = tr('Môj zosilňovač');
  capUi(); $('#capDlg').showModal();
}
function capSetup() {
  const d = $('#capDlg');
  d.addEventListener('cancel', (e) => { e.preventDefault(); capClose(); }); // Esc asks first while it works
  $('#capClose').addEventListener('click', capClose);
  $('#capCheck').addEventListener('click', capCheck);
  $('#capGo').addEventListener('click', capGo);
  $('#capStop').addEventListener('click', () => { CAP.stop = true; if (CAP.trainer) CAP.trainer.stop(); });
  $('#capSave').addEventListener('click', capSave);
  const gv = () => { $('#capGainV').textContent = $('#capGain').value.replace('-', '−') + ' dB'; };
  $('#capGain').addEventListener('input', () => { gv(); if (CAP.busy === 'check') livePost('/api/reamp', { gain: capGain() }).catch(() => {}); });
  $('#capIn').addEventListener('change', () => { CAP.heard = -120; if (CAP.busy === 'check') livePost('/api/reamp', { ch: Number($('#capIn').value) }).catch(() => {}); });
  gv();
}
