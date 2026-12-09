// Backing band in the studio (src/studio_band.js + op 'band' in live/studio.mjs), in the desktop app (Electron, English):
// chord symbols, the suggested progressions, the notes fit the chords, the drums cover every bar with fills and an ending,
// the panel makes three ordinary tracks in one undo step, the export plays the band in every bar, no Slovak left.
// Run: node tests/test_band.mjs [screenshot dir]
import path from 'path';
import fs from 'fs';
import os from 'os';
import { createRequire } from 'module';
import { fileURLToPath } from 'url';
import { readWav } from '../live/studio.mjs';
const require = createRequire(import.meta.url);
const { _electron } = require('playwright');
const here = path.dirname(fileURLToPath(import.meta.url));
const outDir = process.argv[2] || path.resolve(here, 'out');
fs.mkdirSync(outDir, { recursive: true });
let fails = 0;
const ok = (cond, what, extra) => { console.log((cond ? 'ok   ' : 'FAIL ') + what + (extra !== undefined ? '  ' + JSON.stringify(extra) : '')); if (!cond) fails++; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const appDir = path.resolve(here, '..', 'app');
const ud = fs.mkdtempSync(path.join(os.tmpdir(), 'vitrium-band-ud-'));
fs.writeFileSync(path.join(ud, 'language.txt'), 'en');
const app = await _electron.launch({ executablePath: require(path.join(appDir, 'node_modules', 'electron')), args: [appDir, '--fake-audio', '--user-data-dir=' + ud] });
const errors = [];
let win = null;
const api = (body) => win.evaluate((b) => fetch('/api/studio', { method: 'POST', headers: { 'X-Vitrium': '1', 'Content-Type': 'application/json' }, body: JSON.stringify(b) }).then((r) => r.json()), body);
const proj = () => win.evaluate(() => VitriumStudio.S.st.proj);
try {
  for (let i = 0; i < 200 && !win; i++) { win = app.windows().find((x) => /\?live/.test(x.url())); if (!win) await sleep(100); }
  win.on('pageerror', (e) => errors.push(e.message));
  win.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await win.setViewportSize({ width: 1360, height: 900 }).catch(() => {});
  await win.waitForFunction(() => window.Vitrium && window.Vitrium.liveConnected(), null, { timeout: 20000 });
  await sleep(700);
  if (await win.evaluate(() => !document.querySelector('#settings').hidden)) { await win.click('#setClose'); await win.waitForFunction(() => document.querySelector('#settings').hidden); }
  await win.click('#views button[data-v="studio"]');
  await win.waitForFunction(() => !document.querySelector('#studio').hidden && VitriumStudio.S.st && VitriumStudio.S.st.proj, null, { timeout: 5000 });

  // ---- the generator itself ----
  const u = await win.evaluate(() => {
    const B = VitriumStudio.Band, pc = (c) => c && { root: c.root, ivs: c.ivs.join(), bass: c.bass };
    const chords = Object.fromEntries(['C', 'F#m7', 'Bbmaj7', 'Hm', 'E7/G#', 'Dsus4', 'G5', 'Ab°7', 'Cmaj', 'Xyz', 'Em7b5', 'A9'].map((s) => [s, pc(B.parseChord(s))]));
    const p1 = B.parse('| C . G . |', 4).map((b) => b.map((s) => [s.c && s.c.name, s.len]));
    const p2 = B.parse('| Am | % | N.C. |', 4).map((b) => b.map((s) => s.c && s.c.name));
    let err = ''; try { B.parse('Am Xyz', 4); } catch (e) { err = e.message; }
    return { chords, p1, p2, err, rock: B.suggest('A', true, 'rock'), blues: B.suggest('E', false, 'blues'), jazz: B.suggest('C', false, 'jazz') };
  });
  const c = u.chords;
  ok(c.C.ivs === '0,4,7' && c['F#m7'].root === 6 && c['F#m7'].ivs === '0,3,7,10' && c.Bbmaj7.root === 10 && c.Bbmaj7.ivs === '0,4,7,11' && c.Hm.root === 11 && c['E7/G#'].bass === 8 && c.Dsus4.ivs === '0,5,7'
    && c.G5.ivs === '0,7' && c['Ab°7'].ivs === '0,3,6,9' && c.Cmaj.ivs === '0,4,7' && c.Xyz === null && c.Em7b5.ivs === '0,3,6,10' && c.A9.ivs === '0,4,7,10,14', 'chord symbols (H = B, slash bass, sus, power, dim7, m7b5, 9)', c);
  ok(JSON.stringify(u.p1) === '[[["C",2],["G",2]]]' && JSON.stringify(u.p2) === '[["Am"],["Am"],[null]]' && /Xyz/.test(u.err), 'bars: "C . G .", "%", "N.C.", unknown chord', u);
  ok(u.rock === 'Am F C G' && u.blues.split(' ').length === 12 && u.blues.startsWith('E7 E7 E7 E7 A7 A7 E7 E7 B7 A7 E7 B7') && u.jazz === 'Dm7 G7 Cmaj7 A7', 'suggested progressions', u);
  // every style: notes fit their chords, the bass starts each chord on its bass note, the drums cover the song
  const m = await win.evaluate(() => {
    const B = VitriumStudio.Band, res = {};
    for (const style of ['rock', 'metal', 'punk', 'pop', 'funk', 'disco', 'blues', 'reggae', 'hiphop', 'jazz', 'ballad']) for (const beats of [4, 3]) {
      const chords = '| Am F | C G/B | Dm7 % | E7 |', bpm = 100, bar = 60 / bpm * beats;
      const r = B.make({ chords, style, beats, bpm, repeats: 2, start: 2, parts: { drums: true, bass: true, keys: true } });
      const prog = B.parse(chords, beats), segs = [];
      for (let rep = 0; rep < 2; rep++) prog.forEach((b, i) => b.forEach((s) => segs.push({ at: (rep * prog.length + i) * beats + s.at, len: s.len, c: s.c })));
      segs.push({ at: 8 * beats, len: beats, c: prog[0][0].c }); // the ending: the first chord
      const segAt = (t) => segs.find((s) => t >= s.at - 1e-6 && t < s.at + s.len - 1e-6);
      let wrong = 0, notes = 0, bassMiss = 0;
      const [dr, bs, ks] = r.tracks;
      for (const [tk, isBass] of [[bs, true], [ks, false]]) for (const k of tk.clips) for (const [b, , n] of k.notes) {
        notes++;
        const t = (k.start - 2) / (60 / bpm) + b, s = segAt(t);
        if (!s || !s.c) { wrong++; continue; }
        const pcs = s.c.ivs.map((x) => (s.c.root + x) % 12).concat([s.c.bass, (s.c.root + 9) % 12, (s.c.root + 10) % 12, (s.c.root + 11) % 12]);
        if (isBass) { if (!pcs.includes(n % 12) && !segs.some((x) => x.c && (x.c.bass === (n + 1) % 12 || x.c.bass === (n + 11) % 12))) wrong++; }
        else if (!s.c.ivs.map((x) => (s.c.root + x) % 12).includes(n % 12)) wrong++;
      }
      for (const s of segs) { // each chord: the bass plays its bass note right when it starts
        const hit = bs.clips.some((k) => k.notes.some(([b, , n]) => Math.abs((k.start - 2) / (60 / bpm) + b - s.at) < 0.2 && n % 12 === s.c.bass /* a change on the offbeat is swung in the swing styles */));
        if (!hit) bassMiss++;
      }
      const dEnd = Math.max(...dr.clips.map((k) => k.start + k.len)), dStart = Math.min(...dr.clips.map((k) => k.start));
      const contiguous = dr.clips.every((k, i) => !i || Math.abs(dr.clips[i - 1].start + dr.clips[i - 1].len - k.start) < 1e-6);
      res[style + beats] = { wrong, notes, bassMiss, bars: r.bars, drums: Math.abs(dStart - 2) < 1e-6 && Math.abs(dEnd - (2 + 9 * bar)) < 1e-6 && contiguous, sec: Math.abs(r.seconds - 9 * bar) < 1e-6,
        inst: ks.inst, kit: dr.kit, steps: dr.clips.every((k) => k.pat.steps <= 64) };
    }
    return res;
  });
  const bad = Object.entries(m).filter(([, v]) => v.wrong || v.bassMiss || !v.drums || !v.sec || !v.steps || v.bars !== 9 || v.notes < 20);
  ok(bad.length === 0, 'all 11 styles in 4/4 and 3/4: keys only play chord tones, the bass starts every chord on its bass note, drums cover every bar', bad.length ? Object.fromEntries(bad) : Object.keys(m).length);

  // ---- the panel: Library → Backing band ----
  await win.click('#stDock .st-dtabs button[data-d="lib"]'); await sleep(300);
  await win.click('.dk-subtabs button:nth-child(3)'); await sleep(300);
  ok(await win.isVisible('.dk-band-chords'), 'Library → Backing band shows the panel');
  await win.fill('.dk-band-chords', 'Am Xyz');
  ok(/Unknown chord: Xyz/.test(await win.textContent('.dk-band-msg')), 'a chord it does not know is named at once', await win.textContent('.dk-band-msg'));
  await win.fill('.dk-band-chords', '| Am | F | C | G E7 |');
  const repIn = win.locator('.dk-band-rep input'); await repIn.fill('2'); await repIn.dispatchEvent('change');
  ok(/Bars of chords: 4\. In all, with the ending: 9 bars/.test(await win.textContent('.dk-band-msg')), 'the panel counts the bars', await win.textContent('.dk-band-msg'));
  const sel = win.locator('.dk-band .dk-sel select').first(); await sel.selectOption('funk');
  await win.click('.dk-band-go');
  await win.waitForFunction(() => VitriumStudio.S.st.proj.tracks.length === 4, null, { timeout: 5000 });
  await sleep(300);
  let p = await proj();
  const [, d, b, k] = p.tracks;
  const bpm = p.bpm, bar = 60 / bpm * p.beats;
  ok(d.kind === 'drums' && d.kit === 'funk' && b.kind === 'keys' && b.inst === 'synbass' && k.kind === 'keys' && k.inst === 'epiano' && /Band/.test(d.name + b.name + k.name), 'three ordinary tracks: drums (funk kit), synth bass, e-piano', p.tracks.map((t) => `${t.name}:${t.kind}:${t.inst || t.kit || ''}`));
  const clipsOf = (t) => p.clips.filter((x) => x.track === t.id);
  const end = Math.max(...p.clips.map((x) => x.start + x.len));
  ok(clipsOf(d).length >= 3 && clipsOf(b).length === 2 && clipsOf(k).length === 2 && Math.abs(end - 9 * bar) < 1e-3, 'clips: drum phrases, one bass and keys clip per pass, 9 bars from the playhead', { end, bar });
  ok(/band is ready/i.test(await win.textContent('#stMsg')), 'the status says what was made', await win.textContent('#stMsg'));
  await win.screenshot({ path: path.join(outDir, 'band_app.png') });
  await win.locator('#stDock').scrollIntoViewIfNeeded();
  const fitsDock = await win.evaluate(() => { const d = document.querySelector('#stDBody').getBoundingClientRect(), g = document.querySelector('.dk-band-go').getBoundingClientRect(); return g.bottom <= d.bottom + 0.5 && g.right <= d.right + 0.5; });
  ok(fitsDock, 'the Create button is in view inside the panel');
  await win.locator('#stDock').screenshot({ path: path.join(outDir, 'band_panel.png') });
  // the Slovak check on the English studio with the band panel and the new tracks
  const sk = await win.evaluate(() => {
    const rx = /[áäčďéíĺľňóôŕšťúýžÁÄČĎÉÍĹĽŇÓÔŔŠŤÚÝŽ]/, out = [];
    const w = document.createTreeWalker(document.querySelector('#studio'), NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT);
    for (let n = w.currentNode; n; n = w.nextNode()) {
      if (n.nodeType === Node.TEXT_NODE) { if (rx.test(n.nodeValue)) out.push(n.nodeValue.trim()); continue; }
      for (const a of ['title', 'aria-label', 'placeholder']) { const v = n.getAttribute(a); if (v && rx.test(v)) out.push(v); }
    }
    return out;
  });
  ok(sk.length === 0, 'no Slovak in the English studio with the band', sk);

  // one undo step takes the whole band away, redo brings it back
  await api({ op: 'undo' });
  p = await proj();
  ok(p.tracks.length === 1 && p.clips.length === 0, 'undo: the band is gone in one step');
  await api({ op: 'redo' });
  p = await proj();
  ok(p.tracks.length === 4, 'redo: the band is back');

  // the export: the band sounds in every bar, the low end has the bass
  const ex = await api({ op: 'export', fmt: 'wav' });
  const w = readWav(ex.exported.file), n = w.d.length / 2, rate = w.rate, barN = Math.round(bar * rate);
  const rms = [];
  for (let i = 0; i < 9; i++) { let e = 0; for (let j = i * barN; j < (i + 1) * barN && j < n; j++) e += w.d[2 * j] ** 2; rms.push(Math.sqrt(e / barN)); }
  // bass: a one-pole low-pass at ~120 Hz keeps most of its energy
  let lo = 0, all = 0, y = 0; const a = 1 - Math.exp(-2 * Math.PI * 120 / rate);
  for (let j = 0; j < Math.min(n, 8 * barN); j++) { const x = w.d[2 * j]; y += a * (x - y); lo += y * y; all += x * x; }
  ok(n >= 9 * barN - 2 && rms.every((v) => v > 0.01), 'the export plays the band in all 9 bars', rms.map((v) => v.toFixed(3)));
  ok(lo / all > 0.08, 'there is a bass line in the low end', (lo / all).toFixed(3));
  await win.click('#stDock .st-dtabs button[data-d="lib"]').catch(() => {});
  ok(errors.length === 0, 'no page errors', errors.slice(0, 5));
} catch (err) { ok(false, 'no errors', err.stack); }
await app.close();
try { fs.rmSync(ud, { recursive: true, force: true }); } catch (e) { /* ignore */ }
console.log(fails ? `${fails} band check(s) failed` : 'ALL OK');
process.exit(fails ? 1 : 0);
