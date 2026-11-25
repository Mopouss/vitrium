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

const eng = spawn(process.execPath, [path.resolve(here, '..', 'live', 'engine.mjs'), '--fake-audio', '--no-open', '--port', '0'], { stdio: ['ignore', 'pipe', 'pipe'] });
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
try {
  await page.goto(url);
  await page.waitForFunction(() => window.Vitrium && window.Vitrium.liveConnected(), null, { timeout: 10000 });
  const en = await page.evaluate(() => ({ lang: window.Vitrium.lang(), power: document.querySelector('#powerBtn').textContent, title: document.title,
    pedals: [...document.querySelectorAll('.pedal .ptitle')].map((e) => e.textContent), status: document.querySelector('#status').textContent }));
  check('English UI by default (system language en-US)', en.lang === 'en' && en.power === 'POWER ON' && en.pedals.includes('COMPRESSOR') && /^Vitrium – guitar amp/.test(en.title) && /is ready/.test(en.status), `${en.power} • ${en.pedals.join(', ')} • ${en.status}`);
  const ui = await page.evaluate(() => ({
    live: window.Vitrium.isLive(), api: document.querySelector('#apiWrap').offsetParent !== null, buf: document.querySelector('#bufWrap').offsetParent !== null,
    apis: [...document.querySelectorAll('#apiSel option')].map((o) => o.value), devs: document.querySelector('#inSel').options.length, tag: !!document.querySelector('.livetag'),
  }));
  check('page opens in LIVE mode with driver + buffer choice', ui.live && ui.api && ui.buf && ui.apis.includes('fake') && ui.devs > 0 && ui.tag, JSON.stringify(ui));

  await page.evaluate(() => window.Vitrium.selectPreset('f:' + window.Vitrium.FACTORY.findIndex((p) => p.name.startsWith('Megadeth'))));
  await page.click('#powerBtn');
  await page.waitForFunction(() => window.Vitrium.isRunning() && window.Vitrium.liveInfo(), null, { timeout: 10000 });
  await sleep(2500);
  const run = await page.evaluate(() => ({ info: window.Vitrium.liveInfo(), stats: window.Vitrium.liveStats(), irLoads: window.Vitrium.irLoads(), lat: document.querySelector('#latency').textContent, status: document.querySelector('#status').textContent }));
  check('POWER ON starts the engine stream', run.info && run.info.rate === 48000 && /Vitrium Live/.test(run.status), run.status);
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

  const before = await page.evaluate(() => window.Vitrium.irLoads());
  await page.click('.posbtns button:nth-child(4)'); // mic to the cone edge
  await sleep(600);
  check('moving the mic sends a new IR', (await page.evaluate(() => window.Vitrium.irLoads())) > before);

  await page.reload();
  await page.waitForFunction(() => window.Vitrium && window.Vitrium.isRunning(), null, { timeout: 10000 });
  await sleep(1500);
  const st2 = await page.evaluate(() => window.Vitrium.liveStats());
  check('page reload re-attaches to the running engine', st2 && st2.outPk > 0.01);

  check('POST without the Vitrium header is refused', (await rawReq({ method: 'POST', path: '/api/stop', headers: { Origin: `http://127.0.0.1:${port}` } })) === 403);
  check('request with a foreign Host header is refused (DNS rebinding)', (await rawReq({ path: '/api/devices', headers: { Host: 'evil.example:80' } })) === 403);
  check('POST from a foreign Origin is refused', (await rawReq({ method: 'POST', path: '/api/stop', headers: { Origin: 'http://evil.example', 'X-Vitrium': '1' } })) === 403);

  if (outDir) { const fs = await import('fs'); fs.mkdirSync(outDir, { recursive: true }); await page.screenshot({ path: path.join(outDir, 'gitamp_live.png'), fullPage: true }); }
  await page.click('#powerBtn');
  await page.waitForFunction(() => !window.Vitrium.isRunning(), null, { timeout: 5000 });
  check('POWER OFF stops the stream', true);
  await page.click('#langSw button[data-l="sk"]');
  await page.waitForFunction(() => window.Vitrium && window.Vitrium.lang() === 'sk' && window.Vitrium.liveConnected(), null, { timeout: 10000 });
  const sk = await page.evaluate(() => ({ power: document.querySelector('#powerBtn').textContent, pedals: [...document.querySelectorAll('.pedal .ptitle')].map((e) => e.textContent),
    help: document.querySelector('details.help li').textContent, status: document.querySelector('#status').textContent }));
  check('SK button switches everything to Slovak (and is remembered)', sk.power === 'ZAPNÚŤ' && sk.pedals.includes('KOMPRESOR') && /^Zapojenie/.test(sk.help) && /pripravený/.test(sk.status), `${sk.power} • ${sk.status}`);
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
