// Helper "S čím ti pomôžem?" (src/helper.js): plain sentences find the right topic (Slovak with or without diacritics,
// typos, English), every topic's "Ukáž mi" target exists in the built page, and in Electron F1 opens it and "Ukáž mi"
// lights the right place up. Run: node tests/test_helper.mjs [--no-app]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const src = fs.readFileSync(path.join(root, 'src/helper.js'), 'utf8');
const H = new Function('tr', '$', 'el', 'status', 'openSettings', src + '\nreturn { HELP, helpFind, helpNorm, helpSim };')((s) => s, () => null, () => null, () => {}, () => {});
const errors = [];
const ok = (c, m) => { if (!c) errors.push(m); };

const CASES = [
  ['chcem hrať sólo s pozadím', 'solo'], ['chcem hrat solo s pozadim', 'solo'], ['ako mam hrat k pesnicke', 'solo'],
  ['kde je ladička', 'tuner'], ['ako naladim gitaru', 'tuner'], ['ladicak', 'tuner'],
  ['nepočujem nič', 'start'], ['nejde zvuk', 'start'], ['žiaden zvuk keď zapnem jam', 'start'], ['zvuk ide do monitora', 'start'],
  ['ako zapnem wah', 'fx'], ['chcem cvičiť rýchlosť', 'trainer'], ['autotune', 'studio'], ['ako nahrám pesničku s bicími a basou', 'studio'],
  ['chcem nahrat co hram', 'rec'], ['spomaliť skladbu', 'slow'], ['akú tóninu má pesnička', 'chords'],
  ['bubeník', 'drums'], ['sprievodna kapela', 'band'], ['písať taby', 'tabs'], ['uložiť ako mp3', 'export'],
  ['zvuk ako metallica', 'find'], ['ako uložím svoj zvuk', 'save'], ['vrátiť späť', 'undo'], ['scény', 'scenes'],
  ['setlist na koncert', 'gig'], ['midi pedal', 'midi'], ['zmeniť poradie pedálov', 'order'], ['dva zosilňovače', 'amp'],
  ['impulz ir', 'cab'], ['nam capture', 'nam'], ['znieť ako nahrávka', 'match'], ['bzučí mi to', 'noise'],
  ['velke oneskorenie', 'latency'], ['kde je delay', 'fx'], ['podržať akord', 'freeze'], ['harmonizer', 'pitch'],
  ['akustická gitara', 'acoustic'], ['kompresor', 'comp'], ['looper', 'looper'], ['zmeniť jazyk', 'look'],
  ['aktualizácia', 'update'], ['vst plugin do reaperu', 'vst'],
  ['ako spravím nábeh hlasitosti ako husle', 'swell'], ['volume swell', 'swell'], ['slow gear', 'swell'],
  ['chcem znieť ako syntezátor', 'synth'], ['guitar synth', 'synth'],
  ['I want to play a solo over a backing track', 'solo'], ['where is the tuner', 'tuner'], ['how do I record a song', 'studio'],
  ['slow down a song', 'slow'], ['no sound', 'start'], ['change language', 'look'], ['midi footswitch', 'midi'],
];
for (const [q, want] of CASES) {
  const r = H.helpFind(q);
  ok(r.length && r[0].id === want, `"${q}" -> ${r.map((x) => x.id + ':' + x.score.toFixed(2)).join(', ') || 'nothing'} (want ${want})`);
}
for (const q of ['asdf qwer', 'xyz', 'kolko je hodin', 'pocasie zajtra']) ok(!H.helpFind(q).length, `"${q}" should find nothing, got ${H.helpFind(q).map((x) => x.id).join(',')}`);
ok(new Set(H.HELP.map((h) => h.id)).size === H.HELP.length, 'topic ids are unique');

// every target in the built page
const html = fs.readFileSync(path.join(root, 'Vitrium.html'), 'utf8');
for (const h of H.HELP) for (const [, a] of h.steps) {
  if (!a) continue;
  for (const sel of [a.s, a.set].filter(Boolean)) {
    const id = sel.match(/^#([\w-]+)$/), cls = sel.match(/\.([\w-]+)$/);
    const found = id ? (html.includes(`id="${id[1]}"`) || html.includes(`id = '${id[1]}'`) || html.includes(`.id = '${id[1]}'`) || html.includes(`'${id[1]}'`)) : html.includes(cls[1]);
    ok(found, `${h.id}: target ${sel} not in the page`);
  }
}
console.log('matching:', errors.length ? 'FAIL' : 'OK', `(${CASES.length} sentences)`);

if (!process.argv.includes('--no-app')) {
  const os = await import('node:os');
  const { createRequire } = await import('node:module');
  const require = createRequire(import.meta.url);
  const { _electron } = require('playwright');
  const appDir = path.join(root, 'app');
  const ud = fs.mkdtempSync(path.join(os.tmpdir(), 'vitrium-test-ud-'));
  const app = await _electron.launch({ executablePath: require(path.join(appDir, 'node_modules', 'electron')), args: [appDir, '--fake-audio', '--user-data-dir=' + ud] });
  let page = null;
  for (let i = 0; i < 200 && !page; i++) { page = app.windows().find((x) => /\?live/.test(x.url())); if (!page) await new Promise((r) => setTimeout(r, 100)); }
  const perr = []; page.on('pageerror', (e) => perr.push(String(e)));
  await page.waitForFunction(() => window.Vitrium && window.Vitrium.liveConnected(), null, { timeout: 20000 });
  await page.waitForTimeout(700);
  if (await page.evaluate(() => !document.querySelector('#settings').hidden)) { await page.click('#setClose'); await page.waitForFunction(() => document.querySelector('#settings').hidden); }
  const ask = async (q) => { await page.fill('.hp-q', q); await page.keyboard.press('Enter'); await page.waitForTimeout(250); };
  const last = '.hp-msg.last .hp-card.open';
  await page.keyboard.press('F1');
  await page.waitForSelector('#helpPanel:not([hidden])');
  ok(await page.locator('.hp-hello .hp-chip').count() === 7, 'greeting shows 7 popular topics (Jam among them)');
  const box = await page.locator('#helpPanel').boundingBox(), vw = await page.evaluate(() => innerWidth);
  ok(box && box.x + box.width >= vw - 30 && box.height > 500, 'panel sits on the right, full height ' + JSON.stringify(box) + ' vw ' + vw);
  ok(await page.evaluate(() => !document.querySelector('.scrim.open')), 'no backdrop over the page');
  await ask('chcem hrať sólo s pozadím');
  ok(await page.locator('.hp-msg.me').count() === 1, 'question shows as a bubble');
  ok(await page.locator(last).getAttribute('data-id') === 'solo', 'solo topic answers');
  await page.locator(last + ' .hp-show').first().click();
  await page.waitForTimeout(400);
  ok(await page.locator('#helpPanel:not([hidden])').count() === 1, 'panel stays open on Ukáž mi');
  ok(await page.locator('#playerBtn.help-spot').count() === 1, 'player button lights up');
  await page.waitForTimeout(500);
  if (await page.locator('#helpPanel.min').count()) { ok(true, ''); await page.click('.hp-tab'); }
  await ask('kde je ladicka');
  ok(await page.locator('.hp-msg.me').count() === 2, 'history keeps both questions');
  await page.locator(last + ' .hp-show').nth(1).click();
  await page.waitForTimeout(500);
  ok(await page.locator('#tuner').evaluate((e) => !e.hidden), 'tuner opened');
  ok(await page.locator('#tuner.help-spot').count() === 1, 'tuner lights up');
  await page.click('#tunerBtn');
  if (await page.locator('#helpPanel.min').count()) await page.click('.hp-tab');
  await ask('nahrať pesničku v štúdiu');
  await page.locator(last + ' .hp-show').nth(1).click();
  await page.waitForTimeout(600);
  ok(await page.locator('#views button[data-v="studio"].sel').count() === 1, 'studio view shown');
  ok(await page.locator('#stAddTrack.help-spot').count() === 1, 'add track lights up');
  await page.click('#views button[data-v="amp"]');
  if (await page.locator('#helpPanel.min').count()) await page.click('.hp-tab');
  await ask('midi pedál');
  await page.locator(last + ' .hp-show').first().click();
  await page.waitForTimeout(600);
  ok(await page.locator('#midiSec.help-spot').count() === 1, 'MIDI section in Settings lights up');
  ok(await page.locator('#helpPanel.min').count() === 1, 'panel folds away for Settings');
  await page.click('#setClose'); await page.waitForTimeout(300);
  await page.click('.hp-tab'); await page.waitForTimeout(350);
  ok(await page.locator('#helpPanel.min').count() === 0, 'tab opens the panel again');
  await ask('qqq www');
  ok(await page.locator('.hp-msg.last .hp-chip').count() === H.HELP.length, 'unknown question offers every topic');
  await page.locator('.hp-msg.last .hp-chip').nth(2).click(); await page.waitForTimeout(250);
  ok(await page.locator(last).getAttribute('data-id') === H.HELP[2].id, 'a topic chip answers that topic');
  await page.keyboard.press('Escape'); await page.waitForTimeout(200);
  ok(await page.locator('#helpPanel[hidden]').count() === 1, 'Escape closes the panel');
  // Slovak page: a typo, and the screenshot
  await page.evaluate(() => localStorage.setItem('vitrium.lang', 'sk'));
  await page.reload();
  await page.waitForFunction(() => window.Vitrium && window.Vitrium.liveConnected(), null, { timeout: 20000 });
  await page.waitForTimeout(500);
  if (await page.evaluate(() => !document.querySelector('#settings').hidden)) { await page.click('#setClose'); await page.waitForFunction(() => document.querySelector('#settings').hidden); }
  await page.click('#helpBtn');
  ok((await page.locator('#helpTitle').textContent()) === 'Pomocník', 'Slovak title');
  const shot = process.argv.find((a) => a.startsWith('--shot='));
  if (shot) await page.screenshot({ path: shot.slice(7).replace('.png', '_hello.png') });
  await ask('ako naladim gytaru');
  ok(await page.locator(last).getAttribute('data-id') === 'tuner', 'Slovak page: typo still finds the tuner');
  await ask('chcem hrať sólo s pozadím');
  ok(await page.locator(last).getAttribute('data-id') === 'solo', 'Slovak page: solo');
  // a band in the question: its factory presets, a click loads one
  await ask('chcem zvuk ako nirvana');
  const bc = await page.evaluate(() => { const c = [...document.querySelectorAll('.hp-bands')].pop(); return c ? [...c.querySelectorAll('.hp-chip')].map((x) => x.textContent) : []; });
  ok(bc.length >= 1 && bc.every((t) => t.startsWith('Nirvana')), 'band question offers its presets: ' + bc.join(' | '));
  if (bc.length) { await page.locator('.hp-bands .hp-chip').last().click(); await page.waitForTimeout(300); }
  const cur = await page.evaluate(() => document.querySelector('#presetSel').selectedOptions[0].textContent);
  ok(cur === bc[bc.length - 1], 'a click on it loads it: ' + cur);
  await ask('ako nahram basu');
  ok(!(await page.evaluate(() => document.querySelector('.hp-msg.last .hp-bands'))), 'a plain word (basa) is not taken for a band');
  if (shot) await page.screenshot({ path: shot.slice(7) });
  ok(!perr.length, 'page errors: ' + perr.join(' | '));
  await app.close();
  console.log('app:', errors.length ? 'FAIL' : 'OK');
}
if (errors.length) { console.log(errors.join('\n')); process.exit(1); }
console.log('ALL OK');
