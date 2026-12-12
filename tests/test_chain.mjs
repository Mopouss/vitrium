// The signal chain in Vitrium.html (Chromium): pedal order by dragging and by keyboard, saved with the preset.
// Run: node tests/test_chain.mjs
import { createRequire } from 'module';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const here = path.dirname(fileURLToPath(import.meta.url));
const htmlPath = path.resolve(here, '..', 'Vitrium.html');
fs.mkdirSync(path.join(here, 'out'), { recursive: true });
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1500, height: 950 } });
const errors = [];
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
page.on('pageerror', (e) => errors.push(String(e)));
await page.goto('file://' + htmlPath);
await page.waitForFunction(() => !!window.Vitrium);

let fails = 0;
const ok = (cond, what, extra) => { console.log((cond ? 'ok   ' : 'FAIL ') + what + (extra !== undefined ? '  ' + JSON.stringify(extra) : '')); if (!cond) fails++; };
const st = () => page.evaluate(() => window.Vitrium.getState());
const domOrder = (row) => page.evaluate((row) => [...document.querySelectorAll(row + ' > .pedal:not(.looper)')].map((p) => [...p.classList].find((c) => c.startsWith('p-'))), row);
const dirty = () => page.textContent('#pDirty');

await page.evaluate(() => window.Vitrium.selectPreset('f:1'));
ok(JSON.stringify((await st()).order) === JSON.stringify({ pre: ['comp', 'wah', 'pitch', 'drive'], post: ['eq', 'doubler', 'mod', 'delay', 'reverb', 'freeze'] }), 'factory preset: standard order');
ok(JSON.stringify(await domOrder('#rowPre')) === JSON.stringify(['p-gate', 'p-comp', 'p-wah', 'p-pitch', 'p-drive']), 'pedals on screen in that order', await domOrder('#rowPre'));

// drag the Drive by its name in front of the Wah
await page.dragAndDrop('.p-drive .ptitle', '.p-wah', { targetPosition: { x: 20, y: 120 } });
let s = await st();
ok(JSON.stringify(s.order.pre) === JSON.stringify(['comp', 'drive', 'wah', 'pitch']), 'drag: drive now before the wah', s.order.pre);
ok(JSON.stringify(await domOrder('#rowPre')) === JSON.stringify(['p-gate', 'p-comp', 'p-drive', 'p-wah', 'p-pitch']), 'and on screen', await domOrder('#rowPre'));
ok((await dirty()) !== '', 'moving a pedal marks the preset changed');
ok(JSON.stringify((await page.evaluate(() => window.Vitrium.workletParams())).order.pre) === JSON.stringify(['comp', 'drive', 'wah', 'pitch']), 'the sound engine gets the order');
// the gate cannot be dragged and other rows do not take the pedal
ok(await page.evaluate(() => !document.querySelector('.p-gate .ptitle').draggable), 'the noise gate stays first (not draggable)');
await page.dragAndDrop('.p-comp .ptitle', '.p-delay', { targetPosition: { x: 20, y: 120 } });
ok(JSON.stringify((await st()).order.post) === JSON.stringify(['eq', 'doubler', 'mod', 'delay', 'reverb', 'freeze']), 'a pedal before the amp does not land after the cab');

// keyboard: Alt + arrows on the focused name
await page.focus('.p-rev .ptitle');
await page.keyboard.press('Alt+ArrowLeft'); await page.keyboard.press('Alt+ArrowLeft');
s = await st();
ok(JSON.stringify(s.order.post) === JSON.stringify(['eq', 'doubler', 'reverb', 'mod', 'delay', 'freeze']), 'Alt + left twice: reverb before the modulation', s.order.post);
ok(await page.evaluate(() => document.activeElement === document.querySelector('.p-rev .ptitle')), 'focus stays on the moved pedal');
await page.keyboard.press('Alt+ArrowRight');
ok(JSON.stringify((await st()).order.post) === JSON.stringify(['eq', 'doubler', 'mod', 'reverb', 'delay', 'freeze']), 'Alt + right: one step back');
ok(JSON.stringify(await domOrder('#rowPost')) === JSON.stringify(['p-eq', 'p-dbl', 'p-mod', 'p-rev', 'p-delay', 'p-frz']), 'post row on screen follows', await domOrder('#rowPost'));
ok(await page.evaluate(() => { const r = document.querySelector('#rowPost'); return r.lastElementChild.classList.contains('master') && r.children[r.children.length - 2].classList.contains('looper'); }), 'looper and volume stay at the end');
await page.screenshot({ path: path.join(here, 'out', 'chain_order.png') });

// saved with the preset, back to standard on a factory preset
await page.click('#pSaveAs'); await page.fill('#dlgInput', 'Order test'); await page.click('#dlgOk');
const uVal = await page.evaluate(() => document.querySelector('#presetSel').value);
await page.evaluate(() => window.Vitrium.selectPreset('f:2'));
ok(JSON.stringify((await domOrder('#rowPre'))) === JSON.stringify(['p-gate', 'p-comp', 'p-wah', 'p-pitch', 'p-drive']), 'factory preset: standard order on screen again');
await page.evaluate((v) => window.Vitrium.selectPreset(v), uVal);
s = await st();
ok(JSON.stringify(s.order) === JSON.stringify({ pre: ['comp', 'drive', 'wah', 'pitch'], post: ['eq', 'doubler', 'mod', 'reverb', 'delay', 'freeze'] }), 'own preset brings its order back', s.order);
ok(JSON.stringify(await domOrder('#rowPre')) === JSON.stringify(['p-gate', 'p-comp', 'p-drive', 'p-wah', 'p-pitch']), 'and the screen too');
await page.click('#pDel'); await page.click('#dlgOk');

// ---- dual amp: B on / off, the head edits A or B, Mix A-B, polarity, presets and scenes, MIDI
await page.evaluate(() => window.Vitrium.selectPreset('f:1'));
const ampH0 = await page.evaluate(() => document.querySelector('.amp').getBoundingClientRect().height);
const selTxt = () => page.evaluate(() => [...document.querySelectorAll('.models button.sel')].map((b) => b.textContent).join('|'));
const wp = () => page.evaluate(() => window.Vitrium.workletParams().amp2);
s = await st();
ok(s.amp2 && s.amp2.on === false && (await wp()).on === false, 'a factory preset: one amp');
ok(await page.evaluate(() => document.querySelector('.dual-ab').hidden && document.querySelector('.dual-mix').hidden), 'A | B and Mix hidden while B is off');
const a0 = { model: s.amp.model, gain: s.amp.gain, sel: await selTxt() };
await page.click('.dual-on');
s = await st();
ok(s.amp2.on && (await page.$('.amp.editB')) && (await page.textContent('.dual-ab button.sel')) === 'B', 'Two amps on: the head now edits B');
ok((await selTxt()) !== a0.sel && (await page.$$('.models button.sel')).length === 1, 'the model buttons show the model of B', await selTxt());
await page.click('.models button:has-text("Modern 51")');
await page.locator('.amp [aria-label="Gain"]').focus(); await page.keyboard.press('ArrowUp'); await page.keyboard.press('ArrowUp');
s = await st();
ok(s.amp2.model === 'm51' && s.amp.model === a0.model, 'a model picked for B leaves A alone', [s.amp.model, s.amp2.model]);
ok(s.amp2.gain > 5 && s.amp.gain === a0.gain, 'Gain of B moves, Gain of A stays', [s.amp.gain, s.amp2.gain]);
await page.click('.dual-ab button:has-text("A")');
ok(!(await page.$('.amp.editB')) && (await selTxt()) === a0.sel, 'tab A: the head shows A again');
ok(await page.evaluate((g) => document.querySelector('.amp [aria-label="Gain"] .k-v').textContent === g.toFixed(1), a0.gain), 'and the Gain knob shows A');
await page.evaluate(() => { const m = document.querySelector('.dual-mix input'); m.value = 30; m.dispatchEvent(new Event('input')); });
ok((await st()).amp2.mix === 30 && (await page.textContent('.dual-v')) === '70 / 30', 'Mix A-B 70 / 30', await page.textContent('.dual-v'));
await page.click('.dual-inv');
let w2 = await wp();
ok(w2.on && w2.model === 'm51' && w2.mix === 30 && w2.inv === true, 'the sound engine gets amp B, its Mix and Ø', w2);
ok((await page.evaluate(() => document.querySelector('.amp').getBoundingClientRect().height)) === ampH0, 'the amp panel keeps its height with two amps', ampH0);
await page.locator('.amp').screenshot({ path: path.join(here, 'out', 'dual_amp.png') });
// scenes: B only in scene B; the model of B belongs to the whole preset
await page.evaluate(() => window.Vitrium.sceneGo(1));
await page.click('.dual-on'); // off in scene B
await page.evaluate(() => window.Vitrium.sceneGo(0));
ok((await st()).amp2.on === true, 'scene A: two amps');
await page.evaluate(() => window.Vitrium.sceneGo(1));
s = await st();
ok(s.amp2.on === false && s.amp2.model === 'm51', 'scene B: amp B off, its model kept');
await page.evaluate(() => window.Vitrium.sceneGo(0));
// saved with the preset; a factory preset is one amp again
await page.click('#pSaveAs'); await page.fill('#dlgInput', 'Dual test'); await page.click('#dlgOk');
const dVal = await page.evaluate(() => document.querySelector('#presetSel').value);
await page.evaluate(() => window.Vitrium.selectPreset('f:2'));
ok((await st()).amp2.on === false, 'another factory preset: one amp');
await page.evaluate((v) => window.Vitrium.selectPreset(v), dVal);
s = await st();
ok(s.amp2.on && s.amp2.model === 'm51' && s.amp2.mix === 30 && s.amp2.inv, 'own preset brings amp B back', s.amp2);
// MIDI: an expression pedal morphs A -> B, a switch turns B off without moving the head to B
await page.evaluate(() => window.Vitrium.midiLearn('v:ampmix')); await page.evaluate(() => window.Vitrium.midiIn(0xb0, 30, 0));
await page.evaluate(() => window.Vitrium.midiIn(0xb0, 30, 127));
await page.waitForTimeout(100);
ok((await st()).amp2.mix === 100 && (await page.textContent('.dual-v')) === 'B', 'MIDI pedal: Mix all the way to B', [(await st()).amp2.mix, await page.textContent('.dual-v')]);
await page.evaluate(() => window.Vitrium.midiLearn('sw:amp2')); await page.evaluate(() => window.Vitrium.midiIn(0x90, 50, 100));
await page.evaluate(() => window.Vitrium.midiIn(0x90, 50, 100));
ok((await st()).amp2.on === false && !(await page.$('.amp.editB')), 'MIDI switch: amp B off');
await page.evaluate((v) => window.Vitrium.selectPreset(v), dVal);
await page.click('#pDel'); await page.click('#dlgOk');
await page.evaluate(() => localStorage.removeItem('gitamp.midi.v1'));

ok(errors.length === 0, 'no page errors', errors);
await browser.close();
console.log(fails ? `${fails} FAILED` : 'ALL OK');
process.exit(fails ? 1 : 0);
