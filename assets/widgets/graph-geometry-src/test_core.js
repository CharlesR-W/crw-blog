// node test_core.js — self-consistency checks of the numerical core (no external reference needed).
// Checks against the numpy reference live in reference.py + fixtures, run by the in-page self-test.
'use strict';
const GG = require('./core.js');
let fails = 0;
const ok = (name, cond, detail) => { if (!cond) fails++; console.log((cond ? 'ok   ' : 'FAIL ') + name + (detail !== undefined ? '  [' + detail + ']' : '')); };
const r = GG.rng(1);

// symEig: residual and orthogonality on a random symmetric matrix
{
  const n = 40, A = GG.zeros(n * n);
  for (let i = 0; i < n; i++) for (let j = i; j < n; j++) { const v = r.normal(); A[i * n + j] = v; A[j * n + i] = v; }
  const E = GG.symEig(A, n); let res = 0, orth = 0;
  for (let k = 0; k < n; k++) {
    const v = GG.zeros(n); for (let i = 0; i < n; i++) v[i] = E.vecs[i * n + k];
    const Av = GG.matvec(A, v, n);
    for (let i = 0; i < n; i++) res = Math.max(res, Math.abs(Av[i] - E.vals[k] * v[i]));
    for (let l = 0; l < n; l++) { let s = 0; for (let i = 0; i < n; i++) s += E.vecs[i * n + k] * E.vecs[i * n + l]; orth = Math.max(orth, Math.abs(s - (k === l ? 1 : 0))); }
  }
  ok('symEig residual', res < 1e-11, res.toExponential(2));
  ok('symEig orthogonality', orth < 1e-12, orth.toExponential(2));
  ok('symEig descending', Array.from(E.vals).every((v, i, a) => i === 0 || a[i - 1] >= v));
  const T = GG.symEigTop((x) => GG.matvec(A, x, n), n, 3, { iters: 400, tol: 1e-13 });
  const byAbs = Array.from(E.vals).sort((a, b) => Math.abs(b) - Math.abs(a)).slice(0, 3).sort((a, b) => b - a);
  ok('symEigTop matches symEig (largest |.|)', byAbs.every((v, i) => Math.abs(v - T.vals[i]) < 1e-6), Array.from(T.vals).map((v) => v.toFixed(5)).join(','));
}

// eigvalsGeneral: cyclic permutation (roots of unity), and a random matrix via trace / det-free invariants
{
  for (const n of [7, 60, 61]) {
    const U = GG.zeros(n * n); for (let i = 0; i < n; i++) U[i * n + ((i + 1) % n)] = 1;
    const E = GG.eigvalsGeneral(U, n);
    const ang = Array.from(E.re, (x, i) => Math.atan2(E.im[i], x)).sort((a, b) => a - b);
    let radErr = 0, angErr = 0;
    for (let i = 0; i < n; i++) radErr = Math.max(radErr, Math.abs(Math.hypot(E.re[i], E.im[i]) - 1));
    const want = Array.from({ length: n }, (_, k) => { let a = 2 * Math.PI * k / n; if (a > Math.PI) a -= 2 * Math.PI; return a; }).sort((a, b) => a - b);
    for (let i = 0; i < n; i++) angErr = Math.max(angErr, Math.abs(ang[i] - want[i]));
    ok('eigvalsGeneral: ' + n + '-cycle on the unit circle', radErr < 1e-10 && angErr < 1e-9, radErr.toExponential(1) + ' ' + angErr.toExponential(1));
  }
  // x -> 2x mod 61 times ring heat noise: moduli must be geometric means of the multiplier over Fourier-index cycles
  const n = 61, s = 1, U = GG.zeros(n * n), N = GG.zeros(n * n);
  for (let i = 0; i < n; i++) U[i * n + ((2 * i) % n)] = 1;
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { let v = 0; for (let k = 0; k < n; k++) v += Math.exp(-s * (1 - Math.cos(2 * Math.PI * k / n))) * Math.cos(2 * Math.PI * k * (i - j) / n); N[i * n + j] = v / n; }
  const P = GG.matmul(U, N, n), E = GG.eigvalsGeneral(P, n);
  const mods = Array.from(E.re, (x, i) => Math.hypot(x, E.im[i])).sort((a, b) => b - a);
  let lg = 0; for (let k = 1; k < n; k++) lg += -s * (1 - Math.cos(2 * Math.PI * k / n)); const gm = Math.exp(lg / 60);
  ok('scrambler x->2x mod 61 with heat noise: top modulus 1', Math.abs(mods[0] - 1) < 1e-9, mods[0]);
  ok('scrambler: other 60 moduli equal the geometric mean', mods.slice(1).every((m) => Math.abs(m - gm) < 1e-7), 'gm=' + gm.toFixed(4) + ' got ' + mods[1].toFixed(4) + '..' + mods[60].toFixed(4));
  const PtP = GG.matmul(GG.transpose(P, n), P, n), N2 = GG.matmul(N, N, n); let dev = 0;
  for (let i = 0; i < n * n; i++) dev = Math.max(dev, Math.abs(PtP[i] - N2[i]));
  ok('P^T P = N^2', dev < 1e-13, dev.toExponential(1));
  const m = 30, A = GG.zeros(m * m); for (let i = 0; i < m * m; i++) A[i] = r.normal();
  const Ea = GG.eigvalsGeneral(A, m); let tr = 0, sre = 0, sim = 0, tr2 = 0, s2 = 0;
  for (let i = 0; i < m; i++) { tr += A[i * m + i]; sre += Ea.re[i]; sim += Ea.im[i]; s2 += Ea.re[i] * Ea.re[i] - Ea.im[i] * Ea.im[i]; }
  const A2 = GG.matmul(A, A, m); for (let i = 0; i < m; i++) tr2 += A2[i * m + i];
  ok('eigvalsGeneral: trace, trace of square, conjugate pairs', Math.abs(tr - sre) < 1e-9 && Math.abs(sim) < 1e-9 && Math.abs(tr2 - s2) < 1e-8, (tr - sre).toExponential(1) + ' ' + (tr2 - s2).toExponential(1));
}

// MDS round trip, double centring, Procrustes
{
  const n = 9, d = 2, X = GG.zeros(n * d); for (let i = 0; i < n * d; i++) X[i] = r.normal();
  const D2 = GG.pairwiseSqDist(X, n, d), M = GG.classicalMDS(D2, n, 2);
  const Y = GG.procrustes(M.X, X, n, d); let err = 0; for (let i = 0; i < n * d; i++) err = Math.max(err, Math.abs(Y[i] - X[i]));
  ok('classical MDS + Procrustes recovers points', err < 1e-9, err.toExponential(1));
  ok('Gram of planar points has rank 2', Math.abs(M.vals[2]) < 1e-10 && M.vals[1] > 1e-3);
  const D2b = GG.sqDistOfGram(GG.doubleCenter(D2, n), n); let e2 = 0; for (let i = 0; i < n * n; i++) e2 = Math.max(e2, Math.abs(D2b[i] - D2[i]));
  ok('d2 = Gii + Gjj - 2Gij inverts double centring', e2 < 1e-10, e2.toExponential(1));
  // eight equally spaced circle points with arc distances: min Gram eigenvalue is -pi^2/4
  const m = 8, A2 = GG.zeros(m * m); for (let i = 0; i < m; i++) for (let j = 0; j < m; j++) { const k = Math.min(Math.abs(i - j), m - Math.abs(i - j)); const a = 2 * Math.PI * k / m; A2[i * m + j] = a * a; }
  const Ea = GG.symEig(GG.doubleCenter(A2, m), m);
  ok('arc distances on 8-point circle: min eigenvalue -pi^2/4', Math.abs(Ea.vals[m - 1] + Math.PI * Math.PI / 4) < 1e-9, Ea.vals[m - 1]);
}

// graphs: Dijkstra on a ring, heat/resistance on a path with conductances 1 and 2
{
  const n = 12, g = GG.emptyGraph(n); for (let i = 0; i < n; i++) GG.addEdge(g, i, (i + 1) % n, 1, 1);
  const D = GG.allPairs(g); ok('Dijkstra ring distances', D[0 * n + 6] === 6 && D[0 * n + 9] === 3);
  const W = Float64Array.from([0, 1, 0, 1, 0, 2, 0, 2, 0]), L = GG.laplacianMatrix(W, 3), E = GG.symEig(L, 3);
  const Lp = GG.spectralFn(E, 3, (v) => (v > 1e-12 ? 1 / v : 0));
  const R = Lp[0] + Lp[8] - 2 * Lp[2];
  ok('effective resistance of path (1, 2) is 1.5; commute time 9', Math.abs(R - 1.5) < 1e-12 && Math.abs(R * 6 - 9) < 1e-11, R);
  const X = GG.zeros(n * 2); for (let i = 0; i < n; i++) { X[2 * i] = r.normal(); X[2 * i + 1] = r.normal(); }
  for (let it = 0; it < 400; it++) GG.smacofStep(X, n, 2, D);
  // a ring's hop metric embeds as a regular polygon up to stress; just check the stress is small-ish and symmetric
  ok('SMACOF lays out a ring', GG.stress1(X, n, 2, D) < 0.25, GG.stress1(X, n, 2, D).toFixed(3));
  const c = GG.components(g); ok('components', c.count === 1);
  const N = GG.sinkhornSym(GG.affinityMatrix(GG.kernelGraph(X, n, 2, { sigma: 2 })), n, 2000); let dev = 0;
  for (let i = 0; i < n; i++) { let s = 0; for (let j = 0; j < n; j++) s += N[i * n + j]; dev = Math.max(dev, Math.abs(s - 1)); }
  ok('sinkhornSym is doubly stochastic', dev < 1e-9, dev.toExponential(1));
}

// transport: Hungarian vs wasserstein1 on uniform measures; Ollivier curvature of the triangular lattice edge is 0
{
  const k = 6, C = GG.zeros(k * k); for (let i = 0; i < k * k; i++) C[i] = Math.floor(r() * 5);
  const H = GG.hungarian(C, k), mu = GG.zeros(k).fill(1 / k), Wd = GG.wasserstein1(mu, mu, C, k, k);
  ok('wasserstein1 agrees with Hungarian on uniform measures', Math.abs(Wd.cost - H.cost / k) < 1e-10, Wd.cost + ' vs ' + H.cost / k);
  // triangular lattice patch
  const R = 5, id = new Map(), pts = []; for (let a = -R; a <= R; a++) for (let b = -R; b <= R; b++) { id.set(a + ',' + b, pts.length); pts.push([a, b]); }
  const g = GG.emptyGraph(pts.length);
  for (const [a, b] of pts) for (const [da, db] of [[1, 0], [0, 1], [1, -1]]) { const j = id.get((a + da) + ',' + (b + db)); if (j !== undefined) GG.addEdge(g, id.get(a + ',' + b), j, 1, 1); }
  const x = id.get('0,0'), y = id.get('1,0'), nx = g.nbr[x], ny = g.nbr[y], hops = new Map();
  const C2 = GG.zeros(nx.length * ny.length);
  nx.forEach((u, i) => { if (!hops.has(u)) hops.set(u, GG.dijkstra(g, u, false).dist); ny.forEach((v, j) => { C2[i * ny.length + j] = hops.get(u)[v]; }); });
  const W1 = GG.wasserstein1(GG.zeros(6).fill(1 / 6), GG.zeros(6).fill(1 / 6), C2, 6, 6).cost;
  ok('Ollivier curvature of a triangular-lattice edge is 0', Math.abs(1 - W1) < 1e-12, 1 - W1);
}

console.log(fails ? fails + ' FAILED' : 'all passed');
process.exit(fails ? 1 : 0);
