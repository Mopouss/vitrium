// Practice player on the page (src/player.js) in Chromium: the bar opens without moving the amp panel or wrapping the
// header, a song loads from a file, plays through the sound, slower without a change of key, key +12, an A-B loop
// marked by dragging on the waveform, stop, the end of the song, volume remembered, power off pauses it.
// Then the same in the app (Electron + the engine with the test sound card).
// Run: node tests/test_player_page.mjs [screenshot dir]
import { createRequire } from 'module';
import path from 'path';
import { fileURLToPath } from 'url';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const here = path.dirname(fileURLToPath(import.meta.url));
const htmlPath = path.resolve(here, '..', 'Vitrium.html');
const shots = process.argv[2] || null;
const browser = await chromium.launch({ args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--autoplay-policy=no-user-gesture-required'] });
const context = await browser.newContext({ viewport: { width: 1500, height: 900 } });
const page = await context.newPage();
const errors = [];
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
page.on('pageerror', (e) => errors.push(String(e)));
await page.goto('file://' + htmlPath);
await page.waitForFunction(() => !!window.Vitrium);
await page.evaluate(() => localStorage.removeItem('gitamp.player.v1'));
await page.reload();
await page.waitForFunction(() => !!window.Vitrium);

let fails = 0;
const ok = (cond, what, extra) => { console.log((cond ? 'ok   ' : 'FAIL ') + what + (extra !== undefined ? '  ' + JSON.stringify(extra) : '')); if (!cond) fails++; };
const P = () => page.evaluate(() => window.Vitrium.player());
const wait = (ms) => page.waitForTimeout(ms);
const sec = (p) => p.pos / p.rate;

// a 4 s stereo song: 220 Hz notes plucked twice a second, 16-bit WAV at 44.1 kHz
function wav(seconds, hz, rate = 44100) {
  const n = Math.round(seconds * rate), b = Buffer.alloc(44 + 4 * n);
  b.write('RIFF', 0); b.writeUInt32LE(36 + 4 * n, 4); b.write('WAVE', 8); b.write('fmt ', 12); b.writeUInt32LE(16, 16);
  b.writeUInt16LE(1, 20); b.writeUInt16LE(2, 22); b.writeUInt32LE(rate, 24); b.writeUInt32LE(4 * rate, 28); b.writeUInt16LE(4, 32); b.writeUInt16LE(16, 34);
  b.write('data', 36); b.writeUInt32LE(4 * n, 40);
  for (let i = 0; i < n; i++) { const t = i / rate, v = Math.round(0.3 * 32767 * (0.3 + 0.7 * Math.exp(-(t % 0.5) * 6)) * Math.sin(2 * Math.PI * hz * t)); b.writeInt16LE(v, 44 + 4 * i); b.writeInt16LE(v, 46 + 4 * i); }
  return b;
}
// the strongest frequency the player puts out (an analyser on its node), 100 Hz - 1 kHz
const peakHz = () => page.evaluate(async () => {
  const nd = window.Vitrium.playerNode(), an = nd.context.createAnalyser(); an.fftSize = 32768; nd.connect(an);
  await new Promise((r) => setTimeout(r, 900));
  const f = new Float32Array(an.frequencyBinCount); an.getFloatFrequencyData(f); nd.disconnect(an);
  const hz = nd.context.sampleRate / an.fftSize; let bi = 0;
  for (let i = Math.floor(100 / hz); i < 1000 / hz; i++) if (f[i] > f[bi] || !bi) bi = i;
  // parabolic interpolation between bins
  const a = f[bi - 1], b = f[bi], c = f[bi + 1], d = 0.5 * (a - c) / (a - 2 * b + c);
  return (bi + d) * hz;
});
const layout = () => page.evaluate(() => {
  const acts = [...document.querySelectorAll('header .actions > *')].filter((e) => e.offsetParent);
  return { amp: Math.round(document.querySelector('.amp').getBoundingClientRect().height), header: Math.round(document.querySelector('header').getBoundingClientRect().height),
    oneRow: new Set(acts.map((e) => Math.round(e.getBoundingClientRect().top))).size === 1 };
});

// 1) the bar opens at the bottom; nothing else moves or wraps
const before = await layout();
await page.click('#playerBtn');
const open = await page.evaluate(() => { const r = document.querySelector('#player').getBoundingClientRect(); return { vis: !document.querySelector('#player').hidden, bottom: Math.round(innerHeight - r.bottom), h: Math.round(r.height), cls: document.body.classList.contains('pl-open') }; });
ok(open.vis && open.cls && open.bottom >= 0 && open.bottom < 20, 'the bar opens along the bottom of the window', open);
const after = await layout();
ok(after.amp === before.amp && after.header === before.header, 'the amp panel and the header keep their size (1500 px)', { before, after });
ok(after.oneRow, 'the header buttons stay on one row (1500 px)');
await page.setViewportSize({ width: 1100, height: 800 });
const narrow = await layout();
const fit = await page.evaluate(() => { const d = document.querySelector('#player'); return [...d.children].filter((e) => e.offsetParent).every((e) => e.getBoundingClientRect().right <= d.getBoundingClientRect().right); });
ok(narrow.oneRow && fit, 'at 1100 px: header on one row, everything fits in the bar', narrow);
await page.setViewportSize({ width: 1500, height: 900 });
ok(await page.evaluate(() => document.querySelector('#plPlay').disabled && document.querySelector('#plName').classList.contains('hint')), 'no song: play is off, the bar says what to do');

// 2) a song from a file (the sound is still off)
await page.setInputFiles('#plFile', { name: 'backing.wav', mimeType: 'audio/wav', buffer: wav(4, 220) });
await page.waitForFunction(() => window.Vitrium.player().len > 0, null, { timeout: 10000 });
let p = await P();
ok(Math.abs(p.len / p.rate - 4) < 0.01 && await page.textContent('#plName') === 'backing.wav', 'the song loads: 4 s, its name on the waveform', { len: p.len, rate: p.rate });
await wait(100);
ok(await page.textContent('#plTime') === '0:00 / 0:04', 'time 0:00 / 0:04', await page.textContent('#plTime'));
await page.click('#plPlay');
p = await P();
ok(!p.play && await page.evaluate(() => document.querySelector('#plName').classList.contains('warn')), 'sound off: play says to switch the sound on first');

// 3) sound on, play: it moves at the right pace and sounds at 220 Hz
await page.click('#powerBtn');
await page.waitForFunction(() => window.Vitrium.isRunning(), null, { timeout: 15000 });
await wait(300);
await page.click('#plPlay');
const t0 = Date.now(); await wait(1200);
p = await P();
const el = (Date.now() - t0) / 1000;
ok(p.play && Math.abs(sec(p) - el) < 0.3, 'plays: the song moves with the clock', { song: sec(p).toFixed(2), clock: el.toFixed(2) });
let hz = await peakHz();
ok(Math.abs(hz - 220) < 2, 'it sounds: 220 Hz from the player', hz.toFixed(1));

// 4) key +12: 440 Hz; back to 0 with a double-click
for (let i = 0; i < 12; i++) await page.click('[data-pl="pitch"][data-d="1"]');
ok(await page.textContent('#plPitch') === '+12', 'key shows +12');
await page.evaluate(() => window.Vitrium.playerNode().port.postMessage({ type: 'ctl', c: { POS: 0, SEEK: 1e6 } })); // from the start, so the song does not run out
await wait(300);
hz = await peakHz();
ok(Math.abs(hz - 440) < 3, 'key +12: 440 Hz', hz.toFixed(1));
await page.dblclick('#plPitch');
ok(await page.textContent('#plPitch') === '0', 'double-click: key back to 0');

// 5) 60 %: the song moves at 0.6x, the key stays 220 Hz
await page.click('#plStop'); await page.click('#plPlay');
for (let i = 0; i < 8; i++) await page.click('[data-pl="speed"][data-d="-0.05"]');
ok(await page.textContent('#plSpeed') === '60 %', 'speed shows 60 %');
await wait(300);
let p0 = await P(); const t1 = Date.now(); await wait(1500); p = await P();
const rate = (p.pos - p0.pos) / p.rate / ((Date.now() - t1) / 1000);
ok(Math.abs(rate - 0.6) < 0.1, '60 %: 0.6 s of song per second', rate.toFixed(2));
hz = await peakHz();
ok(Math.abs(hz - 220) < 2, '60 %: the key stays (220 Hz)', hz.toFixed(1));
await page.dblclick('#plSpeed');
ok(await page.textContent('#plSpeed') === '100 %', 'double-click: speed back to 100 %');

// 6) drag on the waveform: an A-B loop from 1 s to 2 s; playback stays inside
const box = await page.locator('#plWave').boundingBox();
await page.mouse.move(box.x + box.width * 0.25, box.y + box.height / 2); await page.mouse.down();
await page.mouse.move(box.x + box.width * 0.4, box.y + box.height / 2, { steps: 4 });
await page.mouse.move(box.x + box.width * 0.5, box.y + box.height / 2, { steps: 4 }); await page.mouse.up();
p = await P();
ok(p.loop && Math.abs(p.a / p.rate - 1) < 0.05 && Math.abs(p.b / p.rate - 2) < 0.05, 'drag: loop on, A = 1 s, B = 2 s', { a: (p.a / p.rate).toFixed(2), b: (p.b / p.rate).toFixed(2) });
let lo = Infinity, hi = -Infinity;
for (let i = 0; i < 25; i++) { await wait(100); const q = await P(); if (i > 2) { lo = Math.min(lo, sec(q)); hi = Math.max(hi, sec(q)); } }
ok(lo >= 0.95 && hi <= 2.1 && hi - lo > 0.7, 'loop: 2.5 s of playing stays between A and B', { lo: lo.toFixed(2), hi: hi.toFixed(2) });
if (shots) await page.screenshot({ path: path.join(shots, 'player_loop.png'), clip: { x: 0, y: 900 - 90, width: 1500, height: 90 } });
await page.dblclick('#plWave');
p = await P();
ok(!p.loop && p.a === 0 && p.b === 0, 'double-click: no loop');

// 7) stop: paused at the start
await page.click('#plStop');
await wait(200); p = await P();
ok(!p.play && p.pos === 0, 'stop: paused at the start');

// 8) the end of the song: it stops by itself, back to the start, the button says Play again
await page.mouse.click(box.x + box.width * 0.93, box.y + box.height / 2);
await page.click('#plPlay');
await wait(1300); p = await P();
ok(!p.play && p.pos === 0 && await page.getAttribute('#plPlay', 'title') === await page.evaluate(() => window.Vitrium.tr('Hrať')), 'the end: stops by itself, back to the start', { play: p.play, pos: p.pos });

// 9) closing the bar pauses; power off pauses
await page.click('#plPlay'); await wait(200);
await page.click('#plClose');
p = await P();
ok(!p.play && await page.evaluate(() => document.querySelector('#player').hidden && !document.body.classList.contains('pl-open')), 'close: the bar goes, the song pauses');
await page.click('#playerBtn'); await page.click('#plPlay'); await wait(200);
await page.click('#powerBtn'); await wait(300);
p = await P();
ok(!p.play && !p.node, 'power off: the song pauses');
await page.click('#powerBtn');
await page.waitForFunction(() => window.Vitrium.isRunning(), null, { timeout: 15000 });
await wait(300);
await page.click('#plPlay'); await wait(800); p = await P();
ok(p.play && sec(p) > 0.3, 'power on again: the song is still there and plays', sec(p).toFixed(2));

// 10) volume: remembered after a reload; the MIDI action is there
await page.evaluate(() => { const v = document.querySelector('#plVol'); v.value = 50; v.dispatchEvent(new Event('input')); });
ok(JSON.parse(await page.evaluate(() => localStorage.getItem('gitamp.player.v1'))).vol === 0.5, 'volume saved');
ok((await page.evaluate(() => window.Vitrium.midiTargets())).includes('a:pplay'), 'MIDI action: player play / pause');
await page.reload(); await page.waitForFunction(() => !!window.Vitrium);
ok(await page.evaluate(() => document.querySelector('#plVol').value) === '50', 'volume 50 % after a reload');

ok(errors.length === 0, 'no page errors', errors.slice(0, 5));
await browser.close();

// ---------- the app (Electron, the engine with the test sound card): the song plays in the engine ----------
{
  const { _electron } = require('playwright');
  const fs = await import('fs'), os = await import('os');
  const appDir = path.resolve(here, '..', 'app');
  const ud = fs.mkdtempSync(path.join(os.tmpdir(), 'vitrium-test-ud-'));
  const app = await _electron.launch({ executablePath: require(path.join(appDir, 'node_modules', 'electron')), args: [appDir, '--fake-audio', '--user-data-dir=' + ud] });
  const aerr = [];
  try {
    let win = null;
    for (let i = 0; i < 200 && !win; i++) { win = app.windows().find((x) => /\?live/.test(x.url())); if (!win) await new Promise((r) => setTimeout(r, 100)); }
    win.on('pageerror', (e) => aerr.push(String(e)));
    await win.waitForFunction(() => window.Vitrium && window.Vitrium.liveConnected(), null, { timeout: 20000 });
    await new Promise((r) => setTimeout(r, 700));
    if (await win.evaluate(() => !document.querySelector('#settings').hidden)) { await win.click('#setClose'); await win.waitForFunction(() => document.querySelector('#settings').hidden); }
    const size = (w, h) => app.evaluate(({ BrowserWindow }, [w, h]) => { const b = BrowserWindow.getAllWindows().find((x) => /\?live/.test(x.webContents.getURL())); b.setContentSize(w, h); }, [w, h]);
    const lay = () => win.evaluate(() => {
      const acts = [...document.querySelectorAll('header .actions > *')].filter((e) => e.offsetParent), d = document.querySelector('#player');
      return { amp: Math.round(document.querySelector('.amp').getBoundingClientRect().height), header: Math.round(document.querySelector('header').getBoundingClientRect().height),
        oneRow: new Set(acts.map((e) => Math.round(e.getBoundingClientRect().top))).size === 1,
        fits: d.hidden || [...d.children].filter((e) => e.offsetParent).every((e) => e.getBoundingClientRect().right <= d.getBoundingClientRect().right) };
    });
    await size(1500, 900); await new Promise((r) => setTimeout(r, 300));
    const b0 = await lay();
    await win.click('#playerBtn'); await new Promise((r) => setTimeout(r, 200));
    const b1 = await lay();
    ok(b1.amp === b0.amp && b1.header === b0.header && b1.oneRow && b1.fits, 'app 1500 px: the bar opens, the amp panel and header keep their size', { b0, b1 });
    if (shots) await win.screenshot({ path: path.join(shots, 'player_app_1500.png') });
    await size(1100, 800); await new Promise((r) => setTimeout(r, 300));
    const b2 = await lay();
    ok(b2.oneRow && b2.fits, 'app 1100 px: header on one row, the bar fits', b2);
    if (shots) await win.screenshot({ path: path.join(shots, 'player_app_1100.png') });
    await size(1500, 900);
    await win.click('#powerBtn');
    await win.waitForFunction(() => window.Vitrium.isRunning(), null, { timeout: 10000 });
    await win.setInputFiles('#plFile', { name: 'backing.wav', mimeType: 'audio/wav', buffer: wav(4, 220) });
    await win.waitForFunction(() => window.Vitrium.player().len > 0, null, { timeout: 10000 });
    const S = () => win.evaluate(() => fetch('/api/player/state').then((r) => r.json()));
    let s = await S();
    ok(s.loaded && Math.abs(s.len / s.rate - 4) < 0.01, 'app: the engine holds the song', s);
    await win.click('#plPlay');
    const t0 = Date.now(); await new Promise((r) => setTimeout(r, 1200)); s = await S();
    const el = (Date.now() - t0) / 1000;
    ok(s.play === 1 && Math.abs(s.pos / s.rate - el) < 0.3, 'app: the engine plays it in time', { song: (s.pos / s.rate).toFixed(2), clock: el.toFixed(2) });
    const ap = await win.evaluate(() => window.Vitrium.player());
    ok(Math.abs(ap.now / ap.rate - s.pos / s.rate) < 0.3, 'app: the waveform playhead follows the engine', { page: (ap.now / ap.rate).toFixed(2), engine: (s.pos / s.rate).toFixed(2) });
    for (let i = 0; i < 8; i++) await win.click('[data-pl="speed"][data-d="-0.05"]');
    await new Promise((r) => setTimeout(r, 300));
    let s0 = await S(); const t1 = Date.now(); await new Promise((r) => setTimeout(r, 1500)); s = await S();
    let r60 = ((s.pos - s0.pos + (s.pos < s0.pos ? s.len : 0)) / s.rate) / ((Date.now() - t1) / 1000);
    ok(Math.abs(r60 - 0.6) < 0.1, 'app: 60 % in the engine', r60.toFixed(2));
    await win.dblclick('#plSpeed');
    const box = await win.locator('#plWave').boundingBox();
    await win.mouse.move(box.x + box.width * 0.25, box.y + box.height / 2); await win.mouse.down();
    await win.mouse.move(box.x + box.width * 0.5, box.y + box.height / 2, { steps: 6 }); await win.mouse.up();
    let lo = Infinity, hi = -Infinity;
    for (let i = 0; i < 20; i++) { await new Promise((r) => setTimeout(r, 120)); const q = await S(); if (i > 2) { lo = Math.min(lo, q.pos / q.rate); hi = Math.max(hi, q.pos / q.rate); } }
    ok(lo >= 0.95 && hi <= 2.1 && hi - lo > 0.6, 'app: the A-B loop holds in the engine', { lo: lo.toFixed(2), hi: hi.toFixed(2) });
    await win.dblclick('#plWave');
    await win.mouse.click(box.x + box.width * 0.93, box.y + box.height / 2);
    await new Promise((r) => setTimeout(r, 1500)); s = await S();
    const ap2 = await win.evaluate(() => window.Vitrium.player());
    ok(s.play === 0 && s.pos === 0 && !ap2.play, 'app: the end of the song stops it in the engine and on the page', { s, page: ap2.play });
    await win.click('#plPlay'); await new Promise((r) => setTimeout(r, 300));
    await win.click('#powerBtn'); await new Promise((r) => setTimeout(r, 400)); s = await S();
    ok(s.play === 0, 'app: power off pauses the song in the engine', s.play);
  } finally { await app.close(); }
  ok(aerr.length === 0, 'app: no page errors', aerr.slice(0, 5));
}
console.log(fails ? `${fails} player page check(s) failed` : 'ALL OK');
process.exit(fails ? 1 : 0);
