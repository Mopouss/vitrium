// End-to-end check of Vitrium Live: engine (test sound card) + Vitrium.html as its control panel in Chromium.
// Also checks the language switch (English by default in Chromium, Slovak after clicking SK).
// run: node tests/test_live_page.mjs [screenshot_dir]
import { spawn } from 'child_process';
import http from 'http';
import path from 'path';
import { createRequire } from 'module';
import { fileURLToPath } from 'url';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const here = path.dirname(fileURLToPath(import.meta.url));
const outDir = process.argv[2] || path.resolve(here, 'out');
let fails = 0;
const check = (name, ok, info) => { console.log((ok ? 'OK  ' : 'FAIL') + ' ' + name + (info ? '  (' + info + ')' : '')); if (!ok) fails++; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const recDir = (await import('fs')).mkdtempSync(path.join((await import('os')).tmpdir(), 'vitrium-rec-'));
const eng = spawn(process.execPath, [path.resolve(here, '..', 'live', 'engine.mjs'), '--fake-audio', '--no-open', '--port', '0', '--record-dir', recDir], { stdio: ['ignore', 'pipe', 'pipe'] });
let log = '';
eng.stdout.on('data', (d) => { log += d; }); eng.stderr.on('data', (d) => { log += d; });
let url = null;
for (let i = 0; i < 100 && !url; i++) { await sleep(100); const m = /running at (http:\/\/127\.0\.0\.1:\d+\/\?live)/.exec(log); if (m) url = m[1]; }
if (!url) { console.log(log); throw new Error('engine did not start'); }
const port = +new URL(url).port;
const rawReq = (opts, body) => new Promise((resolve) => {
  const r = http.request({ host: '127.0.0.1', port, ...opts }, (res) => { res.resume(); res.on('end', () => resolve(res.statusCode)); });
  r.on('error', () => resolve(0)); if (body) r.write(body); r.end();
});

const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
const page = await browser.newPage({ viewport: { width: 1360, height: 900 } });
const errors = [];
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
page.on('pageerror', (e) => errors.push(String(e)));

// the settings panel (sound devices, language, input calibration)
const settingsOpen = () => page.evaluate(() => !document.querySelector('#settings').hidden);
const openSettings = async () => { if (!(await settingsOpen())) await page.click('#setBtn'); await page.waitForFunction(() => document.querySelector('#settings').classList.contains('open')); await sleep(350); };
const closeSettings = async () => { if (await settingsOpen()) { await page.click('#setClose'); await page.waitForFunction(() => document.querySelector('#settings').hidden); } };
// test sound card controls of the engine (--fake-audio only)
const fakeCtl = (c) => page.evaluate((c) => fetch('/api/fake', { method: 'POST', headers: { 'X-Vitrium': '1', 'Content-Type': 'application/json' }, body: JSON.stringify(c) }).then((r) => r.json()), c);
// labels that do not fit their knob/pedal, checked in every mode of every pedal
const labelsClipped = () => page.evaluate(() => {
  const bad = new Set();
  const scan = () => document.querySelectorAll('.k-lbl, .pedal .ptitle, .loopbtns button').forEach((e) => { if (e.offsetParent && e.scrollWidth > e.clientWidth + 1) bad.add(e.textContent); });
  scan();
  for (const s of document.querySelectorAll('.pedal select')) {
    const keep = s.value;
    for (const o of s.options) { s.value = o.value; s.dispatchEvent(new Event('change')); scan(); }
    s.value = keep; s.dispatchEvent(new Event('change'));
  }
  return [...bad];
});
try {
  await page.goto(url);
  await page.waitForFunction(() => window.Vitrium && window.Vitrium.liveConnected(), null, { timeout: 10000 });
  const en = await page.evaluate(() => ({ lang: window.Vitrium.lang(), power: document.querySelector('#powerBtn').textContent, title: document.title,
    pedals: [...document.querySelectorAll('.pedal .ptitle')].map((e) => e.textContent), status: document.querySelector('#status').textContent }));
  check('English UI by default (system language en-US)', en.lang === 'en' && en.power === 'Power on' && en.pedals.includes('Compressor') && /^Vitrium – guitar amp/.test(en.title) && /is ready/.test(en.status), `${en.power} • ${en.pedals.join(', ')} • ${en.status}`);
  await page.waitForFunction(() => document.querySelector('#settings').classList.contains('open'), null, { timeout: 3000 }).catch(() => {});
  check('first start opens the settings so the sound card can be chosen', await settingsOpen());
  await sleep(350);
  const ui = await page.evaluate(() => ({
    live: window.Vitrium.isLive(), api: document.querySelector('#apiWrap').offsetParent !== null, buf: document.querySelector('#bufWrap').offsetParent !== null,
    apis: [...document.querySelectorAll('#apiSel option')].map((o) => o.value), devs: document.querySelector('#inSel').options.length, tag: !!document.querySelector('.livetag'),
  }));
  check('page opens in LIVE mode with driver + buffer choice', ui.live && ui.api && ui.buf && ui.apis.includes('fake') && ui.devs > 0 && ui.tag, JSON.stringify(ui));
  await closeSettings();
  check('Escape / Done closes the settings', !(await settingsOpen()));

  await page.evaluate(() => window.Vitrium.selectPreset('f:' + window.Vitrium.FACTORY.findIndex((p) => p.name.startsWith('Megadeth'))));
  await page.click('#powerBtn');
  await page.waitForFunction(() => window.Vitrium.isRunning() && window.Vitrium.liveInfo(), null, { timeout: 10000 });
  await sleep(2500);
  const run = await page.evaluate(() => ({ info: window.Vitrium.liveInfo(), stats: window.Vitrium.liveStats(), irLoads: window.Vitrium.irLoads(), lat: document.querySelector('#latency').textContent, status: document.querySelector('#status').textContent }));
  check('Power on starts the engine stream', run.info && run.info.rate === 48000 && /Vitrium Live/.test(run.status), run.status);
  check('cabinet IR was sent to the engine', run.irLoads > 0, 'IR loads ' + run.irLoads);
  check('engine plays sound (params + IR applied)', run.stats && run.stats.outPk > 0.01, run.stats && `out peak ${run.stats.outPk.toFixed(3)}, cpu ${run.stats.cpu.toFixed(1)} %`);
  check('latency shown', /~\d+ ms/.test(run.lat), run.lat);
  let mx = 0;
  for (let i = 0; i < 20; i++) { const m = await page.evaluate(() => window.Vitrium.meters()); mx = Math.max(mx, m.inPk, m.out); await sleep(50); }
  check('meters move', mx > 0.01, 'peak ' + mx.toFixed(3));

  await page.click('#tunerBtn');
  let note = '';
  for (let i = 0; i < 60 && !/^A/.test(note); i++) { await sleep(100); note = await page.evaluate(() => document.querySelector('#tNote').textContent); }
  check('tuner reads the input through the engine (A2 test string)', /^A2/.test(note), note);
  await page.click('#tunerBtn');

  // ---- looper through the engine: record -> play -> overdub -> stop -> clear
  const lInfo = () => page.evaluate(() => window.Vitrium.looperInfo());
  const waitMode = async (m) => { for (let t = 0; t < 3000; t += 50) { const i = await lInfo(); if (i.m === m) return i; await sleep(50); } return lInfo(); };
  const lBtn = (n) => page.click(`.looper .loopbtns button:nth-child(${n})`);
  await lBtn(1); const rec = await waitMode(1);
  await sleep(1200);
  await lBtn(1); const play = await waitMode(2);
  check('looper: records, then plays a ~1.2 s loop', rec.m === 1 && play.m === 2 && play.len > 0.8 && play.len < 2.5, `loop ${play.len.toFixed(2)} s`);
  // the looper's buttons follow its state on the next animation frame
  await page.waitForFunction(() => /Overdub/.test(document.querySelector('.looper .loopmain').textContent), null, { timeout: 2000 }).catch(() => {});
  const lTxt = await page.evaluate(() => ({ main: document.querySelector('.looper .loopmain').textContent, stat: document.querySelector('.looper .loopstat').textContent }));
  check('looper shows its state', /Overdub/.test(lTxt.main) && /^Playing/.test(lTxt.stat), `${lTxt.main} • ${lTxt.stat}`);
  await lBtn(1); const dub = await waitMode(3);
  await lBtn(2); const stp = await waitMode(4);
  await lBtn(3); const clr = await waitMode(0);
  check('looper: overdub, stop and clear', dub.m === 3 && stp.m === 4 && clr.m === 0, [dub.m, stp.m, clr.m].join(' → '));

  // ---- knobs follow the selected mode (label changes, unused knobs fade out)
  const wahKnobs = async (mode) => { await page.selectOption('.p-wah select', mode); return page.evaluate(() => [...document.querySelectorAll('.p-wah .knob')].map((k) => ({ l: k.querySelector('.k-lbl').textContent, dim: k.classList.contains('dim') }))); };
  const w1 = await wahKnobs('wah'), w2 = await wahKnobs('autowah'), w3 = await wahKnobs('autofilter');
  await page.selectOption('.p-wah select', 'wah');
  check('knob labels follow the mode, unused knobs are dimmed', w1[0].l === 'Pedal' && w1[2].dim && w2[0].l === 'Sens' && w2[2].dim && w3[0].l === 'Depth' && !w3[2].dim,
    [w1, w2, w3].map((w) => w.map((k) => k.l + (k.dim ? '(dim)' : '')).join('/')).join(' | '));

  // ---- English UI: no Slovak text anywhere (all amps, presets, modes, help)
  const skLeft = await page.evaluate(() => {
    const re = /[áäčďéíĺľňóôŕšťúýžÁÄČĎÉÍĹĽŇÓÔŔŠŤÚÝŽ]/, out = new Set(), V = window.Vitrium;
    const add = (t) => { if (t && re.test(t)) out.add(t.trim().slice(0, 90)); };
    document.body.innerText.split('\n').forEach(add);
    document.querySelectorAll('option').forEach((o) => add(o.textContent));
    document.querySelectorAll('[title]').forEach((e) => { if (!e.closest('#langSw')) add(e.title); }); // the language buttons name each language in itself
    document.querySelectorAll('[aria-label]').forEach((e) => add(e.getAttribute('aria-label')));
    document.querySelectorAll('details.help li').forEach((e) => add(e.textContent));
    V.AMP_LIST.forEach((a) => { add(V.tr(a[1])); add(V.tr(a[2])); });
    V.FACTORY.forEach((p) => { add(V.tr(p.name)); add(V.tr(p.desc)); });
    return [...out];
  });
  check('English UI: no Slovak text left (amps, presets, pedals, help)', skLeft.length === 0, skLeft.length + ' left: ' + skLeft.slice(0, 5).join(' | '));
  const clipped = await labelsClipped();
  check('English UI: every knob label and title fits (in every mode)', clipped.length === 0, clipped.join(', '));

  const before = await page.evaluate(() => window.Vitrium.irLoads());
  await page.click('.posbtns button:nth-child(4)'); // mic to the cone edge
  await sleep(600);
  check('moving the mic sends a new IR', (await page.evaluate(() => window.Vitrium.irLoads())) > before);

  await page.reload();
  await page.waitForFunction(() => window.Vitrium && window.Vitrium.isRunning(), null, { timeout: 10000 });
  await sleep(1500);
  const st2 = await page.evaluate(() => window.Vitrium.liveStats());
  check('page reload re-attaches to the running engine', st2 && st2.outPk > 0.01);

  // NAM capture: a .nam file loaded in the amp head plays in the engine, is remembered, and a broken file is refused
  {
    const nfs = await import('fs');
    const namFile = path.join(recDir, 'Test Saturator.nam'), badFile = path.join(recDir, 'broken.nam');
    nfs.writeFileSync(namFile, JSON.stringify({ version: '0.5.4', architecture: 'WaveNet', sample_rate: 48000,
      metadata: { name: 'Test Saturator', modeled_by: 'Vitrium test', gear_type: 'amp', loudness: -10 },
      config: { layers: [{ input_size: 1, condition_size: 1, head_size: 1, channels: 1, kernel_size: 1, dilations: [1], activation: 'Tanh', gated: false, head_bias: false }], head: null, head_scale: 1 },
      weights: [1, 10, 0, 0, 0, 0, 1, 1] })); // y = tanh(10 x)
    nfs.writeFileSync(badFile, '{"architecture":"WaveNet","config":{"layers":[]},"weights":[]}');
    await page.click('.models button:has-text("NAM capture")');
    const empty = await page.evaluate(() => ({ lbl: document.querySelector('.namname').textContent, st: document.querySelector('#status').textContent }));
    check('NAM capture without a model says so', /^No model/.test(empty.lbl) && /load a \.nam file/.test(empty.st), `${empty.lbl} • ${empty.st}`);
    await page.setInputFiles('.nambox input[type=file]', namFile);
    await page.waitForFunction(() => /NAM model “Test Saturator” loaded/.test(document.querySelector('#status').textContent), null, { timeout: 5000 });
    await sleep(1500);
    const nm = await page.evaluate(() => ({ lbl: (document.querySelector('.namsel').selectedOptions[0] || {}).textContent + ' • ' + document.querySelector('.namname').textContent, stats: window.Vitrium.liveStats(), model: window.Vitrium.getState().amp.model,
      dim: [...document.querySelectorAll('.amp .knobs .knob.dim .k-lbl')].map((e) => e.textContent), tubes: document.querySelector('.ampopts label').hidden }));
    check('NAM capture: the .nam file loads in the amp head and plays in the engine', nm.model === 'nam' && /Test Saturator • by Vitrium test • WaveNet, 8 parameters, 48000 Hz/.test(nm.lbl) && nm.stats && nm.stats.outPk > 0.01,
      `${nm.lbl} • out peak ${nm.stats && nm.stats.outPk.toFixed(3)}`);
    check('NAM capture: Depth and Master dimmed, power tubes hidden', nm.dim.join(',') === 'Depth,Master' && nm.tubes, nm.dim.join(','));
    await page.setInputFiles('.nambox input[type=file]', badFile);
    await sleep(300);
    const bad = await page.evaluate(() => ({ st: document.querySelector('#status').textContent, err: document.querySelector('#status').classList.contains('err'), lbl: document.querySelector('.namsel').value && document.querySelector('.namsel').selectedOptions[0].textContent }));
    check('NAM capture: a broken file is refused, the model stays', bad.err && /^Could not load the NAM file: the file is damaged/.test(bad.st) && /Test Saturator/.test(bad.lbl), bad.st);
    // (before the reload below: a preset sets the gate base, the reload clears it as the calibration check expects)
    // the library: a second model joins the list and plays; the list switches back; a preset saved with a model brings it
    // back; Remove takes a model out of the library and the other one plays
    const cleanFile = path.join(recDir, 'Test Clean.nam');
    nfs.writeFileSync(cleanFile, JSON.stringify({ version: '0.5.4', architecture: 'WaveNet', sample_rate: 48000, metadata: { name: 'Test Clean', loudness: -20 },
      config: { layers: [{ input_size: 1, condition_size: 1, head_size: 1, channels: 1, kernel_size: 1, dilations: [1], activation: 'Tanh', gated: false, head_bias: false }], head: null, head_scale: 1 },
      weights: [1, 1, 0, 0, 0, 0, 1, 0.5] })); // y = 0.5 tanh(x)
    const lib = () => page.evaluate(() => ({ opts: [...document.querySelectorAll('.namsel option')].map((o) => o.textContent), sel: (document.querySelector('.namsel').selectedOptions[0] || {}).textContent,
      id: window.Vitrium.getState().amp.nam, stats: window.Vitrium.liveStats(), st: document.querySelector('#status').textContent }));
    await page.setInputFiles('.nambox input[type=file]', cleanFile);
    await page.waitForFunction(() => /NAM model “Test Clean” loaded/.test(document.querySelector('#status').textContent), null, { timeout: 5000 });
    await sleep(1200);
    const l2 = await lib();
    check('NAM library: a second model joins the list and plays', l2.opts.join('/') === 'Test Saturator/Test Clean' && l2.sel === 'Test Clean' && l2.stats.outPk > 0.01, `${l2.opts.join('/')} • ${l2.sel}`);
    await page.setInputFiles('.nambox input[type=file]', cleanFile); // the same file again: no second entry
    await sleep(600);
    check('NAM library: the same file again is not added twice', (await lib()).opts.length === 2);
    const idClean = l2.id;
    await page.click('#pSaveAs'); await page.waitForFunction(() => document.querySelector('#dlg').open);
    await page.fill('#dlgInput', 'NAM clean test'); await page.click('#dlgOk'); await page.waitForFunction(() => !document.querySelector('#dlg').open);
    const preset = await page.evaluate(() => document.querySelector('#presetSel').value);
    await page.selectOption('.namsel', { label: 'Test Saturator' });
    await sleep(1200);
    const l3 = await lib();
    check('NAM library: picking a model in the list plays it', l3.sel === 'Test Saturator' && l3.id !== idClean && /Playing NAM model “Test Saturator”/.test(l3.st) && l3.stats.outPk > 0.01, `${l3.sel} • ${l3.st}`);
    await page.evaluate((v) => window.Vitrium.selectPreset(v), preset);
    await sleep(1200);
    const l4 = await lib();
    check('NAM library: a preset saved with a model brings it back', l4.sel === 'Test Clean' && l4.id === idClean && l4.stats.outPk > 0.01, `${preset} → ${l4.sel}`);
    await page.click('#pDel'); await page.waitForFunction(() => document.querySelector('#dlg').open); await page.click('#dlgOk'); await page.waitForFunction(() => !document.querySelector('#dlg').open);
    await page.click('.nambox button:has-text("Remove")'); await page.waitForFunction(() => document.querySelector('#dlg').open); await page.click('#dlgOk');
    await page.waitForFunction(() => !document.querySelector('#dlg').open);
    await sleep(1200);
    const l5 = await lib();
    check('NAM library: Remove takes the model out, the other one plays', l5.opts.join('/') === 'Test Saturator' && l5.sel === 'Test Saturator' && l5.stats.outPk > 0.01 && /removed from the library/.test(l5.st), `${l5.opts.join('/')} • ${l5.st}`);
    await page.reload();
    await page.waitForFunction(() => window.Vitrium && window.Vitrium.isRunning(), null, { timeout: 10000 });
    await sleep(1500);
    const again = await page.evaluate(() => ({ lbl: document.querySelector('.namsel').selectedOptions[0].textContent, stats: window.Vitrium.liveStats() }));
    check('NAM capture: remembered after a reload and sent to the engine again', /Test Saturator/.test(again.lbl) && again.stats && again.stats.outPk > 0.01, again.lbl);
    // back to the circuit amp of the preset (only the model changes, the gate and the rest stay as the later checks expect)
    await page.click('.models button:has-text("Brit 800")');
    await sleep(1200);
    const back = await page.evaluate(() => ({ model: window.Vitrium.getState().amp.model, stats: window.Vitrium.liveStats() }));
    check('NAM capture: back on a circuit amp it plays', back.model === 'brit800' && back.stats && back.stats.outPk > 0.01, back.model);
  }

  check('POST without the Vitrium header is refused', (await rawReq({ method: 'POST', path: '/api/stop', headers: { Origin: `http://127.0.0.1:${port}` } })) === 403);
  check('request with a foreign Host header is refused (DNS rebinding)', (await rawReq({ path: '/api/devices', headers: { Host: 'evil.example:80' } })) === 403);
  check('POST from a foreign Origin is refused', (await rawReq({ method: 'POST', path: '/api/stop', headers: { Origin: 'http://evil.example', 'X-Vitrium': '1' } })) === 403);

  // ---- own presets: save with a name (own dialog, prompt() does not work in the app), rename, delete
  const userOpts = () => page.evaluate(() => [...document.querySelectorAll('#presetSel option')].filter((o) => o.value.startsWith('u:')).map((o) => o.textContent));
  await page.click('#pSaveAs');
  await page.waitForFunction(() => document.querySelector('#dlg').open);
  await page.fill('#dlgInput', 'Test riff'); await page.click('#dlgOk');
  await page.waitForFunction(() => !document.querySelector('#dlg').open);
  const afterSave = await userOpts();
  await page.click('#pRename'); await page.waitForFunction(() => document.querySelector('#dlg').open);
  await page.fill('#dlgInput', 'Test riff 2'); await page.keyboard.press('Enter');
  await page.waitForFunction(() => !document.querySelector('#dlg').open);
  const afterRename = await userOpts();
  await page.click('#pDel'); await page.waitForFunction(() => document.querySelector('#dlg').open); await page.click('#dlgOk');
  await page.waitForFunction(() => !document.querySelector('#dlg').open);
  const afterDel = await userOpts();
  check('own presets: save with a name, rename, delete', afterSave.includes('Test riff') && afterRename.includes('Test riff 2') && !afterDel.includes('Test riff 2'), [afterSave, afterRename, afterDel].map((x) => x.join('/') || '–').join(' → '));
  const nPresets = await page.evaluate(() => [...document.querySelectorAll('#presetSel option')].filter((o) => o.value.startsWith('f:')).length);
  check('factory presets in groups', nPresets >= 90, nPresets + ' presets');

  // ---- recording what you hear: button, timer, saved WAV (24-bit stereo, the right length, not silent)
  await page.click('#recBtn');
  await sleep(2300);
  const recRun = await page.evaluate(() => ({ cls: document.querySelector('#recBtn').className, txt: document.querySelector('#recTxt').textContent }));
  await page.click('#recBtn');
  await page.waitForFunction(() => !document.querySelector('#recInfo').hidden, null, { timeout: 5000 }).catch(() => {});
  const recDone = await page.evaluate(() => ({ msg: document.querySelector('#recMsg').textContent, info: window.Vitrium.recInfo() }));
  let wav = null;
  try {
    const fsm = await import('fs'); const b = fsm.readFileSync(recDone.info.last);
    wav = { riff: b.toString('ascii', 0, 4), ch: b.readUInt16LE(22), rate: b.readUInt32LE(24), bits: b.readUInt16LE(34), secs: b.readUInt32LE(40) / (b.readUInt32LE(24) * 6), size: b.length };
    let pk = 0; for (let o = 44; o + 2 < b.length; o += 3) { let v = b[o] | (b[o + 1] << 8) | (b[o + 2] << 16); if (v & 0x800000) v -= 0x1000000; pk = Math.max(pk, Math.abs(v)); }
    wav.peakDb = 20 * Math.log10(pk / 8388608 + 1e-12);
  } catch (e) { wav = { error: e.message }; }
  check('record button shows the running time', recRun.cls.split(' ').includes('on') && /^0:0[12]$/.test(recRun.txt), `${recRun.cls} • ${recRun.txt}`);
  check('the recording is saved as a 24-bit stereo WAV of the right length with sound in it', wav && wav.riff === 'RIFF' && wav.ch === 2 && wav.bits === 24 && wav.rate === 48000 && wav.secs > 1.8 && wav.secs < 3.5 && wav.peakDb > -40 && wav.size === 44 + Math.round(wav.secs * 48000) * 6,
    `${recDone.msg} • ${JSON.stringify(wav)}`);

  // ---- tone match: a "recording" = our own sound through a known EQ; the dialog has to find that EQ and apply it
  {
    const fsm = await import('fs'), os = await import('os');
    const { loadDsp } = await import('./node_dsp.mjs');
    const { Biquad } = loadDsp(['dsp_common.js'], {}, ['Biquad']);
    await page.click('.p-eq .tm-btn');
    const open = await page.evaluate(() => document.querySelector('#tmDlg').open);
    const cap = await page.evaluate(async () => { const c = await window.Vitrium.captureOutput(4); return { fs: c.fs, x: Array.from(c.x) }; });
    let pk = 0; for (const v of cap.x) pk = Math.max(pk, Math.abs(v));
    check('tone match: the engine hands over a few seconds of the sound', open && cap.fs === 48000 && cap.x.length > 3.5 * 48000 && pk > 0.01, `${(cap.x.length / cap.fs).toFixed(1)} s, peak ${pk.toFixed(3)}`);
    const target = [4, -3, 0, 3, -2, 5, -4], fl = [100, 200, 400, 800, 1600, 3200, 6400].map((f, b) => { const q = new Biquad(); q.set('peak', cap.fs, f, 1.1, target[b]); return q; });
    // 32-bit float WAV: no 16-bit noise floor under highs the input noise reduction has already cleaned
    const n = cap.x.length, wavB = Buffer.alloc(44 + n * 4);
    wavB.write('RIFF', 0); wavB.writeUInt32LE(36 + n * 4, 4); wavB.write('WAVE', 8); wavB.write('fmt ', 12); wavB.writeUInt32LE(16, 16); wavB.writeUInt16LE(3, 20); wavB.writeUInt16LE(1, 22);
    wavB.writeUInt32LE(cap.fs, 24); wavB.writeUInt32LE(cap.fs * 4, 28); wavB.writeUInt16LE(4, 32); wavB.writeUInt16LE(32, 34); wavB.write('data', 36); wavB.writeUInt32LE(n * 4, 40);
    for (let i = 0; i < n; i++) { let v = cap.x[i]; for (const q of fl) v = q.run(v); wavB.writeFloatLE(v * 0.7, 44 + 4 * i); }
    const ref = path.join(fsm.mkdtempSync(path.join(os.tmpdir(), 'vitrium-tm-')), 'reference.wav'); fsm.writeFileSync(ref, wavB);
    await page.setInputFiles('#tmFile', ref);
    await page.waitForFunction(() => /reference\.wav/.test(document.querySelector('#tmFileInfo').textContent), null, { timeout: 10000 }).catch(() => {});
    await page.evaluate(() => { const r = document.querySelector('#tmStrength'); r.value = '100'; r.dispatchEvent(new Event('input')); });
    // a) the real button: 10 s of whatever the (fake) guitar plays now -> a result that brings the sound closer
    await page.click('#tmRec');
    await page.waitForFunction(() => /^Recorded/.test(document.querySelector('#tmRecInfo').textContent), null, { timeout: 25000 }).catch(() => {});
    const live = await page.evaluate(() => ({ info: document.querySelector('#tmRecInfo').textContent, res: document.querySelector('#tmResult').textContent, ok: !!window.Vitrium.toneMatch().result,
      before: Number(document.querySelector('#tmResult').dataset.before), after: Number(document.querySelector('#tmResult').dataset.after),
      score: document.querySelector('#tmScoreA').textContent + ' → ' + document.querySelector('#tmScoreB').textContent, bands: document.querySelectorAll('#tmBands .tm-band').length,
      ink: (() => { const c = document.querySelector('#tmChart'), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let k = 0; for (let i = 3; i < d.length; i += 4) if (d[i]) k++; return k; })() }));
    check('tone match: "Record 10 s" gives an EQ that brings the sound closer', live.ok && /^Recorded \(1\d\.\d s\)/.test(live.info) && live.after < live.before && live.bands === 7, `${live.info} • ${live.score} • ${live.res}`);
    // "Listen with EQ" switches the EQ on for a moment; closing the dialog puts the old EQ back
    const trial = await page.evaluate(() => { const was = JSON.stringify(window.Vitrium.getState().eq); document.querySelector('#tmTry').click(); const during = window.Vitrium.getState().eq.on;
      document.querySelector('#tmTry').click(); return { during, back: JSON.stringify(window.Vitrium.getState().eq) === was }; });
    check('tone match: "Listen with EQ" tries the EQ and puts the old one back', trial.during && trial.back, JSON.stringify(trial));
    check('tone match: the chart is drawn', live.ink > 2000, live.ink + ' px');
    // b) the same take as the player's sound: the EQ must come out as the one the "recording" was made with.
    //    The page analyses only a whole-second section of the song (here 3 or 4 s of the ~4 s file, depending on how
    //    long the capture came out), so "my sound" must be exactly that section of the take, not the whole take.
    const sec = await page.evaluate(() => ({ from: Number(document.querySelector('#tmFrom').value) || 0, len: Number(document.querySelector('#tmLen').value) || 0 }));
    const a0 = Math.round(sec.from * cap.fs), mine = cap.x.slice(a0, Math.min(cap.x.length, a0 + Math.round(sec.len * cap.fs)));
    const exactOf = (x) => page.evaluate((x) => { window.Vitrium.toneMatchMine(x, 48000); const r = window.Vitrium.toneMatch().result; return { bands: r && r.bands, cur: window.Vitrium.getState().eq.on ? window.Vitrium.getState().eq.bands.slice() : [0, 0, 0, 0, 0, 0, 0] }; }, x);
    const rmsOf = (ex) => { const want = ex.cur.map((c, i) => Math.max(-12, Math.min(12, c + target[i]))); return { want, err: ex.bands ? Math.sqrt(ex.bands.reduce((a, v, i) => a + (v - want[i]) ** 2, 0) / 7) : 99 }; };
    const whole = rmsOf(await exactOf(cap.x)); // only for the report: the old way (whole take against the section)
    const exact = await exactOf(mine), { want, err } = rmsOf(exact);
    check('tone match: finds the EQ the recording was made with', err < 1.5, `got [${exact.bands && exact.bands.join(' ')}] for [${want.join(' ')}], rms ${err.toFixed(2)} dB (section ${sec.from}–${sec.from + sec.len} s of ${(cap.x.length / cap.fs).toFixed(2)} s; whole take ${whole.err.toFixed(2)} dB)`);
    await page.click('#tmApply');
    const eqNow = await page.evaluate(() => ({ on: window.Vitrium.getState().eq.on, bands: window.Vitrium.getState().eq.bands.slice(), open: document.querySelector('#tmDlg').open }));
    check('tone match: "Apply to EQ" switches the EQ on with those bands', eqNow.on && !eqNow.open && exact.bands && eqNow.bands.every((v, i) => v === exact.bands[i]), eqNow.bands.join(' '));
  }
  // ---- input calibration: silence -> gate threshold, strumming -> input level
  await fakeCtl({ silent: true });
  await openSettings();
  await page.click('#calBtn');
  const tCal = Date.now();
  await closeSettings();
  await sleep(Math.max(0, 2400 - (Date.now() - tCal)));
  await fakeCtl({ silent: false });
  await page.waitForFunction(() => /^Done:/.test(document.querySelector('#status').textContent), null, { timeout: 12000 }).catch(() => {});
  const cal = await page.evaluate(() => ({ st: document.querySelector('#status').textContent, g: window.Vitrium.getState().input.gain, gate: window.Vitrium.getState().gate }));
  check('input calibration sets the input level and the noise gate', /^Done:/.test(cal.st) && cal.g > 0 && cal.g < 6 && cal.gate.on && cal.gate.thresh <= -60, `${cal.st} • input ${cal.g} dB, gate ${cal.gate.thresh} dB`);

  // ---- automatic input: remembered per device, every preset's gate above the noise, a noise follower, Windows level guard
  {
    const ia = await page.evaluate(() => window.Vitrium.inputAuto());
    check('auto input: the calibration is remembered for this input', ia.cal && Number.isFinite(ia.cal.noiseDb) && Number.isFinite(ia.cal.peakDb) && ia.cal.micDb === 0, JSON.stringify(ia.cal));
    // noise appears on the input (-50 dB rms); playing with pauses lets the follower hear it
    await fakeCtl({ noiseDb: -50 });
    for (let i = 0; i < 7; i++) { await fakeCtl({ silent: true }); await sleep(1000); await fakeCtl({ silent: false }); await sleep(1000); }
    await page.evaluate(() => window.Vitrium.inputAutoTick());
    const fol = await page.evaluate(() => ({ a: window.Vitrium.inputAuto(), gate: window.Vitrium.getState().gate, g: window.Vitrium.getState().input.gain, st: document.querySelector('#status').textContent }));
    const nz = fol.a.cal && fol.a.cal.noiseDb;
    check('auto input: the follower hears the new noise and lifts the gate above it', nz > -50 && nz < -40 && fol.gate.thresh > nz + fol.g && /noise changed/.test(fol.st),
      `noise ${nz && nz.toFixed(1)} dB, input ${fol.g} dB, gate ${fol.gate.thresh} dB • ${fol.st}`);
    // another preset: its own (lower) gate is lifted above the noise too
    const pre = await page.evaluate(() => { const V = window.Vitrium, i = V.FACTORY.findIndex((p) => (p.p.gate || {}).on && p.p.gate.thresh <= -64); V.selectPreset('f:' + i); return { name: V.FACTORY[i].name, own: V.FACTORY[i].p.gate.thresh, now: V.getState().gate.thresh }; });
    check('auto input: a preset with a lower gate gets it lifted above the noise', pre.now > pre.own && pre.now === fol.gate.thresh, `${pre.name}: ${pre.own} → ${pre.now} dB`);
    // another program raises the Windows level: Vitrium sets it back
    await fakeCtl({ micDb: 10 });
    await page.waitForFunction(() => /Another program changed/.test(document.querySelector('#status').textContent), null, { timeout: 8000 }).catch(() => {});
    const name = await page.evaluate(() => document.querySelector('#inSel').selectedOptions[0].textContent);
    const lvl = await page.evaluate((n) => fetch('/api/miclevel?name=' + encodeURIComponent(n)).then((r) => r.json()), name);
    const gst = await page.evaluate(() => document.querySelector('#status').textContent);
    check('auto input: a Windows level changed by another program is set back', lvl.ok && Math.abs(lvl.db) < 0.6 && /Another program changed/.test(gst), `level ${lvl.db} dB • ${gst}`);
    // never set up on this input: the playing itself sets the input and the gate
    await page.evaluate(() => { window.Vitrium.getState().io.inCal = null; });
    await page.evaluate(() => window.Vitrium.inputAutoTick());
    const first = await page.evaluate(() => ({ a: window.Vitrium.inputAuto(), g: window.Vitrium.getState().input.gain, st: document.querySelector('#status').textContent }));
    check('auto input: without a calibration the playing sets the input by itself', first.a.cal && first.a.cal.auto === true && /set the input from your playing/.test(first.st), `input ${first.g} dB • ${first.st}`);
    await fakeCtl({ noiseDb: null, micDb: 0 });
  }

  // ---- updates: nothing happens by itself; the button asks (the test engine answers instead of GitHub)
  {
    const quiet = await page.evaluate(() => document.querySelector('#updMsg').hidden && document.querySelector('#updGetRow').hidden);
    await openSettings();
    const ver = await page.evaluate(() => document.querySelector('#verTxt').textContent);
    const ask = async () => { await page.click('#updBtn'); await page.waitForFunction(() => !/Checking/.test(document.querySelector('#updMsg').textContent), null, { timeout: 5000 }).catch(() => {}); return page.evaluate(() => ({ msg: document.querySelector('#updMsg').textContent, get: !document.querySelector('#updGetRow').hidden })); };
    await fakeCtl({ latest: { tag: 'v9.9.9', url: 'https://github.com/Mopouss/vitrium/releases/tag/v9.9.9', notes: 'Less noise.\nBetter tone match.' } });
    const newer = await ask();
    await fakeCtl({ latest: { tag: 'v' + ver, url: 'https://github.com/Mopouss/vitrium/releases/latest' } });
    const same = await ask();
    await fakeCtl({ latest: null });
    const none = await ask();
    await closeSettings();
    check('updates: nothing is checked until the button is clicked', quiet && /^\d+\.\d+\.\d+$/.test(ver), `version ${ver}`);
    check('updates: a newer release shows its version and a download button', /new version 9\.9\.9 is available \(you have /.test(newer.msg) && /Less noise/.test(newer.msg) && newer.get, newer.msg);
    check('updates: the same version says it is the latest', /You have the latest version/.test(same.msg) && !same.get, same.msg);
    check('updates: nothing published yet is said plainly', /No version has been published yet/.test(none.msg) && !none.get, none.msg);
  }

  // ---- the sound card disappears (sleep / unplugged) and comes back: the sound resumes by itself
  await fakeCtl({ down: 4000 });
  await page.waitForFunction(() => !window.Vitrium.isRunning() && document.querySelector('#status').classList.contains('err'), null, { timeout: 8000 }).catch(() => {});
  const waiting = await page.evaluate(() => ({ st: document.querySelector('#status').textContent, btn: document.querySelector('#powerBtn').textContent }));
  check('lost sound card: the page waits and the button stays on', /waiting for it to come back/.test(waiting.st) && waiting.btn === 'Power off', `${waiting.btn} • ${waiting.st}`);
  await page.waitForFunction(() => window.Vitrium.isRunning(), null, { timeout: 12000 }).catch(() => {});
  await sleep(1500);
  const back = await page.evaluate(() => ({ run: window.Vitrium.isRunning(), st: window.Vitrium.liveStats() }));
  check('…and the sound comes back by itself', back.run && back.st && back.st.outPk > 0.01, back.st ? 'out peak ' + back.st.outPk.toFixed(3) : 'not running');

  if (outDir) { const fs = await import('fs'); fs.mkdirSync(outDir, { recursive: true }); await page.screenshot({ path: path.join(outDir, 'gitamp_live.png'), fullPage: true }); }
  await page.click('#powerBtn');
  await page.waitForFunction(() => !window.Vitrium.isRunning(), null, { timeout: 5000 });
  check('Power off stops the stream', true);
  // ---- pure digital silence from the input (e.g. ASIO4ALL with the guitar input switched off) is reported
  await fakeCtl({ silent: true });
  await page.click('#powerBtn');
  await page.waitForFunction(() => /pure silence/.test(document.querySelector('#status').textContent), null, { timeout: 8000 }).catch(() => {});
  const warn = await page.evaluate(() => document.querySelector('#status').textContent);
  check('pure silence from the input is reported', /pure silence/.test(warn), warn);
  await fakeCtl({ silent: false });
  await page.click('#powerBtn');
  await page.waitForFunction(() => !window.Vitrium.isRunning(), null, { timeout: 5000 });
  // ---- a device plugged in while nothing plays shows up without restarting
  await fakeCtl({ extra: true });
  await page.waitForFunction(() => [...document.querySelectorAll('#inSel option')].some((o) => o.textContent === 'Test USB'), null, { timeout: 6000 }).catch(() => {});
  const devOpts = await page.evaluate(() => [...document.querySelectorAll('#inSel option')].map((o) => o.textContent));
  check('a newly plugged device appears without restarting', devOpts.includes('Test USB'), devOpts.join(', '));
  await fakeCtl({ extra: false });
  await openSettings();
  await page.click('#langSw button[data-l="sk"]');
  await page.waitForFunction(() => window.Vitrium && window.Vitrium.lang() === 'sk' && window.Vitrium.liveConnected(), null, { timeout: 10000 });
  const sk = await page.evaluate(() => ({ power: document.querySelector('#powerBtn').textContent, pedals: [...document.querySelectorAll('.pedal .ptitle')].map((e) => e.textContent),
    help: [...document.querySelectorAll('details.help li')].map((e) => e.textContent).join(' | '), status: document.querySelector('#status').textContent }));
  const clippedSk = await labelsClipped();
  check('Slovak UI: every knob label and title fits (in every mode)', clippedSk.length === 0, clippedSk.join(', '));
  check('SK button switches everything to Slovak (and is remembered)', sk.power === 'Zapnúť' && sk.pedals.includes('Kompresor') && /Zapojenie:/.test(sk.help) && /Pomocník/.test(sk.help) && /pripravený/.test(sk.status), `${sk.power} • ${sk.status}`);
  await openSettings();
  await page.click('#langSw button[data-l="en"]');
  await page.waitForFunction(() => window.Vitrium && window.Vitrium.lang() === 'en', null, { timeout: 10000 });
  check('no errors in the page', errors.length === 0, errors.join(' | '));
} catch (e) {
  check('test run', false, e.message);
} finally {
  await browser.close();
  eng.kill();
}
console.log(fails ? `${fails} live page check(s) FAILED` : 'all live page checks passed');
process.exit(fails ? 1 : 0);
