// ---------------- fretboard with scales (panel above the practice player) ----------------
// Opens with "Stupnice" in the player bar (or the helper). Key + scale + tuning (the tuner's list) -> every note of the
// scale on frets 0-22, the root in the accent colour, note names or intervals. "Podľa skladby" takes the key the chord
// analysis found (major -> major pentatonic, minor -> minor pentatonic). While sound is on, the note you play lights up
// on the neck (YIN on the same input the tuner reads) and says whether it is in the scale. Spliced at //@FRETBOARD@.
const FB_SCALES = [
  ['pentm', 'Molová pentatonika', [0, 3, 5, 7, 10]], ['pentM', 'Durová pentatonika', [0, 2, 4, 7, 9]], ['blues', 'Blues', [0, 3, 5, 6, 7, 10]],
  ['minor', 'Molová (aiolská)', [0, 2, 3, 5, 7, 8, 10]], ['major', 'Durová (iónska)', [0, 2, 4, 5, 7, 9, 11]], ['dorian', 'Dórska', [0, 2, 3, 5, 7, 9, 10]],
  ['mixo', 'Mixolýdická', [0, 2, 4, 5, 7, 9, 10]], ['phryg', 'Frýgická', [0, 1, 3, 5, 7, 8, 10]], ['harm', 'Harmonická mol', [0, 2, 3, 5, 7, 8, 11]],
];
const FB_IV = ['1', 'b2', '2', 'b3', '3', '4', 'b5', '5', 'b6', '6', 'b7', '7'];
const FB_FRETS = 22, K_FB = 'gitamp.fretboard.v1';
const FB = { open: false, root: 9, scale: 'pentm', tune: 'std', label: 'note', timer: 0, busy: false, buf: null, hist: [], midi: -1 };
const fbScale = () => (FB_SCALES.find((s) => s[0] === FB.scale) || FB_SCALES[0]);
const fbTuning = () => (TUNINGS.find((t) => t[0] === FB.tune) || TUNINGS[0]);
function fbLoad() {
  try {
    const o = JSON.parse(LS.get(K_FB) || '{}');
    if (o.root >= 0 && o.root < 12) FB.root = o.root | 0;
    if (FB_SCALES.some((s) => s[0] === o.scale)) FB.scale = o.scale;
    if (TUNINGS.some((t) => t[0] === o.tune)) FB.tune = o.tune; else FB.tune = TUN.tune;
    if (o.label === 'iv') FB.label = 'iv';
  } catch (e) { /* defaults */ }
}
const fbSave = () => LS.set(K_FB, JSON.stringify({ root: FB.root, scale: FB.scale, tune: FB.tune, label: FB.label }));
function fbDraw() { // the neck as SVG: strings low (bottom) to high (top), like looking down at the guitar
  const svg = $('#fbNeck'); if (!svg) return;
  const notes = fbTuning()[2], S = notes.length, set = fbScale()[2];
  const NM = keySpell(FB.root, set.includes(3) && !set.includes(4)); // Gb in Bb minor, F# in D major
  // the neck is at most 230 px tall (.fb-neck): on a wide window it gets longer frets instead of empty sides
  const H = 34 + S * 26, cw = svg.clientWidth || 0, W = Math.max(1240, Math.round(cw * H / 230)), x0 = 64, nutW = 6, fw = (W - x0 - 10) / (FB_FRETS + 0.5);
  const fx = (f) => (f === 0 ? x0 - 22 : x0 + nutW + (f - 0.5) * fw), sy = (s) => 18 + (S - 1 - s) * 26;
  const parts = [];
  parts.push(`<rect class="fb-wood" x="${x0}" y="6" width="${W - x0 - 4}" height="${H - 20}" rx="4"/>`);
  for (const f of [3, 5, 7, 9, 15, 17, 19, 21]) parts.push(`<circle class="fb-inlay" cx="${fx(f)}" cy="${(H - 14) / 2 + 3}" r="5"/>`);
  for (const dy of [-26, 26]) parts.push(`<circle class="fb-inlay" cx="${fx(12)}" cy="${(H - 14) / 2 + 3 + dy * (S > 4 ? 1.5 : 1) / 1.5}" r="5"/>`);
  parts.push(`<rect class="fb-nut" x="${x0}" y="6" width="${nutW}" height="${H - 20}"/>`);
  for (let f = 1; f <= FB_FRETS; f++) { const x = x0 + nutW + f * fw; parts.push(`<line class="fb-fret" x1="${x}" y1="6" x2="${x}" y2="${H - 14}"/>`); }
  for (let f = 1; f <= FB_FRETS; f++) if ([3, 5, 7, 9, 12, 15, 17, 19, 21].includes(f)) parts.push(`<text class="fb-fn" x="${fx(f)}" y="${H - 1}">${f}</text>`);
  for (let s = 0; s < S; s++) {
    const y = sy(s);
    parts.push(`<line class="fb-str" x1="${x0}" y1="${y}" x2="${W - 4}" y2="${y}" style="stroke-width:${(0.8 + (S - 1 - s) * 0.32).toFixed(2)}"/>`);
    parts.push(`<text class="fb-os" x="11" y="${y + 4}">${CH_NAMES[notes[s] % 12]}</text>`);
    for (let f = 0; f <= FB_FRETS; f++) {
      const m = notes[s] + f, iv = (((m - FB.root) % 12) + 12) % 12;
      const inS = set.includes(iv), here = FB.midi >= 0 && m % 12 === FB.midi % 12, exact = here && m === FB.midi;
      if (!inS && !here) continue;
      const cls = 'fb-dot' + (iv === 0 ? ' root' : '') + (inS ? '' : ' out') + (here ? ' now' : '') + (exact ? ' exact' : '');
      const lab = FB.label === 'iv' ? FB_IV[iv] : NM[m % 12];
      parts.push(`<g class="${cls}"><circle cx="${fx(f)}" cy="${y}" r="11"/><text x="${fx(f)}" y="${y + 4}">${lab}</text></g>`);
    }
  }
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  svg.innerHTML = parts.join('');
  const now = $('#fbNow');
  if (FB.midi < 0) now.textContent = running ? tr('Zahraj tón – ukáže sa na hmatníku.') : tr('Zapni zvuk a tón, ktorý zahráš, sa ukáže na hmatníku.');
  else {
    const iv = (((FB.midi - FB.root) % 12) + 12) % 12, inS = set.includes(iv);
    now.textContent = tr('Hráš {n} – {r}', { n: NM[FB.midi % 12], r: tr(inS ? (iv === 0 ? 'základný tón' : 'v stupnici') : 'mimo stupnice') });
  }
  now.classList.toggle('out', FB.midi >= 0 && !set.includes((((FB.midi - FB.root) % 12) + 12) % 12));
}
function fbFromSong() { // the key the chord analysis found
  const K = PLY.ch && PLY.ch.key;
  if (!K) { $('#fbNow').textContent = tr('Najprv v prehrávači načítaj skladbu a zapni Akordy.'); return; }
  FB.root = (((K.root + (PLY.pitch || 0)) % 12) + 12) % 12; FB.scale = K.minor ? 'pentm' : 'pentM';
  fbSync(); fbSave(); fbDraw();
}
function fbSync() { $('#fbRoot').value = String(FB.root); $('#fbScale').value = FB.scale; $('#fbTune').value = FB.tune; $('#fbLab').textContent = tr(FB.label === 'iv' ? 'Intervaly' : 'Noty'); }
function fbTick() { // the played note, from the same input the tuner reads
  if (!FB.open || !running || FB.busy) return;
  const show = (buf, sr) => {
    const f = yin(buf.length > 4096 ? buf.subarray(buf.length - 4096) : buf, sr);
    let m = -1;
    if (f) { FB.hist.push(f); if (FB.hist.length > 3) FB.hist.shift(); const fm = FB.hist.slice().sort((a, b) => a - b)[FB.hist.length >> 1]; m = Math.round(69 + 12 * Math.log2(fm / TUN.a4)); } else FB.hist = [];
    if (m !== FB.midi) { FB.midi = m; fbDraw(); }
  };
  if (LIVE) {
    FB.busy = true;
    fetch('/api/tuner', { cache: 'no-store' }).then((r) => (r.status === 200 ? r.arrayBuffer() : null))
      .then((ab) => { if (ab && ab.byteLength >= 4096 && FB.open) show(new Float32Array(ab), Live.rate); })
      .catch(() => { /* engine gone */ }).finally(() => { FB.busy = false; });
  } else if (nodes && ctx) {
    if (!FB.buf || FB.buf.length !== nodes.an.fftSize) FB.buf = new Float32Array(nodes.an.fftSize);
    nodes.an.getFloatTimeDomainData(FB.buf); show(FB.buf, ctx.sampleRate);
  }
}
function fbShow(on) {
  const p = $('#fbPanel'); if (!p) return;
  FB.open = on === undefined ? !FB.open : !!on;
  p.hidden = !FB.open; document.body.classList.toggle('fb-open', FB.open);
  const b = $('#plScales'); if (b) { b.classList.toggle('on', FB.open); b.setAttribute('aria-expanded', String(FB.open)); }
  clearInterval(FB.timer); FB.timer = 0; FB.midi = -1; FB.hist = [];
  if (FB.open) { fbSync(); fbDraw(); FB.timer = setInterval(fbTick, 90); }
  popPlaceAll(); // the trainer / Jam cards move above it (or back down)
}
function fbSetup() {
  fbLoad();
  let rz = 0; window.addEventListener('resize', () => { if (!FB.open) return; clearTimeout(rz); rz = setTimeout(fbDraw, 120); });
  const p = el('section', 'fbpanel'); p.id = 'fbPanel'; p.hidden = true; p.setAttribute('aria-label', tr('Hmatník so stupnicami'));
  const bar = el('div', 'fb-bar');
  bar.append(el('h3', null, 'Hmatník'));
  const root = el('select'); root.id = 'fbRoot'; root.setAttribute('aria-label', tr('Tónina'));
  KEY_OPTS.forEach((n, i) => { const o = el('option', null, n); o.value = String(i); root.append(o); });
  const sc = el('select'); sc.id = 'fbScale'; sc.setAttribute('aria-label', tr('Stupnica'));
  FB_SCALES.forEach(([id, name]) => { const o = el('option', null, name); o.value = id; sc.append(o); });
  const tu = el('select'); tu.id = 'fbTune'; tu.setAttribute('aria-label', tr('Ladenie'));
  TUNINGS.forEach(([id, name]) => { const o = el('option', null, name); o.value = id; tu.append(o); });
  root.addEventListener('change', () => { FB.root = +root.value; fbSave(); fbDraw(); });
  sc.addEventListener('change', () => { FB.scale = sc.value; fbSave(); fbDraw(); });
  tu.addEventListener('change', () => { FB.tune = tu.value; fbSave(); fbDraw(); });
  const lab = el('button', 'small-btn', 'Noty'); lab.id = 'fbLab'; lab.type = 'button'; lab.title = tr('Prepnúť názvy tónov a intervaly (1 = základný tón)');
  lab.addEventListener('click', () => { FB.label = FB.label === 'iv' ? 'note' : 'iv'; fbSave(); fbSync(); fbDraw(); });
  const song = el('button', 'small-btn', 'Podľa skladby'); song.id = 'fbSong'; song.type = 'button'; song.title = tr('Tónina z akordov skladby v prehrávači');
  song.addEventListener('click', fbFromSong);
  const now = el('span', 'fb-now'); now.id = 'fbNow'; now.setAttribute('aria-live', 'polite');
  const x = el('button', 'pl-btn fb-x', '×'); x.type = 'button'; x.title = tr('Zavrieť'); x.setAttribute('aria-label', tr('Zavrieť'));
  x.addEventListener('click', () => fbShow(false));
  bar.append(root, sc, tu, lab, song, now, x);
  const neck = sv('svg', { id: 'fbNeck', class: 'fb-neck', role: 'img', 'aria-label': tr('Hmatník') });
  p.append(bar, neck);
  document.body.append(p);
  const btn = el('button', 'small-btn pl-scales', '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="1.6" d="M2 7h20M2 12h20M2 17h20M7 5v14M13 5v14M19 5v14"/><circle cx="10" cy="12" r="2.2" fill="currentColor"/><circle cx="16" cy="7" r="2.2" fill="currentColor"/><circle cx="16" cy="17" r="2.2" fill="currentColor"/></svg>');
  btn.append(el('span', 'pl-sclbl', 'Stupnice')); btn.setAttribute('aria-label', tr('Stupnice')); btn.id = 'plScales'; btn.type = 'button';
  btn.title = tr('Hmatník so stupnicou – kde na krku sú tóny tóniny'); btn.setAttribute('aria-controls', 'fbPanel'); btn.setAttribute('aria-expanded', 'false');
  btn.addEventListener('click', () => fbShow());
  $('#plChords').after(btn);
}
