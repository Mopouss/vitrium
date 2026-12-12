// Updates without the installer, end to end in the Electron app from the repository (fake audio, own profile,
// a throw-away signing key and a local stand-in for the GitHub API – nothing goes online):
//   too-new package -> "needs the new installer"; bad signature -> refused, nothing saved;
//   whole program: a wrong installer is refused, the right one is downloaded (with progress) and run silently;
//   good package -> saved, used after a restart (version 9.9.9 shown); a changed file -> back to the installed version
// run: node tests/test_update.mjs
import { createRequire } from 'module';
import crypto from 'crypto';
import fs from 'fs'; import os from 'os'; import path from 'path'; import http from 'http';
import { fileURLToPath } from 'url';
import { UPDATE_FILES, MORE_FILES, MORE_SINCE, checkPackage, packageFiles, verCmp } from '../live/updater.mjs';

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
const setupBytes = crypto.randomBytes(3 << 20); // a stand-in for Vitrium-Setup.exe (never run: --fake-audio only records it)
function makePkg(version, minShell, withSetup = false) {
  const files = {}, more = {};
  for (const n of [...UPDATE_FILES, ...MORE_FILES]) {
    let buf = fs.readFileSync(path.join(R, ...n.split('/')));
    if (n === 'Vitrium.html') { // the marker goes before the page's own </body> (the last one: the tab PDF export has one in its code)
      const s = buf.toString('utf8').replace(`APP_VERSION = '${shellVer}'`, `APP_VERSION = '${version}'`), i = s.lastIndexOf('</body>');
      buf = Buffer.from(s.slice(0, i) + '<i id="updMarker" hidden>from update</i>' + s.slice(i));
    }
    (UPDATE_FILES.includes(n) ? files : more)[n] = { sha256: crypto.createHash('sha256').update(buf).digest('hex'), data: buf.toString('base64') };
  }
  const setup = withSetup ? { name: 'Vitrium-Setup.exe', sha256: crypto.createHash('sha256').update(setupBytes).digest('hex'), size: setupBytes.length } : undefined;
  const raw = Buffer.from(JSON.stringify({ app: 'Vitrium', version, minShell, files, more, ...(setup ? { setup } : {}) }));
  return { raw, sig: crypto.sign(null, raw, privateKey).toString('base64'), info: JSON.stringify({ version, minShell, setup: withSetup }), withSetup };
}
const good = makePkg('9.9.9', MORE_SINCE), tooNew = makePkg('9.9.9', '9.0.0'), full = makePkg('9.9.9', '9.0.0', true);
let serve = tooNew, badSig = false, badSetup = false;

// ---- an app 1.0.x (its updater checked "files" only, exactly these 7) must still be able to take this package:
// it passes the old check and, because minShell is MORE_SINCE, the old app goes for the whole installer
const OLD_FILES = ['Vitrium.html', 'live/engine.mjs', 'live/dsp_host.mjs', 'live/wasapi.mjs', 'live/direct_worker.mjs', 'live/recorder.mjs', 'live/updater.mjs'];
{
  const b = JSON.parse(full.raw.toString('utf8')), names = Object.keys(b.files);
  check('1.0.x apps still accept the package format', names.length === OLD_FILES.length && OLD_FILES.every((n) => names.includes(n)) && crypto.verify(null, full.raw, publicKey, Buffer.from(full.sig, 'base64')));
  const fromOld = makePkg('9.9.9', MORE_SINCE, true), ob = JSON.parse(fromOld.raw.toString('utf8'));
  check('1.0.x apps are sent to the installer, not the file update', verCmp('1.0.0', ob.minShell) < 0 && !!ob.setup);
  check('the new engine files are in the package', MORE_FILES.every((n) => packageFiles(checkPackage(good.raw, good.sig, fs.readFileSync(pubFile, 'utf8')))[n]));
  const noMore = JSON.parse(good.raw.toString('utf8')); delete noMore.more;
  const r2 = Buffer.from(JSON.stringify(noMore));
  let refused = false; try { checkPackage(r2, crypto.sign(null, r2, privateKey).toString('base64'), fs.readFileSync(pubFile, 'utf8')); } catch (e) { refused = e.message === 'format'; }
  check('a package without the studio files is refused', refused);
}

// ---- the local "GitHub"
const srv = http.createServer((req, res) => {
  const port = srv.address().port, base = `http://127.0.0.1:${port}`;
  if (/^\/repos\/[^/]+\/[^/]+\/releases\/latest$/.test(req.url)) {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ tag_name: 'v9.9.9', name: 'Vitrium 9.9.9', html_url: base + '/release', body: 'Test release.',
      assets: ['vitrium-update.json', 'vitrium-update.sig', 'vitrium-update-info.json'].concat(serve.withSetup ? ['Vitrium-Setup.exe'] : [])
        .map((n) => ({ name: n, size: n === 'Vitrium-Setup.exe' ? setupBytes.length : 0, browser_download_url: `${base}/dl/${n}` })) }));
    return;
  }
  if (req.url === '/dl/Vitrium-Setup.exe') { // sent slowly in pieces, so the progress bar has something to show
    const data = badSetup ? Buffer.concat([setupBytes.subarray(0, 100), Buffer.from('x'), setupBytes.subarray(101)]) : setupBytes;
    res.writeHead(200, { 'Content-Length': data.length });
    let o = 0; const t = setInterval(() => { const n = Math.min(256 << 10, data.length - o); res.write(data.subarray(o, o + n)); o += n; if (o >= data.length) { clearInterval(t); res.end(); } }, 40);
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
// Settings may open by themselves on a first start (right between the check and the click): then the click is not needed
const openSet = async (win) => {
  const isOpen = () => win.evaluate(() => document.querySelector('#settings').classList.contains('open'));
  if (!(await isOpen())) await win.click('#setBtn', { timeout: 4000 }).catch(() => {});
  await win.waitForFunction(() => document.querySelector('#settings').classList.contains('open'), null, { timeout: 6000 });
  await sleep(400);
};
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

// 1b) the whole program: offered, a wrong installer refused, the right one downloaded with progress and run
serve = full; badSetup = true;
s = await checkNow(win);
check('a new program version is offered for install (no installer wizard)', s.install && !s.get && /new version of the program/.test(s.msg), s.msg);
const runInstall = async () => {
  await win.evaluate(() => { window.__prog = 0; new MutationObserver(() => { if (!document.querySelector('#updProg').hidden) window.__prog++; }).observe(document.querySelector('#updProg'), { attributes: true, subtree: true, childList: true }); });
  await win.click('#updInstall');
  await win.waitForFunction(() => !/…$/.test(document.querySelector('#updMsg').textContent), null, { timeout: 30000 });
  return { ...(await state(win)), prog: await win.evaluate(() => window.__prog), label: await win.evaluate(() => document.querySelector('#updRestart').textContent) };
};
s = await runInstall();
const setupDir = path.join(updDir, 'setup');
check('an installer with the wrong fingerprint is refused and deleted', /signature/.test(s.msg) && !s.restart && !(fs.existsSync(setupDir) && fs.readdirSync(setupDir).length), s.msg);
badSetup = false;
s = await checkNow(win);
s = await runInstall();
const got = fs.existsSync(path.join(setupDir, 'Vitrium-Setup-9.9.9.exe')) && fs.readFileSync(path.join(setupDir, 'Vitrium-Setup-9.9.9.exe')).equals(setupBytes);
check('the right installer is downloaded with a progress bar and checked', /downloaded and checked/.test(s.msg) && s.restart && got && s.prog > 2 && /Restart and install/.test(s.label), `${s.msg} • progress updates ${s.prog}`);
const closed = app.waitForEvent('close', { timeout: 20000 }).then(() => true).catch(() => false);
await win.click('#updRestart');
const ran = (await closed) && (() => { try { return JSON.parse(fs.readFileSync(path.join(ud, 'installer-run.json'), 'utf8')); } catch (e) { return null; } })();
check('"Restart and install" closes Vitrium and runs the installer silently', !!ran && ran.file.endsWith('Vitrium-Setup-9.9.9.exe') && ran.args.join(' ') === '/S --updated --force-run', JSON.stringify(ran));
({ app, win } = await launch());
await openSet(win);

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
const saved = fs.existsSync(path.join(updDir, 'current.json')) && [...UPDATE_FILES, ...MORE_FILES].every((n) => fs.existsSync(path.join(updDir, '9.9.9', ...n.split('/'))));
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
