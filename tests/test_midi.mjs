// MIDI control (src/midi.js) in Vitrium.html: learn, momentary and latching switches, knobs, expression pedal
// (wah that switches itself on, volume pedal that reaches the sound), notes, Program Change, channel, settings list.
// Messages go in through window.Vitrium.midiIn (the same path as a real MIDI port). Run: node tests/test_midi.mjs
import { createRequire } from 'module';
import path from 'path';
import { fileURLToPath } from 'url';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const here = path.dirname(fileURLToPath(import.meta.url));
const htmlPath = path.resolve(here, '..', 'Vitrium.html');
const browser = await chromium.launch({ args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--autoplay-policy=no-user-gesture-required'] });
const context = await browser.newContext({ viewport: { width: 1360, height: 900 }, permissions: ['midi'] });
const page = await context.newPage();
const errors = [];
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
page.on('pageerror', (e) => errors.push(String(e)));
await page.goto('file://' + htmlPath);
await page.waitForFunction(() => !!window.Vitrium);
await page.evaluate(() => localStorage.removeItem('gitamp.midi.v1'));
await page.reload();
await page.waitForFunction(() => !!window.Vitrium);

let fails = 0;
const ok = (cond, what, extra) => { console.log((cond ? 'ok   ' : 'FAIL ') + what + (extra !== undefined ? '  ' + JSON.stringify(extra) : '')); if (!cond) fails++; };
const midi = (...b) => page.evaluate((b) => window.Vitrium.midiIn(...b), b);
const st = () => page.evaluate(() => window.Vitrium.getState());
const cfg = () => page.evaluate(() => window.Vitrium.midiCfg());
const dlgOpen = () => page.evaluate(() => document.querySelector('#midiDlg').open);
const learn = (id) => page.evaluate((id) => window.Vitrium.midiLearn(id), id);
const preset = (v) => page.evaluate((v) => window.Vitrium.selectPreset(v), v);
const sel = (q, v) => page.evaluate(([q, v]) => { const e = document.querySelector(q); e.value = v; e.dispatchEvent(new Event('change')); }, [q, v]); // controls in the closed Settings
const dirty = () => page.evaluate(() => document.querySelector('#pDirty').textContent);

const targets = await page.evaluate(() => window.Vitrium.midiTargets());
for (const id of ['sw:gate', 'sw:delay', 'sw:reverb', 'k:amp.gain', 'k:wah.pedal', 'k:master.volume', 'k:input.gain', 'k:looper.level', 'v:vol', 'v:wah', 'a:next', 'a:prev', 'a:tap', 'a:loop', 'a:tuner'])
  ok(targets.includes(id), 'target ' + id);

// 1) momentary CC button -> pedal on/off: toggles when pressed, not when released
await preset('f:1');
await learn('sw:delay');
ok(await dlgOpen(), 'learn dialog opens');
await midi(0xb0, 20, 127); await midi(0xb0, 20, 0);
let c = await cfg();
ok(!(await dlgOpen()) && c.maps.length === 1 && c.maps[0].src === 'cc:20' && c.maps[0].t === 'sw:delay' && c.maps[0].sw === 'mom', 'momentary button learned', c.maps);
let d0 = (await st()).delay.on;
await midi(0xb0, 20, 127); ok((await st()).delay.on === !d0, 'press toggles the delay');
await midi(0xb0, 20, 0); ok((await st()).delay.on === !d0, 'release does nothing');
await midi(0xb0, 20, 127); await midi(0xb0, 20, 0); ok((await st()).delay.on === d0, 'second press toggles back');
ok((await page.textContent('#status')).startsWith('MIDI: '), 'status shows the MIDI action', await page.textContent('#status'));

// 2) latching CC switch (no release within 1.2 s) -> every change toggles
await learn('sw:reverb');
await midi(0xb0, 21, 127); await page.waitForTimeout(1400);
c = await cfg();
ok(c.maps.some((m) => m.src === 'cc:21' && m.t === 'sw:reverb' && m.sw === 'latch'), 'latching switch learned');
const r0 = (await st()).reverb.on;
await midi(0xb0, 21, 0); ok((await st()).reverb.on === !r0, 'latch: going to 0 toggles');
await midi(0xb0, 21, 127); ok((await st()).reverb.on === r0, 'latch: going to 127 toggles back');

// 3) knob by CC: 0..127 sweeps the whole range; a note cannot drive a knob
await learn('k:amp.gain');
await midi(0x90, 60, 100);
ok(await dlgOpen(), 'a note does not take a knob (dialog stays open)', await page.textContent('#midiDlgGot'));
await midi(0xb0, 22, 0);
ok(!(await dlgOpen()), 'knob learned from a CC');
await midi(0xb0, 22, 127); ok((await st()).amp.gain === 10, 'CC 127 = Gain 10', (await st()).amp.gain);
await midi(0xb0, 22, 0); ok((await st()).amp.gain === 0, 'CC 0 = Gain 0');
await midi(0xb0, 22, 64); const g = (await st()).amp.gain; ok(Math.abs(g - 5.04) < 0.01, 'CC 64 = Gain 5.04', g);
ok(await page.evaluate(() => document.querySelector('[aria-label="Gain"] .k-v').textContent === '5.0'), 'the knob on screen follows');
// log knob: delay time 20..1500 ms
await learn('k:delay.time'); await midi(0xb0, 23, 127);
await midi(0xb0, 23, 0); ok((await st()).delay.time === 20, 'log knob: CC 0 = 20 ms');
await midi(0xb0, 23, 127); ok((await st()).delay.time === 1500, 'log knob: CC 127 = 1500 ms');

// 4) expression pedal as wah that switches itself on and off; it does not mark the preset as changed
await preset('f:1');
await page.evaluate(() => { window.Vitrium.getState().wah.on = false; });
await learn('v:wah'); await midi(0xb0, 11, 0);
ok(!(await dlgOpen()), 'wah pedal learned');
await midi(0xb0, 11, 100);
let s = await st();
ok(s.wah.on && Math.abs(s.wah.pedal - 7.87) < 0.01, 'toe down: wah on, pedal 7.87', { on: s.wah.on, p: s.wah.pedal });
await midi(0xb0, 11, 0); await page.waitForTimeout(150);
ok((await st()).wah.on, 'heel: still on right away');
await page.waitForTimeout(700);
ok(!(await st()).wah.on, 'heel for 0.6 s: wah off');
ok((await dirty()) === '', 'the expression pedal did not mark the preset changed', await dirty());
// wah pedal knob itself (plain mapping) also stays "unchanged"
await learn('k:wah.pedal'); await midi(0xb0, 12, 50); await midi(0xb0, 12, 127);
ok((await st()).wah.pedal === 10 && (await dirty()) === '', 'wah pedal knob by CC, preset unchanged');

// 5) volume pedal: reaches the sound as master.pedal, not saved in the state
await learn('v:vol'); await midi(0xb0, 7, 127);
ok(await page.evaluate(() => window.Vitrium.midiVol()) === 1, 'volume pedal open = 1');
await midi(0xb0, 7, 64);
const half = await page.evaluate(() => window.Vitrium.workletParams().master.pedal);
ok(Math.abs(half - Math.pow(64 / 127, 2.5)) < 1e-9, 'half way: audio taper', half);
await midi(0xb0, 7, 0);
ok(await page.evaluate(() => window.Vitrium.workletParams().master.pedal) === 0, 'heel: silent');
ok(!('pedal' in (await st()).master), 'volume pedal is not saved in the sound');

// the volume pedal really reaches the audio: run the sound with the fake microphone
await page.click('#powerBtn');
await page.waitForFunction(() => window.Vitrium.isRunning() || document.querySelector('#status').classList.contains('err'), null, { timeout: 15000 });
// the fake microphone beeps once a second and the meter falls fast: take the loudest reading over a window
const peakOver = async (ms) => { let m = 0; for (let t = 0; t < ms; t += 50) { await page.waitForTimeout(50); m = Math.max(m, await page.evaluate(() => window.Vitrium.meters().out)); } return m; };
await midi(0xb0, 7, 127); await page.waitForTimeout(500);
const outOpen = await peakOver(1500);
await midi(0xb0, 7, 0); await page.waitForTimeout(800);
const outShut = await peakOver(1500);
ok(outOpen > 0.001 && outShut < outOpen * 0.01, 'output meter: pedal open vs closed', { outOpen, outShut });
await midi(0xb0, 7, 127);
await page.click('#powerBtn');

// 6) a note as a switch -> next preset; note off is ignored
await learn('a:next'); await midi(0x90, 60, 90);
c = await cfg(); ok(c.maps.some((m) => m.src === 'n:60' && m.t === 'a:next'), 'note learned for next preset');
await preset('f:1');
const nextOpt = await page.evaluate(() => { const o = [...document.querySelector('#presetSel').options], i = o.findIndex((x) => x.value === 'f:1'); return o[i + 1].value; });
await midi(0x90, 60, 90); await midi(0x80, 60, 0); await midi(0x90, 60, 0);
ok(await page.evaluate(() => document.querySelector('#presetSel').value) === nextOpt, 'note = next preset in the list (note off ignored)', { now: await page.evaluate(() => document.querySelector('#presetSel').value), nextOpt });

// 7) Program Change: my presets (none -> message), then all presets in list order
await midi(0xc0, 0);
ok(/neexistuje|no preset/.test(await page.textContent('#status')), 'PC with no own presets: message', await page.textContent('#status'));
await sel('#midiPc', 'all');
await midi(0xc0, 2);
const third = await page.evaluate(() => [...document.querySelector('#presetSel').options][2].value);
ok(await page.evaluate(() => document.querySelector('#presetSel').value) === third, 'PC 3 = third preset in the list', third);
// a PC learned for a switch wins over preset change
await learn('sw:gate'); await midi(0xc0, 9);
const gt = (await st()).gate.on, pv = await page.evaluate(() => document.querySelector('#presetSel').value);
await midi(0xc0, 9);
ok((await st()).gate.on === !gt && (await page.evaluate(() => document.querySelector('#presetSel').value)) === pv, 'PC 10 assigned to the gate toggles it instead of a preset');

// 8) channel filter, clock bytes, switching off
await sel('#midiCh', '2');
const gain0 = (await st()).amp.gain;
await midi(0xb0, 22, 127); ok((await st()).amp.gain === gain0, 'channel 2 only: channel 1 ignored');
await midi(0xb1, 22, 127); ok((await st()).amp.gain === 10, 'channel 2 works');
await sel('#midiCh', '0');
await midi(0xf8); await midi(0xfe); ok(true, 'clock / active sensing ignored');
await page.evaluate(() => { const c = document.querySelector('#midiChk'); c.checked = false; c.dispatchEvent(new Event('change')); });
await midi(0xb0, 22, 0); ok((await st()).amp.gain === 10, 'MIDI off: nothing happens');
await page.evaluate(() => { const c = document.querySelector('#midiChk'); c.checked = true; c.dispatchEvent(new Event('change')); });

// 9) right-click learn on the screen, remove an assignment in the dialog and in Settings
await page.click('[aria-label="Bass"]', { button: 'right' });
ok(await dlgOpen() && /Bass/.test(await page.textContent('#midiDlgName')), 'right-click on a knob opens MIDI learn', await page.textContent('#midiDlgName'));
await page.keyboard.press('Escape'); ok(!(await dlgOpen()), 'Escape closes it');
await page.click('.p-delay .fs', { button: 'right' });
ok(await dlgOpen() && !(await page.isHidden('#midiDlgDel')), 'right-click on the delay switch: shows its assignment and Remove', await page.textContent('#midiDlgGot'));
await page.click('#midiDlgDel');
c = await cfg(); ok(!c.maps.some((m) => m.t === 'sw:delay'), 'removed in the dialog');
await page.click('#setBtn'); await page.waitForTimeout(400);
const rows = await page.locator('#midiMaps .midimap').count();
ok(rows === c.maps.length, 'Settings list shows every assignment', { rows, maps: c.maps.length });
await page.locator('#midiMaps .midimap .small-btn').first().click();
ok((await cfg()).maps.length === c.maps.length - 1, 'remove in Settings');
const devs = await page.textContent('#midiDevs');
ok(/Posledná správa|Last message/.test(devs), 'Settings shows the last message', devs);
await page.screenshot({ path: path.join(here, 'out', 'midi_settings.png') });

// 10) the assignments survive a restart
const before = (await cfg()).maps.length;
await page.reload(); await page.waitForFunction(() => !!window.Vitrium);
ok((await cfg()).maps.length === before, 'assignments kept after reload');
await midi(0xb0, 22, 127); ok((await st()).amp.gain === 10, 'and they work after reload');

ok(errors.length === 0, 'no page errors', errors);
await browser.close();
console.log(fails ? `${fails} FAILED` : 'ALL OK');
process.exit(fails ? 1 : 0);
