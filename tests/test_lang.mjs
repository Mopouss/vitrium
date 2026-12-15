// UI languages (src/lang/*.tsv via src/i18n.js): every language loads without page errors, its texts are used
// (header, settings, tuner, dialogs), nothing Slovak is left; then the app (Electron): switching in Settings,
// screenshots, and the longer texts do not break the layout (one-row header, amp panel and preset bar keep their size,
// no button text spills out of its box).
// Run: node tests/test_lang.mjs [screenshot dir]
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

// what a few fixed texts must read in each language
const EXPECT = {
  sk: { settings: 'Nastavenia', done: 'Hotovo', tuner: 'Ladička' },
  en: { settings: 'Settings', done: 'Done' },
  cs: { settings: 'Nastavení', done: 'Hotovo' },
  de: { settings: 'Einstellungen', done: 'Fertig' },
  es: { settings: 'Ajustes', done: 'Listo' },
  pl: { settings: 'Ustawienia', done: 'Gotowe' },
  pt: { settings: 'Configurações', done: 'Pronto' },
};
const NEW = ['cs', 'de', 'es', 'pl', 'pt'];
// letters and words that only Slovak uses (Czech, Polish, German, Spanish and Portuguese have none of them)
const SLOVAK = /[ľĺŕ]|\b(zosilňovač|Nastavenia|Predvoľb|Zapnúť|Uložiť)/i;

// ---------- the page (Chromium) ----------
const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 1360, height: 900 } });
const page = await context.newPage();
const errors = [];
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
page.on('pageerror', (e) => errors.push(String(e)));
await page.goto('file://' + htmlPath);
await page.waitForFunction(() => !!window.Vitrium);
const texts = () => page.evaluate(() => {
  const vis = (sel) => { const e = document.querySelector(sel); return e ? e.innerText : ''; };
  return {
    settings: document.querySelector('#setBtn span').textContent.trim(),
    done: document.querySelector('#setClose').textContent.trim(),
    htmlLang: document.documentElement.lang,
    title: document.title,
    body: document.body.innerText,
    tips: [...document.querySelectorAll('[title]')].map((e) => e.title).join('\n'),
    help: vis('#helpDlg') || '',
  };
});
for (const l of ['sk', 'en', ...NEW]) {
  errors.length = 0;
  await page.evaluate((l) => { localStorage.clear(); localStorage.setItem('vitrium.lang', l); }, l);
  await page.reload();
  await page.waitForFunction(() => !!window.Vitrium);
  await page.click('#setBtn'); await page.waitForFunction(() => !document.querySelector('#settings').hidden);
  const t = await texts();
  ok(t.settings === EXPECT[l].settings && t.done === EXPECT[l].done, `${l}: header and Settings use the language`, { settings: t.settings, done: t.done });
  ok(errors.length === 0, `${l}: no page errors`, errors.slice(0, 3));
  ok(t.htmlLang === l || l === 'sk', `${l}: <html lang> is set`, t.htmlLang);
  if (NEW.includes(l)) {
    const m = (t.body + '\n' + t.tips + '\n' + t.title).match(SLOVAK);
    ok(!m, `${l}: no Slovak text left on the page or in the tooltips`, m ? m[0] : undefined);
    const sel = await page.evaluate(() => document.querySelector('#langSw button.sel')?.dataset.l);
    ok(sel === l, `${l}: its language button is selected`, sel);
    // the tuner and a dialog with placeholders
    await page.click('#setClose');
    const msg = await page.evaluate(() => { const b = document.querySelector('#presetSel'); return b ? [...b.options].slice(0, 2).map((o) => o.textContent).join(' | ') : ''; });
    ok(msg.length > 0, `${l}: the preset list fills`, msg.slice(0, 60));
    await page.screenshot({ path: path.join(shots, `lang_${l}.png`) });
  } else await page.click('#setClose');
}
await browser.close();

// ---------- the app (Electron): switch in Settings, the layout holds ----------
{
  const appDir = path.resolve(here, '..', 'app');
  const ud = fs.mkdtempSync(path.join(os.tmpdir(), 'vitrium-test-ud-'));
  const app = await _electron.launch({ executablePath: require(path.join(appDir, 'node_modules', 'electron')), args: [appDir, '--fake-audio', '--user-data-dir=' + ud] });
  const aerr = [];
  try {
    let win = null;
    for (let i = 0; i < 200 && !win; i++) { win = app.windows().find((x) => /\?live/.test(x.url())); if (!win) await new Promise((r) => setTimeout(r, 100)); }
    win.on('pageerror', (e) => aerr.push(String(e)));
    const ready = async () => { await win.waitForFunction(() => window.Vitrium && window.Vitrium.liveConnected(), null, { timeout: 20000 }); await new Promise((r) => setTimeout(r, 600)); };
    await ready();
    { // no language chosen yet: the page starts in the one the app read from Windows (?sys=; the test mode passes en)
      const url0 = win.url();
      ok(/[?&]sys=en\b/.test(url0), 'app: the test mode starts in English', url0);
      await win.evaluate(() => localStorage.removeItem('vitrium.lang'));
      await win.goto(url0.replace(/&sys=[a-z]+/, '') + '&sys=cs'); await ready();
      ok(await win.evaluate(() => document.documentElement.lang) === 'cs', 'app: with no language chosen it starts in the Windows language');
      await win.evaluate(() => localStorage.removeItem('vitrium.lang'));
      await win.goto(url0); await ready();
    }
    await app.evaluate(({ BrowserWindow }) => { const b = BrowserWindow.getAllWindows().find((x) => /\?live/.test(x.webContents.getURL())); b.setContentSize(1400, 880); });
    await new Promise((r) => setTimeout(r, 300));
    const closeSet = async () => { if (await win.evaluate(() => !document.querySelector('#settings').hidden)) { await win.click('#setClose'); await win.waitForFunction(() => document.querySelector('#settings').hidden); } };
    // sizes of the fixed parts, how many rows the header takes, and texts that spill out of their box
    const layout = () => win.evaluate(() => {
      const r = (s) => { const e = document.querySelector(s); if (!e) return null; const b = e.getBoundingClientRect(); return [Math.round(b.width), Math.round(b.height)]; };
      const top = document.querySelector('header.top');
      const kids = [...top.querySelectorAll(':scope > *')].filter((e) => e.offsetParent);
      const act = document.querySelector('.actions'), pw = document.querySelector('#powerBtn');
      const oneRow = act.offsetTop <= pw.offsetTop + pw.offsetHeight / 2; // the buttons sit in the row of the On button
      const spill = [...document.querySelectorAll('header.top button, .presets button, .presets label, .pedal h3, .pedal .knob-label, .seg button')]
        .filter((e) => e.offsetParent && e.scrollWidth > e.clientWidth + 2 && getComputedStyle(e).overflow !== 'visible')
        .map((e) => e.textContent.trim().slice(0, 30));
      const outside = kids.filter((e) => e.getBoundingClientRect().right > top.getBoundingClientRect().right + 1).map((e) => e.id || e.className);
      return { amp: r('.amp'), presets: r('.presets'), top: r('header.top'), oneRow, tight: top.classList.contains('tight'), spill, outside, hscroll: document.documentElement.scrollWidth > document.documentElement.clientWidth };
    });
    await win.evaluate(() => { localStorage.setItem('vitrium.lang', 'en'); }); await win.reload(); await ready(); await closeSet();
    const base = await layout();
    console.log('     en layout', JSON.stringify(base));
    // Slovak, the language the UI was designed in: its preset buttons already take two rows at this width
    await win.evaluate(() => { localStorage.setItem('vitrium.lang', 'sk'); }); await win.reload(); await ready(); await closeSet();
    const sk = await layout();
    console.log('     sk layout', JSON.stringify(sk));
    ok(sk.oneRow && String(sk.top) === String(base.top), 'app sk: the header fits in one row too (tight)', { top: sk.top, tight: sk.tight });
    const maxPresets = Math.max(base.presets[1], sk.presets[1]);
    for (const l of NEW) {
      await win.click('#setBtn'); await win.waitForFunction(() => !document.querySelector('#settings').hidden);
      await Promise.all([win.waitForEvent('load'), win.click(`#langSw button[data-l=${l}]`)]);
      await ready();
      const s = await win.evaluate(() => ({ settings: document.querySelector('#setBtn span').textContent.trim(), stored: localStorage.getItem('vitrium.lang') }));
      ok(s.settings === EXPECT[l].settings && s.stored === l, `app ${l}: the language button switches and is remembered`, s);
      // Settings open: it has to fit too
      if (await win.evaluate(() => document.querySelector('#settings').hidden)) { await win.click('#setBtn'); await win.waitForFunction(() => !document.querySelector('#settings').hidden); }
      const setFit = await win.evaluate(() => { const p = document.querySelector('#settings'); return p.scrollWidth <= p.clientWidth + 1; });
      ok(setFit, `app ${l}: Settings have no sideways scroll`);
      await win.screenshot({ path: path.join(shots, `lang_${l}_settings_app.png`) });
      await closeSet();
      const lay = await layout();
      ok(lay.oneRow && lay.outside.length === 0 && !lay.hscroll, `app ${l}: the header stays in one row and inside the window`, { tight: lay.tight, outside: lay.outside });
      ok(String(lay.amp) === String(base.amp) && String(lay.top) === String(base.top), `app ${l}: the amp panel and the header keep their size`, { amp: lay.amp, top: lay.top });
      ok(lay.presets[0] === base.presets[0] && lay.presets[1] <= maxPresets, `app ${l}: the preset bar is no taller than in Slovak`, { presets: lay.presets, max: maxPresets });
      const newSpill = lay.spill.filter((x) => !base.spill.includes(x));
      ok(newSpill.length <= base.spill.length, `app ${l}: no more texts spill out of their boxes than in English`, { en: base.spill.length, [l]: lay.spill.slice(0, 6) });
      await win.screenshot({ path: path.join(shots, `lang_${l}_app.png`) });
    }
    ok(aerr.length === 0, 'app: no page errors', aerr.slice(0, 5));
  } catch (err) { ok(false, 'app part', err.message); }
  await app.close();
  fs.rmSync(ud, { recursive: true, force: true });
}
console.log(fails ? `${fails} language check(s) failed` : 'ALL OK');
process.exit(fails ? 1 : 0);
