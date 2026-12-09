// ---------------- tuner modes: needle, strobe, all strings at once ----------------
// Spliced into app.js at //@TUNER@ (shares its scope: tr, $, LS, tunerOn, running). The needle is app.js's YIN.
// Strobe: bands that drift as fast as the note is off (one band twice as fast, for the last cent), like a strobe
// tuner's disc; standing still = in tune. All strings: strum the open strings, one FFT of the last ~0.7 s finds each
// string near where the chosen tuning expects it. An estimate: the lower strings' overtones sit right on the B and the
// high E string (and the low D's octave on the D in Drop D): such a reading is marked ≈ – it can be pulled a little,
// or be the overtone alone when that string was not played. Finish those strings one by one with the needle or strobe.
const K_TUNER = 'gitamp.tuner.v1';
const TUNINGS = [ // [id, name, MIDI notes low to high]
  ['std', 'Štandardné E A D G B E', [40, 45, 50, 55, 59, 64]],
  ['dropd', 'Drop D (D A D G B E)', [38, 45, 50, 55, 59, 64]],
  ['eb', 'O pol tónu nižšie (Eb)', [39, 44, 49, 54, 58, 63]],
  ['d', 'O celý tón nižšie (D)', [38, 43, 48, 53, 57, 62]],
  ['dropc', 'Drop C (C G C F A D)', [36, 43, 48, 53, 57, 62]],
  ['dadgad', 'DADGAD', [38, 45, 50, 55, 57, 62]],
  ['openg', 'Open G (D G D G B D)', [38, 43, 50, 55, 59, 62]],
  ['bass', 'Basa E A D G', [28, 33, 38, 43]],
  ['bass5', 'Basa 5 strún B E A D G', [23, 28, 33, 38, 43]],
];
const TUN = { mode: 'needle', a4: 440, tune: 'std', cents: 0, has: false, seen: 0, ph: 0, raf: 0, last: 0, poly: [], tick: 0 };
const tunNotes = () => (TUNINGS.find((t) => t[0] === TUN.tune) || TUNINGS[0])[2];
const tunNoteName = (m) => NOTES[((m % 12) + 12) % 12] + (Math.floor(m / 12) - 1);

function tunFft(re, im) { // in place, radix 2
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) { let b = n >> 1; for (; j & b; b >>= 1) j ^= b; j ^= b; if (i < j) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; } }
  for (let len = 2; len <= n; len <<= 1) {
    const a = -2 * Math.PI / len, wr = Math.cos(a), wi = Math.sin(a), h = len >> 1;
    for (let i = 0; i < n; i += len) {
      let cr = 1, ci = 0;
      for (let k = 0; k < h; k++) {
        const p = i + k, q = p + h, xr = re[q] * cr - im[q] * ci, xi = re[q] * ci + im[q] * cr;
        re[q] = re[p] - xr; im[q] = im[p] - xi; re[p] += xr; im[p] += xi;
        const t = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = t;
      }
    }
  }
}
// every string of a tuning at once: [{ note, cents (null = not heard), level, sure }]
function polyTune(buf, sr, notes, a4 = 440) {
  const N = buf.length, P = 2 * (1 << Math.ceil(Math.log2(N))), re = new Float64Array(P), im = new Float64Array(P);
  for (let i = 0; i < N; i++) re[i] = buf[i] * (0.5 - 0.5 * Math.cos(2 * Math.PI * i / (N - 1)));
  tunFft(re, im);
  const bw = sr / P, K = Math.min(P >> 1, Math.ceil(2600 / bw)), mag = new Float64Array(K + 2);
  for (let k = 0; k < K + 2; k++) mag[k] = Math.hypot(re[k], im[k]);
  const lo = Math.floor(28 / bw), band = Array.from(mag.subarray(lo, Math.ceil(1500 / bw))).sort((a, b) => a - b);
  const floor = band[band.length >> 1] || 1e-12, top = band[band.length - 1] || 1e-12;
  const M = (f) => { const k = Math.round(f / bw); return k < 1 || k > K ? 0 : Math.max(mag[k - 1], mag[k], mag[k + 1]); };
  const peakAt = (k) => { // the exact frequency of a peak: a parabola through the log magnitudes (Hann ≈ Gaussian)
    const a = Math.log(mag[k - 1] + 1e-30), b = Math.log(mag[k] + 1e-30), c = Math.log(mag[k + 1] + 1e-30), den = a - 2 * b + c;
    return (k + (Math.abs(den) > 1e-12 ? Math.max(-0.5, Math.min(0.5, 0.5 * (a - c) / den)) : 0)) * bw;
  };
  const found = []; // the strings read so far, low to high: their overtones can sit where a higher string is expected
  const order = notes.map((n, i) => i).sort((a, b) => notes[a] - notes[b]), out = [];
  for (const idx of order) out[idx] = one(notes[idx]);
  return out;
  function one(note) {
    const f0 = a4 * Math.pow(2, (note - 69) / 12), k0 = Math.max(2, Math.floor(f0 * Math.pow(2, -0.8 / 12) / bw)), k1 = Math.min(K, Math.ceil(f0 * Math.pow(2, 0.8 / 12) / bw));
    let best = -1, bs = 0, benv = 0;
    for (let k = k0; k <= k1; k++) {
      if (!(mag[k] > mag[k - 1] && mag[k] >= mag[k + 1])) continue;
      const f = k * bw, env = overtone(f), s = (mag[k] + 0.6 * M(2 * f) + 0.4 * M(3 * f)) * (env ? 0.5 : 1); // its own overtones count
      if (s > bs) { bs = s; best = k; benv = env; }
    }
    if (best < 0 || mag[best] < 10 * floor || mag[best] < 0.004 * top) return { note, cents: null, level: 0 };
    let f = peakAt(best);
    const k2 = Math.round(2 * f / bw); // a weak fundamental (low strings through small speakers): the 2nd harmonic is steadier
    if (k2 + 1 <= K && mag[best] < 0.5 * mag[k2]) { let k = k2; if (mag[k - 1] > mag[k]) k--; else if (mag[k + 1] > mag[k]) k++; f = peakAt(k) / 2; }
    found.push(f);
    return { note, cents: 1200 * Math.log2(f / f0), level: mag[best] / top, sure: !benv }; // sure: false = on a lower string's overtone
  }
  // a peak right on an overtone of a lower string (the low E's 3rd harmonic is where the B string sits, the low D's 2nd
  // the D string in Drop D): how loud that string's neighbouring overtones are (0 = on no overtone). A peak of its own is
  // preferred; one on an overtone is still read (it is usually the string itself) but marked as not sure – in one
  // snapshot the two cannot be told apart, and with the string left out the overtone alone would read as that string
  function overtone(f) {
    let env = 0;
    for (const fl of found) {
      const h = Math.round(f / fl);
      if (h >= 2 && h <= 8 && Math.abs(1200 * Math.log2(f / (h * fl))) < 8) env = Math.max(env, Math.min(M((h - 1) * fl), M((h + 1) * fl)));
    }
    return env;
  }
}

function tunLoad() {
  try { const o = JSON.parse(LS.get(K_TUNER) || '{}'); if (['needle', 'strobe', 'poly'].includes(o.mode)) TUN.mode = o.mode; if (o.a4 >= 415 && o.a4 <= 466) TUN.a4 = Math.round(o.a4); if (TUNINGS.some((t) => t[0] === o.tune)) TUN.tune = o.tune; } catch (e) { /* defaults */ }
}
const tunSave = () => LS.set(K_TUNER, JSON.stringify({ mode: TUN.mode, a4: TUN.a4, tune: TUN.tune }));
function tunUi() {
  document.querySelectorAll('#tModes [data-tm]').forEach((b) => { const on = b.dataset.tm === TUN.mode; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); });
  $('#tBar').hidden = TUN.mode !== 'needle'; $('#tCanvas').hidden = TUN.mode === 'needle';
  $('#tA4').textContent = 'A4 = ' + TUN.a4 + ' Hz';
  $('#tTune').value = TUN.tune;
  $('#tuner').dataset.mode = TUN.mode;
  if (TUN.mode === 'poly') { $('#tNote').textContent = '–'; $('#tHz').textContent = tr('Zahraj všetky prázdne struny'); $('#tCents').textContent = ''; TUN.poly = []; }
  tunKick();
}
function tunSetup() {
  tunLoad();
  const sel = $('#tTune'); sel.innerHTML = '';
  for (const [id, name] of TUNINGS) { const o = document.createElement('option'); o.value = id; o.textContent = tr(name); sel.append(o); }
  sel.addEventListener('change', () => { TUN.tune = sel.value; TUN.poly = []; tunSave(); tunUi(); });
  document.querySelectorAll('#tModes [data-tm]').forEach((b) => b.addEventListener('click', () => { TUN.mode = b.dataset.tm; tunSave(); tunUi(); if (tunerOn) startTuner(); }));
  document.querySelectorAll('#tuner [data-a4]').forEach((b) => b.addEventListener('click', () => { TUN.a4 = Math.max(415, Math.min(466, TUN.a4 + +b.dataset.a4)); tunSave(); tunUi(); }));
  $('#tA4').addEventListener('dblclick', () => { TUN.a4 = 440; tunSave(); tunUi(); });
  tunUi();
}
// the needle / strobe reading (app.js tunerShow): cents off the nearest note, or null = no note
function tunFeed(cents) {
  const now = performance.now();
  if (cents === null) { if (now - TUN.seen > 400) TUN.has = false; }
  else { TUN.cents = TUN.has ? TUN.cents + 0.5 * (cents - TUN.cents) : cents; TUN.has = true; TUN.seen = now; }
  tunKick();
}
function tunPolyShow(buf, sr) {
  const r = polyTune(buf, sr, tunNotes(), TUN.a4), now = performance.now();
  TUN.poly = r.map((s, i) => {
    const o = TUN.poly[i] && TUN.poly[i].note === s.note ? TUN.poly[i] : { note: s.note, hist: [], at: 0 };
    if (s.cents !== null) { o.hist.push(s.cents); if (o.hist.length > 3) o.hist.shift(); o.at = now; o.sure = s.sure; }
    return o;
  });
  const heard = TUN.poly.filter((o) => o.hist.length && now - o.at < 3000), ok = heard.filter((o) => Math.abs(tunMed(o.hist)) < 3).length;
  $('#tNote').textContent = heard.length ? ok + '/' + TUN.poly.length : '–';
  $('#tHz').textContent = heard.length ? tr('{k} z {n} strún naladených', { k: ok, n: TUN.poly.length }) : tr('Zahraj všetky prázdne struny');
  $('#tCents').textContent = '';
  tunKick();
}
const tunMed = (h) => h.slice().sort((a, b) => a - b)[h.length >> 1];
function tunKick() { if (!TUN.raf && tunerOn && TUN.mode !== 'needle') TUN.raf = requestAnimationFrame(tunDraw); }
function tunDraw(t) {
  TUN.raf = 0;
  const cv = $('#tCanvas'); if (!tunerOn || TUN.mode === 'needle' || cv.hidden) return;
  const dpr = window.devicePixelRatio || 1, W = Math.round(cv.clientWidth * dpr), H = Math.round(cv.clientHeight * dpr);
  if (!W || !H) return;
  if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; }
  const g = cv.getContext('2d'), css = getComputedStyle(document.body), ok = css.getPropertyValue('--ok').trim() || '#32d74b', ac = css.getPropertyValue('--accent').trim() || '#f5a623';
  g.clearRect(0, 0, W, H);
  const dt = TUN.last ? Math.min(0.1, (t - TUN.last) / 1000) : 0; TUN.last = t;
  if (TUN.mode === 'strobe') {
    // two bands: the top one moves 2 periods per second per 10 cents, the lower one twice as fast (the last cent)
    const inTune = TUN.has && Math.abs(TUN.cents) < 1, per = 30 * dpr, hb = H / 2;
    if (TUN.has) TUN.ph += dt * TUN.cents * 0.2;
    g.fillStyle = 'rgba(0,0,0,.28)'; g.fillRect(0, 0, W, H);
    g.fillStyle = !TUN.has ? 'rgba(255,255,255,.12)' : inTune ? ok : ac;
    for (let b = 0; b < 2; b++) {
      const off = (((TUN.ph * (b + 1)) % 1) + 1) % 1 * per * (b ? 0.5 : 1), p = b ? per / 2 : per;
      g.globalAlpha = b ? 0.65 : 1;
      for (let x = -p + off; x < W; x += p) g.fillRect(Math.round(x), Math.round(b * hb + 2 * dpr), Math.round(p / 2), Math.round(hb - 4 * dpr));
    }
    g.globalAlpha = 1;
    if (TUN.has) TUN.raf = requestAnimationFrame(tunDraw);
    return;
  }
  // all strings: one cell per string – its name, a short scale ±50 cents and where it sits
  const n = TUN.poly.length || tunNotes().length, cw = W / n, now = performance.now(), fs = Math.round(11 * dpr);
  g.font = `600 ${fs}px system-ui, sans-serif`; g.textBaseline = 'middle';
  for (let i = 0; i < n; i++) {
    const o = TUN.poly[i], note = o ? o.note : tunNotes()[i], x0 = i * cw + 3 * dpr, w = cw - 6 * dpr;
    const fresh = o && o.hist.length && now - o.at < 3000, c = fresh ? tunMed(o.hist) : null;
    g.fillStyle = 'rgba(0,0,0,.28)'; g.fillRect(x0, 0, w, H);
    const col = c === null ? 'rgba(255,255,255,.35)' : Math.abs(c) < 3 ? ok : Math.abs(c) < 15 ? ac : '#ff453a';
    g.fillStyle = col; g.textAlign = 'left'; g.fillText(tunNoteName(note), x0 + 5 * dpr, H * 0.3);
    g.textAlign = 'right'; g.fillText(c === null ? '–' : (o.sure ? '' : '≈') + (c > 0 ? '+' : '') + c.toFixed(0), x0 + w - 5 * dpr, H * 0.3); // ≈: maybe a lower string's overtone
    const by = H * 0.72, bx = x0 + 6 * dpr, bw = w - 12 * dpr;
    g.fillStyle = 'rgba(255,255,255,.18)'; g.fillRect(bx, by - dpr, bw, 2 * dpr); g.fillRect(bx + bw / 2 - dpr, by - 5 * dpr, 2 * dpr, 10 * dpr);
    if (c !== null) { g.fillStyle = col; g.fillRect(bx + bw / 2 + Math.max(-1, Math.min(1, c / 50)) * bw / 2 - 2 * dpr, by - 6 * dpr, 4 * dpr, 12 * dpr); }
  }
  if (TUN.poly.some((o) => o.hist.length && now - o.at < 3000)) TUN.raf = requestAnimationFrame(tunDraw); // fade the held readings out
}
