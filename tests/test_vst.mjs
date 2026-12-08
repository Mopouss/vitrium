// The VST3 plugin (vst/, built with vst/build.cmd) end to end: a small host (vst/build/bin/Release/vitrium_testhost.exe)
// loads Vitrium.vst3 like a DAW and plays a guitar through it while the engine runs (test mode, own bridge name).
// What comes back = Vitrium's chain on the same guitar; Bypass and "no Vitrium running" pass the guitar through dry;
// offline rendering (export) with big blocks at 44.1 kHz; two instances at once.
// Then the app: Settings installs the plugin (into a test folder here) and counts the DAW tracks that use it.
// Run: node tests/test_vst.mjs [screenshot dir]
import fs from 'fs';
import os from 'os';
import path from 'path';
import { execFile } from 'child_process';
import { fileURLToPath, pathToFileURL } from 'url';
import { createRequire } from 'module';
import { startEngine } from '../live/engine.mjs';
import { LiveChain, extractWorkletSource } from '../live/dsp_host.mjs';
const here = path.dirname(fileURLToPath(import.meta.url)), root = path.join(here, '..');
const require = createRequire(import.meta.url);
let fails = 0;
const ok = (c, msg, info) => { console.log((c ? 'OK  ' : 'FAIL') + ' ' + msg + (info !== undefined ? '  (' + info + ')' : '')); if (!c) fails++; };

const host = path.join(root, 'vst', 'build', 'bin', 'Release', 'vitrium_testhost.exe');
const plug = path.join(root, 'vst', 'build', 'VST3', 'Release', 'Vitrium.vst3');
if (!fs.existsSync(host) || !fs.existsSync(plug)) { console.log('SKIP: build the plugin first (vst/build.cmd)'); process.exit(0); }

const { chromium } = require('playwright'); // the default preset's sound settings, as the page sends them (amp alone, no cab IR)
const browser = await chromium.launch(), pg = await browser.newPage();
await pg.goto(pathToFileURL(path.join(root, 'Vitrium.html')).href);
await pg.waitForFunction(() => !!window.Vitrium);
const params0 = await pg.evaluate(() => window.Vitrium.workletParams());
await browser.close();
const params = { ...params0, cab: { ...params0.cab, mode: 'off' } };

const name = 'Local\\VitriumBridgeV' + process.pid;
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'vitrium-vst-'));
const port = 19800 + Math.floor(Math.random() * 400);
const eng = await startEngine({ port, fake: true, recordDir: tmp, log: () => {}, bridgeName: name });
await fetch(`http://127.0.0.1:${port}/api/params`, { method: 'POST', headers: { 'X-Vitrium': '1' }, body: JSON.stringify(params) });
const src = extractWorkletSource(fs.readFileSync(path.join(root, 'Vitrium.html'), 'utf8'));

const guitar = (rate, secs) => { // interleaved stereo: a plucked low E and a G on top, the same in both channels
  const n = Math.round(rate * secs), x = new Float32Array(2 * n);
  for (let i = 0; i < n; i++) { const t = i / rate, e = Math.exp(-(t % 1) * 3); const v = 0.3 * e * (Math.sin(2 * Math.PI * 82.4 * t) + 0.5 * Math.sin(2 * Math.PI * 196 * t)); x[2 * i] = v; x[2 * i + 1] = v; }
  return x;
};
const run = (rate, block, x, { bridge = name, bypass = 0, offline = 0, tag = 'a', wait = 800 } = {}) => new Promise((res) => {
  const fi = path.join(tmp, `in_${tag}.f32`), fo = path.join(tmp, `out_${tag}.f32`);
  fs.writeFileSync(fi, Buffer.from(x.buffer));
  execFile(host, [plug, String(rate), String(block), fi, fo, String(wait), String(bypass), String(offline)], { env: { ...process.env, VITRIUM_BRIDGE: bridge }, timeout: 60000 }, (err, out) => {
    const m = /linked=(\d) blocks=(\d+) avgUs=([\d.]+) maxUs=([\d.]+)/.exec(out || '');
    const y = fs.existsSync(fo) ? new Float32Array(fs.readFileSync(fo).buffer.slice(0)) : new Float32Array(0);
    res({ err: err ? err.message : null, linked: m ? +m[1] : -1, avg: m ? +m[3] : 0, max: m ? +m[4] : 0, y, out });
  });
});
const ref = (rate, block, x) => {
  const ch = new LiveChain(src, rate), y = new Float32Array(x.length), n = x.length / 2;
  ch.setParams(params);
  for (let at = 0; at < n; at += block) { const m = Math.min(block, n - at), o = new Float32Array(2 * m); ch.process(x.subarray(2 * at, 2 * (at + m)), 2, o, 2, m); y.set(o, 2 * at); }
  return y;
};
const diff = (a, b) => { let d = 0, pk = 0, at = -1; if (a.length !== b.length) return { d: Infinity, pk: 0, at }; for (let i = 0; i < a.length; i++) { const e = Math.abs(a[i] - b[i]); if (e > d) { d = e; at = i >> 1; } pk = Math.max(pk, Math.abs(b[i])); } return { d, pk, at }; };

try {
  const x = guitar(48000, 2);
  const a = await run(48000, 256, x);
  const da = diff(a.y, ref(48000, 256, x));
  ok(!a.err && a.linked === 1, 'the DAW loads Vitrium.vst3 and it connects to Vitrium', a.err || a.out.trim());
  ok(da.pk > 0.01 && da.d <= 1e-6 * Math.max(1, da.pk), 'what comes out = Vitrium\'s chain on the same guitar', `max diff ${da.d.toExponential(1)}, peak ${da.pk.toFixed(3)}`);
  ok(a.avg < 2000 && a.max < 5333, 'each block of 256 (5.3 ms) is done well in time, no added latency', `avg ${(a.avg / 1000).toFixed(2)} ms, worst ${(a.max / 1000).toFixed(2)} ms`);

  const b = await run(48000, 256, x, { bypass: 1, tag: 'b' });
  ok(!b.err && diff(b.y, x).d === 0, 'Bypass passes the guitar through untouched');

  const c = await run(48000, 256, x, { bridge: name + 'Nobody', tag: 'c' });
  ok(!c.err && c.linked === 0 && diff(c.y, x).d === 0, 'without Vitrium running: the guitar passes dry and the plugin says "not connected"', c.out.trim());

  const x2 = guitar(44100, 2);
  const d = await run(44100, 4096, x2, { offline: 1, tag: 'd' });
  const dd = diff(d.y, ref(44100, 4096, x2));
  ok(!d.err && d.linked === 1 && dd.pk > 0.01 && dd.d <= 1e-6 * Math.max(1, dd.pk), 'offline export at 44.1 kHz in blocks of 4096: the same sound', `max diff ${dd.d.toExponential(1)}`);

  const [e1, e2] = await Promise.all([run(48000, 128, x, { tag: 'e1' }), run(48000, 512, x, { tag: 'e2' })]);
  const de1 = diff(e1.y, ref(48000, 128, x)), de2 = diff(e2.y, ref(48000, 512, x));
  ok(e1.linked === 1 && e2.linked === 1 && de1.d <= 1e-6 && de2.d <= 1e-6, 'two instances at once (blocks 128 and 512): each gets its own chain', `${de1.d.toExponential(1)} at frame ${de1.at} / ${de2.d.toExponential(1)} at frame ${de2.at}; ${e1.out.trim()} / ${e2.out.trim()}`);
} catch (e) { ok(false, 'no errors', e.stack); }
eng.close();

// ---------- the app: Settings -> VST3 plugin installs it for this user and shows how many DAW tracks use it ----------
{
  const { _electron } = require('playwright');
  const appDir = path.join(root, 'app'), ud = fs.mkdtempSync(path.join(os.tmpdir(), 'vitrium-test-ud-')), vdir = path.join(tmp, 'VST3');
  const app = await _electron.launch({ executablePath: require(path.join(appDir, 'node_modules', 'electron')), args: [appDir, '--fake-audio', '--user-data-dir=' + ud], env: { ...process.env, VITRIUM_VST_DIR: vdir } });
  const errs = [];
  try {
    let win = null;
    for (let i = 0; i < 200 && !win; i++) { win = app.windows().find((x) => /\?live/.test(x.url())); if (!win) await new Promise((r) => setTimeout(r, 100)); }
    win.on('pageerror', (e) => errs.push(String(e)));
    await win.waitForFunction(() => window.Vitrium && window.Vitrium.liveConnected(), null, { timeout: 20000 });
    await new Promise((r) => setTimeout(r, 700));
    if (await win.evaluate(() => document.querySelector('#settings').hidden)) await win.click('#setBtn');
    await win.waitForFunction(() => !document.querySelector('#vstSec').hidden, null, { timeout: 5000 }).catch(() => {});
    const s0 = await win.evaluate(() => ({ vis: !document.querySelector('#vstSec').hidden, st: document.querySelector('#vstState').textContent, btn: document.querySelector('#vstBtn').textContent }));
    ok(s0.vis && s0.st && s0.btn, 'app Settings: a VST3 plugin section with its state and an Install button', JSON.stringify(s0));
    await win.evaluate(() => document.querySelector('#vstSec').scrollIntoView());
    await win.click('#vstBtn');
    await win.waitForFunction(() => !document.querySelector('#vstMsg').hidden && document.querySelector('#vstMsg').textContent, null, { timeout: 5000 });
    const dll = path.join(vdir, 'Vitrium.vst3', 'Contents', 'x86_64-win', 'Vitrium.vst3');
    const same = fs.existsSync(dll) && fs.readFileSync(dll).equals(fs.readFileSync(path.join(plug, 'Contents', 'x86_64-win', 'Vitrium.vst3')));
    const s1 = await win.evaluate(() => ({ msg: document.querySelector('#vstMsg').textContent, err: document.querySelector('#vstMsg').classList.contains('err') }));
    ok(same && !s1.err, 'Install copies the plugin into the user\'s VST3 folder (no admin rights)', s1.msg);
    // a DAW track with the plugin while the app runs: Settings counts it
    const x = guitar(48000, 4), pr = run(48000, 256, x, { bridge: 'Local\\VitriumBridge1Test', tag: 'app', wait: 5000 }); // the plugin stays loaded 5 s: Settings looks every 2 s
    await win.waitForFunction(() => /\d/.test(document.querySelector('#vstState').textContent), null, { timeout: 8000 }).catch(() => {});
    const s2 = await win.evaluate(() => document.querySelector('#vstState').textContent);
    const r = await pr;
    ok(r.linked === 1 && diff(r.y, x).d > 0.01 && /1/.test(s2), 'a DAW plays through the app; Settings shows it', `${s2}; ${r.out.trim()}; changed by ${diff(r.y, x).d.toFixed(2)}`);
    if (process.argv[2]) await win.screenshot({ path: path.join(process.argv[2], 'vst_settings.png') });
    ok(!errs.length, 'app: no page errors', errs.join(' | '));
  } catch (e) { ok(false, 'app: no errors', e.stack); }
  await app.close().catch(() => {});
  fs.rmSync(ud, { recursive: true, force: true });
}
fs.rmSync(tmp, { recursive: true, force: true });
console.log(fails ? `${fails} VST3 check(s) failed` : 'ALL OK');
process.exit(fails ? 1 : 0);
