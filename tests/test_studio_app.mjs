// The Studio and Tabs views in the desktop app (Electron) with the test sound card: record a take through the amp,
// edit it, work the dock, the menus and the tab editor, export the mix and switch the three looks. The app runs in
// English, and no Slovak may be left anywhere in it (text, tooltips, menus, the dialog, what the canvases draw).
// Run: node tests/test_studio_app.mjs [screenshot_dir] [--exe path\to\Vitrium.exe]
import path from 'path';
import fs from 'fs';
import os from 'os';
import { createRequire } from 'module';
import { fileURLToPath } from 'url';
const require = createRequire(import.meta.url);
const { _electron } = require('playwright');
const here = path.dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2), exeIdx = args.indexOf('--exe');
const exe = exeIdx >= 0 ? path.resolve(args[exeIdx + 1]) : null;
const outDir = args.find((a, i) => !a.startsWith('--') && (exeIdx < 0 || i !== exeIdx + 1)) || path.resolve(here, 'out');
fs.mkdirSync(outDir, { recursive: true });
let fails = 0;
const check = (name, ok, info) => { console.log((ok ? 'OK  ' : 'FAIL') + ' ' + name + (info ? '  (' + info + ')' : '')); if (!ok) fails++; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const appDir = path.resolve(here, '..', 'app');
const ud = fs.mkdtempSync(path.join(os.tmpdir(), 'vitrium-studio-ud-'));
fs.writeFileSync(path.join(ud, 'language.txt'), 'en'); // English, as on a new install (the engine names the first project in it)
const app = await _electron.launch(exe ? { executablePath: exe, args: ['--fake-audio', '--user-data-dir=' + ud] }
  : { executablePath: require(path.join(appDir, 'node_modules', 'electron')), args: [appDir, '--fake-audio', '--user-data-dir=' + ud] });
const errors = [];
let win = null;

// Slovak left in the English interface: letters only Slovak uses, in the studio, the tabs, the menus, the dialog and
// the status line (text, title, aria-label, placeholder) and in everything the canvases have drawn so far
const SK = /[áäčďéíĺľňóôŕšťúýžÁÄČĎÉÍĹĽŇÓÔŔŠŤÚÝŽ]/;
const slovak = new Map();
const scan = async (where) => {
  const found = await win.evaluate((src) => {
    const rx = new RegExp(src), out = [];
    for (const r of document.querySelectorAll('#views, #studio, #tabs, .st-menu, #dlg, #status')) {
      const w = document.createTreeWalker(r, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT);
      for (let n = w.currentNode; n; n = w.nextNode()) {
        if (n.nodeType === Node.TEXT_NODE) { if (rx.test(n.nodeValue)) out.push(n.nodeValue.trim()); continue; }
        for (const a of ['title', 'aria-label', 'placeholder']) { const v = n.getAttribute(a); if (v && rx.test(v)) out.push(`${a}="${v}"`); }
      }
    }
    for (const t of window.__drawn || []) if (rx.test(t)) out.push('canvas: ' + t);
    return out;
  }, SK.source);
  for (const t of found) if (!slovak.has(t)) slovak.set(t, where);
};
const api = (body) => win.evaluate((b) => fetch('/api/studio', { method: 'POST', headers: { 'X-Vitrium': '1', 'Content-Type': 'application/json' }, body: JSON.stringify(b) }).then((r) => r.json()), body);
const proj = () => win.evaluate(() => VitriumStudio.S.st.proj);
const menu = async (open) => { await open(); await win.waitForSelector('.st-menu', { timeout: 3000 }); await sleep(150); return win.evaluate(() => [...document.querySelectorAll('.st-menu button .st-ml b')].map((b) => b.textContent)); };
const menuClose = async () => { await win.keyboard.press('Escape'); await win.waitForFunction(() => !document.querySelector('.st-menu'), null, { timeout: 2000 }).catch(() => {}); };
const addTrack = async (label) => {
  const n = (await proj()).tracks.length;
  await menu(() => win.click('#stAddTrack'));
  await win.click(`.st-menu button:has(.st-ml b:text-is("${label}"))`);
  await win.waitForFunction((k) => VitriumStudio.S.st.proj.tracks.length === k, n + 1, { timeout: 3000 });
  await sleep(300);
  return (await proj()).tracks[n];
};

try {
  for (let i = 0; i < 200 && !win; i++) { win = app.windows().find((x) => /\?live/.test(x.url())); if (!win) await sleep(100); }
  win.on('pageerror', (e) => errors.push(e.message));
  win.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await win.setViewportSize({ width: 1360, height: 900 }).catch(() => {});
  await win.waitForFunction(() => window.Vitrium && window.Vitrium.liveConnected(), null, { timeout: 20000 });
  await win.evaluate(() => { // remember every text a canvas draws (for the Slovak check)
    window.__drawn = new Set();
    const f = CanvasRenderingContext2D.prototype.fillText;
    CanvasRenderingContext2D.prototype.fillText = function (t, ...a) { window.__drawn.add(String(t)); return f.call(this, t, ...a); };
  });
  await sleep(700);
  if (await win.evaluate(() => !document.querySelector('#settings').hidden)) { await win.click('#setClose'); await win.waitForFunction(() => document.querySelector('#settings').hidden); }

  // ---------- the studio ----------
  check('the Amp / Studio / Tabs switch is shown in the app', await win.isVisible('#views') && (await win.$$('#views button')).length === 3);
  await win.click('#views button[data-v="studio"]');
  await win.waitForFunction(() => !document.querySelector('#studio').hidden && document.querySelector('#stProj').options.length > 0, null, { timeout: 5000 });
  const p0 = await proj();
  check('studio opens with a first project, named in English', p0.name && !SK.test(p0.name) && p0.tracks.length === 1 && p0.tracks[0].name === 'Guitar', `${p0.name} / ${p0.tracks.map((t) => t.name)}`);
  check('the amp is hidden in the studio', await win.evaluate(() => getComputedStyle(document.querySelector('main.chain')).display === 'none'));
  await sleep(300);
  await scan('studio');
  await win.screenshot({ path: path.join(outDir, 'studio_1_empty.png') });

  // sound on, then record: one bar of count-in (2 s at 120 BPM) + ~2.5 s of take
  await win.click('#powerBtn');
  await win.waitForFunction(() => document.querySelector('#powerBtn').classList.contains('on') || /Vypnúť|Off/.test(document.querySelector('#powerBtn').textContent), null, { timeout: 15000 });
  await sleep(500);
  await win.click('#stRec');
  await sleep(1000);
  const counting = await win.evaluate(() => { const t = document.querySelector('#stTime'); return { n: t.textContent, big: t.classList.contains('count'), label: document.querySelector('#stSec').textContent }; });
  check('count-in is shown (the beats count down, "count-in" under them)', counting.big && /^[1-4]$/.test(counting.n) && /count-in/i.test(counting.label), JSON.stringify(counting));
  await sleep(3600);
  await scan('recording');
  await win.screenshot({ path: path.join(outDir, 'studio_2_recording.png') });
  await win.keyboard.press('Space'); // stop
  await win.waitForFunction(() => document.querySelector('#stMsg').textContent.length > 0, null, { timeout: 5000 });
  await sleep(600);
  const st = await win.evaluate(() => VitriumStudio.S.st);
  const take = st.proj.clips[0];
  check('one take recorded', st.proj.clips.length === 1 && take.len > 2 && take.len < 3.5, take && `${take.len.toFixed(2)} s from ${take.start.toFixed(3)} s`);
  check('the take starts at the cursor (minus the latency)', take && take.start === 0 && take.off > 0 && take.off < 0.2, take && `off ${(take.off * 1000).toFixed(1)} ms`);
  check('its waveform was loaded', await win.evaluate((f) => { const p = VitriumStudio.S.peaks.get(f); return !!p && p.some((v) => v > 20); }, take.file));
  await scan('after the take');
  await win.screenshot({ path: path.join(outDir, 'studio_3_take.png') });

  // + Track: a menu with every kind of track; add a bass track
  const kinds = await menu(() => win.click('#stAddTrack'));
  check('+ Track offers every kind of track', ['Guitar', 'Bass', 'Vocals', 'Keys', 'Drums', 'Effects'].every((k) => kinds.includes(k)), kinds.join(', '));
  await scan('+ Track menu');
  await win.screenshot({ path: path.join(outDir, 'studio_3b_add_menu.png') });
  await menuClose();
  const bass = await addTrack('Bass');
  check('a bass track was added', bass.kind === 'bass' && bass.name === 'Bass', `${bass.kind} / ${bass.name}`);

  // split the take, undo
  await win.evaluate(() => { VitriumStudio.S.pos = 1.2; VitriumStudio.S.sel = VitriumStudio.S.st.proj.clips[0].id; });
  await win.keyboard.press('s');
  await win.waitForFunction(() => VitriumStudio.S.st.proj.clips.length === 2, null, { timeout: 3000 }).catch(() => {});
  check('S splits the selected take', await win.evaluate(() => VitriumStudio.S.st.proj.clips.length === 2));
  await win.keyboard.press('Control+z');
  await win.waitForFunction(() => VitriumStudio.S.st.proj.clips.length === 1, null, { timeout: 3000 }).catch(() => {});
  check('Ctrl+Z undoes it', await win.evaluate(() => VitriumStudio.S.st.proj.clips.length === 1));

  // drag the take to the right on the canvas (snaps to the beat); the lanes start below the ruler
  const geo = await win.evaluate(() => VitriumStudio.geo);
  const box = await win.locator('#stCanvas').boundingBox();
  const z = await win.evaluate(() => VitriumStudio.S.zoom), x0 = await win.evaluate(() => document.querySelector('#stLanes').scrollLeft);
  const laneY = (i) => box.y + geo.ST_RULER + i * geo.ST_LANE + geo.ST_LANE / 2;
  const y = laneY(0), x = box.x + 0.5 * z - x0;
  await win.mouse.move(x, y); await win.mouse.down(); await win.mouse.move(x + 1.0 * z, y, { steps: 8 }); await win.mouse.up();
  await win.waitForFunction(() => VitriumStudio.S.st.proj.clips[0].start > 0.5, null, { timeout: 3000 }).catch(() => {});
  const moved = await win.evaluate(() => VitriumStudio.S.st.proj.clips[0].start);
  check('dragging moves the take onto a beat', Math.abs(moved - 1.0) < 1e-6, `${moved} s`);

  // play it back (the transport runs and the playhead moves)
  await win.evaluate(() => document.querySelector('#stHome').click());
  await sleep(300);
  await win.keyboard.press('Space');
  await sleep(1500);
  const pos = await win.evaluate(() => VitriumStudio.now());
  check('playback moves the playhead', pos > 1 && pos < 2.5, pos.toFixed(2) + ' s');
  await win.screenshot({ path: path.join(outDir, 'studio_4_playing.png') });
  await win.keyboard.press('Space');
  await sleep(300);

  // export
  await win.click('#stExport');
  await win.waitForFunction(() => /Uložené|Saved/.test(document.querySelector('#stMsg').textContent), null, { timeout: 8000 }).catch(() => {});
  const exp = await win.evaluate(() => VitriumStudio.S.lastExport || '');
  check('export wrote a WAV', exp && fs.existsSync(exp) && fs.statSync(exp).size > 44 + 6 * 48000 * 3, exp);
  await scan('export');

  // ---------- the dock: clip, track, library, mix ----------
  await win.evaluate(() => { VitriumStudio.S.sel = VitriumStudio.S.st.proj.clips[0].id; });
  const dockBad = [];
  for (const d of ['clip', 'track', 'lib', 'mix']) {
    await win.click(`#stDock .st-dtabs button[data-d="${d}"]`);
    await sleep(300);
    const ok = await win.evaluate((d) => {
      const b = document.querySelector(`#stDock .st-dtabs button[data-d="${d}"]`), body = document.querySelector('#stDBody');
      return b.classList.contains('sel') && b.getAttribute('aria-selected') === 'true' && body.textContent.trim().length > 10;
    }, d);
    if (!ok) dockBad.push(d);
    await scan('dock: ' + d);
    if (d === 'lib') { await win.click('.dk-subtabs button:nth-child(2)'); await sleep(300); await scan('dock: sound effects'); await win.click('.dk-subtabs button:nth-child(1)'); await sleep(300); }
  }
  check('every dock tab shows its panel', dockBad.length === 0, dockBad.join(', '));
  // the Mix panel picks the export format: MP3 now, the toolbar says so, the file is an MP3; then back to WAV
  await win.selectOption('#dkExportFmt select', 'mp3');
  const lbl = await win.evaluate(() => document.querySelector('#stExport .st-lbl').textContent);
  await win.evaluate(() => document.querySelector('#dkExportFmt').scrollIntoView({ block: 'center' }));
  await win.screenshot({ path: path.join(outDir, 'studio_4b_export_format.png') });
  await win.evaluate(() => { VitriumStudio.S.lastExport = ''; document.querySelector('#stMsg').textContent = ''; });
  await win.click('#stExport');
  await win.waitForFunction(() => /Uložené|Saved/.test(document.querySelector('#stMsg').textContent), null, { timeout: 15000 }).catch(() => {});
  const mp3 = await win.evaluate(() => VitriumStudio.S.lastExport || '');
  const head = mp3 && fs.existsSync(mp3) ? fs.readFileSync(mp3).subarray(0, 3).toString() : '';
  check('export format MP3 from the Mix panel: the toolbar says "Export MP3" and the file is an MP3', lbl === 'Export MP3' && mp3.endsWith('.mp3') && head === 'ID3' && fs.statSync(mp3).size > 20000, `${lbl}; ${mp3}`);
  await win.selectOption('#dkExportFmt select', 'wav');
  // re-amp: the guitar take kept its clean input; the Track panel offers to hear it through the amp and to use the sound
  {
    const k0 = await win.evaluate(() => { const S = VitriumStudio.S, k = S.st.proj.clips.find((x) => x.type === 'audio' && S.st.proj.di[x.file]); return k ? { id: k.id, track: k.track, file: k.file, takes: (k.takes || []).length } : null; });
    check('the recorded guitar take kept its clean input (DI)', !!k0, JSON.stringify(k0));
    if (k0) {
      await win.evaluate((t) => { VitriumStudio.S.selTrack = t; }, k0.track);
      await win.click('#stDock .st-dtabs button[data-d="track"]');
      await sleep(300);
      const sec = await win.evaluate(() => { const s = document.querySelector('#dkReamp'); return s ? { text: s.textContent, live: !s.querySelector('.dk-reamp-live').disabled, use: !s.querySelector('.dk-reamp-use').disabled } : null; });
      check('Track panel: "Change the sound after recording" with listening and "Use this sound"', sec && sec.live && sec.use && /clean input/.test(sec.text), sec && sec.text.slice(0, 120));
      await win.click('#dkReamp .dk-reamp-live');
      await sleep(400);
      const on = await win.evaluate((t) => VitriumStudio.S.st.proj.tracks.find((x) => x.id === t).reamp && document.querySelector('#dkReamp .dk-reamp-live').classList.contains('on'), k0.track);
      check('listening through the amp switches on', on);
      await win.evaluate(() => document.querySelector('#dkReamp').scrollIntoView({ block: 'center' }));
      await win.screenshot({ path: path.join(outDir, 'studio_4c_reamp.png') });
      await win.evaluate(() => { document.querySelector('#stMsg').textContent = ''; });
      await win.click('#dkReamp .dk-reamp-use');
      await win.waitForFunction(() => /Done|Hotovo/.test(document.querySelector('#stMsg').textContent), null, { timeout: 20000 }).catch(() => {});
      const k1 = await win.evaluate((id) => { const S = VitriumStudio.S, k = S.st.proj.clips.find((x) => x.id === id), t = S.st.proj.tracks.find((x) => x.id === k.track); return { file: k.file, takes: (k.takes || []).length, name: k.name, live: t.reamp, msg: document.querySelector('#stMsg').textContent }; }, k0.id);
      check('"Use this sound": a new take with the amp\'s sound, the old one a choice, listening off', k1.file !== k0.file && k1.takes === Math.max(2, k0.takes + 1) && !k1.live, `${k1.name}; ${k1.msg}`);
      await win.evaluate(() => { document.querySelector('#stMsg').textContent = ''; });
      await win.keyboard.press('Control+z');
      await sleep(400);
    }
  }
  await win.click('#stDockToggle');
  await sleep(200);
  const folded = await win.evaluate(() => document.querySelector('#stDockToggle').getAttribute('aria-expanded') === 'false' && !VitriumStudio.Dock.open);
  await win.click('#stDockToggle');
  await sleep(300);
  const unfolded = await win.evaluate(() => document.querySelector('#stDockToggle').getAttribute('aria-expanded') === 'true' && VitriumStudio.Dock.open && document.querySelector('#stDBody').textContent.trim().length > 10);
  check('the dock folds away and comes back', folded && unfolded);

  // ---------- menus: project, track, take, marker ----------
  const pm = await menu(() => win.click('#stProjMore'));
  check('the project ⋯ menu: new, rename, add a sound file, open the folder', pm.length === 4, pm.join(' | '));
  await scan('project menu');
  await menuClose();
  check('Esc closes a menu', await win.evaluate(() => !document.querySelector('.st-menu')));
  const tm = await menu(() => win.click(`.st-head[data-id="${p0.tracks[0].id}"] .st-more`));
  check("a track's ⋯ menu opens", tm.length >= 4, tm.join(' | '));
  await scan('track menu');
  await menuClose();
  // measure again right before the click: playback may have scrolled the lanes and the take may have moved since
  const at = await win.evaluate(() => { const S = VitriumStudio.S, k = S.st.proj.clips.find((c) => c.track === S.st.proj.tracks[0].id) || S.st.proj.clips[0]; return { z: S.zoom, x0: document.querySelector('#stLanes').scrollLeft, start: k.start, len: k.len || 1 }; });
  const box2 = await win.locator('#stCanvas').boundingBox();
  const cm = await menu(() => win.mouse.click(box2.x + (at.start + Math.min(0.5, at.len / 2)) * at.z - at.x0, box2.y + geo.ST_RULER + geo.ST_LANE / 2, { button: 'right' }));
  check('right click on the take opens its menu', cm.length >= 4, cm.join(' | '));
  await scan('take menu');
  await menuClose();
  const mm = await menu(() => win.click('#stMark'));
  check('the marker button opens its menu', mm.length >= 2, mm.join(' | '));
  await scan('marker menu');
  await menuClose();

  // ---------- keys, drums, vocals, effects: their panels, the piano roll, the drum grid, the pattern library ----------
  const keys = await addTrack('Keys');
  await scan('keys track');
  const drums = await addTrack('Drums');
  await scan('drums track');
  await addTrack('Vocals');
  await scan('vocals track');
  await addTrack('Effects');
  await scan('effects track (library: sound effects)');
  check('six tracks of every kind', (await proj()).tracks.map((t) => t.kind).join(',') === 'guitar,bass,keys,drums,voice,fx', (await proj()).tracks.map((t) => t.kind).join(','));
  const nk = await api({ op: 'clip-add', track: keys.id, start: 0, notes: [[0, 1, 60, 0.8], [1, 1, 64, 0.8], [2, 2, 67, 0.8]] });
  await win.evaluate((id) => { VitriumStudio.S.sel = id; }, nk.id);
  await win.click('#stDock .st-dtabs button[data-d="track"]'); await win.click('#stDock .st-dtabs button[data-d="clip"]');
  await sleep(400);
  check('a notes clip opens the piano roll', await win.evaluate(() => !!(VitriumStudio.Dock.prCv && VitriumStudio.Dock.prCv.isConnected)));
  await scan('piano roll');
  await win.screenshot({ path: path.join(outDir, 'studio_5_pianoroll.png') });
  const dk = await api({ op: 'clip-add', track: drums.id, start: 4 });
  await win.evaluate((id) => { VitriumStudio.S.sel = id; }, dk.id);
  await win.click('#stDock .st-dtabs button[data-d="track"]'); await win.click('#stDock .st-dtabs button[data-d="clip"]');
  await sleep(400);
  check('a drums clip opens the step grid', await win.evaluate(() => !!(VitriumStudio.Dock.grid && VitriumStudio.Dock.grid.el.isConnected)));
  await scan('drum grid');
  const nDrums = (await proj()).clips.filter((k) => k.type === 'drums').length;
  await api({ op: 'cursor', t: 12 });
  await win.click('#stDock .st-dtabs button[data-d="lib"]');
  await win.click('.dk-subtabs button:nth-child(1)'); // drum patterns (adding the effects track left it on sound effects)
  await sleep(300);
  await (await win.$$('.dk-pc .dk-fcb .small-btn.on'))[0].click();
  await win.waitForFunction((n) => VitriumStudio.S.st.proj.clips.filter((k) => k.type === 'drums').length === n + 1, nDrums, { timeout: 3000 }).catch(() => {});
  check('Insert in the library puts a drum pattern on the drums track', (await proj()).clips.filter((k) => k.type === 'drums' && k.track === drums.id).length === nDrums + 1);
  await scan('library: drum patterns');

  // ---------- tabs ----------
  await win.click('#views button[data-v="tabs"]');
  await win.waitForFunction(() => !document.querySelector('#tabs').hidden && document.querySelector('#studio').hidden, null, { timeout: 3000 });
  await sleep(500);
  check('the Tabs view replaces the studio', await win.evaluate(() => getComputedStyle(document.querySelector('main.chain')).display === 'none' && document.body.classList.contains('v-tabs')));
  await scan('tabs (none yet)');
  await win.screenshot({ path: path.join(outDir, 'studio_6_tabs_empty.png') });
  await win.click('#tbNew');
  await win.waitForFunction(() => document.querySelector('#dlg').open, null, { timeout: 3000 });
  await scan('new tab dialog');
  await win.fill('#dlgInput', 'Test riff');
  await win.click('#dlgOk');
  await win.waitForFunction(() => VitriumStudio.Tabs.doc && VitriumStudio.Tabs.doc.name === 'Test riff', null, { timeout: 5000 }).catch(() => {});
  check('+ New tab creates and opens a tab', await win.evaluate(() => !!VitriumStudio.Tabs.doc && VitriumStudio.Tabs.doc.name === 'Test riff'));
  await win.evaluate(() => document.querySelector('#tbSheet').focus());
  await win.keyboard.press('5');
  await sleep(150);
  check('typing 5 writes fret 5 under the cursor', await win.evaluate(() => { const n = VitriumStudio.Tabs.doc.notes; return n.length === 1 && n[0].f === 5; }));
  await win.keyboard.press('ArrowRight');
  await win.keyboard.press('1'); await win.keyboard.press('2');
  await sleep(150);
  check('1 then 2 make fret 12 on the next step', await win.evaluate(() => { const n = VitriumStudio.Tabs.doc.notes; return n.length === 2 && n.some((x) => x.f === 12); }));
  await win.keyboard.press('Control+z');
  await sleep(150);
  check('Ctrl+Z takes the 12 back in one step', await win.evaluate(() => { const n = VitriumStudio.Tabs.doc.notes; return n.length === 1 && n[0].f === 5; }));
  const tabFile = path.join(ud, 'Music', 'Taby', 'Test riff.json');
  for (let i = 0; i < 40 && !fs.existsSync(tabFile); i++) await sleep(100);
  check('the tab is saved as a file', fs.existsSync(tabFile), tabFile);
  await scan('tab editor');
  await win.screenshot({ path: path.join(outDir, 'studio_7_tab.png') });
  const chords = await menu(() => win.click('#tbChord'));
  check('the Chord button offers chords', chords.length >= 6, chords.slice(0, 8).join(' | '));
  await scan('chord menu');
  await menuClose();
  const more = await menu(() => win.click('#tbMore'));
  check('the tab ⋯ menu opens', more.length >= 3, more.join(' | '));
  await scan('tab menu');
  await menuClose();

  // ---------- the three looks: the timeline repaints at once, without anything else redrawing it ----------
  for (const th of ['dark', 'gothic', 'glass']) {
    await win.click('#views button[data-v="studio"]');
    await sleep(500);
    await win.evaluate((t) => { const s = document.querySelector('#themeSel'); s.value = t; s.dispatchEvent(new Event('change')); }, th);
    await sleep(300);
    const r = await win.evaluate(() => ({ look: document.documentElement.dataset.theme, timeline: VitriumStudio.S.theme && VitriumStudio.S.theme.key }));
    check(`look "${th}": the timeline is repainted in it at once`, r.look === th && r.timeline === th, JSON.stringify(r));
    await win.screenshot({ path: path.join(outDir, `studio_8_${th}.png`) });
    await win.click('#views button[data-v="tabs"]');
    await sleep(500);
    await win.screenshot({ path: path.join(outDir, `studio_9_tabs_${th}.png`) });
  }

  // the project was saved and the amp still works
  check('projekt.json saved', fs.existsSync(path.join(ud, 'Music', 'Studio', st.proj.name, 'projekt.json')));
  await win.click('#views button[data-v="amp"]');
  check('back to the amp', await win.evaluate(() => getComputedStyle(document.querySelector('main.chain')).display !== 'none' && document.querySelector('#studio').hidden && document.querySelector('#tabs').hidden));
  await scan('amp');
  check('no Slovak left in the English studio and tabs', slovak.size === 0, [...slovak].map(([t, w]) => `${w}: ${t}`).join(' | '));
  check('no page errors', errors.length === 0, errors.join(' | '));
} catch (e) { console.log('FAIL exception', e.message.split('\n')[0], '| page errors:', errors.join(' | ')); fails++; }
await app.close().catch(() => {});
try { fs.rmSync(ud, { recursive: true, force: true }); } catch (e) { /* ignore */ }
console.log(fails ? `${fails} check(s) failed` : 'all studio app checks passed');
process.exit(fails ? 1 : 0);
