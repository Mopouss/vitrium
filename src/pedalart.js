// ---------------- pedal looks: the stompboxes dress for the music ----------------
// Every pedal gets its own paint, finish (rendered in tools/gear3d: lacquer, hammertone, matte; + a metal-flake
// sparkle), knob and one printed artwork, chosen by the genre of the factory preset (or by the amp for own presets).
// How real pedal art works (boutique makers: screen prints, acid etching, hand painting), and so how this is drawn:
// ONE composition over the whole face (not scattered icons), one or two ink colours, the art mirrors the sound, and
// the print is not perfect (ink wears off in specks, edges are not razor sharp). The genres:
//   death  - acid-etched / engraved line art: hatched skull, contour lines, bare winter trees, an engraved dial
//   metal  - two-colour gig-poster prints: a big flame, a lightning bolt, a sunburst, halftone dots
//   modern - technical drawings: blueprint grid with traces, topographic contours, moiré rings
//   rock   - 60s / 70s poster art: sunset stripes, wavy bands, op-art rings, sunburst
//   bloom  - botanical line drawings (stems, leaves, flowers), wave-scale pattern, soft ripples
// Every artwork is generated here as SVG from a few numbers (Vitrium's own, nothing copied); it is printed on the
// enclosure (::before of .pedal) under the rendered light, so the lacquer's sheen goes over the ink.
const PEDAL_ORDER = ['p-gate', 'p-comp', 'p-wah', 'p-pitch', 'p-drive', 'p-eq', 'p-dbl', 'p-mod', 'p-delay', 'p-rev', 'p-loop', 'p-frz'];
const PA = (() => {
  const uri = (s) => `url("data:image/svg+xml,${encodeURIComponent(s)}")`;
  const rnd = (seed) => { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
  const n1 = (x) => Math.round(x * 10) / 10;
  const FX = 50, FY = 112; // the art box is 100 x 130; the footswitch sits about here
  // the print: edges wobble a little and the ink wears off in tiny specks
  const wear = (seed, bold) => `<filter id="w" x="-5%" y="-5%" width="110%" height="110%" color-interpolation-filters="sRGB">` +
    `<feTurbulence type="fractalNoise" baseFrequency=".35" numOctaves="2" seed="${seed}" result="n1"/>` +
    `<feDisplacementMap in="SourceGraphic" in2="n1" scale="${bold ? 0.6 : 0.22}" xChannelSelector="R" yChannelSelector="G" result="d"/>` +
    `<feTurbulence type="fractalNoise" baseFrequency="1.5" numOctaves="1" seed="${seed + 7}" result="n2"/>` +
    `<feColorMatrix in="n2" type="matrix" values="0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 16 0 0 0 ${bold ? -11.6 : -12.9}" result="sp"/>` +
    `<feComposite in="d" in2="sp" operator="out"/></filter>`;
  // a human skull from the front, drawn on a 100 x 100 grid: cranium, temples, cheekbones, upper teeth, jaw;
  // eye sockets, nose and the gaps between the teeth are holes (evenodd), so the paint shows through
  const skullD = 'M50 4C72 4 89 18 89 38C89 48 86 53 84 56C87 58 88 62 85 66C80 70 74 70 70 72L70 80L74 82C75 90 70 96 62 98L38 98C30 96 25 90 26 82L30 80L30 72C26 70 20 70 15 66C12 62 13 58 16 56C14 53 11 48 11 38C11 18 28 4 50 4Z' +
    'M55 41C61 36 72 37 77 42C79 48 76 56 69 57C62 58 56 54 55 48Z M45 41C39 36 28 37 23 42C21 48 24 56 31 57C38 58 44 54 45 48Z' +
    'M50 57.5C48 61 45.5 65 46 67.5C47 69.2 53 69.2 54 67.5C54.5 65 52 61 50 57.5Z M31 79.6H69V81.2H31Z' +
    [36, 40.7, 45.4, 50, 54.6, 59.3, 64].map((x) => `M${x - 0.45} 73.5h.9v6h-.9zM${x - 0.45} 81.3h.9v6h-.9z`).join('');
  const skullLines = 'M50 6C48 10 52 13 50 17C48 21 52 24 50 27M14 44C18 50 22 53 26 55M86 44C82 50 78 53 74 55' +
    'M20 62C25 64 29 63 32 60M80 62C75 64 71 63 68 60M36 92C42 95 58 95 64 92M44 30C47 32 53 32 56 30';
  const flameD = 'M50 97C27 97 14 82 17 64c2-11 11-18 12-30 7 7 10 15 9 24 5-10 9-23 5-42 16 11 27 30 24 49 6-6 9-14 8-22 10 12 14 27 11 39-4 14-16 25-36 25z';
  const flameIn = 'M50 97c-12 0-19-8-17-18 1-6 6-10 7-16 4 4 5 8 5 13 3-6 5-12 3-22 9 6 15 16 13 26 3-3 5-8 4-12 6 7 8 14 6 21-2 7-9 8-21 8z';
  const boltD = 'M60 3L20 57h24L34 97l46-58H55z';
  const GEN = {
    // a sunburst from behind the footswitch (speed lines of a gig poster)
    rays: (o, r) => {
      const n = o.n || 26, cx = o.cx ?? FX, cy = o.cy ?? FY - 4; let d = '';
      for (let i = 0; i < n; i++) {
        const a0 = 2 * Math.PI * i / n + (o.turn || 0), a1 = a0 + Math.PI / n * (0.7 + 0.25 * r());
        d += `M${cx} ${cy}L${n1(cx + 220 * Math.cos(a0))} ${n1(cy + 220 * Math.sin(a0))}L${n1(cx + 220 * Math.cos(a1))} ${n1(cy + 220 * Math.sin(a1))}Z`;
      }
      return `<path fill="${o.ink}" d="${d}"/>` + (o.ink2 ? `<circle cx="${cx}" cy="${cy}" r="17" fill="${o.ink2}"/>` : '');
    },
    // concentric rings, a second set slightly off-centre (op-art / moiré)
    rings: (o) => {
      const cx = o.cx ?? FX, cy = o.cy ?? FY - 30, st = o.step || 5.2; let a = '', b = '';
      for (let k = 1; k < 34; k++) a += `<circle cx="${cx}" cy="${cy}" r="${n1(k * st)}"/>`;
      if (o.ink2) for (let k = 1; k < 34; k++) b += `<circle cx="${cx + 4}" cy="${cy + 6}" r="${n1(k * st)}"/>`;
      return `<g fill="none" stroke="${o.ink}" stroke-width="${n1(st * 0.42)}">${a}</g>` + (b ? `<g fill="none" stroke="${o.ink2}" stroke-width="${n1(st * 0.18)}">${b}</g>` : '');
    },
    // wavy bands across the face (psychedelic poster, or a calm sea)
    waves: (o, r) => {
      const amp = o.amp || 5, gap = o.gap || 8.5, ph = r() * 6; let s = '';
      for (let y0 = -14, k = 0; y0 < 150; y0 += gap, k++) {
        let d = '';
        for (let x = -4; x <= (o.w || 100) + 4; x += 3) d += (x < 0 ? 'M' : 'L') + x + ' ' + n1(y0 + amp * Math.sin(x * 0.075 + y0 * 0.13 + ph) + amp * 0.45 * Math.sin(x * 0.033 - y0 * 0.05));
        s += `<path d="${d}" stroke="${o.ink2 && k % 3 === 2 ? o.ink2 : o.ink}"/>`;
      }
      return `<g fill="none" stroke-width="${n1(gap * (o.thick || 0.42))}" stroke-linecap="round">${s}</g>`;
    },
    // topographic contour lines around one or two hills
    contour: (o, r) => {
      const W = o.w || 100, hills = W > 100 ? Array.from({ length: o.hills }, (_, k) => [(k + 0.2 + 0.6 * r()) * W / o.hills, 20 + r() * 90])
        : [[20 + r() * 60, 40 + r() * 70], [r() * 100, 20 + r() * 100]].slice(0, o.hills || 2); let s = '';
      hills.forEach(([cx, cy], h) => {
        const p1 = r() * 6, p2 = r() * 6, p3 = r() * 6;
        for (let k = 1; k <= (o.levels || 16); k++) {
          let d = '';
          for (let i = 0; i <= 72; i++) {
            const t = i / 72 * 2 * Math.PI, q = k * (h ? 4.2 : 5.4) * (1 + 0.2 * Math.sin(3 * t + p1 + k * 0.08) + 0.11 * Math.sin(5 * t + p2) + 0.06 * Math.sin(8 * t + p3 - k * 0.1));
            d += (i ? 'L' : 'M') + n1(cx + q * Math.cos(t)) + ' ' + n1(cy + q * 1.1 * Math.sin(t));
          }
          s += `<path d="${d}Z" stroke-width="${k % 5 ? 0.55 : 1.3}"/>`;
        }
      });
      return `<g fill="none" stroke="${o.ink}">${s}</g>`;
    },
    // halftone dots: big at the bottom, fading up (a cheap two-colour print trick)
    halftone: (o) => {
      let s = ''; const g = o.gap || 3.4;
      for (let y = 0, row = 0; y < 134; y += g, row++) {
        for (let x = (row % 2) * g / 2; x < (o.w || 100) + 2; x += g) {
          const t = Math.min(1, Math.max(0, (y - 18) / 112 + 0.12 * Math.sin(x * 0.06)));
          const rr = g * 0.56 * t;
          if (rr > 0.18) s += `<circle cx="${n1(x)}" cy="${n1(y)}" r="${n1(rr)}"/>`;
        }
      }
      return `<g fill="${o.ink}">${s}</g>`;
    },
    // one big flame up the face, misprinted outline in the second ink
    flame: (o) => `<g transform="translate(-6 8) scale(1.12 1.24)"><path d="${flameD}" fill="${o.ink}"/>` +
      `<path d="${flameIn}" fill="${o.ink2}" transform="translate(0 -6) scale(1 1.06)"/>` +
      `<path d="${flameD}" fill="none" stroke="${o.ink2}" stroke-width="1.1" transform="translate(1.6 -1.2)"/></g>` + GEN.halftone({ ink: o.ink, gap: 3.6 }).replace('<g ', '<g opacity=".45" '),
    // a lightning bolt across the whole face, two inks out of register
    bolt: (o) => `<g transform="translate(-14 10) scale(1.3 1.18)"><path d="${boltD}" fill="${o.ink2}" transform="translate(2.2 1.8)"/><path d="${boltD}" fill="${o.ink}"/></g>`,
    // an engraved skull: hatching inside, cross-hatching on its shadow side, an etched dial of lines around it
    // the skull, big and low on the face: the cranium behind the knobs, eyes and teeth above the footswitch;
    // the second ink is the same skull printed a hair out of register
    skull: (o) => {
      const tf = 'translate(9 37) scale(.82)';
      return (o.ink2 ? `<path d="${skullD}" fill="none" stroke="${o.ink2}" stroke-width="1.3" transform="translate(1.4 -1) ${tf}"/>` : '') +
        `<path d="${skullD}" fill="${o.ink}" fill-rule="evenodd" transform="${tf}"/>` +
        `<path d="${skullLines}" fill="none" stroke="${o.paint}" stroke-width=".9" stroke-linecap="round" transform="${tf}"/>`;
    },
    // an engraved dial: rings, a triangle and a hundred spokes, like an old instrument face etched in metal
    engrave: (o) => {
      const cy = 82; let sp = '';
      for (let a = 0; a < 360; a += 3.6) { const t = a * Math.PI / 180; sp += `M${n1(FX + 22 * Math.cos(t))} ${n1(cy + 22 * Math.sin(t))}L${n1(FX + (a % 18 ? 33 : 44) * Math.cos(t))} ${n1(cy + (a % 18 ? 33 : 44) * Math.sin(t))}`; }
      const tri = [0, 120, 240].map((a) => { const t = (a - 90) * Math.PI / 180; return n1(FX + 44 * Math.cos(t)) + ' ' + n1(cy + 44 * Math.sin(t)); });
      return GEN.contour({ ink: o.ink, levels: 12, hills: 1 }, rnd(o.seed + 3)).replace('<g ', '<g opacity=".45" ') +
        `<g fill="none" stroke="${o.ink}"><path d="${sp}" stroke-width=".5"/><circle cx="${FX}" cy="${cy}" r="47" stroke-width="1.4"/><circle cx="${FX}" cy="${cy}" r="44" stroke-width=".6"/>` +
        `<circle cx="${FX}" cy="${cy}" r="22" stroke-width="1"/><path d="M${tri[0]}L${tri[1]}L${tri[2]}Z" stroke-width="1.2"/></g>` +
        (o.ink2 ? `<circle cx="${FX}" cy="${cy}" r="19" fill="${o.ink2}"/>` : '');
    },
    // bare winter trees on a ridge (each tree grown branch by branch), fog of dots
    forest: (o, r) => {
      let s = '';
      const branch = (x, y, a, len, w, depth) => {
        const x2 = x + len * Math.cos(a), y2 = y + len * Math.sin(a);
        s += `<path d="M${n1(x)} ${n1(y)}L${n1(x2)} ${n1(y2)}" stroke-width="${n1(w)}"/>`;
        if (depth <= 0 || len < 2) return;
        const k = 2 + (r() < 0.35 ? 1 : 0);
        for (let i = 0; i < k; i++) branch(x2, y2, a + (r() - 0.5) * 1.3, len * (0.62 + r() * 0.18), w * 0.66, depth - 1);
      };
      for (let i = 0; i < (o.trees || 5); i++) { const x = 8 + i * 21 + r() * 8; branch(x, 132, -Math.PI / 2 + (r() - 0.5) * 0.2, 20 + r() * 14, 2.6, 6); }
      return `<g stroke="${o.ink}" stroke-linecap="round" fill="none">${s}</g><path d="M-2 130Q25 118 50 124T102 120V134H-2z" fill="${o.ink}"/>` +
        (o.ink2 ? `<circle cx="${70 + r() * 14}" cy="22" r="11" fill="${o.ink2}"/>` : '');
    },
    // a 70s sunset: a big disc cut by stripes that get thicker towards the bottom
    sunset: (o) => {
      let cut = '';
      for (let i = 0, y = 74; i < 9; i++) { const h = 0.8 + i * 0.75; cut += `<rect x="0" y="${n1(y)}" width="100" height="${n1(h)}" fill="#000"/>`; y += h + 3.4; }
      return `<defs><mask id="sm"><rect width="100" height="130" fill="#fff"/>${cut}</mask></defs>` +
        `<g mask="url(#sm)"><circle cx="${FX}" cy="86" r="38" fill="${o.ink}"/>${o.ink2 ? `<circle cx="${FX}" cy="86" r="24" fill="${o.ink2}"/>` : ''}</g>` +
        `<g fill="none" stroke="${o.ink}" stroke-width="1"><circle cx="${FX}" cy="86" r="43"/><circle cx="${FX}" cy="86" r="46"/></g>`;
    },
    // a blueprint: fine grid, traces with pads, a crosshair dial around the footswitch
    grid: (o, r) => {
      const W = o.w || 100; let g = '', tr = '', pads = '';
      for (let x = 0; x <= W; x += 5) g += `M${x} 0V130`;
      for (let y = 0; y <= 130; y += 5) g += `M0 ${y}H${W}`;
      for (let i = 0; i < 9 * W / 100; i++) {
        let x = Math.round(r() * W / 5) * 5, y = Math.round(r() * 26) * 5, d = `M${x} ${y}`;
        for (let j = 0; j < 4; j++) { if (j % 2) y = Math.max(0, Math.min(130, y + (Math.round(r() * 8) - 4) * 5)); else x = Math.max(0, Math.min(W, x + (Math.round(r() * 8) - 4) * 5)); d += `L${x} ${y}`; }
        tr += d; pads += `<circle cx="${x}" cy="${y}" r="1.6"/>`;
      }
      let ticks = '';
      for (let a = 0; a < 360; a += 10) { const t = a * Math.PI / 180; ticks += `M${n1(FX + 26 * Math.cos(t))} ${n1(FY - 4 + 26 * Math.sin(t))}L${n1(FX + (a % 30 ? 29 : 32) * Math.cos(t))} ${n1(FY - 4 + (a % 30 ? 29 : 32) * Math.sin(t))}`; }
      return `<path d="${g}" stroke="${o.ink}" stroke-width=".22" opacity=".55"/><g fill="none" stroke="${o.ink}" stroke-width="1"><path d="${tr}"/>` +
        (W > 100 ? '' : `<circle cx="${FX}" cy="${FY - 4}" r="26"/><path d="${ticks}" stroke-width=".7"/><path d="M${FX - 40} ${FY - 4}H${FX + 40}M${FX} ${FY - 44}V${FY + 30}" stroke-width=".5"/>`) + '</g>' +
        `<g fill="${o.ink2 || o.ink}">${pads}</g>`;
    },
    // a botanical line drawing: stems from the bottom, leaves in turn, a few open flowers
    botanic: (o, r) => {
      let st = '', lv = '', fl = '';
      const leaf = (x, y, a, l) => { const c = Math.cos(a), s = Math.sin(a), w = l * 0.38, ex = x + l * c, ey = y + l * s;
        return `M${n1(x)} ${n1(y)}Q${n1(x + l / 2 * c - w * s)} ${n1(y + l / 2 * s + w * c)} ${n1(ex)} ${n1(ey)}Q${n1(x + l / 2 * c + w * s)} ${n1(y + l / 2 * s - w * c)} ${n1(x)} ${n1(y)}M${n1(x)} ${n1(y)}L${n1(x + l * 0.8 * c)} ${n1(y + l * 0.8 * s)}`; };
      for (let i = 0; i < (o.stems || 5); i++) {
        let x = 10 + i * (80 / ((o.stems || 5) - 1)) + (r() - 0.5) * 10, y = 132, a = -Math.PI / 2 + (r() - 0.5) * 0.5, d = `M${n1(x)} ${y}`;
        const steps = 9 + Math.floor(r() * 6);
        for (let j = 0; j < steps; j++) {
          a += (r() - 0.5) * 0.35; const nx = x + 7 * Math.cos(a), ny = y + 7 * Math.sin(a);
          d += `Q${n1(x + 3.5 * Math.cos(a - 0.3))} ${n1(y + 3.5 * Math.sin(a - 0.3))} ${n1(nx)} ${n1(ny)}`;
          if (j > 1 && j % 2 === 0) lv += leaf(nx, ny, a + (j % 4 ? 1 : -1) * (0.9 + r() * 0.4), 6 + r() * 4);
          x = nx; y = ny;
        }
        st += d;
        const pr = 4 + r() * 3, np = 5 + Math.floor(r() * 3);
        for (let k = 0; k < np; k++) { const t = 2 * Math.PI * k / np + r() * 0.3; fl += `<ellipse cx="${n1(x + pr * Math.cos(t))}" cy="${n1(y + pr * Math.sin(t))}" rx="${n1(pr * 0.9)}" ry="${n1(pr * 0.48)}" transform="rotate(${n1(t * 180 / Math.PI)} ${n1(x + pr * Math.cos(t))} ${n1(y + pr * Math.sin(t))})"/>`; }
        fl += `<circle cx="${n1(x)}" cy="${n1(y)}" r="${n1(pr * 0.38)}" fill="${o.ink2 || o.ink}"/>`;
      }
      return `<g fill="none" stroke="${o.ink}" stroke-width=".85" stroke-linecap="round"><path d="${st}"/><path d="${lv}" stroke-width=".7"/><g>${fl}</g></g>`;
    },
    // wave scales: rows of nested half circles (a traditional pattern)
    scales: (o) => {
      const p = `<pattern id="sc" width="16" height="8" patternUnits="userSpaceOnUse">` +
        [[8, 8], [0, 4], [16, 4]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="7.6" fill="${o.paint}"/><g fill="none" stroke="${o.ink}" stroke-width=".7"><circle cx="${x}" cy="${y}" r="7"/><circle cx="${x}" cy="${y}" r="4.8"/><circle cx="${x}" cy="${y}" r="2.6"/></g>`).join('') + '</pattern>';
      return `<defs>${p}</defs><rect width="100" height="130" fill="url(#sc)"/>`;
    },
  };
  const BOLD = { flame: 1, bolt: 1, rays: 1, sunset: 1, halftone: 1 };
  const STRONG = { skull: 1.4 };
  const art = (v, seed, wide) => {
    const W = wide ? 980 : 100, k = STRONG[v.gen] || 1, op = (x) => Math.min(1, x * k);
    const r = rnd(seed), o = Object.assign({ seed }, v.o, { ink: v.ink, ink2: v.ink2, paint: v.paint }, wide ? { w: W, hills: 12, levels: 10, gap: v.gen === 'waves' ? ((v.o && v.o.gap) || 8.5) * 1.5 : v.o && v.o.gap } : {});
    const body = GEN[v.gen](o, r);
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} 130" preserveAspectRatio="xMidYMid slice"><defs>${wear(seed % 97, BOLD[v.gen])}` +
      // a quiet print: the ink is thin and fades out where the controls are (top), strongest down at the footswitch
      `<linearGradient id="fade" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity="${wide ? 0.3 : op(0.22)}"/>` +
      `<stop offset=".45" stop-color="#fff" stop-opacity="${wide ? 0.3 : op(0.32)}"/><stop offset="1" stop-color="#fff" stop-opacity="${wide ? 0.3 : op(0.62)}"/></linearGradient>` +
      `<mask id="m" maskUnits="userSpaceOnUse" x="-10" y="-10" width="${W + 20}" height="150"><rect x="-10" y="-10" width="${W + 20}" height="150" fill="url(#fade)"/></mask>` +
      `</defs><g mask="url(#m)"><g filter="url(#w)">${body}</g></g></svg>`;
    return `${uri(svg)} center / 100% 100% no-repeat content-box`;
  };
  // one look per pedal, in PEDAL_ORDER: paint, finish, knob, light paint?, artwork, ink(s), options
  const L = (paint, fin, knob, light, gen, ink, ink2, o) => ({ paint, fin, knob, light, gen, ink, ink2, o });
  const STYLES = {
    death: [
      L('#b7b6b1', 'matte', 'black', 1, 'contour', 'rgba(16,16,16,.8)'),
      L('#19191b', 'hammer', 'red', 0, 'engrave', 'rgba(222,212,190,.62)'),
      L('#5e0b11', 'lacquer', 'black', 0, 'rays', 'rgba(8,6,6,.55)', null, { n: 34 }),
      L('#38393c', 'matte', 'cream', 0, 'forest', 'rgba(222,212,190,.6)', 'rgba(222,212,190,.75)'),
      L('#bdbcb7', 'matte', 'black', 1, 'skull', 'rgba(14,14,14,.88)', '#7e0d14'),
      L('#1c1c1e', 'hammer', 'cream', 0, 'contour', 'rgba(222,212,190,.42)', null, { hills: 1, levels: 20 }),
      L('#d6cdb6', 'matte', 'red', 1, 'engrave', 'rgba(20,16,14,.78)', '#7e0d14'),
      L('#212124', 'flake', 'chrome', 0, 'forest', 'rgba(200,200,205,.5)', null, { trees: 6 }),
      L('#a9a8a3', 'matte', 'black', 1, 'skull', 'rgba(20,20,20,.82)'),
      L('#430a0e', 'hammer', 'cream', 0, 'engrave', 'rgba(222,212,190,.55)'),
      L('#18181a', 'matte', 'red', 0, 'contour', 'rgba(222,212,190,.35)'),
      L('#c9ccd0', 'matte', 'black', 1, 'contour', 'rgba(18,22,30,.78)', null, { hills: 1, levels: 14 }), // freeze
    ],
    metal: [
      L('#121214', 'hammer', 'chrome', 0, 'rays', 'rgba(242,194,48,.85)', null, { n: 22 }),
      L('#9aa0aa', 'flake', 'black', 1, 'rings', 'rgba(16,16,18,.7)'),
      L('#a8121a', 'flake', 'black', 0, 'flame', 'rgba(10,10,12,.85)', 'rgba(255,196,40,.9)'),
      L('#1d2230', 'matte', 'chrome', 0, 'bolt', 'rgba(232,234,238,.9)', 'rgba(220,30,40,.85)'),
      L('#0e0e10', 'lacquer', 'chrome', 0, 'flame', '#ff4d06', '#ffd23c'),
      L('#3a3f47', 'hammer', 'black', 0, 'halftone', 'rgba(242,194,48,.75)'),
      L('#e0ae16', 'lacquer', 'black', 1, 'rays', 'rgba(14,14,16,.88)', 'rgba(14,14,16,.95)', { n: 18 }),
      L('#2b1a3a', 'flake', 'chrome', 0, 'halftone', 'rgba(255,70,140,.8)', null, { gap: 3 }),
      L('#141518', 'matte', 'red', 0, 'skull', 'rgba(238,238,240,.9)', '#d8131e'),
      L('#123a6b', 'flake', 'chrome', 0, 'bolt', 'rgba(240,244,250,.92)', 'rgba(20,210,255,.8)'),
      L('#18181a', 'hammer', 'red', 0, 'halftone', 'rgba(255,90,20,.8)'),
      L('#0d2a3a', 'flake', 'chrome', 0, 'halftone', 'rgba(120,220,255,.8)'), // freeze
    ],
    modern: [
      L('#1c1e22', 'matte', 'chrome', 0, 'grid', 'rgba(0,229,255,.75)'),
      L('#22252b', 'matte', 'black', 0, 'contour', 'rgba(170,255,0,.6)'),
      L('#3a0d2e', 'lacquer', 'chrome', 0, 'rings', 'rgba(255,60,200,.55)', 'rgba(255,255,255,.35)'),
      L('#0f2730', 'matte', 'chrome', 0, 'contour', 'rgba(0,229,255,.55)', null, { hills: 1, levels: 22 }),
      L('#111214', 'lacquer', 'chrome', 0, 'grid', 'rgba(170,255,0,.8)', 'rgba(0,229,255,.9)'),
      L('#2e3138', 'hammer', 'black', 0, 'grid', 'rgba(0,229,255,.55)'),
      L('#c9ced6', 'matte', 'black', 1, 'halftone', 'rgba(20,22,26,.75)', null, { gap: 2.8 }),
      L('#1b1530', 'flake', 'chrome', 0, 'waves', 'rgba(255,60,200,.6)', null, { thick: 0.2, gap: 5 }),
      L('#0d1f1a', 'matte', 'chrome', 0, 'rings', 'rgba(0,255,170,.5)', 'rgba(0,255,170,.35)', { step: 4 }),
      L('#16181e', 'lacquer', 'chrome', 0, 'contour', 'rgba(0,229,255,.6)'),
      L('#24262b', 'matte', 'black', 0, 'grid', 'rgba(170,255,0,.6)'),
      L('#e8eef3', 'lacquer', 'black', 1, 'grid', 'rgba(20,120,200,.55)'), // freeze
    ],
    rock: [
      L('#e6dfcb', 'hammer', 'black', 1, 'sunset', 'rgba(196,40,30,.9)', 'rgba(240,170,40,.95)'),
      L('#1d4fa8', 'flake', 'cream', 0, 'rings', 'rgba(240,232,210,.7)'),
      L('#b3141c', 'flake', 'cream', 0, 'waves', 'rgba(240,232,210,.8)', 'rgba(244,180,40,.9)'),
      L('#2c6e8f', 'lacquer', 'chrome', 0, 'sunset', 'rgba(250,140,40,.95)', 'rgba(250,214,90,.95)'),
      L('#d65a0f', 'lacquer', 'black', 0, 'rays', 'rgba(250,236,200,.85)', 'rgba(60,24,10,.9)', { n: 24 }),
      L('#a8adb5', 'hammer', 'black', 1, 'halftone', 'rgba(20,20,24,.6)'),
      L('#e0b42a', 'lacquer', 'cream', 1, 'waves', 'rgba(90,40,14,.85)', null, { amp: 6 }),
      L('#5a2a8a', 'flake', 'chrome', 0, 'waves', 'rgba(255,120,170,.8)', 'rgba(255,190,60,.9)', { amp: 7, gap: 7 }),
      L('#1f6b4a', 'lacquer', 'cream', 0, 'rings', 'rgba(240,232,210,.65)'),
      L('#16336b', 'flake', 'gold', 0, 'sunset', 'rgba(244,190,60,.9)', 'rgba(230,90,60,.9)'),
      L('#8a1f1f', 'lacquer', 'cream', 0, 'waves', 'rgba(240,232,210,.7)'),
      L('#2f5f7a', 'lacquer', 'cream', 0, 'waves', 'rgba(230,240,245,.7)'), // freeze
    ],
    bloom: [
      L('#e8e1d2', 'lacquer', 'gold', 1, 'botanic', 'rgba(70,100,70,.85)', 'rgba(214,92,120,.85)'),
      L('#9fd3c7', 'lacquer', 'cream', 1, 'scales', 'rgba(255,255,255,.85)'),
      L('#f2b8c6', 'lacquer', 'cream', 1, 'botanic', 'rgba(255,255,255,.9)', 'rgba(160,40,80,.8)', { stems: 6 }),
      L('#b9c8ef', 'lacquer', 'cream', 1, 'waves', 'rgba(255,255,255,.75)', null, { thick: 0.16, gap: 6, amp: 3 }),
      L('#f6d7a7', 'lacquer', 'gold', 1, 'botanic', 'rgba(150,60,70,.85)', 'rgba(90,130,90,.9)', { stems: 7 }),
      L('#d9e6cf', 'matte', 'cream', 1, 'scales', 'rgba(110,140,100,.75)'),
      L('#cdb8e8', 'lacquer', 'cream', 1, 'botanic', 'rgba(255,255,255,.88)', 'rgba(110,60,150,.8)'),
      L('#a8d8ea', 'flake', 'chrome', 1, 'rings', 'rgba(255,255,255,.55)', null, { step: 6, cy: 70 }),
      L('#f0c9a8', 'lacquer', 'gold', 1, 'scales', 'rgba(255,255,255,.85)'),
      L('#c3e0d0', 'lacquer', 'cream', 1, 'botanic', 'rgba(60,110,90,.8)', 'rgba(240,160,60,.9)'),
      L('#ead9ef', 'matte', 'gold', 1, 'waves', 'rgba(150,110,170,.6)', null, { thick: 0.16, gap: 6, amp: 3 }),
      L('#d6e9f5', 'lacquer', 'cream', 1, 'botanic', 'rgba(60,100,140,.75)', 'rgba(120,170,220,.9)'), // freeze
    ],
  };
  // the name on the box, lettered the way the genre would letter it (the line height stays, so nothing moves)
  const TITLE = {
    death: 'font-family: var(--serif); font-style: normal; text-transform: uppercase; letter-spacing: .16em; font-size: 16px;',
    metal: 'font-family: "Instrument Sans", system-ui, sans-serif; font-weight: 700; font-style: italic; text-transform: uppercase; letter-spacing: .01em; font-size: 17px;',
    modern: 'font-family: "Instrument Sans", system-ui, sans-serif; font-weight: 600; text-transform: uppercase; letter-spacing: .24em; font-size: 12.5px;',
    rock: 'font-family: var(--serif); font-style: italic; font-size: 23px;',
    bloom: 'font-family: var(--serif); font-style: italic; font-size: 22px;',
  };
  const SCOPE = ':root:not([data-theme="dark"]):not([data-theme="gothic"])';
  const css = (style) => {
    const set = STYLES[style];
    if (!set) return '';
    let out = `${SCOPE} .pedal .ptitle { ${TITLE[style]} line-height: 23.1px; }\n`;
    out += set.map((v, i) => {
      const sel = `${SCOPE} .pedal.${PEDAL_ORDER[i]}`;
      const layers = [art(v, (style.length * 131 + i * 977) >>> 0, PEDAL_ORDER[i] === 'p-loop')];
      if (v.fin === 'flake') layers.push('var(--gear-flake) 0 0 / 64px 64px repeat border-box');
      const fin = v.fin === 'flake' ? 'lacquer' : v.fin;
      let r = `${sel} { --pc: ${v.paint}; --paint: ${v.paint}; --pfin: var(--gear-pedal_${fin}); --pknob: var(--gear-knob_${v.knob}); --part: ${layers.join(', ')}; }\n`;
      // the lettering is knocked out of the ink (a halo of the paint colour), as printers do, so it reads over the art
      const ko = `0 0 1px ${v.paint}, 0 0 2px ${v.paint}, 0 0 3px ${v.paint}, 0 0 5px ${v.paint}, 0 0 8px ${v.paint}`;
      r += `${sel} :is(.ptitle, .k-lbl, .k-v, .pinfo, .eqacts, .loopstat) { text-shadow: ${ko}; }\n`;
      if (v.light) {
        r += `${sel} .ptitle { color: #18181c; } ${sel} .k-lbl { color: #1c1c20; } ${sel} .k-v { color: rgba(0,0,0,.66); }` +
          ` ${sel} .k-trk { stroke: rgba(0,0,0,.62); } ${sel} :is(.pinfo, .eqacts, .loopstat) { color: rgba(0,0,0,.7); }` +
          ` ${sel} :is(select, .small-btn) { background-color: rgba(0,0,0,.55); color: #fff; border-color: rgba(0,0,0,.25); }\n`;
      } else {
        r += `${sel} :is(select, .small-btn) { background-color: rgba(0,0,0,.5); } ${sel} .k-v { color: rgba(255,255,255,.72); }\n`;
      }
      return r;
    }).join('');
    return out;
  };
  // which look: the genre of a factory preset, otherwise the amp
  const CAT = { extreme: 'death', dsbm: 'death', thrash: 'metal', heavy: 'metal', modern: 'modern', rock: 'rock', alt: 'rock', bass: 'rock', clean: 'bloom', basic: 'classic' };
  const AMP = { jc: 'bloom', usclean: 'bloom', b15: 'bloom', bassdi: 'bloom', tweed: 'rock', chime: 'rock', britcrunch: 'rock', ods: 'rock', citrus: 'rock',
    brit800: 'rock', hotrod: 'rock', slo: 'metal', calimark: 'modern', calirecto: 'modern', ssmetal: 'metal', modern: 'modern', m51: 'modern', german: 'metal',
    gkbass: 'rock', svt: 'rock', britbass: 'rock' };
  const pick = () => {
    const [t, i] = String(typeof presetSel === 'string' ? presetSel : '').split(':');
    const f = t === 'f' ? FACTORY[+i] : null;
    if (f && CAT[f.cat]) return CAT[f.cat];
    return AMP[state.amp.model] || 'classic';
  };
  // the amp head dresses as its amp: tolex colour + grain, grille cloth, control panel, trim (caps, piping, badge),
  // knobs. Vitrium's own combinations in the spirit of each amp's era, no maker's look copied, no logos.
  const PANELS = { black: ['#17181b', 0], silver: ['#b9bcc2', 1], gold: ['#b38d45', 1], cream: ['#d6ccb0', 1], copper: ['#6e4330', 0] };
  const BEAD = { chrome: '#c9c7c0', brass: '#c99a48', black: '#8f9096' };
  const AMPL = { // tolex, grain, grille, panel, trim, knob
    jc: ['#141416', 'levant', 'silver', 'silver', 'chrome', 'black'], usclean: ['#16171a', 'levant', 'silver', 'black', 'chrome', 'chrome'],
    tweed: ['#c4a067', 'tweed', 'oxblood', 'cream', 'brass', 'black'], chime: ['#4a1519', 'levant', 'wheat', 'copper', 'brass', 'cream'],
    britcrunch: ['#151515', 'levant', 'salt', 'gold', 'brass', 'black'], ods: ['#e3dccb', 'levant', 'oxblood', 'black', 'chrome', 'chrome'],
    citrus: ['#d0701e', 'levant', 'wheat', 'cream', 'black', 'black'], brit800: ['#131313', 'levant', 'black', 'gold', 'brass', 'black'],
    hotrod: ['#18181a', 'levant', 'salt', 'silver', 'chrome', 'black'], slo: ['#141416', 'levant', 'black', 'silver', 'chrome', 'chrome'],
    calimark: ['#121214', 'levant', 'wheat', 'black', 'chrome', 'chrome'], calirecto: ['#0f0f10', 'levant', 'black', 'silver', 'chrome', 'chrome'],
    ssmetal: ['#101011', 'levant', 'silver', 'black', 'black', 'red'], modern: ['#202228', 'levant', 'black', 'black', 'chrome', 'chrome'],
    m51: ['#2b2d33', 'levant', 'silver', 'black', 'black', 'black'], german: ['#111112', 'levant', 'black', 'silver', 'black', 'black'],
    b15: ['#2e4262', 'levant', 'silver', 'black', 'chrome', 'chrome'], gkbass: ['#151517', 'levant', 'black', 'black', 'chrome', 'black'],
    svt: ['#121214', 'levant', 'silver', 'silver', 'chrome', 'black'], bassdi: ['#26282d', 'levant', 'black', 'black', 'black', 'chrome'],
    britbass: ['#141414', 'levant', 'salt', 'gold', 'brass', 'black'], nam: ['#25272c', 'levant', 'black', 'black', 'black', 'chrome'],
  };
  const ampCss = (model) => {
    const [tolex, grain, grille, panel, trim, knob] = AMPL[model] || AMPL.nam, [pc, light] = PANELS[panel];
    let r = `${SCOPE} .amp { --tolex: ${tolex}; --tgrain: var(--gear-tolex_${grain}); --grille: var(--gear-grille_${grille}); --panel: ${pc};` +
      ` --trim: var(--gear-amp_${trim}); --aknob: var(--gear-knob_${knob}); --bead: ${BEAD[trim]};` +
      (trim === 'brass' ? ' --badge: linear-gradient(180deg, #fff3cf 0%, #e0b35c 42%, #7a5418 54%, #f3d48c 82%, #b88a3a);' : '') + ' }\n';
    if (light) r += `${SCOPE} .amp { --ascale: rgba(0, 0, 0, .62); } ${SCOPE} .amp :is(.ampdesc, .ampopts, .k-lbl) { color: #1a1a1d; } ${SCOPE} .amp .k-v { color: rgba(0, 0, 0, .66); }\n`;
    return r;
  };
  let cur = null, curAmp = null, tag = null, atag = null;
  const refresh = () => {
    const am = state[AS()].model;
    if (am !== curAmp) {
      curAmp = am;
      if (!atag) { atag = document.createElement('style'); atag.id = 'ampLook'; document.head.append(atag); }
      atag.textContent = ampCss(am);
    }
    const s = pick();
    if (s === cur) return;
    cur = s;
    if (!tag) { tag = document.createElement('style'); tag.id = 'pedalArt'; document.head.append(tag); }
    tag.textContent = css(s);
    document.documentElement.dataset.pedals = s;
  };
  return { refresh, css, ampCss, STYLES, get style() { return cur; } };
})();
refreshers.push(PA.refresh);
