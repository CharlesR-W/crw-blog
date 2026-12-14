/* Stage 6 "dictionary": the objects of differential geometry, each with its recipe on a graph.
   A Rosetta table (smooth symbol | graph recipe) whose rows are lenses on one graph view.

   GGDict (pure numerics, no DOM; also loadable from node with global.GG set) builds the preset graphs and computes
   the quantities; the GGUI.register call at the bottom is the interface. */
const GGDict = (() => {
  'use strict';
  const Z = (n) => new Float64Array(n);

  // ------------------------------------------------------------------ preset graphs
  // A preset is { id, n, pos: Float64Array(n*3), g (unit weights, unit lengths), faces: [{ v: [node ids in cyclic order], open: bool }],
  //   full: Uint8Array(n) (1 if the node has all the neighbours it would have without the patch boundary), is3d }.
  function finish(p) {
    const E = GG.edgeList(p.g); p.edges = E; p.m = E.length; p.eid = new Map(); E.forEach((e, k) => p.eid.set(e[0] + ',' + e[1], k));
    p.deg = Z(p.n); for (let i = 0; i < p.n; i++) p.deg[i] = p.g.nbr[i].length;
    p.hop = GG.allPairs(p.g, false);
    return p;
  }
  const edgeId = (p, a, b) => p.eid.get(a < b ? a + ',' + b : b + ',' + a);
  function triangles(g) { // all 3-cliques, each once, as [a < b < c]
    const T = [];
    for (let a = 0; a < g.n; a++) for (const b of g.nbr[a]) if (b > a) for (const c of g.nbr[b]) if (c > b && g.nbr[a].indexOf(c) >= 0) T.push([a, b, c]);
    return T;
  }
  // Triangular-lattice patch: axial coordinates (a, b) with hex norm max(|a|,|b|,|a+b|) <= R; nodes with hex norm <= hole removed.
  function triPatch(R, hole) {
    const id = new Map(), pts = [], hn = (a, b) => Math.max(Math.abs(a), Math.abs(b), Math.abs(a + b));
    for (let a = -R; a <= R; a++) for (let b = -R; b <= R; b++) { const h = hn(a, b); if (h <= R && h > hole) { id.set(a + ',' + b, pts.length); pts.push([a, b]); } }
    const n = pts.length, g = GG.emptyGraph(n), pos = Z(n * 3), full = new Uint8Array(n);
    pts.forEach(([a, b], i) => {
      pos[3 * i] = (a + b / 2) / R; pos[3 * i + 1] = (b * Math.sqrt(3) / 2) / R;
      for (const [da, db] of [[1, 0], [0, 1], [-1, 1]]) { const j = id.get((a + da) + ',' + (b + db)); if (j !== undefined) GG.addEdge(g, i, j, 1, 1); }
    });
    for (let i = 0; i < n; i++) full[i] = g.nbr[i].length === 6 ? 1 : 0;
    const faces = triangles(g).map((v) => ({ v, open: false }));
    if (hole >= 0) { // the rim of the hole, in cyclic order, as one polygonal face that starts open
      const rim = []; pts.forEach(([a, b], i) => { if (hn(a, b) === hole + 1) rim.push(i); });
      rim.sort((i, j) => Math.atan2(pos[3 * i + 1], pos[3 * i]) - Math.atan2(pos[3 * j + 1], pos[3 * j]));
      faces.push({ v: rim, open: true, hole: true });
    }
    return finish({ id: hole >= 0 ? 'annulus' : 'flat', n, pos, g, faces, full, is3d: false });
  }
  // Icosahedron with each face cut into freq^2 triangles and pushed out to the unit sphere: twelve nodes of degree 5, the rest degree 6.
  function icosphere(freq) {
    const t = (1 + Math.sqrt(5)) / 2, V0 = [[-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0], [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t], [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1]];
    const F0 = [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8], [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]];
    const id = new Map(), P = [], tris = [];
    const node = (x, y, z) => { const r = Math.hypot(x, y, z); x /= r; y /= r; z /= r; const key = Math.round(x * 1e5) + ',' + Math.round(y * 1e5) + ',' + Math.round(z * 1e5); let k = id.get(key); if (k === undefined) { k = P.length; id.set(key, k); P.push([x, y, z]); } return k; };
    for (const [A, B, C] of F0) {
      const a = V0[A], b = V0[B], c = V0[C], at = (i, j) => { const k = freq - i - j; return node(i * a[0] + j * b[0] + k * c[0], i * a[1] + j * b[1] + k * c[1], i * a[2] + j * b[2] + k * c[2]); };
      for (let i = 0; i < freq; i++) for (let j = 0; j < freq - i; j++) { tris.push([at(i, j), at(i + 1, j), at(i, j + 1)]); if (i + j < freq - 1) tris.push([at(i + 1, j), at(i + 1, j + 1), at(i, j + 1)]); }
    }
    const n = P.length, g = GG.emptyGraph(n), pos = Z(n * 3); P.forEach((p, i) => { pos[3 * i] = p[0]; pos[3 * i + 1] = p[1]; pos[3 * i + 2] = p[2]; });
    for (const [a, b, c] of tris) { GG.addEdge(g, a, b, 1, 1); GG.addEdge(g, b, c, 1, 1); GG.addEdge(g, a, c, 1, 1); }
    return finish({ id: 'sphere', n, pos, g, faces: tris.map((v) => ({ v, open: false })), full: new Uint8Array(n).fill(1), is3d: true });
  }
  // Hyperbolic tilings in the Poincare disc, grown from the centre by isometries z -> (a z + b) / (conj(b) z + conj(a)), stored [ar, ai, br, bi].
  const mob = (M, N) => [M[0] * N[0] - M[1] * N[1] + M[2] * N[2] + M[3] * N[3], M[0] * N[1] + M[1] * N[0] - M[2] * N[3] + M[3] * N[2],
    M[0] * N[2] - M[1] * N[3] + M[2] * N[0] + M[3] * N[1], M[0] * N[3] + M[1] * N[2] - M[2] * N[1] + M[3] * N[0]];
  const mobAt = (M, x, y) => { const nr = M[0] * x - M[1] * y + M[2], ni = M[0] * y + M[1] * x + M[3], dr = M[2] * x + M[3] * y + M[0], di = M[2] * y - M[3] * x - M[1], q = dr * dr + di * di; return [(nr * dr + ni * di) / q, (ni * dr - nr * di) / q]; };
  const rot = (th) => [Math.cos(th / 2), Math.sin(th / 2), 0, 0];
  // Centres of the order-7 triangular tiling {3,7} out to `depth` rings, with the isometry carrying the origin to each.
  function tiling37(depth) {
    const c = Math.cos(2 * Math.PI / 7), s = Math.acosh(c / (1 - c)), r = Math.tanh(s / 2), q = 1 / Math.sqrt(1 - r * r), step = mob([q, 0, r * q, 0], rot(Math.PI));
    const key = (z) => Math.round(z[0] * 1e5) + ',' + Math.round(z[1] * 1e5), id = new Map([['0,0', 0]]), nodes = [{ M: [1, 0, 0, 0], z: [0, 0], ring: 0 }];
    for (let h = 0; h < nodes.length; h++) {
      const u = nodes[h]; if (u.ring === depth) continue;
      for (let k = 0; k < 7; k++) { const M = mob(mob(u.M, rot(2 * Math.PI * k / 7)), step), z = mobAt(M, 0, 0), kk = key(z); if (!id.has(kk)) { id.set(kk, nodes.length); nodes.push({ M, z, ring: u.ring + 1 }); } }
    }
    return { nodes, id, key, r };
  }
  function hyperbolic37(depth) { // seven triangles round every node
    const T = tiling37(depth), n = T.nodes.length, g = GG.emptyGraph(n), pos = Z(n * 3), full = new Uint8Array(n);
    T.nodes.forEach((u, i) => {
      pos[3 * i] = u.z[0]; pos[3 * i + 1] = u.z[1];
      for (let k = 0; k < 7; k++) { const a = 2 * Math.PI * k / 7, j = T.id.get(T.key(mobAt(u.M, T.r * Math.cos(a), T.r * Math.sin(a)))); if (j !== undefined) GG.addEdge(g, i, j, 1, 1); }
    });
    for (let i = 0; i < n; i++) full[i] = g.nbr[i].length === 7 ? 1 : 0;
    return finish({ id: 'hyp', n, pos, g, faces: triangles(g).map((v) => ({ v, open: false })), full, is3d: false });
  }
  function heptagons(depth) { // the dual tiling {7,3}: heptagons, three at every node
    const T = tiling37(depth), rho = Math.tanh(Math.acosh(1 / (Math.tan(Math.PI / 7) * Math.tan(Math.PI / 3))) / 2), id = new Map(), P = [], faces = [];
    for (const u of T.nodes) {
      const cyc = [];
      for (let k = 0; k < 7; k++) { const a = Math.PI / 7 + 2 * Math.PI * k / 7, z = mobAt(u.M, rho * Math.cos(a), rho * Math.sin(a)), kk = T.key(z); let j = id.get(kk); if (j === undefined) { j = P.length; id.set(kk, j); P.push(z); } cyc.push(j); }
      faces.push({ v: cyc, open: false });
    }
    const n = P.length, g = GG.emptyGraph(n), pos = Z(n * 3), full = new Uint8Array(n); P.forEach((z, i) => { pos[3 * i] = z[0]; pos[3 * i + 1] = z[1]; });
    for (const f of faces) for (let k = 0; k < 7; k++) GG.addEdge(g, f.v[k], f.v[(k + 1) % 7], 1, 1);
    for (let i = 0; i < n; i++) full[i] = g.nbr[i].length === 3 ? 1 : 0;
    return finish({ id: 'hept', n, pos, g, faces, full, is3d: false });
  }
  // Trivalent tree: every node has three neighbours until the leaves at `depth`.
  function tree(depth) {
    const par = [-1], dep = [0], kids = [[]];
    for (let h = 0; h < par.length; h++) { if (dep[h] === depth) continue; const k = h === 0 ? 3 : 2; for (let q = 0; q < k; q++) { kids[h].push(par.length); par.push(h); dep.push(dep[h] + 1); kids.push([]); } }
    const n = par.length, g = GG.emptyGraph(n), pos = Z(n * 3), full = new Uint8Array(n), ang = Z(n); let leaf = 0, leaves = 0;
    for (let i = 0; i < n; i++) if (!kids[i].length) leaves++;
    const place = (i) => { if (!kids[i].length) { ang[i] = 2 * Math.PI * (leaf++ + 0.5) / leaves; } else { let s = 0; for (const k of kids[i]) { place(k); s += ang[k]; } ang[i] = s / kids[i].length; } };
    place(0);
    for (let i = 0; i < n; i++) { const rad = Math.pow(dep[i] / depth, 0.85) * 0.97; pos[3 * i] = rad * Math.cos(ang[i]); pos[3 * i + 1] = rad * Math.sin(ang[i]); if (i) GG.addEdge(g, i, par[i], 1, 1); }
    for (let i = 0; i < n; i++) full[i] = g.nbr[i].length === 3 ? 1 : 0;
    return finish({ id: 'tree', n, pos, g, faces: [], full, is3d: false });
  }
  const PRESETS = { flat: () => triPatch(5, -1), sphere: () => icosphere(3), hyp: () => hyperbolic37(3), hept: () => heptagons(2), tree: () => tree(5), annulus: () => triPatch(5, 1) };

  // ------------------------------------------------------------------ functions, gradient, carre du champ, Laplacian (walk P = D^-1 W)
  function gamma(p, f, h) { h = h || f; const out = Z(p.n); for (let i = 0; i < p.n; i++) { let s = 0; for (const j of p.g.nbr[i]) s += (f[j] - f[i]) * (h[j] - h[i]); out[i] = 0.5 * s / p.deg[i]; } return out; }
  function laplace(p, f) { const out = Z(p.n); for (let i = 0; i < p.n; i++) { let s = 0; for (const j of p.g.nbr[i]) s += f[j] - f[i]; out[i] = s / p.deg[i]; } return out; }
  // Eigenfunctions of the walk: P phi = (1 - lambda) phi, from the symmetric matrix D^-1/2 W D^-1/2.  Returns { lam (ascending), phi(k) }.
  function modes(p) {
    if (p._modes) return p._modes;
    const n = p.n, S = Z(n * n); for (let i = 0; i < n; i++) for (const j of p.g.nbr[i]) S[i * n + j] = 1 / Math.sqrt(p.deg[i] * p.deg[j]);
    const E = GG.symEig(S, n);
    return (p._modes = { lam: Array.from(E.vals, (v) => 1 - v), phi(k) { const f = Z(n); let mx = 0; for (let i = 0; i < n; i++) { f[i] = E.vecs[i * n + k] / Math.sqrt(p.deg[i]); mx = Math.max(mx, Math.abs(f[i])); } for (let i = 0; i < n; i++) f[i] /= mx; return f; } });
  }

  // ------------------------------------------------------------------ distance and heat
  // Row `src` of the heat kernel e^{t(P-I)} = e^-t sum_m t^m P^m / m!  (all terms positive, so tiny entries are computed without cancellation).
  function walkPowers(p, src, M) { const rows = [Z(p.n)]; rows[0][src] = 1; for (let m = 1; m <= M; m++) { const a = rows[m - 1], b = Z(p.n); for (let i = 0; i < p.n; i++) if (a[i] !== 0) { const q = a[i] / p.deg[i]; for (const j of p.g.nbr[i]) b[j] += q; } rows.push(b); } return rows; }
  function heatAt(rows, j, t) { let s = 0, c = Math.exp(-t); for (let m = 0; m < rows.length; m++) { s += c * rows[m][j]; c *= t / (m + 1); } return s; }

  // ------------------------------------------------------------------ Ollivier-Ricci curvature
  // kappa(x,y) = 1 - W1(mu_x, mu_y) / d(x,y) for an edge, with mu_x uniform on the neighbours of x (idleness 0) and hop-count cost.
  function ollivier(p, x, y) {
    const nx = p.g.nbr[x], ny = p.g.nbr[y], a = nx.length, b = ny.length, C = Z(a * b);
    for (let i = 0; i < a; i++) for (let j = 0; j < b; j++) C[i * b + j] = p.hop[nx[i] * p.n + ny[j]];
    const T = GG.wasserstein1(Z(a).fill(1 / a), Z(b).fill(1 / b), C, a, b);
    return { kappa: 1 - T.cost, W1: T.cost, nx, ny, flow: T.flow, C };
  }
  // The optimal plan is rarely unique. For drawing, pick among the optimal ones the plan with the least sum of squared hops
  // (a small convex tie-break), which moves everything a little rather than a few things far; its cost under C is checked to be W1.
  function plan(p, x, y) {
    const O = ollivier(p, x, y), a = O.nx.length, b = O.ny.length, T = GG.wasserstein1(Z(a).fill(1 / a), Z(b).fill(1 / b), Float64Array.from(O.C, (c) => c + 1e-3 * c * c), a, b);
    let cost = 0; for (let i = 0; i < a * b; i++) cost += T.flow[i] * O.C[i];
    if (Math.abs(cost - O.W1) < 1e-9) O.flow = T.flow;
    return O;
  }
  // An edge shows a curvature only if the patch boundary has not cut its neighbourhood: both ends have all their neighbours.
  // (On these presets that is enough for the value to equal the one in the uncut tiling; ref_dictionary.py checks it on larger patches.)
  const interiorEdge = (p, x, y) => !!(p.full[x] && p.full[y]);
  function curvatures(p) {
    if (p._kappa) return p._kappa;
    const k = Z(p.m), inside = new Uint8Array(p.m);
    p.edges.forEach((e, q) => { inside[q] = interiorEdge(p, e[0], e[1]) ? 1 : 0; k[q] = ollivier(p, e[0], e[1]).kappa; });
    return (p._kappa = { k, inside });
  }

  // ------------------------------------------------------------------ Hodge 1-Laplacian
  // Edges are oriented low index -> high index.  B1 (nodes x edges) is the boundary of an edge; B2 (edges x faces) the boundary of a
  // filled face.  L1 = B1^T B1 + B2 B2^T; its kernel is the space of harmonic edge flows (no sources, no curl round any filled face).
  function hodge(p) {
    const m = p.m, L = Z(m * m), filled = p.faces.filter((f) => !f.open);
    for (let i = 0; i < p.n; i++) { const inc = p.g.nbr[i].map((j) => [edgeId(p, i, j), j > i ? -1 : 1]); for (const [e, s] of inc) for (const [e2, s2] of inc) L[e * m + e2] += s * s2; }
    for (const f of filled) { const b = faceBoundary(p, f); for (const [e, s] of b) for (const [e2, s2] of b) L[e * m + e2] += s * s2; }
    const E = GG.symEig(L, m); let dim = 0; while (dim < m && Math.abs(E.vals[m - 1 - dim]) < 1e-8) dim++;
    return { E, dim, m, filled: filled.length };
  }
  function faceBoundary(p, f) { const b = [], k = f.v.length; for (let q = 0; q < k; q++) { const a = f.v[q], c = f.v[(q + 1) % k]; b.push([edgeId(p, a, c), a < c ? 1 : -1]); } return b; }
  // The harmonic part of a circulation round `face` (or, without one, the first kernel vector), scaled to max |h| = 1.  null if there is none.
  function harmonicFlow(p, H, face) {
    if (!H.dim) return null;
    const m = H.m, h = Z(m);
    if (face) { const c = Z(m); for (const [e, s] of faceBoundary(p, face)) c[e] += s; for (let q = 0; q < H.dim; q++) { const col = m - 1 - q; let a = 0; for (let e = 0; e < m; e++) a += H.E.vecs[e * m + col] * c[e]; for (let e = 0; e < m; e++) h[e] += a * H.E.vecs[e * m + col]; } }
    let mx = 0; for (let e = 0; e < m; e++) mx = Math.max(mx, Math.abs(h[e]));
    if (mx < 1e-9) { for (let e = 0; e < m; e++) h[e] = H.E.vecs[e * m + m - 1]; mx = 0; for (let e = 0; e < m; e++) mx = Math.max(mx, Math.abs(h[e])); }
    for (let e = 0; e < m; e++) h[e] /= mx;
    return h;
  }

  // The same two things without the dense eigenproblem (used by the interface; the self-test checks them against hodge()):
  // b1 = #edges - rank(B1) - rank(B2), and the harmonic part of an edge flow c is what is left after removing its gradient part
  // B1^T x and its curl part B2 y (two small least-squares problems, solved by conjugate gradients).
  function rankOf(A, r, c) { let rk = 0; for (let col = 0; col < c && rk < r; col++) { let piv = rk; for (let i = rk + 1; i < r; i++) if (Math.abs(A[i * c + col]) > Math.abs(A[piv * c + col])) piv = i; if (Math.abs(A[piv * c + col]) < 1e-9) continue; if (piv !== rk) for (let j = 0; j < c; j++) { const t = A[rk * c + j]; A[rk * c + j] = A[piv * c + j]; A[piv * c + j] = t; } for (let i = rk + 1; i < r; i++) { const m = A[i * c + col] / A[rk * c + col]; if (m !== 0) for (let j = col; j < c; j++) A[i * c + j] -= m * A[rk * c + j]; } rk++; } return rk; }
  function betti1(p) {
    const filled = p.faces.filter((f) => !f.open), B2 = Z(filled.length * p.m);
    filled.forEach((f, k) => { for (const [e, s] of faceBoundary(p, f)) B2[k * p.m + e] += s; });
    return p.m - (p.n - GG.components(p.g).count) - rankOf(B2, filled.length, p.m);
  }
  function cg(apply, b, n) { const x = Z(n), r = Float64Array.from(b), d = Float64Array.from(b); let rr = GG.dot(r, r); const stop = 1e-24 * (rr + 1e-300); for (let it = 0; it < 4 * n + 50 && rr > stop; it++) { const Ad = apply(d), al = rr / GG.dot(d, Ad); for (let i = 0; i < n; i++) { x[i] += al * d[i]; r[i] -= al * Ad[i]; } const r2 = GG.dot(r, r); for (let i = 0; i < n; i++) d[i] = r[i] + (r2 / rr) * d[i]; rr = r2; } return x; }
  function harmonicPart(p, c) {
    const m = p.m, n = p.n, E = p.edges, fb = p.faces.filter((f) => !f.open).map((f) => faceBoundary(p, f)), F = fb.length;
    const d0 = (x) => { const y = Z(m); for (let e = 0; e < m; e++) y[e] = x[E[e][1]] - x[E[e][0]]; return y; };          // B1^T
    const div = (y) => { const x = Z(n); for (let e = 0; e < m; e++) { x[E[e][1]] += y[e]; x[E[e][0]] -= y[e]; } return x; };  // B1
    const curl = (y) => { const z = Z(F); for (let k = 0; k < F; k++) { let s = 0; for (const [e, sg] of fb[k]) s += sg * y[e]; z[k] = s; } return z; }; // B2^T
    const d1t = (z) => { const y = Z(m); for (let k = 0; k < F; k++) for (const [e, sg] of fb[k]) y[e] += sg * z[k]; return y; };               // B2
    const g = d0(cg((x) => div(d0(x)), div(c), n)), r = F ? d1t(cg((z) => curl(d1t(z)), curl(c), F)) : Z(m), h = Z(m);
    for (let e = 0; e < m; e++) h[e] = c[e] - g[e] - r[e];
    return h;
  }
  function faceCirculation(p, f) { const c = Z(p.m); for (const [e, s] of faceBoundary(p, f)) c[e] += s; return c; }

  // ------------------------------------------------------------------ growth of spheres
  function shells(p, src) { const S = []; for (let j = 0; j < p.n; j++) { const d = p.hop[src * p.n + j]; if (isFinite(d)) S[d] = (S[d] || 0) + 1; } return S; }

  // Shell growth gives a dimension only where it is a power law. est[k] = 1 + the log-log slope between shells k+1 and k+2,
  // over the shells 1..rOk that the patch boundary has not cut. The scaling range is the run of shells from r = 1 whose
  // estimates stay within 0.1 of the first; it counts as a power law only if it holds three shells or more.
  function scaling(shell, rOk) {
    const est = [], ratio = []; for (let r = 2; r <= rOk; r++) { est.push(1 + Math.log(shell[r] / shell[r - 1]) / Math.log(r / (r - 1))); ratio.push(shell[r] / shell[r - 1]); }
    let q = 0, dim = 0; while (q < est.length && Math.abs(est[q] - est[0]) <= 0.1) dim += est[q++];
    let rising = est.length >= 2, steady = ratio.length >= 3; for (let k = 1; k < est.length; k++) { if (!(est[k] > est[k - 1] + 0.05)) rising = false; if (Math.abs(ratio[k] - ratio[1]) > 0.02) steady = false; }
    return { est, ratio, power: q >= 2, upto: q + 1, dim: q ? dim / q : NaN, rising, factor: steady && ratio[1] > 1.05 ? ratio[1] : 0 };
  }

  return { PRESETS, triPatch, icosphere, hyperbolic37, heptagons, tree, triangles, edgeId, gamma, laplace, modes, walkPowers, heatAt, ollivier, plan, interiorEdge, curvatures, hodge, faceBoundary, harmonicFlow, betti1, harmonicPart, faceCirculation, shells, scaling };
})();
if (typeof module !== 'undefined' && module.exports) module.exports = GGDict;

if (typeof GGUI !== 'undefined') GGUI.register({
  id: 'dictionary', num: 6, eyebrow: 'the dictionary', title: 'A dictionary: geometry without coordinates',
  lede: 'Each object of differential geometry has a recipe that needs only the graph (who is joined to whom, and how strongly) plus, for the last row, a choice of which faces are filled. Every row below is a lens on the same graph.',
  tryHtml: 'click down the rows. On the curvature row, switch the graph between flat, sphere and hyperbolic. On the holes row, click a face to open it.',
  lit: ['wp', 'pd', 'pg'],
  foot: 'Walk <i>P</i> = <i>D</i><sup>−1</sup><i>W</i> with unit weights, <i>L</i> = <i>P</i> − <i>I</i>. Γ(<i>f</i>,<i>f</i>) = ½[<i>L</i>(<i>f</i>²) − 2<i>f</i> <i>Lf</i>] holds exactly on any graph. Where the steps from a node are centred (they average to zero) and have covariance ε<i>I</i>, as inside the triangular lattice: <i>Lf</i> ≈ ½ε Δ<i>f</i> and Γ(<i>f</i>,<i>f</i>) ≈ ½ε |∇<i>f</i>|². Off-centre steps add a drift term to <i>L</i>. Curvature is Ollivier’s: μ<sub><i>x</i></sub> is uniform on the neighbours of <i>x</i> (no idleness), cost is the hop count, <i>W</i><sub>1</sub> is the exact optimal transport cost. <i>B</i><sub>1</sub> sends an edge to its two ends, <i>B</i><sub>2</sub> a filled face to its oriented rim; which faces count as filled is not determined by the graph.',
  build(body, sctx) {
    const U = GGUI, C = U.COL, D = GGDict, Z = (n) => new Float64Array(n), fx = (v, d) => (v < 0 ? '−' : '') + Math.abs(v).toFixed(d === undefined ? 2 : d);
    const LENSES = [
      { id: 'f', sym: '<i>f</i>(<i>x</i>)', name: 'function', rec: '<i>f<sub>i</sub></i>: one number on each node', pick: 'node' },
      { id: 'vol', sym: '<i>d</i>vol', name: 'volume', rec: '<i>d<sub>i</sub></i> = Σ<sub><i>j</i></sub> <i>w<sub>ij</sub></i>, the degree', pick: 'node' },
      { id: 'grad', sym: '<i>df</i>, ∇<i>f</i>', name: 'gradient', rec: '<i>f<sub>j</sub></i> − <i>f<sub>i</sub></i> on each edge <i>i</i>→<i>j</i>', pick: 'edge' },
      { id: 'gamma', sym: '|∇<i>f</i>|²', name: 'squared slope', rec: 'Γ(<i>f</i>,<i>f</i>)<sub><i>i</i></sub> = ½ Σ<sub><i>j</i></sub> <i>P<sub>ij</sub></i> (<i>f<sub>j</sub></i> − <i>f<sub>i</sub></i>)²', pick: 'node' },
      { id: 'lap', sym: 'Δ<i>f</i>', name: 'Laplacian', rec: '(<i>Lf</i>)<sub><i>i</i></sub> = Σ<sub><i>j</i></sub> <i>P<sub>ij</sub></i> (<i>f<sub>j</sub></i> − <i>f<sub>i</sub></i>)', pick: 'node' },
      { id: 'dist', sym: '<i>d</i>(<i>x</i>,<i>y</i>)', name: 'distance', rec: 'fewest hops from <i>i</i> to <i>j</i>', pick: 'node' },
      { id: 'dim', sym: 'dim', name: 'dimension', title: 'shell growth', rec: 'shell growth: if #{<i>j</i> : <i>d</i>(<i>i</i>,<i>j</i>) = <i>r</i>} ∝ <i>r</i><sup> <i>s</i></sup>, estimate dim = <i>s</i> + 1', pick: 'node' },
      { id: 'curv', sym: 'Ric', name: 'curvature', rec: 'κ<sub><i>xy</i></sub> = 1 − <i>W</i><sub>1</sub>(μ<sub><i>x</i></sub>, μ<sub><i>y</i></sub>) / <i>d</i>(<i>x</i>,<i>y</i>)', pick: 'edge' },
      { id: 'holes', sym: '<i>H</i><sup>1</sup>', name: 'holes', rec: 'ker(<i>B</i><sub>1</sub><sup>T</sup><i>B</i><sub>1</sub> + <i>B</i><sub>2</sub><i>B</i><sub>2</sub><sup>T</sup>), from the graph <em>and its filled faces</em>', pick: 'face' },
    ];
    const GRAPHS = [['flat', 'flat', 'triangular lattice: six triangles round every node'], ['sphere', 'sphere', 'subdivided icosahedron: five triangles round twelve of the nodes, six round the rest'],
      ['hyp', 'hyperbolic', 'seven triangles round every node, drawn in the Poincaré disc'], ['hept', 'heptagons', 'the dual tiling: heptagons, three at every node'],
      ['tree', 'tree', 'three neighbours everywhere and no cycles'], ['annulus', 'with a hole', 'the flat patch with its middle removed']];
    const NOTE = { flat: 'Six triangles meet at every node.', sphere: 'Five triangles meet at twelve nodes (marked 5), six at the rest. Drag sideways to turn.', hyp: 'Seven triangles meet at every node (Poincaré disc: the rim is far away).',
      hept: 'Heptagons, three at every node.', tree: 'Three neighbours at every node, no cycles.', annulus: 'The flat patch with its middle taken out.' };
    const TITLE = { flat: 'flat patch', sphere: 'sphere', hyp: 'hyperbolic patch', hept: 'heptagon tiling', tree: 'tree', annulus: 'patch with a hole' };
    const S = { lens: 'grad', fKind: 'bump', hoverNode: -1, hoverEdge: -1, T: 0 };
    const q = sctx.params; if (q.get('lens') && LENSES.some((l) => l.id === q.get('lens'))) S.lens = q.get('lens');
    const cache = new Map(), view = U.view3d({ yaw: 0.5, pitch: 0.32 });
    let R0 = 5, p = null, st = null, f = null, Gm = null, Lf = null, mG = 1, mL = 1, SX = Z(0), SY = Z(0), SZ = Z(0), RS = Z(0), scale = 1;

    // ---------------------------------------------------------------- layout
    const tb = U.el('div', { class: 'toolbar' }); body.append(tb);
    const graphSeg = U.seg({ options: GRAPHS, value: GRAPHS.some((g) => g[0] === q.get('graph')) ? q.get('graph') : 'flat', onchange: (v) => { load(v); refresh(); } });
    const fSeg = U.seg({ options: [['bump', 'bump', 'a bump; click a node to move it'], ['slope', 'slope', 'a coordinate: left to right (on the sphere, bottom to top)'], ['mode', 'mode', 'an eigenfunction of the walk: Lf = −λf']], value: S.fKind, onchange: (v) => { S.fKind = v; computeF(); refresh(); } });
    const fLab = U.el('span', { class: 'lab', html: '<i>f</i> =' });
    const gRow = graphSeg.el.lastChild, fRow = fSeg.el.lastChild;
    tb.append(U.el('span', { class: 'lab', text: 'graph' }), gRow, U.el('span', { class: 'sep' }), fLab, fRow);
    const wrap = U.el('div', { class: 'dict' }); body.append(wrap);
    const table = U.el('div', { class: 'dict-table', role: 'group', 'aria-label': 'dictionary rows' });
    table.append(U.el('div', { class: 'dict-head' }, U.el('span', { text: 'on a manifold' }), U.el('span', { text: 'on a graph' })));
    const rowEls = new Map();
    for (const L of LENSES) {
      const b = U.el('button', { class: 'dict-row', type: 'button', onclick: () => { S.lens = L.id; refresh(); } },
        U.el('span', { class: 's', html: L.sym + '<small>' + L.name + '</small>' }), U.el('span', { class: 'g', html: L.rec }));
      rowEls.set(L.id, b); table.append(b);
    }
    const pv = U.panel('', { hue: 'kernel' }); pv.el.classList.add('dict-view');
    const c = U.makeCanvas(pv.body, { aspect: 1 }), tip = U.tooltip(pv.body);
    const detail = U.el('div', { class: 'dict-detail panel' }), read = U.el('div', { class: 'dict-read' }), plotBox = U.el('div', { class: 'dict-plot' });
    detail.append(read, plotBox); const pc = U.makeCanvas(plotBox, { height: 98 });
    wrap.append(table, pv.el, detail);

    // ---------------------------------------------------------------- state per graph
    function unit(P, i) { // layout coordinates in the unit disc of the view, and depth (>= 0: facing the viewer)
      if (!P.is3d) return [P.pos[3 * i], P.pos[3 * i + 1], 1];
      view.cx = 0; view.cy = 0; view.s = 1; const r = view.project(P.pos[3 * i], P.pos[3 * i + 1], P.pos[3 * i + 2]); return [r[0], -r[1], r[2]];
    }
    function pickNode(P, x, y, ok) { let best = -1, bd = Infinity; for (let i = 0; i < P.n; i++) { if (ok && !ok(i)) continue; const u = unit(P, i); if (u[2] < 0) continue; const d = (u[0] - x) * (u[0] - x) + (u[1] - y) * (u[1] - y); if (d < bd) { bd = d; best = i; } } return best; }
    function farthest(P, src) { let b = src, bd = -1; for (let j = 0; j < P.n; j++) { const d = P.hop[src * P.n + j], u = unit(P, j); if (isFinite(d) && (d > bd || (d === bd && u[0] + 0.3 * u[1] > unit(P, b)[0] + 0.3 * unit(P, b)[1]))) { bd = d; b = j; } } return b; }
    function load(id) {
      if (!cache.has(id)) {
        const P = D.PRESETS[id](), K = D.curvatures(P), ui = { openOrder: [] };
        ui.bump = pickNode(P, -0.34, -0.22, (i) => P.full[i]); ui.src = pickNode(P, id === 'annulus' ? -0.5 : 0.04, 0.02, (i) => P.full[i]); ui.target = farthest(P, ui.src);
        let be = -1, bd = Infinity; P.edges.forEach((e, k) => { if (!K.inside[k]) return; const a = unit(P, e[0]), b = unit(P, e[1]); if (a[2] < 0 || b[2] < 0) return; const d = Math.hypot((a[0] + b[0]) / 2 - 0.16, (a[1] + b[1]) / 2 - 0.12) - (id === 'sphere' && Math.abs(K.k[k]) > 1e-9 ? 0.25 : 0); if (d < bd) { bd = d; be = k; } });
        ui.selEdge = be; P.faces.forEach((F, k) => { if (F.open) ui.openOrder.push(k); });
        const cnt = new Map(); for (let i = 0; i < P.n; i++) if (P.full[i]) cnt.set(P.deg[i], (cnt.get(P.deg[i]) || 0) + 1);
        ui.typDeg = [...cnt].sort((a, b) => b[1] - a[1])[0][0]; P.ui = ui; cache.set(id, P);
      }
      p = cache.get(id); st = p.ui; SX = Z(p.n); SY = Z(p.n); SZ = Z(p.n); RS = Z(p.n);
      c.cv.style.touchAction = p.is3d ? 'pan-y' : 'manipulation'; c.cv.style.cursor = p.is3d ? 'grab' : 'default';
      S.hoverNode = S.hoverEdge = -1; computeF(); topology(); heat();
    }
    function computeF() {
      const n = p.n; let g;
      if (S.fKind === 'mode') g = D.modes(p).phi(3);
      else { g = Z(n); for (let i = 0; i < n; i++) { if (S.fKind === 'slope') g[i] = p.pos[3 * i + (p.is3d ? 2 : 0)]; else { const d = p.hop[st.bump * n + i]; g[i] = Math.exp(-d * d / 5); } } }
      f = g; Gm = D.gamma(p, f); Lf = D.laplace(p, f); mG = 1e-12; mL = 1e-12; for (let i = 0; i < n; i++) { mG = Math.max(mG, Gm[i]); mL = Math.max(mL, Math.abs(Lf[i])); }
    }
    function topology() { // b1 and the harmonic flow round the most recently opened face that carries one
      st.b1 = D.betti1(p); st.h = null;
      if (st.b1 > 0) for (let k = st.openOrder.length - 1; k >= 0 && !st.h; k--) { const h = D.harmonicPart(p, D.faceCirculation(p, p.faces[st.openOrder[k]])); let mx = 0; for (const v of h) mx = Math.max(mx, Math.abs(v)); if (mx > 1e-7) { for (let e = 0; e < p.m; e++) h[e] /= mx; st.h = h; } }
    }
    function heat() { let mx = 0; for (let j = 0; j < p.n; j++) { const d = p.hop[st.src * p.n + j]; if (isFinite(d)) mx = Math.max(mx, d); } st.dmax = mx; st.rows = D.walkPowers(p, st.src, mx + 26); st.shell = D.shells(p, st.src);
      let ok = 0; for (;;) { let cut = false; for (let j = 0; j < p.n; j++) if (p.hop[st.src * p.n + j] === ok && !p.full[j]) cut = true; if (cut || ok >= mx) break; ok++; } st.rOk = ok; } // shells 1..rOk are not cut by the patch boundary
    const slopeAt = (j) => Math.log(D.heatAt(st.rows, j, 2e-3) / D.heatAt(st.rows, j, 1e-3)) / Math.LN2;

    // ---------------------------------------------------------------- drawing
    const GREY = [92, 102, 116], KREF = 2 / 3;
    const mixc = (a, b, t) => 'rgb(' + Math.round(a[0] + (b[0] - a[0]) * t) + ',' + Math.round(a[1] + (b[1] - a[1]) * t) + ',' + Math.round(a[2] + (b[2] - a[2]) * t) + ')';
    const kcol = (k) => Math.abs(k) < 1e-9 ? mixc(GREY, GREY, 0) : mixc(GREY, U.hexRgb(k > 0 ? C.points : C.neg), Math.pow(Math.min(1, Math.abs(k) / KREF), 0.4));
    const sgn = (t) => U.div(t, 'points', 'neg');
    function project(w, h) {
      scale = 0.46 * Math.min(w, h) / (p.is3d ? 1.1 : 1.06); const hyper = p.id === 'hyp' || p.id === 'hept', r0 = Math.max(3.6, Math.min(6.5, Math.min(w, h) / 70)); R0 = r0;
      for (let i = 0; i < p.n; i++) { const u = unit(p, i); SX[i] = w / 2 + scale * u[0]; SY[i] = h / 2 - scale * u[1]; SZ[i] = u[2]; RS[i] = r0 * (hyper ? Math.max(0.3, Math.min(1, 1.25 * (1 - u[0] * u[0] - u[1] * u[1]))) : p.id === 'tree' ? 0.8 : 1); }
    }
    function passes(ctx, fn) { if (p.is3d) { ctx.globalAlpha = 0.16; fn((d) => d < 0); ctx.globalAlpha = 1; fn((d) => d >= 0); } else fn(() => true); ctx.globalAlpha = 1; }
    const line = (ctx, a, b) => { ctx.beginPath(); ctx.moveTo(SX[a], SY[a]); ctx.lineTo(SX[b], SY[b]); ctx.stroke(); };
    function nodeDot(ctx, i, fill, mult, ring) { U.dot(ctx, SX[i], SY[i], RS[i] * (mult || 1), fill); ctx.lineWidth = 1; ctx.strokeStyle = ring || 'rgba(255,255,255,.3)'; ctx.stroke(); }
    function baseEdges(ctx, front, alpha) { ctx.strokeStyle = U.rgba(C.kernel, alpha === undefined ? 0.3 : alpha); ctx.lineWidth = 1; ctx.setLineDash([]); p.edges.forEach((e) => { if (front((SZ[e[0]] + SZ[e[1]]) / 2)) line(ctx, e[0], e[1]); }); }
    function ramp(ctx, w, h, colour, lo, hi, name) { // small in-canvas legend, bottom left
      const x = 10, y = h - 14, W = 84; for (let k = 0; k < W; k++) { ctx.fillStyle = colour(k / (W - 1)); ctx.fillRect(x + k, y - 7, 1.5, 7); }
      ctx.strokeStyle = 'rgba(255,255,255,.3)'; ctx.lineWidth = 1; ctx.strokeRect(x - 0.5, y - 7.5, W + 1, 8);
      U.label(ctx, lo, x, y - 11, { size: 10.5 }); U.label(ctx, hi, x + W, y - 11, { size: 10.5, align: 'right' }); U.label(ctx, name, x + W + 8, y, { size: 11, color: C.ink });
    }
    const hint = (ctx, text) => U.label(ctx, text, 10, 17, { size: 11.5, color: C.muted });
    function mark(ctx, i, text, col) { ctx.lineWidth = 2; ctx.strokeStyle = col || '#fff'; ctx.beginPath(); ctx.arc(SX[i], SY[i], RS[i] + 3.5, 0, 2 * Math.PI); ctx.stroke(); if (text) { const right = SX[i] > c.w - 70; U.label(ctx, text, SX[i] + (right ? -1 : 1) * (RS[i] + 6), SY[i] - RS[i] - 4, { size: 11.5, color: C.ink, weight: 650, align: right ? 'right' : 'left' }); } }

    const draw = {
      f(ctx, w, h) { passes(ctx, (fr) => { baseEdges(ctx, fr); for (let i = 0; i < p.n; i++) if (fr(SZ[i])) nodeDot(ctx, i, sgn(f[i])); }); ramp(ctx, w, h, (t) => sgn(2 * t - 1), '−1', '+1', 'f'); hint(ctx, 'click a node: put the bump there'); },
      vol(ctx, w, h) {
        let dm = 0; for (let i = 0; i < p.n; i++) dm = Math.max(dm, p.deg[i]);
        passes(ctx, (fr) => { baseEdges(ctx, fr); for (let i = 0; i < p.n; i++) if (fr(SZ[i])) { const rr = R0 * (p.id === 'hyp' ? 1.3 : p.id === 'hept' || p.id === 'tree' ? 0.9 : 1.75) * Math.sqrt(p.deg[i] / dm), m = rr / RS[i]; nodeDot(ctx, i, C.kernel, m, 'rgba(0,0,0,.5)'); if (rr >= 6.5) U.label(ctx, String(p.deg[i]), SX[i], SY[i] + 3.5, { size: 10, align: 'center', color: '#1a1205', halo: false, weight: 700 }); } });
        hint(ctx, 'disc area = degree');
      },
      grad(ctx, w, h) {
        let mx = 1e-12; for (const e of p.edges) mx = Math.max(mx, Math.abs(f[e[1]] - f[e[0]]));
        passes(ctx, (fr) => {
          baseEdges(ctx, fr, 0.14);
          p.edges.forEach((e, k) => {
            if (!fr((SZ[e[0]] + SZ[e[1]]) / 2)) return; const d = f[e[1]] - f[e[0]], a = Math.abs(d) / mx; if (a < 0.02) return;
            const lo = d > 0 ? e[0] : e[1], hi = d > 0 ? e[1] : e[0], t0 = 0.24, t1 = 0.8, al = ctx.globalAlpha;
            ctx.globalAlpha = al * (0.3 + 0.7 * a); ctx.strokeStyle = ctx.fillStyle = k === S.hoverEdge ? '#fff' : C.drift; ctx.lineWidth = 0.7 + 1.9 * a;
            U.arrow(ctx, SX[lo] + t0 * (SX[hi] - SX[lo]), SY[lo] + t0 * (SY[hi] - SY[lo]), SX[lo] + t1 * (SX[hi] - SX[lo]), SY[lo] + t1 * (SY[hi] - SY[lo]), 3.5 + 3.5 * a); ctx.globalAlpha = al;
          });
          for (let i = 0; i < p.n; i++) if (fr(SZ[i])) nodeDot(ctx, i, sgn(f[i]), 0.72);
        });
        ramp(ctx, w, h, (t) => sgn(2 * t - 1), '−1', '+1', 'f'); hint(ctx, 'arrows point uphill; thicker = bigger difference');
      },
      gamma(ctx, w, h) { passes(ctx, (fr) => { baseEdges(ctx, fr); for (let i = 0; i < p.n; i++) if (fr(SZ[i])) nodeDot(ctx, i, U.seq('dist', Gm[i] / mG)); }); nbrs(ctx); ramp(ctx, w, h, (t) => U.seq('dist', t), '0', U.fmt(mG, 3), 'Γ(f,f)'); hint(ctx, 'bright where f changes fast between neighbours'); },
      lap(ctx, w, h) { passes(ctx, (fr) => { baseEdges(ctx, fr); for (let i = 0; i < p.n; i++) if (fr(SZ[i])) nodeDot(ctx, i, sgn(Lf[i] / mL)); }); nbrs(ctx); ramp(ctx, w, h, (t) => sgn(2 * t - 1), '−' + U.fmt(mL, 3), '+' + U.fmt(mL, 3), 'Lf'); hint(ctx, 'blue: below its neighbours’ average; yellow: above'); },
      dist(ctx, w, h) { ripples(ctx, w, h, false); },
      dim(ctx, w, h) { ripples(ctx, w, h, true); },
      curv(ctx, w, h) {
        const K = D.curvatures(p);
        passes(ctx, (fr) => {
          p.edges.forEach((e, k) => { if (!fr((SZ[e[0]] + SZ[e[1]]) / 2)) return; if (K.inside[k]) { ctx.setLineDash([]); ctx.strokeStyle = kcol(K.k[k]); ctx.lineWidth = Math.max(1.6, 0.5 * (RS[e[0]] + RS[e[1]]) * 0.55); } else { ctx.setLineDash([2, 4]); ctx.strokeStyle = 'rgba(255,255,255,.2)'; ctx.lineWidth = 1; } line(ctx, e[0], e[1]); });
          ctx.setLineDash([]);
          for (let i = 0; i < p.n; i++) if (fr(SZ[i])) { U.dot(ctx, SX[i], SY[i], RS[i] * 0.42, 'rgba(231,225,211,.55)'); if (p.full[i] && p.deg[i] !== st.typDeg) U.label(ctx, String(p.deg[i]), SX[i] + 5, SY[i] - 5, { size: 11, color: C.ink, weight: 650 }); }
        });
        const k = st.selEdge; if (k >= 0 && K.inside[k]) transport(ctx, k);
        hint(ctx, S.touch ? 'tap an edge: the transport behind its κ' : 'hover an edge: the transport behind its κ');
      },
      holes(ctx, w, h) {
        passes(ctx, (fr) => {
          p.faces.forEach((F, k) => { let z = 0; for (const v of F.v) z += SZ[v]; if (!fr(z / F.v.length)) return; ctx.beginPath(); F.v.forEach((v, j) => (j ? ctx.lineTo(SX[v], SY[v]) : ctx.moveTo(SX[v], SY[v]))); ctx.closePath(); ctx.fillStyle = F.open ? '#04060a' : (k === S.hoverFace ? 'rgba(255,255,255,.16)' : 'rgba(255,255,255,.065)'); ctx.fill(); if (F.open) { ctx.setLineDash([3, 3]); ctx.strokeStyle = k === S.hoverFace ? '#fff' : 'rgba(231,225,211,.75)'; ctx.lineWidth = 1.2; ctx.stroke(); ctx.setLineDash([]); } });
          baseEdges(ctx, fr, st.h ? 0.16 : 0.3);
          if (st.h) p.edges.forEach((e, k) => {
            if (!fr((SZ[e[0]] + SZ[e[1]]) / 2)) return; const hv = st.h[k], a = Math.abs(hv); if (a < 0.05) return;
            const from = hv > 0 ? e[0] : e[1], to = hv > 0 ? e[1] : e[0], al = ctx.globalAlpha, dx = SX[to] - SX[from], dy = SY[to] - SY[from], len = Math.hypot(dx, dy) || 1;
            ctx.globalAlpha = al * (0.3 + 0.7 * Math.sqrt(a)); ctx.strokeStyle = ctx.fillStyle = C.drift; ctx.lineWidth = 0.6 + 3.4 * a; ctx.beginPath(); ctx.moveTo(SX[from], SY[from]); ctx.lineTo(SX[to], SY[to]); ctx.stroke();
            const t = U.REDUCED ? 0.55 : 0.12 + 0.76 * ((S.T * 0.55 + 0.37 * k) % 1), hd = Math.min(0.42 * len, 4 + 6 * Math.sqrt(a)), mx = SX[from] + t * dx, my = SY[from] + t * dy, ux = dx / len, uy = dy / len;
            ctx.globalAlpha = al; ctx.beginPath(); ctx.moveTo(mx + hd * 0.6 * ux, my + hd * 0.6 * uy); ctx.lineTo(mx - hd * 0.4 * ux - hd * 0.5 * uy, my - hd * 0.4 * uy + hd * 0.5 * ux); ctx.lineTo(mx - hd * 0.4 * ux + hd * 0.5 * uy, my - hd * 0.4 * uy - hd * 0.5 * ux); ctx.closePath(); ctx.fill();
            ctx.globalAlpha = al;
          });
          for (let i = 0; i < p.n; i++) if (fr(SZ[i])) U.dot(ctx, SX[i], SY[i], RS[i] * 0.34, 'rgba(231,225,211,.5)');
        });
        hint(ctx, p.faces.length ? 'click a face: open it or fill it' : 'no cycles here, so nothing can circulate');
      },
    };
    function nbrs(ctx) { const i = S.hoverNode; if (i < 0) return; ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.4; for (const j of p.g.nbr[i]) line(ctx, i, j); mark(ctx, i); }
    function ripples(ctx, w, h, shellsOnly) {
      const n = p.n, src = st.src, ph = (S.T * 2.4) % (st.dmax + 3.5);
      passes(ctx, (fr) => {
        baseEdges(ctx, fr, 0.22);
        for (let i = 0; i < n; i++) if (fr(SZ[i])) { const d = p.hop[src * n + i], cut = shellsOnly && d > st.rOk; nodeDot(ctx, i, U.seq('dist', cut ? 0.12 : 0.22 + 0.78 * d / st.dmax)); if (RS[i] >= 5.6 && d > 0) U.label(ctx, String(d), SX[i], SY[i] + 3.3, { size: 9.5, align: 'center', color: d / st.dmax > 0.5 && !cut ? '#06150f' : C.ink, halo: false, weight: 650 });
          const a = U.REDUCED ? 0 : 1 - Math.abs(d - ph) / 0.7; if (a > 0) { ctx.globalAlpha *= a; ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.6; ctx.beginPath(); ctx.arc(SX[i], SY[i], RS[i] + 2.2, 0, 2 * Math.PI); ctx.stroke(); ctx.globalAlpha /= a; } }
      });
      if (!shellsOnly) { const path = GG.pathTo(GG.dijkstra(p.g, src, false).prev, st.target); ctx.strokeStyle = C.dist; ctx.lineWidth = 3.5; ctx.lineJoin = 'round'; ctx.beginPath(); path.forEach((v, k) => (k ? ctx.lineTo(SX[v], SY[v]) : ctx.moveTo(SX[v], SY[v]))); ctx.stroke(); for (const v of path) U.dot(ctx, SX[v], SY[v], 2.2, '#fff'); mark(ctx, st.target, String(p.hop[src * n + st.target]) + ' hops', C.dist); }
      mark(ctx, src, shellsOnly ? 'centre' : 'source');
      hint(ctx, shellsOnly ? 'click a node: count the nodes at each hop from it' : (S.touch ? 'tap a node: start there' : 'click a node: start there; hover: shortest path'));
    }
    function transport(ctx, k) { // the optimal plan between the neighbour clouds of the two ends of edge k
      const e = p.edges[k], x = e[0], y = e[1], O = D.plan(p, x, y), b = O.ny.length;
      ctx.strokeStyle = '#fff'; ctx.lineWidth = 3; line(ctx, x, y);
      for (const u of O.nx) U.dot(ctx, SX[u], SY[u], RS[u] * 0.78, C.kernel);
      for (const v of O.ny) { ctx.strokeStyle = C.kernel; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(SX[v], SY[v], RS[v] * 1.25 + 1.5, 0, 2 * Math.PI); ctx.stroke(); }
      O.nx.forEach((u, i) => O.ny.forEach((v, j) => { const m = O.flow[i * b + j]; if (m < 1e-9 || u === v) return; ctx.strokeStyle = ctx.fillStyle = C.drift; ctx.lineWidth = 0.8 + 9 * m; const dx = SX[v] - SX[u], dy = SY[v] - SY[u], len = Math.hypot(dx, dy) || 1, g0 = (RS[u] + 1) / len, g1 = (RS[v] * 1.25 + 4) / len; U.arrow(ctx, SX[u] + g0 * dx, SY[u] + g0 * dy, SX[v] - g1 * dx, SY[v] - g1 * dy, 6); }));
      U.label(ctx, 'x', SX[x] - 4, SY[x] - RS[x] - 4, { size: 12.5, color: '#fff', weight: 700 }); U.label(ctx, 'y', SX[y] - 4, SY[y] - RS[y] - 4, { size: 12.5, color: '#fff', weight: 700 });
    }
    c.draw((ctx, w, h) => { if (!p) return; project(w, h); draw[S.lens](ctx, w, h); });

    // ---------------------------------------------------------------- the detail box: numbers for the selected thing, and a plot for two rows
    const sw = (col) => '<span class="sw" style="background:' + col + '"></span>';
    function readout() {
      const n = p.n, i = S.hoverNode, L = S.lens;
      if (L === 'f') return (i >= 0 ? '<i>f</i> = <b>' + fx(f[i]) + '</b> at this node.' : 'A function is a list: one number for each of the <b>' + n + '</b> nodes.') + '<br><span class="m">' + NOTE[p.id] + '</span>';
      if (L === 'vol') { let tot = 0; for (let j = 0; j < n; j++) tot += p.deg[j]; return (i >= 0 ? 'degree <b>' + p.deg[i] + '</b>; the walk spends <b>' + (100 * p.deg[i] / tot).toFixed(2) + '%</b> of its time here.' : 'The walk’s stationary measure is π<sub><i>i</i></sub> = <i>d<sub>i</sub></i> / Σ<i>d</i>: integrals are sums weighted by degree.') + '<br><span class="m">Σ<i>d</i> = ' + tot + ' = twice the number of edges (' + p.m + ').</span>'; }
      if (L === 'grad') { const k = S.hoverEdge; return (k >= 0 ? '<i>f<sub>j</sub></i> − <i>f<sub>i</sub></i> = <b>' + fx(Math.abs(f[p.edges[k][1]] - f[p.edges[k][0]]), 3) + '</b> along the arrow, and minus that against it.' : 'A 1-form is a number on each directed edge that flips sign with the direction. <i>df</i> is the one that sums to zero round every loop.') + '<br><span class="m">' + p.m + ' edges.</span>'; }
      if (L === 'gamma') return (i >= 0 ? 'Γ(<i>f</i>,<i>f</i>) = ½ × mean of (<i>f<sub>j</sub></i> − <i>f<sub>i</sub></i>)² over its ' + p.deg[i] + ' neighbours = <b>' + U.fmt(Gm[i], 4) + '</b>' : 'Half the mean squared jump of <i>f</i> in one step of the walk from each node.') + '<br><span class="m">No metric was supplied: the walk’s step is the unit of length.</span>';
      if (L === 'lap') { let a = 0; if (i >= 0) { for (const j of p.g.nbr[i]) a += f[j]; a /= p.deg[i]; } return (i >= 0 ? 'neighbours’ average − own value = ' + fx(a, 3) + ' − ' + (f[i] < 0 ? '(' + fx(f[i], 3) + ')' : fx(f[i], 3)) + ' = <b>' + fx(Lf[i], 3) + '</b>' : 'The expected change of <i>f</i> in one step of the walk: the neighbours’ average minus the node’s own value.') + '<br><span class="m">' + (S.fKind === 'mode' ? 'This <i>f</i> is an eigenfunction: <i>Lf</i> = −' + U.fmt(D.modes(p).lam[3], 3) + ' <i>f</i>, the same picture as <i>f</i> with the sign flipped.' : S.fKind === 'slope' ? (p.id === 'flat' || p.id === 'annulus' ? 'At lattice nodes with all six neighbours the steps cancel, so a straight slope has zero Laplacian. At the patch edge they do not.' : 'In this drawing a node’s neighbours do not average to its own position, so even a straight slope has a Laplacian.') : 'Try <i>f</i> = mode.') + '</span>'; }
      if (L === 'dist') { const j = st.target, k = p.hop[st.src * n + j]; return 'Heat from the source reaches the marked node as <i>p<sub>t</sub></i> ∝ <i>t<sup> k</sup></i> for small <i>t</i>: measured <i>k</i> = <b>' + slopeAt(j).toFixed(2) + '</b>, hops = <b>' + k + '</b>.<br><span class="m">Each extra hop costs one more power of <i>t</i> (lines: the nodes along the path).</span>'; }
      if (L === 'dim') {
        const sh = st.shell, sc = D.scaling(sh, st.rOk), list = sc.est.map((v) => v.toFixed(2)).join(' · ');
        let t = 'Shell sizes ' + sh.slice(1, st.rOk + 1).join(', ') + (st.rOk < st.dmax && p.id !== 'sphere' ? ' <span class="m">(then the patch ends)</span>' : '') + '.<br>';
        if (sc.power) t += 'A power law over shells 1–' + sc.upto + ': slope ' + (sc.dim - 1).toFixed(2) + ', so the dimension estimate is <b>' + sc.dim.toFixed(2) + '</b>.' + (sc.upto < st.rOk ? ' <span class="m">Past hop ' + sc.upto + ' the shells leave it' + (p.is3d ? ': they close up round the far side.' : '.') + '</span>' : '');
        else if (sc.factor) t += '<b>No power law</b>: each shell is ×' + sc.factor.toFixed(2) + ' the one before. That is exponential growth, and no finite dimension fits it.';
        else if (sc.rising) t += '<b>No power law</b>: the local slope keeps rising, so there is no dimension to read off here.';
        else if (sc.est.some((v) => v < 1)) t += '<b>No power-law range</b>: the shells grow, level off, then shrink as they close up round the far side.';
        else t += '<b>No power-law range</b> in the shells the patch shows.';
        return t + (sc.est.length ? '<br><span class="m">1 + slope between successive shells: ' + list + '</span>' : '');
      }
      if (L === 'curv') {
        const K = D.curvatures(p), cnt = new Map(); p.edges.forEach((e, k) => { if (K.inside[k]) { const key = Math.round(K.k[k] * 1e6) / 1e6; cnt.set(key, (cnt.get(key) || 0) + 1); } });
        let s = [...cnt].sort((a, b) => b[0] - a[0]).map(([k, m]) => sw(kcol(k)) + 'κ = <b>' + (k > 0 ? '+' : '') + fx(k, 3) + '</b> <span class="m">on ' + m + ' edges</span>').join(' &nbsp; ');
        const k = st.selEdge; if (k >= 0 && K.inside[k]) { const O = D.plan(p, p.edges[k][0], p.edges[k][1]), by = []; O.nx.forEach((u, a) => O.ny.forEach((v, b) => { const m = O.flow[a * O.ny.length + b]; if (m > 1e-9) by[O.C[a * O.ny.length + b]] = (by[O.C[a * O.ny.length + b]] || 0) + m; })); const parts = []; by.forEach((m, d) => { parts.push(fx(m, 2) + (d === 0 ? ' stays put' : d === 1 ? ' moves 1 hop' : ' moves ' + d + ' hops')); });
          s += '<br>Edge <i>xy</i>: the mass on <i>x</i>’s neighbours (filled) has to reach <i>y</i>’s (rings). Cheapest way: ' + parts.join(', ') + '. <i>W</i><sub>1</sub> = <b>' + fx(O.W1, 3) + '</b>, so κ = <b>' + fx(O.kappa, 3) + '</b>'; }
        return s + '<br><span class="m">Dotted edges touch the patch boundary and are left out.</span>';
      }
      const F = p.faces.filter((x) => !x.open).length, open = p.faces.length - F;
      return '<span class="chips"><span class="chip">nodes <b>' + n + '</b></span><span class="chip">edges <b>' + p.m + '</b></span><span class="chip">filled faces <b>' + F + '</b></span><span class="chip">open <b>' + open + '</b></span><span class="chip big">' + sw(C.drift) + 'independent harmonic flows <i>b</i><sub>1</sub> <b>' + st.b1 + '</b></span></span>'
        + (st.h ? 'The flow goes round the last face you opened: no source at any node, no circulation round any filled face.' : st.b1 === 0 && open ? 'A flow round that opening is the rim of the filled faces on the other side of it, so it is not harmonic.' : p.faces.length ? 'Nothing circulates: every loop is the rim of filled faces.' : 'No cycles, so nothing can circulate.')
        + '<br><span class="m">Which faces are filled is extra data. <i>B</i><sub>2</sub> lists their oriented rims, and opening one changes <i>b</i><sub>1</sub> with every edge unchanged.</span>';
    }
    pc.draw((ctx, w, h) => {
      if (!p || (S.lens !== 'dist' && S.lens !== 'dim')) return;
      const x0 = S.lens === 'dist' ? 112 : 40, x1 = w - 22, y0 = 6, y1 = h - 18, series = []; let xr, yr, xl, yl;
      if (S.lens === 'dist') {
        const path = GG.pathTo(GG.dijkstra(p.g, st.src, false).prev, st.target), show = path.slice(1).slice(-5); xr = [-3, 0]; yr = [Math.log10(D.heatAt(st.rows, show[show.length - 1], 1e-3)) - 1.6, 0.4]; xl = 't'; yl = 'heat p_t';
        show.forEach((j) => { const pts = []; for (let k = 0; k <= 30; k++) { const lt = -3 + 3 * k / 30; pts.push([lt, Math.log10(D.heatAt(st.rows, j, Math.pow(10, lt)))]); } series.push({ pts, col: C.kernel, label: p.hop[st.src * p.n + j] === 0 ? 'source' : p.hop[st.src * p.n + j] + (p.hop[st.src * p.n + j] === 1 ? ' hop' : ' hops') + ': slope ' + slopeAt(j).toFixed(2), strong: j === st.target }); });
      } else {
        const sh = st.shell, pts = [], cut = []; for (let r = 1; r < sh.length; r++) (r <= st.rOk ? pts : cut).push([Math.log10(r), Math.log10(sh[r])]); if (cut.length && pts.length) cut.unshift(pts[pts.length - 1]);
        let ym = 0; for (let r = 1; r < sh.length; r++) ym = Math.max(ym, Math.log10(sh[r])); xr = [-0.04, Math.log10(Math.max(2, sh.length - 1)) + 0.04]; yr = [Math.log10(Math.min(...sh.slice(1))) - 0.15, ym + 0.15]; xl = 'r (hops)'; yl = 'shell size';
        const a = pts.length ? pts[0] : [0, 0]; series.push({ pts: [[xr[0], a[1] + (xr[0] - a[0])], [xr[1], a[1] + (xr[1] - a[0])]], col: 'rgba(255,255,255,.4)', dash: [3, 4], label: 'reference: slope 1' });
        if (cut.length) series.push({ pts: cut, col: U.rgba(C.dist, 0.35), dots: true }); series.push({ pts, col: C.dist, dots: true, strong: true, vals: sh.slice(1, st.rOk + 1) });
      }
      const X = (v) => x0 + (v - xr[0]) / (xr[1] - xr[0]) * (x1 - x0), Y = (v) => y1 - (v - yr[0]) / (yr[1] - yr[0]) * (y1 - y0);
      ctx.strokeStyle = 'rgba(255,255,255,.22)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x0, y1); ctx.lineTo(x1, y1); ctx.stroke();
      const tick = S.lens === 'dist' ? [[-3, '0.001'], [-2, '0.01'], [-1, '0.1'], [0, 't = 1']] : st.shell.slice(1).map((_, r) => [Math.log10(r + 1), String(r + 1)]).filter((t, k, a) => a.length < 9 || k % 2 === 0);
      for (const [v, t] of tick) U.label(ctx, t, X(v), y1 + 13, { size: 10, align: 'center', color: C.faint, halo: false });
      if (S.lens === 'dim') U.label(ctx, xl, x1 + 4, y1 - 5, { size: 10.5, halo: false, align: 'right' }); if (S.lens === 'dim') { ctx.save(); ctx.translate(11, (y0 + y1) / 2); ctx.rotate(-Math.PI / 2); U.label(ctx, yl + ' (log)', 0, 0, { size: 10.5, halo: false, align: 'center' }); ctx.restore(); }
      if (S.lens === 'dist') for (const s of series) U.label(ctx, s.label, x0 - 6, Math.max(y0 + 8, Math.min(y1 + 2, Y(s.pts[0][1]) + 3.5)), { size: 10, align: 'right', color: s.strong ? C.ink : C.muted, weight: s.strong ? 650 : 400, halo: false });
      ctx.save(); ctx.beginPath(); ctx.rect(x0, y0 - 2, w - x0, y1 - y0 + 4); ctx.clip();
      for (const s of series) { ctx.strokeStyle = s.col; ctx.lineWidth = s.strong ? 2.2 : 1.3; ctx.setLineDash(s.dash || []); ctx.beginPath(); s.pts.forEach((pt, k) => (k ? ctx.lineTo(X(pt[0]), Y(pt[1])) : ctx.moveTo(X(pt[0]), Y(pt[1])))); ctx.stroke(); ctx.setLineDash([]);
        if (s.dots) s.pts.forEach((pt, k) => { U.dot(ctx, X(pt[0]), Y(pt[1]), 3.2, s.col); if (s.vals) U.label(ctx, String(s.vals[k]), X(pt[0]) + 5, Math.min(y1 - 2, Y(pt[1]) + 12), { size: 10, color: C.ink }); });
        if (s.label && S.lens === 'dim') U.label(ctx, '- - ' + s.label, x0 + 8, y0 + 10, { size: 10, color: C.muted, halo: false }); }
      ctx.restore();
    });

    // ---------------------------------------------------------------- interaction
    function hitNode(pt) { let b = -1, bd = 18 * 18; for (let i = 0; i < p.n; i++) { if (SZ[i] < 0) continue; const d = (SX[i] - pt.x) * (SX[i] - pt.x) + (SY[i] - pt.y) * (SY[i] - pt.y); if (d < bd) { bd = d; b = i; } } return b; }
    function hitEdge(pt, ok) { let b = -1, bd = 12; p.edges.forEach((e, k) => { if (SZ[e[0]] < 0 || SZ[e[1]] < 0 || (ok && !ok(k))) return; const ax = SX[e[0]], ay = SY[e[0]], dx = SX[e[1]] - ax, dy = SY[e[1]] - ay, t = Math.max(0, Math.min(1, ((pt.x - ax) * dx + (pt.y - ay) * dy) / (dx * dx + dy * dy))), d = Math.hypot(pt.x - ax - t * dx, pt.y - ay - t * dy); if (d < bd) { bd = d; b = k; } }); return b; }
    function hitFace(pt) { let b = -1, ba = Infinity; p.faces.forEach((F, k) => { let z = 0, inside = false, area = 0; const m = F.v.length; for (let a = 0, j = m - 1; a < m; j = a++) { const xa = SX[F.v[a]], ya = SY[F.v[a]], xb = SX[F.v[j]], yb = SY[F.v[j]]; z += SZ[F.v[a]]; area += xb * ya - xa * yb; if ((ya > pt.y) !== (yb > pt.y) && pt.x < (xb - xa) * (pt.y - ya) / (yb - ya) + xa) inside = !inside; } if (inside && z / m >= 0 && Math.abs(area) < ba) { ba = Math.abs(area); b = k; } }); return b; }
    const lensOf = () => LENSES.find((l) => l.id === S.lens);
    function hover(pt) {
      const kind = lensOf().pick, K = D.curvatures(p); let tt = null;
      S.hoverNode = kind === 'node' ? hitNode(pt) : -1; S.hoverEdge = kind === 'edge' ? hitEdge(pt, S.lens === 'curv' ? (k) => K.inside[k] : null) : -1; S.hoverFace = kind === 'face' ? hitFace(pt) : -1;
      const i = S.hoverNode, n = p.n;
      if (i >= 0) tt = S.lens === 'f' ? 'f = ' + fx(f[i]) : S.lens === 'vol' ? 'degree ' + p.deg[i] : S.lens === 'gamma' ? 'Γ(f,f) = ' + U.fmt(Gm[i], 4) : S.lens === 'lap' ? 'Lf = ' + fx(Lf[i], 3) : (p.hop[st.src * n + i] + ' hops');
      if (S.lens === 'dist' && i >= 0 && i !== st.src && i !== st.target) { st.target = i; }
      if (S.hoverEdge >= 0) { if (S.lens === 'curv') { st.selEdge = S.hoverEdge; tt = 'κ = ' + fx(K.k[S.hoverEdge], 3); } else tt = 'f rises by ' + fx(Math.abs(f[p.edges[S.hoverEdge][1]] - f[p.edges[S.hoverEdge][0]]), 3); }
      if (S.hoverFace >= 0) tt = p.faces[S.hoverFace].open ? 'open: click to fill' : 'filled: click to open';
      if (tt) tip.show(pt.x, pt.y, tt); else tip.hide(); refresh(true);
    }
    function click(pt) {
      const L = S.lens, i = hitNode(pt);
      if ((L === 'f' || L === 'grad' || L === 'gamma' || L === 'lap') && i >= 0) { st.bump = i; S.fKind = 'bump'; fSeg.set('bump', true); computeF(); }
      else if ((L === 'dist' || L === 'dim') && i >= 0) { st.src = i; heat(); st.target = farthest(p, i); }
      else if (L === 'curv') { const k = hitEdge(pt, (e) => D.curvatures(p).inside[e]); if (k >= 0) st.selEdge = k; }
      else if (L === 'holes') { const k = hitFace(pt); if (k >= 0) { const F = p.faces[k]; F.open = !F.open; st.openOrder = st.openOrder.filter((x) => x !== k); if (F.open) st.openOrder.push(k); topology(); } }
      refresh();
    }
    let down = null, moved = 0;
    c.pointer({
      hover: (pt) => hover(pt), leave: () => { S.hoverNode = S.hoverEdge = S.hoverFace = -1; tip.hide(); refresh(true); },
      down: (pt, ev) => { down = pt; moved = 0; S.touch = ev.pointerType === 'touch'; if (p.is3d) c.cv.style.cursor = 'grabbing'; },
      move: (pt) => { if (!down) return; const dx = pt.x - down.x, dy = pt.y - down.y; moved += Math.abs(dx) + Math.abs(dy); if (p.is3d && moved > 4) { view.yaw -= dx * 0.01; view.pitch = Math.max(-1.5, Math.min(1.5, view.pitch + dy * 0.01)); c.redraw(); } down = pt; },
      up: (pt, ev) => { if (p.is3d) c.cv.style.cursor = 'grab'; if (down && moved < 7 && ev.type !== 'pointercancel') click(pt); down = null; },
    });
    function refresh(light) {
      if (!light) { rowEls.forEach((b, id) => { b.classList.toggle('on', id === S.lens); b.setAttribute('aria-pressed', id === S.lens); }); const usesF = ['f', 'grad', 'gamma', 'lap'].indexOf(S.lens) >= 0; fRow.style.opacity = fLab.style.opacity = usesF ? 1 : 0.35; pv.setTitle('<b>' + (lensOf().title || lensOf().name) + '</b> · ' + TITLE[p.id]); }
      kick();
      const plot = S.lens === 'dist' || S.lens === 'dim'; detail.classList.toggle('noplot', !plot); read.innerHTML = readout(); c.redraw(); if (plot) pc.redraw();
    }
    let kick = () => { }; const moving = () => !U.REDUCED && !!p && (S.lens === 'dist' || S.lens === 'dim' || (S.lens === 'holes' && !!st.h)); // the loop runs only while a lens animates
    load(graphSeg.value); refresh();
    // One requestAnimationFrame chain, alive only while a lens animates and the canvas is on screen; kick() restarts it after any change.
    let raf = 0, last = 0, seen = true;
    const tick = (now) => { raf = 0; if (!moving() || !seen) return; S.T += last ? Math.min(0.05, (now - last) / 1000) : 0.016; last = now; c.paintNow(); raf = requestAnimationFrame(tick); };
    kick = () => { if (!raf && seen && moving()) { last = 0; raf = requestAnimationFrame(tick); } };
    if (typeof IntersectionObserver !== 'undefined') new IntersectionObserver((es) => { seen = es[es.length - 1].isIntersecting; kick(); }).observe(c.cv);
    kick();
  },
});

if (typeof GGUI !== 'undefined') (() => {
  const D = GGDict, near = (a, b, tol) => Math.abs(a - b) <= (tol || 1e-9);
  // Curvature of every uncut edge, grouped by value: [[kappa, count], ...] from largest to smallest, as the reference script writes it.
  const classes = (p) => { const K = D.curvatures(p), m = new Map(); p.edges.forEach((e, k) => { if (K.inside[k]) { const v = Math.round(K.k[k] * 1e6) / 1e6 + 0; m.set(v, (m.get(v) || 0) + 1); } }); return [...m].sort((a, b) => b[0] - a[0]); };
  GGUI.addTest('dictionary: Ollivier curvature is 0 on the lattice, +1/10 and 0 on the icosphere, −2/7 on {3,7}, −2/3 on {7,3} and the tree', (fx) => {
    const want = { flat: [[0, 156]], sphere: [[0.1, 60], [0, 210]], hyp: [[-2 / 7, 63]], hept: [[-2 / 3, 63]], tree: [[-2 / 3, 45]] }, bad = [];
    for (const id in want) {
      const got = classes(D.PRESETS[id]()), ref = fx.dictionary && fx.dictionary.curvature[id].classes;
      if (got.length !== want[id].length || got.some((g, k) => !near(g[0], want[id][k][0], 2e-6) || g[1] !== want[id][k][1])) bad.push(id + ' closed form: ' + JSON.stringify(got));
      if (!ref || ref.length !== got.length || got.some((g, k) => !near(g[0], ref[k][0], 2e-6) || g[1] !== ref[k][1])) bad.push(id + ' fixture: ' + JSON.stringify(got) + ' vs ' + JSON.stringify(ref));
    }
    const sp = D.PRESETS.sphere(), K = D.curvatures(sp); let mixed = true; sp.edges.forEach((e, k) => { if (near(K.k[k], 0.1, 1e-9) !== (sp.deg[e[0]] !== sp.deg[e[1]])) mixed = false; });
    if (!mixed) bad.push('sphere: +0.1 is not exactly the degree-5 to degree-6 edges');
    return { ok: !bad.length, detail: bad.join('; ') || 'five graphs, values and edge counts match linprog' };
  });
  GGUI.addTest('dictionary: dim ker(B₁ᵀB₁ + B₂B₂ᵀ) = b₁: annulus 1 → 0 on filling; a sphere needs two open faces', (fx) => {
    const bad = [], ref = fx.dictionary && fx.dictionary.hodge, a = D.PRESETS.annulus(), s = D.PRESETS.sphere(), hole = a.faces[a.faces.length - 1];
    const both = (p, name, want) => { const dense = D.hodge(p).dim, fast = D.betti1(p); if (dense !== want || fast !== want) bad.push(name + ': dense ' + dense + ', counted ' + fast + ', want ' + want); };
    both(a, 'annulus open', 1);
    const hd = D.hodge(a), dense = D.harmonicFlow(a, hd, hole), fast = D.harmonicPart(a, D.faceCirculation(a, hole)); let mx = 0, err = 0; for (const v of fast) mx = Math.max(mx, Math.abs(v));
    for (let e = 0; e < a.m; e++) err = Math.max(err, Math.abs(Math.abs(fast[e] / mx) - Math.abs(dense[e])));
    if (!(err < 1e-8)) bad.push('harmonic flow: conjugate-gradient projection differs from the kernel vector by ' + err.toExponential(1));
    hole.open = false; both(a, 'annulus filled', 0);
    both(s, 'sphere closed', 0); s.faces[0].open = true; both(s, 'sphere, one open', 0); s.faces[s.faces.length - 1].open = true; both(s, 'sphere, two open', 1);
    if (!ref || ref.annulus.open !== 1 || ref.annulus.filled !== 0 || ref.sphere.closed !== 0 || ref.sphere.one_open !== 0 || ref.sphere.two_open !== 1 || ref.annulus.E !== a.m || ref.sphere.F !== s.faces.length) bad.push('fixture disagrees');
    return { ok: !bad.length, detail: bad.join('; ') || 'dense eigen-solve, rank count and numpy agree; flow err ' + err.toExponential(1) };
  });
  GGUI.addTest('dictionary: L(f²) = 2f·Lf + 2Γ(f,f) exactly; on the lattice L(x²+y²) = 1/R² and Γ(x,x) = 1/(4R²)', (fx) => {
    const bad = [], ref = fx.dictionary && fx.dictionary.calculus; let worst = 0;
    for (const id of ['flat', 'sphere', 'hyp', 'tree']) { const p = D.PRESETS[id](), r = GG.rng(7), f = Float64Array.from({ length: p.n }, () => r() - 0.5), f2 = f.map((v) => v * v), a = D.laplace(p, f2), Lf = D.laplace(p, f), G = D.gamma(p, f); for (let i = 0; i < p.n; i++) worst = Math.max(worst, Math.abs(a[i] - 2 * f[i] * Lf[i] - 2 * G[i])); }
    if (!(worst < 1e-12)) bad.push('carré du champ identity off by ' + worst.toExponential(1));
    const p = D.PRESETS.flat(), x = Float64Array.from({ length: p.n }, (_, i) => p.pos[3 * i]), q = Float64Array.from({ length: p.n }, (_, i) => p.pos[3 * i] ** 2 + p.pos[3 * i + 1] ** 2), Lq = D.laplace(p, q), Gx = D.gamma(p, x), Gq = D.gamma(p, q);
    let e1 = 0, e2 = 0, sx = 0, sq = 0, sl = 0; for (let i = 0; i < p.n; i++) { if (p.full[i]) { e1 = Math.max(e1, Math.abs(Lq[i] - 1 / 25)); e2 = Math.max(e2, Math.abs(Gx[i] - 1 / 100)); } sx += Gx[i]; sq += Gq[i]; sl += Lq[i] * Lq[i]; }
    if (!(e1 < 1e-12 && e2 < 1e-12)) bad.push('lattice closed forms off by ' + e1.toExponential(1) + ', ' + e2.toExponential(1));
    if (!ref || !near(sx, ref.sum_gamma_x, 1e-10) || !near(sq, ref.sum_gamma_q, 1e-10) || !near(sl, ref.sum_Lq_sq, 1e-10)) bad.push('sums differ from numpy: ' + [sx, sq, sl].join(', '));
    return { ok: !bad.length, detail: bad.join('; ') || 'identity to ' + worst.toExponential(1) + ' on four graphs; sums match numpy' };
  });
  GGUI.addTest('dictionary: heat from the centre: the series equals expm, and the small-t exponent is the hop count', (fx) => {
    const bad = [], ref = fx.dictionary && fx.dictionary.heat, p = D.PRESETS.flat(); let c = -1; for (let i = 0; i < p.n; i++) if (Math.hypot(p.pos[3 * i], p.pos[3 * i + 1]) < 1e-9) c = i;
    const rows = D.walkPowers(p, c, 34); let rel = 0, sl = 0;
    for (let k = 0; k <= 5; k++) { let j = -1; for (let i = 0; i < p.n; i++) if (Math.abs(p.pos[3 * i] - k / 5) < 1e-9 && Math.abs(p.pos[3 * i + 1]) < 1e-9) j = i;
      if (p.hop[c * p.n + j] !== k) bad.push('node ' + k + ' on the axis is not ' + k + ' hops away');
      if (ref) rel = Math.max(rel, Math.abs(D.heatAt(rows, j, ref.t) / ref.p[k] - 1));
      if (k) { const s = Math.log(D.heatAt(rows, j, 2e-3) / D.heatAt(rows, j, 1e-3)) / Math.LN2; sl = Math.max(sl, Math.abs(s - k)); if (ref && Math.abs(s - ref.slope[k - 1]) > 1e-4) bad.push('slope ' + s + ' vs expm ' + ref.slope[k - 1]); } }
    if (!ref || !(rel < 1e-9)) bad.push('series vs expm: relative error ' + rel.toExponential(1));
    if (!(sl < 5e-3)) bad.push('slope differs from hops by ' + sl.toFixed(4));
    return { ok: !bad.length, detail: bad.join('; ') || 'relative error ' + rel.toExponential(1) + ' down to p = 3e-13; slopes within ' + sl.toFixed(4) + ' of 1…5' };
  });
  GGUI.addTest('dictionary: shells grow as 6r on the lattice (a power law, estimate 2) and double on the tree (no power law)', (fx) => {
    const ref = fx.dictionary && fx.dictionary.shells, p = D.PRESETS.flat(), t = D.PRESETS.tree(); let c = -1; for (let i = 0; i < p.n; i++) if (Math.hypot(p.pos[3 * i], p.pos[3 * i + 1]) < 1e-9) c = i;
    const a = Array.from(D.shells(p, c)).slice(1, 6), b = Array.from(D.shells(t, 0)).slice(1, 6), ok = a.join() === '6,12,18,24,30' && b.join() === '3,6,12,24,48' && !!ref && ref.flat.join() === a.join() && ref.tree.join() === b.join();
    const sa = D.scaling(D.shells(p, c), 5), sb = D.scaling(D.shells(t, 0), 5), rule = sa.power && Math.abs(sa.dim - 2) < 1e-12 && sa.upto === 5 && !sb.power && Math.abs(sb.factor - 2) < 1e-12;
    return { ok: ok && rule, detail: 'lattice ' + a.join(' ') + ' (power law, dim ' + sa.dim.toFixed(2) + '); tree ' + b.join(' ') + ' (no power law, ×' + sb.factor.toFixed(2) + ')' };
  });
})();
