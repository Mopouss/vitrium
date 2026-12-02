// ===================== Vitrium updates without reinstalling =====================
// A release on GitHub may carry a small signed package with the files that change most: the page (Vitrium.html)
// and the sound engine (live/*.mjs). When the player clicks "Install update", the engine downloads it, checks the
// signature (ed25519, the public key is built into the app) and every file's SHA-256, and saves the files to
//   <user data>/updates/<version>/   +   <user data>/updates/current.json
// The app (app/main.mjs) checks the same things again at every start and only then uses those files; if anything
// is wrong it simply runs the installed version. Nothing here runs by itself: only on the player's click.
//
// Release assets:  vitrium-update.json  { app, version, minShell, files: { "<path>": { sha256, data: base64 } } }
//                  vitrium-update.sig   base64 ed25519 signature of the exact bytes of vitrium-update.json
//                  vitrium-update-info.json  { version, minShell } – small, only to decide what the button offers
// Made by make_update.mjs (repository root).
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';

// the only files an update may replace (the app's own window code, main.mjs, still needs the installer)
export const UPDATE_FILES = ['Vitrium.html', 'live/engine.mjs', 'live/dsp_host.mjs', 'live/wasapi.mjs', 'live/direct_worker.mjs', 'live/recorder.mjs', 'live/updater.mjs'];
const VER_RE = /^\d+\.\d+\.\d+$/;

export const verCmp = (a, b) => {
  const p = (v) => String(v).replace(/^v/i, '').split(/[.-]/).map((x) => parseInt(x, 10) || 0), x = p(a), y = p(b);
  for (let i = 0; i < Math.max(x.length, y.length); i++) { const d = (x[i] || 0) - (y[i] || 0); if (d) return Math.sign(d); }
  return 0;
};
const sha256 = (buf) => crypto.createHash('sha256').update(buf).digest('hex');

// checks a package: signature, app, version format, allowed files, hashes. Returns the parsed package or throws.
export function checkPackage(raw, sigText, pubPem) {
  let sig;
  try { sig = Buffer.from(String(sigText).trim(), 'base64'); } catch (e) { throw new Error('sig'); }
  if (!sig.length || !crypto.verify(null, raw, crypto.createPublicKey(pubPem), sig)) throw new Error('sig');
  const b = JSON.parse(raw.toString('utf8'));
  if (b.app !== 'Vitrium' || !VER_RE.test(b.version) || !VER_RE.test(b.minShell) || !b.files) throw new Error('format');
  const names = Object.keys(b.files);
  // always the whole set, so the update folder can stand in for the installed files as one unit
  if (names.length !== UPDATE_FILES.length || UPDATE_FILES.some((n) => !names.includes(n))) throw new Error('format');
  for (const n of names) {
    const f = b.files[n];
    if (typeof f.data === 'string' && sha256(Buffer.from(f.data, 'base64')) !== f.sha256) throw new Error('hash');
  }
  return b;
}

// cfg: { api: 'https://api.github.com', dir, shell (app version), current (version running now), pubPem }
async function fetchRelease(cfg, repo) {
  const r = await fetch(`${cfg.api}/repos/${repo}/releases/latest`, { headers: { 'User-Agent': 'Vitrium', Accept: 'application/vnd.github+json' }, signal: AbortSignal.timeout(8000) });
  if (r.status === 404) return { ok: false, error: 'none' };
  if (!r.ok) return { ok: false, error: 'http' };
  return { ok: true, j: await r.json() };
}
async function download(url, limit) {
  const r = await fetch(url, { headers: { 'User-Agent': 'Vitrium' }, signal: AbortSignal.timeout(60000), redirect: 'follow' });
  if (!r.ok) throw new Error('http');
  const n = Number(r.headers.get('content-length') || 0);
  if (n > limit) throw new Error('big');
  const b = Buffer.from(await r.arrayBuffer());
  if (b.length > limit) throw new Error('big');
  return b;
}
const asset = (j, name) => (Array.isArray(j.assets) ? j.assets.find((a) => a && a.name === name) : null);

// "Check for updates": the newest release, and whether its files can be installed right here
export async function latestRelease(cfg, repo) {
  const rel = await fetchRelease(cfg, repo);
  if (!rel.ok) return rel;
  const j = rel.j, out = { ok: true, tag: j.tag_name, name: j.name, url: j.html_url, notes: String(j.body || '').slice(0, 600), update: { canInstall: false } };
  if (!cfg.pubPem || !cfg.dir) return out; // the browser page or an older app: download page only
  const info = asset(j, 'vitrium-update-info.json');
  if (!info || !asset(j, 'vitrium-update.json') || !asset(j, 'vitrium-update.sig')) { out.update.reason = 'nopkg'; return out; }
  try {
    const i = JSON.parse((await download(info.browser_download_url, 4096)).toString('utf8'));
    if (!VER_RE.test(i.version) || !VER_RE.test(i.minShell)) out.update.reason = 'format';
    else if (verCmp(i.version, cfg.current) <= 0) out.update.reason = 'same';
    else if (verCmp(cfg.shell, i.minShell) < 0) out.update.reason = 'installer'; // the new files need a newer app: installer
    else { out.update.canInstall = true; out.update.version = i.version; }
  } catch (e) { out.update.reason = 'info'; }
  return out;
}

// "Install update": download, check, save. The new files are used after the next start.
export async function installUpdate(cfg, repo, log = () => {}) {
  if (!cfg.pubPem || !cfg.dir) return { ok: false, error: 'unsupported' };
  const rel = await fetchRelease(cfg, repo);
  if (!rel.ok) return rel;
  const a = asset(rel.j, 'vitrium-update.json'), s = asset(rel.j, 'vitrium-update.sig');
  if (!a || !s) return { ok: false, error: 'nopkg' };
  let b, raw, sig;
  try {
    raw = await download(a.browser_download_url, 40 << 20);
    sig = (await download(s.browser_download_url, 4096)).toString('utf8');
    b = checkPackage(raw, sig, cfg.pubPem);
  } catch (e) { log('update rejected:', e.message); return { ok: false, error: ['sig', 'format', 'hash', 'big'].includes(e.message) ? e.message : 'http' }; }
  if (verCmp(b.version, cfg.current) <= 0) return { ok: false, error: 'same' };
  if (verCmp(cfg.shell, b.minShell) < 0) return { ok: false, error: 'installer' };
  // write into a fresh folder first, then swap it in, then point current.json at it
  const final = path.join(cfg.dir, b.version), tmp = final + '.tmp-' + Date.now();
  try {
    fs.mkdirSync(path.join(tmp, 'live'), { recursive: true });
    for (const [n, f] of Object.entries(b.files)) fs.writeFileSync(path.join(tmp, ...n.split('/')), Buffer.from(f.data, 'base64'));
    fs.writeFileSync(path.join(tmp, 'vitrium-update.json'), raw);
    fs.writeFileSync(path.join(tmp, 'vitrium-update.sig'), sig);
    fs.rmSync(final, { recursive: true, force: true });
    fs.renameSync(tmp, final);
    const cur = path.join(cfg.dir, 'current.json');
    fs.writeFileSync(cur + '.tmp', JSON.stringify({ version: b.version }));
    fs.renameSync(cur + '.tmp', cur);
  } catch (e) {
    try { fs.rmSync(tmp, { recursive: true, force: true }); } catch (e2) { /* ignore */ }
    log('update could not be saved:', e.message);
    return { ok: false, error: 'write' };
  }
  log(`update ${b.version} saved, used after a restart`);
  return { ok: true, version: b.version };
}

// at start (app/main.mjs): the saved update if it is valid, newer than the installed files and fits this app
export function pickUpdate(dir, pubPem, shell, bundled) {
  try {
    const cur = JSON.parse(fs.readFileSync(path.join(dir, 'current.json'), 'utf8')).version;
    if (!VER_RE.test(cur) || verCmp(cur, bundled) <= 0) return null;
    const vdir = path.join(dir, cur);
    const raw = fs.readFileSync(path.join(vdir, 'vitrium-update.json'));
    const b = checkPackage(raw, fs.readFileSync(path.join(vdir, 'vitrium-update.sig'), 'utf8'), pubPem);
    if (b.version !== cur || verCmp(shell, b.minShell) < 0) return null;
    for (const [n, f] of Object.entries(b.files)) if (sha256(fs.readFileSync(path.join(vdir, ...n.split('/')))) !== f.sha256) return null;
    return { root: vdir, version: cur, files: Object.keys(b.files) };
  } catch (e) { return null; }
}
