// Scenes A-D of a preset and the spillover setting in Vitrium.html (Chromium). Run: node tests/test_scenes.mjs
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
const page = await browser.newPage({ viewport: { width: 1360, height: 900 } });
const errors = [];
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
page.on('pageerror', (e) => errors.push(String(e)));
await page.goto('file://' + htmlPath);
await page.waitForFunction(() => !!window.Vitrium);

let fails = 0;
const ok = (cond, what, extra) => { console.log((cond ? 'ok   ' : 'FAIL ') + what + (extra !== undefined ? '  ' + JSON.stringify(extra) : '')); if (!cond) fails++; };
const st = () => page.evaluate(() => window.Vitrium.getState());
const btn = (i) => page.locator('#pScenes button').nth(i);
const cls = (i) => btn(i).getAttribute('class');
const dirty = () => page.textContent('#pDirty');
const knob = (lab) => `.amp [aria-label="${lab}"]`;

await page.evaluate(() => window.Vitrium.selectPreset('f:1'));
let s = await st();
ok(s.scenes.cur === 0 && !s.scenes.list.length, 'a factory preset starts in scene A with no other scenes');
ok(/pri/.test(await cls(0)) && /empty/.test(await cls(1)) && /empty/.test(await cls(3)), 'A is lit, B-D look empty');

// B starts as a copy, then gets its own sound
const a0 = { delay: s.delay.on, gain: s.amp.gain, model: s.amp.model, thresh: s.gate.thresh };
await btn(1).click();
s = await st();
ok(s.scenes.cur === 1 && s.delay.on === a0.delay && s.amp.gain === a0.gain, 'B is a copy of A');
ok((await dirty()) !== '', 'a new scene marks the preset changed');
await page.click('.p-delay .fs');
await page.evaluate(() => { window.Vitrium.getState().amp.gain = 9.5; });
await page.locator(knob('Gain')).focus(); await page.keyboard.press('ArrowUp'); // through the UI, like a player
const bGain = (await st()).amp.gain;
await btn(0).click();
s = await st();
ok(s.scenes.cur === 0 && s.delay.on === a0.delay && s.amp.gain === a0.gain, 'back to A: delay and Gain as they were', { d: s.delay.on, g: s.amp.gain });
ok(await page.evaluate(() => document.querySelector('.amp [aria-label="Gain"] .k-v').textContent) === a0.gain.toFixed(1), 'the knob on screen shows A');
await btn(1).click();
s = await st();
ok(s.delay.on === !a0.delay && s.amp.gain === bGain, 'B again: its own delay and Gain', { d: s.delay.on, g: s.amp.gain });

// the amp model and the gate threshold belong to the whole preset
await page.click('.models button:has-text("Modern 51")');
await btn(0).click();
s = await st();
ok(s.amp.model === 'm51', 'amp model is the same in every scene', s.amp.model);
ok(s.gate.thresh === a0.thresh, 'gate threshold untouched by scenes');
ok(!('scenes' in (await page.evaluate(() => window.Vitrium.workletParams()))), 'the sound engine gets no scene copies');

// rename by double-click
await btn(1).dblclick();
await page.fill('#dlgInput', 'Sólo'); await page.click('#dlgOk');
ok((await st()).scenes.names[1] === 'Sólo' && /Sólo/.test(await btn(1).getAttribute('title')), 'double-click renames the scene');

// save as an own preset, leave it, come back: the scenes come along
await page.evaluate(() => window.Vitrium.sceneGo(1));
await page.click('#pSaveAs'); await page.fill('#dlgInput', 'Scene test'); await page.click('#dlgOk');
const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('gitamp.presets.v1')).find((p) => p.name === 'Scene test'));
ok(saved && saved.params.scenes && saved.params.scenes.cur === 1 && saved.params.scenes.list.filter(Boolean).length === 2, 'saved preset carries 2 scenes', saved && saved.params.scenes && saved.params.scenes.cur);
const uVal = await page.evaluate(() => document.querySelector('#presetSel').value);
await page.evaluate(() => window.Vitrium.selectPreset('f:2'));
ok((await st()).scenes.list.length === 0, 'another preset: no scenes');
await page.evaluate((v) => window.Vitrium.selectPreset(v), uVal);
s = await st();
ok(s.scenes.cur === 1 && s.delay.on === !a0.delay && s.amp.gain === bGain && s.amp.model === 'm51', 'own preset back: scene B, its sound');
await btn(0).click();
s = await st();
ok(s.delay.on === a0.delay && s.amp.gain === a0.gain && (await dirty()) === '', 'scene A of the saved preset; switching is no change');

// MIDI: next scene goes only through scenes that exist; a scene switch from a MIDI note
await page.evaluate(() => window.Vitrium.midiLearn('a:scenenext'));
await page.evaluate(() => window.Vitrium.midiIn(0x90, 40, 100));
ok((await st()).scenes.cur === 0, 'learning does not switch');
await page.evaluate(() => window.Vitrium.midiIn(0x90, 40, 100));
ok((await st()).scenes.cur === 1, 'MIDI next scene: A -> B');
await page.evaluate(() => window.Vitrium.midiIn(0x90, 40, 100));
ok((await st()).scenes.cur === 0, 'MIDI next scene: B -> A (C, D are empty)');
ok(/Scen|Scén/.test(await page.textContent('#status')), 'status names the scene', await page.textContent('#status'));

// spillover setting reaches the sound engine
ok(await page.evaluate(() => window.Vitrium.workletParams().spill) === true, 'spillover on by default');
await page.evaluate(() => { const c = document.querySelector('#spillChk'); c.checked = false; c.dispatchEvent(new Event('change')); });
ok(await page.evaluate(() => window.Vitrium.workletParams().spill) === false, 'spillover off in Settings');
await page.evaluate(() => { const c = document.querySelector('#spillChk'); c.checked = true; c.dispatchEvent(new Event('change')); });

// layout: the scene buttons sit in the preset bar without making it taller
await page.locator('.presets').screenshot({ path: path.join(here, 'out', 'scenes_bar.png') });
const hs = await page.evaluate(() => ({ main: document.querySelector('.p-main').getBoundingClientRect().height, pick: document.querySelector('.p-pick').getBoundingClientRect().height,
  scenes: document.querySelector('#pScenes').getBoundingClientRect().height }));
ok(hs.main === hs.pick && hs.scenes < hs.pick, 'the scene buttons do not make the preset bar taller', hs);

// clean up the test preset
await page.evaluate((v) => window.Vitrium.selectPreset(v), uVal);
await page.click('#pDel'); await page.click('#dlgOk');
ok(!(await page.evaluate(() => (JSON.parse(localStorage.getItem('gitamp.presets.v1')) || []).some((p) => p.name === 'Scene test'))), 'test preset deleted');

ok(errors.length === 0, 'no page errors', errors);
await browser.close();
console.log(fails ? `${fails} FAILED` : 'ALL OK');
process.exit(fails ? 1 : 0);
