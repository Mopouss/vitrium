// Setlists and gig mode (src/setlist.js): the editor, songs with preset / scene / delay tempo / notes, the stage view
// with keys and a MIDI foot switch, presets kept by name, export + import with the own presets, English texts;
// then the app (Electron): screenshots of the editor and the stage view, and the window's layout does not move.
// Run: node tests/test_setlist.mjs [screenshot dir]
import { createRequire } from 'module';
import path from 'path';
import fs from 'fs';
import os from 'os';
import { fileURLToPath } from 'url';
const require = createRequire(import.meta.url);
const { chromium, _electron } = require('playwright');

const here = path.dirname(fileURLToPath(import.meta.url));
const htmlPath = path.resolve(here, '..', 'Vitrium.html');
const shots = process.argv[2] || path.join(here, 'out');
fs.mkdirSync(shots, { recursive: true });
let fails = 0;
const ok = (cond, what, extra) => { console.log((cond ? 'ok   ' : 'FAIL ') + what + (extra !== undefined ? '  ' + JSON.stringify(extra) : '')); if (!cond) fails++; };

const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 1360, height: 900 }, permissions: ['midi'], acceptDownloads: true });
const page = await context.newPage();
const errors = [];
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
page.on('pageerror', (e) => errors.push(String(e)));
await page.goto('file://' + htmlPath);
await page.waitForFunction(() => !!window.Vitrium);
await page.evaluate(() => { localStorage.clear(); localStorage.setItem('vitrium.lang', 'sk'); });
await page.reload();
await page.waitForFunction(() => !!window.Vitrium);

const st = () => page.evaluate(() => window.Vitrium.getState());
const sel = () => page.evaluate(() => document.querySelector('#presetSel').value);
const data = () => page.evaluate(() => JSON.parse(localStorage.getItem('gitamp.setlists.v1') || 'null'));
const preset = (v) => page.evaluate((v) => window.Vitrium.selectPreset(v), v);
const askOk = async (text) => { await page.waitForSelector('#dlg[open]'); if (text !== undefined) await page.fill('#dlgInput', text); await page.click('#dlgOk'); await page.waitForSelector('#dlg:not([open])', { state: 'attached' }); };
const key = (k) => page.keyboard.press(k);
const gigText = () => page.evaluate(() => ({ title: document.querySelector('#gigTitle').textContent, sound: document.querySelector('#gigSound').textContent, notes: document.querySelector('#gigNotes').textContent, next: document.querySelector('#gigNext').textContent, pos: document.querySelector('#gigPos').textContent }));

// an own preset with a scene B whose delay time differs (so a scene change would move the delay without the song's tempo)
await preset('f:2');
await page.locator('#pScenes button').nth(1).click();
await page.evaluate(() => { const s = window.Vitrium.getState(); s.delay.on = true; s.delay.time = 900; });
await page.locator('#pScenes button').nth(0).click();
await page.evaluate(() => { window.Vitrium.getState().delay.time = 250; });
await page.click('#pSaveAs'); await askOk('Moja B');
ok((await sel()) === 'u:0', 'own preset saved');

// the editor: empty at first
await page.click('#pSetlist');
ok(await page.evaluate(() => document.querySelector('#slDlg').open && !document.querySelector('#slEmpty').hidden && document.querySelector('#slGigGo').disabled), 'the editor opens; no setlist yet, so the stage button is off');
// song 1: a factory preset
await page.click('#slClose');
await preset('f:1');
const f1 = await page.evaluate(() => window.Vitrium.FACTORY[1].name);
await page.click('#pSetlist'); await page.click('#slAdd');
await page.fill('.sl-song:nth-child(1) .sl-title', 'Úvodná');
// song 2: the own preset in scene B, 120 BPM with a dotted-eighth delay, notes
await page.click('#slClose');
await preset('u:0'); await page.locator('#pScenes button').nth(1).click();
await page.click('#pSetlist'); await page.click('#slAdd');
await page.fill('.sl-song:nth-child(2) .sl-title', 'Druhá');
await page.fill('.sl-song:nth-child(2) .sl-bpm', '120'); await page.locator('.sl-song:nth-child(2) .sl-bpm').dispatchEvent('change');
await page.selectOption('.sl-song:nth-child(2) .sl-div', '0.75');
await page.fill('.sl-song:nth-child(2) .sl-notes', 'Capo 2\nZačína spev');
// song 3: added, then moved to the top and back down, then removed
await page.click('#slAdd'); await page.fill('.sl-song:nth-child(3) .sl-title', 'Tretia');
await page.click('.sl-song:nth-child(3) .sl-btns button:nth-child(2)'); await page.click('.sl-song:nth-child(2) .sl-btns button:nth-child(2)');
let d = await data();
ok(d.lists.length === 1 && d.lists[0].songs.map((s) => s.title).join() === 'Tretia,Úvodná,Druhá', 'moving songs up', d.lists[0].songs.map((s) => s.title));
await page.click('.sl-song:nth-child(1) .sl-btns button:nth-child(4)');
d = await data();
const s1 = d.lists[0].songs[0], s2 = d.lists[0].songs[1];
ok(d.lists[0].songs.length === 2 && s1.title === 'Úvodná' && s1.preset.t === 'f' && s1.preset.name === f1 && s1.scene === -1, 'song 1: factory preset by name, scene as saved', s1);
ok(s2.preset.t === 'u' && s2.preset.name === 'Moja B' && s2.scene === 1 && s2.bpm === 120 && s2.div === 0.75 && s2.notes === 'Capo 2\nZačína spev', 'song 2: own preset, scene B, 120 BPM dotted eighth, notes', s2);
await page.screenshot({ path: path.join(shots, 'setlist_editor_page.png') });

// on stage
await page.click('#slGigGo');
let g = await gigText();
ok(await page.evaluate(() => !document.querySelector('#gigView').hidden) && (await sel()) === 'f:1' && g.title === 'Úvodná' && g.pos === '1 / 2' && /Druhá/.test(g.next), 'on stage: song 1 loads its preset, big title, what comes next', g);
const t1 = (await st()).delay.time;
await key('ArrowRight');
let s = await st(); g = await gigText();
ok((await sel()) === 'u:0' && s.scenes.cur === 1 && s.delay.time === 375 && g.notes === 'Capo 2\nZačína spev' && /120 BPM/.test(g.sound), 'arrow right: song 2, own preset in scene B, delay 375 ms (120 BPM dotted eighth)', { cur: s.scenes.cur, time: s.delay.time, g });
await key('1');
s = await st();
ok(s.scenes.cur === 0 && s.delay.time === 375, 'key 1: scene A, and the song keeps its delay tempo', { cur: s.scenes.cur, time: s.delay.time });
await key('3');
ok((await st()).scenes.cur === 0, 'key 3: the preset has no scene C, nothing changes (no copy is made)');
await key('PageDown');
ok((await gigText()).pos === '2 / 2', 'at the last song the next key stays there');
await page.screenshot({ path: path.join(shots, 'setlist_gig_page.png') });
await key('PageUp');
s = await st();
ok((await sel()) === 'f:1' && s.delay.time === t1, 'page up: song 1 again, its own delay time', { time: s.delay.time, t1 });
await key('Escape');
ok(await page.evaluate(() => document.querySelector('#gigView').hidden), 'Esc leaves the stage view');

// a MIDI foot switch: next / previous song also without the stage view
await page.evaluate(() => window.Vitrium.midiLearn('a:slnext')); await page.evaluate(() => window.Vitrium.midiIn(0x90, 62, 90));
await page.evaluate(() => window.Vitrium.midiLearn('a:slprev')); await page.evaluate(() => window.Vitrium.midiIn(0x90, 61, 90));
await page.evaluate(() => window.Vitrium.midiIn(0x90, 62, 90));
ok((await sel()) === 'u:0' && (await data()).lists[0].at === 1, 'MIDI switch: next song');
await page.evaluate(() => window.Vitrium.midiIn(0x90, 61, 90));
ok((await sel()) === 'f:1' && (await data()).lists[0].at === 0, 'MIDI switch: previous song');

// export, then lose the own preset and the setlist, then import both back
await page.click('#pSetlist');
const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#slExp')]);
const exp = JSON.parse(fs.readFileSync(await dl.path(), 'utf8'));
ok(exp.setlist && exp.setlist.songs.length === 2 && exp.presets.length === 1 && exp.presets[0].name === 'Moja B' && /^vitrium-setlist-/.test(dl.suggestedFilename()), 'export: the setlist with the own preset it uses', dl.suggestedFilename());
await page.click('#slClose');
await preset('u:0'); await page.click('#pDel'); await askOk();
await page.click('#pSetlist');
ok(await page.evaluate(() => /Moja B/.test(document.querySelector('.sl-song:nth-child(2) .sl-preset').selectedOptions[0].textContent) && document.querySelector('.sl-song:nth-child(2) .sl-preset').value === ''), 'a deleted own preset shows as missing in the song');
await page.click('#slDel'); await askOk();
ok((await data()).lists.length === 0, 'setlist deleted');
await page.setInputFiles('#slImpFile', { name: 'set.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(exp)) });
await page.waitForFunction(() => { const x = JSON.parse(localStorage.getItem('gitamp.setlists.v1') || 'null'); return x && x.lists.length === 1 && document.querySelector('.sl-song:nth-child(2) .sl-preset'); }, null, { timeout: 5000 }).catch(() => {}); // the file is read asynchronously
d = await data();
ok(d.lists.length === 1 && d.lists[0].songs.length === 2 && await page.evaluate(() => [...document.querySelector('#presetSel').options].some((o) => o.textContent === 'Moja B')), 'import: the setlist and its own preset are back');
ok(await page.evaluate(() => document.querySelector('.sl-song:nth-child(2) .sl-preset').selectedOptions[0].textContent === 'Moja B'), 'the song finds its preset again by name');
await page.click('#slClose');

// survives a reload; English texts
await page.evaluate(() => localStorage.setItem('vitrium.lang', 'en'));
await page.reload(); await page.waitForFunction(() => !!window.Vitrium);
const en = await page.evaluate(() => window.Vitrium.lang());
await page.click('#pSetlist');
const tx = await page.evaluate(() => document.querySelector('#slDlg').innerText + ' ' + [...document.querySelectorAll('#slDlg [title], #slDlg [placeholder], #slDlg [aria-label]')].map((e) => (e.title || '') + ' ' + (e.placeholder || '') + ' ' + (e.getAttribute('aria-label') || '')).join(' '));
ok((await data()).lists[0].songs.length === 2 && /Setlists/.test(tx), 'the setlist survives a reload; the editor in English', en);
await page.click('#slGigGo');
const gtx = await page.evaluate(() => document.querySelector('#gigView').innerText);
const sk = /[áäčďéíĺľňóôŕšťúýž]/i;
// song titles and notes are the user's own text (Slovak here): leave them out
const strip = (t) => t.replace(/Úvodná|Druhá|Capo 2|Začína spev|Moja B|Môj setlist/g, '');
ok(!sk.test(strip(tx)) && !sk.test(strip(gtx)), 'no Slovak left in the English editor and stage view', { tx: strip(tx).match(/\S*[áäčďéíĺľňóôŕšťúýž]\S*/gi), gtx: strip(gtx).match(/\S*[áäčďéíĺľňóôŕšťúýž]\S*/gi) });
await key('Escape');
ok(errors.length === 0, 'no page errors', errors.slice(0, 5));
await browser.close();

// ---------- the app (Electron): the editor and the stage view, the amp panel does not move ----------
{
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
    await app.evaluate(({ BrowserWindow }) => { const b = BrowserWindow.getAllWindows().find((x) => /\?live/.test(x.webContents.getURL())); b.setContentSize(1400, 880); });
    await new Promise((r) => setTimeout(r, 300));
    const box = () => win.evaluate(() => { const r = document.querySelector('.amp').getBoundingClientRect(), p = document.querySelector('.presets').getBoundingClientRect(); return [Math.round(r.height), Math.round(r.width), Math.round(p.height)].join(); });
    const b0 = box();
    await win.evaluate(() => window.Vitrium.selectPreset('f:3'));
    await win.click('#pSetlist'); await win.click('#slAdd'); await win.fill('.sl-song:nth-child(1) .sl-title', 'Opener');
    await win.evaluate(() => window.Vitrium.selectPreset('f:5'));
    await win.click('#slAdd'); await win.fill('.sl-song:nth-child(2) .sl-title', 'Slow one');
    await win.fill('.sl-song:nth-child(2) .sl-bpm', '72'); await win.locator('.sl-song:nth-child(2) .sl-bpm').dispatchEvent('change');
    await win.fill('.sl-song:nth-child(2) .sl-notes', 'Capo 3 – starts with the vocals, 2 bars');
    await win.click('#slAdd'); await win.fill('.sl-song:nth-child(3) .sl-title', 'Encore');
    const fit = await win.evaluate(() => { const d = document.querySelector('#slDlg').getBoundingClientRect(); return [...document.querySelectorAll('#slDlg .sl-song > *')].every((e) => e.getBoundingClientRect().right <= d.right + 0.5); });
    ok(fit, 'app: every field of a song fits in the editor');
    await win.screenshot({ path: path.join(shots, 'setlist_editor_app.png') });
    await win.click('#slGigGo'); await new Promise((r) => setTimeout(r, 200));
    await win.keyboard.press('ArrowRight'); await new Promise((r) => setTimeout(r, 200));
    const gv = await win.evaluate(() => ({ shown: !document.querySelector('#gigView').hidden, title: document.querySelector('#gigTitle').textContent, w: document.querySelector('#gigView').getBoundingClientRect().width, vw: document.documentElement.clientWidth }));
    ok(gv.shown && gv.title === 'Slow one' && gv.w === gv.vw, 'app: the stage view covers the window and follows the arrow key', gv);
    await win.screenshot({ path: path.join(shots, 'setlist_gig_app.png') });
    await win.click('#gigTuner'); await new Promise((r) => setTimeout(r, 300));
    const tz = await win.evaluate(() => { const t = document.querySelector('#tuner'); return !t.hidden && document.elementFromPoint(innerWidth / 2, t.getBoundingClientRect().top + 20)?.closest('#tuner') !== null; });
    ok(tz, 'app: the tuner shows on top of the stage view');
    await win.screenshot({ path: path.join(shots, 'setlist_gig_tuner_app.png') });
    await win.click('#gigTuner'); await win.keyboard.press('Escape');
    const b1 = await box();
    ok(b1 === (await b0), 'app: the amp panel and the preset bar keep their size', { b0: await b0, b1 });
    for (const th of ['dark', 'gothic']) {
      await win.evaluate((t) => { const s = document.querySelector('#themeSel'); s.value = t; s.dispatchEvent(new Event('change')); }, th);
      await win.click('#pGig'); await new Promise((r) => setTimeout(r, 200));
      await win.screenshot({ path: path.join(shots, `setlist_gig_app_${th}.png`) });
      await win.keyboard.press('Escape');
    }
    ok(aerr.length === 0, 'app: no page errors', aerr.slice(0, 5));
  } catch (err) { ok(false, 'app part', err.message); }
  await app.close();
  fs.rmSync(ud, { recursive: true, force: true });
}
console.log(fails ? `${fails} setlist check(s) failed` : 'ALL OK');
process.exit(fails ? 1 : 0);
