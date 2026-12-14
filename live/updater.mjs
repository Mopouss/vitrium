// ===================== Vitrium updates without reinstalling =====================
// A release on GitHub may carry a small signed package with the files that change most: the page (Vitrium.html)
// and the sound engine (live/*.mjs). When the player clicks "Install update", the engine downloads it, checks the
// signature (ed25519, the public key is built into the app) and every file's SHA-256, and saves the files to
//   <user data>/updates/<version>/   +   <user data>/updates/current.json
// The app (app/main.mjs) checks the same things again at every start and only then uses those files; if anything
// is wrong it simply runs the installed version. Nothing here runs by itself: only on the player's click.
//
// Release assets:  vitrium-update.json  { app, version, minShell, files: { "<path>": { sha256, data: base64 } },
//                                         setup: { name: "Vitrium-Setup.exe", sha256, size } }
//                  vitrium-update.sig   base64 ed25519 signature of the exact bytes of vitrium-update.json
//                  vitrium-update-info.json  { version, minShell, setup } – small, only to decide what the button offers
//                  Vitrium-Setup.exe    the whole program, for apps older than minShell: downloaded, its SHA-256
//                                       compared with the signed one, then run silently (the app closes, installs
//                                       itself over the old one and opens again – no wizard)
// Made by make_update.mjs (repository root).
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';

// the only files an update may replace (the app's own window code, main.mjs, still needs the installer).
// UPDATE_FILES travel in "files": apps 1.0.x accept a package only if "files" holds exactly these.
export const UPDATE_FILES = ['Vitrium.html', 'live/engine.mjs', 'live/dsp_host.mjs', 'live/wasapi.mjs', 'live/direct_worker.mjs', 'live/recorder.mjs', 'live/updater.mjs'];
// engine files added later travel in "more", which apps 1.0.x ignore. A package with them is made for apps
// MORE_SINCE+ only (minShell), so a 1.0.x app takes the whole-installer path, which its own check still allows.
// Newer apps need MORE_FILES and accept further live/*.mjs files there, so adding a file never locks them out.
export const MORE_FILES = ['live/studio.mjs', 'live/studio_mix.mjs', 'live/studio_dsp.mjs', 'live/studio_sounds.mjs', 'live/studio_tabs.mjs', 'live/plugin_bridge.mjs', 'live/plugin_worker.mjs', 'live/flac.mjs', 'live/lame_mp3.mjs', 'live/studio_reamp.mjs', 'live/flac_dec.mjs', 'live/studio_rec.mjs', 'live/demucs.mjs', 'live/demucs_worker.mjs', 'live/stems.mjs'];
export const MORE_SINCE = '1.1.0';
const MORE_RE = /^live\/[a-z0-9_]+\.mjs$/;
export const packageFiles = (b) => ({ ...b.files, ...(b.more || {}) });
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
  const more = Object.keys(b.more || {});
  if (MORE_FILES.some((n) => !more.includes(n)) || more.some((n) => !MORE_RE.test(n) || names.includes(n)) || verCmp(b.minShell, MORE_SINCE) < 0) throw new Error('format');
  const all = packageFiles(b);
  for (const n of Object.keys(all)) {
    const f = all[n];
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
// downloads into memory (sink = null) or straight into a file (sink = path); onProgress(got, total)
async function download(url, limit, onProgress, sink = null, timeoutMs = 60000) {
  const r = await fetch(url, { headers: { 'User-Agent': 'Vitrium' }, signal: AbortSignal.timeout(timeoutMs), redirect: 'follow' });
  if (!r.ok || !r.body) throw new Error('http');
  const total = Number(r.headers.get('content-length') || 0);
  if (total > limit) throw new Error('big');
  const parts = [], hash = crypto.createHash('sha256'), fd = sink ? fs.openSync(sink, 'w') : null;
  let got = 0, lastT = 0;
  try {
    for await (const chunk of r.body) {
      const c = Buffer.from(chunk);
      got += c.length;
      if (got > limit) throw new Error('big');
      hash.update(c);
      if (fd !== null) fs.writeSync(fd, c); else parts.push(c);
      const now = Date.now();
      if (onProgress && now - lastT > 120) { lastT = now; onProgress(got, total); }
    }
  } finally { if (fd !== null) fs.closeSync(fd); }
  if (onProgress) onProgress(got, total || got);
  return { buf: fd === null ? Buffer.concat(parts) : null, sha: hash.digest('hex'), size: got };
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
    const i = JSON.parse((await download(info.browser_download_url, 4096)).buf.toString('utf8'));
    const pkg = asset(j, 'vitrium-update.json'), setup = asset(j, 'Vitrium-Setup.exe');
    if (!VER_RE.test(i.version) || !VER_RE.test(i.minShell)) out.update.reason = 'format';
    else if (verCmp(i.version, cfg.current) <= 0) out.update.reason = 'same';
    else if (verCmp(cfg.shell, i.minShell) >= 0) { out.update.canInstall = true; out.update.version = i.version; out.update.size = (pkg && pkg.size) || 0; }
    else if (i.setup && setup && cfg.canRunInstaller) { // the new files need a newer app: the whole program, installed by itself
      out.update.canFull = true; out.update.version = i.version; out.update.size = setup.size || 0;
    } else out.update.reason = 'installer';
  } catch (e) { out.update.reason = 'info'; }
  return out;
}

// "Install update": download, check, save. The new files are used after the next start.
// the signed package of the newest release (checked), or { error }
async function signedPackage(cfg, repo, onProgress, log) {
  const rel = await fetchRelease(cfg, repo);
  if (!rel.ok) return rel;
  const a = asset(rel.j, 'vitrium-update.json'), s = asset(rel.j, 'vitrium-update.sig');
  if (!a || !s) return { ok: false, error: 'nopkg' };
  try {
    const raw = (await download(a.browser_download_url, 40 << 20, onProgress)).buf;
    const sig = (await download(s.browser_download_url, 4096)).buf.toString('utf8');
    return { ok: true, raw, sig, b: checkPackage(raw, sig, cfg.pubPem), j: rel.j };
  } catch (e) { log('update rejected:', e.message); return { ok: false, error: ['sig', 'format', 'hash', 'big'].includes(e.message) ? e.message : 'http' }; }
}

export async function installUpdate(cfg, repo, log = () => {}, onProgress = null) {
  if (!cfg.pubPem || !cfg.dir) return { ok: false, error: 'unsupported' };
  const pk = await signedPackage(cfg, repo, onProgress, log);
  if (!pk.ok) return pk;
  const { b, raw, sig } = pk;
  if (verCmp(b.version, cfg.current) <= 0) return { ok: false, error: 'same' };
  if (verCmp(cfg.shell, b.minShell) < 0) return { ok: false, error: 'installer' };
  // write into a fresh folder first, then swap it in, then point current.json at it
  const final = path.join(cfg.dir, b.version), tmp = final + '.tmp-' + Date.now();
  try {
    fs.mkdirSync(path.join(tmp, 'live'), { recursive: true });
    for (const [n, f] of Object.entries(packageFiles(b))) fs.writeFileSync(path.join(tmp, ...n.split('/')), Buffer.from(f.data, 'base64'));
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

// "Install update" when the new version needs the whole program: the installer is downloaded next to the updates,
// its SHA-256 must match the signed package; the app then closes and runs it silently (see app/main.mjs)
export async function downloadSetup(cfg, repo, log = () => {}, onProgress = null) {
  if (!cfg.pubPem || !cfg.dir || !cfg.canRunInstaller) return { ok: false, error: 'unsupported' };
  const pk = await signedPackage(cfg, repo, null, log);
  if (!pk.ok) return pk;
  const { b, j } = pk, a = asset(j, 'Vitrium-Setup.exe');
  if (!b.setup || b.setup.name !== 'Vitrium-Setup.exe' || !/^[0-9a-f]{64}$/.test(b.setup.sha256) || !a) return { ok: false, error: 'nopkg' };
  if (verCmp(b.version, cfg.current) <= 0) return { ok: false, error: 'same' };
  const dir = path.join(cfg.dir, 'setup'), file = path.join(dir, `Vitrium-Setup-${b.version}.exe`), part = file + '.part';
  try {
    fs.mkdirSync(dir, { recursive: true });
    const d = await download(a.browser_download_url, 600 << 20, onProgress, part, 30 * 60000);
    if (d.sha !== b.setup.sha256) { fs.rmSync(part, { force: true }); log('installer rejected: wrong SHA-256'); return { ok: false, error: 'hash' }; }
    fs.rmSync(file, { force: true });
    fs.renameSync(part, file);
  } catch (e) {
    try { fs.rmSync(part, { force: true }); } catch (e2) { /* ignore */ }
    log('installer download failed:', e.message);
    return { ok: false, error: e.message === 'big' ? 'big' : 'http' };
  }
  log(`installer ${b.version} downloaded and checked`);
  return { ok: true, version: b.version, file };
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
    const all = packageFiles(b);
    for (const [n, f] of Object.entries(all)) if (sha256(fs.readFileSync(path.join(vdir, ...n.split('/')))) !== f.sha256) return null;
    return { root: vdir, version: cur, files: Object.keys(all) };
  } catch (e) { return null; }
}
