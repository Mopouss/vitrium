// Chords in the practice player (src/chords.js): how well chordAnalyze finds the chords of synthesized songs (clean,
// detuned, in another key, with a distorted guitar on top – there only the roots are expected, it is an estimate),
// then the player in Vitrium.html (Chromium) and in the app (Electron): the chord button, the names follow the key knob.
// Run: node tests/test_chords.mjs [screenshot dir]
import { createRequire } from 'module';
import path from 'path';
import fs from 'fs';
import os from 'os';
import { fileURLToPath, pathToFileURL } from 'url';
const require = createRequire(import.meta.url);
const { chromium, _electron } = require('playwright');
const here = path.dirname(fileURLToPath(import.meta.url));
const shots = process.argv[2] || path.join(here, 'out');
fs.mkdirSync(shots, { recursive: true });
let fails = 0;
const ok = (cond, what, extra) => { console.log((cond ? 'ok   ' : 'FAIL ') + what + (extra !== undefined ? '  ' + JSON.stringify(extra) : '')); if (!cond) fails++; };
const { chordAnalyze, chName } = new Function(fs.readFileSync(path.join(here, '..', 'src', 'chords.js'), 'utf8') + ';return { chordAnalyze, chName };')();

// a song: piano chords struck on every beat, a bass, kick and hi-hat; optional a distorted guitar with power chords
const PROG = [[9, 1], [5, 0], [0, 0], [7, 0], [2, 1], [4, 0], [9, 1], [0, 0]]; // Am F C G Dm E Am C, two bars each
function song({ rate = 48000, bpm = 100, cents = 0, shift = 0, dense = false, lead = 0, prog = PROG } = {}) {
  const PROG = prog;
  const beat = 60 / bpm, seg = 8 * beat, total = lead + PROG.length * seg * 2, n = Math.round(total * rate), x = new Float32Array(n);
  let seed = 1; const rnd = () => ((seed = seed * 16807 % 2147483647) / 2147483647 - 0.5);
  const f = (m) => 440 * Math.pow(2, (m - 69 + cents / 100) / 12);
  for (let s = 0; s < PROG.length * 2; s++) {
    const r = (PROG[s % PROG.length][0] + shift) % 12, mi = PROG[s % PROG.length][1], t0 = lead + s * seg;
    const tones = [48 + r, 48 + r + (mi ? 3 : 4), 48 + r + 7, 60 + r];
    for (let b = 0; b < 8; b++) {
      const st = Math.round((t0 + b * beat) * rate), len = Math.round(beat * rate);
      for (const m of tones) { const fr = f(m); for (let i = 0; i < len && st + i < n; i++) { const t = i / rate; let v = 0; for (let h = 1; h <= 6; h++) v += Math.sin(2 * Math.PI * fr * h * t) / h / h * (h === 1 ? 1 : 0.8); x[st + i] += 0.05 * Math.exp(-t * 3) * v; } }
      const fb = f(36 + r); for (let i = 0; i < len && st + i < n; i++) { const t = i / rate; x[st + i] += 0.12 * Math.exp(-t * 2) * (Math.sin(2 * Math.PI * fb * t) + 0.3 * Math.sin(4 * Math.PI * fb * t)); }
      for (let i = 0; i < 0.05 * rate && st + i < n; i++) x[st + i] += 0.05 * rnd() * Math.exp(-i / rate * 60);
      if (b % 2 === 0) for (let i = 0; i < 0.15 * rate && st + i < n; i++) { const t = i / rate; x[st + i] += 0.3 * Math.sin(2 * Math.PI * (50 + 80 * Math.exp(-t * 30)) * t) * Math.exp(-t * 20); }
      if (dense) { const g1 = f(40 + r), g2 = f(47 + r); for (let i = 0; i < len && st + i < n; i++) { const t = i / rate; x[st + i] += 0.06 * Math.tanh(4 * (Math.sin(2 * Math.PI * g1 * t) + Math.sin(2 * Math.PI * g2 * t))); } }
    }
  }
  return { x, rate, total, seg, lead, prog };
}
function score(sg, res, shift = 0) {
  const PROG = sg.prog;
  let full = 0, root = 0, all = 0;
  for (let t = sg.lead + 0.5; t < sg.total; t += 0.1) {
    const s = Math.floor((t - sg.lead) / sg.seg) % PROG.length, r = (PROG[s][0] + shift) % 12, mi = !!PROG[s][1];
    const g = res.segs.find((q) => t >= q.t0 && t < q.t1); all++;
    if (g && g.root === r) { root++; if (g.minor === mi) full++; }
  }
  // where a chord changes: the found change within 0.3 s
  const changes = res.segs.slice(1).map((q) => q.t0), want = []; for (let s = 1; s < PROG.length * 2; s++) want.push(sg.lead + s * sg.seg);
  const near = want.filter((w) => changes.some((c) => Math.abs(c - w) < 0.3)).length / want.length;
  return { full: +(full / all).toFixed(3), root: +(root / all).toFixed(3), near: +near.toFixed(2) };
}

// ---- the analysis ----
let sg = song(), t0 = Date.now(), res = chordAnalyze(sg.x, sg.rate), ms = Date.now() - t0, sc = score(sg, res);
ok(sc.full > 0.95 && sc.near > 0.9 && res.key.root === 9 && res.key.minor && Math.abs(res.tuning) <= 3, 'clean song: the chords, where they change, the key A minor, in tune', { ...sc, key: chName(res.key.root, res.key.minor), tuning: res.tuning, ms, seconds: sg.total.toFixed(0) });
ok(ms < sg.total * 1000 * 0.05, 'fast: under 5 % of the song length', ms);
sg = song({ cents: 35, rate: 44100 }); res = chordAnalyze(sg.x, sg.rate); sc = score(sg, res);
ok(sc.full > 0.95 && Math.abs(res.tuning - 35) <= 6, 'detuned by 35 cents (44.1 kHz): the tuning is found, the chords still right', { ...sc, tuning: res.tuning });
sg = song({ shift: 3 }); res = chordAnalyze(sg.x, sg.rate); sc = score(sg, res, 3);
ok(sc.full > 0.95 && res.key.root === 0 && res.key.minor, 'three semitones up: C minor and its chords', { ...sc, key: chName(res.key.root, res.key.minor) });
sg = song({ prog: [[0, 0], [7, 0], [9, 1], [5, 0], [0, 0], [2, 1], [7, 0], [0, 0]] }); res = chordAnalyze(sg.x, sg.rate); sc = score(sg, res);
ok(sc.full > 0.95 && res.key.root === 0 && !res.key.minor, 'a song in major (C G Am F C Dm G C): the key C major, not A minor', { ...sc, key: chName(res.key.root, res.key.minor) });
sg = song({ lead: 3 }); res = chordAnalyze(sg.x, sg.rate);
ok(res.segs[0].root === -1 && res.segs[0].t1 > 2 && res.segs[0].t1 < 3.6 && score(sg, res).full > 0.95, 'silence at the start: no chord (N.C.) until the music comes', res.segs.slice(0, 2));
sg = song({ dense: true }); res = chordAnalyze(sg.x, sg.rate); sc = score(sg, res);
ok(sc.root > 0.9, 'with a loud distorted guitar on top: the roots are still right (major / minor may not be – an estimate, as the button says)', sc);

// ---- the player page (Chromium) ----
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'vitrium-chords-'));
const wavFile = path.join(tmp, 'Practice song.wav');
{ // 16-bit stereo WAV of the clean song at 44.1 kHz
  const s = song({ rate: 44100 }), n = s.x.length, b = Buffer.alloc(44 + n * 4);
  b.write('RIFF', 0); b.writeUInt32LE(36 + n * 4, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(2, 22);
  b.writeUInt32LE(44100, 24); b.writeUInt32LE(44100 * 4, 28); b.writeUInt16LE(4, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 4, 40);
  for (let i = 0; i < n; i++) { const v = Math.max(-32767, Math.min(32767, Math.round(s.x[i] * 20000))); b.writeInt16LE(v, 44 + 4 * i); b.writeInt16LE(v, 46 + 4 * i); }
  fs.writeFileSync(wavFile, b);
}
const checkPlayer = async (pg, where) => {
  await pg.setInputFiles('#plFile', wavFile);
  await pg.waitForFunction(() => { const p = window.Vitrium.player(); return p.len > 0 && p.ch; }, null, { timeout: 20000 });
  const w0 = await pg.evaluate(() => Math.round(document.querySelector('.pl-wave').getBoundingClientRect().width));
  if (!(await pg.evaluate(() => window.Vitrium.player().chOn))) await pg.click('#plChords');
  const w1 = await pg.evaluate(() => Math.round(document.querySelector('.pl-wave').getBoundingClientRect().width));
  const at = async (sec) => { await pg.evaluate((s) => window.Vitrium.playerSeek(s), sec); await pg.waitForTimeout(150); return pg.evaluate(() => [document.querySelector('#plChNow').textContent, document.querySelector('#plChNext').textContent]); };
  const seg = 8 * 0.6;
  const a = await at(1), b = await at(seg + 1), c = await at(4 * seg + 1);
  ok(a[0] === 'Am' && a[1] === '→ F' && b[0] === 'F' && c[0] === 'Dm' && w0 === w1, where + ': the chord now and the next one as the song plays; the waveform keeps its width', { a, b, c, w0, w1 });
  await pg.click('[data-pl="pitch"][data-d="1"]'); await pg.click('[data-pl="pitch"][data-d="1"]');
  const d = await at(1);
  ok(d[0] === 'Bm' && d[1] === '→ G', where + ': two semitones up on the key knob: the names follow (Am → Bm)', d);
  await pg.click('[data-pl="pitch"][data-d="-1"]'); await pg.click('[data-pl="pitch"][data-d="-1"]');
  const title = await pg.getAttribute('#plChords', 'title');
  ok(/estimate/i.test(title) && /A minor/.test(title), where + ': the button says it is an estimate and names the key', title);
};
{
  const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
  const pg = await browser.newPage({ viewport: { width: 1360, height: 900 } });
  const errors = []; pg.on('pageerror', (e) => errors.push(String(e)));
  await pg.goto(pathToFileURL(path.join(here, '..', 'Vitrium.html')).href);
  await pg.waitForFunction(() => !!window.Vitrium);
  await pg.evaluate(() => { localStorage.clear(); localStorage.setItem('vitrium.lang', 'en'); }); await pg.reload(); await pg.waitForFunction(() => !!window.Vitrium);
  await pg.click('#playerBtn');
  ok((await pg.textContent('#plChNow')) === 'Chords' && await pg.evaluate(() => document.querySelector('#plChords').disabled), 'browser: before a song, the button says Chords and is off');
  await checkPlayer(pg, 'browser');
  await pg.screenshot({ path: path.join(shots, 'chords_page.png') });
  await pg.reload(); await pg.waitForFunction(() => !!window.Vitrium);
  ok(await pg.evaluate(() => window.Vitrium.player().chOn), 'browser: chords on is remembered');
  ok(errors.length === 0, 'browser: no page errors', errors.slice(0, 5));
  await browser.close();
}
// ---- the app (Electron): the song goes to the engine, the chords are found in the page ----
{
  const appDir = path.resolve(here, '..', 'app'), ud = fs.mkdtempSync(path.join(os.tmpdir(), 'vitrium-test-ud-'));
  fs.writeFileSync(path.join(ud, 'language.txt'), 'en');
  const app = await _electron.launch({ executablePath: require(path.join(appDir, 'node_modules', 'electron')), args: [appDir, '--fake-audio', '--user-data-dir=' + ud] });
  const aerr = [];
  try {
    let win = null;
    for (let i = 0; i < 200 && !win; i++) { win = app.windows().find((x) => /\?live/.test(x.url())); if (!win) await new Promise((r) => setTimeout(r, 100)); }
    win.on('pageerror', (e) => aerr.push(String(e)));
    await win.waitForFunction(() => window.Vitrium && window.Vitrium.liveConnected(), null, { timeout: 20000 });
    await new Promise((r) => setTimeout(r, 700));
    if (await win.evaluate(() => !document.querySelector('#settings').hidden)) { await win.click('#setClose'); await win.waitForFunction(() => document.querySelector('#settings').hidden); }
    await app.evaluate(({ BrowserWindow }) => { const b = BrowserWindow.getAllWindows().find((x) => /\?live/.test(x.webContents.getURL())); b.setContentSize(1400, 880); });
    await win.click('#playerBtn');
    await checkPlayer(win, 'app');
    await win.evaluate(() => window.Vitrium.playerSeek(6));
    await new Promise((r) => setTimeout(r, 300));
    await win.screenshot({ path: path.join(shots, 'chords_app.png') });
    const fits = await win.evaluate(() => { const d = document.querySelector('#player'); return [...d.children].filter((e) => e.offsetParent).every((e) => e.getBoundingClientRect().right <= d.getBoundingClientRect().right); });
    ok(fits, 'app: everything in the player bar fits');
    ok(aerr.length === 0, 'app: no page errors', aerr.slice(0, 5));
  } catch (err) { ok(false, 'app part', err.message); }
  await app.close();
  fs.rmSync(ud, { recursive: true, force: true });
}
fs.rmSync(tmp, { recursive: true, force: true });
console.log(fails ? `${fails} chord check(s) failed` : 'ALL OK');
process.exit(fails ? 1 : 0);
