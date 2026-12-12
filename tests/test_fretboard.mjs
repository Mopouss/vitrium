// Fretboard with scales (src/fretboard.js), in Electron: the "Stupnice" button in the player bar opens the panel above it,
// every note of the scale is on the neck (counted against music theory for each scale / key / tuning), the root is marked,
// intervals label right, the choice is remembered, "Podľa skladby" without a song says what to do, the fake sound card's
// A2 lights up on the neck as "in the scale", and opening the panel moves nothing else on the page.
// Run: node tests/test_fretboard.mjs [--shot=file.png]
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { _electron } = require('playwright');
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const appDir = path.join(root, 'app'), ud = fs.mkdtempSync(path.join(os.tmpdir(), 'vitrium-test-ud-'));
const errors = [], ok = (c, m, x) => { if (!c) errors.push(m + (x !== undefined ? ' ' + JSON.stringify(x) : '')); };
const SC = { pentm: [0, 3, 5, 7, 10], pentM: [0, 2, 4, 7, 9], blues: [0, 3, 5, 6, 7, 10], major: [0, 2, 4, 5, 7, 9, 11], dorian: [0, 2, 3, 5, 7, 9, 10], harm: [0, 2, 3, 5, 7, 8, 11] };
const TU = { std: [40, 45, 50, 55, 59, 64], dropd: [38, 45, 50, 55, 59, 64], bass: [28, 33, 38, 43] };
const want = (rootN, sc, tu) => { let n = 0, r = 0; for (const o of TU[tu]) for (let f = 0; f <= 22; f++) { const iv = (((o + f - rootN) % 12) + 12) % 12; if (SC[sc].includes(iv)) { n++; if (!iv) r++; } } return [n, r]; };

const app = await _electron.launch({ executablePath: require(path.join(appDir, 'node_modules', 'electron')), args: [appDir, '--fake-audio', '--user-data-dir=' + ud] });
let page = null;
for (let i = 0; i < 200 && !page; i++) { page = app.windows().find((x) => /\?live/.test(x.url())); if (!page) await new Promise((r) => setTimeout(r, 100)); }
const perr = []; page.on('pageerror', (e) => perr.push(String(e)));
await page.waitForFunction(() => window.Vitrium && window.Vitrium.liveConnected(), null, { timeout: 20000 });
await page.evaluate(() => localStorage.setItem('vitrium.lang', 'sk')); await page.reload();
await page.waitForFunction(() => window.Vitrium && window.Vitrium.liveConnected(), null, { timeout: 20000 });
await page.waitForTimeout(700);
if (await page.evaluate(() => !document.querySelector('#settings').hidden)) { await page.click('#setClose'); await page.waitForTimeout(300); }
await app.evaluate(({ BrowserWindow }) => { const b = BrowserWindow.getAllWindows().find((x) => /\?live/.test(x.webContents.getURL())); b.setContentSize(1500, 900); });
await page.waitForTimeout(300);
const rects = () => page.evaluate(() => ['.amp', '#flow', '#player', '.top'].map((s) => { const r = document.querySelector(s)?.getBoundingClientRect(); return r ? [Math.round(r.width), Math.round(r.height)] : null; }));
await page.click('#playerBtn'); await page.waitForTimeout(300);
const before = await rects();
await page.click('#plScales'); await page.waitForTimeout(300);
const vis = await page.evaluate(() => { const p = document.querySelector('#fbPanel'), r = p.getBoundingClientRect(), pl = document.querySelector('#player').getBoundingClientRect(); return { shown: !p.hidden, above: r.bottom <= pl.top + 1, w: r.width, h: r.height }; });
ok(vis.shown && vis.above && vis.h > 150 && vis.h < 330, 'the panel opens above the player bar', vis);
ok(JSON.stringify(await rects()) === JSON.stringify(before), 'opening it resizes nothing else', [before, await rects()]);
const count = () => page.evaluate(() => [document.querySelectorAll('#fbNeck .fb-dot:not(.out)').length, document.querySelectorAll('#fbNeck .fb-dot.root').length, document.querySelectorAll('#fbNeck .fb-str').length]);
const setSel = async (id, v) => { await page.selectOption(id, v); await page.waitForTimeout(80); };
await setSel('#fbTune', 'std'); await setSel('#fbRoot', '9'); await setSel('#fbScale', 'pentm');
let c = await count(), w = want(9, 'pentm', 'std');
ok(c[0] === w[0] && c[1] === w[1] && c[2] === 6, 'A minor pentatonic, standard tuning', [c, w]);
for (const [r, sc, tu] of [[4, 'blues', 'std'], [7, 'major', 'dropd'], [2, 'dorian', 'std'], [0, 'harm', 'bass'], [11, 'pentM', 'std']]) {
  await setSel('#fbTune', tu); await setSel('#fbRoot', String(r)); await setSel('#fbScale', sc);
  c = await count(); w = want(r, sc, tu);
  ok(c[0] === w[0] && c[1] === w[1] && c[2] === TU[tu].length, `${r} ${sc} ${tu}`, [c, w]);
}
await setSel('#fbTune', 'std'); await setSel('#fbRoot', '9'); await setSel('#fbScale', 'pentm');
const labels = () => page.evaluate(() => [...new Set([...document.querySelectorAll('#fbNeck .fb-dot:not(.out) text')].map((t) => t.textContent))].sort().join(' '));
ok(await labels() === 'A C D E G', 'note names of A minor pentatonic', await labels());
await page.click('#fbLab'); await page.waitForTimeout(80);
ok(await labels() === '1 4 5 b3 b7', 'intervals', await labels());
ok((await page.textContent('#fbLab')) === 'Intervaly', 'the label button says Intervaly');
await page.click('#fbLab');
await page.click('#fbSong'); await page.waitForTimeout(80);
ok(/Najprv/.test(await page.textContent('#fbNow')), 'Podľa skladby without a song explains', await page.textContent('#fbNow'));
ok(JSON.parse(await page.evaluate(() => localStorage.getItem('gitamp.fretboard.v1'))).scale === 'pentm', 'the choice is saved');
// the fake card plays A2: with sound on, A lights up
await page.click('#powerBtn');
await page.waitForFunction(() => window.Vitrium.isRunning(), null, { timeout: 10000 });
await page.waitForFunction(() => document.querySelector('#fbNeck .fb-dot.exact'), null, { timeout: 8000 }).catch(() => {});
const now = await page.evaluate(() => [document.querySelector('#fbNow').textContent, document.querySelectorAll('#fbNeck .fb-dot.now').length, document.querySelectorAll('#fbNeck .fb-dot.exact').length]);
ok(/^Hráš A – základný tón/.test(now[0]) && now[1] > 3 && now[2] >= 1, 'the played A2 shows on the neck', now);
await setSel('#fbRoot', '2'); await setSel('#fbScale', 'major'); // D major: A is in it
await page.waitForTimeout(250);
ok(/v stupnici/.test(await page.textContent('#fbNow')), 'A is in D major', await page.textContent('#fbNow'));
await setSel('#fbRoot', '3'); // Eb major: A is not
await page.waitForTimeout(250);
const out = await page.evaluate(() => [document.querySelector('#fbNow').textContent, document.querySelector('#fbNow').classList.contains('out'), document.querySelectorAll('#fbNeck .fb-dot.out').length]);
ok(/mimo stupnice/.test(out[0]) && out[1] && out[2] > 3, 'A is outside Eb major, shown as out', out);
await setSel('#fbRoot', '9'); await setSel('#fbScale', 'pentm');
await page.waitForTimeout(250);
const shot = process.argv.find((a) => a.startsWith('--shot='));
if (shot) await page.screenshot({ path: shot.slice(7) });
await page.click('.fb-x'); await page.waitForTimeout(150);
ok(await page.evaluate(() => document.querySelector('#fbPanel').hidden && !document.body.classList.contains('fb-open')), 'closes');
// the helper finds it and opens it
await page.click('#helpBtn');
await page.fill('.hp-q', 'kde nájdem pentatoniku na hmatníku'); await page.keyboard.press('Enter'); await page.waitForTimeout(300);
ok(await page.locator('.hp-msg.last .hp-card').first().getAttribute('data-id') === 'scales', 'helper: the scales topic answers');
ok(!perr.length, 'page errors ' + perr.join(' | '));
await app.close();
if (errors.length) { console.log(errors.join('\n')); process.exit(1); }
console.log('ALL OK');
