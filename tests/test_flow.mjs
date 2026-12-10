// The signal chain strip above the pedals (src/chain.js) in Vitrium.html (Chromium). Run: node tests/test_flow.mjs
import { createRequire } from 'module';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const here = path.dirname(fileURLToPath(import.meta.url));
const htmlPath = path.resolve(here, '..', 'Vitrium.html');
const out = path.join(here, 'out'); fs.mkdirSync(out, { recursive: true });
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1400, height: 880 } });
const errors = [];
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
page.on('pageerror', (e) => errors.push(String(e)));
await page.goto('file://' + htmlPath);
await page.waitForFunction(() => !!window.Vitrium && !!document.querySelector('#flow .fl-it'));

let fails = 0;
const ok = (cond, what, extra) => { console.log((cond ? 'ok   ' : 'FAIL ') + what + (extra !== undefined ? '  ' + JSON.stringify(extra) : '')); if (!cond) fails++; };
const st = () => page.evaluate(() => window.Vitrium.getState());
const ids = () => page.evaluate(() => [...document.querySelectorAll('#flow .fl-it')].map((e) => e.dataset.id));
const sizes = () => page.evaluate(() => [...document.querySelectorAll('.pedal, .amp, .master')].map((e) => { const r = e.getBoundingClientRect(); return Math.round(r.width) + 'x' + Math.round(r.height); }).join(' '));

await page.evaluate(() => window.Vitrium.selectPreset('f:1'));
await page.waitForTimeout(300);
let s = await st();
let l = await ids();
ok(l[0] === 'in' && l[l.length - 1] === 'out' && l.includes('amp') && l.includes('cab') && l.includes('looper'), 'the strip runs from input to output', l);
ok(l.indexOf('gate') < l.indexOf('amp') && l.indexOf('amp') < l.indexOf('cab') && l.indexOf('cab') < l.indexOf('reverb'), 'gate before the amp, cab before the post pedals');
ok(l[1] === 'gate', 'input, then the gate');
const fit = await page.evaluate(() => { const f = document.querySelector('#flow'); return [f.scrollWidth, f.clientWidth, f.getBoundingClientRect().height]; });
ok(fit[0] <= fit[1] && fit[2] === 46, 'fits one row at 1400 px, 46 px high', fit);

// on / off from the strip
const drive0 = s.drive.on;
await page.click('#flow .fl-it[data-id="drive"] .fl-led');
s = await st();
ok(s.drive.on === !drive0, 'the dot switches the pedal');
ok(await page.evaluate(() => document.querySelector('#flow .fl-it[data-id="drive"] .fl-led').getAttribute('aria-pressed')) === String(!drive0)
  && await page.evaluate(() => document.querySelector('.p-drive .led').classList.contains('on')) === !drive0, 'the strip and the pedal show the same');
await page.click('.p-drive .fs');
ok(await page.evaluate(() => document.querySelector('#flow .fl-it[data-id="drive"] .fl-led').getAttribute('aria-pressed')) === String(drive0), 'the pedal footswitch updates the strip');

// jump
const size0 = await sizes();
await page.click('#flow .fl-it[data-id="reverb"] .fl-name');
await page.waitForTimeout(900);
const vis = await page.evaluate(() => { const r = document.querySelector('.p-rev').getBoundingClientRect(); return [Math.round(r.top), Math.round(r.bottom), innerHeight, document.querySelector('.p-rev').classList.contains('fl-flash')]; });
ok(vis[0] >= 0 && vis[1] <= vis[2] && vis[3], 'a click scrolls to the pedal and lights it up', vis);
const top = await page.evaluate(() => Math.round(document.querySelector('#flow').getBoundingClientRect().top));
ok(top === 8, 'the strip stays at the top while scrolled', top);
ok(await page.evaluate(() => document.querySelector('#flow .fl-it[data-id="reverb"]').classList.contains('seen')), 'parts on screen are marked');
ok((await sizes()) === size0, 'the strip changes the size of no pedal and not the amp');
await page.screenshot({ path: path.join(out, 'flow_scrolled.png') });

// order: Alt + arrows on a name, the same as on the pedal
const pre0 = (await ids()).filter((x) => ['comp', 'wah', 'pitch', 'drive'].includes(x));
await page.focus('#flow .fl-it[data-id="' + pre0[0] + '"] .fl-name');
await page.keyboard.press('Alt+ArrowRight');
s = await st();
const pre1 = (await ids()).filter((x) => ['comp', 'wah', 'pitch', 'drive'].includes(x));
ok(pre1[1] === pre0[0] && s.order.pre.join() === pre1.join(), 'Alt + → moves the pedal in the strip and in the preset', pre1);
const onPage = await page.evaluate(() => [...document.querySelectorAll('#rowPre .pedal')].map((p) => p.className.match(/p-(\w+)/)[1]));
ok(onPage.slice(1).join() === pre1.join(), 'the pedals on the page follow', onPage);
ok(await page.evaluate(() => document.activeElement && document.activeElement.closest('.fl-it') && document.activeElement.closest('.fl-it').dataset.id) === pre0[0], 'focus stays on the moved name');

// drag and drop
const post0 = (await ids()).filter((x) => ['eq', 'doubler', 'mod', 'delay', 'reverb'].includes(x));
await page.dragAndDrop(`#flow .fl-it[data-id="${post0[4]}"] .fl-name`, `#flow .fl-it[data-id="${post0[0]}"]`, { targetPosition: { x: 3, y: 10 } });
const post1 = (await ids()).filter((x) => ['eq', 'doubler', 'mod', 'delay', 'reverb'].includes(x));
ok(post1[0] === post0[4], 'dragging a name reorders the pedals after the cab', post1);

// dual amp and cab labels
await page.evaluate(() => window.Vitrium.selectPreset([...document.querySelectorAll('#presetSel option')].find((o) => /Double track/.test(o.textContent)).value));
await page.waitForTimeout(300);
const ampTxt = await page.textContent('#flow .fl-it[data-id="amp"]');
ok(/Jazz Clean ×2/.test(ampTxt), 'the same amp twice shows as ×2', ampTxt);

// themes and languages: still one row of 46 px, nothing outside the strip moves
for (const [lang, theme] of [['sk', 'glass'], ['de', 'dark'], ['en', 'gothic']]) {
  await page.evaluate((l) => localStorage.setItem('vitrium.lang', l), lang);
  await page.reload();
  await page.waitForFunction(() => !!document.querySelector('#flow .fl-it'));
  await page.evaluate((t) => { document.documentElement.dataset.theme = t; }, theme);
  await page.waitForTimeout(200);
  const r = await page.evaluate(() => { const f = document.querySelector('#flow'); return [f.getBoundingClientRect().height, f.scrollWidth > f.clientWidth, [...f.querySelectorAll('.fl-name')].map((n) => n.textContent).join(' › ')]; });
  ok(r[0] === 46, `${lang} / ${theme}: one row`, r);
  await page.locator('#flow').screenshot({ path: path.join(out, `flow_${lang}_${theme}.png`) });
}
ok(errors.length === 0, 'no page errors', errors);
await browser.close();
console.log(fails ? fails + ' FAILED' : 'ALL OK');
process.exit(fails ? 1 : 0);
