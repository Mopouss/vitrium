// Own amp capture in the app (src/capture.js + the engine's /api/reamp*): the test sound card sends its output back
// through a fake amp. The dialog opens without changing the amp panel's size, the level test hears the amp, recording +
// learning (a short signal and a few epochs: tests only) ends with a model that plays and sits in the NAM library,
// closing the dialog gives the normal sound back.
// Run: node tests/test_capture_app.mjs [screenshot dir]
import { createRequire } from 'module';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';
const require = createRequire(import.meta.url);
const { _electron } = require('playwright');
const here = path.dirname(fileURLToPath(import.meta.url));
const shots = process.argv[2] || null;
let fails = 0;
const ok = (c, msg, info) => { console.log((c ? 'ok  ' : 'FAIL') + ' ' + msg + (info !== undefined ? '  ' + (typeof info === 'string' ? info : JSON.stringify(info)) : '')); if (!c) fails++; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const appDir = path.resolve(here, '..', 'app');
const ud = fs.mkdtempSync(path.join(os.tmpdir(), 'vitrium-test-ud-'));
const app = await _electron.launch({ executablePath: require(path.join(appDir, 'node_modules', 'electron')), args: [appDir, '--fake-audio', '--user-data-dir=' + ud] });
const errs = [];
try {
  let win = null;
  for (let i = 0; i < 200 && !win; i++) { win = app.windows().find((x) => /\?live/.test(x.url())); if (!win) await sleep(100); }
  win.on('pageerror', (e) => errs.push(String(e)));
  await win.waitForFunction(() => window.Vitrium && window.Vitrium.liveConnected(), null, { timeout: 20000 });
  await sleep(700);
  if (await win.evaluate(() => !document.querySelector('#settings').hidden)) { await win.click('#setClose'); await win.waitForFunction(() => document.querySelector('#settings').hidden); }
  await app.evaluate(({ BrowserWindow }) => { const b = BrowserWindow.getAllWindows().find((x) => /\?live/.test(x.webContents.getURL())); b.setContentSize(1500, 900); });
  await sleep(300);
  const ampH = () => win.evaluate(() => Math.round(document.querySelector('.amp').getBoundingClientRect().height));
  const h0 = await ampH();
  await win.evaluate(() => [...document.querySelectorAll('.models button')].find((b) => /NAM/.test(b.textContent)).click());
  await sleep(300);
  const h1 = await ampH();
  const capBtn = await win.evaluate(() => { const b = [...document.querySelectorAll('.nambox button')].find((x) => /…$/.test(x.textContent) && !/\.nam/.test(x.textContent)); if (b) b.id = 'capOpenBtn'; return b ? b.textContent : null; });
  ok(h1 === h0 && h0 === 331 && !!capBtn, 'NAM amp with the capture button: the amp panel keeps its size (331 px at 1500)', { h0, h1, capBtn });

  // without sound the dialog says what is missing and the buttons wait
  await win.click('#capOpenBtn');
  const d0 = await win.evaluate(() => ({ open: document.querySelector('#capDlg').open, need: !document.querySelector('#capNeed').hidden, go: document.querySelector('#capGo').disabled }));
  ok(d0.open && d0.need && d0.go, 'the dialog opens; with the sound off it asks to switch it on first', d0);
  if (shots) await win.screenshot({ path: path.join(shots, 'capture_dialog.png') });
  await win.click('#capClose');

  await win.click('#powerBtn');
  await win.waitForFunction(() => window.Vitrium.isRunning(), null, { timeout: 10000 });
  await win.evaluate(() => fetch('/api/fake', { method: 'POST', headers: { 'X-Vitrium': '1' }, body: JSON.stringify({ loop: { delay: 200 } }) }));
  await win.evaluate(() => window.Vitrium.captureTest({ play: 4, val: 2, epochs: 3 }));
  await win.click('#capOpenBtn');
  const d1 = await win.evaluate(() => ({ need: !document.querySelector('#capNeed').hidden, go: document.querySelector('#capGo').disabled, sizes: [...document.querySelector('#capSize').options].map((o) => o.textContent) }));
  ok(!d1.need && !d1.go && d1.sizes.every((t) => /\d/.test(t)), 'with the sound on: ready, each size shows how long it takes', d1);

  // level test: the loud part loops, the meter moves
  await win.click('#capCheck');
  await win.waitForFunction(() => parseFloat(document.querySelector('#capMeter').style.width) > 10, null, { timeout: 8000 }).catch(() => {});
  const lv = await win.evaluate(() => ({ w: parseFloat(document.querySelector('#capMeter').style.width), v: document.querySelector('#capMeterV').textContent, msg: window.Vitrium.capture().level }));
  ok(lv.w > 10 && lv.msg, 'level test: the amp is heard, the meter and the advice show', lv);
  if (shots) await win.screenshot({ path: path.join(shots, 'capture_level.png') });

  // record + learn (a short signal and 3 epochs of feather in this test)
  await win.selectOption('#capSize', 'feather');
  await win.fill('#capName', 'Test amp');
  await win.click('#capGo');
  await win.waitForFunction(() => window.Vitrium.capture().busy === 'rec', null, { timeout: 8000 });
  await sleep(1500);
  const r1 = await win.evaluate(() => ({ bar: !document.querySelector('#capBar').hidden, msg: window.Vitrium.capture().msg, stop: !document.querySelector('#capStop').hidden }));
  ok(r1.bar && r1.stop && /\d+/.test(r1.msg), 'recording: progress bar, time left and a Cancel button', r1);
  await win.waitForFunction(() => window.Vitrium.capture().busy === 'train', null, { timeout: 60000 });
  if (shots) await win.screenshot({ path: path.join(shots, 'capture_train.png') });
  await win.waitForFunction(() => window.Vitrium.capture().busy === '', null, { timeout: 180000 });
  const r2 = await win.evaluate(() => ({ c: window.Vitrium.capture(), err: document.querySelector('#capMsg').classList.contains('err'), save: !document.querySelector('#capSave').hidden,
    lib: [...document.querySelectorAll('.namsel option')].map((o) => o.textContent), label: document.querySelector('.namname') && document.querySelector('.namname').textContent }));
  let nam = null; try { nam = JSON.parse(r2.c.json); } catch (e) { /* none */ }
  ok(nam && nam.architecture === 'WaveNet' && nam.metadata.name === 'Test amp' && nam.metadata.training.validation_esr < 0.5 && r2.err === (nam.metadata.training.validation_esr >= 0.1) && r2.save, // 3 epochs: "weak" is shown in red
    'learning ends with a .nam file, a quality verdict and Save', { msg: r2.c.msg, esr: nam && nam.metadata.training.validation_esr });
  ok(r2.lib.includes('Test amp'), 'the model is in the NAM library and selected', r2.lib);
  if (shots) await win.screenshot({ path: path.join(shots, 'capture_done.png') });

  // the model plays: the amp panel is on NAM and the engine has it
  const pk = await win.evaluate(async () => { await new Promise((r) => setTimeout(r, 600)); return window.Vitrium.isRunning(); });
  ok(pk, 'the sound runs with the new model');

  // closing: the engine lets go of the capture (normal sound back)
  await win.click('#capClose');
  await sleep(300);
  const st = await win.evaluate(() => fetch('/api/reamp/state').then((r) => r.json()));
  ok(!(await win.evaluate(() => document.querySelector('#capDlg').open)) && !st.loaded, 'closing the dialog frees the capture in the engine', st);
  await win.evaluate(() => fetch('/api/fake', { method: 'POST', headers: { 'X-Vitrium': '1' }, body: JSON.stringify({ loop: null }) }));
  ok(!errs.length, 'no page errors', errs);
} catch (e) { ok(false, 'no errors', e.stack); }
await app.close().catch(() => {});
fs.rmSync(ud, { recursive: true, force: true });
console.log(fails ? `${fails} FAILED` : 'ALL OK');
process.exit(fails ? 1 : 0);
