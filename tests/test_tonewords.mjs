// Tone in words (src/tonewords.js, used by the helper panel): sentences give the right knob moves (Slovak with or without
// diacritics, English, complaints, "trochu" / "oveľa", "ešte trochu"), limits hold, apply + undo restores the state, and
// the helper's how-to questions never touch the sound. In Electron: the card applies and undoes for real.
// Run: node tests/test_tonewords.mjs [--no-app]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const src = fs.readFileSync(path.join(root, 'src/tonewords.js'), 'utf8');
const mk = () => ({ amp: { gain: 5, bass: 5, mid: 5, treble: 5, presence: 5, depth: 4, level: 5 }, eq: { on: false, bands: [0, 0, 0, 0, 0, 0, 0] }, reverb: { on: true, mix: 15 }, delay: { on: false, mix: 25 }, gate: { on: true, thresh: -62 }, doubler: { on: false, width: 80 }, comp: { on: false, sustain: 4 } });
let state = mk(), changes = 0;
const T = new Function('state', 'AS', 'refreshAll', 'changed', 'tr', 'EQ_LABELS', 'gateUserSet', src.replace(/gateUser = true/g, 'gateUserSet()') + '\nreturn { toneParse, tonePlan, toneApply, toneLine };');
const api = () => T(state, () => 'amp', () => {}, () => { changes++; }, (s) => s, ['100', '200', '400', '800', '1.6k', '3.2k', '6.4k'], () => {});
let A = api();
const errors = [], ok = (c, m) => { if (!c) errors.push(m); };
const P = (q) => Object.fromEntries(A.toneParse(q).map((x) => [x.p, x.s]));
const CASES = [
  ['chcem teplejší zvuk', { treble: -1 }], ['teplejsie', { treble: -1 }], ['jasnejší', { treble: 1 }], ['viac basov', { bass: 1 }],
  ['menej basov', { bass: -1 }], ['príliš veľa basov', { bass: -1 }], ['málo basov', { bass: 1 }], ['viac basov a menej výšok', { bass: 1, treble: -1 }],
  ['trochu viac skreslenia', { gain: 0.5 }], ['oveľa menej skreslenia', { gain: -1.8 }], ['čistejší zvuk', { gain: -1 }], ['agresívnejšie', { gain: 1 }],
  ['znie to plechovo', { fizz: -1 }], ['je to blatisté', { mud: -1 }], ['znie to nosovo', { honk: -1 }], ['bzučí mi to', { noise: -1 }], ['menej šumu', { noise: -1 }],
  ['viac priestoru', { space: 1 }], ['pridaj reverb', { space: 1 }], ['menej delayu', { echo: -1 }], ['hlasnejšie', { volume: 1 }], ['tichšie', { volume: -1 }],
  ['hutnejší', { bass: 1 }], ['znie to tenko', { bass: 1 }], ['viac stredov', { mid: 1 }], ['širší zvuk', { width: 1 }], ['viac sustainu', { sustain: 1 }],
  ['chcem teplejší zvuk s menej basmi', { treble: -1, bass: -1 }], ['menej basom', { bass: -1 }], ['viac stredmi', { mid: 1 }], ['menej výškami', { treble: -1 }],
  ['s menšou ozvenou', { echo: -1 }], ['menej hlasitosťou', { volume: -1 }],
  ['warmer', { treble: -1 }], ['more bass', { bass: 1 }], ['less gain', { gain: -1 }], ['too much reverb', { space: -1 }], ['too fizzy', { fizz: -1 }], ['muddy', { mud: -1 }], ['a bit brighter', { treble: 0.5 }],
];
for (const [q, want] of CASES) { const got = P(q); ok(JSON.stringify(got) === JSON.stringify(want), `"${q}" -> ${JSON.stringify(got)} (want ${JSON.stringify(want)})`); }
const miss = (q) => JSON.stringify(A.toneParse(q).missed);
ok(miss('menej šušťania') === '["menej šušťania"]' && miss('teplejšie a viac kravského zvonca') === '["viac kravského"]', 'a direction with a word it does not know is reported, not skipped', [miss('menej šušťania'), miss('teplejšie a viac kravského zvonca')]);
ok(miss('menej basmi') === '[]' && miss('chcem viac') === '[]' && miss('teplejší zvuk') === '[]', 'nothing reported when it understood everything');
P('viac basov'); ok(JSON.stringify(P('ešte trochu')) === JSON.stringify({ bass: 0.5 }), '"ešte trochu" repeats the last request gently');
// how-to questions of the helper must not change the sound
const hsrc = fs.readFileSync(path.join(root, 'tests/test_helper.mjs'), 'utf8');
const howto = [...hsrc.matchAll(/\['([^'\]]+)', '([a-z]+)'\]/g)].map((m) => [m[1], m[2]]);
const allowed = new Set(['noise', 'swell']); // "bzučí mi to" is both a topic and a fix; fine either way
for (const [q, id] of howto) if (!allowed.has(id)) ok(!A.toneParse(q).length, `how-to "${q}" (${id}) must not touch the sound, got ${JSON.stringify(P(q))}`);
ok(howto.length > 40, 'read the helper sentences');
// plan + apply + undo
state = mk(); A = api();
const ch = A.tonePlan(A.toneParse('teplejšie a menej šumu'));
ok(ch.find((c) => c.path === 'amp.treble' && c.to === 3.5) && ch.find((c) => c.path === 'amp.presence' && c.to === 4) && ch.find((c) => c.path === 'gate.thresh' && c.to === -58), 'plan: treble 5 -> 3.5, presence 5 -> 4, gate -62 -> -58 ' + JSON.stringify(ch));
A.toneApply(ch); ok(state.amp.treble === 3.5 && state.gate.thresh === -58 && changes === 1, 'apply sets the knobs in one step');
A.toneApply(ch, true); ok(JSON.stringify(state) === JSON.stringify(mk()), 'undo restores everything');
const c2 = A.tonePlan(A.toneParse('viac delayu')); ok(c2.length === 1 && c2[0].on && c2[0].to === 33, 'a pedal that is off gets switched on ' + JSON.stringify(c2));
A.toneApply(c2); ok(state.delay.on && state.delay.mix === 33, 'delay on, mix 33'); A.toneApply(c2, true); ok(!state.delay.on && state.delay.mix === 25, 'undo switches it off again');
state = mk(); state.amp.treble = 10; state.amp.presence = 10; A = api();
ok(!A.tonePlan(A.toneParse('jasnejšie')).length, 'at the limit: nothing to change');
ok(A.tonePlan(A.toneParse('o veľa jasnejšie')).length === 0, 'still nothing at the limit');
const line = A.toneLine({ sec: 'amp', key: 'treble', from: 5, to: 3.5, path: 'amp.treble' }); ok(line === 'Zosilňovač · Treble 5.0 → 3.5', 'line: ' + line);
console.log('words:', errors.length ? 'FAIL' : 'OK', `(${CASES.length} sentences, ${howto.length} how-to questions)`);

if (!process.argv.includes('--no-app')) {
  const os = await import('node:os');
  const { createRequire } = await import('node:module');
  const require = createRequire(import.meta.url);
  const { _electron } = require('playwright');
  const appDir = path.join(root, 'app'), ud = fs.mkdtempSync(path.join(os.tmpdir(), 'vitrium-test-ud-'));
  const app = await _electron.launch({ executablePath: require(path.join(appDir, 'node_modules', 'electron')), args: [appDir, '--fake-audio', '--user-data-dir=' + ud] });
  let page = null;
  for (let i = 0; i < 200 && !page; i++) { page = app.windows().find((x) => /\?live/.test(x.url())); if (!page) await new Promise((r) => setTimeout(r, 100)); }
  const perr = []; page.on('pageerror', (e) => perr.push(String(e)));
  await page.waitForFunction(() => window.Vitrium && window.Vitrium.liveConnected(), null, { timeout: 20000 });
  await page.evaluate(() => localStorage.setItem('vitrium.lang', 'sk')); await page.reload();
  await page.waitForFunction(() => window.Vitrium && window.Vitrium.liveConnected(), null, { timeout: 20000 });
  await page.waitForTimeout(600);
  if (await page.evaluate(() => !document.querySelector('#settings').hidden)) { await page.click('#setClose'); await page.waitForTimeout(300); }
  const knob = (lab) => page.evaluate((l) => { const k = [...document.querySelectorAll('.amp .knob')].find((e) => e.querySelector('.k-lbl').textContent === l); return k && k.querySelector('.k-v').textContent; }, lab);
  const t0 = await knob('Treble');
  await page.click('#helpBtn');
  await page.fill('.hp-q', 'chcem teplejší zvuk'); await page.keyboard.press('Enter'); await page.waitForTimeout(300);
  ok(await page.locator('.hp-msg.last .hp-tone').count() === 1, 'app: a tone card answers');
  ok((await page.locator('.hp-msg.last .hp-tlist li').count()) >= 1, 'app: it lists the moves');
  await page.click('.hp-msg.last .hp-apply'); await page.waitForTimeout(300);
  const t1 = await knob('Treble');
  ok(parseFloat(t1) < parseFloat(t0), `app: Treble went down (${t0} -> ${t1})`);
  ok((await page.locator('.hp-msg.last .hp-apply').textContent()) === 'Vrátiť späť', 'app: the button offers undo');
  const shot = process.argv.find((a) => a.startsWith('--shot='));
  if (shot) await page.screenshot({ path: shot.slice(7) });
  await page.click('.hp-msg.last .hp-apply'); await page.waitForTimeout(300);
  ok((await knob('Treble')) === t0, 'app: undo puts Treble back');
  await page.fill('.hp-q', 'teplejšie a viac kravského zvonca'); await page.keyboard.press('Enter'); await page.waitForTimeout(300);
  ok(/nepoznám: „viac kravského“/.test(await page.locator('.hp-msg.last .hp-tmiss').textContent().catch(() => '')), 'app: the card says which part it did not know');
  await page.fill('.hp-q', 'kde je ladička'); await page.keyboard.press('Enter'); await page.waitForTimeout(300);
  ok(await page.locator('.hp-msg.last .hp-card').getAttribute('data-id') === 'tuner', 'app: a how-to question still gets its topic');
  ok(!perr.length, 'app: page errors ' + perr.join(' | '));
  await app.close();
  console.log('app:', errors.length ? 'FAIL' : 'OK');
}
if (errors.length) { console.log(errors.join('\n')); process.exit(1); }
console.log('ALL OK');
