/* Stage 4 "forget": graphs as relaxations of embedded shapes.
   Left: a sampled shape in its ambient space with its Gaussian-kernel graph.  Right: the same graph with the
   coordinates thrown away; springs between every pair of nodes, with rest length = shortest-path distance in the
   graph, relax from a scramble.  Middle: graph distance against straight-line distance for pairs of nodes.
   The kernel width decides which geometry survives: dust -> intrinsic shape -> short-circuited (ambient) shape. */
(() => {
  'use strict';
  const U = GGUI;
  const CUT = 2;                      // edges are kept out to CUT * sigma, i.e. while the kernel weight is >= exp(-CUT^2/2)
  const S_MIN = 0.012, S_MAX = 1.2;   // range of the kernel-width slider (log scale)

  // ------------------------------------------------------------------ pure numerics (also used by the self-tests)
  const key = (i, j) => (i < j ? i + ',' + j : j + ',' + i);
  // Median nearest-neighbour distance of a point set: the natural length for one extra "neighbour" edge.
  function spacing(X, n, d) {
    const nn = [];
    for (let i = 0; i < n; i++) { let best = Infinity; for (let j = 0; j < n; j++) { if (j === i) continue; let s = 0; for (let a = 0; a < d; a++) { const t = X[i * d + a] - X[j * d + a]; s += t * t; } if (s < best) best = s; } nn.push(Math.sqrt(best)); }
    nn.sort((a, b) => a - b); return nn[n >> 1];
  }
  // The graph the reader is looking at: kernel edges, minus the ones they cut, plus the ones they added.
  function buildGraph(X, n, d, sigma, cuts, worms, wormLen) {
    const g = GG.kernelGraph(X, n, d, { sigma, cut: CUT });
    if (cuts) for (const k of cuts) { const [i, j] = k.split(',').map(Number); GG.removeEdge(g, i, j); }
    // An added edge runs in parallel with any kernel edge between the same two nodes: shortest paths take the shorter of the two.
    if (worms) for (const [i, j] of worms) { const k = g.nbr[i].indexOf(j); GG.addEdge(g, i, j, 1, k >= 0 ? Math.min(g.len[i][k], wormLen) : wormLen); }
    return g;
  }
  // Summary of graph distances D against straight-line distances (E2 = squared Euclidean).
  function distStats(D, E2, n) {
    let mn = Infinity, mx = 0, detour = 0, shortcut = Infinity, noPath = 0, eMax = 0;
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
      const v = D[i * n + j], e = Math.sqrt(E2[i * n + j]); if (e > eMax) eMax = e;
      if (!isFinite(v)) { noPath++; continue; }
      if (v < mn) mn = v; if (v > mx) mx = v;
      if (e > 0) { const r = v / e; if (r > detour) detour = r; if (r < shortcut) shortcut = r; }
    }
    return { min: mn, max: mx, detour, shortcut, noPath, eMax };
  }
  // Annealed stochastic stress descent: the step is held at heat*max(D)^2 for `hold` passes, then falls geometrically to
  // 0.01*min(D)^2 over `sweeps` passes. The hold lets slow bending modes relax after the graph changes under a settled layout.
  function annealPlan(st, heat, sweeps, hold) {
    if (!(st.max > 0)) return { eta: 0, floor: 0, decay: 1, hold: 0 };
    const eta = heat * st.max * st.max, floor = Math.min(eta, 0.01 * st.min * st.min);
    return { eta, floor, decay: Math.pow(floor / eta, 1 / Math.max(1, sweeps - 1)), hold: hold || 0 };
  }
  // All-pairs shortest paths (one Dijkstra per source, flat arrays, indexed binary heap), resumable: run(ms) works through as
  // many sources as fit in the budget and returns true once D is complete, so a dense graph never holds up a frame.
  function apspJob(g) {
    const n = g.n, off = new Int32Array(n + 1); for (let i = 0; i < n; i++) off[i + 1] = off[i] + g.nbr[i].length;
    const to = new Int32Array(off[n]), len = new Float64Array(off[n]);
    for (let i = 0; i < n; i++) for (let k = 0; k < g.nbr[i].length; k++) { to[off[i] + k] = g.nbr[i][k]; len[off[i] + k] = g.len[i][k]; }
    const D = new Float64Array(n * n).fill(Infinity), heap = new Int32Array(n), pos = new Int32Array(n); let s = 0;
    function source() {
      const d = D.subarray(s * n, (s + 1) * n); pos.fill(-1); let size = 1; heap[0] = s; pos[s] = 0; d[s] = 0;
      while (size) {
        const u = heap[0]; pos[u] = -2; size--;
        if (size) { // move the last entry to the root and sift it down
          const v = heap[size], dv = d[v]; let i = 0;
          for (;;) { let c = 2 * i + 1; if (c >= size) break; if (c + 1 < size && d[heap[c + 1]] < d[heap[c]]) c++; if (d[heap[c]] >= dv) break; heap[i] = heap[c]; pos[heap[i]] = i; i = c; }
          heap[i] = v; pos[v] = i;
        }
        const du = d[u];
        for (let e = off[u]; e < off[u + 1]; e++) {
          const v = to[e], nd = du + len[e]; if (pos[v] === -2 || nd >= d[v]) continue;
          d[v] = nd; let i = pos[v]; if (i < 0) i = size++;
          while (i > 0) { const q = (i - 1) >> 1; if (d[heap[q]] <= nd) break; heap[i] = heap[q]; pos[heap[i]] = i; i = q; }
          heap[i] = v; pos[v] = i;
        }
      }
      s++;
    }
    return { g, D, run(ms) { const t0 = performance.now(); while (s < n) { source(); if (ms && performance.now() - t0 > ms) break; } return s >= n; } };
  }
  // Three arms of length 1 meeting at a point, each curled through `turn` radians: the junction is intrinsic, the curl is not.
  function curledY(n, seed, turn) {
    const r = GG.rng(seed), X = GG.zeros(n * 3), u = GG.zeros(n), m = Math.ceil(n / 3);
    for (let i = 0; i < n; i++) {
      const k = i % 3, t = (Math.floor(i / 3) + 0.5 + 0.3 * (r() - 0.5)) / m, a = Math.PI / 2 + k * 2 * Math.PI / 3, px = Math.sin(turn * t) / turn, py = (1 - Math.cos(turn * t)) / turn;
      u[i] = (k + t) / 3; X[3 * i] = px * Math.cos(a) - py * Math.sin(a); X[3 * i + 1] = px * Math.sin(a) + py * Math.cos(a);
    }
    return { X, n, d: 3, u, intrinsic: 1, name: 'Y junction' };
  }
  // m random pairs of the same descent (the rule of GG.sgdStressSweep). Used for the first second after a scramble, so the
  // graph can be watched pulling itself into shape instead of snapping there within a few frames.
  function partialSweep(Y, n, d, D, eta, rand, m) {
    for (let k = 0; k < m; k++) {
      const i = rand.int(n), j = rand.int(n), del = D[i * n + j]; if (i === j || !isFinite(del) || !(del > 0)) continue;
      let q = 0; for (let a = 0; a < d; a++) { const t = Y[i * d + a] - Y[j * d + a]; q += t * t; }
      const dij = Math.sqrt(q) || 1e-9, r = (dij - del) / 2 * Math.min(1, eta / (del * del)) / dij;
      for (let a = 0; a < d; a++) { const t = (Y[i * d + a] - Y[j * d + a]) * r; Y[i * d + a] -= t; Y[j * d + a] += t; }
    }
  }
  // A swiss roll sampled on a jittered grid (even coverage, so the sheet has no holes): na points along the roll, nw across it.
  function swissGrid(na, nw, seed) {
    const r = GG.rng(seed), n = na * nw, X = GG.zeros(n * 3), u = GG.zeros(n), a0 = 1.5 * Math.PI, a1 = 4.5 * Math.PI;
    const arc = (a) => 0.5 * (a * Math.sqrt(1 + a * a) + Math.asinh(a)), s0 = arc(a0), s1 = arc(a1);
    for (let i = 0, q = 0; i < na; i++) for (let j = 0; j < nw; j++, q++) {
      const t = (i + 0.5 + 0.3 * (r() - 0.5)) / na, w = (j + 0.5 + 0.3 * (r() - 0.5)) / nw, target = s0 + t * (s1 - s0);
      let lo = a0, hi = a1; for (let it = 0; it < 40; it++) { const mid = 0.5 * (lo + hi); if (arc(mid) < target) lo = mid; else hi = mid; }
      const a = 0.5 * (lo + hi), rad = a / a1; u[q] = t; X[3 * q] = rad * Math.cos(a); X[3 * q + 1] = rad * Math.sin(a); X[3 * q + 2] = 1.1 * (w - 0.5);
    }
    return { X, n, d: 3, u, intrinsic: 2, name: 'swiss roll', length: (s1 - s0) / a1 };
  }
  function relaxFully(Y, n, d, D, st, rand, sweeps) {
    const plan = annealPlan(st, 1, sweeps || 90); let eta = plan.eta;
    if (!eta) return Y;
    for (let k = 0; k < (sweeps || 90); k++) { GG.sgdStressSweep(Y, n, d, D, eta, rand); eta = Math.max(plan.floor, eta * plan.decay); }
    return Y;
  }
  function scramble(n, d, rand, radius) { const Y = GG.zeros(n * d); for (let i = 0; i < n; i++) { let s = 2; const p = [0, 0, 0]; while (s > 1) { s = 0; for (let a = 0; a < d; a++) { p[a] = 2 * rand() - 1; s += p[a] * p[a]; } } for (let a = 0; a < d; a++) Y[i * d + a] = radius * p[a]; } return Y; }
  const segHit = (ax, ay, bx, by, cx, cy, dx, dy) => { // do segments ab and cd cross?
    const o = (px, py, qx, qy, rx, ry) => (qx - px) * (ry - py) - (qy - py) * (rx - px);
    return (o(ax, ay, bx, by, cx, cy) > 0) !== (o(ax, ay, bx, by, dx, dy) > 0) && (o(cx, cy, dx, dy, ax, ay) > 0) !== (o(cx, cy, dx, dy, bx, by) > 0);
  };

  const OPEN = 70; // frames of the slowed opening after a scramble
  // ------------------------------------------------------------------ presets
  // dim: default layout dimension; flat: the ambient shape lies in the z = 0 plane (drawn top-down, no orbit);
  // ref2: reference used only to choose the rotation/reflection in which a planar layout is displayed.
  const xy = (S) => { const R = GG.zeros(S.n * 2); for (let i = 0; i < S.n; i++) { R[2 * i] = S.X[3 * i]; R[2 * i + 1] = S.X[3 * i + 1]; } return R; };
  const PRESETS = {
    spiral: { label: 'spiral', make: () => GG.shapes.spiral(150, 1), sigma: 0.06, dim: 2, flat: true },
    circle: { label: 'circle', make: () => GG.shapes.circle(120, 1), sigma: 0.06, dim: 2, flat: true },
    swiss: { label: 'swiss roll', make: () => swissGrid(44, 7, 1), sigma: 0.11, dim: 2, flat: false, view: [0.5, 1.05],
      ref2: (S) => { const R = GG.zeros(S.n * 2); for (let i = 0; i < S.n; i++) { R[2 * i] = S.length * (S.u[i] - 0.5); R[2 * i + 1] = S.X[3 * i + 2]; } return R; } },
    sphere: { label: 'sphere', make: () => GG.shapes.sphere(200), sigma: 0.17, dim: 3, flat: false },
    yjunction: { label: 'Y junction', make: () => curledY(150, 1, 4.2), sigma: 0.03, dim: 2, flat: true, rad: 0.7 },
    dumbbell: { label: 'dumbbell', make: () => GG.shapes.dumbbell(200, 1), sigma: 0.05, dim: 2, flat: true },
    smallworld: { label: 'ring + shortcuts', make: () => GG.shapes.circle(120, 1), sigma: 0.06, dim: 2, flat: true, worms: [[4, 47], [22, 96], [35, 78], [63, 112]] },
  };

  // ------------------------------------------------------------------ the stage
  function build(body) {
    const rand = GG.rng(20261214);
    let P, S, n, E2, h, sigma, dim, cuts, worms, edges, drawEdges, edgeStride;
    // gv: the graph as drawn, rebuilt at once. g, D, st, comp: the last graph whose shortest paths are finished (the layout's target).
    let gv = null, g = null, D, st, comp, job = null, next = null, lp = null, quiet = 0;
    const wake = () => { quiet = 0; if (U.REDUCED) frame(0); else if (lp) lp.start(); }, touch = () => { dirty = true; wake(); };
    let Y, Z, ref, plan = { eta: 0, floor: 0, decay: 1, hold: 0 }, eta = 0, hold = 0, opening = 0, sigD = NaN, settled = true, dirty = true, stressNow = 0;
    let hover = -1, selA = -1, probe = null, probePath = null, prevA = null, slice = null, vel = null, pairs = null;
    const nodeCol = [];

    // ---- layout of the frame
    const sigOf = (t) => S_MIN * Math.pow(S_MAX / S_MIN, t), tOf = (s) => Math.log(s / S_MIN) / Math.log(S_MAX / S_MIN);
    const sig = U.slider({ label: 'kernel width σ &nbsp;<span class="fg-sub">who counts as a neighbour: edges reach out to 2σ</span>', min: 0, max: 1, step: 0.002, value: 0.35, wide: true,
      fmt: (t) => U.fmt(sigOf(t), 3), oninput: (t) => { sigma = sigOf(t); touch(); } });
    const presetSel = U.select({ inline: true, label: 'shape', options: Object.keys(PRESETS).map((k) => [k, PRESETS[k].label]), value: 'spiral', onchange: (v) => load(v) });
    const dimSeg = U.seg({ options: [[2, 'plane', 'relax the graph into two dimensions'], [3, 'space', 'relax the graph into three dimensions']], value: 2, onchange: (v) => { dim = v; resetLayout(); } });
    const tb = U.el('div', { class: 'toolbar' }, U.el('span', { class: 'lab', text: 'shape' }), presetSel.el, U.el('span', { class: 'sep' }), U.el('span', { class: 'lab', text: 'relax into the' }), dimSeg.el.querySelector('.row'),
      U.el('span', { class: 'sep' }), U.button('re-scramble', () => resetLayout(), 'throw the nodes back to random positions and let the springs find the shape again'),
      U.button('undo edits', () => { cuts = new Set(); worms = (P.worms || []).map((e) => e.slice()); selA = -1; touch(); }, 'restore cut edges and remove added ones'));
    body.append(tb, U.el('div', { class: 'controls' }, sig.el));

    const views = U.el('div', { class: 'fg-views' }); body.append(views);
    const pL = U.panel('<b>points</b> in space', { hue: 'points', cls: 'fg-left' });
    const pM = U.panel('<b>distances</b>, two ways', { hue: 'dist', cls: 'fg-mid' });
    const pR = U.panel('the <b>graph</b> alone', { hue: 'kernel', cls: 'fg-right' });
    views.append(pL.el, pM.el, pR.el);
    const cL = U.makeCanvas(pL.body, { aspect: 1, drag: true }), cM = U.makeCanvas(pM.body, { aspect: 1 }), cR = U.makeCanvas(pR.body, { aspect: 1, drag: true });
    const vL = U.view3d(), vR = U.view3d();
    const orbL = vL.orbit(cL), orbR = vR.orbit(cR, () => { });
    const tipL = U.tooltip(pL.body), tipR = U.tooltip(pR.body), tipM = U.tooltip(pM.body);

    const chips = U.el('div', { class: 'chips' }); body.append(chips);
    const chPieces = U.chip('pieces', { hue: 'kernel' }), chEdges = U.chip('edges', { hue: 'kernel' }), chDetour = U.chip('longest detour: graph ÷ straight line', { hue: 'dist' }), chStress = U.chip('layout stress');
    chips.append(chPieces.el, chEdges.el, chDetour.el, chStress.el);
    body.append(U.el('div', { class: 'legend fg-legend', html: '<span class="fg-ramp"></span> node shade = position along the shape, the same in both pictures &nbsp;·&nbsp; <span class="sw" style="background:' + U.COL.kernel + '"></span>edge, opacity = kernel weight &nbsp;·&nbsp; <span class="sw" style="background:' + U.COL.dist + '"></span>shortest path' }));

    // ---- state changes
    function load(id) {
      P = PRESETS[id]; S = P.make(); n = S.n; E2 = GG.pairwiseSqDist(S.X, n, 3); h = spacing(S.X, n, 3);
      sigma = P.sigma; sig.set(tOf(sigma), true); dim = P.dim; dimSeg.set(dim, true);
      cuts = new Set(); worms = (P.worms || []).map((e) => e.slice()); hover = -1; selA = -1; probe = null; probePath = null; prevA = null; g = gv = null;
      nodeCol.length = 0; for (let i = 0; i < n; i++) nodeCol.push(U.seq('points', 0.3 + 0.7 * S.u[i]));
      const r = GG.rng(77); pairs = []; const want = Math.min(2600, n * (n - 1) / 2), seen = new Set();
      while (pairs.length < want) { const i = r.int(n), j = r.int(n); if (i === j || seen.has(key(i, j))) continue; seen.add(key(i, j)); pairs.push(i < j ? [i, j] : [j, i]); }
      if (P.flat) { vL.yaw = 0; vL.pitch = -Math.PI / 2; } else { vL.yaw = P.view ? P.view[0] : 0.7; vL.pitch = P.view ? P.view[1] : 0.42; }
      orbL.enabled = !P.flat; cL.cv.style.cursor = P.flat ? 'crosshair' : 'grab';
      pL.setCap('The sample and its kernel graph. ' + (P.flat ? 'Drag across edges to cut them (a wider kernel will reach across the cut); click' : 'Drag to turn; click') + ' a node, then another, to join them.');
      Y = null; resetLayout();
    }
    function resetLayout() {
      Y = scramble(n, dim, rand, 1); Z = Y.slice(); vel = null;
      ref = dim === 3 ? S.X : (P.ref2 ? P.ref2(S) : xy(S));
      if (dim === 2) { vR.yaw = 0; vR.pitch = -Math.PI / 2; } else { vR.yaw = vL.yaw; vR.pitch = vL.pitch; }
      orbR.enabled = dim === 3; cR.cv.style.cursor = dim === 3 ? 'grab' : 'crosshair';
      pR.setCap('Coordinates forgotten. A spring between every pair of nodes that some path joins, rest length = their shortest path in the graph. Shown turned to best match the left picture.'
        + (dim === 3 ? ' Drag to turn.' : ''));
      radR = 1.2; fresh = true; job = next = null; touch();
    }
    let fresh = true, radR = 1.2;
    // The drawn graph follows the controls at once; its shortest paths follow as soon as they are computed (see frame).
    function rebuild() {
      dirty = false;
      gv = buildGraph(S.X, n, 3, sigma, cuts, worms, h); next = gv;
      edges = GG.edgeList(gv); edgeStride = Math.max(1, Math.ceil(edges.length / 1800));
      drawEdges = edgeStride === 1 ? edges : edges.filter((e, k) => k % edgeStride === 0);
      chPieces.set(String(GG.components(gv).count)); chEdges.set(edges.length.toLocaleString('en-US') + (edgeStride > 1 ? ' (1 in ' + edgeStride + ' drawn)' : ''));
      if (g) { cL.redraw(); cR.redraw(); }
    }
    function commit(done) {
      g = done.g; D = done.D; st = distStats(D, E2, n); comp = GG.components(g);
      // Re-anneal only if the shortest paths changed (edge lengths do not depend on sigma, so a small slider move often changes nothing).
      let sg = 0; for (let i = 0; i < n * n; i++) if (isFinite(D[i])) sg += D[i] * (1 + (i % 7));
      if (fresh || sg !== sigD) { plan = fresh ? annealPlan(st, 1, 130, 0) : annealPlan(st, 0.3, 80, 40); eta = plan.eta; hold = plan.hold; opening = fresh ? OPEN : 0; settled = !eta; }
      sigD = sg; fresh = false;
      if (selA >= 0) prevA = GG.dijkstra(g, selA, true).prev;
      setProbe(probe);
      chDetour.set(st.max > 0 ? '×' + U.fmt(st.detour, st.detour < 10 ? 2 : 1) : '–');
      if (U.REDUCED) { while (!settled) step(); gauge(); Z = Y.slice(); }
      cL.redraw(); cM.redraw(); cR.redraw();
    }
    function gauge() { if (comp.count === 1 && n > 2) Y = GG.procrustes(Y, ref, n, dim); }
    function setProbe(p) {
      probe = p; probePath = null;
      if (p && g) { const pr = (p[0] === selA && prevA) ? prevA : GG.dijkstra(g, p[0], true).prev; if (isFinite(D[p[0] * n + p[1]])) probePath = GG.pathTo(pr, p[1]); }
    }
    // Pieces of a disconnected graph exert no force on each other: let each wander (an Ornstein-Uhlenbeck drift, kept in frame).
    function drift(dt) {
      const c = comp.count; if (!vel || vel.length !== c * dim) vel = GG.zeros(c * dim);
      const cen = GG.zeros(c * dim), cnt = new Float64Array(c), R = Math.max(1, 0.5 * st.max), amp = 0.3 * R;
      for (let i = 0; i < n; i++) { const k = comp.comp[i]; cnt[k]++; for (let a = 0; a < dim; a++) cen[k * dim + a] += Y[i * dim + a]; }
      for (let k = 0; k < c; k++) {
        let r2 = 0; for (let a = 0; a < dim; a++) { cen[k * dim + a] /= cnt[k]; r2 += cen[k * dim + a] * cen[k * dim + a]; }
        const pull = r2 > R * R ? 1.5 * (1 - R / Math.sqrt(r2)) : 0;
        for (let a = 0; a < dim; a++) vel[k * dim + a] += (-vel[k * dim + a] / 1.5 - pull * cen[k * dim + a]) * dt + amp * Math.sqrt(dt) * rand.normal();
      }
      for (let i = 0; i < n; i++) { const k = comp.comp[i]; for (let a = 0; a < dim; a++) Y[i * dim + a] += vel[k * dim + a] * dt; }
    }
    function step() {
      if (opening > 0) { partialSweep(Y, n, dim, D, eta, rand, Math.ceil(0.002 * Math.pow(250, 1 - opening / OPEN) * n * (n - 1))); opening--; return; }
      GG.sgdStressSweep(Y, n, dim, D, eta, rand); if (hold > 0) hold--; else { eta *= plan.decay; if (eta <= plan.floor) { eta = plan.floor; settled = true; } }
    }
    function frame(dt) {
      if (dirty) rebuild();
      // Shortest paths for the newest graph: all at once for a fresh layout, otherwise ~10 ms per frame. A graph that changes
      // again before its distances are done is finished first, then replaced by the newest one.
      if (!job && next) { job = apspJob(next); next = null; }
      if (job && job.run(fresh || U.REDUCED ? 0 : 10)) { commit(job); job = null; }
      if (!g) return;
      let moved = false;
      if (!settled && !job) { step(); gauge(); moved = true; }
      if (comp.count > 1 && !U.REDUCED && dt > 0) { drift(dt); moved = true; }
      let gap = 0; const a = U.REDUCED ? 1 : 0.22;
      for (let i = 0; i < n * dim; i++) { const d = Y[i] - Z[i]; if (Math.abs(d) > gap) gap = Math.abs(d); Z[i] += a * d; }
      const busy = moved || gap > 1e-4 * radR || !!job || !!next;
      if (busy || dt === 0 || quiet < 30) { stressNow = GG.stress1(Y, n, dim, D); chStress.set(st.max > 0 ? stressNow.toFixed(3) : '–'); cR.redraw(); }
      // Nothing left to move: stop the animation loop until a control or an edit wakes it (30 extra frames let the zoom settle).
      quiet = busy ? 0 : quiet + 1; if (lp && quiet > 30) lp.stop();
    }

    // ---- drawing the two node pictures
    const scr = { L: { x: new Float32Array(0), y: new Float32Array(0) }, R: { x: new Float32Array(0), y: new Float32Array(0) } };
    function paintGraph(ctx, w, hgt, side) {
      const d = side === 'L' ? 3 : dim, pos = side === 'L' ? S.X : Z, v = side === 'L' ? vL : vR, sc = scr[side];
      if (sc.x.length !== n) { sc.x = new Float32Array(n); sc.y = new Float32Array(n); }
      const depth = new Float32Array(n);
      if (side === 'L') { v.centre = [0, 0, 0]; v.fit(w, hgt, P.rad || 1.12); }
      else {
        const c = [0, 0, 0]; for (let i = 0; i < n; i++) for (let a = 0; a < d; a++) c[a] += pos[i * d + a] / n;
        let r = 0; for (let i = 0; i < n; i++) { let s = 0; for (let a = 0; a < d; a++) { const t = pos[i * d + a] - c[a]; s += t * t; } if (s > r) r = s; }
        r = Math.sqrt(r) * 1.1 || 1; radR += (U.REDUCED ? 1 : 0.2) * (r - radR); v.centre = c; v.fit(w, hgt, radR);
      }
      for (let i = 0; i < n; i++) { const p = v.project(pos[i * d], pos[i * d + 1], d === 3 ? pos[i * d + 2] : 0); sc.x[i] = p[0]; sc.y[i] = p[1]; depth[i] = p[2]; }
      // edges, bucketed by weight so that each opacity is one path
      // An ink budget: when the drawn edges would cover more than ~60% of the panel, all of them fade together so the nodes stay visible.
      const B = 4, buckets = Array.from({ length: B }, () => []); let ink = 0;
      for (const e of drawEdges) { buckets[Math.min(B - 1, Math.floor(e[2] * B))].push(e); ink += Math.hypot(sc.x[e[0]] - sc.x[e[1]], sc.y[e[0]] - sc.y[e[1]]); }
      const fade = Math.max(0.1, Math.min(1, 0.6 * w * hgt / (1.3 * ink + 1)));
      ctx.lineWidth = 1.3;
      for (let b = 0; b < B; b++) {
        if (!buckets[b].length) continue;
        ctx.strokeStyle = U.rgba(U.COL.kernel, (0.16 + 0.8 * (b + 0.5) / B) * fade); ctx.beginPath();
        for (const e of buckets[b]) { ctx.moveTo(sc.x[e[0]], sc.y[e[0]]); ctx.lineTo(sc.x[e[1]], sc.y[e[1]]); }
        ctx.stroke();
      }
      // edges the reader added: drawn heavier, so the same edge can be found in both pictures
      for (const [i, j] of worms) { if (cuts.has(key(i, j))) continue; ctx.strokeStyle = U.COL.kernel; ctx.lineWidth = 2.6; ctx.setLineDash([5, 3]); ctx.beginPath(); ctx.moveTo(sc.x[i], sc.y[i]); ctx.lineTo(sc.x[j], sc.y[j]); ctx.stroke(); ctx.setLineDash([]); }
      // hovered node: its edges
      const hl = hover >= 0 ? hover : -1;
      if (hl >= 0) { ctx.strokeStyle = U.COL.kernel; ctx.lineWidth = 1.6; ctx.beginPath(); for (const j of gv.nbr[hl]) { ctx.moveTo(sc.x[hl], sc.y[hl]); ctx.lineTo(sc.x[j], sc.y[j]); } ctx.stroke(); }
      // probe pair: shortest path in green, and (in the ambient picture) the straight chord
      if (probe) {
        if (side === 'L') { ctx.strokeStyle = U.rgba(U.COL.ink, 0.75); ctx.lineWidth = 1.2; ctx.setLineDash([4, 4]); ctx.beginPath(); ctx.moveTo(sc.x[probe[0]], sc.y[probe[0]]); ctx.lineTo(sc.x[probe[1]], sc.y[probe[1]]); ctx.stroke(); ctx.setLineDash([]); }
        if (probePath) { ctx.strokeStyle = U.COL.dist; ctx.lineWidth = 2.6; ctx.lineJoin = 'round'; ctx.beginPath(); probePath.forEach((q, k) => { if (k) ctx.lineTo(sc.x[q], sc.y[q]); else ctx.moveTo(sc.x[q], sc.y[q]); }); ctx.stroke(); }
      }
      // nodes
      const rad = Math.max(1.6, Math.min(3, 0.0078 * w * Math.sqrt(150 / n))), order = Array.from({ length: n }, (_, i) => i);
      if (d === 3 && !(side === 'L' && P.flat)) order.sort((p, q) => depth[p] - depth[q]);
      for (const i of order) { ctx.beginPath(); ctx.arc(sc.x[i], sc.y[i], rad, 0, 6.2832); ctx.fillStyle = nodeCol[i]; ctx.fill(); }
      ctx.lineWidth = 1.5;
      if (hl >= 0) { for (const j of gv.nbr[hl]) U.dot(ctx, sc.x[j], sc.y[j], rad + 1.2, nodeCol[j], U.COL.kernel); U.dot(ctx, sc.x[hl], sc.y[hl], rad + 2.5, nodeCol[hl], '#fff'); }
      for (const q of (probe || (selA >= 0 ? [selA] : []))) U.dot(ctx, sc.x[q], sc.y[q], rad + 3, nodeCol[q], '#fff');
      if (selA >= 0) { ctx.lineWidth = 1.5; U.dot(ctx, sc.x[selA], sc.y[selA], rad + 6, null, U.rgba(U.COL.ink, 0.6)); }
      if (slice && slice.side === side && slice.pts.length > 1) { ctx.strokeStyle = U.COL.bad; ctx.lineWidth = 1.5; ctx.beginPath(); slice.pts.forEach((p, k) => { if (k) ctx.lineTo(p.x, p.y); else ctx.moveTo(p.x, p.y); }); ctx.stroke(); }
      // a ruler of one ambient unit: the same length in both pictures
      const L = v.s, bx = 10, by = hgt - 10; ctx.strokeStyle = U.COL.dist; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(bx, by); ctx.lineTo(bx + L, by); ctx.moveTo(bx, by - 3); ctx.lineTo(bx, by + 3); ctx.moveTo(bx + L, by - 3); ctx.lineTo(bx + L, by + 3); ctx.stroke();
      U.label(ctx, 'length 1', bx + L + 6, by + 4, { size: 10.5 });
      if (side === 'R' && comp.count > 1) { U.label(ctx, comp.count + ' pieces with no path between them:', 8, 16, { size: 11, color: U.COL.kernel }); U.label(ctx, 'no relative position, so they drift', 8, 30, { size: 11, color: U.COL.kernel }); }
    }
    cL.draw((ctx, w, hgt) => { if (g) paintGraph(ctx, w, hgt, 'L'); });
    cR.draw((ctx, w, hgt) => { if (g) paintGraph(ctx, w, hgt, 'R'); });

    // ---- the distance scatter
    let mGeom = null;
    cM.draw((ctx, w, hgt) => {
      if (!g) return;
      const l = 34, b = 32, t = 22, r = 8, pw = w - l - r, ph = hgt - t - b, xm = st.eMax * 1.04, ym = Math.max(st.max, st.eMax) * 1.06;
      const X = (e) => l + pw * e / xm, Yv = (v) => t + ph * (1 - v / ym); mGeom = { X, Yv, t };
      ctx.strokeStyle = U.COL.line; ctx.lineWidth = 1; ctx.strokeRect(l + 0.5, t + 0.5, pw, ph);
      ctx.strokeStyle = U.rgba(U.COL.ink, 0.45); ctx.beginPath(); ctx.moveTo(X(0), Yv(0)); ctx.lineTo(X(xm), Yv(xm)); ctx.stroke();
      ctx.save(); ctx.translate(X(xm * 0.985), Yv(xm * 0.985)); ctx.rotate(-Math.atan2(ph / ym, pw / xm)); U.label(ctx, 'equal', -4, 12, { size: 10, align: 'right', color: U.COL.muted }); ctx.restore();
      let below = 0;
      for (const [i, j] of pairs) {
        const e = Math.sqrt(E2[i * n + j]), v = D[i * n + j];
        if (!isFinite(v)) { ctx.fillStyle = U.rgba(U.COL.muted, 0.35); ctx.fillRect(X(e) - 0.5, t - 12, 1, 8); continue; }
        const under = v < e * (1 - 1e-9); if (under) below++;
        ctx.fillStyle = under ? U.rgba(U.COL.bad, 0.85) : U.rgba(U.COL.dist, 0.55); ctx.fillRect(X(e) - 1, Yv(v) - 1, 2, 2);
      }
      if (hover >= 0) { ctx.fillStyle = U.rgba('#ffffff', 0.9); for (let j = 0; j < n; j++) { if (j === hover) continue; const v = D[hover * n + j]; if (isFinite(v)) ctx.fillRect(X(Math.sqrt(E2[hover * n + j])) - 1, Yv(v) - 1, 2, 2); } }
      if (probe) { const e = Math.sqrt(E2[probe[0] * n + probe[1]]), v = D[probe[0] * n + probe[1]]; ctx.lineWidth = 1.5; U.dot(ctx, X(e), isFinite(v) ? Yv(v) : t - 8, 5, null, '#fff'); }
      if (st.noPath) U.label(ctx, 'no path: ' + Math.round(100 * st.noPath / (n * (n - 1) / 2)) + '% of pairs', l + 6, t + 14, { size: 10.5 });
      if (below) U.label(ctx, 'shorter than straight', l + pw - 4, t + ph - 7, { size: 10.5, align: 'right', color: U.COL.bad });
      U.label(ctx, 'straight line, in space', l + pw / 2, hgt - 6, { size: 10.5, align: 'center' });
      U.label(ctx, '0', l - 4, Yv(0) + 3, { size: 10, align: 'right', color: U.COL.faint }); U.label(ctx, U.fmt(ym, 1), l - 4, Yv(ym) + 9, { size: 10, align: 'right', color: U.COL.faint });
      U.label(ctx, '0', l, hgt - b + 12, { size: 10, align: 'center', color: U.COL.faint });
      U.label(ctx, U.fmt(xm, 1), l + pw, hgt - b + 12, { size: 10, align: 'right', color: U.COL.faint });
      ctx.save(); ctx.translate(12, t + ph / 2); ctx.rotate(-Math.PI / 2); U.label(ctx, 'shortest path, in graph', 0, 0, { size: 10.5, align: 'center' }); ctx.restore();
    });
    pM.setCap('One dot per pair of nodes. Above the line, the graph says the pair is further apart than space does.');
    cM.pointer({
      hover: (p) => {
        if (!mGeom) return; let best = null, bd = 14 * 14;
        for (const pr of pairs) { const v = D[pr[0] * n + pr[1]]; const dx = mGeom.X(Math.sqrt(E2[pr[0] * n + pr[1]])) - p.x, dy = (isFinite(v) ? mGeom.Yv(v) : mGeom.t - 8) - p.y, q = dx * dx + dy * dy; if (q < bd) { bd = q; best = pr; } }
        if (best !== probe) { setProbe(best); redrawAll(); }
        if (best) tipM.show(p.x, p.y, pairText(best[0], best[1])); else tipM.hide();
      },
      leave: () => { tipM.hide(); setProbe(selA >= 0 && hover >= 0 && hover !== selA ? [selA, hover] : null); redrawAll(); },
    });
    const pairText = (i, j) => { const v = D[i * n + j]; return 'through the graph <b>' + (isFinite(v) ? U.fmt(v, 2) : 'no path') + '</b> · straight line <b>' + U.fmt(Math.sqrt(E2[i * n + j]), 2) + '</b>'; };
    const redrawAll = () => { cL.redraw(); cM.redraw(); cR.redraw(); };

    // ---- pointer: hover a node, click two nodes to join them, drag across edges to cut them
    function wire(c, side, tip) {
      const pick = (p) => { const sc = scr[side]; let best = -1; if (!g) return best; let bd = (U.TOUCH ? 22 : 13) ** 2; for (let i = 0; i < n; i++) { const dx = sc.x[i] - p.x, dy = sc.y[i] - p.y, q = dx * dx + dy * dy; if (q < bd) { bd = q; best = i; } } return best; };
      const canSlice = () => (side === 'L' ? P.flat : dim === 2);
      let down = null, travel = 0;
      const setHover = (i, p) => {
        if (i !== hover) { hover = i; setProbe(selA >= 0 && i >= 0 && i !== selA ? [selA, i] : null); redrawAll(); }
        if (i < 0) tip.hide(); else if (selA >= 0 && i !== selA) tip.show(p.x, p.y, pairText(selA, i) + (gv.nbr[selA].includes(i) ? ' · already joined' : ' · click to join'));
        else tip.show(p.x, p.y, '<b>' + gv.nbr[i].length + '</b> neighbour' + (gv.nbr[i].length === 1 ? '' : 's'));
      };
      c.pointer({
        hover: (p) => setHover(pick(p), p),
        leave: () => { hover = -1; tip.hide(); setProbe(null); redrawAll(); },
        down: (p) => { down = p; travel = 0; tip.hide(); if (canSlice()) slice = { side, pts: [p] }; },
        move: (p) => {
          if (!down) return; const last = slice ? slice.pts[slice.pts.length - 1] : down; travel += Math.hypot(p.x - last.x, p.y - last.y); if (!slice) { down = p; return; }
          if (travel > 6) {
            const sc = scr[side]; let any = false;
            for (const e of edges) if (segHit(last.x, last.y, p.x, p.y, sc.x[e[0]], sc.y[e[0]], sc.x[e[1]], sc.y[e[1]])) { cuts.add(key(e[0], e[1])); any = true; }
            if (any) { worms = worms.filter(([i, j]) => !cuts.has(key(i, j))); touch(); }
          }
          slice.pts.push(p); c.redraw();
        },
        up: (p) => {
          const wasClick = travel <= 6; slice = null; down = null; c.redraw();
          if (!wasClick) return;
          const i = pick(p);
          if (i < 0 || i === selA) { selA = -1; prevA = null; setProbe(null); }
          else if (selA < 0) { selA = i; prevA = GG.dijkstra(g, i, true).prev; }
          else if (gv.nbr[selA].includes(i)) tip.show(p.x, p.y, 'already joined'); // joining only ever adds an edge
          else {
            // a cut kernel edge is simply restored; any other pair gets one new edge of the typical neighbour length
            const k = key(selA, i), wasCut = cuts.delete(k) && E2[selA * n + i] <= CUT * CUT * sigma * sigma;
            if (!wasCut) worms.push([selA, i]);
            selA = -1; prevA = null; probe = null; dirty = true;
          }
          redrawAll(); if (dirty) wake();
        },
      });
    }
    wire(cL, 'L', tipL); wire(cR, 'R', tipR);

    load('spiral');
    if (!U.REDUCED) lp = U.loop((dt) => frame(dt));
  }

  U.register({
    id: 'forget', num: 4, eyebrow: 'graphs as relaxations', title: 'Forget the coordinates',
    lede: 'Left, a shape sitting in space. Right, only its neighbour graph: who is joined to whom, and how long each edge is. Springs set to the graph’s own distances find a shape again, and which shape they find depends on who you called a neighbour.',
    tryHtml: 'drag <b>kernel width</b> slowly from left to right. First dust, then the spiral unrolls into a line; once the kernel reaches across to the next arm, the line coils back into the spiral.',
    moreHtml: 'Then click one node and another far from it: one new edge, and the picture on the right folds to make them neighbours.',
    lit: ['xd', 'dw', 'gx'],
    build,
    foot: 'Edges: w<sub>ij</sub> = exp(−|x<sub>i</sub>−x<sub>j</sub>|²/2σ²), kept while w ≥ e⁻² (distance ≤ 2σ), with length ℓ<sub>ij</sub> = σ√(2 ln 1/w<sub>ij</sub>) = |x<sub>i</sub>−x<sub>j</sub>|. Graph distance d<sub>G</sub> = shortest path. The layout minimises Σ (|y<sub>i</sub>−y<sub>j</sub>| − d<sub>G</sub>(i,j))² / d<sub>G</sub>(i,j)² by stochastic descent, the sum running over pairs i&lt;j joined by some path (pairs in different pieces are skipped); stress = √(Σ(|y<sub>i</sub>−y<sub>j</sub>| − d<sub>G</sub>)² / Σ d<sub>G</sub>²) over the same pairs. An added edge gets the median nearest-neighbour length.',
  });

  // ------------------------------------------------------------------ self-tests
  const allD = (g) => { const j = apspJob(g); j.run(0); return j.D; }; // the stage's own shortest paths, run to completion
  const flatX = (pts) => { const n = pts.length, X = GG.zeros(n * 3); pts.forEach((p, i) => { X[3 * i] = p[0]; X[3 * i + 1] = p[1]; X[3 * i + 2] = p[2] || 0; }); return X; };
  U.addTest('forget: kernel-graph edges, pieces and shortest paths match scipy', (fx) => {
    const f = fx.forget; if (!f) return { ok: false, detail: 'fixture missing' };
    const n = f.points.length, X = flatX(f.points); let worst = 0, ok = true; const notes = [];
    for (const c of f.cases) {
      const g = buildGraph(X, n, 3, c.sigma, null, c.worm ? [c.worm] : null, f.wormLen), D = allD(g);
      const ne = GG.edgeList(g).length, nc = GG.components(g).count; let err = 0, sum = 0, fin = 0;
      for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) if (isFinite(D[i * n + j])) { sum += D[i * n + j]; fin++; }
      if (fin !== c.Dfinite) err = Infinity; else err = Math.abs(sum - c.Dsum) / Math.max(1, fin);
      for (const [i, j, v] of c.Dsample) { const a = D[i * n + j]; if (isFinite(a) !== (v !== null)) err = Infinity; else if (v !== null) err = Math.max(err, Math.abs(a - v)); }
      worst = Math.max(worst, err); if (ne !== c.edges || nc !== c.components || err > 1e-9) ok = false;
      notes.push('σ=' + c.sigma + (c.worm ? '+edge' : '') + ': ' + ne + ' edges, ' + nc + ' pieces');
    }
    return { ok, detail: notes.join('; ') + '; max |ΔD| = ' + worst.toExponential(1) };
  });
  U.addTest('forget: median nearest-neighbour spacing and detour statistics match numpy', (fx) => {
    const f = fx.forget; if (!f) return { ok: false, detail: 'fixture missing' };
    const n = f.points.length, X = flatX(f.points), hh = spacing(X, n, 3), c = f.cases[f.statsCase];
    const g = buildGraph(X, n, 3, c.sigma, null, null, 0), st = distStats(allD(g), GG.pairwiseSqDist(X, n, 3), n);
    const e = Math.max(Math.abs(hh - f.spacing), Math.abs(st.detour - c.detour), Math.abs(st.max - c.maxD), Math.abs(st.min - c.minD));
    return { ok: e < 1e-9, detail: 'spacing ' + hh.toFixed(5) + ', detour ×' + st.detour.toFixed(4) + ', max error ' + e.toExponential(1) };
  });
  U.addTest('forget: stress of a given layout matches numpy', (fx) => {
    const f = fx.forget; if (!f) return { ok: false, detail: 'fixture missing' };
    const n = f.points.length, c = f.cases[f.statsCase], D = allD(buildGraph(flatX(f.points), n, 3, c.sigma, null, null, 0));
    const Yf = GG.zeros(n * 2); f.layout.forEach((p, i) => { Yf[2 * i] = p[0]; Yf[2 * i + 1] = p[1]; });
    const s = GG.stress1(Yf, n, 2, D);
    return { ok: Math.abs(s - f.layoutStress) < 1e-10, detail: s.toFixed(8) + ' vs ' + f.layoutStress.toFixed(8) };
  });
  U.addTest('forget: with every pair a neighbour, relaxation returns the original points (up to a rigid motion)', () => {
    const S = GG.shapes.spiral(80, 3), n = S.n, g = buildGraph(S.X, n, 3, 2, null, null, 0), D = allD(g), E2 = GG.pairwiseSqDist(S.X, n, 3), st = distStats(D, E2, n), r = GG.rng(5);
    const Yr = relaxFully(scramble(n, 2, r, 1), n, 2, D, st, r, 120), A = GG.procrustes(Yr, xy(S), n, 2);
    let e = 0; for (let i = 0; i < n; i++) e += (A[2 * i] - S.X[3 * i]) ** 2 + (A[2 * i + 1] - S.X[3 * i + 1]) ** 2;
    e = Math.sqrt(e / n);
    return { ok: e < 2e-3 && Math.abs(st.detour - 1) < 1e-12, detail: 'rms position error ' + e.toExponential(1) + ' (shape radius 1), detour ×' + st.detour.toFixed(3) };
  });
  U.addTest('forget: a connected spiral graph relaxes to a nearly straight line as long as the curve', () => {
    const S = GG.shapes.spiral(150, 1), n = S.n, g = buildGraph(S.X, n, 3, 0.06, null, null, 0), D = allD(g), st = distStats(D, GG.pairwiseSqDist(S.X, n, 3), n), r = GG.rng(11);
    const Yr = relaxFully(scramble(n, 2, r, 1), n, 2, D, st, r, 130), E = GG.symEig(GG.doubleCenter(GG.pairwiseSqDist(Yr, n, 2), n), n);
    let len = 0; for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) len = Math.max(len, Math.hypot(Yr[2 * i] - Yr[2 * j], Yr[2 * i + 1] - Yr[2 * j + 1]));
    const thin = Math.sqrt(Math.max(0, E.vals[1]) / E.vals[0]), s = GG.stress1(Yr, n, 2, D);
    return { ok: GG.components(g).count === 1 && thin < 0.05 && Math.abs(len / st.max - 1) < 0.01 && s < 0.01 && st.detour > 10, detail: 'width/length ' + thin.toFixed(4) + ', layout length ' + len.toFixed(2) + ' vs graph diameter ' + st.max.toFixed(2) + ', stress ' + s.toFixed(4) + ', detour ×' + st.detour.toFixed(1) };
  });
})();
