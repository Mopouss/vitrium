// Preset browser, favourites, recently used, undo / redo and compare with the saved preset (src/browse.js) in Vitrium.html
// (Chromium), then the app (Electron): the preset bar with its new buttons fits at several widths, screenshots.
// Run: node tests/test_browse.mjs [screenshot dir]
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
const page = await browser.newPage({ viewport: { width: 1360, height: 900 } });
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
const dirty = () => page.textContent('#pDirty');
const preset = (v) => page.evaluate((v) => window.Vitrium.selectPreset(v), v);
const gain = async () => (await st()).amp.gain;
const turn = async (n) => { await page.locator('.amp [aria-label="Gain"]').focus(); for (let i = 0; i < n; i++) await page.keyboard.press('ArrowUp'); await page.waitForTimeout(500); };
const askOk = async (text) => { await page.waitForSelector('#dlg[open]'); if (text !== undefined) await page.fill('#dlgInput', text); await page.click('#dlgOk'); await page.waitForSelector('#dlg:not([open])', { state: 'attached' }); };
const rows = () => page.evaluate(() => [...document.querySelectorAll('#brList .br-row')].map((r) => ({ v: r.dataset.v, name: r.querySelector('b').textContent, cat: r.querySelector('.br-cat').textContent, fav: r.querySelector('.br-fav').textContent })));

// ---- undo / redo: a knob turned in one go is one step ----
await preset('f:1');
const g0 = await gain();
ok((await page.evaluate(() => document.querySelector('#pUndo').disabled)) && (await page.evaluate(() => document.querySelector('#pCmp').disabled)), 'a fresh preset: nothing to undo, nothing to compare');
await turn(5); const g1 = await gain();
await turn(3); const g2 = await gain();
ok(g0 < g1 && g1 < g2, 'the knob turns', { g0, g1, g2 });
await page.locator('body').click({ position: { x: 5, y: 300 } });
await page.keyboard.press('Control+z');
ok((await gain()) === g1, 'Ctrl+Z: one step back (the 3 key presses were one step)', await gain());
await page.keyboard.press('Control+z');
ok((await gain()) === g0 && (await dirty()) === '', 'Ctrl+Z again: the preset as saved, not marked changed', { g: await gain(), d: await dirty() });
ok(await page.evaluate(() => document.querySelector('#pUndo').disabled), 'nothing more to undo: the button is off');
await page.keyboard.press('Control+y');
ok((await gain()) === g1 && (await dirty()) !== '', 'Ctrl+Y: forward again, marked changed', { g: await gain(), d: await dirty() });
// a step back over a preset change brings that preset back
await preset('f:4');
await page.click('#pUndo');
ok((await sel()) === 'f:1' && (await gain()) === g1 && (await dirty()) !== '', 'undo after loading another preset: the earlier preset with its edits', { sel: await sel(), g: await gain() });
await page.click('#pRedo');
ok((await sel()) === 'f:4', 'redo: the other preset again');
await page.click('#pUndo');

// ---- compare: edits <-> the saved preset ----
await page.click('#pCmp');
ok((await gain()) === g0 && /◐/.test(await dirty()) && /pri/.test(await page.getAttribute('#pCmp', 'class')), 'compare: the saved sound plays, the bar says so', { g: await gain(), d: await dirty() });
await page.click('#pCmp');
ok((await gain()) === g1 && /●/.test(await dirty()), 'compare again: back to the edits', { g: await gain() });
await page.click('#pCmp'); await turn(2);
const g3 = await gain();
ok(g3 > g0 && g3 < g1 && !/pri/.test(await page.getAttribute('#pCmp', 'class')), 'turning a knob while comparing goes on from the saved sound', { g3 });
await page.keyboard.press('Control+z');
ok((await gain()) === g1, 'undo then goes back to the edits made before comparing', await gain());

// ---- the browser: search, audition, favourites, recent ----
await page.locator('body').click({ position: { x: 5, y: 300 } });
await page.keyboard.press('Control+f');
ok(await page.evaluate(() => document.querySelector('#brDlg').open && document.activeElement.id === 'brQ'), 'Ctrl+F opens the browser with the search field focused');
let all = (await rows()).length;
const nFactory = await page.evaluate(() => window.Vitrium.FACTORY.length);
ok(all === nFactory, 'all presets listed', { all, nFactory });
await page.fill('#brQ', 'megadeth');
let r = await rows();
ok(r.length >= 1 && r.every((x) => /megadeth/i.test(x.name)), 'search “megadeth”', r.map((x) => x.name));
await page.fill('#brQ', 'zaklad'); // no diacritics: finds the group “Základ”
r = await rows();
const nBasic = await page.evaluate(() => window.Vitrium.FACTORY.filter((p) => p.cat === 'basic').length);
ok(r.filter((x) => x.cat === 'Základ').length === nBasic && nBasic >= 1, 'search without diacritics finds the whole group “Základ”', { rows: r.length, nBasic });
await page.fill('#brQ', 'cisty zaklad');
r = await rows();
ok(r.length >= 1 && r.length < 10, 'two words: both must match', r.map((x) => x.name));
await page.fill('#brQ', 'qqqxxx');
ok((await rows()).length === 0 && /Nič/.test(await page.textContent('#brList')), 'nothing found says so');
await page.fill('#brQ', 'metal');
r = await rows();
await page.press('#brQ', 'ArrowDown');
ok((await sel()) === r[0].v, 'arrow down auditions the first result', { sel: await sel(), first: r[0].v });
await page.press('#brQ', 'ArrowDown');
ok((await sel()) === r[1].v && await page.evaluate(() => document.querySelector('#brList .br-row.cur').dataset.v) === (r[1].v), 'arrow down again: the next one, highlighted');
await page.click(`#brList .br-row[data-v="${r[1].v}"] .br-fav`);
await page.click(`#brList .br-row[data-v="${r[3].v}"] .br-fav`);
await page.click('.br-chip[data-f="fav"]');
let f = await rows();
ok(f.length === 2 && f.every((x) => x.fav === '★') && f[0].v === r[1].v, 'two favourites', f.map((x) => x.name));
ok((await page.textContent('#pFav')) === '★', 'the bar shows ★ for the current preset (a favourite)');
await page.click('.br-chip[data-f="recent"]');
f = await rows();
ok(f[0].v === r[1].v && f[1].v === r[0].v, 'recently used: newest first', f.slice(0, 3).map((x) => x.v));
await page.click('.br-chip[data-f="all"]');
await page.press('#brQ', 'Escape'); if (await page.evaluate(() => document.querySelector('#brDlg').open)) await page.press('#brQ', 'Escape'); // the first Esc clears the search field
ok(!(await page.evaluate(() => document.querySelector('#brDlg').open)), 'Esc closes the browser');
await page.click('#pFav');
ok((await page.textContent('#pFav')) === '☆', '☆ in the bar removes the favourite');

// ---- an own preset renamed: favourites, recent and setlists follow it ----
await page.click('#pSaveAs'); await askOk('Môj zvuk');
await page.click('#pFav');
await page.click('#pSetlist'); await page.click('#slAdd'); await page.click('#slClose');
await page.click('#pRename'); await askOk('Nový názov');
const ls = await page.evaluate(() => ({ fav: JSON.parse(localStorage.getItem('gitamp.presetFav.v1')), rec: JSON.parse(localStorage.getItem('gitamp.presetRecent.v1')), sl: JSON.parse(localStorage.getItem('gitamp.setlists.v1')) }));
ok(ls.fav.some((x) => x.t === 'u' && x.name === 'Nový názov') && ls.rec[0].name === 'Nový názov' && ls.sl.lists[0].songs[0].preset.name === 'Nový názov' && (await page.textContent('#pFav')) === '★',
  'renaming an own preset: favourite, recent and setlist follow', ls);
await page.click('#pFind'); await page.click('.br-chip[data-f="own"]');
ok((await rows()).map((x) => x.name).join() === 'Nový názov', 'the browser shows own presets under “Moje”');
await page.screenshot({ path: path.join(shots, 'browse_page.png') });
await page.click('#brClose');

// ---- English ----
await page.evaluate(() => localStorage.setItem('vitrium.lang', 'en'));
await page.reload(); await page.waitForFunction(() => !!window.Vitrium);
await page.click('#pFind');
const tx = await page.evaluate(() => [document.querySelector('#brTitle').textContent, document.querySelector('#brQ').placeholder, document.querySelector('#brChips').innerText, document.querySelector('#brCount').textContent,
  ...['#pFav', '#pFind', '#pUndo', '#pRedo', '#pCmp'].map((s) => document.querySelector(s).title)].join(' | '));
ok(/Preset browser/.test(tx) && !/[áäčďéíĺľňóôŕšťúýž]/i.test(tx), 'the browser and the buttons in English', tx);
await page.fill('#brQ', 'clean');
ok((await rows()).length >= 3, 'English search finds “clean” presets');
await page.click('#brClose');
ok(errors.length === 0, 'no page errors', errors.slice(0, 5));
await browser.close();

// ---------- the app (Electron): the preset bar fits; screenshots ----------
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
    const size = (w, h) => app.evaluate(({ BrowserWindow }, [w, h]) => { const b = BrowserWindow.getAllWindows().find((x) => /\?live/.test(x.webContents.getURL())); b.setContentSize(w, h); }, [w, h]);
    const bar = () => win.evaluate(() => {
      const m = document.querySelector('.p-main'), kids = [...m.children].filter((e) => e.offsetParent);
      return { fits: kids.every((e) => e.getBoundingClientRect().right <= m.getBoundingClientRect().right + 0.5), oneRow: new Set(kids.map((e) => Math.round(e.getBoundingClientRect().top + e.getBoundingClientRect().height / 2))).size <= 2,
        pick: Math.round(document.querySelector('.p-pick').getBoundingClientRect().width), h: Math.round(document.querySelector('.presets').getBoundingClientRect().height), amp: Math.round(document.querySelector('.amp').getBoundingClientRect().height) };
    });
    for (const [w, h] of [[1500, 900], [1100, 800], [900, 800]]) {
      await size(w, h); await new Promise((r) => setTimeout(r, 300));
      const b = await bar();
      ok(b.fits && b.pick >= 160, `app ${w} px: the preset bar fits, the preset name keeps room`, b);
      if (w === 1100) await win.screenshot({ path: path.join(shots, 'browse_bar_app_1100.png') });
    }
    await size(1400, 880); await new Promise((r) => setTimeout(r, 300));
    const b0 = await bar();
    await win.locator('.amp [aria-label="Gain"]').focus(); await win.keyboard.press('ArrowUp'); await new Promise((r) => setTimeout(r, 500));
    await win.click('#pCmp'); await new Promise((r) => setTimeout(r, 100));
    const b1 = await bar();
    ok(b1.h === b0.h && b1.amp === b0.amp && b1.pick === b0.pick, 'app: compare on, nothing in the window changes size', { b0, b1 });
    await win.click('#pCmp');
    await win.click('#pFind'); await win.fill('#brQ', 'metal'); await win.press('#brQ', 'ArrowDown'); await win.press('#brQ', 'ArrowDown');
    await win.click('#brList .br-row:nth-child(2) .br-fav');
    await win.screenshot({ path: path.join(shots, 'browse_app.png') });
    await win.click('#brClose');
    ok(aerr.length === 0, 'app: no page errors', aerr.slice(0, 5));
  } catch (err) { ok(false, 'app part', err.message); }
  await app.close();
  fs.rmSync(ud, { recursive: true, force: true });
}
console.log(fails ? `${fails} browser check(s) failed` : 'ALL OK');
process.exit(fails ? 1 : 0);
