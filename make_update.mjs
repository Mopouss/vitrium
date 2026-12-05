// Makes the signed update package for a GitHub release, so players get the new files with "Install update"
// in Settings → About (no installer, settings and presets stay). See live/updater.mjs for how it is checked.
//
//   node make_update.mjs keygen            once: a new signing key (private key outside the repository,
//                                           public key -> app/update-key.pem, which goes into the app)
//   python build.py
//   cd app && npm run dist        (the installer of the same version: app/dist/Vitrium-Setup.exe)
//   node make_update.mjs [--min-shell 1.1.0] [--setup app/dist/Vitrium-Setup.exe] [--key <private.pem>] [--out dist-update]
//       -> dist-update/vitrium-update.json, vitrium-update.sig, vitrium-update-info.json
//          attach these three and Vitrium-Setup.exe (exactly that file) to the GitHub release (tag v<version>).
//
// --min-shell: the oldest installed app that can take these files. Raise it when the release also changes
// app/main.mjs or needs new libraries – those players' Vitrium then downloads Vitrium-Setup.exe (its SHA-256 is
// signed here), installs it silently and opens again.
// Keep the private key safe and private (never commit it): without it no update can be made for apps that have
// the matching public key; a new key needs a new installer for everyone.
import crypto from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';
import { UPDATE_FILES, MORE_FILES, MORE_SINCE, checkPackage, verCmp } from './live/updater.mjs';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 && args[i + 1] ? args[i + 1] : d; };
const KEY = opt('--key', path.join(os.homedir(), '.vitrium', 'update-signing-key.pem'));
const PUB = path.join(ROOT, 'app', 'update-key.pem');

if (args[0] === 'keygen') {
  if (fs.existsSync(KEY)) { console.error(`A signing key already exists: ${KEY}\nDelete it yourself first if you really want a new one.`); process.exit(1); }
  const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519');
  fs.mkdirSync(path.dirname(KEY), { recursive: true });
  fs.writeFileSync(KEY, privateKey.export({ type: 'pkcs8', format: 'pem' }), { mode: 0o600 });
  fs.writeFileSync(PUB, publicKey.export({ type: 'spki', format: 'pem' }));
  console.log(`private key: ${KEY}  (back it up, never commit it)\npublic key:  ${PUB}  (goes into the app)`);
  process.exit(0);
}

const version = JSON.parse(fs.readFileSync(path.join(ROOT, 'app', 'package.json'), 'utf8')).version;
let minShell = opt('--min-shell', MORE_SINCE);
if (verCmp(minShell, MORE_SINCE) < 0) { console.warn(`--min-shell raised to ${MORE_SINCE}: older apps cannot load the engine files in "more" (they get the installer).`); minShell = MORE_SINCE; }
const out = path.resolve(ROOT, opt('--out', 'dist-update'));
const html = fs.readFileSync(path.join(ROOT, 'Vitrium.html'), 'utf8');
if (!html.includes(`APP_VERSION = '${version}'`)) { console.error(`Vitrium.html is not built for version ${version} – run python build.py first.`); process.exit(1); }
if (!fs.existsSync(KEY)) { console.error(`No signing key at ${KEY} – run: node make_update.mjs keygen`); process.exit(1); }

const pack = (list) => {
  const o = {};
  for (const n of list) {
    const buf = fs.readFileSync(path.join(ROOT, ...n.split('/')));
    o[n] = { sha256: crypto.createHash('sha256').update(buf).digest('hex'), data: buf.toString('base64') };
  }
  return o;
};
const files = pack(UPDATE_FILES), more = pack(MORE_FILES);
const setupPath = path.resolve(ROOT, opt('--setup', path.join('app', 'dist', 'Vitrium-Setup.exe')));
let setup = null;
if (fs.existsSync(setupPath)) {
  const buf = fs.readFileSync(setupPath);
  setup = { name: 'Vitrium-Setup.exe', sha256: crypto.createHash('sha256').update(buf).digest('hex'), size: buf.length };
} else console.warn(`No installer at ${setupPath}: apps older than ${minShell} will only get a link to the release page.`);
const raw = Buffer.from(JSON.stringify({ app: 'Vitrium', version, minShell, made: new Date().toISOString(), files, more, ...(setup ? { setup } : {}) }));
const sig = crypto.sign(null, raw, crypto.createPrivateKey(fs.readFileSync(KEY))).toString('base64');
checkPackage(raw, sig, fs.readFileSync(PUB, 'utf8')); // the app's public key must accept it
fs.mkdirSync(out, { recursive: true });
fs.writeFileSync(path.join(out, 'vitrium-update.json'), raw);
fs.writeFileSync(path.join(out, 'vitrium-update.sig'), sig + '\n');
fs.writeFileSync(path.join(out, 'vitrium-update-info.json'), JSON.stringify({ version, minShell, setup: !!setup }) + '\n');
console.log(`update ${version} (for apps ${minShell}+): ${UPDATE_FILES.length + MORE_FILES.length} files, ${(raw.length / 1024).toFixed(0)} KB -> ${out}`);
if (setup) console.log(`installer: ${setupPath} (${(setup.size / 1048576).toFixed(0)} MB) – upload this exact file as Vitrium-Setup.exe`);
