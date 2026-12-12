// ---------------- tone in words (the helper panel): "teplejšie", "menej basov", "znie to plechovo", "more gain" ----------------
// toneParse(sentence) -> [{ p: property, s: signed amount }]; tonePlan(props) -> knob changes from the current state;
// toneApply(changes, back) sets them (one undo step). Words match by beginning, without diacritics, Slovak / Czech / English.
// Nouns (basy, výšky, reverb…) need a direction (viac / menej / príliš / málo…); adjectives carry one (teplejší = less
// treble); complaints are fixed (plechovo = less fizz, blatisté = less mud, bzučí = less noise). Spliced at //@TONEWORDS@.
const TW_PROPS = { // property -> what one step does: [section.key, step] (amp = the amp the head edits; eq.N = EQ band N)
  bass: [['amp.bass', 1.5], ['amp.depth', 0.8]],
  treble: [['amp.treble', 1.5], ['amp.presence', 1]],
  mid: [['amp.mid', 1.5]],
  gain: [['amp.gain', 1.5]],
  fizz: [['amp.presence', 1.5], ['eq.6', 3]],
  mud: [['amp.bass', 0.8], ['eq.2', 2.5]],
  honk: [['amp.mid', 1], ['eq.3', 2.5]],
  space: [['reverb.mix', 10]],
  echo: [['delay.mix', 8]],
  volume: [['amp.level', 1.2]],
  noise: [['gate.thresh', -4]], // more noise = a lower gate threshold; "less noise" raises it
  width: [['doubler.width', 15]],
  sustain: [['comp.sustain', 1.5]],
};
const TW_ON = { reverb: 1, delay: 1, gate: 1, doubler: 1, comp: 1, eq: 1 }; // turned on when a step adds to them
const TW_RANGE = { amp: [0, 10], eq: [-12, 12], 'reverb.mix': [0, 100], 'delay.mix': [0, 100], 'gate.thresh': [-90, -20], 'doubler.width': [0, 100], 'comp.sustain': [0, 10] };
const TW_NOUN = [ // need a direction word
  ['bass', 'bas basy basov basu basoch bass basses low lows spodok spodky spodku hloubk'],
  ['treble', 'vysk vysky vysok vyskach treble high highs vrch vrchy vrchov vysek vysky'],
  ['mid', 'stred stredy stredov stredu mid mids middle stredu stredni'],
  ['gain', 'skresleni skreslenia skreslenie zkresleni gain gainu distortion drive drivu overdrive'],
  ['space', 'priestor priestoru reverb reverbu dozvuk dozvuku hall room space ambience'],
  ['echo', 'ozvena ozveny ozvien delay delayu echo echa'],
  ['volume', 'hlasitost hlasitosti volume hlasitosti'],
  ['sustain', 'sustain sustainu dlzka'],
  ['noise', 'sum sumu bzucanie bzucania bzucanim hukot hukotu brum brumu noise hum hiss sumeni'],
  ['width', 'sirka sirky stereo width'],
];
const TW_ADJ = [ // [property, sign, words]
  ['treble', -1, 'teplejs teplejsi teplejsie teply teple teplo warm warmer tmavs tmavsi tmavsie tmavy tmave dark darker makk makky makke mellow smooth mekci'],
  ['treble', 1, 'jasnejs jasnejsi jasnejsie bright brighter svetlejs svetlejsi iskriv iskrivejs crisp crisper sparkl jasnejsi'],
  ['bass', 1, 'hutnejs hutnejsi hutnejsie hutny hutne tucnejs tucnejsi fat fatter thick thicker plnejs plnejsi fuller full masivnejs'],
  ['bass', -1, 'tensi tensie thinner tighter'],
  ['bass', 1, 'tenky tenke tenko thin'], // a complaint: too thin -> more bass
  ['gain', 1, 'agresivnejs agresivnejsi agresivnejsie agresivny agresivne heavier tvrdsi tvrdsie crunchier dirtier spinavejs spinavejsi'],
  ['gain', -1, 'cistejs cistejsi cistejsie cleaner jemnejs jemnejsi'],
  ['volume', 1, 'hlasnejs hlasnejsi hlasnejsie louder'],
  ['volume', -1, 'tichs tichsi tichsie quieter softer hlasne hlasno loud'],
  ['fizz', -1, 'plechov plechovo plechove plechovy tinny fizz fizzy pichlav pichlave pichlavo harsh ostre ostro siciv sicive syci'],
  ['mud', -1, 'blatist blatiste blatisto zablaten mud muddy duniv duniva dunive dunivo boomy rozmazane'],
  ['honk', -1, 'nosov nosove nosovo duty dute duto honky nasal boxy krabicov'],
  ['noise', -1, 'bzuci bzucia huci sumi noisy hissy'],
  ['space', 1, 'priestornejs priestornejsi spacious ambient sucho suche dry'],
  ['space', -1, 'susie susejs drier washy'],
  ['width', 1, 'sirsi sirsie sirs wider'],
];
const TW_MORE = 'viac vic vac vacsi vacsie more pridaj pridat pridam pridajte zvys zvysit zvysim silnejs silnejsi plus extra malo malo nedostatok enough boost'.split(' ');
const TW_LESS = 'menej mene min less uber ubrat uberem zniz znizit znizim slabs slabsi bez prilis privela moc too odstran odstranit cut'.split(' ');
const TW_LITTLE = 'trochu trosku trocha mierne kusok bit little slightly tad'.split(' ');
const TW_LOTS = 'velmi ovela vyrazne poriadne riadne fest much lot way very hodne strasne'.split(' ');
const TW_AGAIN = 'este again still'.split(' ');
const twNorm = (s) => String(s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
const twHit = (t, list) => list.some((w) => t === w || (w.length >= 5 && t.startsWith(w)) || (t.length >= 5 && w.startsWith(t) && w.length - t.length <= 2));
const twWords = (s) => s.split(' ');
const TW_NOUN_W = TW_NOUN.map(([p, w]) => [p, twWords(w)]), TW_ADJ_W = TW_ADJ.map(([p, s, w]) => [p, s, twWords(w)]);
let twLast = null; // the last request, for "ešte trochu"
function toneParse(q) {
  const t = twNorm(q).split(' ').filter(Boolean), out = new Map();
  let dir = 0, dirAge = 9, k = 1, again = false;
  let prev = '';
  for (const w of t) {
    const pw = prev; prev = w;
    if (twHit(w, TW_LITTLE)) { k = 0.5; continue; }
    if (twHit(w, TW_LOTS)) { if (pw !== 'too' && pw !== 'prilis') k = 1.8; continue; } // "too much" = just too
    if (TW_AGAIN.includes(w)) { again = true; continue; }
    if (TW_MORE.includes(w) || twHit(w, TW_MORE.filter((x) => x.length >= 5))) { dir = 1; dirAge = 0; continue; }
    if (TW_LESS.includes(w) || twHit(w, TW_LESS.filter((x) => x.length >= 5))) { dir = -1; dirAge = 0; continue; }
    dirAge++;
    const adj = TW_ADJ_W.find(([, , ws]) => twHit(w, ws));
    if (adj) { out.set(adj[0], (out.get(adj[0]) || 0) + adj[1]); continue; }
    const noun = TW_NOUN_W.find(([, ws]) => twHit(w, ws));
    if (noun && dir && dirAge <= 3) out.set(noun[0], (out.get(noun[0]) || 0) + dir);
  }
  let res = [...out].filter(([, s]) => s !== 0).map(([p, s]) => ({ p, s: Math.sign(s) * k }));
  if (!res.length && again && twLast) res = twLast.map((x) => ({ p: x.p, s: Math.sign(x.s) * k }));
  if (res.length) twLast = res;
  return res;
}
function twGet(path) { // [section object, key, range]
  const [sec, key] = path.split('.'), s = sec === 'amp' ? AS() : sec;
  if (sec === 'eq') return [state.eq.bands, +key, TW_RANGE.eq];
  return [state[s], key, TW_RANGE[sec] || TW_RANGE[path]];
}
function tonePlan(props) { // -> [{ path, sec, key, from, to, on }] (only real changes)
  const acc = new Map();
  for (const { p, s } of props) for (const [path, step] of TW_PROPS[p]) acc.set(path, (acc.get(path) || 0) + s * step);
  const out = [];
  for (const [path, d] of acc) {
    const [obj, key, [lo, hi]] = twGet(path), sec = path.split('.')[0];
    const from = obj[key], to = Math.round(Math.min(hi, Math.max(lo, from + d)) * 10) / 10;
    const turnOn = TW_ON[sec] && d > 0 && state[sec] && !state[sec].on;
    if (to !== from || turnOn) out.push({ path, sec, key, from, to, on: !!turnOn });
  }
  return out;
}
function toneApply(ch, back) { // back = undo these changes
  for (const c of ch) {
    const [obj, key] = twGet(c.path);
    obj[key] = back ? c.from : c.to;
    if (c.on) state[c.sec].on = !back;
    if (c.path === 'gate.thresh') gateUser = true;
  }
  refreshAll(); changed(true);
}
const TW_SEC = { amp: 'Zosilňovač', eq: 'EQ', reverb: 'Reverb', delay: 'Delay', gate: 'Gate / swell', doubler: 'Doubler', comp: 'Kompresor' };
const TW_KEY = { gain: 'Gain', bass: 'Bass', mid: 'Middle', treble: 'Treble', presence: 'Presence', depth: 'Depth', level: 'Level', mix: 'Mix', thresh: 'Prah', width: 'Šírka', sustain: 'Sustain' };
function toneLine(c) { // "Zosilňovač · Treble 5.0 → 3.5" (+ "zapnúť")
  const sec = tr(TW_SEC[c.sec]), key = c.sec === 'eq' ? EQ_LABELS[c.key] + ' Hz' : tr(TW_KEY[c.key] || c.key);
  const f = (v) => (c.sec === 'eq' ? (v > 0 ? '+' : '') + v + ' dB' : c.key === 'thresh' ? v + ' dB' : c.key === 'mix' || c.key === 'width' ? Math.round(v) + ' %' : v.toFixed(1));
  return sec + ' · ' + key + ' ' + f(c.from) + ' → ' + f(c.to) + (c.on ? ' (' + tr('zapnem') + ')' : '');
}
