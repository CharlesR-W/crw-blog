/* Stage 1 "koopman": a permutation has no geometry.
   61 states, transfer matrix P = U K: move by a permutation U (the map), then blur with a symmetric, doubly stochastic,
   positive semi-definite heat kernel K = exp(s (W - I)) of a neighbour graph with walk matrix W.
   Convention: P is row-stochastic, P[i][j] = Prob(next = j | now = i) = K[T(i)][j].  Observables are pulled back by
   f -> P f (Koopman), densities are pushed forward by rho -> rho P.  Since U^T U = I, P^T P = K^2, so the noise kernel
   (and with it the neighbour structure) can be read back from P alone as the principal square root of P^T P. */
const GG_KOOPMAN = (() => {
  'use strict';
  const C = (typeof GG !== 'undefined') ? GG : require('./core.js');
  const N = 61;

  // The two maps, as arrays T[i] = image of state i.  2 is a primitive root mod 61: x -> 2x fixes 0 and has one 60-cycle.
  function mapOf(kind) { const T = new Int32Array(N); for (let i = 0; i < N; i++) T[i] = kind === 'rot' ? (i + 1) % N : (2 * i) % N; return T; }
  // Walk matrix of the graph the noise leaks along: 'ring' joins i to i+-1, 'orbit' joins i to T(i) and T^-1(i).
  function noiseWalk(T, graph) {
    const W = C.zeros(N * N);
    for (let i = 0; i < N; i++) { const a = graph === 'ring' ? (i + 1) % N : T[i]; W[i * N + a] += 0.5; W[a * N + i] += 0.5; }
    return W;
  }
  const cache = new Map();
  // { T, W, K } for a map, a noise graph and a noise amount s.  K = exp(s (W - I)).
  function heat(mapKind, graph, s) {
    const key = mapKind + '/' + graph;
    if (!cache.has(key)) { const T = mapOf(mapKind), W = noiseWalk(T, graph); cache.set(key, { T, W, E: C.symEig(W, N) }); }
    const c = cache.get(key);
    if (s === 0) return { T: c.T, W: c.W, K: C.eye(N) };
    const K = C.spectralFn(c.E, N, (l) => Math.exp(s * (l - 1)));
    for (let i = 0; i < K.length; i++) if (K[i] < 0) K[i] = 0;   // true entries are positive; anything negative is round-off (|.| < 1e-15)
    return { T: c.T, W: c.W, K };
  }
  function transfer(T, K) { const P = C.zeros(N * N); for (let i = 0; i < N; i++) P.set(K.subarray(T[i] * N, T[i] * N + N), i * N); return P; }
  // Rename the states: the state called i becomes sigma[i].
  function relabel(P, sigma) { const Q = C.zeros(N * N); for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) Q[sigma[i] * N + sigma[j]] = P[i * N + j]; return Q; }

  // Eigenvalues of P (general real matrix) and the modulus of the slowest mode that decays at all.
  function spectrum(P) {
    const ev = C.eigvalsGeneral(P, N), mod = C.zeros(N);
    for (let k = 0; k < N; k++) mod[k] = Math.hypot(ev.re[k], ev.im[k]);
    const sorted = Float64Array.from(mod).sort().reverse();
    let slow = 1; for (let k = 0; k < N; k++) if (sorted[k] < 1 - 1e-9) { slow = sorted[k]; break; }
    return { re: ev.re, im: ev.im, mod, sorted, slow };
  }

  // Everything panel (d) knows, computed from P and nothing else.
  //   Krec = sqrt(P^T P);  flat = true when P^T P = I (no state is nearer to any other);
  //   X = the two leading non-trivial eigenvectors of Krec, scaled to radius 1;  aside[i] = 1 for states those
  //   eigenvectors cannot place (they sit in another connected piece of the noise graph);
  //   nbr[i] = the (up to) two states that Krec couples most strongly to i.
  function geometry(P) {
    const M = C.matmul(C.transpose(P, N), P, N), E = C.symEig(M, N);
    let m = 0; while (m < N && E.vals[m] > 1 - 1e-9) m++;
    const Krec = C.spectralFn(E, N, (l) => Math.sqrt(Math.max(l, 0)));
    const X = C.zeros(2 * N), aside = new Uint8Array(N), nbr = [];
    const flat = m >= N - 1;
    if (!flat) {
      let rmax = 0;
      for (let i = 0; i < N; i++) { X[2 * i] = E.vecs[i * N + m]; X[2 * i + 1] = E.vecs[i * N + m + 1]; rmax = Math.max(rmax, Math.hypot(X[2 * i], X[2 * i + 1])); }
      for (let i = 0; i < N; i++) { X[2 * i] /= rmax; X[2 * i + 1] /= rmax; if (Math.hypot(X[2 * i], X[2 * i + 1]) < 1e-6) aside[i] = 1; }
    }
    for (let i = 0; i < N; i++) {
      let a = -1, b = -1;
      for (let j = 0; j < N; j++) { if (j === i) continue; const v = Krec[i * N + j]; if (v < 1e-9) continue; if (a < 0 || v > Krec[i * N + a]) { b = a; a = j; } else if (b < 0 || v > Krec[i * N + b]) b = j; }
      nbr.push(a < 0 ? [] : b < 0 ? [a] : [a, b]);
    }
    return { vals: E.vals, mult: m, flat, Krec, X, aside, nbr };
  }
  // Rotate / reflect a planar layout so that state a sits at the top and state b lies clockwise of it (screen
  // coordinates, y down).  Eigenvectors fix the layout only up to this choice.
  function gauge(X, a, b) {
    const xa = X[2 * a], ya = X[2 * a + 1], r = Math.hypot(xa, ya); if (r < 1e-9) return X;
    const c = -ya / r, s = -xa / r, Y = C.zeros(2 * N);          // rotation taking (xa, ya) to (0, -r)
    for (let i = 0; i < N; i++) { Y[2 * i] = c * X[2 * i] - s * X[2 * i + 1]; Y[2 * i + 1] = s * X[2 * i] + c * X[2 * i + 1]; }
    if (Y[2 * b] < 0) for (let i = 0; i < N; i++) Y[2 * i] = -Y[2 * i];
    return Y;
  }
  // Koopman image and product-rule gap of an observable:  Pf  and  gap = (1/2) [ P(f^2) - (Pf)^2 ]  (>= 0, a variance).
  function gap(P, f) {
    const Pf = C.matvec(P, f, N), f2 = C.zeros(N); for (let i = 0; i < N; i++) f2[i] = f[i] * f[i];
    const g = C.matvec(P, f2, N); for (let i = 0; i < N; i++) g[i] = 0.5 * (g[i] - Pf[i] * Pf[i]);
    return { Pf, gap: g };
  }
  // Closed forms used only by the self-tests.
  const ringMult = (k, s) => Math.exp(-s * (1 - Math.cos(2 * Math.PI * k / N)));
  const scrambleRadius = (s) => Math.exp(-s * N / (N - 1));

  return { N, mapOf, noiseWalk, heat, transfer, relabel, spectrum, geometry, gauge, gap, ringMult, scrambleRadius };
})();
if (typeof module !== 'undefined' && module.exports) module.exports = GG_KOOPMAN;

if (typeof GGUI !== 'undefined') (() => {
  'use strict';
  const U = GGUI, M = GG_KOOPMAN, N = M.N, TAU = 2 * Math.PI;
  const ease = (t) => t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t);

  U.register({
    id: 'koopman', num: 1, eyebrow: 'dynamics',
    title: 'A permutation has no geometry',
    lede: 'An invertible map on 61 states is a permutation matrix: every eigenvalue sits on the unit circle, and nothing in it says which states are close. Blur each step with a little noise and the operator starts to carry a geometry, the one the noise leaks along.',
    tryHtml: 'drag <b>noise</b> to 0 and press <b>relabel states</b>: the matrix is just another permutation matrix and no eigenvalue moves. Add a little noise, relabel again, and the last panel still finds the ring. Then let the noise leak <b>along the orbit</b> instead.',
    lit: ['wp', 'pd', 'pg'],
    foot: '<b>P = U·K</b>: move by the map U, then blur with the heat kernel K = exp(s(W − I)) of a neighbour graph with walk matrix W. Row i of P is where state i goes. U is orthogonal, so PᵀP = K²: the noise kernel can be read back from P alone, and for a bare permutation PᵀP = I. Relabelling conjugates P (and PᵀP) by a permutation: entries move, eigenvalues do not. The axes of the last panel are the two leading eigenvectors of √(PᵀP) below eigenvalue 1, fixed only up to rotation and reflection. The gap ½[P(f²) − (Pf)²] is half the one-step variance of f; summed over states and doubled it is exactly the energy ‖f‖² − ‖Pf‖² lost in the step.',
    build(body) {
      // ------------------------------------------------------------ state
      const st = {
        map: 'scr', graph: 'ring', s: U.REDUCED ? 0.5 : 0, shuffled: false, seed: 7, playing: !U.REDUCED,
        sigma: Int32Array.from({ length: N }, (_, i) => i), sinv: Int32Array.from({ length: N }, (_, i) => i),
        startQ: 1, n: 0, tau: 0, hold: 0,
        hover: null,            // { q, q2 } identities (q2 optional)
      };
      let H = null, P0 = null, spec = null, geo = null, Xg = null;       // model outputs
      let rho = new Float64Array(N), rhoU = new Float64Array(N), rhoN = new Float64Array(N);
      let f = new Float64Array(N), fN = new Float64Array(N), gam = new Float64Array(N), e0 = 1;
      const posA = new Float64Array(2 * N), tgtA = new Float64Array(2 * N), posD = new Float64Array(2 * N), tgtD = new Float64Array(2 * N);
      const scrA = new Float64Array(2 * N), scrD = new Float64Array(2 * N);
      let dirty = true, firstLayout = true, jt = 0, paint = true;
      const intro = { on: !U.REDUCED, t: 0 };   // the opening noise sweep; any input ends it
      // Four random orthonormal directions orthogonal to the constants: at s = 0 every such direction is an eigenvector of PᵀP = I.
      const jum = (() => { const r = GG.rng(11), V = []; for (let k = 0; k < 4; k++) { const v = new Float64Array(N); let m = 0; for (let i = 0; i < N; i++) { v[i] = r.normal(); m += v[i]; } for (let i = 0; i < N; i++) v[i] -= m / N; for (const u of V) { const d = GG.dot(u, v); for (let i = 0; i < N; i++) v[i] -= d * u[i]; } const nr = GG.norm(v); for (let i = 0; i < N; i++) v[i] /= nr; V.push(v); } return V; })();
      const idCol = (q) => U.seq('points', 0.46 + 0.54 * q / (N - 1));

      // ------------------------------------------------------------ DOM
      const tb = U.el('div', { class: 'toolbar' }); body.append(tb);
      const segMap = U.seg({ options: [['scr', 'scramble&nbsp; x → 2x', 'x → 2x mod 61'], ['rot', 'rotate&nbsp; x → x+1', 'x → x+1 mod 61']], value: st.map, onchange: (v) => { st.map = v; restart(); dirty = true; } });
      const segGraph = U.seg({ options: [['ring', 'ring neighbours', 'noise moves a state to x ± 1'], ['orbit', 'along the orbit', 'noise moves a state to its image or its preimage under the map']], value: st.graph, onchange: (v) => { st.graph = v; dirty = true; } });
      const tgShuffle = U.toggle({ text: 'relabel states', value: false, title: 'rename the 61 states at random', onchange: (v) => { st.shuffled = v; setSigma(); dirty = true; } });
      const tgPlay = U.toggle({ text: 'play', value: st.playing, onchange: (v) => { st.playing = v; paint = true; } });
      const btStep = U.button('step', () => { tgPlay.set(false); stepNow(); }, 'advance one step');
      tb.append(U.el('span', { class: 'lab', text: 'map' }), segMap.el, U.el('span', { class: 'sep' }), U.el('span', { class: 'lab', text: 'noise leaks to' }), segGraph.el, U.el('span', { class: 'sep' }), tgShuffle.el, U.el('span', { class: 'sep' }), tgPlay.el, btStep);
      const ctr = U.el('div', { class: 'controls' }); body.append(ctr);
      const slS = U.slider({ label: 'noise <b>s</b> &nbsp;(how long each step is blurred)', min: 0, max: 2.5, step: 0.01, value: st.s, wide: true, fmt: (v) => v.toFixed(2), oninput: (v) => { intro.on = false; st.s = v; dirty = true; } });
      ctr.append(slS.el);

      const grid = U.el('div', { class: 'kp-grid' }); body.append(grid);
      const pA = U.panel('the map, the noise, and a density carried along', { hue: 'points', cap: '<span class="kp-k" style="color:#e7e1d3">white arrows</span>: the map · <span class="kp-k" style="color:#e69f00">orange lines</span>: where noise leaks · <span class="kp-k" style="color:#e69f00">orange discs</span>: a density, area ∝ probability. Click a state to start there.' });
      const pB = U.panel('transfer matrix <b>P</b>', { hue: 'kernel', cls: 'kp-b', cap: 'row i: where the state named i goes. Brightness ∝ √probability.' });
      const pC = U.panel('eigenvalues of <b>P</b>', { hue: 'kernel', cls: 'kp-c', cap: 'the circle is |λ| = 1; inside it a mode decays.' });
      const pD = U.panel('geometry read from <b>P</b>', { hue: 'points', cls: 'kp-d' });
      const pE = U.panel('an observable <b>Pⁿf</b>', { hue: 'dist', cls: 'kp-e', cap: 'dots: Pⁿf at each state. <span class="kp-k" style="color:#2dbf95">Green</span>: the gap ½[P(f²) − (Pf)²], drawn as √gap.' });
      const colA = U.el('div', { class: 'kp-a' }, pA.el); grid.append(colA, pB.el, pC.el, pD.el, pE.el);
      const cA = U.makeCanvas(pA.body, { aspect: 1 }), cB = U.makeCanvas(pB.body, { aspect: 1 }), cC = U.makeCanvas(pC.body, { aspect: 1 }), cD = U.makeCanvas(pD.body, { aspect: 1 }), cE = U.makeCanvas(pE.body, { aspect: 1 });
      const tipA = U.tooltip(pA.body), tipB = U.tooltip(pB.body), tipC = U.tooltip(pC.body), tipD = U.tooltip(pD.body);

      const chips = U.el('div', { class: 'chips' }); colA.append(chips);
      const chSlow = U.chip('slowest decay |λ|', { hue: 'kernel' }), chE = U.chip('‖Pⁿf‖² / ‖f‖²'), chG = U.chip('lost this step: 2 Σ gap / ‖f‖²', { hue: 'dist' });
      chips.append(chSlow.el, chE.el, chG.el);

      // ------------------------------------------------------------ model plumbing
      function setSigma() {
        const id = Array.from({ length: N }, (_, i) => i);
        if (st.shuffled) GG.rng(st.seed++).shuffle(id);
        for (let i = 0; i < N; i++) { st.sigma[i] = id[i]; st.sinv[id[i]] = i; }
      }
      function restart() {
        st.n = 0; st.tau = 0; st.hold = 0; rho.fill(0); rho[st.startQ] = 1;
        for (let q = 0; q < N; q++) f[q] = Math.cos(TAU * q / N);
        e0 = GG.dot(f, f); dirty = true;
      }
      // One-step look-ahead from the current density and observable (all in the natural labelling; relabelling is a display matter).
      function lookahead() {
        const T = H.T; rhoU.fill(0); for (let q = 0; q < N; q++) rhoU[T[q]] += rho[q];
        rhoN.set(GG.matvec(H.K, rhoU, N));                       // K is symmetric
        const g = M.gap(P0, f); fN.set(g.Pf); gam.set(g.gap);
      }
      function commitStep() { rho.set(rhoN); f.set(fN); st.n++; lookahead(); showChips(); paint = true; }
      function stepNow() { st.tau = 0; commitStep(); if (shouldRestart()) { restart(); recompute(); } }
      const shouldRestart = () => st.n >= 36 || (st.n >= 6 && Math.max(...rho) * N < 1.2);
      function recompute() {
        dirty = false; paint = true;
        H = M.heat(st.map, st.graph, st.s); P0 = M.transfer(H.T, H.K);
        const Pl = st.shuffled ? M.relabel(P0, st.sigma) : P0;   // what the matrix panel shows; panels (c), (d) see only this
        spec = M.spectrum(Pl); geo = M.geometry(Pl);
        Xg = geo.flat ? null : M.gauge(geo.X, st.sigma[1], st.sigma[2]);
        lookahead(); targets();
        pD.setCap(geo.flat
          ? 's = 0: PᵀP = I. Every direction is an eigenvector; these two are random.'
          : geo.aside.some((a) => a) ? 'axes: top two eigenvectors of √(PᵀP) below eigenvalue 1. Hollow: noise never reaches it.'
            : 'axes: top two eigenvectors of √(PᵀP) below eigenvalue 1. Lines: strongest neighbours.');
        showChips(); drawMatrix(); cB.redraw(); cC.redraw();
      }
      function showChips() {
        chSlow.set(spec.slow >= 1 ? 'none' : spec.slow.toFixed(4));
        chE.set((GG.dot(f, f) / e0).toFixed(4));
        let g = 0; for (let q = 0; q < N; q++) g += gam[q]; chG.set(Math.max(0, 2 * g / e0).toFixed(4));
      }
      function targets() {
        for (let q = 0; q < N; q++) { const a = -Math.PI / 2 + TAU * st.sigma[q] / N; tgtA[2 * q] = Math.cos(a); tgtA[2 * q + 1] = Math.sin(a); }
        if (geo.flat) {
          const c1 = Math.cos(jt * 0.23), s1 = Math.sin(jt * 0.23), c2 = Math.cos(jt * 0.17 + 1), s2 = Math.sin(jt * 0.17 + 1), k = 0.36 * Math.sqrt(N);
          for (let q = 0; q < N; q++) { const l = st.sigma[q]; tgtD[2 * q] = k * (c1 * jum[0][l] + s1 * jum[2][l]); tgtD[2 * q + 1] = k * (c2 * jum[1][l] + s2 * jum[3][l]); }
        } else {
          for (let q = 0; q < N; q++) { const l = st.sigma[q]; if (geo.aside[l]) { tgtD[2 * q] = -1.02; tgtD[2 * q + 1] = 1.02; } else { tgtD[2 * q] = Xg[2 * l]; tgtD[2 * q + 1] = Xg[2 * l + 1]; } }
        }
        if (firstLayout || U.REDUCED) { posA.set(tgtA); posD.set(tgtD); firstLayout = false; }
      }

      // ------------------------------------------------------------ drawing: shared pieces
      // Density discs: first half of a step the mass rides the map's arrows, second half it spreads through the noise kernel.
      function drawDensity(ctx, scr, r0) {
        const T = H.T, tau = st.tau;
        ctx.fillStyle = U.rgba(U.COL.kernel, 0.62);
        if (tau < 0.5) {
          const u = ease(tau / 0.5);
          for (let q = 0; q < N; q++) { const m = rho[q]; if (m < 2e-4) continue; const t = T[q]; ctx.beginPath(); ctx.arc(scr[2 * q] + u * (scr[2 * t] - scr[2 * q]), scr[2 * q + 1] + u * (scr[2 * t + 1] - scr[2 * q + 1]), r0 * Math.sqrt(m), 0, TAU); ctx.fill(); }
        } else {
          const u = ease((tau - 0.5) / 0.5);
          for (let q = 0; q < N; q++) { const m = rhoU[q] + u * (rhoN[q] - rhoU[q]); if (m < 2e-4) continue; ctx.beginPath(); ctx.arc(scr[2 * q], scr[2 * q + 1], r0 * Math.sqrt(m), 0, TAU); ctx.fill(); }
        }
      }
      function drawMapArrows(ctx, scr, alpha, heads, rad, cx, cy) {
        const T = H.T, lit = st.tau < 0.5 ? 1 : 0;
        for (let q = 0; q < N; q++) {
          const t = T[q], x0 = scr[2 * q], y0 = scr[2 * q + 1], x1 = scr[2 * t], y1 = scr[2 * t + 1];
          const a = Math.min(1, alpha + lit * 0.85 * Math.sqrt(rho[q]));
          ctx.strokeStyle = ctx.fillStyle = U.rgba(U.COL.drift, a); ctx.lineWidth = 1;
          if (t === q) { const dc = Math.hypot(x0 - cx, y0 - cy) || 1, lr = rad * 2.1; ctx.beginPath(); ctx.arc(x0 + (x0 - cx) / dc * lr, y0 + (y0 - cy) / dc * lr, lr, 0, TAU); ctx.stroke(); continue; }
          const d = Math.hypot(x1 - x0, y1 - y0); if (d < 1e-6) continue;
          const ux = (x1 - x0) / d, uy = (y1 - y0) / d, cut = rad + 1.5;
          if (d < 4 * rad + 14) {     // neighbours on screen: draw the hop as a chevron just outside the pair, so a shift reads as a direction
            const mx = (x0 + x1) / 2 - cx, my = (y0 + y1) / 2 - cy, mr = Math.hypot(mx, my) || 1, ox = mx / mr * (rad + 5), oy = my / mr * (rad + 5);
            ctx.strokeStyle = ctx.fillStyle = U.rgba(U.COL.drift, Math.min(1, a + 0.3));
            U.arrow(ctx, x0 + ox + ux * 1.5, y0 + oy + uy * 1.5, x1 + ox - ux * 1.5, y1 + oy - uy * 1.5, Math.min(4.5, d * 0.4));
          } else if (heads) U.arrow(ctx, x0 + ux * cut, y0 + uy * cut, x1 - ux * cut, y1 - uy * cut, 4.5);
          else { ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke(); }
        }
      }
      function drawStates(ctx, scr, rad, hollow) {
        for (let q = 0; q < N; q++) {
          if (hollow && hollow[st.sigma[q]]) { ctx.lineWidth = 1.4; U.dot(ctx, scr[2 * q], scr[2 * q + 1], rad + 0.6, U.COL.canvas, idCol(q)); }
          else U.dot(ctx, scr[2 * q], scr[2 * q + 1], rad, idCol(q));
        }
        const h = st.hover; if (!h) return;
        const T = H.T, q2 = h.q2 === undefined ? T[h.q] : h.q2;
        ctx.strokeStyle = ctx.fillStyle = '#fff'; ctx.lineWidth = 1.8;
        const x0 = scr[2 * h.q], y0 = scr[2 * h.q + 1], x1 = scr[2 * q2], y1 = scr[2 * q2 + 1], d = Math.hypot(x1 - x0, y1 - y0);
        if (d > 2 * rad + 4) U.arrow(ctx, x0 + (x1 - x0) / d * (rad + 2), y0 + (y1 - y0) / d * (rad + 2), x1 - (x1 - x0) / d * (rad + 3), y1 - (y1 - y0) / d * (rad + 3), 7);
        ctx.lineWidth = 1.6; U.dot(ctx, x0, y0, rad + 3, null, '#fff'); U.dot(ctx, x1, y1, rad + 3, null, 'rgba(255,255,255,.6)');
      }

      // ------------------------------------------------------------ (a) the map on the labelled ring
      cA.draw((ctx, w, h) => {
        if (!H) return;
        const R = 0.37 * Math.min(w, h), cx = w / 2, cy = h / 2, rad = Math.max(2.4, R * 0.021);
        for (let q = 0; q < N; q++) { scrA[2 * q] = cx + R * posA[2 * q]; scrA[2 * q + 1] = cy + R * posA[2 * q + 1]; }
        // where the noise leaks: edges of the neighbour graph
        if (st.s > 0) {
          ctx.strokeStyle = U.rgba(U.COL.kernel, st.graph === 'orbit' ? 0.42 : 0.4); ctx.lineWidth = st.graph === 'orbit' ? 3 : 1.3; ctx.beginPath();
          for (let q = 0; q < N; q++) { const t = st.graph === 'ring' ? (q + 1) % N : H.T[q]; if (t === q) continue; ctx.moveTo(scrA[2 * q], scrA[2 * q + 1]); ctx.lineTo(scrA[2 * t], scrA[2 * t + 1]); }
          ctx.stroke();
        }
        drawMapArrows(ctx, scrA, 0.24, true, rad, cx, cy);
        drawDensity(ctx, scrA, Math.max(9, R * 0.105));
        drawStates(ctx, scrA, rad);
        for (let l = 0; l < N - 5; l += 10) { const a = -Math.PI / 2 + TAU * l / N; U.label(ctx, String(l), cx + (R + 27) * Math.cos(a), cy + (R + 27) * Math.sin(a) + 4, { align: 'center', size: 10.5, color: U.COL.faint }); }
        U.label(ctx, 'numbers: state names', 8, h - 8, { size: 10.5, color: U.COL.faint });
      });
      // ------------------------------------------------------------ (d) the recovered layout
      cD.draw((ctx, w, h) => {
        if (!H) return;
        const R = 0.375 * Math.min(w, h), cx = w / 2, cy = h / 2, rad = Math.max(2, R * 0.03);
        for (let q = 0; q < N; q++) { scrD[2 * q] = cx + R * posD[2 * q]; scrD[2 * q + 1] = cy + R * posD[2 * q + 1]; }
        if (!geo.flat) {
          ctx.strokeStyle = U.rgba(U.COL.kernel, 0.6); ctx.lineWidth = 1.5; ctx.beginPath();
          for (let l = 0; l < N; l++) for (const m of geo.nbr[l]) { const q = st.sinv[l], p = st.sinv[m]; ctx.moveTo(scrD[2 * q], scrD[2 * q + 1]); ctx.lineTo(scrD[2 * p], scrD[2 * p + 1]); }
          ctx.stroke();
        }
        drawMapArrows(ctx, scrD, 0.1, false, rad, cx, cy);
        drawDensity(ctx, scrD, Math.max(7, R * 0.12));
        drawStates(ctx, scrD, rad, geo.flat ? null : geo.aside);
      });
      // ------------------------------------------------------------ (b) the matrix
      const off = document.createElement('canvas'); off.width = off.height = N;
      const octx = off.getContext('2d'), img = octx.createImageData(N, N);
      function drawMatrix() {
        const d = img.data;
        for (let i = 0; i < N; i++) { const qi = st.sinv[i]; for (let j = 0; j < N; j++) { const c = U.seqRgb('kernel', Math.sqrt(Math.max(0, P0[qi * N + st.sinv[j]]))), o = 4 * (i * N + j); d[o] = c[0]; d[o + 1] = c[1]; d[o + 2] = c[2]; d[o + 3] = 255; } }
        octx.putImageData(img, 0, 0);
      }
      const matGeom = () => { const side = Math.min(cB.w, cB.h) - 8; return { side, x0: (cB.w - side) / 2, y0: (cB.h - side) / 2, c: side / N }; };
      cB.draw((ctx) => {
        if (!P0) return;
        const g = matGeom(); ctx.imageSmoothingEnabled = false; ctx.drawImage(off, g.x0, g.y0, g.side, g.side);
        const hv = st.hover; if (!hv) return;
        const i = st.sigma[hv.q], j = st.sigma[hv.q2 === undefined ? H.T[hv.q] : hv.q2];
        ctx.strokeStyle = 'rgba(255,255,255,.45)'; ctx.lineWidth = 1; ctx.strokeRect(g.x0 + 0.5, g.y0 + i * g.c - 0.5, g.side - 1, g.c + 1);
        ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.5; ctx.strokeRect(g.x0 + j * g.c - 1.5, g.y0 + i * g.c - 1.5, g.c + 3, g.c + 3);
      });
      // ------------------------------------------------------------ (c) the spectrum
      let hoverEig = -1;
      const eigGeom = () => { const R = 0.42 * Math.min(cC.w, cC.h); return { R, cx: cC.w / 2, cy: cC.h / 2 }; };
      cC.draw((ctx, w, h) => {
        if (!spec) return;
        const { R, cx, cy } = eigGeom();
        ctx.strokeStyle = U.COL.line; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(cx - R - 6, cy); ctx.lineTo(cx + R + 6, cy); ctx.moveTo(cx, cy - R - 6); ctx.lineTo(cx, cy + R + 6); ctx.stroke();
        ctx.strokeStyle = 'rgba(255,255,255,.42)'; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.arc(cx, cy, R, 0, TAU); ctx.stroke();
        for (let k = 0; k < N; k++) U.dot(ctx, cx + R * spec.re[k], cy - R * spec.im[k], Math.max(2, R * 0.03), U.rgba(U.COL.kernel, 0.88));
        if (hoverEig >= 0) { ctx.lineWidth = 1.6; U.dot(ctx, cx + R * spec.re[hoverEig], cy - R * spec.im[hoverEig], Math.max(2, R * 0.03) + 3, null, '#fff'); }
        U.label(ctx, '|λ| = 1', w - 6, 14, { size: 10.5, color: U.COL.muted, align: 'right' });
      });
      // ------------------------------------------------------------ (e) the observable and the product-rule gap
      cE.draw((ctx, w, h) => {
        if (!H) return;
        const L = 8, Rr = w - 8, top = 16, mid = top + (h - 30) * 0.36, amp = (h - 30) * 0.34, base = h - 8, gh = (h - 30) * 0.26;
        const u = st.tau < 0.5 ? 0 : ease((st.tau - 0.5) / 0.5), bw = Math.max(1.5, (Rr - L) / N - 1);
        ctx.strokeStyle = U.COL.line; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(L, mid); ctx.lineTo(Rr, mid); ctx.moveTo(L, base); ctx.lineTo(Rr, base); ctx.stroke();
        for (let q = 0; q < N; q++) {
          const x = L + (st.sigma[q] + 0.5) / N * (Rr - L);
          ctx.fillStyle = U.rgba(U.COL.dist, 0.95); const g = Math.sqrt(Math.min(1, Math.max(0, gam[q]) / 0.5)) * gh; ctx.fillRect(x - bw / 2, base - g, bw, g);
          U.dot(ctx, x, mid - amp * (f[q] + u * (fN[q] - f[q])), Math.max(1.6, w * 0.0085), idCol(q));
        }
        U.label(ctx, 'Pⁿf,  n = ' + st.n, L, 11, { size: 10.5, color: U.COL.muted });
        U.label(ctx, '√gap', L, base - gh - 3, { size: 10, color: U.COL.faint });
      });

      // ------------------------------------------------------------ hover linking
      function setHover(hv) { st.hover = hv; paint = true; cB.redraw(); }
      function nearest(scr, p, tol) { let best = -1, bd = tol * tol; for (let q = 0; q < N; q++) { const d = (scr[2 * q] - p.x) ** 2 + (scr[2 * q + 1] - p.y) ** 2; if (d < bd) { bd = d; best = q; } } return best; }
      function statePointer(c, scr, tip) {
        const hov = (p) => { const q = nearest(scr, p, 16); if (q < 0) { setHover(null); tip.hide(); c.cv.style.cursor = ''; return; } setHover({ q }); c.cv.style.cursor = 'pointer'; tip.show(p.x, p.y, 'state ' + st.sigma[q] + ' → ' + st.sigma[H.T[q]]); };
        c.pointer({ hover: hov, leave: () => { setHover(null); tip.hide(); }, down: (p) => { const q = nearest(scr, p, 22); if (q >= 0) { st.startQ = q; restart(); } }, up: () => { if (U.TOUCH) { setHover(null); tip.hide(); } } });
      }
      statePointer(cA, scrA, tipA); statePointer(cD, scrD, tipD);
      const matHover = (p) => { const g = matGeom(), j = Math.floor((p.x - g.x0) / g.c), i = Math.floor((p.y - g.y0) / g.c); if (i < 0 || j < 0 || i >= N || j >= N) { setHover(null); tipB.hide(); return; } const qi = st.sinv[i], qj = st.sinv[j]; setHover({ q: qi, q2: qj }); tipB.show(p.x, p.y, 'P(' + i + ' → ' + j + ') = ' + U.fmt(P0[qi * N + qj], 3)); };
      cB.pointer({ hover: matHover, down: matHover, move: matHover, leave: () => { setHover(null); tipB.hide(); }, up: () => { if (U.TOUCH) { setHover(null); tipB.hide(); } } });
      const eigHover = (p) => { const { R, cx, cy } = eigGeom(); let best = -1, bd = 144; for (let k = 0; k < N; k++) { const d = (cx + R * spec.re[k] - p.x) ** 2 + (cy - R * spec.im[k] - p.y) ** 2; if (d < bd) { bd = d; best = k; } } hoverEig = best; cC.redraw(); if (best < 0) { tipC.hide(); return; } const m = spec.mod[best]; tipC.show(p.x, p.y, '|λ| = ' + m.toFixed(4) + (m < 1 - 1e-9 ? ' · e-folds in ' + U.fmt(-1 / Math.log(m), 1) + ' steps' : ' · never decays')); };
      cC.pointer({ hover: eigHover, down: eigHover, move: eigHover, leave: () => { hoverEig = -1; cC.redraw(); tipC.hide(); }, up: () => { if (U.TOUCH) { hoverEig = -1; cC.redraw(); tipC.hide(); } } });

      // ------------------------------------------------------------ time
      // Opening move, once: arrive at s = 0, then let the noise come up so the geometry is seen to appear.  Any input cancels it.
      for (const ev of ['pointerdown', 'keydown', 'input', 'change', 'click', 'touchstart', 'wheel']) body.addEventListener(ev, () => { intro.on = false; }, { capture: true, passive: true });
      const PERIOD = 0.85;
      let frame = 0;
      restart(); recompute();
      U.loop((dt) => {
        frame++;
        if (intro.on) {
          intro.t += dt;
          if (intro.t > 2.2) { const u = Math.min(1, (intro.t - 2.2) / 3.5); const s = Math.round(50 * ease(u)) / 100; if (s !== st.s) { st.s = s; slS.set(s, true); dirty = true; } if (u >= 1) intro.on = false; }
        }
        if (dirty && (!intro.on || frame % 2 === 0)) recompute();
        if (st.playing) {
          if (st.hold > 0) { st.hold -= dt; if (st.hold <= 0) { restart(); recompute(); } }
          else { st.tau += dt / PERIOD; if (st.tau >= 1) { st.tau -= 1; commitStep(); if (shouldRestart()) { st.hold = 0.9; st.tau = 0; } } }
        }
        if (geo.flat && st.playing && !U.REDUCED) { jt += dt; targets(); }
        const k = U.REDUCED ? 1 : 1 - Math.exp(-dt * 7);
        let moving = 0;
        for (let i = 0; i < 2 * N; i++) { const a = tgtA[i] - posA[i], d = tgtD[i] - posD[i]; moving = Math.max(moving, Math.abs(a), Math.abs(d)); posA[i] += a * k; posD[i] += d * k; }
        if (moving > 0 && moving < 5e-4) { posA.set(tgtA); posD.set(tgtD); }
        // repaint only while something moves (playing, the opening sweep, a layout easing) or after a change
        if (st.playing || intro.on || moving > 0 || paint) { paint = false; cA.redraw(); cD.redraw(); cE.redraw(); }
      });
    },
  });

  // ------------------------------------------------------------------ self-tests
  const sortedDesc = (a) => Float64Array.from(a).sort().reverse();
  const maxDiff = (a, b) => { let m = 0; for (let i = 0; i < a.length; i++) m = Math.max(m, Math.abs(a[i] - b[i])); return m; };
  const build = (map, graph, s) => { const H = M.heat(map, graph, s); return { H, P: M.transfer(H.T, H.K) }; };
  const shuffle = (seed) => { const id = Array.from({ length: N }, (_, i) => i); GG.rng(seed).shuffle(id); return Int32Array.from(id); };

  U.addTest('koopman: spectra match the numpy reference (4 cases, sorted moduli)', (fx) => {
    const F = fx.koopman; if (!F) return { ok: false, detail: 'fixture missing' };
    let worst = 0; for (const c of F.cases) worst = Math.max(worst, maxDiff(M.spectrum(build(c.map, c.graph, c.s).P).sorted, c.moduli));
    return { ok: worst < 1e-8, detail: 'max |Δ| = ' + worst.toExponential(1) };
  });
  U.addTest('koopman: scrambler with ring noise, s = 1: all 60 non-trivial moduli = exp(−61/60) = 0.3618', () => {
    const sp = M.spectrum(build('scr', 'ring', 1).P), r = M.scrambleRadius(1); let worst = Math.abs(sp.sorted[0] - 1);
    for (let k = 1; k < N; k++) worst = Math.max(worst, Math.abs(sp.sorted[k] - r));
    return { ok: worst < 1e-9 && Math.abs(r - 0.3618) < 5e-5, detail: 'radius ' + r.toFixed(6) + ', max deviation ' + worst.toExponential(1) };
  });
  U.addTest('koopman: rotation with ring noise, s = 1: moduli = exp[−(1 − cos 2πk/61)], first mode 0.9947', () => {
    const sp = M.spectrum(build('rot', 'ring', 1).P), ref = sortedDesc(Float64Array.from({ length: N }, (_, k) => M.ringMult(k, 1))), d = maxDiff(sp.sorted, ref);
    return { ok: d < 1e-9 && Math.abs(sp.sorted[1] - 0.9947) < 5e-5, detail: 'first mode ' + sp.sorted[1].toFixed(6) + ', max |Δ| = ' + d.toExponential(1) };
  });
  U.addTest('koopman: scrambler with orbit noise is a noisy shift: moduli = {1} ∪ exp[−s(1 − cos 2πk/60)]', () => {
    const s = 0.7, sp = M.spectrum(build('scr', 'orbit', s).P), ref = [1]; for (let k = 0; k < 60; k++) ref.push(Math.exp(-s * (1 - Math.cos(2 * Math.PI * k / 60))));
    const d = maxDiff(sp.sorted, sortedDesc(ref)); return { ok: d < 1e-9, detail: 'max |Δ| = ' + d.toExponential(1) };
  });
  U.addTest('koopman: s = 0 is unitary (all |λ| = 1, zero product-rule gap), and |λ| → 1 as s → 0', () => {
    const b = build('scr', 'ring', 0), sp = M.spectrum(b.P), f = Float64Array.from({ length: N }, (_, q) => Math.cos(2 * Math.PI * q / N));
    const g = Math.max(...M.gap(b.P, f).gap.map(Math.abs)), d = Math.max(...sp.mod.map((m) => Math.abs(m - 1)));
    const small = 1 - M.spectrum(build('scr', 'ring', 1e-3).P).sorted[N - 1];
    return { ok: d < 1e-9 && g < 1e-12 && small < 1.1e-3, detail: 'max ||λ|−1| = ' + d.toExponential(1) + ', max gap = ' + g.toExponential(1) + '; at s = 0.001 the smallest modulus is 1 − ' + small.toExponential(2) };
  });
  U.addTest('koopman: PᵀP = K² and its principal square root returns K (relabelled states)', () => {
    const b = build('scr', 'ring', 0.8), sg = shuffle(5), P = M.relabel(b.P, sg), K = M.relabel(b.H.K, sg);
    const d1 = maxDiff(GG.matmul(GG.transpose(P, N), P, N), GG.matmul(K, K, N)), d2 = maxDiff(M.geometry(P).Krec, K);
    return { ok: d1 < 1e-12 && d2 < 1e-9, detail: '‖PᵀP − K²‖max = ' + d1.toExponential(1) + ', ‖√(PᵀP) − K‖max = ' + d2.toExponential(1) };
  });
  U.addTest('koopman: relabelling leaves the spectrum alone and the recovered layout is the ring', () => {
    const b = build('scr', 'ring', 0.05), sg = shuffle(9), P = M.relabel(b.P, sg);
    const d = maxDiff(M.spectrum(P).sorted, M.spectrum(b.P).sorted), X = M.gauge(M.geometry(P).X, sg[1], sg[2]);
    let worst = 0; for (let q = 0; q < N; q++) { const a = -Math.PI / 2 + 2 * Math.PI * (q - 1) / N; worst = Math.max(worst, Math.hypot(X[2 * sg[q]] - Math.cos(a), X[2 * sg[q] + 1] - Math.sin(a))); }
    return { ok: d < 1e-9 && worst < 1e-6, detail: 'spectrum Δ = ' + d.toExponential(1) + ', worst distance from the unit ring in natural order = ' + worst.toExponential(1) };
  });
  U.addTest('koopman: orbit noise lays the scrambler\'s states out in orbit order, with the fixed point set aside', () => {
    const b = build('scr', 'orbit', 0.3), g = M.geometry(b.P), X = M.gauge(g.X, 1, 2);
    let worst = 0, x = 1; for (let k = 0; k < 60; k++) { const a = -Math.PI / 2 + 2 * Math.PI * k / 60; worst = Math.max(worst, Math.hypot(X[2 * x] - Math.cos(a), X[2 * x + 1] - Math.sin(a))); x = (2 * x) % N; }
    return { ok: worst < 1e-6 && g.aside[0] === 1 && g.mult === 2, detail: 'worst distance from the orbit-ordered ring = ' + worst.toExponential(1) + ', eigenvalue-1 multiplicity ' + g.mult };
  });
  U.addTest('koopman: energy identity ‖f‖² − ‖Pf‖² = 2 Σ gap (P doubly stochastic)', () => {
    const b = build('scr', 'ring', 0.6), r = GG.rng(4), f = Float64Array.from({ length: N }, () => r.normal()), g = M.gap(b.P, f);
    let sum = 0; for (const v of g.gap) sum += v; const lhs = GG.dot(f, f) - GG.dot(g.Pf, g.Pf);
    return { ok: Math.abs(lhs - 2 * sum) < 1e-10 && Math.min(...g.gap) > -1e-14, detail: 'lhs − rhs = ' + (lhs - 2 * sum).toExponential(1) + ', min gap = ' + Math.min(...g.gap).toExponential(1) };
  });
})();
