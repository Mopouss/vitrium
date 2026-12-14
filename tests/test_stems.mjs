// Instruments of the player's song (live/demucs.mjs, live/stems.mjs, src/stems.js).
// Node: the streaming resampler = the one-shot one in any pieces; the cross-fade plan puts a song back together exactly;
// a file that is no model is refused. Electron with the fake sound card: the chip Nástroje on the waveform opens the
// card, without a model it asks for one, a wrong file is refused; with the real model (env VITRIUM_DEMUCS = path of
// htdemucs_6s .th, or the copy the app keeps in %LOCALAPPDATA%\Vitrium\models) the song is split, Bez gitary / Len
// gitara / Všetko set the engine's gains, all on = the original song; the split song is kept, Uložiť stopy writes each
// part + the mix as heard (FLAC, WAV) to Music\Vitrium\Nástroje\<song>; a new song lets the parts go, Zrušiť stops a
// split; the first song opened again comes back from the cache by itself, in seconds; the helper finds it.
// The model is research-only and never part of Vitrium, so without it those steps are skipped (said at the end).
// Run: node tests/test_stems.mjs [--shot=file.png]
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const errors = [], ok = (c, m, x) => { if (!c) errors.push(m + (x !== undefined ? ' ' + JSON.stringify(x) : '')); };
const D = await import(pathToFileURL(path.join(root, 'live', 'demucs.mjs')).href);

// ---- Node ----
{
  const x = new Float32Array(100000); for (let i = 0; i < x.length; i++) x[i] = Math.sin(i * 0.031) * 0.4 + Math.sin(i * 0.4) * 0.1;
  for (const [f, t] of [[48000, 44100], [44100, 48000], [96000, 44100]]) {
    const one = D.dmResample(x, f, t);
    ok(one.length === Math.round(x.length * t / f), `resample ${f} > ${t}: length`, one.length);
    for (const cs of [999, 32768]) {
      const s = new D.DmStream(f, t), parts = [];
      for (let p = 0; p < x.length; p += cs) parts.push(s.push(x.subarray(p, p + cs)));
      parts.push(s.end());
      const y = new Float32Array(parts.reduce((a, b) => a + b.length, 0)); let o = 0, mx = 0; for (const q of parts) { y.set(q, o); o += q.length; }
      for (let i = 0; i < one.length; i++) mx = Math.max(mx, Math.abs(y[i] - one[i]));
      ok(y.length === one.length && mx === 0, `resample ${f} > ${t} in pieces of ${cs} = in one go`, [y.length, one.length, mx]);
    }
  }
  // the cross-fade: a "network" that returns its input for every source gives the song back
  const seg = 4000, len = 23456, song = Float32Array.from({ length: len }, (_, i) => Math.sin(i * 0.01));
  const out = new Float32Array(len); let calls = 0;
  const fold = new D.DmFold(len, seg, 2, (a, b, acc) => { calls++; out.set(acc[2].subarray(0, b - a), a); });
  const plan = D.dmPlan(len, seg);
  ok(plan.length === Math.ceil(len / Math.floor(0.75 * seg)) && plan[0].start === 0 && plan[plan.length - 1].start < len, 'segment plan', plan.length);
  const order = plan.map((_, i) => i).reverse(); let fin = false; // arrive in any order
  for (const i of order) {
    const p = plan[i], y = new Float32Array(4 * seg);
    for (let c = 0; c < 4; c++) for (let j = 0; j < seg; j++) { const k = p.start + j; y[c * seg + j] = k >= 0 && k < len ? song[k] : 0; }
    fin = fold.add(i, y);
  }
  let mx = 0; for (let i = 0; i < len; i++) mx = Math.max(mx, Math.abs(out[i] - song[i]));
  ok(fin && calls === plan.length && mx < 1e-5, 'the segments fold back into the song', [fin, calls, mx]);
  let err = ''; try { D.dmRead(new Uint8Array(5000)); } catch (e) { err = e.message; }
  ok(err === 'notmodel', 'not a model file: refused', err);
}

// ---- the model, if this computer has it ----
const modelPath = [process.env.VITRIUM_DEMUCS, process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, 'Vitrium', 'models', 'demucs.th')].find((p) => p && fs.existsSync(p));

// ---- Electron ----
const { _electron } = require('playwright');
const appDir = path.join(root, 'app'), ud = fs.mkdtempSync(path.join(os.tmpdir(), 'vitrium-test-ud-'));
function wav(seconds, rate = 44100) { // a plucked "guitar" (left of centre) over a kick and hat
  const n = Math.round(seconds * rate), b = Buffer.alloc(44 + 4 * n);
  b.write('RIFF', 0); b.writeUInt32LE(36 + 4 * n, 4); b.write('WAVE', 8); b.write('fmt ', 12); b.writeUInt32LE(16, 16);
  b.writeUInt16LE(1, 20); b.writeUInt16LE(2, 22); b.writeUInt32LE(rate, 24); b.writeUInt32LE(4 * rate, 28); b.writeUInt16LE(4, 32); b.writeUInt16LE(16, 34);
  b.write('data', 36); b.writeUInt32LE(4 * n, 40);
  let seed = 1; const rnd = () => ((seed = (seed * 1103515245 + 12345) >>> 0) / 4294967296 - 0.5);
  const notes = [110, 146.8, 164.8, 220];
  for (let i = 0; i < n; i++) {
    const t = i / rate, beat = t * 2, bt = (beat % 1) / 2, nt = (t * 4) % 1, hz = notes[Math.floor(t * 4) % 4];
    let g = 0; for (let h = 1; h < 12; h++) g += Math.sin(2 * Math.PI * hz * h * t) / h * Math.exp(-nt * (2 + h));
    const kick = Math.sin(2 * Math.PI * (50 + 80 * Math.exp(-bt * 40)) * bt) * Math.exp(-bt * 12), hat = rnd() * Math.exp(-((t * 4) % 1) * 60);
    const l = 0.25 * g + 0.35 * kick + 0.15 * hat, r = 0.12 * g + 0.35 * kick + 0.15 * hat;
    b.writeInt16LE(Math.round(Math.max(-1, Math.min(1, l)) * 32767), 44 + 4 * i); b.writeInt16LE(Math.round(Math.max(-1, Math.min(1, r)) * 32767), 46 + 4 * i);
  }
  return b;
}
const app = await _electron.launch({ executablePath: require(path.join(appDir, 'node_modules', 'electron')), args: [appDir, '--fake-audio', '--user-data-dir=' + ud] });
let page = null;
for (let i = 0; i < 200 && !page; i++) { page = app.windows().find((x) => /\?live/.test(x.url())); if (!page) await new Promise((r) => setTimeout(r, 100)); }
const perr = []; page.on('pageerror', (e) => perr.push(String(e)));
const size = (w, h) => app.evaluate(({ BrowserWindow }, [w, h]) => { const b = BrowserWindow.getAllWindows().find((x) => /\?live/.test(x.webContents.getURL())); b.setContentSize(w, h); }, [w, h]);
await page.waitForFunction(() => window.Vitrium && window.Vitrium.liveConnected(), null, { timeout: 20000 });
await page.evaluate(() => localStorage.setItem('vitrium.lang', 'sk')); await page.reload();
await page.waitForFunction(() => window.Vitrium && window.Vitrium.liveConnected(), null, { timeout: 20000 });
await page.waitForTimeout(700);
if (await page.evaluate(() => !document.querySelector('#settings').hidden)) { await page.click('#setClose'); await page.waitForTimeout(300); }
await size(1500, 900); await page.waitForTimeout(300);
await page.click('#playerBtn'); await page.waitForTimeout(300);
ok(await page.evaluate(() => document.querySelector('#plStm').hidden), 'no song: no Nástroje chip');
const stems = () => page.evaluate(() => fetch('/api/stems/state').then((r) => r.json()));
ok((await stems()).model === null, 'a fresh profile has no model');
await page.setInputFiles('#plFile', { name: 'song.wav', mimeType: 'audio/wav', buffer: wav(9) });
await page.waitForFunction(() => window.Vitrium.player().len > 0, null, { timeout: 10000 });
await page.waitForTimeout(300);
const chip = await page.evaluate(() => { const c = document.querySelector('#plStm'), j = document.querySelector('#plJam').getBoundingClientRect(), r = c.getBoundingClientRect(); return { shown: !c.hidden, text: c.textContent, apart: r.right <= j.left + 1 }; });
ok(chip.shown && chip.text === 'Nástroje' && chip.apart, 'a song: the chip Nástroje sits left of Jam', chip);
await size(1100, 860); await page.waitForTimeout(400);
const narrow = await page.evaluate(() => { const c = document.querySelector('#plStm'), r = c.getBoundingClientRect(), w = document.querySelector('.pl-wave').getBoundingClientRect(); return { icon: c.classList.contains('icon'), inside: r.left >= w.left + 20 }; });
ok(narrow.icon && narrow.inside, 'a narrow waveform (1100 px): only the icon, room left to seek', narrow);
await size(1500, 900); await page.waitForTimeout(400);
await page.click('#plStm'); await page.waitForTimeout(300);
let card = await page.evaluate(() => { const p = document.querySelector('#stmPop'), r = p.getBoundingClientRect(), b = document.querySelector('#player').getBoundingClientRect(); return { shown: !p.hidden, above: r.bottom <= b.top + 1, inside: r.left >= 0 && r.right <= innerWidth, need: !document.querySelector('#stmNeed').hidden, main: !document.querySelector('#stmMain').hidden }; });
ok(card.shown && card.above && card.inside && card.need && !card.main, 'no model: the card asks for it', card);
await page.setInputFiles('#stmFile', { name: 'nic.th', mimeType: 'application/octet-stream', buffer: Buffer.alloc(4096, 7) });
await page.waitForFunction(() => !document.querySelector('#stmStatus').textContent.includes('Kontrolujem'), null, { timeout: 20000 });
await page.waitForTimeout(300);
card = await page.evaluate(() => ({ status: document.querySelector('#stmStatus').textContent, need: !document.querySelector('#stmNeed').hidden }));
ok(/nie je model Demucs/.test(card.status) && card.need, 'a wrong file: refused, still asks for the model', card);
let skipped = '';
if (!modelPath) skipped = 'no Demucs model on this computer (VITRIUM_DEMUCS): separation not tested';
else {
  await page.setInputFiles('#stmFile', modelPath);
  await page.waitForFunction(() => !document.querySelector('#stmMain').hidden && !document.querySelector('#stmStatus').textContent.includes('Kontrolujem'), null, { timeout: 60000 });
  let s = await stems();
  ok(s.model && s.model.sources.includes('guitar') && fs.existsSync(path.join(ud, 'models', 'demucs.th')), 'the model is checked and kept', s.model);
  ok(await page.evaluate(() => document.querySelector('#stmGrid button').disabled), 'not split yet: the instruments wait');
  const before = await page.evaluate(() => fetch('/api/player/state').then((r) => r.json()));
  await page.click('#stmGo');
  await page.waitForFunction(() => document.querySelector('#plStm').classList.contains('busy'), null, { timeout: 10000 });
  ok(/Zrušiť/.test(await page.textContent('#stmGo')), 'while it splits: Zrušiť');
  const t0 = Date.now();
  await page.waitForFunction(() => /Hotovo/.test(document.querySelector('#stmStatus').textContent), null, { timeout: 240000 });
  s = await stems();
  ok(!s.busy && s.ready === s.len && s.sources.length === 6 && !s.error, `split in ${((Date.now() - t0) / 1000).toFixed(1)} s`, s);
  ok(await page.evaluate(() => document.querySelector('#stmGo').hidden && !document.querySelector('#stmGrid button').disabled), 'done: the instruments can be muted, no Rozdeliť button');
  const names = await page.$$eval('#stmGrid button', (b) => b.map((x) => x.textContent));
  ok(names[0] === 'Gitara' && names.includes('Spev') && names.includes('Bicie'), 'guitar first, Slovak names', names);
  await page.click('#stmNoGtr'); await page.waitForTimeout(400);
  s = await stems();
  ok(s.gains[s.sources.indexOf('guitar')] === 0 && s.gains.filter((g) => g === 1).length === 5, 'Bez gitary: the engine mutes the guitar', s.gains);
  ok(await page.evaluate(() => document.querySelector('#plStm').classList.contains('on') && document.querySelector('#stmGrid button').getAttribute('aria-pressed') === 'false'), 'Bez gitary: chip lit, Gitara crossed out');
  await page.click('#stmGtr'); await page.waitForTimeout(400);
  s = await stems();
  ok(s.gains.filter((g) => g === 0).length === 5 && s.gains[s.sources.indexOf('guitar')] === 1, 'Len gitara', s.gains);
  await page.click('#stmGrid button:nth-child(3)'); await page.waitForTimeout(400); // one more back on
  ok((await stems()).gains.filter((g) => g === 1).length === 2, 'a click brings one back');
  await page.click('#stmAll'); await page.waitForTimeout(400);
  ok((await stems()).gains.every((g) => g === 1) && !(await page.evaluate(() => document.querySelector('#plStm').classList.contains('on'))), 'Všetko: all on');
  const after = await page.evaluate(() => fetch('/api/player/state').then((r) => r.json()));
  ok(after.len === before.len, 'the song is as long as before', [before.len, after.len]);
  // kept for next time, then the parts as files
  await page.waitForFunction(() => /Nabudúce sa načíta hneď/.test(document.querySelector('#stmStatus').textContent), null, { timeout: 60000 });
  const songLen = (await stems()).len;
  const cdirs = fs.existsSync(path.join(ud, 'stems')) ? fs.readdirSync(path.join(ud, 'stems')) : [];
  ok(cdirs.length === 1 && fs.readdirSync(path.join(ud, 'stems', cdirs[0])).filter((f) => f.endsWith('.flac')).length === 6, 'the split song is kept (6 parts) for next time', cdirs);
  ok(await page.evaluate(() => !document.querySelector('#stmSave').hidden && document.querySelector('#stmFmt').value === 'flac'), 'done: Uložiť stopy, FLAC first');
  await page.click('#stmNoGtr'); await page.waitForTimeout(300);
  const saved = async () => { await page.waitForFunction(() => !document.querySelector('#stmSaveGo').disabled, null, { timeout: 120000 }); return page.textContent('#stmStatus'); };
  await page.click('#stmSaveGo');
  ok(/Uložené do priečinka/.test(await saved()), 'Uložiť stopy: says where');
  const outDir = path.join(ud, 'Music', 'Nástroje', 'song'), list = (x) => (fs.existsSync(outDir) ? fs.readdirSync(outDir).filter((f) => f.endsWith(x)) : []);
  ok(list('.flac').length === 7 && list('.flac').includes('Gitara.flac') && list('.flac').includes('Mix – stlmené Gitara.flac'), 'each instrument + the mix without guitar as FLAC in Music\\Vitrium\\Nástroje\\song', list('.flac'));
  const { decodeFlac } = await import(pathToFileURL(path.join(root, 'live', 'flac_dec.mjs')).href);
  const g = list('.flac').includes('Gitara.flac') ? decodeFlac(new Uint8Array(fs.readFileSync(path.join(outDir, 'Gitara.flac')))) : { channels: [[]] };
  ok(g.channels.length === 2 && songLen > 0 && g.channels[0].length === songLen && g.bps === 16, 'a part file: stereo, 16 bit, as long as the song', [g.channels[0].length, songLen, g.bps]);
  await page.selectOption('#stmFmt', 'wav'); await page.click('#stmSaveGo'); await saved();
  const w = list('.wav').includes('Gitara.wav') ? fs.readFileSync(path.join(outDir, 'Gitara.wav')) : Buffer.alloc(44);
  ok(list('.wav').length === 7 && w.toString('latin1', 0, 4) === 'RIFF' && w.length === 44 + 4 * songLen, 'WAV too', list('.wav'));
  await page.click('#stmAll'); await page.waitForTimeout(300);
  const shot = process.argv.find((a) => a.startsWith('--shot='));
  if (shot) { await page.click('#stmNoGtr'); await page.waitForTimeout(300); await page.screenshot({ path: shot.slice(7) }); }
  await page.setInputFiles('#plFile', { name: 'song2.wav', mimeType: 'audio/wav', buffer: wav(3) });
  await page.waitForFunction(() => window.Vitrium.player().len < 200000, null, { timeout: 10000 });
  await page.waitForTimeout(500);
  s = await stems();
  ok(!s.song && !s.sources && s.model, 'a new song: the old parts are gone, the model stays', s);
  ok(await page.evaluate(() => !document.querySelector('#stmGo').hidden && document.querySelector('#stmGrid button').disabled && !document.querySelector('#plStm').classList.contains('on')), 'a new song: Rozdeliť skladbu again');
  // cancel: the song comes back as it was
  await page.click('#stmGo');
  await page.waitForFunction(() => document.querySelector('#plStm').classList.contains('busy'), null, { timeout: 10000 });
  await page.waitForTimeout(500);
  await page.click('#stmGo'); await page.waitForTimeout(800);
  s = await stems();
  ok(!s.busy && !s.song && /Rozdeliť/.test(await page.textContent('#stmGo')), 'Zrušiť stops it', s);
  // the first song again: it comes back from the cache by itself
  await page.setInputFiles('#plFile', { name: 'song.wav', mimeType: 'audio/wav', buffer: wav(9) });
  const t1 = Date.now();
  await page.waitForFunction(() => /Načítané z pamäte/.test(document.querySelector('#stmStatus').textContent), null, { timeout: 30000 });
  s = await stems();
  ok(s.fromCache && s.song && s.ready === s.len && s.sources.length === 6, `the same song again: from the cache by itself in ${((Date.now() - t1) / 1000).toFixed(1)} s`, s);
  await page.click('#stmNoGtr'); await page.waitForTimeout(400);
  s = await stems();
  ok(s.gains[s.sources.indexOf('guitar')] === 0 && await page.evaluate(() => document.querySelector('#plStm').classList.contains('on')), 'from the cache: Bez gitary works', s.gains);
}
await page.keyboard.press('Escape');
await page.evaluate(() => document.querySelector('#stmPop .tr-head button').focus()); await page.keyboard.press('Escape'); await page.waitForTimeout(100);
ok(await page.evaluate(() => document.querySelector('#stmPop').hidden), 'Esc closes the card');
await page.click('#helpBtn');
await page.fill('.hp-q', 'chcem hrať pesničku bez gitary'); await page.keyboard.press('Enter'); await page.waitForTimeout(300);
ok(await page.locator('.hp-msg.last .hp-card').first().getAttribute('data-id') === 'stems', 'helper: the instruments topic answers');
ok(!perr.length, 'page errors ' + perr.join(' | '));
await app.close();
if (errors.length) { console.log(errors.join('\n')); process.exit(1); }
console.log(skipped ? 'ALL OK (' + skipped + ')' : 'ALL OK');
