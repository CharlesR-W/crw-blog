/* Stage 5 "gram": every graph is a Gram-matrix factory.
   One pipeline: points + graph -> a Gram matrix G -> eigenvectors of G -> points again.  Four choices of G:
     pca    G = -1/2 J D^2 J, D = straight-line distance                      (classical MDS = PCA)
     iso    G = -1/2 J D^2 J, D = shortest-path length in the graph            (Isomap)
     heat   G = H_t Pi^-1 H_t^T - 11^T = H_2t Pi^-1 - 11^T,  H_t = e^{t(P-I)}  (diffusion map)
     green  G = integral_0^inf (H_s Pi^-1 - 11^T) ds = (I-P)^+ Pi^-1           (commute-time embedding)
   The two distance Grams are centred with uniform point masses.  The two walk Grams are centred with the walk's own
   stationary masses pi, and their eigenvectors are taken with those masses, so the eigenvectors are exactly the walk's
   modes phi_k (P phi_k = lambda_k phi_k, sum_i pi_i phi_k(i)^2 = 1) and the eigenvalues are closed-form functions of
   lambda_k: e^{-2t(1-lambda_k)} for heat, 1/(1-lambda_k) for Green.  One eigendecomposition per shape serves every t. */

// ---------------------------------------------------------------------- numerics (pure; also used by the self-tests)
const GGGram = (() => {
  'use strict';

  // Modes of the reversible walk P = D^-1 W of a connected weighted graph.
  // Returns { n, deg, vol, pi, lam (descending, lam[0] = 1), phi (n*n, column k = phi_k, pi-orthonormal, phi_0 = 1) }.
  function walkModes(W, n) {
    const deg = GG.zeros(n); let vol = 0;
    for (let i = 0; i < n; i++) { let s = 0; for (let j = 0; j < n; j++) s += W[i * n + j]; deg[i] = s; vol += s; }
    const S = GG.zeros(n * n), rs = GG.zeros(n);
    for (let i = 0; i < n; i++) rs[i] = 1 / Math.sqrt(deg[i]);
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) S[i * n + j] = W[i * n + j] * rs[i] * rs[j];
    const E = GG.symEig(S, n), phi = GG.zeros(n * n), sv = Math.sqrt(vol), pi = GG.zeros(n);
    for (let i = 0; i < n; i++) pi[i] = deg[i] / vol;
    for (let k = 0; k < n; k++) {
      let sign = 1; if (k === 0) { let s = 0; for (let i = 0; i < n; i++) s += E.vecs[i * n]; sign = s < 0 ? -1 : 1; }
      for (let i = 0; i < n; i++) phi[i * n + k] = sign * sv * rs[i] * E.vecs[i * n + k];
    }
    return { n, deg, vol, pi, lam: E.vals, phi };
  }
  // Eigenvalue multipliers.  centred = true drops the constant mode (the "- 11^T").
  function heatMult(m, t, centred) { const f = GG.zeros(m.n); for (let k = 0; k < m.n; k++) f[k] = Math.exp(-2 * t * (1 - m.lam[k])); f[0] = centred ? 0 : 1; return f; }
  function greenMult(m) { const f = GG.zeros(m.n); for (let k = 1; k < m.n; k++) f[k] = 1 / (1 - m.lam[k]); return f; }
  // G = sum_k f_k phi_k phi_k^T, skipping modes with f_k below tol * max f (tol defaults to 0: exact).
  function modeGram(m, f, out, tol) {
    const n = m.n, G = out || GG.zeros(n * n); let fmax = 0; for (let k = 0; k < n; k++) fmax = Math.max(fmax, f[k]);
    const keep = []; for (let k = 0; k < n; k++) if (f[k] > (tol || 0) * fmax) keep.push(k);
    const K = keep.length, A = m.work || (m.work = new Float64Array(n * n)); // reused: no allocation per slider step
    for (let c = 0; c < K; c++) { const k = keep[c], s = Math.sqrt(f[k]); for (let i = 0; i < n; i++) A[i * K + c] = m.phi[i * n + k] * s; }
    for (let i = 0; i < n; i++) {
      const io = i * K;
      for (let j = i; j < n; j++) {
        const jo = j * K; let s0 = 0, s1 = 0, s2 = 0, s3 = 0, c = 0; // four accumulators: the hot loop of the t slider
        for (; c + 3 < K; c += 4) { s0 += A[io + c] * A[jo + c]; s1 += A[io + c + 1] * A[jo + c + 1]; s2 += A[io + c + 2] * A[jo + c + 2]; s3 += A[io + c + 3] * A[jo + c + 3]; }
        for (; c < K; c++) s0 += A[io + c] * A[jo + c];
        const s = s0 + s1 + s2 + s3; G[i * n + j] = s; G[j * n + i] = s;
      }
    }
    return G;
  }
  // Coordinates from the walk Gram: x_i^c = phi_{c+1}(i) sqrt(f_{c+1}), c = 0..dim-1.  (f is decreasing in k for both multipliers.)
  function modeCoords(m, f, dim) { const n = m.n, X = GG.zeros(n * dim); for (let c = 0; c < dim; c++) { const s = Math.sqrt(Math.max(f[c + 1], 0)); for (let i = 0; i < n; i++) X[i * dim + c] = m.phi[i * n + c + 1] * s; } return X; }
  // The heat operator itself, H_t = e^{t(P-I)} (row-stochastic): H_t[i][j] = sum_k e^{-t(1-lam_k)} phi_k(i) phi_k(j) pi_j.
  function heatOperator(m, t) {
    const n = m.n, f = GG.zeros(n); for (let k = 0; k < n; k++) f[k] = Math.exp(-t * (1 - m.lam[k]));
    const H = modeGram(m, f); for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) H[i * n + j] *= m.pi[j]; return H;
  }
  // Gram from a squared-distance matrix: uniform double centring, then the plain symmetric eigenproblem.
  function distGram(D2, n) { const G = GG.doubleCenter(D2, n), E = GG.symEig(G, n); return { G, vals: E.vals, vecs: E.vecs }; }
  function eigCoords(E, n, dim) { const X = GG.zeros(n * dim); for (let c = 0; c < dim; c++) { const s = Math.sqrt(Math.max(E.vals[c], 0)); for (let i = 0; i < n; i++) X[i * dim + c] = E.vecs[i * n + c] * s; } return X; }
  // Effective resistance from the pseudo-inverse of the combinatorial Laplacian D - W.
  function resistance(W, n) {
    const E = GG.symEig(GG.laplacianMatrix(W, n), n), top = E.vals[0];
    return GG.sqDistOfGram(GG.spectralFn(E, n, (v) => (v > 1e-10 * top ? 1 / v : 0)), n);
  }

  // Preset shapes: sample, sort the points along the intrinsic coordinate u, and connect points closer than cut*sigma
  // with Gaussian weights e^{-d^2 / 2 sigma^2}.
  const SHAPES = {
    spiral: { label: 'spiral', make: () => GG.shapes.spiral(180, 4), sigma: 0.07, cut: 2.5, planar: true },
    swiss: { label: 'swiss roll', make: () => GG.shapes.swissRoll(260, 5), sigma: 0.14, cut: 2.3 },
    dumbbell: { label: 'dumbbell', make: () => GG.shapes.dumbbell(200, 3), sigma: 0.07, cut: 2.2, planar: true },
    sphere: { label: 'sphere', make: () => GG.shapes.sphere(200), sigma: 0.2, cut: 2.2 },
    circle: { label: 'circle', make: () => GG.shapes.circle(120, 2), sigma: 0.07, cut: 2.2, planar: true },
  };
  function buildShape(name) {
    const def = SHAPES[name], s = def.make(), n = s.n;
    const order = Array.from({ length: n }, (_, i) => i).sort((a, b) => (s.u[a] - s.u[b]) || (a - b));
    const X = GG.zeros(n * 3), u = GG.zeros(n);
    order.forEach((src, i) => { u[i] = s.u[src]; for (let a = 0; a < 3; a++) X[3 * i + a] = s.X[3 * src + a]; });
    const g = GG.kernelGraph(X, n, 3, { sigma: def.sigma, cut: def.cut });
    return { name, def, n, X, u, g, edges: GG.edgeList(g), W: GG.affinityMatrix(g), connected: GG.components(g).count === 1 };
  }
  return { walkModes, heatMult, greenMult, modeGram, modeCoords, heatOperator, distGram, eigCoords, resistance, SHAPES, buildShape };
})();
if (typeof module !== 'undefined' && module.exports) module.exports = GGGram;

// ---------------------------------------------------------------------- the stage
if (typeof GGUI !== 'undefined') (() => {
  'use strict';
  const U = GGUI, C = U.COL, N = GGGram;

  const MODES = {
    pca: {
      main: 'straight-line distance', sub: 'PCA', lit: ['xd', 'dg', 'gx'], walk: false,
      formula: '<i>G</i> = −½ <i>J</i> [<i>d<sub>ij</sub></i>²] <i>J</i> &nbsp;with&nbsp; <i>d<sub>ij</sub></i> = straight-line distance between points <i>i</i> and <i>j</i>, squared entry by entry',
      pair: 'straight-line distance²', glow: 'the ringed point’s row of <i>G</i>, purple +, yellow −',
    },
    iso: {
      main: 'shortest-path distance', sub: 'Isomap', lit: ['xd', 'dw', 'dg', 'gx'], walk: false,
      formula: '<i>G</i> = −½ <i>J</i> [<i>d<sub>ij</sub></i>²] <i>J</i> &nbsp;with&nbsp; <i>d<sub>ij</sub></i> = shortest path along graph edges. Only a candidate Gram matrix: it has negative eigenvalues, so panel 3 approximates the path distances with the leading positive ones',
      pair: 'path length²', glow: 'the ringed point’s row of <i>G</i>, purple +, yellow −',
    },
    heat: {
      main: 'heat kernel at time <i>t</i>', sub: 'diffusion map', lit: ['wp', 'pg', 'gx'], walk: true,
      formula: '<i>G</i> = <i>H<sub>t</sub></i> Π<sup>−1</sup> <i>H<sub>t</sub></i><sup>T</sup> − 1 = <i>H</i><sub>2<i>t</i></sub> Π<sup>−1</sup> − 1 &nbsp;with&nbsp; <i>H<sub>t</sub></i> = e<sup><i>t</i>(<i>P</i>−<i>I</i>)</sup>, &nbsp;Π = diag π',
      pair: 'diffusion distance²', glow: 'purple where a walker from the ringed point is likelier than at stationarity at time 2<i>t</i>, yellow where less',
    },
    green: {
      main: 'Green’s function', sub: 'commute time', lit: ['wp', 'pg', 'gx'], walk: true,
      formula: '<i>G</i> = ∫<sub>0</sub><sup>∞</sup> (<i>H<sub>s</sub></i> Π<sup>−1</sup> − 1) d<i>s</i> = Π<sup>−½</sup> (<i>I</i> − <i>S</i>)<sup>+</sup> Π<sup>−½</sup> &nbsp;with&nbsp; <i>S</i> = Π<sup>½</sup> <i>P</i> Π<sup>−½</sup>: the heat kernel summed over all times',
      pair: 'commute time (steps)', glow: 'the walker’s excess over stationarity summed over all times, purple +, yellow −',
    },
  };
  const T_MIN = 0.3, S_ZERO = 0.004;
  const uRgb = (t) => { const a = [42, 93, 134], b = [86, 180, 233], c = [226, 244, 255]; t = Math.max(0, Math.min(1, t)); const p = t < 0.5 ? a : b, q = t < 0.5 ? b : c, s = t < 0.5 ? t * 2 : t * 2 - 2 + 1; return [p[0] + (q[0] - p[0]) * s, p[1] + (q[1] - p[1]) * s, p[2] + (q[2] - p[2]) * s]; };
  const GPOS = U.hexRgb(C.gram), GNEG = U.hexRgb(C.neg);
  const intFmt = (v) => (v >= 100 ? Math.round(v).toLocaleString('en-US') : v >= 10 ? v.toFixed(1) : v.toFixed(2));
  const pct = (v) => (v > 0.9995 ? '100%' : v >= 0.1 ? Math.round(v * 100) + '%' : (v * 100).toFixed(1) + '%');

  function build(body) {
    const st = { shape: 'spiral', mode: 'heat', s: 0.5, pin: null, hover: null, playing: !U.REDUCED, dir: 1 };
    const cache = {};
    let data = null, cur = null, disp = null, tween = null;

    // ---------------------------------------------------------------- layout
    const top = U.el('div', { class: 'toolbar gram-top' }); body.append(top);
    const modeSeg = U.seg({ label: 'Gram matrix made from', options: Object.keys(MODES).map((k) => [k, '<span class="gm-main">' + MODES[k].main + '</span><span class="gm-sub">' + MODES[k].sub + '</span>']), value: st.mode, onchange: (v) => { st.mode = v; stopPlay(); update('tween'); } });
    modeSeg.el.classList.add('gram-modes');
    const shapeSel = U.select({ label: 'shape', options: Object.keys(N.SHAPES).map((k) => [k, N.SHAPES[k].label]), value: st.shape, onchange: (v) => { stopPlay(); loadShape(v); } });
    top.append(modeSeg.el, shapeSel.el);
    const formula = U.el('div', { class: 'formula gram-formula' }); body.append(formula);

    const ctr = U.el('div', { class: 'gram-time' }); body.append(ctr);
    const playBtn = U.toggle({ text: '▶ sweep', value: st.playing, title: 'Sweep the diffusion time back and forth', onchange: (on) => { st.playing = on; playBtn.el.innerHTML = on ? '❚❚ sweep' : '▶ sweep'; if (on) anim.start(); } });
    playBtn.el.classList.add('gram-play'); playBtn.el.innerHTML = st.playing ? '❚❚ sweep' : '▶ sweep';
    const tSlider = U.slider({ label: 'diffusion time <i>t</i> (walk steps)', min: 0, max: 1, step: 0.001, value: st.s, fmt: (s) => fmtT(tOf(s)), oninput: (s) => { st.s = s; stopPlay(); update('direct'); } });
    tSlider.el.classList.add('gram-tslider');
    ctr.append(tSlider.el, playBtn.el);

    const views = U.el('div', { class: 'gram-views' }); body.append(views);
    const pShape = U.panel('<b>1</b> &nbsp;points and their graph', { hue: 'points', cls: 'gram-a-shape' });
    const pGram = U.panel('<b>2</b> &nbsp;Gram matrix <b><i>G</i></b>', { hue: 'gram', cls: 'gram-a-gram' });
    const pEmb = U.panel('<b>3</b> &nbsp;points again, from <b><i>G</i></b>', { hue: 'points', cls: 'gram-a-embed' });
    views.append(pShape.el, pGram.el, pEmb.el);
    const cShape = U.makeCanvas(pShape.body, { aspect: 1, drag: true }), cEmb = U.makeCanvas(pEmb.body, { aspect: 1, drag: true });
    const cMat = U.makeCanvas(pGram.body, { aspect: 1 });
    const specHead = U.el('div', { class: 'gram-spechead', html: 'eigenvalues of <b><i>G</i></b>, largest first' }); pGram.body.append(specHead);
    const cSpec = U.makeCanvas(pGram.body, { height: 112, cls: 'gram-spec' });
    pShape.el.classList.add('gram-pshape'); pEmb.el.classList.add('gram-pemb'); pGram.el.classList.add('gram-pgram'); // captions get reserved heights in the css
    const tipShape = U.tooltip(pShape.body), tipEmb = U.tooltip(pEmb.body), tipMat = U.tooltip(pGram.body);
    const chips = U.el('div', { class: 'chips gram-chips' }); body.append(chips);
    const chipTop = U.chip('top 2 · top 3 eigenvalues hold', { hue: 'gram' }), chipNeg = U.chip('negative eigenvalues', { hue: 'bad' });
    const chipFact = U.el('span', { class: 'chip gram-fact' });
    chips.append(chipTop.el, chipNeg.el, chipFact);

    const sec = body.closest('section'), mapWrap = sec && sec.querySelector('.gg-map-wrap');
    function relight(lit) { if (!mapWrap) return; const tmp = U.el('div'); mapWrap.innerHTML = U.mapDiagram(tmp, lit).innerHTML; }

    // ---------------------------------------------------------------- state -> numbers
    function tauOf() { return 1 / (1 - data.modes.lam[1]); }
    function tOf(s) { if (!data || s < S_ZERO) return 0; const tmax = 4 * tauOf(); return T_MIN * Math.pow(tmax / T_MIN, (s - S_ZERO) / (1 - S_ZERO)); }
    function fmtT(t) { return t === 0 ? '0' : t < 10 ? t.toPrecision(2) : Math.round(t).toLocaleString('en-US'); }

    function loadShape(name) {
      st.shape = name;
      if (!cache[name]) { const d = N.buildShape(name); d.modes = N.walkModes(d.W, d.n); cache[name] = d; }
      data = cache[name]; st.pin = Math.round(data.n * 0.3); st.hover = null; disp = null; tween = null;
      view.yaw = data.def.planar ? 0 : 0.55; view.pitch = data.def.planar ? -Math.PI / 2 : -1.0;
      tSlider.set(st.s, true);
      update('direct');
    }
    function distData(mode) {
      if (data[mode]) return data[mode];
      const n = data.n; let D2;
      if (mode === 'pca') D2 = GG.pairwiseSqDist(data.X, n, 3);
      else { D2 = GG.allPairs(data.g, true); for (let i = 0; i < n * n; i++) D2[i] *= D2[i]; }
      const r = N.distGram(D2, n); r.coords = N.eigCoords(r, n, 3);
      return (data[mode] = r);
    }
    // Everything the panels show, for the current mode and t.
    function compute() {
      const n = data.n, mode = st.mode, M = MODES[mode];
      const c = cur && cur.n === n ? cur : { n, G: GG.zeros(n * n) };
      if (M.walk) {
        const f = mode === 'heat' ? N.heatMult(data.modes, tOf(st.s), true) : N.greenMult(data.modes);
        N.modeGram(data.modes, f, c.G, 1e-6); c.vals = f.subarray(1); c.raw = N.modeCoords(data.modes, f, 3);
      } else { const r = distData(mode); c.G.set(r.G); c.vals = r.vals; c.raw = r.coords; }
      let gmax = 0; for (let i = 0; i < n * n; i++) { const a = Math.abs(c.G[i]); if (a > gmax) gmax = a; } c.gmax = gmax || 1;
      let pos = 0, neg = 0, nneg = 0; const v = c.vals, vmax = Math.max(Math.abs(v[0]), Math.abs(v[v.length - 1])) || 1;
      for (let k = 0; k < v.length; k++) { if (v[k] > 0) pos += v[k]; else if (v[k] < -1e-9 * vmax) { neg -= v[k]; nneg++; } }
      c.pos = pos; c.negShare = neg / (pos + neg || 1); c.nneg = nneg; c.vmax = vmax;
      c.top2 = (Math.max(v[0], 0) + Math.max(v[1], 0)) / (pos || 1); c.top3 = c.top2 + Math.max(v[2], 0) / (pos || 1);
      cur = c;
    }
    // Displayed embedding: centred, scaled to unit radius, rotated onto whatever is on screen so it deforms instead of flipping.
    function retarget(how) {
      const n = data.n, X = Float64Array.from(cur.raw), mean = [0, 0, 0];
      for (let i = 0; i < n; i++) for (let a = 0; a < 3; a++) mean[a] += X[3 * i + a] / n;
      let r2 = 0; for (let i = 0; i < n; i++) { let s = 0; for (let a = 0; a < 3; a++) { X[3 * i + a] -= mean[a]; s += X[3 * i + a] * X[3 * i + a]; } if (s > r2) r2 = s; }
      const sc = r2 > 0 ? 1 / Math.sqrt(r2) : 1; for (let i = 0; i < 3 * n; i++) X[i] *= sc;
      const ref = disp || shapeUnit();
      let Y = GG.procrustes(X, ref, n, 3, { keepCentre: true });
      // On a change of recipe or shape: if that orientation hides the two leading axes from the current viewpoint, lay
      // axis 1 across the screen and axis 2 up it instead (signs chosen to match what was showing).  PCA keeps panel 1's pose.
      if ((how === 'tween' || !disp) && st.mode !== 'pca') {
        const cy = Math.cos(view.yaw), sy = Math.sin(view.yaw), cp = Math.cos(view.pitch), sp = Math.sin(view.pitch);
        const B = [[cy, sy, 0], [sp * sy, -sp * cy, cp], [cp * sy, -cp * cy, -sp]]; // screen right, screen up, towards the viewer
        let seen = 0, tot = 0, best = 0; const dot = [0, 0, 0];
        for (let i = 0; i < n; i++) {
          const x = X[3 * i], y = X[3 * i + 1], z = X[3 * i + 2]; best += x * x + y * y; tot += x * x + y * y + z * z;
          for (let c = 0; c < 3; c++) { const a = Y[3 * i] * B[c][0] + Y[3 * i + 1] * B[c][1] + Y[3 * i + 2] * B[c][2], r = ref[3 * i] * B[c][0] + ref[3 * i + 1] * B[c][1] + ref[3 * i + 2] * B[c][2]; if (c < 2) seen += a * a; dot[c] += X[3 * i + c] * r; }
        }
        if (seen < 0.93 * best) {
          Y = new Float64Array(3 * n);
          for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) { const v = X[3 * i + c] * (dot[c] < 0 ? -1 : 1); for (let a = 0; a < 3; a++) Y[3 * i + a] += v * B[c][a]; }
        }
      }
      if (how === 'tween' && disp && !U.REDUCED) { tween = { from: Float64Array.from(disp), to: Y, p: 0 }; anim.start(); }
      else { disp = Y; tween = null; }
    }
    function shapeUnit() { // the shape itself, centred and scaled the same way (reference for the first alignment)
      const n = data.n, X = Float64Array.from(data.X), mean = [0, 0, 0];
      for (let i = 0; i < n; i++) for (let a = 0; a < 3; a++) mean[a] += X[3 * i + a] / n;
      let r2 = 0; for (let i = 0; i < n; i++) { let s = 0; for (let a = 0; a < 3; a++) { X[3 * i + a] -= mean[a]; s += X[3 * i + a] * X[3 * i + a]; } if (s > r2) r2 = s; }
      const sc = 1 / Math.sqrt(r2); for (let i = 0; i < 3 * n; i++) X[i] *= sc; return X;
    }

    // ---------------------------------------------------------------- painting
    const view = U.view3d({ yaw: 0, pitch: -Math.PI / 2 });
    const comp = (v) => { const a = Math.sqrt(Math.min(1, Math.abs(v) / cur.gmax)); return v < 0 ? -a : a; }; // signed square root, scaled to the largest entry
    const off = document.createElement('canvas'); let offN = 0, img = null;
    const LUT = new Uint8ClampedArray(3 * 513); // the diverging ramp, tabulated once (513 steps over [-1, 1])
    for (let q = 0; q <= 512; q++) { const rgb = U.divRgb((q - 256) / 256); LUT[3 * q] = rgb[0]; LUT[3 * q + 1] = rgb[1]; LUT[3 * q + 2] = rgb[2]; }
    function paintMatrixImage() {
      const n = data.n; if (offN !== n) { off.width = off.height = n; offN = n; img = off.getContext('2d').createImageData(n, n); }
      const d = img.data, G = cur.G;
      for (let q = 0; q < n * n; q++) { const o = 3 * Math.round(256 + 256 * comp(G[q])); d[4 * q] = LUT[o]; d[4 * q + 1] = LUT[o + 1]; d[4 * q + 2] = LUT[o + 2]; d[4 * q + 3] = 255; }
      off.getContext('2d').putImageData(img, 0, 0);
    }
    const MPAD = 9;
    const activeRow = () => (st.hover ? st.hover.i : st.pin);
    cMat.draw((ctx, w, h) => {
      if (!cur) return; const n = data.n, s = (w - 2 * MPAD) / n;
      ctx.imageSmoothingEnabled = false; ctx.drawImage(off, MPAD, MPAD, w - 2 * MPAD, h - 2 * MPAD);
      const i = activeRow(), j = st.hover && st.hover.j !== undefined ? st.hover.j : null;
      const tick = (pos, horiz) => { // small markers outside the image, so no data is covered
        const c0 = MPAD + (pos + 0.5) * s; ctx.fillStyle = '#fff'; ctx.beginPath();
        if (horiz) { ctx.moveTo(1, c0 - 4); ctx.lineTo(MPAD - 1, c0); ctx.lineTo(1, c0 + 4); ctx.moveTo(w - 1, c0 - 4); ctx.lineTo(w - MPAD + 1, c0); ctx.lineTo(w - 1, c0 + 4); }
        else { ctx.moveTo(c0 - 4, 1); ctx.lineTo(c0, MPAD - 1); ctx.lineTo(c0 + 4, 1); ctx.moveTo(c0 - 4, h - 1); ctx.lineTo(c0, h - MPAD + 1); ctx.lineTo(c0 + 4, h - 1); }
        ctx.fill();
      };
      if (i !== null) { tick(i, true); ctx.strokeStyle = 'rgba(255,255,255,.28)'; ctx.lineWidth = 1; const y = Math.round(MPAD + i * s) - 0.5, hh = Math.max(2, Math.ceil(s) + 1); ctx.strokeRect(MPAD - 0.5, y, w - 2 * MPAD + 1, hh); }
      if (j !== null) { tick(j, false); ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.5; const cs = Math.max(5, s + 3); ctx.strokeRect(MPAD + (j + 0.5) * s - cs / 2, MPAD + (i + 0.5) * s - cs / 2, cs, cs); }
    });

    const PADB = 24; // strip under both point clouds: legend (panel 1), spectrum share (panel 3)
    function drawPoints(ctx, w, h, P, opts) {
      const n = data.n; view.fit(w, h - PADB, 1.12);
      const pr = new Float64Array(n * 3); let dmin = Infinity, dmax = -Infinity;
      for (let i = 0; i < n; i++) { const q = view.project(P[3 * i], P[3 * i + 1], P[3 * i + 2]); pr[3 * i] = q[0]; pr[3 * i + 1] = q[1]; pr[3 * i + 2] = q[2]; if (q[2] < dmin) dmin = q[2]; if (q[2] > dmax) dmax = q[2]; }
      opts.store.pr = pr;
      const dr = dmax - dmin > 1e-6 ? dmax - dmin : 0, near = (i) => (dr ? (pr[3 * i + 2] - dmin) / dr : 1);
      const rad = Math.max(1.7, Math.min(3.2, w / (opts.edges ? 112 : 96))), row = activeRow();
      if (opts.edges) {
        const buckets = [[], [], []]; for (const e of data.edges) buckets[e[2] > 0.6 ? 2 : e[2] > 0.25 ? 1 : 0].push(e);
        buckets.forEach((b, lv) => { ctx.strokeStyle = U.rgba(C.kernel, [0.16, 0.3, 0.5][lv]); ctx.lineWidth = [0.7, 0.9, 1.1][lv]; ctx.beginPath(); for (const e of b) { ctx.moveTo(pr[3 * e[0]], pr[3 * e[0] + 1]); ctx.lineTo(pr[3 * e[1]], pr[3 * e[1] + 1]); } ctx.stroke(); });
      }
      if (opts.glow && row !== null) {
        const G = cur.G, gr = rad * 2.9;
        for (let j = 0; j < n; j++) { const a = comp(G[row * n + j]); if (Math.abs(a) < 0.04) continue; const c = a > 0 ? GPOS : GNEG; ctx.fillStyle = 'rgba(' + c[0] + ',' + c[1] + ',' + c[2] + ',' + (0.26 * Math.abs(a)).toFixed(3) + ')'; ctx.beginPath(); ctx.arc(pr[3 * j], pr[3 * j + 1], gr, 0, 6.2832); ctx.fill(); }
      }
      const order = Array.from({ length: n }, (_, i) => i); if (dr) order.sort((a, b) => pr[3 * a + 2] - pr[3 * b + 2]);
      for (const i of order) { const c = uRgb(data.u[i]), k = 0.5 + 0.5 * near(i); ctx.fillStyle = 'rgb(' + Math.round(c[0] * k) + ',' + Math.round(c[1] * k) + ',' + Math.round(c[2] * k) + ')'; ctx.beginPath(); ctx.arc(pr[3 * i], pr[3 * i + 1], rad * (dr ? 0.8 + 0.3 * near(i) : 1), 0, 6.2832); ctx.fill(); }
      const j = st.hover && st.hover.j !== undefined ? st.hover.j : null;
      if (row !== null && j !== null && j !== row) { ctx.strokeStyle = 'rgba(255,255,255,.75)'; ctx.lineWidth = 1.2; ctx.setLineDash([4, 3]); ctx.beginPath(); ctx.moveTo(pr[3 * row], pr[3 * row + 1]); ctx.lineTo(pr[3 * j], pr[3 * j + 1]); ctx.stroke(); ctx.setLineDash([]); }
      const ring = (i, r) => { ctx.lineWidth = 3.4; ctx.strokeStyle = 'rgba(8,11,16,.9)'; ctx.beginPath(); ctx.arc(pr[3 * i], pr[3 * i + 1], r, 0, 6.2832); ctx.stroke(); ctx.lineWidth = 1.6; ctx.strokeStyle = '#fff'; ctx.stroke(); };
      if (row !== null) ring(row, rad + 3.5);
      if (j !== null && j !== row) ring(j, rad + 2.2);
    }
    const prShape = {}, prEmb = {};
    cShape.draw((ctx, w, h) => {
      if (!cur) return; drawPoints(ctx, w, h, shapeRef(), { edges: true, glow: true, store: prShape });
      const y = h - 10, sz = w < 230 ? 10 : 11; let x = 10; // legend
      ctx.strokeStyle = C.kernel; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + 14, y); ctx.stroke(); x += 19;
      U.label(ctx, 'edge', x, y + 3.5, { size: sz }); x += ctx.measureText('edge').width + 12;
      U.dot(ctx, x + 4, y, 4.5, U.rgba(C.gram, 0.85)); U.dot(ctx, x + 15, y, 4.5, U.rgba(C.neg, 0.85)); x += 24;
      U.label(ctx, w < 215 ? '+ / − in row' : '+ / − in the ringed row of G', x, y + 3.5, { size: sz });
    });
    let shapeRefCache = null, shapeRefFor = null;
    function shapeRef() { if (shapeRefFor !== data) { shapeRefCache = shapeUnit(); shapeRefFor = data; } return shapeRefCache; }
    cEmb.draw((ctx, w, h) => {
      if (!cur || !disp) return;
      drawPoints(ctx, w, h, disp, { store: prEmb });
      // how much of G these three axes carry (tick: the first two)
      const bw = w - 20, y = h - 9, f3 = Math.min(1, cur.top3), f2 = Math.min(1, cur.top2);
      ctx.fillStyle = 'rgba(255,255,255,.1)'; ctx.fillRect(10, y, bw, 4); ctx.fillStyle = C.gram; ctx.fillRect(10, y, bw * f3, 4);
      ctx.fillStyle = '#0b0f15'; ctx.fillRect(10 + bw * f2 - 0.75, y - 1, 1.5, 6);
      U.label(ctx, '3 axes hold ' + pct(cur.top3) + (w < 215 ? '' : ' of the ' + (cur.nneg ? 'positive ' : '') + 'spectrum'), 10, y - 6, { size: w < 230 ? 10 : 11, color: C.muted });
    });

    // spectrum: the largest eigenvalues as bars, plus the most negative ones (red) after a gap
    const NPOS = 24, NNEG = 6; let specGeom = null;
    cSpec.draw((ctx, w, h) => {
      if (!cur) return; const v = cur.vals, m = v.length, base = Math.round(h * 0.68), topY = 16, negH = h - base - 6;
      const npos = Math.min(NPOS, m), negs = []; for (let k = m - 1; k >= 0 && negs.length < NNEG; k--) if (v[k] < -1e-9 * cur.vmax) negs.unshift(k);
      const slots = npos + (negs.length ? negs.length + 1.5 : 0), bwid = (w - 16) / slots, x0 = 8, scale = (base - topY) / (Math.max(v[0], 0) || cur.vmax);
      const bars = [];
      for (let k = 0; k < npos; k++) { const val = v[k]; if (val < -1e-9 * cur.vmax && negs.includes(k)) continue; bars.push({ k, x: x0 + k * bwid, val }); }
      negs.forEach((k, q) => { if (k >= npos) bars.push({ k, x: x0 + (npos + 1.5 + q) * bwid, val: v[k] }); });
      ctx.strokeStyle = 'rgba(255,255,255,.22)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(x0, base + 0.5); ctx.lineTo(w - 8, base + 0.5); ctx.stroke();
      const hov = st.hover && st.hover.bar !== undefined ? st.hover.bar : -1;
      for (const b of bars) {
        const bh = b.val >= 0 ? Math.max(b.val > 0 ? 1 : 0, b.val * scale) : Math.min(negH, Math.max(1.5, -b.val * scale));
        ctx.fillStyle = b.val < 0 ? C.bad : (b.k < 3 ? C.gram : U.rgba(C.gram, 0.5)); if (b.k === hov) ctx.fillStyle = b.val < 0 ? '#ffb0a6' : '#f0c4dc';
        const gw = Math.max(1, bwid - 2);
        if (b.val >= 0) { ctx.beginPath(); ctx.roundRect(b.x + 1, base - bh, gw, bh, [Math.min(3, gw / 2), Math.min(3, gw / 2), 0, 0]); ctx.fill(); } else { ctx.beginPath(); ctx.roundRect(b.x + 1, base + 1, gw, bh, [0, 0, Math.min(3, gw / 2), Math.min(3, gw / 2)]); ctx.fill(); }
        b.bh = bh;
      }
      // the three eigenvalues that become coordinates
      ctx.strokeStyle = C.points; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(x0 + 1, base + 5.5); ctx.lineTo(x0 + 3 * bwid - 1, base + 5.5); ctx.stroke();
      U.label(ctx, 'axes of panel 3', x0 + 1, base + 18, { size: 10, color: C.points });
      if (negs.length && negs[0] >= npos) U.label(ctx, '⋯', x0 + (npos + 0.75) * bwid, base - 3, { size: 12, align: 'center', color: C.faint });
      U.label(ctx, 'λ₁ = ' + U.fmt(v[0], v[0] >= 100 ? 0 : 3), x0 + 3 * bwid + 6, topY - 4, { size: 10.5, color: C.muted });
      U.label(ctx, (negs.length ? 'red: negative' : npos + ' largest of ' + m), w - 8, topY - 4, { size: 10.5, align: 'right', color: negs.length ? C.bad : C.faint });
      specGeom = { bars, bwid, base };
    });

    function setChips() {
      chipTop.set(pct(cur.top2) + ' · ' + pct(cur.top3));
      chipNeg.set(cur.nneg ? cur.nneg + ' of ' + cur.vals.length + ' (' + (cur.negShare < 0.001 ? 'under 0.1%' : pct(cur.negShare)) + ' of Σ|λ|)' : 'none'); chipNeg.dim(!cur.nneg);
      const m = data.modes, n = data.n; let html;
      if (st.mode === 'heat') html = 'slowest mode relaxes in 1/(1−λ₁) = <b>' + intFmt(tauOf()) + '</b> steps';
      else if (st.mode === 'green') html = 'Σ eigenvalues = Kemeny’s constant: mean steps to reach a π-random target = <b>' + intFmt(cur.pos) + '</b>';
      else if (st.mode === 'pca') { let rank = 0; for (const x of cur.vals) if (x > 1e-9 * cur.vmax) rank++; html = 'rank of <i>G</i> = <b>' + rank + '</b> (the dimension the samples span)'; }
      else { const D = data.iso, E = data.pca || null; let worst = data.detour || 0; if (E && !worst) { const De = E.G, Dg = D.G; for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) { const de = De[i * n + i] + De[j * n + j] - 2 * De[i * n + j], dg = Dg[i * n + i] + Dg[j * n + j] - 2 * Dg[i * n + j]; if (de > 1e-9 && dg / de > worst) worst = dg / de; } data.detour = worst; } html = worst ? 'longest detour: path / straight line = <b>' + Math.sqrt(worst).toFixed(worst < 100 ? 2 : 1) + '×</b>' : 'paths follow the graph, not the ambient space'; }
      chipFact.innerHTML = html; void m;
    }

    let lastMode = null;
    function update(how) {
      if (st.mode === 'iso') distData('pca'); // for the detour chip
      compute(); retarget(how); paintMatrixImage(); setChips();
      if (lastMode !== st.mode) {
        lastMode = st.mode; const M = MODES[st.mode];
        formula.innerHTML = M.formula; relight(M.lit);
        const heat = st.mode === 'heat'; tSlider.input.disabled = !heat; tSlider.el.classList.toggle('off', !heat); playBtn.el.disabled = !heat;
        pGram.setCap('Rows and columns ordered along the shape. Purple +, yellow −; colour ∝ signed √|<i>G<sub>ij</sub></i>|, scaled to the largest entry.' + (M.walk ? ' Eigenvalues: <i>G</i>Πφ = λφ, weighted by the walk’s stationary masses π.' : st.mode === 'iso' ? ' Red eigenvalues are negative: not a true Gram matrix.' : ''));
        specHead.innerHTML = 'eigenvalues of <b><i>G</i>' + (M.walk ? 'Π' : '') + '</b>, largest first';
        pShape.setCap('Samples joined to near neighbours with Gaussian weights. Glow: ' + M.glow + '. Click a point to ring it.');
        pEmb.setCap('Coordinates: the top three eigenvectors of <i>G</i>' + (M.walk ? 'Π (the walk’s modes)' : '') + ', each times √eigenvalue, rescaled to fit. Colours as in panel 1. Drag to turn both views.');
      }
      redrawAll();
    }
    function redrawAll() { cShape.redraw(); cMat.redraw(); cEmb.redraw(); cSpec.redraw(); }

    // ---------------------------------------------------------------- animation: t sweep and morphs between Gram matrices
    function stopPlay() { if (st.playing) playBtn.set(false); }
    const anim = U.loop((dt) => {
      let busy = false;
      if (tween) { tween.p = Math.min(1, tween.p + dt / 0.7); const e = tween.p * tween.p * (3 - 2 * tween.p), a = tween.from, b = tween.to; if (!disp || disp.length !== a.length) disp = new Float64Array(a.length); for (let i = 0; i < a.length; i++) disp[i] = a[i] + (b[i] - a[i]) * e; if (tween.p >= 1) { disp = tween.to; tween = null; } else busy = true; cEmb.redraw(); }
      if (st.playing && st.mode === 'heat' && !tween) {
        st.s += st.dir * dt / 13; if (st.s >= 1) { st.s = 1; st.dir = -1; } else if (st.s <= 0.02) { st.s = 0.02; st.dir = 1; }
        tSlider.set(st.s, true); compute(); retarget('direct'); paintMatrixImage(); setChips(); redrawAll(); busy = true;
      } else if (st.playing && st.mode === 'heat') busy = true;
      if (!busy) anim.stop();
    });
    body.addEventListener('pointerdown', (ev) => { if (!(ev.target.closest && ev.target.closest('.gram-play'))) stopPlay(); }, true);

    // ---------------------------------------------------------------- pointer: hover / click a point, orbit, matrix cells, bars
    function nearest(store, p) { const pr = store.pr; if (!pr) return null; let best = null, bd = (U.TOUCH ? 26 : 15) ** 2; for (let i = 0; i < data.n; i++) { const d = (pr[3 * i] - p.x) ** 2 + (pr[3 * i + 1] - p.y) ** 2; if (d < bd) { bd = d; best = i; } } return best; }
    function wirePoints(c, store, tip) {
      let down = null;
      c.pointer({
        hover: (p) => { const i = nearest(store, p); const was = st.hover ? st.hover.i : null; if (i === null) { if (st.hover) { st.hover = null; redrawAll(); } tip.hide(); return; } if (i !== was || (st.hover && st.hover.j !== undefined)) { st.hover = { i }; redrawAll(); } tip.show(p.x, p.y, 'point ' + (i + 1) + ' · <i>G<sub>ii</sub></i> = ' + U.fmt(cur.G[i * data.n + i], 3)); },
        leave: () => { tip.hide(); if (st.hover) { st.hover = null; redrawAll(); } },
        down: (p) => { down = p; tip.hide(); },
        up: (p) => { if (down && (p.x - down.x) ** 2 + (p.y - down.y) ** 2 < 25) { const i = nearest(store, p); if (i !== null) { st.pin = i; st.hover = null; redrawAll(); } } down = null; },
      });
      view.orbit(c, redrawAll);
    }
    wirePoints(cShape, prShape, tipShape); wirePoints(cEmb, prEmb, tipEmb);
    const cellAt = (p) => { const n = data.n, s = (cMat.w - 2 * MPAD) / n, j = Math.floor((p.x - MPAD) / s), i = Math.floor((p.y - MPAD) / s); return i >= 0 && j >= 0 && i < n && j < n ? [i, j] : null; };
    function cellTip(p) {
      const cell = cellAt(p); if (!cell) { tipMat.hide(); if (st.hover) { st.hover = null; redrawAll(); } return; }
      const [i, j] = cell, n = data.n, G = cur.G, d2 = G[i * n + i] + G[j * n + j] - 2 * G[i * n + j];
      if (!st.hover || st.hover.i !== i || st.hover.j !== j) { st.hover = { i, j }; redrawAll(); }
      let extra = '';
      if (i !== j) { extra = '<br>' + MODES[st.mode].pair + ' = <i>G<sub>ii</sub></i> + <i>G<sub>jj</sub></i> − 2<i>G<sub>ij</sub></i> = <b>' + (st.mode === 'green' ? intFmt(d2) : U.fmt(d2, 3)) + '</b>'; if (st.mode === 'green') extra += '<br>= vol × resistance = ' + intFmt(data.modes.vol) + ' × ' + U.fmt(d2 / data.modes.vol, 3); }
      tipMat.show(p.x, p.y, '<i>G</i><sub>' + (i + 1) + ',' + (j + 1) + '</sub> = <b>' + U.fmt(G[i * n + j], 3) + '</b>' + extra);
    }
    cMat.pointer({ hover: cellTip, down: cellTip, move: cellTip, leave: () => { tipMat.hide(); if (st.hover) { st.hover = null; redrawAll(); } } });
    cMat.cv.style.touchAction = 'pan-y'; cMat.cv.style.cursor = 'crosshair';
    const tipSpec = U.tooltip(pGram.body);
    function barTip(p) {
      if (!specGeom) return; let hit = null; for (const b of specGeom.bars) if (p.x >= b.x && p.x < b.x + specGeom.bwid) hit = b;
      const was = st.hover && st.hover.bar !== undefined ? st.hover.bar : -1;
      if (!hit) { tipSpec.hide(); if (was >= 0) { st.hover = null; cSpec.redraw(); } return; }
      if (hit.k !== was) { st.hover = { i: st.pin, bar: hit.k }; cSpec.redraw(); }
      const M = MODES[st.mode]; let txt = 'λ<sub>' + (hit.k + 1) + '</sub> = <b>' + U.fmt(hit.val, 3) + '</b>';
      if (M.walk) { const lam = data.modes.lam[hit.k + 1]; txt += ' (of <i>G</i>Π)<br>walk mode with eigenvalue ' + lam.toFixed(4) + ' → ' + (st.mode === 'heat' ? 'e<sup>−2t(1−' + lam.toFixed(4) + ')</sup>' : '1/(1−' + lam.toFixed(4) + ')'); }
      else if (hit.val < 0) txt += '<br>negative: no points in Euclidean space have this Gram matrix';
      else txt += '<br>' + pct(hit.val / cur.pos) + ' of the positive spectrum';
      tipSpec.show(p.x, cSpec.cv.offsetTop + p.y, txt);
    }
    cSpec.pointer({ hover: barTip, down: barTip, move: barTip, leave: () => { tipSpec.hide(); if (st.hover && st.hover.bar !== undefined) { st.hover = null; cSpec.redraw(); } } });

    loadShape(st.shape);
  }

  GGUI.register({
    id: 'gram', num: 5, eyebrow: 'graph → Gram matrix → points', title: 'Every graph is a Gram-matrix factory',
    lede: 'A Gram matrix is enough to place points: take its eigenvectors. A graph can manufacture candidates for that matrix in several ways, and each way is a method with a name. Only the middle panel’s recipe changes.',
    tryHtml: 'switch between the four recipes and watch panel 3 morph. Then choose <b>heat kernel</b> and drag <b><i>t</i></b>: the glow in panel 1 is purple where a walker from the ringed point is likelier than at stationarity at time 2<i>t</i>, yellow where less likely, and <i>t</i> sets how coarse a shape the eigenvectors see.',
    lit: ['wp', 'pg', 'gx'],
    build,
    foot: 'Each recipe gives a symmetric matrix <i>G</i> with <i>d</i>²<sub><i>ij</i></sub> = <i>G<sub>ii</sub></i> + <i>G<sub>jj</sub></i> − 2<i>G<sub>ij</sub></i>, and the same step turns it into coordinates. Three are true Gram matrices (inner products, no negative eigenvalues); the shortest-path one is not, and its picture keeps only leading positive modes. The two distance recipes centre with equal point masses. The two walk recipes use the walk’s stationary masses π: their spectrum is that of <i>G</i>Π, with eigenvectors the walk’s own modes φ<sub><i>k</i></sub> (Σ<sub><i>i</i></sub> π<sub><i>i</i></sub> φ<sub><i>k</i></sub>(<i>i</i>)² = 1) and eigenvalues e<sup>−2<i>t</i>(1−λ<sub><i>k</i></sub>)</sup> (heat) or 1/(1−λ<sub><i>k</i></sub>) (Green). Commute time = vol × effective resistance, with resistance from (<i>D</i>−<i>W</i>)<sup>+</sup>.',
  });

  // ---------------------------------------------------------------------- self-tests
  const maxDiff = (A, B) => { let m = 0; for (let i = 0; i < A.length; i++) m = Math.max(m, Math.abs(A[i] - B[i])); return m; };
  const flat = (rows) => Float64Array.from(rows.flat());
  GGUI.addTest('gram: path with conductances (1, 2): resistance 1.5, commute time 9, two ways', () => {
    const W = Float64Array.from([0, 1, 0, 1, 0, 2, 0, 2, 0]), R = N.resistance(W, 3), m = N.walkModes(W, 3), C2 = GG.sqDistOfGram(N.modeGram(m, N.greenMult(m)), 3);
    const e = Math.max(Math.abs(R[2] - 1.5), Math.abs(m.vol * R[2] - 9), Math.abs(C2[2] - 9));
    return { ok: e < 1e-10, detail: 'R = ' + R[2].toFixed(12) + ', vol·R = ' + (m.vol * R[2]).toFixed(10) + ', from the Green Gram = ' + C2[2].toFixed(10) };
  });
  GGUI.addTest('gram: Green Gram of that path has G₀₀ = 4.5 (group inverse), not the Moore–Penrose (I−P)⁺Π⁻¹ value 4', (fx) => {
    const W = Float64Array.from([0, 1, 0, 1, 0, 2, 0, 2, 0]), m = N.walkModes(W, 3), G = N.modeGram(m, N.greenMult(m)), e = maxDiff(G, flat(fx.gram.path_green)), mp = fx.gram.path_green_moore_penrose_00;
    return { ok: e < 1e-12 && Math.abs(G[0] - 4.5) < 1e-12 && Math.abs(mp - 4) < 1e-12, detail: 'G₀₀ = ' + G[0].toFixed(12) + ', vs fundamental-matrix reference ' + e.toExponential(1) + '; Moore–Penrose would give ' + mp.toFixed(6) };
  });
  GGUI.addTest('gram: the walk Grams solve G Π φ_k = f_k φ_k with Σ π φ_k² = 1 (the plotted spectrum is that of GΠ)', (fx) => {
    const f = fx.gram, n = f.n, m = N.walkModes(flat(f.W), n); let worst = 0, norm = 0;
    for (const mult of [N.heatMult(m, f.t, true), N.greenMult(m)]) {
      const G = N.modeGram(m, mult);
      for (let k = 1; k < n; k++) { let s2 = 0; for (let i = 0; i < n; i++) { let s = 0; for (let j = 0; j < n; j++) s += G[i * n + j] * m.pi[j] * m.phi[j * n + k]; worst = Math.max(worst, Math.abs(s - mult[k] * m.phi[i * n + k]) / (1 + mult[k])); s2 += m.pi[i] * m.phi[i * n + k] * m.phi[i * n + k]; } norm = Math.max(norm, Math.abs(s2 - 1)); }
    }
    return { ok: worst < 1e-10 && norm < 1e-10, detail: 'residual ' + worst.toExponential(1) + ', normalisation ' + norm.toExponential(1) };
  });
  GGUI.addTest('gram: H_t Π⁻¹ H_tᵀ = H_2t Π⁻¹ (reversible walk), and both match scipy expm', (fx) => {
    const f = fx.gram, n = f.n, W = flat(f.W), m = N.walkModes(W, n), H = N.heatOperator(m, f.t), HP = GG.zeros(n * n);
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) HP[i * n + j] = H[i * n + j] / m.pi[j];
    const lhs = GG.matmul(HP, GG.transpose(H, n), n), rhs = N.modeGram(m, N.heatMult(m, f.t, false));
    const e1 = maxDiff(lhs, rhs), e2 = maxDiff(rhs, flat(f.heat_gram)), e3 = maxDiff(H, flat(f.H_t));
    return { ok: e1 < 1e-10 && e2 < 1e-9 && e3 < 1e-10, detail: 'identity ' + e1.toExponential(1) + ', Gram vs expm ' + e2.toExponential(1) + ', H_t vs expm ' + e3.toExponential(1) };
  });
  GGUI.addTest('gram: at t = 0 the heat Gram is Π⁻¹; centred, every eigenvalue is 1', (fx) => {
    const f = fx.gram, n = f.n, m = N.walkModes(flat(f.W), n), G = N.modeGram(m, N.heatMult(m, 0, false)); let e = 0;
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) e = Math.max(e, Math.abs(G[i * n + j] - (i === j ? 1 / m.pi[i] : 0)));
    const fc = N.heatMult(m, 0, true); let e2 = Math.abs(fc[0]); for (let k = 1; k < n; k++) e2 = Math.max(e2, Math.abs(fc[k] - 1));
    return { ok: e < 1e-9 && e2 === 0, detail: 'max |G − Π⁻¹| = ' + e.toExponential(1) };
  });
  GGUI.addTest('gram: double-centred straight-line D² is the centred X Xᵀ; its eigenvectors return the points', (fx) => {
    const f = fx.gram, n = f.Xn, X = flat(f.X), r = N.distGram(GG.pairwiseSqDist(X, n, 3), n), e1 = maxDiff(r.G, flat(f.centred_gram));
    const Y = GG.procrustes(N.eigCoords(r, n, 3), X, n, 3), e2 = maxDiff(Y, X);
    return { ok: e1 < 1e-12 && e2 < 1e-10, detail: 'Gram ' + e1.toExponential(1) + ', recovered points ' + e2.toExponential(1) };
  });
  GGUI.addTest('gram: Green Gram distances = commute times = vol × resistance; trace = Kemeny’s constant', (fx) => {
    const f = fx.gram, n = f.n, W = flat(f.W), m = N.walkModes(W, n), g = N.greenMult(m), C2 = GG.sqDistOfGram(N.modeGram(m, g), n), R = N.resistance(W, n);
    let e1 = 0, e2 = 0; const ref = flat(f.commute); for (let i = 0; i < n * n; i++) { e1 = Math.max(e1, Math.abs(C2[i] - ref[i]) / (1 + ref[i])); e2 = Math.max(e2, Math.abs(C2[i] - m.vol * R[i]) / (1 + ref[i])); }
    let K = 0; for (let k = 1; k < n; k++) K += g[k];
    return { ok: e1 < 1e-9 && e2 < 1e-9 && Math.abs(K - f.kemeny) < 1e-8, detail: 'vs hitting-time solve ' + e1.toExponential(1) + ', vs vol·R ' + e2.toExponential(1) + ', Kemeny ' + K.toFixed(8) + ' (ref ' + f.kemeny.toFixed(8) + ')' };
  });
  GGUI.addTest('gram: every preset graph is connected; the walk Grams have no negative eigenvalues', () => {
    const bad = []; let worst = 0;
    for (const k of Object.keys(N.SHAPES)) { const d = N.buildShape(k); if (!d.connected) bad.push(k); const m = N.walkModes(d.W, d.n); if (!(m.lam[1] < 1 - 1e-9)) bad.push(k + ' (λ₁ = 1)'); worst = Math.max(worst, m.lam[1]); }
    return { ok: !bad.length, detail: bad.length ? 'failed: ' + bad.join(', ') : 'largest λ₁ over presets = ' + worst.toFixed(5) };
  });
})();
