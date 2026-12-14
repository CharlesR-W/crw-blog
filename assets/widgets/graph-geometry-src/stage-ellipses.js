/* Stage 2, "Noise ellipses are a metric".
   A lattice of nodes in the square [-1,1]^2, each carrying a noise covariance a(x) (2x2, symmetric positive).
   Three descriptions of the same object, linked:
     noise  : the SDE dX = b dt + a^{1/2} dW  (generator L = b.grad + (1/2) a : grad grad), drawn as ellipses and walkers;
     graph  : the kernel P_ij, one step of length eps of that noise, row-normalised;
     metric : g = a^{-1}, drawn as a surface in 3D on which the noise is isotropic.
   GGEllipses holds the pure numerics (also loaded by node for checks); the UI registers below. */
const GGEllipses = (() => {
  'use strict';
  const zeros = (k) => new Float64Array(k);

  // ------------------------------------------------------------------ the field
  // F = { m, n, h, X (n*2), A (n*3: axx, axy, ayy), G (n*3: the inverse, g = a^-1), B (n*2: drift) }
  function makeField(m) {
    const n = m * m, X = zeros(n * 2), h = 2 / (m - 1);
    for (let r = 0; r < m; r++) for (let c = 0; c < m; c++) { const q = r * m + c; X[2 * q] = -1 + c * h; X[2 * q + 1] = -1 + r * h; }
    const F = { m, n, h, X, A: zeros(n * 3), G: zeros(n * 3), B: zeros(n * 2) };
    for (let q = 0; q < n; q++) { F.A[3 * q] = 1; F.A[3 * q + 2] = 1; }
    updateMetric(F);
    return F;
  }
  function updateMetric(F) {
    const { n, A, G } = F;
    for (let q = 0; q < n; q++) { const a = A[3 * q], b = A[3 * q + 1], d = A[3 * q + 2], det = a * d - b * b; G[3 * q] = d / det; G[3 * q + 1] = -b / det; G[3 * q + 2] = a / det; }
  }
  // Clamp the eigenvalues of a symmetric 2x2 [a, b, d] into [lo, hi]; returns [a, b, d].
  function clampSym(a, b, d, lo, hi) {
    const tr = (a + d) / 2, df = (a - d) / 2, disc = Math.sqrt(df * df + b * b);
    let l1 = tr + disc, l2 = tr - disc;
    if (l1 <= hi && l2 >= lo) return [a, b, d];
    let cx = 1, cy = 0; if (disc > 1e-14) { const th = 0.5 * Math.atan2(b, df); cx = Math.cos(th); cy = Math.sin(th); }
    l1 = Math.min(hi, Math.max(lo, l1)); l2 = Math.min(hi, Math.max(lo, l2));
    return [l1 * cx * cx + l2 * cy * cy, (l1 - l2) * cx * cy, l1 * cy * cy + l2 * cx * cx];
  }

  // ------------------------------------------------------------------ presets: a(x) and, where one exists, an exact isometric embedding of g = a^-1
  const HILLS = [[-0.25, -0.1, 0.85, 0.42], [0.55, 0.5, 0.4, 0.3]];   // [cx, cy, height, width]
  const hillH = (x, y) => { let s = 0; for (const [cx, cy, H, w] of HILLS) s += H * Math.exp(-((x - cx) * (x - cx) + (y - cy) * (y - cy)) / (2 * w * w)); return s; };
  const hillGrad = (x, y) => { let gx = 0, gy = 0; for (const [cx, cy, H, w] of HILLS) { const e = H * Math.exp(-((x - cx) * (x - cx) + (y - cy) * (y - cy)) / (2 * w * w)) / (w * w); gx -= e * (x - cx); gy -= e * (y - cy); } return [gx, gy]; };
  const STRETCH = { ang: Math.PI / 6, s1: 1.5, s2: 0.62 };               // noise amplitude 1.5 along the axis at 30 degrees, 0.62 across it
  const KAPPA_S = Math.SQRT1_2, KAPPA_P2 = 0.25;                                   // sphere: a = (1 + k^2 r^2)^2 I ; Poincare: a = (1 - k2 r^2)^2 I
  const presets = {
    flat: { name: 'flat', exact: true, a: () => [1, 0, 1], embed: (x, y) => [x, y, 0] },
    stretch: {
      name: 'uniform anisotropy', exact: true,
      a: () => { const c = Math.cos(STRETCH.ang), s = Math.sin(STRETCH.ang), l1 = STRETCH.s1 * STRETCH.s1, l2 = STRETCH.s2 * STRETCH.s2; return [l1 * c * c + l2 * s * s, (l1 - l2) * c * s, l1 * s * s + l2 * c * c]; },
      // g = R diag(1/s1^2, 1/s2^2) R^T, so y = R diag(1/s1, 1/s2) R^T x is an isometry onto the flat plane (kept unrotated).
      embed: (x, y) => { const c = Math.cos(STRETCH.ang), s = Math.sin(STRETCH.ang), u = (c * x + s * y) / STRETCH.s1, v = (-s * x + c * y) / STRETCH.s2; return [c * u - s * v, s * u + c * v, 0]; },
    },
    mountain: {
      name: 'two hills', exact: true,
      // the graph of a height field h: g = I + grad h grad h^T, so a = g^-1 = I - grad h grad h^T / (1 + |grad h|^2)
      a: (x, y) => { const [gx, gy] = hillGrad(x, y), k = 1 / (1 + gx * gx + gy * gy); return [1 - gx * gx * k, -gx * gy * k, 1 - gy * gy * k]; },
      embed: (x, y) => [x, y, hillH(x, y)],
    },
    sphere: {
      name: 'sphere cap', exact: true,
      // stereographic chart of a sphere of radius R = 1/(2k): g = I / (1 + k^2 r^2)^2
      a: (x, y) => { const f = 1 + KAPPA_S * KAPPA_S * (x * x + y * y); return [f * f, 0, f * f]; },
      embed: (x, y) => { const R = 1 / (2 * KAPPA_S), u = KAPPA_S * x, v = KAPPA_S * y, q = 1 + u * u + v * v; return [R * 2 * u / q, R * 2 * v / q, R * (1 - u * u - v * v) / q]; },
    },
    poincare: {
      name: 'hyperbolic disc', exact: false,
      // conformal chart of the hyperbolic plane of curvature -4 k2: g = I / (1 - k2 r^2)^2.  No exact embedding is used:
      // the surface shown is whatever the relaxation finds, started from a gentle saddle.
      a: (x, y) => { const f = 1 - KAPPA_P2 * (x * x + y * y); return [f * f, 0, f * f]; },
      embed: (x, y) => [1.25 * x, 1.25 * y, 0.22 * (x * x - y * y) + 0.05 * x * y * (x * x - y * y)],
    },
  };
  // Fill F.A from a preset and return the preset's embedding of the nodes (n*3).
  function applyPreset(F, key) {
    const p = presets[key], Y = zeros(F.n * 3);
    for (let q = 0; q < F.n; q++) {
      const x = F.X[2 * q], y = F.X[2 * q + 1], a = p.a(x, y), e = p.embed(x, y);
      F.A[3 * q] = a[0]; F.A[3 * q + 1] = a[1]; F.A[3 * q + 2] = a[2]; Y[3 * q] = e[0]; Y[3 * q + 1] = e[1]; Y[3 * q + 2] = e[2];
    }
    updateMetric(F);
    return Y;
  }
  // Drift field: a rigid rotation about the centre, b = omega * (-y, x).
  function setDrift(F, omega) { for (let q = 0; q < F.n; q++) { F.B[2 * q] = -omega * F.X[2 * q + 1]; F.B[2 * q + 1] = omega * F.X[2 * q]; } }

  // ------------------------------------------------------------------ the kernel (graph, walk)
  // mode 'noise'   : P_ij ∝ exp( -(x_j - x_i - eps b_i)^T (eps a_i)^-1 (x_j - x_i - eps b_i) / 2 )   -- one Euler step of the SDE from x_i
  // mode 'affinity': P_ij ∝ exp( -d_ij^2 / (2 eps) ) * exp( (x_j - x_i)^T g_i b_i ),  d_ij^2 = (x_j-x_i)^T (g_i+g_j)/2 (x_j-x_i)
  //                  -- a symmetric affinity built from the metric alone (then tilted by the drift, if any)
  // Rows are normalised to sum to 1.  Dense n*n.  rows (optional): only these rows are rebuilt.
  function buildKernel(F, eps, mode, useDrift, P, rows) {
    const { n, X, G, B } = F; P = P || zeros(n * n);
    const sym = mode === 'affinity', inv = 1 / (2 * eps);
    const cnt = rows ? rows.length : n;
    for (let t = 0; t < cnt; t++) {
      const i = rows ? rows[t] : t, xi = X[2 * i], yi = X[2 * i + 1], g0 = G[3 * i], g1 = G[3 * i + 1], g2 = G[3 * i + 2];
      let tx = 0, ty = 0; if (useDrift) { const bx = B[2 * i], by = B[2 * i + 1]; tx = g0 * bx + g1 * by; ty = g1 * bx + g2 * by; }
      const shift = useDrift ? eps * (tx * B[2 * i] + ty * B[2 * i + 1]) / 2 : 0;   // completes the square so the exponent stays <= 0 in 'noise' mode
      let s = 0; const row = i * n;
      for (let j = 0; j < n; j++) {
        const dx = X[2 * j] - xi, dy = X[2 * j + 1] - yi;
        let q;
        if (sym) { const h0 = 0.5 * (g0 + G[3 * j]), h1 = 0.5 * (g1 + G[3 * j + 1]), h2 = 0.5 * (g2 + G[3 * j + 2]); q = h0 * dx * dx + 2 * h1 * dx * dy + h2 * dy * dy; }
        else q = g0 * dx * dx + 2 * g1 * dx * dy + g2 * dy * dy;
        const ex = -q * inv + dx * tx + dy * ty - shift, e = ex < -24 ? 0 : Math.exp(ex);   // weights below e^-24 of the row's peak are dropped
        P[row + j] = e; s += e;
      }
      const r = 1 / s; for (let j = 0; j < n; j++) P[row + j] *= r;
    }
    return P;
  }
  // First and second moments of one hop, per row, divided by eps:
  //   mean_i = sum_j P_ij (x_j - x_i) / eps            -> the drift the walk actually has
  //   cov_i  = sum_j P_ij (dx - mean)(dx - mean)^T / eps -> the noise covariance the walk actually has (central second moment)
  function rowMoments(F, P, eps, out, rows) {
    const { n, X } = F; out = out || { mean: zeros(n * 2), cov: zeros(n * 3) };
    const cnt = rows ? rows.length : n;
    for (let t = 0; t < cnt; t++) {
      const i = rows ? rows[t] : t, xi = X[2 * i], yi = X[2 * i + 1], row = i * n; let mx = 0, my = 0, sxx = 0, sxy = 0, syy = 0;
      for (let j = 0; j < n; j++) { const p = P[row + j]; if (p < 1e-14) continue; const dx = X[2 * j] - xi, dy = X[2 * j + 1] - yi; mx += p * dx; my += p * dy; sxx += p * dx * dx; sxy += p * dx * dy; syy += p * dy * dy; }
      out.mean[2 * i] = mx / eps; out.mean[2 * i + 1] = my / eps;
      out.cov[3 * i] = (sxx - mx * mx) / eps; out.cov[3 * i + 1] = (sxy - mx * my) / eps; out.cov[3 * i + 2] = (syy - my * my) / eps;
    }
    return out;
  }
  // Relative error between two symmetric 2x2 fields at node q: ||C - A||_F / ||A||_F.
  function symRelErr(C, A, q) {
    const d0 = C[3 * q] - A[3 * q], d1 = C[3 * q + 1] - A[3 * q + 1], d2 = C[3 * q + 2] - A[3 * q + 2];
    return Math.sqrt((d0 * d0 + 2 * d1 * d1 + d2 * d2) / (A[3 * q] * A[3 * q] + 2 * A[3 * q + 1] * A[3 * q + 1] + A[3 * q + 2] * A[3 * q + 2]));
  }

  // ------------------------------------------------------------------ edge lengths in the metric
  // Lattice neighbourhoods: offsets (dr, dc) with max(|dr|,|dc|) <= R, half of them (so each undirected edge appears once).
  function latticeEdges(m, R) {
    const I = [], J = [], ring = [];
    for (let r = 0; r < m; r++) for (let c = 0; c < m; c++) for (let dr = 0; dr <= R; dr++) for (let dc = -R; dc <= R; dc++) {
      if (dr === 0 && dc <= 0) continue; const r2 = r + dr, c2 = c + dc; if (r2 >= m || c2 < 0 || c2 >= m) continue;
      I.push(r * m + c); J.push(r2 * m + c2); ring.push(Math.max(Math.abs(dr), Math.abs(dc)));
    }
    return { I: Int32Array.from(I), J: Int32Array.from(J), ring: Int8Array.from(ring), count: I.length, len: zeros(I.length) };
  }
  // Symmetric midpoint rule: len_ij = sqrt( dx^T (g_i + g_j)/2 dx ).
  function edgeLengths(F, E) {
    const { X, G } = F;
    for (let e = 0; e < E.count; e++) {
      const i = E.I[e], j = E.J[e], dx = X[2 * j] - X[2 * i], dy = X[2 * j + 1] - X[2 * i + 1];
      const h0 = 0.5 * (G[3 * i] + G[3 * j]), h1 = 0.5 * (G[3 * i + 1] + G[3 * j + 1]), h2 = 0.5 * (G[3 * i + 2] + G[3 * j + 2]);
      E.len[e] = Math.sqrt(h0 * dx * dx + 2 * h1 * dx * dy + h2 * dy * dy);
    }
    return E;
  }
  // Shortest paths from src on the lattice graph E (adjacency built once by adjacency()). O(n^2), n is a few hundred.
  function adjacency(n, E) {
    const deg = new Int32Array(n + 1); for (let e = 0; e < E.count; e++) { deg[E.I[e] + 1]++; deg[E.J[e] + 1]++; }
    for (let i = 0; i < n; i++) deg[i + 1] += deg[i];
    const fill = deg.slice(0, n), nb = new Int32Array(2 * E.count), ed = new Int32Array(2 * E.count);
    for (let e = 0; e < E.count; e++) { const i = E.I[e], j = E.J[e]; nb[fill[i]] = j; ed[fill[i]++] = e; nb[fill[j]] = i; ed[fill[j]++] = e; }
    return { start: deg, nb, ed };
  }
  function shortestPath(n, E, adj, src, dst) {
    const dist = zeros(n).fill(Infinity), prev = new Int32Array(n).fill(-1), done = new Uint8Array(n); dist[src] = 0;
    for (let it = 0; it < n; it++) {
      let u = -1, best = Infinity; for (let i = 0; i < n; i++) if (!done[i] && dist[i] < best) { best = dist[i]; u = i; }
      if (u < 0 || u === dst) break; done[u] = 1;
      for (let k = adj.start[u]; k < adj.start[u + 1]; k++) { const v = adj.nb[k], nd = best + E.len[adj.ed[k]]; if (nd < dist[v]) { dist[v] = nd; prev[v] = u; } }
    }
    const path = []; for (let u = dst; u >= 0; u = prev[u]) path.push(u); path.reverse();
    return { path, length: dist[dst], dist };
  }

  // Length, in the metric, of the straight chart segment from (x0,y0) to (x1,y1): midpoint rule on k pieces with g interpolated bilinearly.
  function chartLineLength(F, x0, y0, x1, y1, k) {
    k = k || 48; const o = {}, dx = (x1 - x0) / k, dy = (y1 - y0) / k; let s = 0;
    for (let t = 0; t < k; t++) { cellOf(F, x0 + (t + 0.5) * dx, y0 + (t + 0.5) * dy, o); s += Math.sqrt(lerp(F.G, 0, 3, o) * dx * dx + 2 * lerp(F.G, 1, 3, o) * dx * dy + lerp(F.G, 2, 3, o) * dy * dy); }
    return s;
  }
  // Pull a chart polyline taut in the metric, coarse to fine: resample the node path to 5 points, then repeatedly slide each
  // interior point across the chord of its two neighbours to the minimum of the two adjacent segment lengths (three-point
  // parabola fit, accepted only if it shortens), then halve the spacing and repeat (5, 9, 17, 33 points).  Segment length is
  // the midpoint rule on pieces no longer than 0.06 with g interpolated bilinearly.  Returns { pts (33*2), length }.
  function tautPath(F, path) {
    const o = {}, X = F.X, np = path.length;
    const seg = (x0, y0, x1, y1) => {
      const k = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) / 0.06)), dx = (x1 - x0) / k, dy = (y1 - y0) / k; let s = 0;
      for (let t = 0; t < k; t++) { cellOf(F, x0 + (t + 0.5) * dx, y0 + (t + 0.5) * dy, o); s += Math.sqrt(Math.max(0, lerp(F.G, 0, 3, o) * dx * dx + 2 * lerp(F.G, 1, 3, o) * dx * dy + lerp(F.G, 2, 3, o) * dy * dy)); }
      return s;
    };
    const cum = zeros(np); for (let k = 1; k < np; k++) cum[k] = cum[k - 1] + Math.hypot(X[2 * path[k]] - X[2 * path[k - 1]], X[2 * path[k] + 1] - X[2 * path[k - 1] + 1]);
    let K = 5, pts = zeros(K * 2);
    for (let k = 0, j = 0; k < K; k++) {
      const t = cum[np - 1] * k / (K - 1); while (j < np - 2 && cum[j + 1] < t) j++;
      const f = np < 2 || cum[j + 1] === cum[j] ? 0 : (t - cum[j]) / (cum[j + 1] - cum[j]), a = path[j], b = path[Math.min(np - 1, j + 1)];
      pts[2 * k] = X[2 * a] + f * (X[2 * b] - X[2 * a]); pts[2 * k + 1] = X[2 * a + 1] + f * (X[2 * b + 1] - X[2 * a + 1]);
    }
    const cl = (v) => v < -1 ? -1 : v > 1 ? 1 : v;
    for (let level = 0; level < 4; level++) {
      if (level) { const fine = zeros((2 * K - 1) * 2); for (let k = 0; k < K; k++) { fine[4 * k] = pts[2 * k]; fine[4 * k + 1] = pts[2 * k + 1]; if (k < K - 1) { fine[4 * k + 2] = 0.5 * (pts[2 * k] + pts[2 * k + 2]); fine[4 * k + 3] = 0.5 * (pts[2 * k + 1] + pts[2 * k + 3]); } } pts = fine; K = 2 * K - 1; }
      for (let s = 0; s < (level ? 14 : 30); s++) for (let k = 1; k < K - 1; k++) {
        const px = pts[2 * k - 2], py = pts[2 * k - 1], qx = pts[2 * k + 2], qy = pts[2 * k + 3]; let cx = pts[2 * k], cy = pts[2 * k + 1];
        const tx = qx - px, ty = qy - py, L = Math.hypot(tx, ty); if (L < 1e-9) continue;
        const along = ((cx - 0.5 * (px + qx)) * tx + (cy - 0.5 * (py + qy)) * ty) / (L * L); cx -= 0.5 * along * tx; cy -= 0.5 * along * ty;   // keep the points evenly spread
        const nx = -ty / L, ny = tx / L, st = 0.2 * L, f = (t) => seg(px, py, cl(cx + t * nx), cl(cy + t * ny)) + seg(cl(cx + t * nx), cl(cy + t * ny), qx, qy);
        const f0 = f(0), fm = f(-st), fp = f(st), den = fm - 2 * f0 + fp; let t = den > 1e-14 ? Math.max(-st, Math.min(st, 0.5 * st * (fm - fp) / den)) : (fm < fp ? -st : st);
        if (f(t) > f0) t = fm < f0 ? -st : fp < f0 ? st : 0;
        pts[2 * k] = cl(cx + t * nx); pts[2 * k + 1] = cl(cy + t * ny);
      }
    }
    let length = 0; for (let k = 1; k < K; k++) length += seg(pts[2 * k - 2], pts[2 * k - 1], pts[2 * k], pts[2 * k + 1]);
    return { pts, length };
  }
  // True when the one-step Gaussian of row q (centre x + eps b, covariance eps a) has a wall within `k` standard deviations.
  function nearWall(F, q, eps, useDrift, k) {
    const cx = F.X[2 * q] + (useDrift ? eps * F.B[2 * q] : 0), cy = F.X[2 * q + 1] + (useDrift ? eps * F.B[2 * q + 1] : 0);
    const sx = k * Math.sqrt(eps * F.A[3 * q]), sy = k * Math.sqrt(eps * F.A[3 * q + 2]);
    return 1 - Math.abs(cx) < sx || 1 - Math.abs(cy) < sy;
  }

  // ------------------------------------------------------------------ the surface: springs with rest lengths from the metric
  // One Gauss-Seidel sweep of stress majorisation on the sparse spring set: the stress is
  //   sum over springs  w_e ( |Y_i - Y_j| - len_e )^2 ,   w = 1 for nearest neighbours (ring 1), w2 for ring 2,
  // and each node in turn moves to the minimiser of the majorising quadratic, the weighted mean over its springs of
  // Y_j + len_ij (Y_i - Y_j)/|Y_i - Y_j|, over-relaxed by omega (1 = plain; < 2).  Returns the largest move of any node.
  function relaxSweep(Y, E, adj, n, w2, omega, reverse) {
    let worst = 0;
    for (let t = 0; t < n; t++) {
      const i = reverse ? n - 1 - t : t, xi = Y[3 * i], yi = Y[3 * i + 1], zi = Y[3 * i + 2];
      let sx = 0, sy = 0, sz = 0, sw = 0;
      for (let k = adj.start[i]; k < adj.start[i + 1]; k++) {
        const e = adj.ed[k], j = 3 * adj.nb[k], w = E.ring[e] === 1 ? 1 : w2; if (w === 0) continue;
        const dx = xi - Y[j], dy = yi - Y[j + 1], dz = zi - Y[j + 2], d = Math.sqrt(dx * dx + dy * dy + dz * dz), r = d > 1e-12 ? E.len[e] / d : 0;
        sx += w * (Y[j] + r * dx); sy += w * (Y[j + 1] + r * dy); sz += w * (Y[j + 2] + r * dz); sw += w;
      }
      if (sw === 0) continue;
      const mx = omega * (sx / sw - xi), my = omega * (sy / sw - yi), mz = omega * (sz / sw - zi), mv = mx * mx + my * my + mz * mz;
      if (mv > worst) worst = mv;
      Y[3 * i] = xi + mx; Y[3 * i + 1] = yi + my; Y[3 * i + 2] = zi + mz;
    }
    return Math.sqrt(worst);
  }
  // rms relative length error of the surface over the nearest-neighbour (ring 1) springs: 0 for an isometric embedding of the lattice.
  function strain(Y, E) {
    let s = 0, c = 0;
    for (let e = 0; e < E.count; e++) {
      if (E.ring[e] !== 1) continue; const i = 3 * E.I[e], j = 3 * E.J[e];
      const d = Math.hypot(Y[j] - Y[i], Y[j + 1] - Y[i + 1], Y[j + 2] - Y[i + 2]), r = d / E.len[e] - 1; s += r * r; c++;
    }
    return Math.sqrt(s / c);
  }
  function centre3(Y, n) { let cx = 0, cy = 0, cz = 0; for (let q = 0; q < n; q++) { cx += Y[3 * q]; cy += Y[3 * q + 1]; cz += Y[3 * q + 2]; } cx /= n; cy /= n; cz /= n; for (let q = 0; q < n; q++) { Y[3 * q] -= cx; Y[3 * q + 1] -= cy; Y[3 * q + 2] -= cz; } }

  // ------------------------------------------------------------------ interpolation on the lattice
  // Bilinear weights for a point (x, y) in [-1,1]^2: returns cell corner indices and weights through `o`.
  function cellOf(F, x, y, o) {
    const m = F.m, fx = Math.min(m - 1 - 1e-9, Math.max(0, (x + 1) / F.h)), fy = Math.min(m - 1 - 1e-9, Math.max(0, (y + 1) / F.h));
    const c = Math.floor(fx), r = Math.floor(fy), u = fx - c, v = fy - r;
    o.q00 = r * m + c; o.q01 = o.q00 + 1; o.q10 = o.q00 + m; o.q11 = o.q10 + 1;
    o.w00 = (1 - u) * (1 - v); o.w01 = u * (1 - v); o.w10 = (1 - u) * v; o.w11 = u * v;
    return o;
  }
  const lerp = (V, k, s, o) => o.w00 * V[s * o.q00 + k] + o.w01 * V[s * o.q01 + k] + o.w10 * V[s * o.q10 + k] + o.w11 * V[s * o.q11 + k];

  // ------------------------------------------------------------------ walkers: Euler-Maruyama for dX = b dt + a^{1/2} dW (Ito), reflecting walls
  function stepWalkers(F, W, count, dt, useDrift, normal) {
    const o = {}, sq = Math.sqrt(dt);
    for (let k = 0; k < count; k++) {
      let x = W[2 * k], y = W[2 * k + 1]; cellOf(F, x, y, o);
      const a = lerp(F.A, 0, 3, o), b = lerp(F.A, 1, 3, o), d = lerp(F.A, 2, 3, o), l11 = Math.sqrt(a), l21 = b / l11, l22 = Math.sqrt(Math.max(1e-12, d - l21 * l21));
      const z1 = normal(), z2 = normal();
      x += sq * l11 * z1; y += sq * (l21 * z1 + l22 * z2);
      if (useDrift) { x += dt * lerp(F.B, 0, 2, o); y += dt * lerp(F.B, 1, 2, o); }
      if (x < -1) x = -2 - x; if (x > 1) x = 2 - x; if (y < -1) y = -2 - y; if (y > 1) y = 2 - y;
      W[2 * k] = Math.min(1, Math.max(-1, x)); W[2 * k + 1] = Math.min(1, Math.max(-1, y));
    }
  }

  return {
    makeField, updateMetric, clampSym, presets, applyPreset, setDrift, hillH, hillGrad,
    buildKernel, rowMoments, symRelErr, latticeEdges, edgeLengths, adjacency, shortestPath,
    relaxSweep, strain, centre3, cellOf, lerp, stepWalkers, chartLineLength, tautPath, nearWall, KAPPA_S, KAPPA_P2, STRETCH, HILLS,
  };
})();
if (typeof module !== 'undefined' && module.exports) module.exports = GGEllipses;

// ====================================================================== the frame
if (typeof GGUI !== 'undefined') GGUI.register({
  id: 'ellipses', num: 2, eyebrow: 'noise · kernel · metric',
  title: 'Noise ellipses are a metric',
  lede: 'A diffusion spreads each point into a small ellipse. Call every one of those ellipses a unit circle and you have picked a Riemannian metric, <i>g</i> = <i>a</i><sup>−1</sup>. A graph kernel is the same ellipse again, written as edge weights.',
  tryHtml: 'paint on the noise panel. Where you quiet the noise the graph loses its edges and the green surface swells: with less noise the same patch of state space takes longer to cross, so it is bigger.',
  moreHtml: 'Then switch on the drift: the walkers swirl and every graph row leans the same way, while the ellipses and the surface stay put. Then build the graph as an affinity from distances alone: one hop reads back nearly the same ellipses, plus a drift nobody asked for.',
  lit: ['dw', 'wp', 'pd'],
  foot: 'Walkers: d<i>X</i> = <i>b</i> d<i>t</i> + <i>a</i><sup>1/2</sup> d<i>W</i> (generator <i>b</i>·∇ + ½ <i>a</i>:∇∇), in small sub-steps up to time <i>ε</i>, reflected at the square. Graph from a noise step: row <i>i</i> is one Gaussian step with <i>a</i>, <i>b</i> frozen at <i>x<sub>i</sub></i>, sampled on the lattice and cut off at the square, <i>P<sub>ij</sub></i> ∝ exp(−½ <i>δ</i><sup>T</sup>(<i>εa<sub>i</sub></i>)<sup>−1</sup><i>δ</i>), <i>δ</i> = <i>x<sub>j</sub></i> − <i>x<sub>i</sub></i> − <i>εb<sub>i</sub></i>. Graph as an affinity: <i>P<sub>ij</sub></i> ∝ exp(−<i>d<sub>ij</sub></i><sup>2</sup>/2<i>ε</i> + Δ<i>x</i><sup>T</sup><i>g<sub>i</sub>b<sub>i</sub></i>), <i>d<sub>ij</sub></i><sup>2</sup> = Δ<i>x</i><sup>T</sup> ½(<i>g<sub>i</sub></i> + <i>g<sub>j</sub></i>) Δ<i>x</i>; the second term is the drift tilt, absent with drift off. Mean hop / <i>ε</i> ≈ <i>b</i> and spread / <i>ε</i> ≈ <i>a</i> hold locally, for interior rows on a lattice fine enough to resolve the step; at fixed spacing, shrinking <i>ε</i> eventually freezes the walk. Surface: springs on lattice edges with rest length <i>d<sub>ij</sub></i> (second-ring springs at weight 0.1 keep it from crumpling); presets start from their exact embedding.',
  build(body) {
    const U = GGUI, N = GGEllipses, C = U.COL;
    // ---------------------------------------------------------------- constants
    const M = 21, F = N.makeField(M), n = F.n, h = F.h;
    const SIG0 = 1.4 * h, EPS = SIG0 * SIG0;            // one step: standard deviation 1.4 lattice spacings where a = I
    const KD = 0.55 * h / SIG0;                          // ellipses are drawn at this fraction of the one-step size
    const A_MIN = 0.25, A_MAX = 4;                       // eigenvalues of a stay in [0.25, 4]: step s.d. between 0.7 and 2.8 spacings
    const OMEGA = 6;                                     // drift: rotation rate
    const W2 = 0.1, SOR = 1.5;                           // second-ring spring weight, over-relaxation
    const BRUSH_R = 0.36, BRUSH_RATE = 1.5;
    const NW = 170, PUFF_T = 1.15, HOLD_T = 0.55;        // walkers, seconds to reach time eps, seconds held
    const rand = GG.rng(11);

    // ---------------------------------------------------------------- state
    const E2 = N.latticeEdges(M, 2), adj2 = N.adjacency(n, E2), E3 = N.latticeEdges(M, 3), adj3 = N.adjacency(n, E3);
    const P = new Float64Array(n * n), mom = { mean: new Float64Array(n * 2), cov: new Float64Array(n * 3) };
    const wall = new Uint8Array(n);
    let Y = new Float64Array(n * 3);
    const nodeAt = (x, y) => Math.max(0, Math.min(M - 1, Math.round((y + 1) / h))) * M + Math.max(0, Math.min(M - 1, Math.round((x + 1) / h)));
    const st = {
      preset: 'mountain', brush: 'quiet', kernel: 'noise', drift: false,
      sel: nodeAt(0.2, -0.1), a: nodeAt(-0.9, -0.4), b: nodeAt(0.6, 0.3),
      path: [], taut: new Float64Array(0), geo: 0, graphGeo: 0, line: 0, strain: 0, covErr: 0, extraDrift: 0, rowMax: new Float64Array(n),
      unsettled: false, sweeps: 0, dirty: true, dirtyRows: null, draws: 0,
    };
    let repaint = true, puffStale = false;                               // redraw only when something changed or is animating
    const walkers = new Float64Array(NW * 2); let wt = 0, wPhase = 0;   // wPhase 0 spreading, 1 holding

    // ---------------------------------------------------------------- layout
    const tb = U.el('div', { class: 'toolbar' }); body.append(tb);
    const presetSeg = U.seg({ label: '', value: st.preset, options: [['flat', 'flat'], ['stretch', 'stretched'], ['mountain', 'two hills'], ['sphere', 'sphere cap'], ['poincare', 'hyperbolic']], onchange: (v) => loadPreset(v) });
    const brushSeg = U.seg({ label: '', value: st.brush, options: [['quiet', 'quieter', 'shrink the noise under the pointer'], ['loud', 'noisier', 'grow the noise under the pointer'], ['comb', 'comb', 'stretch the noise along your stroke, squeeze it across']], onchange: (v) => { st.brush = v; } });
    const kernelSeg = U.seg({ label: '', value: st.kernel, options: [['noise', 'a noise step', 'row i is one Euler step of the noise from x_i'], ['affinity', 'an affinity e<sup>−d²/2ε</sup>', 'a symmetric affinity built from metric distances (tilted by the drift when drift is on), then row-normalised']], onchange: (v) => { st.kernel = v; st.dirty = true; st.dirtyRows = null; } });
    const driftTog = U.toggle({ text: 'drift', value: false, title: 'add a rotation b(x): walkers and graph rows shift, a(x) does not', onchange: (v) => { st.drift = v; st.dirty = true; st.dirtyRows = null; restartWalkers(); } });
    const lab = (t) => U.el('span', { class: 'lab', text: t });
    const grp = (...kids) => U.el('span', { class: 'ell-grp' }, kids);
    tb.append(grp(lab('start from'), presetSeg.el.lastChild), grp(lab('brush'), brushSeg.el.lastChild), grp(lab('graph from'), kernelSeg.el.lastChild), grp(driftTog.el));

    const views = U.el('div', { class: 'views three ell-views' }); body.append(views);
    const p1 = U.panel('noise <b><i>a</i>(<i>x</i>)</b>', { hue: 'kernel', cap: 'Each ellipse is one step of noise from its centre, drawn at ' + U.fmt(KD, 1) + '× (full size, with walkers, at the pointer). Drag to paint; drag A or B to move them.' });
    const p2 = U.panel('graph <b><i>P</i></b>', { hue: 'kernel', cap: 'Lines join nodes less than one standard deviation of a step apart; the glow is the row of <i>P</i> at the pointer. Green ellipse: that row\u2019s spread / <i>ε</i>, over the true <i>a</i> in orange. White arrow: its mean hop / <i>ε</i>. Faded where the wall cuts the step off.' });
    const p3 = U.panel('metric <b><i>g</i> = <i>a</i><sup>−1</sup></b>', { hue: 'dist', cap: '' });
    p2.el.classList.add('ell-graph'); p3.el.classList.add('ell-shape');
    views.append(p1.el, p2.el, p3.el);
    const c1 = U.makeCanvas(p1.body, { aspect: 1, drag: true }), c2 = U.makeCanvas(p2.body, { aspect: 1 }), c3 = U.makeCanvas(p3.body, { aspect: 1 });
    c1.cv.style.cursor = 'crosshair';
    const chips = U.el('div', { class: 'chips' }); body.append(chips);
    const chGeo = U.chip('A → B estimated geodesic', { hue: 'dist' }), chLine = U.chip('straight line', { hue: 'dist' }), chFit = U.chip('surface misfit', { hue: 'dist' });
    const chCov = U.chip('spread read back off by', { hue: 'kernel' }), chDrift = U.chip('unasked drift', { hue: 'drift' });
    chips.append(chGeo.el, chLine.el, chFit.el, chCov.el, chDrift.el);
    chGeo.el.title = 'length of the solid green curve in the metric g: the shortest path on the lattice graph (links up to 3 nodes long), then pulled taut'; chLine.el.title = 'length of the dashed straight line, measured with the same metric';
    chFit.el.title = 'rms relative error of nearest-neighbour edge lengths on the surface shown';
    chCov.el.title = 'median relative error of (covariance of one hop)/ε against a, over rows whose step is not cut off by the wall';
    chDrift.el.title = 'median size of (mean hop)/ε − b over the same rows, in units where a = 1 is the flat noise';

    // ---------------------------------------------------------------- recompute
    const showFit = () => chFit.set((100 * st.strain).toFixed(1) + '%');
    const CAP3 = 'Edge lengths are counted in steps of noise, so to first order every small ellipse of the noise panel is the same circle here (orange rings: finite, so only nearly round, and cut at the edge). Drag to orbit. ';
    function setCap3() {
      p3.setCap(CAP3 + (st.edited ? 'After painting: wherever springs with those rest lengths settle; bulges go up by convention.'
        : st.preset === 'poincare' ? 'Negative curvature has more room at every radius than a flat sheet, so it ruffles. No formula here: this is where the springs settle.'
          : 'Drawn from the exact embedding.'));
    }
    function loadPreset(key) {
      st.preset = key; Y = N.applyPreset(F, key); N.centre3(Y, n);
      N.setDrift(F, OMEGA); st.dirty = true; st.dirtyRows = null;
      st.unsettled = !N.presets[key].exact; st.sweeps = 0; st.edited = false;
      N.edgeLengths(F, E2); st.strain = N.strain(Y, E2); showFit(); setCap3();
      restartWalkers();
    }
    function recompute() {
      const rows = (st.kernel === 'noise' && st.dirtyRows) ? st.dirtyRows : null;
      N.buildKernel(F, EPS, st.kernel, st.drift, P, rows); N.rowMoments(F, P, EPS, mom, rows);
      N.edgeLengths(F, E2); N.edgeLengths(F, E3);
      const cov = [], dr = [];
      for (let q = 0; q < n; q++) {
        if (!rows) { let mx = 0; const row = q * n; for (let j = 0; j < n; j++) if (P[row + j] > mx) mx = P[row + j]; st.rowMax[q] = mx; }
        wall[q] = N.nearWall(F, q, EPS, st.drift, 2.5) ? 1 : 0; if (wall[q]) continue;
        cov.push(N.symRelErr(mom.cov, F.A, q));
        dr.push(Math.hypot(mom.mean[2 * q] - (st.drift ? F.B[2 * q] : 0), mom.mean[2 * q + 1] - (st.drift ? F.B[2 * q + 1] : 0)));
      }
      if (rows) for (const q of rows) { let mx = 0; const row = q * n; for (let j = 0; j < n; j++) if (P[row + j] > mx) mx = P[row + j]; st.rowMax[q] = mx; }
      const med = (v) => { if (!v.length) return NaN; v.sort((x, y) => x - y); return v[v.length >> 1]; };
      st.covErr = med(cov); st.extraDrift = med(dr);
      geodesic();
      st.dirty = false; st.dirtyRows = null;
      chCov.set(isFinite(st.covErr) ? (100 * st.covErr).toFixed(1) + '%' : '–'); chDrift.set(isFinite(st.extraDrift) ? st.extraDrift.toFixed(2) : '–');
      c2.redraw(); repaint = true;
    }
    function geodesic() {
      repaint = true;
      // shortest path on the lattice graph (links up to 3 nodes long), then pulled taut in the continuous metric
      const sp = N.shortestPath(n, E3, adj3, st.a, st.b); st.path = sp.path; st.graphGeo = sp.length;
      st.line = N.chartLineLength(F, F.X[2 * st.a], F.X[2 * st.a + 1], F.X[2 * st.b], F.X[2 * st.b + 1]);
      let tp = N.tautPath(F, sp.path);
      if (tp.length > st.line) tp = N.tautPath(F, [st.a, st.b]);      // the straight line was the better starting curve
      st.taut = tp.pts; st.geo = tp.length;
      chGeo.set(U.fmt(st.geo, 2)); chLine.set(U.fmt(st.line, 2));
    }
    function restartWalkers() {
      repaint = true; puffStale = false;
      const x = F.X[2 * st.sel], y = F.X[2 * st.sel + 1];
      for (let k = 0; k < NW; k++) { walkers[2 * k] = x; walkers[2 * k + 1] = y; }
      wt = 0; wPhase = 0;
      if (U.REDUCED) { const steps = 60; for (let s = 0; s < steps; s++) N.stepWalkers(F, walkers, NW, EPS / steps, st.drift, rand.normal); wt = EPS; wPhase = 1; }
    }
    // Unit normal of the surface at node q (central differences along the lattice), into out[0..2].
    const nrm = [0, 0, 1];
    function normalAt(q) {
      const r = Math.floor(q / M), c = q - r * M, qa = r * M + Math.max(0, c - 1), qb = r * M + Math.min(M - 1, c + 1), qc = Math.max(0, r - 1) * M + c, qd = Math.min(M - 1, r + 1) * M + c;
      const ux = Y[3 * qb] - Y[3 * qa], uy = Y[3 * qb + 1] - Y[3 * qa + 1], uz = Y[3 * qb + 2] - Y[3 * qa + 2], vx = Y[3 * qd] - Y[3 * qc], vy = Y[3 * qd + 1] - Y[3 * qc + 1], vz = Y[3 * qd + 2] - Y[3 * qc + 2];
      let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const l = Math.hypot(nx, ny, nz) || 1;
      nrm[0] = nx / l; nrm[1] = ny / l; nrm[2] = nz / l; return nrm;
    }
    // One brush application at chart point (px, py) for dt seconds; (tx, ty) is the unit stroke direction (comb brush).
    function paint(px, py, dt, tx, ty) {
      const rows = [], R2 = BRUSH_R * BRUSH_R;
      for (let q = 0; q < n; q++) {
        const dx = F.X[2 * q] - px, dy = F.X[2 * q + 1] - py, d2 = dx * dx + dy * dy; if (d2 >= R2) continue;
        const f = (1 - d2 / R2) * (1 - d2 / R2), c = BRUSH_RATE * dt * f;
        const a0 = F.A[3 * q], a1 = F.A[3 * q + 1], a2 = F.A[3 * q + 2]; let b0, b1, b2;
        if (st.brush === 'comb') {
          if (!tx && !ty) continue;
          // M = exp(c (t t^T - n n^T)) = e^c t t^T + e^-c n n^T (symmetric); a <- M a M
          const ep = Math.exp(0.45 * c), em = Math.exp(-0.45 * c), m0 = ep * tx * tx + em * ty * ty, m1 = (ep - em) * tx * ty, m2 = ep * ty * ty + em * tx * tx;
          const k00 = m0 * a0 + m1 * a1, k01 = m0 * a1 + m1 * a2, k10 = m1 * a0 + m2 * a1, k11 = m1 * a1 + m2 * a2;
          b0 = k00 * m0 + k01 * m1; b1 = k00 * m1 + k01 * m2; b2 = k10 * m1 + k11 * m2;
        } else { const k = Math.exp((st.brush === 'quiet' ? -2 : 2) * c); b0 = a0 * k; b1 = a1 * k; b2 = a2 * k; }
        const cl = N.clampSym(b0, b1, b2, A_MIN, A_MAX);
        const change = Math.sqrt(((cl[0] - a0) * (cl[0] - a0) + 2 * (cl[1] - a1) * (cl[1] - a1) + (cl[2] - a2) * (cl[2] - a2)) / (a0 * a0 + 2 * a1 * a1 + a2 * a2));
        if (change < 1e-9) continue;
        F.A[3 * q] = cl[0]; F.A[3 * q + 1] = cl[1]; F.A[3 * q + 2] = cl[2]; rows.push(q);
        // nudge the node off the surface along its normal so a patch that needs more room can buckle out of a flat sheet
        const nn = normalAt(q), kick = 0.3 * h * change * (nn[2] < 0 ? -1 : 1);
        Y[3 * q] += kick * nn[0]; Y[3 * q + 1] += kick * nn[1]; Y[3 * q + 2] += kick * nn[2];
      }
      if (!rows.length) return;
      N.updateMetric(F);
      st.dirtyRows = st.dirty && !st.dirtyRows ? null : (st.dirtyRows ? st.dirtyRows.concat(rows) : rows);
      st.dirty = true; st.unsettled = true; st.sweeps = 0;
      if (!st.edited) { st.edited = true; setCap3(); }
      puffStale = true;
    }

    // ---------------------------------------------------------------- chart panels (left, middle): shared geometry
    const PAD = 9;
    const sx = (c, x) => PAD + (x + 1) * (c.w - 2 * PAD) / 2, sy = (c, y) => PAD + (y + 1) * (c.h - 2 * PAD) / 2, sc = (c) => (c.w - 2 * PAD) / 2;
    const toChart = (c, p) => [Math.max(-1, Math.min(1, (p.x - PAD) / sc(c) - 1)), Math.max(-1, Math.min(1, (p.y - PAD) / sc(c) - 1))];
    const sub = (q) => { const r = Math.floor(q / M), c = q - r * M; return (r % 2 === 0) && (c % 2 === 0); };   // the nodes that carry a drawn ellipse
    function drawFrame(ctx, c) { ctx.strokeStyle = 'rgba(255,255,255,.10)'; ctx.lineWidth = 1; ctx.strokeRect(sx(c, -1), sy(c, -1), 2 * sc(c), 2 * sc(c)); }
    function drawPathChart(ctx, c) {
      const xa = F.X[2 * st.a], ya = F.X[2 * st.a + 1], xb = F.X[2 * st.b], yb = F.X[2 * st.b + 1];
      ctx.setLineDash([4, 4]); ctx.strokeStyle = U.rgba(C.dist, 0.75); ctx.lineWidth = 1.2; ctx.beginPath(); ctx.moveTo(sx(c, xa), sy(c, ya)); ctx.lineTo(sx(c, xb), sy(c, yb)); ctx.stroke(); ctx.setLineDash([]);
      ctx.strokeStyle = C.dist; ctx.lineWidth = 2.6; ctx.lineJoin = 'round'; ctx.beginPath();
      for (let k = 0; 2 * k < st.taut.length; k++) { const X = sx(c, st.taut[2 * k]), Yp = sy(c, st.taut[2 * k + 1]); if (k) ctx.lineTo(X, Yp); else ctx.moveTo(X, Yp); } ctx.stroke();
      for (const [q, name] of [[st.a, 'A'], [st.b, 'B']]) { const X = sx(c, F.X[2 * q]), Yp = sy(c, F.X[2 * q + 1]); U.dot(ctx, X, Yp, 6.5, C.dist, '#0b0f15'); U.label(ctx, name, X, Yp + 3.5, { align: 'center', size: 9.5, weight: 800, color: '#06110d', halo: false }); }
    }
    c1.draw((ctx, w) => {
      const s = sc(c1); drawFrame(ctx, c1);
      // the field of ellipses (and drift arrows)
      ctx.lineWidth = 1.15; ctx.strokeStyle = U.rgba(C.kernel, 0.9); ctx.fillStyle = U.rgba(C.kernel, 0.10);
      const k2 = KD * KD * EPS * s * s;
      for (let q = 0; q < n; q++) { if (!sub(q)) continue; U.covEllipse(ctx, sx(c1, F.X[2 * q]), sy(c1, F.X[2 * q + 1]), k2 * F.A[3 * q], k2 * F.A[3 * q + 1], k2 * F.A[3 * q + 2], 1); ctx.fill(); ctx.stroke(); }
      if (st.drift) { ctx.strokeStyle = ctx.fillStyle = U.rgba(C.drift, 0.85); ctx.lineWidth = 1.1; for (let q = 0; q < n; q++) { if (!sub(q)) continue; const X = sx(c1, F.X[2 * q]), Yp = sy(c1, F.X[2 * q + 1]), ax = KD * EPS * F.B[2 * q] * s, ay = KD * EPS * F.B[2 * q + 1] * s; if (ax * ax + ay * ay > 2) U.arrow(ctx, X, Yp, X + ax, Yp + ay, 3.5); } }
      drawPathChart(ctx, c1);
      // the selected point: its one-step Gaussian at full size (1 and 2 s.d.) and the walkers
      const q = st.sel, cx = F.X[2 * q] + (st.drift ? EPS * F.B[2 * q] : 0), cy = F.X[2 * q + 1] + (st.drift ? EPS * F.B[2 * q + 1] : 0), e2 = EPS * s * s;
      ctx.fillStyle = U.rgba(C.kernel, 0.75);
      for (let k = 0; k < NW; k++) { ctx.beginPath(); ctx.arc(sx(c1, walkers[2 * k]), sy(c1, walkers[2 * k + 1]), 1.25, 0, 6.2832); ctx.fill(); }
      ctx.strokeStyle = C.kernel; ctx.lineWidth = 1.8; U.covEllipse(ctx, sx(c1, cx), sy(c1, cy), e2 * F.A[3 * q], e2 * F.A[3 * q + 1], e2 * F.A[3 * q + 2], 1); ctx.stroke();
      ctx.lineWidth = 0.9; ctx.strokeStyle = U.rgba(C.kernel, 0.7); U.covEllipse(ctx, sx(c1, cx), sy(c1, cy), e2 * F.A[3 * q], e2 * F.A[3 * q + 1], e2 * F.A[3 * q + 2], 2); ctx.stroke();
      U.dot(ctx, sx(c1, F.X[2 * q]), sy(c1, F.X[2 * q + 1]), 2.6, '#fff');
      if (brushAt) { ctx.strokeStyle = 'rgba(255,255,255,.35)'; ctx.lineWidth = 1; ctx.setLineDash([2, 3]); ctx.beginPath(); ctx.arc(sx(c1, brushAt[0]), sy(c1, brushAt[1]), BRUSH_R * s, 0, 6.2832); ctx.stroke(); ctx.setLineDash([]); }
    });
    c2.draw((ctx, w) => {
      const s = sc(c2); drawFrame(ctx, c2);
      // edges: j is drawn joined to i when P_ij is within one standard deviation of the row's peak
      ctx.strokeStyle = U.rgba(C.kernel, st.drift ? 0.16 : 0.30); ctx.lineWidth = 0.7; ctx.beginPath();
      for (let i = 0; i < n; i++) { const row = i * n, cut = 0.6065 * st.rowMax[i], X = sx(c2, F.X[2 * i]), Yp = sy(c2, F.X[2 * i + 1]); for (let j = 0; j < n; j++) if (j !== i && P[row + j] >= cut) { ctx.moveTo(X, Yp); ctx.lineTo(sx(c2, F.X[2 * j]), sy(c2, F.X[2 * j + 1])); } }
      ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,.22)'; for (let q = 0; q < n; q++) ctx.fillRect(sx(c2, F.X[2 * q]) - 0.75, sy(c2, F.X[2 * q + 1]) - 0.75, 1.5, 1.5);
      // read back from each row: mean hop (arrow) and spread (ellipse), at the same drawing scale as the noise panel
      const k2 = KD * KD * EPS * s * s, thin = w < 300;   // narrow panel: every other glyph (a checkerboard of the drawn nodes)
      for (let q = 0; q < n; q++) {
        if (!sub(q) || (thin && ((Math.floor(q / M) + q % M) & 2))) continue; const X = sx(c2, F.X[2 * q]), Yp = sy(c2, F.X[2 * q + 1]), al = wall[q] ? 0.3 : 1;
        ctx.lineWidth = 1; ctx.strokeStyle = U.rgba(C.kernel, 0.55 * al); U.covEllipse(ctx, X, Yp, k2 * F.A[3 * q], k2 * F.A[3 * q + 1], k2 * F.A[3 * q + 2], 1); ctx.stroke();
        ctx.lineWidth = 1.3; ctx.strokeStyle = U.rgba('#2fd0a0', al); U.covEllipse(ctx, X, Yp, k2 * mom.cov[3 * q], k2 * mom.cov[3 * q + 1], k2 * mom.cov[3 * q + 2], 1); ctx.stroke();
        const ax = KD * EPS * mom.mean[2 * q] * s, ay = KD * EPS * mom.mean[2 * q + 1] * s;
        if (ax * ax + ay * ay > 2) { ctx.strokeStyle = ctx.fillStyle = U.rgba(C.drift, 0.9 * al); ctx.lineWidth = 1.1; U.arrow(ctx, X, Yp, X + ax, Yp + ay, 3.5); }
      }
      // the selected row
      const i = st.sel, row = i * n, mx = st.rowMax[i] || 1, X0 = sx(c2, F.X[2 * i]), Y0 = sy(c2, F.X[2 * i + 1]);
      for (let j = 0; j < n; j++) { const r = P[row + j] / mx; if (r < 0.02) continue; const X = sx(c2, F.X[2 * j]), Yp = sy(c2, F.X[2 * j + 1]); ctx.strokeStyle = U.rgba(C.kernel, 0.75 * r); ctx.lineWidth = 1 + 1.2 * r; ctx.beginPath(); ctx.moveTo(X0, Y0); ctx.lineTo(X, Yp); ctx.stroke(); }
      for (let j = 0; j < n; j++) { const r = P[row + j] / mx; if (r < 0.02) continue; U.dot(ctx, sx(c2, F.X[2 * j]), sy(c2, F.X[2 * j + 1]), 1.2 + 3.4 * Math.sqrt(r), U.rgba('#ffc233', 0.25 + 0.75 * r)); }
      U.dot(ctx, X0, Y0, 2.6, '#fff');
    });

    // ---------------------------------------------------------------- the surface (right)
    const v3 = U.view3d({ yaw: 0.5, pitch: 0.8 }); let viewR = 1.6;
    const SX = new Float64Array(n), SY = new Float64Array(n), SD = new Float64Array(n);
    const nq = (M - 1) * (M - 1), itemDepth = new Float64Array(nq + n), order = Array.from({ length: nq + n }, (_, i) => i);
    const cell = {}, mp = [0, 0, 0];
    // chart point -> point of the surface (bilinear in the lattice cell), projected to the screen
    function mapPoint(x, y) { N.cellOf(F, x, y, cell); const p = v3.project(N.lerp(Y, 0, 3, cell), N.lerp(Y, 1, 3, cell), N.lerp(Y, 2, 3, cell)); mp[0] = p[0]; mp[1] = p[1]; mp[2] = p[2]; return mp; }
    function ringOnSurface(ctx, cx, cy, a0, a1, a2, scale) {   // the ellipse {x : (x-c)^T (scale^2 a)^-1 (x-c) = 1} carried onto the surface
      const l11 = Math.sqrt(a0), l21 = a1 / l11, l22 = Math.sqrt(Math.max(1e-12, a2 - l21 * l21)), K = 18;
      ctx.beginPath(); for (let k = 0; k <= K; k++) { const t = 2 * Math.PI * k / K, cs = Math.cos(t), sn = Math.sin(t), p = mapPoint(cx + scale * l11 * cs, cy + scale * (l21 * cs + l22 * sn)); if (k) ctx.lineTo(p[0], p[1]); else ctx.moveTo(p[0], p[1]); }
    }
    const BASE = U.hexRgb('#0d1219'), GREEN = U.hexRgb(C.dist), BACK = U.hexRgb('#1c4f66');
    c3.draw((ctx, w, hh) => {
      let rmax = 0; for (let q = 0; q < n; q++) { const r = Math.hypot(Y[3 * q], Y[3 * q + 1], Y[3 * q + 2]); if (r > rmax) rmax = r; }
      const dR = Math.max(1.42, rmax) - viewR; viewR += dR * 0.12; if (Math.abs(dR) > 2e-3) repaint = true; v3.fit(w, hh, viewR);
      for (let q = 0; q < n; q++) { const p = v3.project(Y[3 * q], Y[3 * q + 1], Y[3 * q + 2]); SX[q] = p[0]; SY[q] = p[1]; SD[q] = p[2]; }
      for (let r = 0; r < M - 1; r++) for (let c = 0; c < M - 1; c++) { const q = r * M + c; itemDepth[r * (M - 1) + c] = 0.25 * (SD[q] + SD[q + 1] + SD[q + M] + SD[q + M + 1]); }
      for (let q = 0; q < n; q++) itemDepth[nq + q] = SD[q] + 0.02;
      order.sort((x, y) => itemDepth[x] - itemDepth[y]);
      const i = st.sel, row = i * n, mx = st.rowMax[i] || 1, ks = KD * Math.sqrt(EPS);
      ctx.lineJoin = 'round';
      for (const it of order) {
        if (it < nq) {
          const r = Math.floor(it / (M - 1)), c = it - r * (M - 1), q = r * M + c, q1 = q + 1, q2 = q + M + 1, q3 = q + M;
          // world-space normal for shading, screen-space winding for front/back
          const ax = Y[3 * q2] - Y[3 * q], ay = Y[3 * q2 + 1] - Y[3 * q + 1], az = Y[3 * q2 + 2] - Y[3 * q + 2], bx = Y[3 * q3] - Y[3 * q1], by = Y[3 * q3 + 1] - Y[3 * q1 + 1], bz = Y[3 * q3 + 2] - Y[3 * q1 + 2];
          let nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx; const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
          const lam = Math.abs(-0.62 * nx + 0.33 * ny + 0.71 * nz), bright = lam * Math.sqrt(lam);   // one fixed light, from the side
          const wind = (SX[q2] - SX[q]) * (SY[q3] - SY[q1]) - (SY[q2] - SY[q]) * (SX[q3] - SX[q1]);
          const hue = wind >= 0 ? GREEN : BACK, t = 0.05 + 0.62 * bright;
          ctx.fillStyle = 'rgb(' + Math.round(BASE[0] + (hue[0] - BASE[0]) * t) + ',' + Math.round(BASE[1] + (hue[1] - BASE[1]) * t) + ',' + Math.round(BASE[2] + (hue[2] - BASE[2]) * t) + ')';
          ctx.strokeStyle = U.rgba(C.dist, 0.5); ctx.lineWidth = 0.7;
          ctx.beginPath(); ctx.moveTo(SX[q], SY[q]); ctx.lineTo(SX[q1], SY[q1]); ctx.lineTo(SX[q2], SY[q2]); ctx.lineTo(SX[q3], SY[q3]); ctx.closePath(); ctx.fill(); ctx.stroke();
        } else {
          const q = it - nq, r = P[row + q] / mx;
          if (sub(q)) { ctx.strokeStyle = U.rgba(C.kernel, 0.85); ctx.lineWidth = 1.05; ringOnSurface(ctx, F.X[2 * q], F.X[2 * q + 1], F.A[3 * q], F.A[3 * q + 1], F.A[3 * q + 2], ks); ctx.stroke(); }
          if (r >= 0.02) U.dot(ctx, SX[q], SY[q], 1.2 + 3.4 * Math.sqrt(r), U.rgba('#ffc233', 0.25 + 0.75 * r));
        }
      }
      // the straight chart line (dashed) and the shortest path, carried onto the surface
      const xa = F.X[2 * st.a], ya = F.X[2 * st.a + 1], xb = F.X[2 * st.b], yb = F.X[2 * st.b + 1];
      ctx.setLineDash([4, 4]); ctx.strokeStyle = U.rgba('#8fe8cf', 0.8); ctx.lineWidth = 1.2; ctx.beginPath();
      for (let k = 0; k <= 40; k++) { const p = mapPoint(xa + (xb - xa) * k / 40, ya + (yb - ya) * k / 40); if (k) ctx.lineTo(p[0], p[1]); else ctx.moveTo(p[0], p[1]); } ctx.stroke(); ctx.setLineDash([]);
      ctx.strokeStyle = '#8fe8cf'; ctx.lineWidth = 2.6; ctx.beginPath(); for (let k = 0; 2 * k < st.taut.length; k++) { const p = mapPoint(st.taut[2 * k], st.taut[2 * k + 1]); if (k) ctx.lineTo(p[0], p[1]); else ctx.moveTo(p[0], p[1]); } ctx.stroke();
      for (const [q, name] of [[st.a, 'A'], [st.b, 'B']]) { U.dot(ctx, SX[q], SY[q], 6.5, '#8fe8cf', '#0b0f15'); U.label(ctx, name, SX[q], SY[q] + 3.5, { align: 'center', size: 9.5, weight: 800, color: '#06110d', halo: false }); }
      // walkers and the selected step at full size
      ctx.fillStyle = U.rgba(C.kernel, 0.8);
      for (let k = 0; k < NW; k++) { const p = mapPoint(walkers[2 * k], walkers[2 * k + 1]); ctx.beginPath(); ctx.arc(p[0], p[1], 1.25, 0, 6.2832); ctx.fill(); }
      const cx = F.X[2 * i] + (st.drift ? EPS * F.B[2 * i] : 0), cy = F.X[2 * i + 1] + (st.drift ? EPS * F.B[2 * i + 1] : 0);
      ctx.strokeStyle = C.kernel; ctx.lineWidth = 1.8; ringOnSurface(ctx, cx, cy, F.A[3 * i], F.A[3 * i + 1], F.A[3 * i + 2], SIG0); ctx.stroke();
      ctx.strokeStyle = U.rgba(C.kernel, 0.7); ctx.lineWidth = 0.9; ringOnSurface(ctx, cx, cy, F.A[3 * i], F.A[3 * i + 1], F.A[3 * i + 2], 2 * SIG0); ctx.stroke();
      U.dot(ctx, SX[i], SY[i], 2.6, '#fff');
    });
    v3.orbit(c3);

    // ---------------------------------------------------------------- pointer
    let brushAt = null, painting = false, dragHandle = null, lastP = null, dir = [0, 0];
    const select = (q) => { if (q !== st.sel) { st.sel = q; restartWalkers(); c2.redraw(); } };
    const nearHandle = (p) => { for (const k of ['a', 'b']) { const q = st[k]; if (Math.hypot(p.x - sx(c1, F.X[2 * q]), p.y - sy(c1, F.X[2 * q + 1])) < (U.TOUCH ? 20 : 12)) return k; } return null; };
    c1.pointer({
      hover: (p) => { const xy = toChart(c1, p); brushAt = xy; repaint = true; c1.cv.style.cursor = nearHandle(p) ? 'grab' : 'crosshair'; select(nodeAt(xy[0], xy[1])); },
      leave: () => { brushAt = null; repaint = true; },
      down: (p) => { repaint = true; const xy = toChart(c1, p); dragHandle = nearHandle(p); painting = !dragHandle; brushAt = painting ? xy : null; lastP = xy; dir = [0, 0]; if (painting) select(nodeAt(xy[0], xy[1])); },
      move: (p) => {
        const xy = toChart(c1, p);
        if (dragHandle) { const q = nodeAt(xy[0], xy[1]); if (q !== st[dragHandle] && q !== st[dragHandle === 'a' ? 'b' : 'a']) { st[dragHandle] = q; geodesic(); c2.redraw(); } return; }
        const dx = xy[0] - lastP[0], dy = xy[1] - lastP[1], l = Math.hypot(dx, dy);
        if (l > 0.015) { const ux = dx / l, uy = dy / l; dir = (dir[0] || dir[1]) ? [0.6 * dir[0] + 0.4 * ux, 0.6 * dir[1] + 0.4 * uy] : [ux, uy]; const dl = Math.hypot(dir[0], dir[1]) || 1; dir = [dir[0] / dl, dir[1] / dl]; lastP = xy; }
        brushAt = xy; repaint = true; select(nodeAt(xy[0], xy[1]));
      },
      up: () => { painting = false; dragHandle = null; if (U.TOUCH) brushAt = null; repaint = true; },
    });
    c2.pointer({ hover: (p) => { const xy = toChart(c2, p); select(nodeAt(xy[0], xy[1])); }, down: (p) => { const xy = toChart(c2, p); select(nodeAt(xy[0], xy[1])); }, move: (p) => { const xy = toChart(c2, p); select(nodeAt(xy[0], xy[1])); } });

    // ---------------------------------------------------------------- the loop
    loadPreset(st.preset); recompute();
    let fitTick = 0;
    U.loop((dt) => {
      if (painting && brushAt) paint(brushAt[0], brushAt[1], dt, dir[0], dir[1]);
      if (st.dirty) recompute();
      if (st.unsettled) {
        const K = painting ? 10 : 26; let mv = 0; repaint = true;
        for (let s = 0; s < K; s++) mv = N.relaxSweep(Y, E2, adj2, n, W2, SOR, (st.sweeps + s) & 1);
        st.sweeps += K; N.centre3(Y, n);
        if (!painting && (mv < 3e-6 || st.sweeps > 7000)) st.unsettled = false;
        if ((fitTick++ % 6) === 0 || !st.unsettled) { st.strain = N.strain(Y, E2); showFit(); }
      }
      if (!U.REDUCED) {
        if (wPhase === 0) { const d = Math.min(EPS - wt, EPS * dt / PUFF_T); if (d > 0) { N.stepWalkers(F, walkers, NW, d, st.drift, rand.normal); wt += d; } if (wt >= EPS - 1e-12) { wPhase = 1; wt = 0; } }
        else { wt += dt; if (wt > HOLD_T) restartWalkers(); }
      }
      else if (puffStale) restartWalkers();      // reduced motion: the static puff must follow the edited field
      if (!U.REDUCED || repaint) { repaint = false; st.draws++; c1.redraw(); c3.redraw(); }   // walkers animate unless motion is reduced
    });
    // hooks for the self-tests and for scripted screenshots
    body.gg = { st, F, P, mom, getY: () => Y, paint, loadPreset, recompute, select, constants: { M, EPS, SIG0, KD } };
  },
});

// ====================================================================== self-tests (run by ?selftest=1)
if (typeof GGUI !== 'undefined') (() => {
  const N = GGEllipses, M = 21, EPS = (1.4 * 2 / (M - 1)) ** 2, KEYS = ['flat', 'stretch', 'mountain', 'sphere', 'poincare'];
  const field = (key, omega) => { const F = N.makeField(M), Y = N.applyPreset(F, key); N.setDrift(F, omega || 0); return { F, Y }; };
  const median = (v) => { v.sort((a, b) => a - b); return v[v.length >> 1]; };

  GGUI.addTest('ellipses: row moments of both kernels match the numpy reference (two hills)', (fx) => {
    const ref = fx.ellipses; if (!ref) return { ok: false, detail: 'no fixture' };
    const { F } = field('mountain', ref.omega), P = new Float64Array(F.n * F.n); let worst = 0;
    for (const mode of ['noise', 'affinity']) for (const drift of [false, true]) {
      N.buildKernel(F, EPS, mode, drift, P); const mom = N.rowMoments(F, P, EPS);
      for (const r of ref.rows) if (r.mode === mode && r.drift === drift) for (let k = 0; k < 3; k++) { if (k < 2) worst = Math.max(worst, Math.abs(mom.mean[2 * r.q + k] - r.mean[k])); worst = Math.max(worst, Math.abs(mom.cov[3 * r.q + k] - r.cov[k])); }
    }
    return { ok: worst < 1e-6, detail: ref.rows.length + ' rows, largest difference ' + worst.toExponential(1) };
  });

  GGUI.addTest('ellipses: a noise-step row reads back a (spread) and b (mean hop) on every preset', () => {
    let worstMed = 0, worstMax = 0, worstDrift = 0;
    for (const key of KEYS) for (const drift of [false, true]) {
      const { F } = field(key, 6), P = new Float64Array(F.n * F.n); N.buildKernel(F, EPS, 'noise', drift, P); const mom = N.rowMoments(F, P, EPS), ce = [], de = [];
      for (let q = 0; q < F.n; q++) { if (N.nearWall(F, q, EPS, drift, 2.5)) continue; ce.push(N.symRelErr(mom.cov, F.A, q)); de.push(Math.hypot(mom.mean[2 * q] - (drift ? F.B[2 * q] : 0), mom.mean[2 * q + 1] - (drift ? F.B[2 * q + 1] : 0))); }
      worstMax = Math.max(worstMax, Math.max(...ce)); worstMed = Math.max(worstMed, median(ce)); worstDrift = Math.max(worstDrift, median(de));
    }
    return { ok: worstMed < 0.005 && worstMax < 0.05 && worstDrift < 0.02, detail: 'rows with no wall within 2.5 s.d.: spread error median ' + (100 * worstMed).toFixed(2) + '%, max ' + (100 * worstMax).toFixed(1) + '%; drift error median ' + worstDrift.toFixed(4) };
  });

  GGUI.addTest('ellipses: the exact two-hills surface is a near fixed point of the spring relaxation', () => {
    const { F, Y } = field('mountain'), E = N.latticeEdges(M, 2), adj = N.adjacency(F.n, E); N.edgeLengths(F, E); N.centre3(Y, F.n);
    const Y0 = Y.slice(), s0 = N.strain(Y, E); for (let s = 0; s < 600; s++) N.relaxSweep(Y, E, adj, F.n, 0.1, 1.5, s & 1); N.centre3(Y, F.n);
    const R = GG.procrustes(Y, Y0, F.n, 3); let d2 = 0; for (let k = 0; k < Y0.length; k++) d2 += (R[k] - Y0[k]) ** 2;
    const rms = Math.sqrt(d2 / F.n) / F.h, s1 = N.strain(Y, E);
    return { ok: rms < 0.2 && s1 < 0.02 && s0 < 0.02, detail: '600 sweeps move nodes by rms ' + rms.toFixed(3) + ' lattice spacings; edge-length misfit ' + (100 * s0).toFixed(2) + '% -> ' + (100 * s1).toFixed(2) + '%' };
  });

  GGUI.addTest('ellipses: A -> B geodesic lengths match exact values on all five presets', (fx) => {
    const ref = fx.ellipses && fx.ellipses.geodesic; if (!ref) return { ok: false, detail: 'no fixture' };
    const E = N.latticeEdges(M, 3), out = []; let worst = 0, worstGraph = 0;
    for (const key of KEYS) {
      const { F } = field(key), adj = N.adjacency(F.n, E), at = (p) => Math.round((p[1] + 1) / F.h) * M + Math.round((p[0] + 1) / F.h); N.edgeLengths(F, E);
      const sp = N.shortestPath(F.n, E, adj, at(ref.A), at(ref.B)), tp = N.tautPath(F, sp.path), e = tp.length / ref[key] - 1;
      worst = Math.max(worst, Math.abs(e)); worstGraph = Math.max(worstGraph, Math.abs(sp.length / ref[key] - 1)); out.push(key + ' ' + tp.length.toFixed(4) + ' (' + (100 * e).toFixed(2) + '%)');
    }
    return { ok: worst < 0.006 && worstGraph < 0.015, detail: out.join(', ') + '; raw lattice path within ' + (100 * worstGraph).toFixed(1) + '%' };
  });

  GGUI.addTest('ellipses: the affinity kernel carries the predicted drift (1/2) div a + (1/4) a grad log det a', (fx) => {
    const ref = fx.ellipses && fx.ellipses.affinity && fx.ellipses.affinity[0]; if (!ref) return { ok: false, detail: 'no fixture' };
    const { F } = field('mountain'), P = new Float64Array(F.n * F.n), q = Math.round((ref.x[1] + 1) / F.h) * M + Math.round((ref.x[0] + 1) / F.h);
    N.buildKernel(F, EPS, 'affinity', false, P); const mom = N.rowMoments(F, P, EPS), m = [mom.mean[2 * q], mom.mean[2 * q + 1]], c = ref.quadrature[0].mean, f = ref.formula;
    const dq = Math.hypot(m[0] - c[0], m[1] - c[1]), df = Math.hypot(m[0] - f[0], m[1] - f[1]), nf = Math.hypot(f[0], f[1]), last = ref.quadrature[ref.quadrature.length - 1];
    return { ok: dq < 0.01 * nf && df < 0.35 * nf && last.err < 0.02 * nf, detail: 'lattice row (' + m.map((v) => v.toFixed(3)) + ') vs continuum integral at the same step: off by ' + dq.toExponential(1) + '; vs small-step formula (' + f.map((v) => v.toFixed(3)) + '): off by ' + (100 * df / nf).toFixed(0) + '% at this step, ' + (100 * last.err / nf).toFixed(1) + '% at step/' + last.eps_over + ' (numpy)' };
  });
})();
