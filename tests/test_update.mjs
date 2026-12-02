// Updates without the installer, end to end in the Electron app from the repository (fake audio, own profile,
// a throw-away signing key and a local stand-in for the GitHub API – nothing goes online):
//   too-new package -> "needs the new installer"; bad signature -> refused, nothing saved;
//   good package -> saved, used after a restart (version 9.9.9 shown); a changed file -> back to the installed version
// run: node tests/test_update.mjs
import { createRequire } from 'module';
import crypto from 'crypto';
import fs from 'fs'; import os from 'os'; import path from 'path'; import http from 'http';
import { fileURLToPath } from 'url';
import { UPDATE_FILES } from '../live/updater.mjs';

const R = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const { _electron } = require('playwright');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const errors = [];
const check = (name, ok, info = '') => { console.log(`${ok ? 'OK  ' : 'FAIL'} ${name}${info ? '  ' + info : ''}`); if (!ok) errors.push(name); };

// ---- a throw-away key and packages
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'vitrium-upd-'));
const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519');
const pubFile = path.join(tmp, 'pub.pem'); fs.writeFileSync(pubFile, publicKey.export({ type: 'spki', format: 'pem' }));
const shellVer = JSON.parse(fs.readFileSync(path.join(R, 'app', 'package.json'), 'utf8')).version;
function makePkg(version, minShell) {
  const files = {};
  for (const n of UPDATE_FILES) {
    let buf = fs.readFileSync(path.join(R, ...n.split('/')));
    if (n === 'Vitrium.html') buf = Buffer.from(buf.toString('utf8').replace(`APP_VERSION = '${shellVer}'`, `APP_VERSION = '${version}'`).replace('</body>', '<i id="updMarker" hidden>from update</i></body>'));
    files[n] = { sha256: crypto.createHash('sha256').update(buf).digest('hex'), data: buf.toString('base64') };
  }
  const raw = Buffer.from(JSON.stringify({ app: 'Vitrium', version, minShell, files }));
  return { raw, sig: crypto.sign(null, raw, privateKey).toString('base64'), info: JSON.stringify({ version, minShell }) };
}
const good = makePkg('9.9.9', '1.0.0'), tooNew = makePkg('9.9.9', '9.0.0');
let serve = tooNew, badSig = false;

// ---- the local "GitHub"
const srv = http.createServer((req, res) => {
  const port = srv.address().port, base = `http://127.0.0.1:${port}`;
  if (/^\/repos\/[^/]+\/[^/]+\/releases\/latest$/.test(req.url)) {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ tag_name: 'v9.9.9', name: 'Vitrium 9.9.9', html_url: base + '/release', body: 'Test release.',
      assets: ['vitrium-update.json', 'vitrium-update.sig', 'vitrium-update-info.json'].map((n) => ({ name: n, browser_download_url: `${base}/dl/${n}` })) }));
    return;
  }
  const body = { '/dl/vitrium-update.json': serve.raw, '/dl/vitrium-update.sig': badSig ? good.sig.replace(/^../, 'AA') : serve.sig, '/dl/vitrium-update-info.json': serve.info }[req.url];
  if (body === undefined) { res.writeHead(404); res.end(); return; }
  res.writeHead(200); res.end(body);
});
await new Promise((r) => srv.listen(0, '127.0.0.1', r));
const API = `http://127.0.0.1:${srv.address().port}`;

// ---- the app
const ud = path.join(tmp, 'profile'), updDir = path.join(ud, 'updates');
async function launch() {
  const app = await _electron.launch({ executablePath: path.join(R, 'app', 'node_modules', 'electron', 'dist', 'electron.exe'),
    args: [path.join(R, 'app'), '--fake-audio', `--update-key=${pubFile}`, `--update-api=${API}`, '--user-data-dir=' + ud] });
  let win = null;
  for (let i = 0; i < 150 && !win; i++) { for (const w of app.windows()) if (/\?live/.test(w.url())) win = w; if (!win) await sleep(200); }
  await win.waitForFunction(() => window.Vitrium && window.Vitrium.liveConnected(), null, { timeout: 20000 });
  return { app, win };
}
const openSet = async (win) => { if (!(await win.evaluate(() => document.querySelector('#settings').classList.contains('open')))) await win.click('#setBtn'); await sleep(400); };
const state = (win) => win.evaluate(() => ({ msg: document.querySelector('#updMsg').textContent, install: !document.querySelector('#updInstall').hidden,
  restart: !document.querySelector('#updRestart').hidden, get: !document.querySelector('#updGet').hidden && !document.querySelector('#updGetRow').hidden,
  ver: document.querySelector('#verTxt').textContent, marker: !!document.querySelector('#updMarker') }));
const checkNow = async (win) => { await win.click('#updBtn'); await win.waitForFunction(() => !/…$/.test(document.querySelector('#updMsg').textContent), null, { timeout: 15000 }); return state(win); };

let { app, win } = await launch();
await win.evaluate(() => localStorage.setItem('vitrium.lang', 'en')); await win.reload();
await win.waitForFunction(() => window.Vitrium && window.Vitrium.liveConnected(), null, { timeout: 20000 });
await openSet(win);
let s = await state(win);
check('the installed version is shown', s.ver === shellVer && !s.marker, s.ver);

// 1) the package needs a newer app: download page only
serve = tooNew;
s = await checkNow(win);
check('a package for a newer app offers only the installer', !s.install && s.get && /needs the new installer/.test(s.msg), s.msg);

// 2) bad signature: refused, nothing saved
serve = good; badSig = true;
s = await checkNow(win);
check('a compatible package offers "Install update"', s.install, s.msg);
await win.click('#updInstall');
await win.waitForFunction(() => !/…$/.test(document.querySelector('#updMsg').textContent), null, { timeout: 20000 });
s = await state(win);
check('a bad signature is refused and nothing is saved', /signature/.test(s.msg) && !s.restart && !fs.existsSync(path.join(updDir, 'current.json')), s.msg);

// 3) good package: saved, used after a restart
badSig = false;
s = await checkNow(win);
await win.click('#updInstall');
await win.waitForFunction(() => !/…$/.test(document.querySelector('#updMsg').textContent), null, { timeout: 20000 });
s = await state(win);
const saved = fs.existsSync(path.join(updDir, 'current.json')) && UPDATE_FILES.every((n) => fs.existsSync(path.join(updDir, '9.9.9', ...n.split('/'))));
check('a good package is saved and asks for a restart', /ready/.test(s.msg) && s.restart && !s.install && saved, s.msg);
const restartOk = await win.evaluate(() => fetch('/api/restart', { method: 'GET' }).then((r) => r.status)); // GET must do nothing
check('restart only answers the page\'s POST', restartOk !== 200, 'GET -> ' + restartOk);
await app.close();

({ app, win } = await launch());
await openSet(win);
s = await state(win);
check('after the restart the updated files run (9.9.9)', s.ver === '9.9.9' && s.marker, s.ver);
const live = await win.evaluate(async () => { await fetch('/api/start', { method: 'POST', headers: { 'X-Vitrium': '1' }, body: '{}' }).catch(() => {}); return window.Vitrium.liveConnected(); });
check('the updated engine runs', live);
s = await checkNow(win);
check('the same version is not offered again', !s.install, s.msg);
await app.close();

// 4) someone changes a saved file: the app ignores the update and runs the installed version
fs.appendFileSync(path.join(updDir, '9.9.9', 'Vitrium.html'), '<!-- changed -->');
({ app, win } = await launch());
await openSet(win);
s = await state(win);
check('a changed file makes the app run the installed version', s.ver === shellVer && !s.marker, s.ver);
await app.close();

srv.close();
try { fs.rmSync(tmp, { recursive: true, force: true }); } catch (e) { /* Electron may still hold a file */ }
console.log('ERRORS', JSON.stringify(errors));
process.exit(errors.length ? 1 : 0);
