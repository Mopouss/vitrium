// ---------------- signal chain strip ----------------
// A slim bar above the pedals with the whole path of the sound: input, the pedals in their order, the amp(s), the cab,
// the pedals after it, the looper and the output. A click on a name scrolls to that part and lights it up; the dot
// switches a pedal on / off; the pedals before the amp and after the cab can be dragged into another order here too
// (or Alt + ← / →). It sticks to the top of the window while the chain scrolls. Spliced into app.js at //@CHAIN@.
let flowEl = null, flowKey = '', flowRaf = 0, flowDrag = null, flowSeen = null;
const flowPlace = {}; // id -> element on the page the item jumps to
function flowSoon() { if (flowEl && !flowRaf) flowRaf = requestAnimationFrame(() => { flowRaf = 0; flowRender(); }); }
function flowAmpName(m) { if (m === 'nam') return 'NAM capture'; const a = AMP_LIST.find((x) => x[0] === m); return a ? a[1] : m; }
function flowItems() {
  const C = CabSim.CABINETS, cab = state.cab, cabName = cab.mode === 'ir' ? tr('IR súbor') : cab.mode === 'off' ? tr('Bez boxu')
    : tr((C[cab.cab] || {}).name || cab.cab), cabShort = cab.mode === 'sim' ? (cabName.match(/^\d+x\d+/) || [cabName])[0] : cabName;
  // long pedal names get a short one here (the full name is in the tooltip), so the whole chain fits one row
  const short = { pitch: 'Pitch', mod: 'Mod.' };
  const ped = (id, row) => ({ id, row, title: tr(short[id] || PEDAL_TITLE[id]), full: short[id] ? tr(PEDAL_TITLE[id]) : '', on: !!state[id].on, sw: true });
  return [{ id: 'in', end: true, title: tr('Vstup') }, ped('gate', ''), ...orderOf('pre').map((id) => ped(id, 'pre')),
    { id: 'amp', title: flowAmpName(state.amp.model) + (!state.amp2.on ? '' : state.amp2.model === state.amp.model ? ' ×2' : ' + ' + flowAmpName(state.amp2.model)), big: true, on: true },
    { id: 'cab', title: cabShort, full: cabName, big: true, on: cab.mode !== 'off' }, ...orderOf('post').map((id) => ped(id, 'post')),
    { id: 'scomp', title: tr('FET komp.'), on: !!state.scomp.on, sw: true, key: 'scomp' },
    { id: 'looper', title: 'Looper', on: true }, { id: 'out', end: true, title: tr('Výstup') }];
}
function flowJump(id) {
  const t = flowPlace[id];
  if (!t) return;
  t.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'center' });
  t.classList.remove('fl-flash'); void t.offsetWidth; t.classList.add('fl-flash'); // restart the glow
  setTimeout(() => t.classList.remove('fl-flash'), 1500);
}
function flowRender() {
  if (!flowEl) return;
  const items = flowItems();
  const key = JSON.stringify(items) + '|' + document.documentElement.dataset.pedals + '|' + document.documentElement.dataset.theme;
  if (key === flowKey) return;
  flowKey = key;
  const list = el('div', 'fl-list');
  items.forEach((it) => {
    const li = el('div', 'fl-it' + (it.end ? ' fl-end' : '') + (it.big ? ' fl-big' : '') + (it.on === false ? ' off' : ''));
    li.dataset.id = it.id;
    const p = flowPlace[it.id], pc = it.sw && p ? getComputedStyle(p).getPropertyValue('--pc').trim() : '';
    if (pc) li.style.setProperty('--c', pc);
    if (it.sw) {
      const led = el('button', 'fl-led'); led.type = 'button';
      led.title = tr('Zapnúť / vypnúť'); led.setAttribute('aria-label', it.title + ': ' + tr('Zapnúť / vypnúť'));
      led.setAttribute('aria-pressed', String(it.on));
      led.addEventListener('click', () => { state[it.id].on = !state[it.id].on; changed(true); refreshAll(); });
      li.append(led);
    }
    const b = el('button', 'fl-name'); b.type = 'button'; b.textContent = it.title;
    b.title = it.row ? tr('Klik ukáže pedál, ťahaním ho presunieš inam v reťazci (alebo Alt + ← / →)') : tr('Klik ukáže túto časť');
    if (it.full) b.title = it.full + ' – ' + b.title;
    b.addEventListener('click', () => flowJump(it.id));
    if (it.row) flowDragOn(li, b, it);
    li.append(b);
    list.append(li);
  });
  flowEl.replaceChildren(list);
  flowMarkSeen();
}
function flowDragOn(li, b, it) {
  b.draggable = true;
  const clear = () => flowEl.querySelectorAll('.drop-before, .drop-after').forEach((x) => x.classList.remove('drop-before', 'drop-after'));
  const side = (e) => { const r = li.getBoundingClientRect(); return e.clientX > r.left + r.width / 2; };
  b.addEventListener('dragstart', (e) => { flowDrag = it; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', it.id); li.classList.add('dragging'); });
  b.addEventListener('dragend', () => { flowDrag = null; li.classList.remove('dragging'); clear(); });
  li.addEventListener('dragover', (e) => {
    if (!flowDrag || flowDrag.row !== it.row || flowDrag.id === it.id) return;
    e.preventDefault(); e.dataTransfer.dropEffect = 'move';
    const after = side(e); clear(); li.classList.add(after ? 'drop-after' : 'drop-before');
  });
  li.addEventListener('drop', (e) => {
    if (!flowDrag || flowDrag.row !== it.row) return;
    e.preventDefault();
    const l = orderOf(it.row).filter((x) => x !== flowDrag.id);
    movePedal(it.row, flowDrag.id, l.indexOf(it.id) + (side(e) ? 1 : 0));
    clear();
  });
  b.addEventListener('keydown', (e) => {
    if (!e.altKey || (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight')) return;
    e.preventDefault();
    movePedal(it.row, it.id, orderOf(it.row).indexOf(it.id) + (e.key === 'ArrowLeft' ? -1 : 1));
    const n = flowEl.querySelector(`.fl-it[data-id="${it.id}"] .fl-name`); if (n) n.focus();
  });
}
// the parts now on screen are marked in the strip
const flowVis = new Set();
function flowMarkSeen() {
  if (!flowEl) return;
  let first = null;
  flowEl.querySelectorAll('.fl-it').forEach((li) => { const on = flowVis.has(li.dataset.id); li.classList.toggle('seen', on); if (on && !first) first = li; });
  const over = flowEl.scrollWidth > flowEl.clientWidth + 1;
  flowEl.classList.toggle('over', over);
  if (over && first && !flowEl.matches(':hover')) { // a narrow window: bring the parts now on screen into the strip
    const a = first.offsetLeft - 24, b = flowEl.scrollLeft;
    if (a < b || a > b + flowEl.clientWidth * 0.6) flowEl.scrollTo({ left: Math.max(0, a), behavior: 'smooth' });
  }
}
function buildChainStrip() {
  const amp = $('#rowAmp .amp'), cab = $('#rowCab').firstElementChild, master = $('#rowPost .master');
  Object.assign(flowPlace, pedalEls, { in: pedalEls.gate, amp, cab, scomp: $('#rack'), looper: $('#rowPost .looper'), out: master });
  flowEl = el('nav', 'flow'); flowEl.id = 'flow'; flowEl.setAttribute('aria-label', tr('Cesta signálu'));
  $('main.chain').prepend(flowEl);
  flowEl.addEventListener('wheel', (e) => { // a too narrow window: the mouse wheel scrolls the strip sideways
    if (flowEl.scrollWidth <= flowEl.clientWidth || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
    e.preventDefault(); flowEl.scrollLeft += e.deltaY;
  }, { passive: false });
  if ('IntersectionObserver' in window) {
    const ids = new Map(Object.entries(flowPlace).filter(([k]) => k !== 'in' && k !== 'out').map(([k, v]) => [v, k]));
    flowSeen = new IntersectionObserver((es) => {
      es.forEach((e) => { const id = ids.get(e.target); if (id) { if (e.isIntersecting) flowVis.add(id); else flowVis.delete(id); } });
      flowMarkSeen();
    }, { threshold: 0.35 });
    ids.forEach((_, node) => flowSeen.observe(node));
  }
  refreshers.push(flowRender);
  flowRender();
}
