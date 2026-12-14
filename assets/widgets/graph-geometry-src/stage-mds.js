/* Stage 3 "mds": coordinates, squared distances and the Gram matrix as three linked descriptions of one shape.
   Truth is always the table D2.  Dragging a point rewrites D2 from the drawing; dragging a cell of D2 re-embeds the
   drawing by classical MDS (Procrustes-aligned to the previous frame).  The Gram matrix shown is taken about the
   movable origin o:  G = Gc - a 1^T - 1 a^T + c,  Gc = -1/2 J D2 J,  a = Xc o',  c = |o'|^2,  o' = o - centroid,
   which equals (X - o)(X - o)^T whenever the drawing reproduces D2, and satisfies d2_ij = G_ii + G_jj - 2 G_ij always. */
(() => {
  'use strict';
  const U = GGUI, C = U.COL, TOL = 1e-8, TOP = -Math.PI / 2, TILT = -0.92;

  // ------------------------------------------------------------------ numerics (pure; shared with the self-tests)
  function centroid(X, n) { const c = [0, 0, 0]; for (let i = 0; i < n; i++) for (let a = 0; a < 3; a++) c[a] += X[3 * i + a] / n; return c; }
  function gramAbout(D2, X, n, o) {
    const Gc = GG.doubleCenter(D2, n), cen = centroid(X, n), op = [o[0] - cen[0], o[1] - cen[1], o[2] - cen[2]];
    const a = GG.zeros(n), c = op[0] * op[0] + op[1] * op[1] + op[2] * op[2], G = GG.zeros(n * n);
    for (let i = 0; i < n; i++) a[i] = (X[3 * i] - cen[0]) * op[0] + (X[3 * i + 1] - cen[1]) * op[1] + (X[3 * i + 2] - cen[2]) * op[2];
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) G[i * n + j] = Gc[i * n + j] - a[i] - a[j] + c;
    return { G, Gc };
  }
  function inertia(vals) { let m = 0, pos = 0, neg = 0; for (const v of vals) m = Math.max(m, Math.abs(v)); for (const v of vals) { if (v > TOL * m) pos++; else if (v < -TOL * m) neg++; } return { pos, neg, max: m }; }
  function keptModes(vals) {
    const { pos, max } = inertia(vals), k0 = Math.min(3, pos); let k = k0;
    while (k > 0 && k < pos && vals[k - 1] - vals[k] < 1e-6 * max) k--;
    return k === 0 ? k0 : k;
  }
  // Classical MDS drawing in at most three dimensions: X = V_k sqrt(lambda_k) over the largest positive modes of Gc.
  // If the last kept mode is degenerate with the first dropped one the choice would be arbitrary, so it is dropped too.
  function embedD(D2, n) {
    const E = GG.symEig(GG.doubleCenter(D2, n), n), { pos } = inertia(E.vals), k = keptModes(E.vals);
    const X = GG.zeros(n * 3);
    for (let c = 0; c < k; c++) { const s = Math.sqrt(E.vals[c]); for (let i = 0; i < n; i++) X[3 * i + c] = E.vecs[i * n + c] * s; }
    return { X, k, pos, vals: E.vals };
  }
  // Relative rms error of the drawing's distances against the table: sqrt( sum (|x_i - x_j| - d_ij)^2 / sum d_ij^2 ).
  function distError(D2, X, n) {
    let num = 0, den = 0;
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
      const dx = Math.hypot(X[3 * i] - X[3 * j], X[3 * i + 1] - X[3 * j + 1], X[3 * i + 2] - X[3 * j + 2]), d = Math.sqrt(Math.max(0, D2[i * n + j]));
      num += (dx - d) * (dx - d); den += d * d;
    }
    return den > 0 ? Math.sqrt(num / den) : 0;
  }
  const CITIES = [['London', 51.51, -0.13, 'LON'], ['New York', 40.71, -74.01, 'NYC'], ['Tokyo', 35.68, 139.69, 'TYO'], ['Sydney', -33.87, 151.21, 'SYD'], ['São Paulo', -23.55, -46.63, 'SAO'], ['Cape Town', -33.92, 18.42, 'CPT'], ['Los Angeles', 34.05, -118.24, 'LAX']];
  function greatCircleD2(list) { // squared great-circle distances on a unit sphere
    const n = list.length, r = Math.PI / 180, D2 = GG.zeros(n * n);
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
      const p1 = list[i][1] * r, p2 = list[j][1] * r, dl = (list[j][2] - list[i][2]) * r;
      const h = Math.sin((p2 - p1) / 2) ** 2 + Math.cos(p1) * Math.cos(p2) * Math.sin(dl / 2) ** 2, a = 2 * Math.asin(Math.min(1, Math.sqrt(h)));
      D2[i * n + j] = D2[j * n + i] = a * a;
    }
    return D2;
  }
  function arcD2(n) { const D2 = GG.zeros(n * n); for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { const k = Math.abs(i - j), a = 2 * Math.PI * Math.min(k, n - k) / n; D2[i * n + j] = a * a; } return D2; }
  const flat3 = (xy) => { const n = xy.length, X = GG.zeros(n * 3); xy.forEach((p, i) => { X[3 * i] = p[0]; X[3 * i + 1] = p[1]; }); return X; };

  // ------------------------------------------------------------------ presets: either points (X) or a distance table (D2)
  function scatter(n, seed) {
    const r = GG.rng(seed), pts = [];
    for (let tries = 0; pts.length < n && tries < 4000; tries++) { const p = [1.9 * (r() - 0.5), 1.9 * (r() - 0.5)]; if (pts.every((q) => Math.hypot(p[0] - q[0], p[1] - q[1]) > 0.5)) pts.push(p); }
    while (pts.length < n) pts.push([1.9 * (r() - 0.5), 1.9 * (r() - 0.5)]);
    return pts;
  }
  const PRESETS = {
    scatter: { text: 'scattered points', make: (seed) => ({ X: flat3(scatter(6, seed)), o: 'off', sel: [1, 4] }) },
    triangle: { text: 'triangle', make: () => ({ X: flat3([[-0.9, -0.55], [0.95, -0.4], [0.05, 0.85]]), o: 'off', sel: [0, 2] }) },
    square: { text: 'square', make: () => ({ X: flat3([[0.8, 0.8], [-0.8, 0.8], [-0.8, -0.8], [0.8, -0.8]]), sel: [0, 2] }) },
    tetra: { text: '4 equidistant', make: () => { const D2 = GG.zeros(16); for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) if (i !== j) D2[i * 4 + j] = 1.6 * 1.6; return { D2, n: 4, sel: [0, 2] }; } },
    chords: { text: 'circle · straight-line distances', make: () => ({ X: flat3(Array.from({ length: 8 }, (_, i) => [Math.cos(2 * Math.PI * i / 8), Math.sin(2 * Math.PI * i / 8)])), sel: [0, 3] }) },
    arcs: { text: 'circle · distances along the arc', make: () => ({ D2: arcD2(8), n: 8, sel: [0, 3] }) },
    cities: { text: 'world cities · great-circle distances', make: () => ({ D2: greatCircleD2(CITIES), n: CITIES.length, names: CITIES.map((c) => c[3]), sel: [0, 3] }) },
  };

  // ------------------------------------------------------------------ the stage
  function build(body) {
    const S = {
      n: 0, X: null, D2: null, o: [0, 0, 0], centred: false, sel: [0, 1], hot: -1, names: null, axisK: -1,
      yaw: 0, pitch: TOP, R: 1.5, cen: [0, 0, 0], tYaw: 0, tPitch: TOP, tR: 1.5, tCen: [0, 0, 0], anim: false,
      G: null, Gc: null, E: null, Ec: null, in: null, inO: null, err: 0, approx: false, k: 0, scaleD: 1, scaleG: 1, scaleE: 1, seed: 11, scr: [], scrO: [0, 0, 0],
    };
    const lab = (i) => String(i + 1), subs = (i, j) => (S.n > 9 ? lab(i) + ',' + lab(j) : lab(i) + lab(j));

    // ---- DOM
    const bar = U.el('div', { class: 'toolbar' }); body.append(bar);
    const presetSel = U.select({ inline: true, label: 'shape', value: 'scatter', options: Object.keys(PRESETS).map((k) => [k, PRESETS[k].text]), onchange: (k) => load(k) });
    const centreTog = U.toggle({ text: 'origin at the centroid', value: false, title: 'Put the origin at the centre of mass of the points: the double-centred Gram matrix', onchange: (on) => { S.centred = on; update(); settle(); } });
    bar.append(U.el('span', { class: 'lab', text: 'shape' }), presetSel.el,
      U.button('new points', () => { S.seed += 1; presetSel.set('scatter', true); load('scatter'); }, 'Six new random points'),
      U.el('span', { class: 'sep' }),
      U.button('+ point', () => addPoint(), 'Add a point'), U.button('− point', () => dropPoint(), 'Remove the last point'),
      U.el('span', { class: 'sep' }), centreTog.el);

    const grid = U.el('div', { class: 'mds-grid' }); body.append(grid);
    const pP = U.panel('points <b>X</b>', { hue: 'points', cap: 'Drag a point. Drag <b>⊕</b> to move the origin. Drag empty space to turn the picture.', cls: 'a-p' });
    const pD = U.panel('squared distances <b>D²</b>', { hue: 'dist', cls: 'a-d' });
    const pG = U.panel('Gram matrix <b>G</b>', { hue: 'gram', cls: 'a-g' });
    const cellS = U.el('div', { class: 'mds-cell a-ps' }), cellF = U.el('div', { class: 'mds-cell a-f' }), cellE = U.el('div', { class: 'mds-cell a-e' });
    grid.append(pP.el, pD.el, pG.el, cellS, cellF, cellE);
    const fTitle = U.el('h3'), fBody = U.el('div', { class: 'mds-f' }); cellF.append(fTitle, fBody);
    const sRows = [0, 1, 2].map(() => { const b = U.el('b'), t = U.el('span'), e = U.el('em'); return { row: U.el('div', { class: 'mds-srow' }, b, t, e), b, t, e }; });
    cellS.append(U.el('h3', null, U.el('span', { class: 'sw', style: { background: C.gram } }), U.el('span', { html: 'what the eigenvalues say <span style="font-weight:500">· origin at the centroid</span>' })), ...sRows.map((r) => r.row));
    cellE.append(U.el('h3', null, U.el('span', { class: 'sw', style: { background: C.gram } }), U.el('span', { html: 'eigenvalues of <b>G</b> <span style="font-weight:500">· filled: origin at the centroid, outline: at ⊕</span>' })));
    const eHost = U.el('div'); cellE.append(eHost);
    const cE = U.makeCanvas(eHost, { height: 92 }), tipE = U.tooltip(eHost);
    cE.cv.style.border = '0'; cE.cv.style.background = 'transparent';

    const cP = U.makeCanvas(pP.body, { aspect: 1, drag: true }), v = U.view3d({ yaw: 0, pitch: TOP });
    const cellText = (m, scale, hueOf) => (ctx, g) => {
      if (g.s < 27) return;
      const dec = g.s >= 38 ? 2 : 1; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.font = '500 ' + (g.s >= 38 ? 10.5 : 9.5) + 'px Inter, ui-sans-serif, system-ui, sans-serif';
      for (let i = 0; i < g.n; i++) for (let j = 0; j < g.n; j++) {
        const val = m()[i * g.n + j], t = Math.abs(val) / scale();
        ctx.fillStyle = t > 0.62 ? 'rgba(8,11,16,.9)' : 'rgba(244,241,232,' + (0.45 + 0.5 * Math.min(1, t * 2)) + ')';
        ctx.fillText((Math.abs(val) < 0.5 * Math.pow(10, -dec) ? 0 : val).toFixed(dec), g.pad + j * g.s + g.s / 2 - 0.5, g.pad + i * g.s + g.s / 2);
      }
    };
    let dDrag = null;
    const mD = U.matrixView(pD.body, {
      n: () => S.n, value: (i, j) => S.D2[i * S.n + j], colour: (val) => U.seq('dist', val / S.scaleD), labels: lab, after: cellText(() => S.D2, () => S.scaleD),
      onHover: (i, j) => { mD.c.cv.style.cursor = (i !== null && i !== j) ? 'ns-resize' : 'default'; if (i !== null && !dDrag) select(i, j); },
      onDown: (i, j) => { if (i !== j) { select(i, j); dDrag = { d0: Math.sqrt(S.D2[i * S.n + j]), unit: Math.sqrt(S.scaleD) / 130 }; S.hot = -1; } },
      onDrag: (i, j, ev, dy) => { if (!dDrag) return; const d = Math.max(0, dDrag.d0 + dy * dDrag.unit); S.D2[i * S.n + j] = S.D2[j * S.n + i] = d * d; reembed(); update(); },
      onUp: () => { if (dDrag) { dDrag = null; settle(); } },
    });
    const mG = U.matrixView(pG.body, {
      n: () => S.n, value: (i, j) => S.G[i * S.n + j], colour: (val) => U.div(val / S.scaleG), labels: lab, after: cellText(() => S.G, () => S.scaleG),
      onHover: (i, j) => { if (i !== null) select(i, j); },
    });

    // ---- state changes
    function derive() {
      const n = S.n;
      if (S.centred) S.o = centroid(S.X, n);
      const g = gramAbout(S.D2, S.X, n, S.o); S.G = g.G; S.Gc = g.Gc;
      // S.Ec, S.in: spectrum of the double-centred Gram matrix (the shape's own: dimension, Euclidean or not). S.E, S.inO: about the movable origin.
      S.E = GG.symEig(S.G, n); S.inO = inertia(S.E.vals); S.Ec = GG.symEig(S.Gc, n); S.in = inertia(S.Ec.vals); S.k = keptModes(S.Ec.vals);
      S.err = distError(S.D2, S.X, n); S.approx = S.err >= 1e-9;
      S.scaleE = Math.max(S.scaleE, S.in.max, S.inO.max);
      // the drawing has left the page: tilt the view so the third coordinate can be seen
      const cen = centroid(S.X, n); let zs = 0; for (let i = 0; i < n; i++) zs = Math.max(zs, Math.abs(S.X[3 * i + 2] - cen[2]));
      if (zs > 1e-5 * S.R && S.tPitch === TOP) { S.tPitch = TILT; S.tYaw = S.yaw + 0.35; tween(); }
    }
    function reembed() { const e = embedD(S.D2, S.n); S.X = GG.procrustes(e.X, S.X, S.n, 3); }
    function fitTarget() {
      const n = S.n, cen = centroid(S.X, n); let ext = Math.hypot(S.o[0] - cen[0], S.o[1] - cen[1], S.o[2] - cen[2]);
      for (let i = 0; i < n; i++) ext = Math.max(ext, Math.hypot(S.X[3 * i] - cen[0], S.X[3 * i + 1] - cen[1], S.X[3 * i + 2] - cen[2]));
      return { cen, R: Math.max(0.3, ext * 1.17) };
    }
    function settle(force) { // after a gesture ends: rescale colours and bars, and bring the picture back into frame
      let d = 0, g = 0; for (let i = 0; i < S.n * S.n; i++) { d = Math.max(d, S.D2[i]); g = Math.max(g, Math.abs(S.G[i])); }
      S.scaleD = d || 1; S.scaleG = g || 1; S.scaleE = Math.max(S.in.max, S.inO.max) || 1;
      const f = fitTarget(), off = Math.hypot(f.cen[0] - S.tCen[0], f.cen[1] - S.tCen[1], f.cen[2] - S.tCen[2]);
      if (force || f.R > S.tR * 1.02 || f.R < S.tR * 0.62 || off > 0.25 * S.tR) { S.tR = f.R; S.tCen = f.cen; }
      if (force) snap(); else tween();
      redrawAll();
    }
    function snap() { S.yaw = S.tYaw; S.pitch = S.tPitch; S.R = S.tR; S.cen = S.tCen.slice(); S.anim = false; }
    function tween() {
      if (U.REDUCED) { snap(); cP.redraw(); return; }
      if (S.anim) return; S.anim = true;
      const step = () => {
        if (!S.anim) return;
        const k = 0.2; let far = Math.abs(S.tYaw - S.yaw) + Math.abs(S.tPitch - S.pitch) + Math.abs(S.tR - S.R) / S.tR;
        S.yaw += (S.tYaw - S.yaw) * k; S.pitch += (S.tPitch - S.pitch) * k; S.R += (S.tR - S.R) * k;
        for (let a = 0; a < 3; a++) { far += Math.abs(S.tCen[a] - S.cen[a]) / S.tR; S.cen[a] += (S.tCen[a] - S.cen[a]) * k; }
        if (far < 2e-3) snap(); else requestAnimationFrame(step);
        cP.redraw();
      };
      requestAnimationFrame(step);
    }
    function load(key) {
      const P = PRESETS[key].make(S.seed);
      if (P.X) { S.X = P.X; S.n = P.X.length / 3; S.D2 = GG.pairwiseSqDist(S.X, S.n, 3); } else { S.n = P.n; S.D2 = P.D2; S.X = embedD(S.D2, S.n).X; }
      S.names = P.names || null; S.sel = P.sel || [0, 1]; S.hot = -1; S.axisK = -1;
      const cen = centroid(S.X, S.n); S.o = cen;
      if (P.o === 'off') { // an off-centre origin, at the spot on a ring round the centroid that is farthest from every point
        let bd = -1; for (let t = 0; t < 24; t++) { const a = 2 * Math.PI * t / 24, q = [cen[0] + 0.6 * Math.cos(a), cen[1] + 0.6 * Math.sin(a), 0]; let dm = Infinity; for (let i = 0; i < S.n; i++) dm = Math.min(dm, Math.hypot(q[0] - S.X[3 * i], q[1] - S.X[3 * i + 1])); if (dm > bd + 1e-9) { bd = dm; S.o = q; } }
      }
      S.centred = false; centreTog.set(false, true);
      S.tYaw = 0; S.tPitch = TOP; S.scaleE = 0; snap();
      derive(); if (S.tPitch !== TOP) S.tYaw = 0.55; settle(true); update();
    }
    function addPoint() {
      if (S.n >= 12) return;
      const n = S.n, r = GG.rng(1000 + n * 7 + S.seed), cen = centroid(S.X, n); let best = null, bestD = -1;
      for (let t = 0; t < 40; t++) { // the candidate farthest from the existing points, in the plane of the page
        const p = [cen[0] + 1.5 * S.R * (r() - 0.5) * 0.9, cen[1] + 1.5 * S.R * (r() - 0.5) * 0.9, cen[2]]; let dmin = Infinity;
        for (let i = 0; i < n; i++) dmin = Math.min(dmin, Math.hypot(p[0] - S.X[3 * i], p[1] - S.X[3 * i + 1], p[2] - S.X[3 * i + 2]));
        if (dmin > bestD) { bestD = dmin; best = p; }
      }
      const X = GG.zeros((n + 1) * 3); X.set(S.X); X.set(best, 3 * n);
      // the old table is kept as it is (it may have no exact drawing); only the new row and column come from the picture
      const m = n + 1, D2 = GG.pairwiseSqDist(X, m, 3), exact = S.err < 1e-9;
      for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) D2[i * m + j] = S.D2[i * n + j];
      S.X = X; S.n = m; S.D2 = D2; if (S.names) S.names = S.names.concat([null]);
      if (!exact) reembed();
      update(); settle();
    }
    function dropPoint() {
      if (S.n <= 3) return;
      const n = S.n, m = n - 1, D2 = GG.zeros(m * m);
      for (let i = 0; i < m; i++) for (let j = 0; j < m; j++) D2[i * m + j] = S.D2[i * n + j];
      const exact = S.err < 1e-9; S.X = S.X.slice(0, 3 * m); S.D2 = D2; S.n = m; if (S.names) S.names = S.names.slice(0, m);
      if (!exact) reembed();
      S.sel = [Math.min(S.sel[0], m - 1), Math.min(S.sel[1], m - 1)]; if (S.sel[0] === S.sel[1]) S.sel = [m - 2, m - 1];
      S.hot = -1; update(); settle();
    }
    function select(i, j) { if (S.sel[0] === i && S.sel[1] === j) return; S.sel = [i, j]; S.hot = -1; refresh(); }
    function selectPoint(i) {
      const [a, b] = S.sel; if (a !== i && b !== i) S.sel = [i, b];
      if (S.hot !== i) { S.hot = i; refresh(); } else refresh();
    }

    // ---- readouts
    const num = (x) => { const a = Math.abs(x) < 0.005 ? 0 : x; return (a < 0 ? '−' : '') + Math.abs(a).toFixed(Math.abs(a) >= 9.995 ? 1 : 2); };
    const tok = (cls, val, sym) => '<span class="t ' + cls + '"><b>' + val + '</b><i>' + sym + '</i></span>';
    function readout() {
      const n = S.n, [i, j] = S.sel, G = S.G;
      const arrow2 = (a) => { let q = 0; for (let c = 0; c < 3; c++) q += (S.X[3 * a + c] - S.o[c]) ** 2; return q; };
      if (i === j) {
        fTitle.innerHTML = 'point ' + lab(i) + (S.approx ? ' · value computed from the table' : '');
        fBody.innerHTML = tok('g', num(G[i * n + i]), 'G<sub>' + subs(i, i) + '</sub>') + '<span class="op">' + (S.approx ? '≠' : '=') + '</span><span class="words">' + (S.approx ? 'the drawn arrow from ⊕ to point ' + lab(i) + ' has squared length ' + num(arrow2(i)) : 'squared length of the arrow from ⊕ to point ' + lab(i)) + '</span>';
      } else {
        fTitle.innerHTML = 'points ' + lab(i) + ' and ' + lab(j) + (S.approx ? ' · from the table; dashed = only approximate' : ': the green side from the two purple arrows');
        fBody.innerHTML = tok('d', num(S.D2[i * n + j]), 'D²<sub>' + subs(i, j) + '</sub>') + '<span class="op">=</span>' + tok('g', num(G[i * n + i]), 'G<sub>' + subs(i, i) + '</sub>') + '<span class="op">+</span>'
          + tok('g', num(G[j * n + j]), 'G<sub>' + subs(j, j) + '</sub>') + '<span class="op">− 2</span>' + tok('g', num(G[i * n + j]), 'G<sub>' + subs(i, j) + '</sub>');
      }
      // dimension and Euclidean-or-not come from the centred spectrum, which no choice of origin changes
      const { pos, neg } = S.in, pairs = n * (n - 1) / 2;
      sRows[0].b.textContent = pos; sRows[0].t.textContent = ' positive';
      sRows[0].e.textContent = pos <= 1 ? 'the points lie on one line' : pos === 2 ? 'flat: two coordinates are enough' : pos === 3 ? 'needs three dimensions' : 'needs ' + pos + ' dimensions';
      const few = S.k < pos, word = ['', 'one ', 'two ', 'three '][S.k] || '';
      if (neg || few) sRows[0].e.textContent = 'real directions; ' + (few ? (S.k === 1 ? 'only the largest is drawn' : 'the ' + word + 'largest are drawn') : 'all of them are drawn');
      sRows[1].b.textContent = neg; sRows[1].t.textContent = ' negative';
      sRows[1].e.textContent = neg ? 'no set of points has these distances' : 'some set of points has these distances';
      sRows[1].row.classList.toggle('bad', neg > 0);
      sRows[2].b.textContent = (100 * S.err).toFixed(S.err > 0 && S.err < 0.0995 ? 1 : 0) + '%'; sRows[2].t.textContent = ' error';
      sRows[2].e.textContent = S.approx ? 'relative RMS distance error of this drawing' : 'the drawing has exactly these distances';
      sRows[2].row.classList.toggle('dim', !S.approx);
      pG.setCap(S.approx ? 'Computed from <b>D²</b> as −½ J D² Jᵀ about <b>⊕</b>, not from the drawn arrows, which only approximate it.' : 'Inner products of the arrows from <b>⊕</b> to each point. Purple positive, yellow negative.');
      pD.setCap('Drag a cell up or down to change that one distance. ' + (pairs > 2 * n - 3 ? pairs + ' distances, but ' + n + ' points on a page have only ' + (2 * n - 3) + ' degrees of freedom.' : pairs + ' distances and ' + (2 * n - 3) + ' degrees of freedom: only the triangle inequality limits them.'));
    }
    function refresh() { // selection or hover changed: no numerics
      const [i, j] = S.sel, rc = S.hot >= 0 ? [S.hot] : [];
      mD.highlight({ cells: i === j ? [] : [[i, j], [j, i]], rows: rc, cols: rc });
      mG.highlight({ cells: i === j ? [[i, i]] : [[i, i], [j, j], [i, j], [j, i]], rows: rc, cols: rc });
      readout(); cP.redraw();
    }
    function redrawAll() { mD.redraw(); mG.redraw(); cP.redraw(); cE.redraw(); }
    function update() { derive(); refresh(); cE.redraw(); }

    // ---- the picture
    const world = (dx, dy) => { // screen displacement (px) -> world displacement in the plane of the screen
      const cy = Math.cos(S.yaw), sy = Math.sin(S.yaw), cp = Math.cos(S.pitch), sp = Math.sin(S.pitch), a = dx / v.s, b = -dy / v.s;
      return [a * cy + b * sp * sy, a * sy - b * sp * cy, b * cp];
    };
    const line = (ctx, a, b) => { ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke(); };
    cP.draw((ctx, w, h) => {
      const n = S.n, X = S.X; v.yaw = S.yaw; v.pitch = S.pitch; v.centre = S.cen; v.fit(w, h, S.R);
      const P = []; for (let i = 0; i < n; i++) P.push(v.project(X[3 * i], X[3 * i + 1], X[3 * i + 2]));
      const O = v.project(S.o[0], S.o[1], S.o[2]); S.scr = P; S.scrO = O;
      const tilt = Math.min(1, (S.pitch - TOP) / (TILT - TOP));
      if (tilt > 0.02) { // a floor under the shape, and a stem from every point down to it
        let z0 = S.o[2]; for (let i = 0; i < n; i++) z0 = Math.min(z0, X[3 * i + 2]); z0 -= 0.1 * S.R;
        const L = 0.92 * S.R; ctx.lineWidth = 1; ctx.strokeStyle = 'rgba(255,255,255,' + 0.11 * tilt + ')';
        for (let t = -4; t <= 4; t++) { const s = t / 4 * L; line(ctx, v.project(S.cen[0] + s, S.cen[1] - L, z0), v.project(S.cen[0] + s, S.cen[1] + L, z0)); line(ctx, v.project(S.cen[0] - L, S.cen[1] + s, z0), v.project(S.cen[0] + L, S.cen[1] + s, z0)); }
        ctx.strokeStyle = U.rgba(C.points, 0.5 * tilt);
        for (let i = 0; i < n; i++) { const f = v.project(X[3 * i], X[3 * i + 1], z0); line(ctx, P[i], f); U.dot(ctx, f[0], f[1], 2, U.rgba(C.points, 0.55 * tilt)); }
        const fo = v.project(S.o[0], S.o[1], z0); ctx.strokeStyle = 'rgba(244,241,232,' + 0.3 * tilt + ')'; line(ctx, O, fo);
      }
      ctx.lineWidth = 1; ctx.strokeStyle = U.rgba(C.dist, n > 8 ? 0.13 : 0.2); // every pair has a distance
      for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) line(ctx, P[i], P[j]);
      if (S.axisK >= 0 && !S.approx) { // the principal axis belonging to the hovered eigenvalue: direction Xc^T v_k through the centroid
        const k = S.axisK, lam = S.Ec.vals[k], dir = [0, 0, 0], m = centroid(X, n);
        for (let i = 0; i < n; i++) for (let a = 0; a < 3; a++) dir[a] += (X[3 * i + a] - m[a]) * S.Ec.vecs[i * n + k];
        const len = Math.hypot(dir[0], dir[1], dir[2]);
        if (lam > TOL * S.in.max && len > 1e-9) {
          const u = dir.map((x) => x / len), L = 2.4 * S.R; ctx.setLineDash([5, 4]); ctx.strokeStyle = U.rgba(C.gram, 0.8); ctx.lineWidth = 1.3;
          line(ctx, v.project(m[0] - L * u[0], m[1] - L * u[1], m[2] - L * u[2]), v.project(m[0] + L * u[0], m[1] + L * u[1], m[2] + L * u[2])); ctx.setLineDash([]);
          ctx.strokeStyle = U.rgba(C.gram, 0.45); ctx.lineWidth = 1;
          for (let i = 0; i < n; i++) { const t = (X[3 * i] - m[0]) * u[0] + (X[3 * i + 1] - m[1]) * u[1] + (X[3 * i + 2] - m[2]) * u[2]; const q = v.project(m[0] + t * u[0], m[1] + t * u[1], m[2] + t * u[2]); line(ctx, P[i], q); U.dot(ctx, q[0], q[1], 2.5, C.gram); }
        }
      }
      const [si, sj] = S.sel;
      if (si !== sj) { // the wedge between the two arrows, then the triangle origin - x_i - x_j
        const a = [0, 1, 2].map((k) => X[3 * si + k] - S.o[k]), b = [0, 1, 2].map((k) => X[3 * sj + k] - S.o[k]), la = Math.hypot(...a), lb = Math.hypot(...b);
        if (la > 1e-6 && lb > 1e-6) {
          const rr = Math.min(0.2 * S.R, 0.55 * la, 0.55 * lb); ctx.beginPath(); ctx.moveTo(O[0], O[1]);
          for (let t = 0; t <= 16; t++) { const s = t / 16, d = [0, 1, 2].map((k) => (1 - s) * a[k] / la + s * b[k] / lb), ld = Math.hypot(...d) || 1, q = v.project(S.o[0] + rr * d[0] / ld, S.o[1] + rr * d[1] / ld, S.o[2] + rr * d[2] / ld); ctx.lineTo(q[0], q[1]); }
          ctx.closePath(); ctx.fillStyle = U.rgba(C.gram, S.approx ? 0.12 : 0.28); ctx.fill();
        }
        ctx.lineWidth = S.approx ? 2 : 3; ctx.strokeStyle = S.approx ? U.rgba(C.dist, 0.75) : C.dist; ctx.lineCap = 'round'; if (S.approx) ctx.setLineDash([5, 5]); line(ctx, P[si], P[sj]); ctx.setLineDash([]);
      }
      ctx.lineWidth = S.approx ? 1.5 : 2; ctx.strokeStyle = ctx.fillStyle = S.approx ? U.rgba(C.gram, 0.7) : C.gram; if (S.approx) ctx.setLineDash([5, 5]);
      for (const i of si === sj ? [si] : [si, sj]) { const d = Math.hypot(P[i][0] - O[0], P[i][1] - O[1]); if (d > 12) { const t = (d - 9) / d; U.arrow(ctx, O[0], O[1], O[0] + (P[i][0] - O[0]) * t, O[1] + (P[i][1] - O[1]) * t, 7); } }
      ctx.setLineDash([]);
      // the origin handle
      ctx.lineWidth = 1.6; ctx.strokeStyle = C.ink; ctx.beginPath(); ctx.arc(O[0], O[1], 7, 0, 2 * Math.PI); ctx.fillStyle = S.centred ? 'rgba(244,241,232,.3)' : '#0b0f15'; ctx.fill(); ctx.stroke();
      line(ctx, [O[0] - 7, O[1]], [O[0] + 7, O[1]]); line(ctx, [O[0], O[1] - 7], [O[0], O[1] + 7]);
      U.label(ctx, S.centred ? 'origin = centroid' : 'origin', O[0] + 11, O[1] + 16, { size: 10.5, color: C.muted });
      const order = P.map((_, i) => i).sort((a, b) => P[a][2] - P[b][2]), cx = v.cx, cyy = v.cy;
      for (const i of order) {
        const on = i === si || i === sj, r = U.TOUCH ? 7.5 : 6;
        U.dot(ctx, P[i][0], P[i][1], r + 2, '#0b0f15'); U.dot(ctx, P[i][0], P[i][1], r, C.points);
        if (on || i === S.hot) { ctx.lineWidth = 2; ctx.strokeStyle = '#fff'; ctx.beginPath(); ctx.arc(P[i][0], P[i][1], r + 2.5, 0, 2 * Math.PI); ctx.stroke(); }
      }
      // labels in a second pass: preferred side first, then whichever spot hits no point and no earlier label
      const boxes = P.map((q) => [q[0] - 9, q[1] - 9, q[0] + 9, q[1] + 9]);
      boxes.push([O[0] - 9, O[1] - 9, O[0] + 9, O[1] + 9], [O[0] + 11, O[1] + 7, O[0] + 11 + (S.centred ? 96 : 36), O[1] + 19]);
      if (S.approx) boxes.push([0, 0, 170, 38]);
      const free = (b, self) => b[0] >= 1 && b[2] <= w - 1 && b[1] >= 1 && b[3] <= h - 1 && boxes.every((c, k) => k === self || b[2] < c[0] || b[0] > c[2] || b[3] < c[1] || b[1] > c[3]);
      for (const i of order) {
        const on = i === si || i === sj, r = U.TOUCH ? 7.5 : 6, px = P[i][0], py = P[i][1];
        const ox = px - cx, oy = py - cyy, ol = Math.hypot(ox, oy) || 1, text = lab(i) + (S.names && S.names[i] ? ' ' + S.names[i] : ''), tw = 7.2 * text.length, dy = (oy / ol) * 9 + 4;
        const R = [px + r + 6, py + dy, 'left'], L = [px - r - 6, py + dy, 'right'], A = [px, py - r - 6, 'center'], B = [px, py + r + 15, 'center'];
        const cands = (ox < -0.2 * ol ? [L, R] : [R, L]).concat(oy < 0 ? [A, B] : [B, A]);
        const box = (c) => { const x0 = c[2] === 'left' ? c[0] : c[2] === 'right' ? c[0] - tw : c[0] - tw / 2; return [x0, c[1] - 10, x0 + tw, c[1] + 3]; };
        const c = cands.find((q) => free(box(q), i)) || cands[0];
        boxes.push(box(c));
        U.label(ctx, text, c[0], c[1], { size: 11.5, weight: 650, color: on ? C.ink : C.muted, align: c[2] });
      }
      if (S.approx) { const col = S.in.neg ? C.bad : C.muted; U.label(ctx, 'classical MDS approximation', 9, 17, { size: 11, color: col }); U.label(ctx, (100 * S.err).toFixed(S.err < 0.0995 ? 1 : 0) + '% RMS distance error', 9, 31, { size: 11, color: col }); }
    });

    // ---- gestures on the picture
    const seg2 = (p, a, b) => { const vx = b[0] - a[0], vy = b[1] - a[1], l2 = vx * vx + vy * vy || 1, t = Math.max(0, Math.min(1, ((p.x - a[0]) * vx + (p.y - a[1]) * vy) / l2)); return Math.hypot(p.x - a[0] - t * vx, p.y - a[1] - t * vy); };
    function pick(p) {
      const rad = U.TOUCH ? 24 : 13; let best = -1, bd = rad;
      for (let i = 0; i < S.n; i++) { const d = Math.hypot(p.x - S.scr[i][0], p.y - S.scr[i][1]); if (d < bd) { bd = d; best = i; } }
      if (best >= 0) return { kind: 'pt', i: best };
      if (!S.centred && Math.hypot(p.x - S.scrO[0], p.y - S.scrO[1]) < rad + 2) return { kind: 'origin' };
      let pair = null; bd = U.TOUCH ? 14 : 7;
      for (let i = 0; i < S.n; i++) for (let j = i + 1; j < S.n; j++) { const d = seg2(p, S.scr[i], S.scr[j]); if (d < bd) { bd = d; pair = [i, j]; } }
      return pair ? { kind: 'pair', pair } : { kind: 'bg' };
    }
    let grab = null, restT = 0, restKey = ''; const REST = 130;
    cP.pointer({
      hover: (p) => {
        const k = pick(p); cP.cv.style.cursor = k.kind === 'pt' ? 'grab' : k.kind === 'origin' ? 'move' : k.kind === 'pair' ? 'pointer' : 'default';
        const key = k.kind === 'pt' ? 'p' + k.i : k.kind === 'pair' ? k.pair.join('-') : '';
        if (key !== restKey) { // a pointer only passing through on its way to a matrix selects nothing
          clearTimeout(restT); restKey = key;
          if (key) restT = setTimeout(() => { if (grab) return; if (k.kind === 'pt') selectPoint(k.i); else { S.sel = k.pair; S.hot = -1; refresh(); } }, REST);
          else if (S.hot !== -1) { S.hot = -1; refresh(); }
        }
      },
      leave: () => { clearTimeout(restT); restKey = ''; if (S.hot !== -1) { S.hot = -1; refresh(); } },
      down: (p) => {
        clearTimeout(restT); restKey = ''; grab = pick(p); grab.p = p; S.anim = false; S.tYaw = S.yaw; S.tPitch = S.pitch === TOP ? TOP : S.pitch; S.tR = S.R; S.tCen = S.cen.slice();
        if (grab.kind === 'pt') { selectPoint(grab.i); cP.cv.style.cursor = 'grabbing'; } else if (grab.kind === 'pair') { S.sel = grab.pair; S.hot = -1; refresh(); }
      },
      move: (p) => {
        if (!grab) return; const dx = p.x - grab.p.x, dy = p.y - grab.p.y;
        if (grab.kind === 'pt') { const d = world(dx, dy), i = grab.i; for (let a = 0; a < 3; a++) S.X[3 * i + a] += d[a]; S.D2 = GG.pairwiseSqDist(S.X, S.n, 3); update(); }
        else if (grab.kind === 'origin') { const d = world(dx, dy); S.o = [S.o[0] + d[0], S.o[1] + d[1], S.o[2] + d[2]]; update(); }
        else if (S.pitch === TOP) { const a0 = Math.atan2(-(grab.p.y - v.cy), grab.p.x - v.cx), a1 = Math.atan2(-(p.y - v.cy), p.x - v.cx); S.yaw -= a1 - a0; S.tYaw = S.yaw; cP.redraw(); }
        else { S.yaw -= dx * 0.01; S.pitch = Math.max(TOP + 0.03, Math.min(-0.06, S.pitch - dy * 0.01)); S.tYaw = S.yaw; S.tPitch = S.pitch; cP.redraw(); }
        grab.p = p;
      },
      up: () => { const g = grab; grab = null; cP.cv.style.cursor = 'default'; if (g && (g.kind === 'pt' || g.kind === 'origin')) settle(); },
    });

    // ---- eigenvalue bars
    const barGeom = (w) => { const n = S.n, slot = Math.min(48, (w - 8) / n), x0 = 4; return { n, slot, x0 }; };
    cE.draw((ctx, w, h) => {
      const { n, slot, x0 } = barGeom(w), vals = S.Ec.vals, out = S.E.vals, base = Math.round(h * 0.64) + 0.5;
      let mp = 0, mn = 0, dif = 0; for (let k = 0; k < n; k++) { mp = Math.max(mp, vals[k], out[k]); mn = Math.max(mn, -vals[k], -out[k]); dif = Math.max(dif, Math.abs(vals[k] - out[k])); }
      const sc = Math.min((base - 16) / Math.max(S.scaleE, mp, 1e-12), mn > 0 ? (h - base - 13) / mn : Infinity), ghost = dif > 1e-6 * Math.max(mp, mn, 1e-12);
      ctx.strokeStyle = C.lineStrong; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(x0, base); ctx.lineTo(x0 + n * slot, base); ctx.stroke();
      for (let k = 0; k < n; k++) {
        const x = x0 + k * slot + 3, bw = slot - 6, val = vals[k], zero = Math.abs(val) <= TOL * S.in.max, hh = Math.max(zero ? 0 : 2, Math.abs(val) * sc);
        ctx.fillStyle = val < 0 ? C.bad : C.gram; if (k === S.axisK) ctx.fillStyle = val < 0 ? '#ff9a8f' : '#e6a9c9';
        if (!zero) { ctx.beginPath(); if (ctx.roundRect) ctx.roundRect(x, val > 0 ? base - hh : base, bw, hh, val > 0 ? [3, 3, 0, 0] : [0, 0, 3, 3]); else ctx.rect(x, val > 0 ? base - hh : base, bw, hh); ctx.fill(); }
        const top = val >= 0 || zero ? base - hh : base + hh;
        if (ghost && Math.abs(out[k]) > TOL * S.inO.max) { // the same eigenvalue index for the Gram matrix about the movable origin (hollow, so the label of the filled bar stays readable inside it)
          const ov = out[k], oh = Math.abs(ov) * sc; ctx.strokeStyle = 'rgba(244,241,232,.75)'; ctx.lineWidth = 1; ctx.strokeRect(Math.round(x) + 2.5, Math.round(ov > 0 ? base - oh : base) + 0.5, Math.round(bw) - 5, Math.max(1, Math.round(oh)));
        }
        if (slot >= 27) U.label(ctx, zero ? '0' : (Math.abs(val) >= 9.95 ? val.toFixed(0) : val.toFixed(Math.abs(val) < 0.995 ? 2 : 1)).replace('-', '−'), x + bw / 2, val >= 0 || zero ? top - 4 : top + 11, { align: 'center', size: 10, color: zero ? C.faint : val < 0 ? C.bad : C.muted, halo: false });
      }
    });
    const barAt = (p) => { const { n, slot, x0 } = barGeom(cE.w), k = Math.floor((p.x - x0) / slot); return k >= 0 && k < n ? k : -1; };
    const showBar = (p) => {
      const k = barAt(p); if (k !== S.axisK) { S.axisK = k; cE.redraw(); cP.redraw(); }
      if (k < 0) { tipE.hide(); return; }
      const val = S.Ec.vals[k], zero = Math.abs(val) <= TOL * S.in.max, f = (x) => (Math.abs(x) <= TOL * Math.max(S.in.max, S.inO.max) ? '0' : U.fmt(x, 3).replace('-', '−'));
      tipE.show(p.x, p.y, 'λ<sub>' + (k + 1) + '</sub> = ' + f(val) + (S.centred ? '' : ' · about ⊕: ' + f(S.E.vals[k])) + (zero ? '' : val < 0 ? '<br>no real direction' : !S.approx ? '<br>spread ' + U.fmt(Math.sqrt(val / S.n), 2) + ' along the dashed axis' : ''));
    };
    cE.pointer({ hover: showBar, down: showBar, leave: () => { S.axisK = -1; tipE.hide(); cE.redraw(); cP.redraw(); } });

    load('scatter');
  }

  GGUI.register({
    id: 'mds', num: 3, eyebrow: 'coordinates, distances, inner products',
    title: 'Three ways to write down a shape',
    lede: 'Coordinates, a table of squared distances and a table of inner products describe the same shape. They differ in how much arbitrary choice they carry: coordinates need an origin and axes, the Gram matrix needs only an origin, distances need nothing.',
    tryHtml: 'drag the origin <b style="color:var(--paper)">⊕</b>. Every entry of the Gram matrix changes and no distance does. Turning the picture changes neither.',
    moreHtml: 'Then drag a cell of <b>D²</b> up or down and watch the eigenvalues. A third bar means the points have left the page. A red bar means no arrangement of points has those distances.',
    lit: ['xd', 'dg', 'gx'],
    build,
    foot: 'D²<sub>ij</sub> = G<sub>ii</sub> + G<sub>jj</sub> − 2G<sub>ij</sub> for a Gram matrix about any origin. Back again: G = −½ J D² Jᵀ with J = I − 1mᵀ puts the origin at the weighted mean Σ m<sub>i</sub>x<sub>i</sub> (m = 1/n: the centroid). Coordinates are the eigenvectors of G scaled by √eigenvalue, which is classical multidimensional scaling. The picture keeps at most the three largest positive modes; when that is not the whole table, the picture is the classical MDS approximation (best for the centred Gram matrix, not for the distances), shown with its relative RMS distance error, and <b>G</b> is then computed from the table, not from the drawn arrows.',
  });

  // ------------------------------------------------------------------ self-tests against ref_mds.py
  const maxDiff = (a, b) => { let m = 0; for (let i = 0; i < a.length; i++) m = Math.max(m, Math.abs(a[i] - b[i])); return m; };
  const flat = (rows) => Float64Array.from(rows.flat());
  U.addTest('mds: arc distances on an 8-point circle, Gram spectrum and its minimum −π²/4', (fx) => {
    const f = fx.mds.arcs, E = GG.symEig(GG.doubleCenter(arcD2(8), 8), 8), d = maxDiff(E.vals, f.eig), m = Math.abs(E.vals[7] + Math.PI * Math.PI / 4);
    const e = embedD(arcD2(8), 8);
    return { ok: d < 1e-9 && m < 1e-12 && e.k === 2 && e.pos === 4, detail: 'max eigenvalue difference ' + d.toExponential(1) + '; min + π²/4 = ' + m.toExponential(1) + '; drawing keeps ' + e.k + ' of ' + e.pos + ' positive modes (the next pair is degenerate)' };
  });
  U.addTest('mds: great-circle distances between seven cities, spectrum and drawing error', (fx) => {
    const f = fx.mds.cities, n = 7, D2 = greatCircleD2(CITIES), dD = maxDiff(D2, flat(f.D2)), e = embedD(D2, n), dE = maxDiff(e.vals, f.eig), err = distError(D2, e.X, n);
    return { ok: dD < 1e-9 && dE < 1e-9 && Math.abs(err - f.draw_error) < 1e-9 && inertia(e.vals).neg === 2, detail: 'D² difference ' + dD.toExponential(1) + '; eigenvalue difference ' + dE.toExponential(1) + '; drawing error ' + err.toFixed(4) + ' (reference ' + f.draw_error.toFixed(4) + '); 2 negative eigenvalues' };
  });
  U.addTest('mds: Gram matrix about a moved origin (planar points, and the non-Euclidean city table)', (fx) => {
    const p = fx.mds.planar, X = GG.zeros(18); p.X.forEach((r, i) => { X[3 * i] = r[0]; X[3 * i + 1] = r[1]; });
    const g1 = gramAbout(GG.pairwiseSqDist(X, 6, 3), X, 6, [p.o[0], p.o[1], 0]), d1 = maxDiff(g1.G, flat(p.gram_about_o)), e1 = maxDiff(GG.symEig(g1.G, 6).vals, p.eig_about_o);
    const c = fx.mds.cities, g2 = gramAbout(flat(c.D2), flat(c.X3), 7, c.o), d2 = maxDiff(g2.G, flat(c.gram_about_o)), E2 = GG.symEig(g2.G, 7), e2 = maxDiff(E2.vals, c.eig_about_o);
    const D2 = flat(c.D2); let cosErr = 0; for (let i = 0; i < 7; i++) for (let j = 0; j < 7; j++) cosErr = Math.max(cosErr, Math.abs(g2.G[i * 7 + i] + g2.G[j * 7 + j] - 2 * g2.G[i * 7 + j] - D2[i * 7 + j]));
    const same = inertia(E2.vals).neg === inertia(c.eig).neg && inertia(E2.vals).pos === inertia(c.eig).pos;
    return { ok: d1 < 1e-10 && e1 < 1e-10 && d2 < 1e-9 && e2 < 1e-9 && cosErr < 1e-12 && same, detail: 'planar: G difference ' + d1.toExponential(1) + '; cities: G difference ' + d2.toExponential(1) + ', law of cosines residual ' + cosErr.toExponential(1) + ', signs of the spectrum unchanged by the move: ' + same };
  });
  U.addTest('mds: distances → Gram → coordinates → distances round trip; four equidistant points; a broken triangle', (fx) => {
    const p = fx.mds.planar, D2 = flat(p.D2), e = embedD(D2, 6), back = GG.pairwiseSqDist(e.X, 6, 3), rt = maxDiff(back, D2);
    const t = fx.mds.tetra, T = GG.zeros(16); for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) if (i !== j) T[i * 4 + j] = t.edge * t.edge;
    const et = embedD(T, 4), dt = maxDiff(et.vals, t.eig), errT = distError(T, et.X, 4);
    const b = fx.mds.broken_triangle, eb = GG.symEig(GG.doubleCenter(flat(b.D2), 3), 3), db = maxDiff(eb.vals, b.eig);
    return { ok: rt < 1e-12 && e.k === 2 && dt < 1e-12 && et.k === 3 && errT < 1e-12 && db < 1e-12 && eb.vals[2] < -0.3, detail: 'round trip ' + rt.toExponential(1) + ' in ' + e.k + ' dimensions; equidistant eigenvalues ' + Array.from(et.vals, (x) => x.toFixed(2)).join(', ') + ' (drawing error ' + errT.toExponential(1) + '); sides 1, 1, 2.5 give eigenvalue ' + eb.vals[2].toFixed(3) };
  });
  U.addTest('mds: aligning a 3D drawing onto a flat one keeps every distance (rank-deficient Procrustes)', () => {
    const X = Float64Array.from([1, 1, 1, 1, -1, -1, -1, 1, -1, -1, -1, 1], (x) => 0.6 * x), Y = Float64Array.from([0.8, 0.8, 0, 0.8, -0.8, 0, -0.8, -0.8, 0, -0.8, 0.8, 0]);
    const d = maxDiff(GG.pairwiseSqDist(GG.procrustes(X, Y, 4, 3), 4, 3), GG.pairwiseSqDist(X, 4, 3));
    return { ok: d < 1e-12, detail: 'max change in squared distance ' + d.toExponential(1) };
  });
  U.addTest('mds: the centred spectrum, not the origin-relative one, gives the dimension; a non-Euclidean table is not the Gram matrix of its drawing', () => {
    // three corners of the regular tetrahedron with the origin off their plane: a triangle (2 centred modes), though the three arrows span space
    const T = GG.zeros(16); for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) if (i !== j) T[i * 4 + j] = 1.6 * 1.6;
    const X4 = embedD(T, 4).X, X = X4.slice(0, 9), cen4 = centroid(X4, 4), g = gramAbout(GG.pairwiseSqDist(X, 3, 3), X, 3, cen4);
    const inC = inertia(GG.symEig(g.Gc, 3).vals), inO = inertia(GG.symEig(g.G, 3).vals);
    // cities: the table-derived diagonal against the squared lengths of the drawn arrows (origin at the centroid)
    const D2 = greatCircleD2(CITIES), e = embedD(D2, 7), gc = gramAbout(D2, e.X, 7, centroid(e.X, 7)); let gap = 0;
    for (let i = 0; i < 7; i++) gap = Math.max(gap, Math.abs(gc.G[i * 8] - (e.X[3 * i] ** 2 + e.X[3 * i + 1] ** 2 + e.X[3 * i + 2] ** 2)));
    return { ok: inC.pos === 2 && inC.neg === 0 && inO.pos === 3 && gap > 0.5 && gap < 0.6, detail: 'triangle cut from the tetrahedron: ' + inC.pos + ' positive centred eigenvalues, ' + inO.pos + ' about the off-plane origin; cities: a diagonal entry of G differs from the drawn squared arrow length by up to ' + gap.toFixed(3) };
  });
})();
