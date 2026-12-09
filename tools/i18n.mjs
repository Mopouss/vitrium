// Translations beyond Slovak and English. The UI is written in Slovak and src/i18n.js maps it to English; every other
// language translates the ENGLISH texts. src/lang/<code>.tsv holds "id<TAB>text" lines, the id being a hash of the
// English text: when an English text changes, its old translation simply stops matching and English shows until it
// is translated again. Preset names and descriptions (src/presets_en.js) are not in here – they stay English.
//   node tools/i18n.mjs export                -> tools/i18n/en.txt: every English text, one per line (\n written as \\n)
//   node tools/i18n.mjs import <code> <files> -> src/lang/<code>.tsv: the translations of en.txt, line for line or
//                                                as "<line no><TAB>text" in parts; checks {placeholders} + HTML tags
//   node tools/i18n.mjs check                 -> how much of each language is translated
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const src = (f) => fs.readFileSync(path.join(root, 'src', f), 'utf8');
export const LANGS = ['cs', 'de', 'es', 'pl', 'pt'];
export const fnv = (s) => { let h = 0x811c9dc5; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); } return (h >>> 0).toString(36); };
const esc = (s) => s.replace(/\\/g, '\\\\').replace(/\t/g, '\\t').replace(/\n/g, '\\n');
const unesc = (s) => s.replace(/\\(.)/g, (m, c) => (c === 'n' ? '\n' : c === 't' ? '\t' : c));

export function englishTexts() {
  let code = src('i18n.js').split('\n').map((l) => (l.includes('//@STUDIO_EN@') ? src('studio_en.js') : l.includes('//@PRESETS_EN@') || l.includes('//@LANGS@') ? '' : l)).join('\n');
  const EN = new Function('localStorage', 'document', 'location', code + ';return I18N.EN;')({ getItem: () => null, setItem() {} }, {}, {});
  const seen = new Set(), out = [];
  for (const v of Object.values(EN)) if (typeof v === 'string' && !seen.has(v)) { seen.add(v); out.push(v); }
  const ids = new Map();
  for (const v of out) { const id = fnv(v); if (ids.has(id)) throw new Error('hash collision: ' + v + ' / ' + ids.get(id)); ids.set(id, v); }
  return out;
}
const marks = (s) => [...(s.match(/\{\w+\}/g) || [])].sort().join() + '|' + [...(s.match(/<\/?[a-z]+/gi) || [])].map((t) => t.toLowerCase()).sort().join();
export function readLang(code) {
  const f = path.join(root, 'src', 'lang', code + '.tsv'), m = new Map();
  if (!fs.existsSync(f)) return m;
  for (const line of fs.readFileSync(f, 'utf8').split('\n')) { const i = line.indexOf('\t'); if (i > 0) m.set(line.slice(0, i), unesc(line.slice(i + 1).replace(/\r$/, ''))); }
  return m;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [cmd, code, ...files] = process.argv.slice(2);
  const en = englishTexts();
  if (cmd === 'export') {
    fs.mkdirSync(path.join(root, 'tools', 'i18n'), { recursive: true });
    fs.writeFileSync(path.join(root, 'tools', 'i18n', 'en.txt'), en.map(esc).join('\n') + '\n');
    console.log(en.length + ' English texts, ' + en.reduce((s, v) => s + v.length, 0) + ' characters -> tools/i18n/en.txt');
  } else if (cmd === 'import') {
    if (!LANGS.includes(code)) throw new Error('unknown language ' + code);
    // the files: either the translations of en.txt line for line, or "<line number><TAB>text" lines in any order and
    // any number of files (translated in parts)
    let all = []; for (const f of files) { const l = fs.readFileSync(f, 'utf8').replace(/\r/g, '').split('\n'); if (l[l.length - 1] === '') l.pop(); all = all.concat(l); }
    let lines = all;
    if (all.length && all.every((l) => /^\d+[\t|]/.test(l))) {
      lines = new Array(en.length).fill(null);
      for (const l of all) { const i = parseInt(l, 10) - 1, t = l.slice(l.search(/[\t|]/) + 1); if (i < 0 || i >= en.length) throw new Error('no line ' + (i + 1)); if (lines[i] !== null) throw new Error('line ' + (i + 1) + ' twice'); lines[i] = t; }
      const miss = lines.map((l, i) => (l === null ? i + 1 : 0)).filter(Boolean); if (miss.length) throw new Error('missing lines: ' + miss.slice(0, 30).join(', ') + (miss.length > 30 ? ' …' : ''));
    }
    if (lines.length !== en.length) throw new Error(`${lines.length} lines, en.txt has ${en.length}`);
    const bad = [];
    lines.forEach((l, i) => { const t = unesc(l); if (!t.trim() || marks(t) !== marks(en[i])) bad.push(`${i + 1}: ${en[i].slice(0, 70)}  =>  ${t.slice(0, 70)}`); });
    if (bad.length) { console.log(bad.slice(0, 40).join('\n')); throw new Error(bad.length + ' line(s) do not match their English line'); }
    const old = readLang(code); // keep translations of texts no longer in en.txt out; keep nothing stale
    fs.mkdirSync(path.join(root, 'src', 'lang'), { recursive: true });
    fs.writeFileSync(path.join(root, 'src', 'lang', code + '.tsv'), lines.map((l, i) => fnv(en[i]) + '\t' + esc(en[i].match(/^\s*/)[0] + unesc(l).trim() + en[i].match(/\s*$/)[0])).join('\n') + '\n');
    console.log(`${code}: ${lines.length} texts (${old.size} before)`);
  } else if (cmd === 'check') {
    for (const c of LANGS) { const m = readLang(c), have = en.filter((v) => m.has(fnv(v))).length; console.log(`${c}: ${have} / ${en.length}` + (have < en.length ? `  (${en.length - have} show in English)` : '')); }
  } else console.log('usage: node tools/i18n.mjs export | import <code> <file> | check');
}
