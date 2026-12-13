// Jam (src/jam.js): the loop maker on its own (every style, major and minor: length, level, seamless loop, chords that
// tile the loop and stay in the key, the same seed = the same loop, other seeds = other ideas, and the player's own chord
// finder hears the chords the Jam says it plays), then in Electron: the Jam chip opens the card above the bar, Hrať loads a
// looping song with its chords into the player and the engine plays it, the fretboard shows the matching scale, a key
// change re-makes it, Iný nápad / Prekvap ma, Stop, Do Štúdia fills the backing band, the helper finds it.
// Run: node tests/test_jam.mjs [--no-app] [--shot=file.png]
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const errors = [], ok = (c, m, x) => { if (!c) errors.push(m + (x !== undefined ? ' ' + JSON.stringify(x) : '')); };
const CH_NAMES = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];
const src = fs.readFileSync(path.join(root, 'src/jam.js'), 'utf8').split('// --- the Jam card ---')[0];
const J = new Function('CH_NAMES', src + '\nreturn { jamMake, JAM_STYLES, JAM_SCALES };')(CH_NAMES);
const { chordAnalyze } = new Function(fs.readFileSync(path.join(root, 'src/chords.js'), 'utf8') + ';return { chordAnalyze };')();
const fs48 = 48000, JAM_GTR_STYLES = ['rock', 'classic', 'metal', 'numetal', 'dsbm', 'shoegaze'];
let heard = 0, heardN = 0;
for (const style of Object.keys(J.JAM_STYLES)) for (const minor of [false, true]) {
  const key = style === 'metal' ? 4 : 9, bpm = 100;
  const t0 = performance.now(), r = J.jamMake({ style, key, minor, bpm, seed: 7, rate: fs48 }), ms = performance.now() - t0, N = r.L.length;
  const tag = `${style} ${minor ? 'minor' : 'major'}`;
  ok(Math.abs(N - r.bars * 4 * 60 / bpm * fs48) <= 1 && r.bars >= 8, `${tag}: ${r.bars} whole bars`, { N, bars: r.bars });
  let ss = 0, pk = 0, bad = 0; const d = [];
  for (let i = 0; i < N; i++) { const l = r.L[i], q = r.R[i]; if (!Number.isFinite(l) || !Number.isFinite(q)) bad++; ss += l * l + q * q; pk = Math.max(pk, Math.abs(l), Math.abs(q)); if (i) d.push(Math.abs(l - r.L[i - 1])); }
  const rms = 10 * Math.log10(ss / (2 * N));
  ok(!bad && pk <= 1 && rms > -21 && rms < -15, `${tag}: level ${rms.toFixed(1)} dB, peak ${pk.toFixed(2)}`);
  d.sort((a, b) => a - b);
  // the seam is like any bar line: the step from the loop's end to its start ~ the step into bar 2 (the same hits start there)
  const bs = Math.round(4 * 60 / bpm * fs48), seam = Math.abs(r.L[0] - r.L[N - 1]), bar2 = Math.abs(r.L[bs] - r.L[bs - 1]), p99 = d[Math.floor(d.length * 0.99)];
  ok(seam <= 2 * bar2 + p99, `${tag}: seamless loop (step at the seam ${seam.toFixed(4)}, into bar 2 ${bar2.toFixed(4)}, 99 % of steps ${p99.toFixed(4)})`);
  ok(ms < r.bars * 200, `${tag}: made in ${ms.toFixed(0)} ms (${r.bars} bars, synthesized; the app's recorded bank is faster)`);
  // the song's parts: intro, verse, chorus, ... tile the song on bar lines; the verse sits back, the chorus opens up
  const S = r.sections, barS = 4 * 60 / bpm;
  ok(S[0].a === 0 && Math.abs(S[S.length - 1].b - N / fs48) < 1e-6 && S.every((x, i) => (!i || Math.abs(x.a - S[i - 1].b) < 1e-9) && Math.abs(x.a / barS - Math.round(x.a / barS)) < 1e-9 && Math.abs((x.b - x.a) / barS - x.bars) < 1e-9),
    `${tag}: the parts tile the song on bar lines`, S.map((x) => x.id + x.bars));
  if (style !== 'drone') {
    ok(['intro', 'verse', 'chorus', 'outro'].every((id) => S.some((x) => x.id === id)), `${tag}: intro, verse, chorus and outro`, S.map((x) => x.id));
    const lev = (id) => { const x = S.find((q) => q.id === id), a = Math.round(x.a * fs48), b = Math.round(x.b * fs48); let q = 0; for (let i = a; i < b; i++) q += r.L[i] * r.L[i] + r.R[i] * r.R[i]; return 10 * Math.log10(q / (2 * (b - a))); };
    if (JAM_GTR_STYLES.includes(style)) ok(lev('chorus') > lev('verse') + 1, `${tag}: the chorus is louder than the verse (${lev('verse').toFixed(1)} → ${lev('chorus').toFixed(1)} dB)`);
  }
  const c = r.chords, len = N / fs48;
  ok(c[0].t0 === 0 && Math.abs(c[c.length - 1].t1 - len) < 1e-6 && c.every((x, i) => !i || Math.abs(x.t0 - c[i - 1].t1) < 1e-9), `${tag}: chords tile the loop`);
  const sc = J.JAM_SCALES[r.scale], keyNotes = new Set((minor ? [0, 2, 3, 5, 7, 8, 10] : [0, 2, 4, 5, 7, 9, 11]).map((s) => (key + s) % 12));
  // outside the key on purpose: metal's b2 (and nu metal's b5), classic rock's bVII and bIII in major (mixolydian), funk's dominants
  const extra = { metal: [1], numetal: [1, 6], classic: minor ? [] : [3, 10] }[style] || [];
  if (style !== 'blues') ok(c.every((x) => keyNotes.has(x.root) || extra.includes((x.root - key + 12) % 12) || (['metal', 'numetal'].includes(style) && !minor) || (style === 'funk')), `${tag}: chord roots in the key`, c.map((x) => x.name));
  ok(sc && sc.includes(0), `${tag}: scale ${r.scale}`);
  // the player's chord finder on the Jam (blues 7ths / power chords / one-chord drone are not its job)
  if (['rock', 'pop'].includes(style)) {
    const mono = new Float32Array(N); for (let i = 0; i < N; i++) mono[i] = (r.L[i] + r.R[i]) / 2;
    const a = chordAnalyze(mono, fs48);
    let hit = 0, tot = 0;
    for (let t = 0.25; t < len; t += 0.25) {
      const want = c.find((x) => x.t0 <= t && t < x.t1), got = a.segs.find((x) => x.t0 <= t && t < x.t1);
      if (!want || t - want.t0 < 0.3) continue; tot++;
      if (got && got.root === want.root && got.minor === want.minor) hit++;
    }
    heard += hit; heardN += tot;
    ok(hit / tot > 0.6, `${tag}: the chord finder hears the Jam's chords ${(100 * hit / tot).toFixed(0)} %`);
  }
}
for (let sd = 1; sd <= 6; sd++) {
  const bbm = J.jamMake({ style: 'rock', key: 10, minor: true, bpm: 100, seed: sd, rate: 8000 }), dM = J.jamMake({ style: 'pop', key: 2, minor: false, bpm: 100, seed: sd, rate: 8000 });
  ok(bbm.chords.every((c) => !c.name.includes('#')) && dM.chords.every((c) => !/^[A-G]b/.test(c.name)), 'names follow the key: flats in Bb minor, sharps in D major', [bbm.prog, dM.prog]);
}
// every seed of every style plays (a hit jittered before 0 once read the noise table at a negative index: NaN = silence)
const silent = [];
for (const style of Object.keys(J.JAM_STYLES)) for (let sd = 0; sd < 8; sd++) { const r = J.jamMake({ style, key: 4, minor: sd % 2 === 1, bpm: 120, seed: sd, rate: 8000 }); let pk = 0; for (const v of r.L) { if (!Number.isFinite(v)) { pk = -1; break; } pk = Math.max(pk, Math.abs(v)); } if (!(pk > 0.05)) silent.push(style + ':' + sd); }
ok(!silent.length, 'every seed 0-7 of every style makes sound', silent.slice(0, 12));
const same = J.jamMake({ style: 'rock', key: 2, minor: false, bpm: 110, seed: 42, rate: 22050 }), again = J.jamMake({ style: 'rock', key: 2, minor: false, bpm: 110, seed: 42, rate: 22050 });
ok(same.L.length === again.L.length && same.L.every((v, i) => v === again.L[i]), 'the same seed makes the same loop');
const ideas = new Set(); for (let s = 1; s <= 8; s++) ideas.add(J.jamMake({ style: 'rock', key: 2, minor: false, bpm: 110, seed: s * 977, rate: 8000 }).prog.join(' '));
ok(ideas.size >= 3, 'other seeds give other progressions', [...ideas]);
const drones = new Set(); for (let s = 1; s <= 10; s++) drones.add(J.jamMake({ style: 'drone', key: 0, minor: true, bpm: 70, seed: s * 31, rate: 8000 }).scale);
ok(drones.size >= 3, 'the drone suggests different modes', [...drones]);
console.log('maker:', errors.length ? 'FAIL' : 'OK', `(chord finder ${(100 * heard / Math.max(1, heardN)).toFixed(0)} % on rock + pop)`);

if (!process.argv.includes('--no-app')) {
  const require = createRequire(import.meta.url);
  const { _electron } = require('playwright');
  const appDir = path.join(root, 'app'), ud = fs.mkdtempSync(path.join(os.tmpdir(), 'vitrium-test-ud-'));
  const app = await _electron.launch({ executablePath: require(path.join(appDir, 'node_modules', 'electron')), args: [appDir, '--fake-audio', '--user-data-dir=' + ud] });
  let page = null;
  for (let i = 0; i < 200 && !page; i++) { page = app.windows().find((x) => /\?live/.test(x.url())); if (!page) await new Promise((r) => setTimeout(r, 100)); }
  const perr = []; page.on('pageerror', (e) => perr.push(String(e)));
  // wait for a condition by asking the page from here (the page's own timers and frames stall while the window is hidden,
  // e.g. when the screen is locked); resolves to the value, rejects after the timeout like waitForFunction
  const waitFor = async (fn, arg, { timeout = 30000 } = {}) => {
    const end = Date.now() + timeout;
    for (;;) { const v = await page.evaluate(fn, arg).catch(() => null); if (v) return v; if (Date.now() > end) throw new Error('timeout'); await new Promise((r) => setTimeout(r, 80)); }
  };
  await waitFor(() => window.Vitrium && window.Vitrium.liveConnected(), null, { timeout: 20000 });
  await page.evaluate(() => localStorage.setItem('vitrium.lang', 'sk')); await page.reload();
  await waitFor(() => window.Vitrium && window.Vitrium.liveConnected(), null, { timeout: 20000 });
  await page.waitForTimeout(700);
  // a fresh profile opens Settings once by itself (first-run setup), a moment after the engine reports: close them
  await waitFor(() => document.querySelector('#settings').classList.contains('open'), null, { timeout: 3000 }).catch(() => {});
  if (await page.evaluate(() => document.querySelector('#settings').classList.contains('open'))) { await page.click('#setClose'); await page.waitForTimeout(300); }
  await app.evaluate(({ BrowserWindow }) => { const b = BrowserWindow.getAllWindows().find((x) => /\?live/.test(x.webContents.getURL())); b.setContentSize(1500, 900); });
  // the sound is still off: the header's Jam button opens the player + the card, Hrať switches the sound on by itself
  ok(await page.evaluate(() => !window.Vitrium.isRunning()), 'app: starts with the sound off');
  await page.click('#jamBtn'); await page.waitForTimeout(300);
  ok(await page.evaluate(() => !document.querySelector('#player').hidden && document.querySelector('#jamBtn').getAttribute('aria-expanded') === 'true'), 'app: the header Jam button opens the player and the card');
  const pop = await page.evaluate(() => { const r = document.querySelector('#jamPop').getBoundingClientRect(), b = document.querySelector('#player').getBoundingClientRect(); return { shown: !document.querySelector('#jamPop').hidden, above: r.bottom <= b.top, inside: r.left >= 0 && r.right <= innerWidth && r.top >= 0 }; });
  ok(pop.shown && pop.above && pop.inside, 'app: the card opens above the bar', pop);
  await page.selectOption('#jamStyle', 'rock'); await page.selectOption('#jamKey', '9'); await page.selectOption('#jamMode', 'min');
  await page.click('#jamGo');
  const started = await waitFor(() => { const p = window.Vitrium.player(); return p.ch && p.ch.jam && p.play && p.loop; }, null, { timeout: 20000 }).then(() => true).catch((e) => { console.log('start wait:', String(e)); return false; });
  if (!started) { ok(false, 'app: Hrať plays the Jam', await page.evaluate(() => { const p = window.Vitrium.player(); return { st: document.querySelector('#jamStatus').textContent, ch: !!p.ch, play: p.play, loop: p.loop, run: window.Vitrium.isRunning(), set: document.querySelector('#settings').classList.contains('open') }; })); console.log(errors.join('\n')); process.exit(1); }
  ok(await page.evaluate(() => window.Vitrium.isRunning()), 'app: Hrať switched the sound on');
  await page.waitForTimeout(1200);
  const outLine = await page.evaluate(() => { const o = document.querySelector('#jamOut'); return o && !o.hidden ? o.textContent : ''; });
  ok(/^Zvuk ide do: .+/.test(outLine), 'app: the card says where the sound goes', outLine);
  // the Output meter shows the song: mute the amp, the meter still moves while the Jam plays
  await page.click('#muteBtn'); await page.waitForTimeout(900);
  const mw = await page.evaluate(() => parseFloat(document.querySelector('#mOut').style.width) || 0);
  await page.click('#muteBtn');
  ok(mw > 20, 'app: the Output meter shows the Jam (amp muted)', mw);
  const st = await page.evaluate(() => { const p = window.Vitrium.player(); return { name: p.name, segs: p.ch.segs.length, now: document.querySelector('#plChNow').textContent, go: document.querySelector('#jamGo').textContent, status: document.querySelector('#jamStatus').textContent, fb: !document.querySelector('#fbPanel').hidden, fbRoot: document.querySelector('#fbRoot').value, fbScale: document.querySelector('#fbScale').value, a: p.a, b: p.b, len: p.len }; });
  ok(/^Jam · Rock · A mol/.test(st.name) && st.segs >= 8 && st.a === 0 && st.b === st.len, 'app: a looping Jam song with its chords', st);
  ok(/^(Am|F|G|C|Dm|Em|E|D)/.test(st.now) && st.go === 'Stop' && /^(Akordy|Sloha): /.test(st.status), 'app: the current chord shows, the card says Stop and the chords', st);
  // the parts, live: Refrén jumps to the chorus on the next bar line and repeats it, Prechod plays the part's fill bar,
  // Celá pieseň loops the whole song again
  const parts = await page.evaluate(() => [...document.querySelectorAll('#jamParts button')].map((b) => ({ id: b.dataset.part, on: b.classList.contains('on'), shown: !b.hidden && !b.closest('[hidden]') })));
  ok(parts.length === 5 && parts.every((b) => b.shown) && parts.find((b) => b.id === 'all').on, 'app: the part buttons show, Celá pieseň is on', parts);
  // (the place comes from the engine: the page hears it only now and then, and not at all while the window is hidden)
  const where = async () => page.evaluate(async () => { const e = await fetch('/api/player/state').then((r) => r.json()), j = window.Vitrium.jam(), x = j.secs.find((q) => e.pos >= q.a && e.pos < q.b); return { pos: e.pos, a: e.a, b: e.b, loop: e.loop, bar: j.bar, sec: x || null }; });
  await page.click('#jamParts [data-part="chorus"]');
  const inCh = await waitFor(async () => { const e = await fetch('/api/player/state').then((r) => r.json()), j = window.Vitrium.jam(), x = j.secs.find((q) => q.id === 'chorus' && e.pos >= q.a && e.pos < q.b); return x && e.a === x.a && e.b === x.b && e.loop === 1 ? { pos: e.pos, a: x.a, b: x.b } : null; }, null, { timeout: 8000 }).catch(() => null);
  ok(inCh, 'app: Refrén plays the chorus and loops it', await where());
  ok(inCh && await page.evaluate(() => document.querySelector('#jamParts [data-part="chorus"]').classList.contains('on')), 'app: Refrén is lit');
  await waitFor(async () => { const e = await fetch('/api/player/state').then((r) => r.json()), j = window.Vitrium.jam(), x = j.secs.find((q) => q.id === 'chorus' && e.pos >= q.a && e.pos < q.b); return x && e.pos < x.b - 2 * j.bar; }, null, { timeout: 12000 }).catch(() => {});
  await page.click('#jamParts [data-part="fill"]');
  const fill = await waitFor(async () => { const e = await fetch('/api/player/state').then((r) => r.json()), j = window.Vitrium.jam(), x = j.secs.find((q) => q.id === 'chorus' && e.pos >= q.a && e.pos < q.b); return x && e.pos >= x.b - j.bar ? e.pos : null; }, null, { timeout: 6000 }).then(() => true).catch(() => false);
  ok(fill, 'app: Prechod jumps to the fill bar at the end of the part', await where());
  await page.click('#jamParts [data-part="all"]'); await page.waitForTimeout(300);
  const all = await page.evaluate(() => { const p = window.Vitrium.player(); return { a: p.a, b: p.b, len: p.len, part: window.Vitrium.jam().part }; });
  ok(all.a === 0 && all.b === all.len && all.part === 'all', 'app: Celá pieseň loops the whole song again', all);
  ok(st.fb && st.fbRoot === '9' && st.fbScale === 'pentm', 'app: the fretboard shows A minor pentatonic', st);
  const over = await page.evaluate(() => { const c = document.querySelector('#jamPop').getBoundingClientRect(), f = document.querySelector('#fbPanel').getBoundingClientRect(); return { card: Math.round(c.bottom), fb: Math.round(f.top), top: Math.round(c.top) }; });
  ok(over.card <= over.fb && over.top >= 0, 'app: the card moves above the fretboard', over);
  const eng = await page.evaluate(() => fetch('/api/player/state').then((r) => r.json()));
  ok(eng.loaded && eng.play === 1 && Math.abs(eng.len - st.len) < 2, 'app: the engine plays the Jam', eng);
  await page.selectOption('#jamKey', '4'); // E: made again, still playing
  await waitFor(() => /· E mol/.test(window.Vitrium.player().name) && window.Vitrium.player().play, null, { timeout: 10000 }).catch(() => {});
  const k2 = await page.evaluate(() => [window.Vitrium.player().name, document.querySelector('#fbRoot').value]);
  ok(/· E mol/.test(k2[0]) && k2[1] === '4', 'app: a key change makes it again in E', k2);
  const n0 = await page.evaluate(() => window.Vitrium.player().name);
  await page.click('#jamSurprise');
  // the loop is computed first (about a second for the richer styles), then it plays
  await waitFor((n) => { const p = window.Vitrium.player(); return p.name !== n && p.play; }, n0, { timeout: 10000 }).catch(() => {});
  const sp = await page.evaluate(() => { const p = window.Vitrium.player(); return { jam: p.ch && p.ch.jam, play: p.play, style: document.querySelector('#jamStyle').value }; });
  ok(sp.jam && sp.play, 'app: Prekvap ma plays a new Jam', sp);
  // the recorded instruments (src/jam_bank.js) decode in the app: every part there, the stream as long as the index says
  const jb = await page.evaluate(() => window.Vitrium.jamBank());
  ok(jb && jb.n > 140 && jb.len >= jb.kick[0] && jb.len > 200 * 44100, 'app: the recorded drums, bass and guitars are decoded', jb);
  const n1 = await page.evaluate(() => window.Vitrium.player().chId);
  await page.click('#jamIdea'); // a slow style from Prekvap ma (a 12-bar blues at 60 BPM = 48 s) takes a moment to make and load
  const idea = await waitFor((n) => { const p = window.Vitrium.player(); return p.chId !== n && p.play && p.ch.jam; }, n1, { timeout: 15000 }).then(() => true).catch(() => false);
  ok(idea, 'app: Iný nápad plays', await page.evaluate(() => { const p = window.Vitrium.player(); return { play: p.play, name: p.name }; }));
  const shot = process.argv.find((a) => a.startsWith('--shot='));
  if (shot) await page.screenshot({ path: shot.slice(7) });
  await page.click('#jamGo'); await page.waitForTimeout(300);
  ok(await page.evaluate(() => !window.Vitrium.player().play && document.querySelector('#jamGo').textContent === 'Hrať'), 'app: Stop stops, the button says Hrať');
  await page.selectOption('#jamKey', '7'); await page.selectOption('#jamMode', 'maj'); // quick changes while paused: made again once, stays paused
  await waitFor(() => /· G dur/.test(window.Vitrium.player().name), null, { timeout: 10000 }).catch(() => {});
  await page.waitForTimeout(400);
  const pz = await page.evaluate(() => ({ name: window.Vitrium.player().name, play: window.Vitrium.player().play }));
  ok(/· G dur/.test(pz.name) && !pz.play, 'app: changes while paused make it again in G major and keep it paused', pz);
  // Do Štúdia
  const canStudio = await page.evaluate(() => !document.querySelector('#jamStudio').hidden);
  ok(canStudio, 'app: Do Štúdia is offered');
  if (canStudio) {
    const prog = await page.evaluate(() => { const t = document.querySelector('#jamStatus').textContent, m = t.match(/^Sloha: (.+?) · refrén: (.+?) · /); return m ? m[1] + ' | ' + m[2] : t.replace(/^Akordy: /, '').split(' · ')[0]; });
    await page.click('#jamStudio'); await page.waitForTimeout(800);
    const s2 = await page.evaluate(() => ({ studio: !document.querySelector('#studioView')?.hidden, ta: [...document.querySelectorAll('.dk-band textarea')].map((t) => t.value)[0] }));
    ok(s2.ta === prog, 'app: the backing band gets the Jam chords', { s2, prog });
    // the Jam stops (the band plays in the Studio), the fretboard closes, an empty project takes the Jam tempo
    await page.waitForTimeout(700);
    const s3 = await page.evaluate(() => ({ play: window.Vitrium.player().play, fb: !document.querySelector('#fbPanel').hidden, bpm: +document.querySelector('#stBpm').value, jam: +document.querySelector('#jamBpm').textContent.replace(/\D/g, '') }));
    ok(!s3.play && !s3.fb && s3.bpm === s3.jam, 'app: Do Štúdia pauses the Jam, closes the fretboard, the empty project takes the Jam tempo', s3);
  }
  // an output to a monitor over HDMI (often no speakers) gets a warning in Settings
  const scr = await page.evaluate(() => {
    const V = window.Vitrium, sel = document.querySelector('#outSel'), o = document.createElement('option'); o.value = '99'; o.textContent = 'VG270 S (NVIDIA High Definition Audio)'; sel.append(o);
    const names = ['VG270 S (NVIDIA High Definition Audio)', 'Intel(R) Display Audio', 'Reproduktory (Realtek(R) Audio)', 'Speakers (Focusrite USB Audio)'].map(V.outIsScreen);
    const was = sel.value; sel.value = '99'; V.outHint(); const shown = !document.querySelector('#outHint').hidden;
    sel.value = was; o.remove(); V.outHint(); return { names, shown, after: !document.querySelector('#outHint').hidden };
  });
  ok(scr.names.join() === 'true,true,false,false' && scr.shown && !scr.after, 'app: a monitor (HDMI) output is pointed out', scr);
  ok(!perr.length, 'app: page errors ' + perr.join(' | '));
  await app.close();
  console.log('app:', errors.length ? 'FAIL' : 'OK');
}
if (errors.length) { console.log(errors.join('\n')); process.exit(1); }
console.log('ALL OK');
