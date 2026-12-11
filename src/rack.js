// ---------------- studio compressor (a rack unit after the reverb) ----------------
// A FET-style studio compressor in a 19" rack panel across the whole width, between the pedals after the cab and the
// looper, so no pedal changes size. Input drives a fixed threshold (the level is given back), Output trims, Attack and
// Release in the ranges of the classic FET units, Ratio buttons 4 / 8 / 12 / 20 / All, Mix for parallel compression;
// the needle shows the gain reduction. DSP: the studio compressor block in FxProcessor (src/worklet.js).
// Spliced into app.js at //@RACK@.
const SC_RATIOS = [['4', '4:1'], ['8', '8:1'], ['12', '12:1'], ['20', '20:1'], ['all', 'All']];
let scShown = 0, scNeedle = null, scRead = null;
function buildRack() {
  const r = el('div', 'rack'); r.id = 'rack';
  r.setAttribute('role', 'group'); r.setAttribute('aria-label', tr('Štúdiový kompresor'));
  const ear = () => { const e = el('span', 'rk-ear'); e.setAttribute('aria-hidden', 'true'); e.append(el('i'), el('i')); return e; };
  const head = el('div', 'rk-head');
  head.append(el('div', 'rk-name', 'Štúdiový kompresor'), el('div', 'rk-sub', 'FET · za reverbom'));
  const pow = el('button', 'rk-pow'); pow.type = 'button';
  pow.title = tr('Zapnúť / vypnúť'); pow.setAttribute('aria-label', tr('Štúdiový kompresor') + ': ' + tr('Zapnúť / vypnúť'));
  pow.append(el('span', 'rk-led'), el('span', 'rk-powt', 'Zap.'));
  pow.addEventListener('click', () => { state.scomp.on = !state.scomp.on; changed(true); refreshAll(); });
  head.append(pow);
  midiTarget('sw:scomp', { kind: 'sw', group: 'Štúdiový kompresor', label: 'Zapnúť / vypnúť',
    run: () => { pow.click(); return tr('Štúdiový kompresor') + ' ' + tr(state.scomp.on ? 'zap.' : 'vyp.'); } });
  midiLearnOn(pow, 'sw:scomp');

  const kb = el('div', 'rk-knobs');
  [{ k: 'input', label: 'Input', min: 0, max: 10, def: 4, dec: 1, title: 'Ako silno kompresor stláča (hlasitosť sa vyrovná sama)' },
    { k: 'output', label: 'Output', min: -20, max: 20, def: 0, unit: ' dB' },
    { k: 'attack', label: 'Attack', min: 0.02, max: 0.8, def: 0.2, dec: 2, unit: ' ms', log: true },
    { k: 'release', label: 'Release', min: 50, max: 1100, def: 300, dec: 0, unit: ' ms', log: true },
    { k: 'mix', label: 'Mix', min: 0, max: 100, def: 100, dec: 0, unit: ' %', title: 'Paralelná kompresia: koľko stlačeného zvuku je počuť' }]
    .forEach((d) => kb.append(makeKnob(d, () => state.scomp[d.k], (v) => setParam('scomp', d.k, v), 's', { id: 'k:scomp.' + d.k, group: 'Štúdiový kompresor' })));

  const rat = el('div', 'rk-ratio'); rat.setAttribute('role', 'group'); rat.setAttribute('aria-label', 'Ratio');
  rat.append(el('div', 'rk-cap', 'Ratio'));
  const rb = SC_RATIOS.map(([v, lab]) => {
    const b = el('button', 'rk-rb'); b.type = 'button'; b.textContent = lab;
    if (v === 'all') b.title = tr('Všetky tlačidlá naraz: skoro limiter, tvrdší a špinavší zvuk');
    b.addEventListener('click', () => { state.scomp.ratio = v; changed(true); refreshAll(); });
    rat.append(b); return [v, b];
  });

  const vu = el('div', 'rk-vu');
  const svg = sv('svg', { viewBox: '0 0 120 64', 'aria-hidden': 'true' });
  const G = [0, 1, 2, 3, 5, 7, 10, 15, 20], ang = (g) => 50 - 100 * Math.min(1, g / 20); // 0 dB on the right
  const pt = (a, rr) => [60 + rr * Math.sin(a * Math.PI / 180), 60 - rr * Math.cos(a * Math.PI / 180)];
  G.forEach((g) => {
    const [x1, y1] = pt(ang(g), 44), [x2, y2] = pt(ang(g), g % 5 === 0 || g < 4 ? 50 : 48);
    sv('line', { x1, y1, x2, y2, class: 'rk-tick' }, svg);
    if ([0, 3, 5, 10, 20].includes(g)) { const [tx, ty] = pt(ang(g), 56); const t = sv('text', { x: tx, y: ty + 2, class: 'rk-num' }, svg); t.textContent = g; }
  });
  scNeedle = sv('line', { x1: 60, y1: 60, x2: 60, y2: 14, class: 'rk-needle', transform: 'rotate(50 60 60)' }, svg);
  sv('circle', { cx: 60, cy: 60, r: 4, class: 'rk-hub' }, svg);
  scRead = el('div', 'rk-read');
  const vl = el('div', 'rk-vul'); vl.append(el('span', '', 'Stláčanie (dB)'), scRead);
  vu.append(svg, vl);

  r.append(ear(), head, kb, rat, vu, ear());
  refreshers.push(() => {
    const on = !!state.scomp.on;
    r.classList.toggle('off', !on); pow.setAttribute('aria-pressed', String(on));
    rb.forEach(([v, b]) => b.setAttribute('aria-pressed', String(state.scomp.ratio === v)));
  });
  return r;
}
function rackMeter() { // from meterLoop: the needle follows the gain reduction
  if (!scNeedle) return;
  const want = running && state.scomp.on ? mtr.sgr : 0;
  scShown += (want > scShown ? 0.5 : 0.18) * (want - scShown);
  mtr.sgr *= 0.6;
  const a = 50 - 100 * Math.min(1, scShown / 20);
  scNeedle.setAttribute('transform', `rotate(${a.toFixed(1)} 60 60)`);
  scRead.textContent = state.scomp.on ? '−' + scShown.toFixed(1) : '';
}
