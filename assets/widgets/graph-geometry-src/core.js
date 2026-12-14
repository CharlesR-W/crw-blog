/* Graph-geometry numerical core. Pure functions, no DOM; runs in the browser and under node.
   Mirrors graph-geometry-src/reference.py.  Dense matrices are Float64Array, row-major, n*n unless stated.
   Point sets are Float64Array(n*d), row i = point i. */
const GG = (() => {
  'use strict';
  const EPS = Math.pow(2, -52);

  // ------------------------------------------------------------------ random numbers
  function rng(seed) {
    let a = (seed >>> 0) || 1;
    const next = () => {
      a = (a + 0x6D2B79F5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    let spare = null;
    next.normal = () => {
      if (spare !== null) { const s = spare; spare = null; return s; }
      let u = 0; while (u <= 1e-300) u = next();
      const v = next(), r = Math.sqrt(-2 * Math.log(u));
      spare = r * Math.sin(2 * Math.PI * v);
      return r * Math.cos(2 * Math.PI * v);
    };
    next.int = (m) => Math.min(m - 1, Math.floor(next() * m));
    next.shuffle = (arr) => { for (let i = arr.length - 1; i > 0; i--) { const j = next.int(i + 1); const t = arr[i]; arr[i] = arr[j]; arr[j] = t; } return arr; };
    return next;
  }

  // ------------------------------------------------------------------ small dense helpers
  const zeros = (n) => new Float64Array(n);
  function eye(n) { const A = zeros(n * n); for (let i = 0; i < n; i++) A[i * n + i] = 1; return A; }
  function matmul(A, B, n, m, p) { // A is n*m, B is m*p (defaults square)
    m = m || n; p = p || m;
    const C = zeros(n * p);
    for (let i = 0; i < n; i++) for (let k = 0; k < m; k++) {
      const a = A[i * m + k]; if (a === 0) continue;
      for (let j = 0; j < p; j++) C[i * p + j] += a * B[k * p + j];
    }
    return C;
  }
  function transpose(A, n, m) { m = m || n; const T = zeros(n * m); for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) T[j * n + i] = A[i * m + j]; return T; }
  function matvec(A, x, n, m) { m = m || n; const y = zeros(n); for (let i = 0; i < n; i++) { let s = 0; for (let j = 0; j < m; j++) s += A[i * m + j] * x[j]; y[i] = s; } return y; }
  function vecmat(x, A, n) { const y = zeros(n); for (let i = 0; i < n; i++) { const a = x[i]; if (a === 0) continue; for (let j = 0; j < n; j++) y[j] += a * A[i * n + j]; } return y; }
  const dot = (a, b) => { let s = 0; for (let i = 0; i < a.length; i++) s += a[i] * b[i]; return s; };
  const norm = (a) => Math.sqrt(dot(a, a));

  // ------------------------------------------------------------------ symmetric eigenproblem (tred2 + tql2, after JAMA / EISPACK)
  // Returns { vals: Float64Array(n) descending, vecs: Float64Array(n*n) with eigenvector k in COLUMN k: vecs[i*n+k] }.
  function symEig(A, n) {
    const V = []; for (let i = 0; i < n; i++) V.push(Float64Array.from(A.subarray(i * n, i * n + n)));
    const d = zeros(n), e = zeros(n);
    for (let j = 0; j < n; j++) d[j] = V[n - 1][j];
    for (let i = n - 1; i > 0; i--) {
      let scale = 0, h = 0;
      for (let k = 0; k < i; k++) scale += Math.abs(d[k]);
      if (scale === 0) {
        e[i] = d[i - 1];
        for (let j = 0; j < i; j++) { d[j] = V[i - 1][j]; V[i][j] = 0; V[j][i] = 0; }
      } else {
        for (let k = 0; k < i; k++) { d[k] /= scale; h += d[k] * d[k]; }
        let f = d[i - 1], g = Math.sqrt(h); if (f > 0) g = -g;
        e[i] = scale * g; h -= f * g; d[i - 1] = f - g;
        for (let j = 0; j < i; j++) e[j] = 0;
        for (let j = 0; j < i; j++) {
          f = d[j]; V[j][i] = f; g = e[j] + V[j][j] * f;
          for (let k = j + 1; k <= i - 1; k++) { g += V[k][j] * d[k]; e[k] += V[k][j] * f; }
          e[j] = g;
        }
        f = 0;
        for (let j = 0; j < i; j++) { e[j] /= h; f += e[j] * d[j]; }
        const hh = f / (h + h);
        for (let j = 0; j < i; j++) e[j] -= hh * d[j];
        for (let j = 0; j < i; j++) {
          f = d[j]; g = e[j];
          for (let k = j; k <= i - 1; k++) V[k][j] -= (f * e[k] + g * d[k]);
          d[j] = V[i - 1][j]; V[i][j] = 0;
        }
      }
      d[i] = h;
    }
    for (let i = 0; i < n - 1; i++) {
      V[n - 1][i] = V[i][i]; V[i][i] = 1; const h = d[i + 1];
      if (h !== 0) {
        for (let k = 0; k <= i; k++) d[k] = V[k][i + 1] / h;
        for (let j = 0; j <= i; j++) {
          let g = 0;
          for (let k = 0; k <= i; k++) g += V[k][i + 1] * V[k][j];
          for (let k = 0; k <= i; k++) V[k][j] -= g * d[k];
        }
      }
      for (let k = 0; k <= i; k++) V[k][i + 1] = 0;
    }
    for (let j = 0; j < n; j++) { d[j] = V[n - 1][j]; V[n - 1][j] = 0; }
    V[n - 1][n - 1] = 1; e[0] = 0;
    // tql2
    for (let i = 1; i < n; i++) e[i - 1] = e[i];
    e[n - 1] = 0;
    let f = 0, tst1 = 0;
    for (let l = 0; l < n; l++) {
      tst1 = Math.max(tst1, Math.abs(d[l]) + Math.abs(e[l]));
      let m = l;
      while (m < n) { if (Math.abs(e[m]) <= EPS * tst1) break; m++; }
      if (m > l) {
        let iter = 0;
        do {
          iter++;
          let g = d[l], p = (d[l + 1] - g) / (2 * e[l]), r = Math.hypot(p, 1); if (p < 0) r = -r;
          d[l] = e[l] / (p + r); d[l + 1] = e[l] * (p + r);
          const dl1 = d[l + 1]; let h = g - d[l];
          for (let i = l + 2; i < n; i++) d[i] -= h;
          f += h;
          p = d[m]; let c = 1, c2 = c, c3 = c; const el1 = e[l + 1]; let s = 0, s2 = 0;
          for (let i = m - 1; i >= l; i--) {
            c3 = c2; c2 = c; s2 = s;
            g = c * e[i]; h = c * p; r = Math.hypot(p, e[i]);
            e[i + 1] = s * r; s = e[i] / r; c = p / r; p = c * d[i] - s * g;
            d[i + 1] = h + s * (c * g + s * d[i]);
            for (let k = 0; k < n; k++) { const Vk = V[k]; h = Vk[i + 1]; Vk[i + 1] = s * Vk[i] + c * h; Vk[i] = c * Vk[i] - s * h; }
          }
          p = -s * s2 * c3 * el1 * e[l] / dl1;
          e[l] = s * p; d[l] = c * p;
        } while (Math.abs(e[l]) > EPS * tst1 && iter < 200);
      }
      d[l] = d[l] + f; e[l] = 0;
    }
    const order = Array.from({ length: n }, (_, i) => i).sort((a, b) => d[b] - d[a]);
    const vals = zeros(n), vecs = zeros(n * n);
    order.forEach((src, k) => { vals[k] = d[src]; for (let i = 0; i < n; i++) vecs[i * n + k] = V[i][src]; });
    return { vals, vecs };
  }

  // Top-k eigenpairs of a symmetric operator given as apply(x)->y (orthogonal iteration + Rayleigh-Ritz).
  // Converges to the k eigenvalues of largest magnitude; shift the operator if you need the algebraically largest.
  // warm: optional Float64Array(n*k) start (columns), which makes repeated calls on a slowly changing operator cheap.
  function symEigTop(apply, n, k, opts) {
    opts = opts || {};
    const iters = opts.iters || 60, tol = opts.tol || 1e-9, r = rng(opts.seed || 7);
    const p = Math.min(n, k + (opts.extra === undefined ? Math.min(8, k) : opts.extra));
    let Q = []; // p columns
    for (let c = 0; c < p; c++) {
      const v = zeros(n);
      if (opts.warm && c < k) for (let i = 0; i < n; i++) v[i] = opts.warm[i * k + c]; else for (let i = 0; i < n; i++) v[i] = r.normal();
      Q.push(v);
    }
    const orth = (Q) => { // modified Gram-Schmidt, twice
      for (let pass = 0; pass < 2; pass++) for (let c = 0; c < Q.length; c++) {
        for (let b = 0; b < c; b++) { const s = dot(Q[b], Q[c]); for (let i = 0; i < n; i++) Q[c][i] -= s * Q[b][i]; }
        let nn = norm(Q[c]);
        if (nn < 1e-300) { for (let i = 0; i < n; i++) Q[c][i] = r.normal(); nn = norm(Q[c]); }
        for (let i = 0; i < n; i++) Q[c][i] /= nn;
      }
    };
    orth(Q);
    let vals = zeros(p), prev = null;
    for (let it = 0; it < iters; it++) {
      const AQ = Q.map((q) => apply(q));
      const H = zeros(p * p);
      for (let a = 0; a < p; a++) for (let b = a; b < p; b++) { const s = dot(Q[a], AQ[b]); H[a * p + b] = s; H[b * p + a] = s; }
      const E = symEig(H, p);
      // order Ritz pairs by |value|
      const ord = Array.from({ length: p }, (_, i) => i).sort((a, b) => Math.abs(E.vals[b]) - Math.abs(E.vals[a]));
      const Qn = [];
      for (let c = 0; c < p; c++) {
        const v = zeros(n), src = ord[c];
        for (let a = 0; a < p; a++) { const w = E.vecs[a * p + src]; if (w === 0) continue; const col = AQ[a]; for (let i = 0; i < n; i++) v[i] += w * col[i]; }
        Qn.push(v); vals[c] = E.vals[src];
      }
      Q = Qn; orth(Q);
      if (prev) { let dmax = 0; for (let c = 0; c < k; c++) dmax = Math.max(dmax, Math.abs(vals[c] - prev[c])); if (dmax < tol * (Math.abs(vals[0]) + 1e-300)) break; }
      prev = Float64Array.from(vals);
    }
    // final Rayleigh-Ritz so the returned vectors are Ritz vectors of the returned values
    const AQ = Q.map((q) => apply(q));
    const H = zeros(p * p);
    for (let a = 0; a < p; a++) for (let b = a; b < p; b++) { const s = dot(Q[a], AQ[b]); H[a * p + b] = s; H[b * p + a] = s; }
    const E = symEig(H, p);
    const ord = Array.from({ length: p }, (_, i) => i).sort((a, b) => Math.abs(E.vals[b]) - Math.abs(E.vals[a])).slice(0, k)
      .sort((a, b) => E.vals[b] - E.vals[a]);
    const outVals = zeros(k), outVecs = zeros(n * k);
    ord.forEach((src, c) => {
      outVals[c] = E.vals[src];
      for (let a = 0; a < p; a++) { const w = E.vecs[a * p + src]; if (w === 0) continue; const col = Q[a]; for (let i = 0; i < n; i++) outVecs[i * k + c] += w * col[i]; }
    });
    return { vals: outVals, vecs: outVecs };
  }

  // ------------------------------------------------------------------ eigenvalues of a real general matrix (orthes + hqr, after JAMA / EISPACK)
  // Returns { re, im } (Float64Array(n) each), unordered.
  function eigvalsGeneral(A, n) {
    const H = []; for (let i = 0; i < n; i++) H.push(Float64Array.from(A.subarray(i * n, i * n + n)));
    const re = zeros(n), im = zeros(n);
    if (n === 0) return { re, im };
    const low = 0, high = n - 1, ort = zeros(n);
    for (let m = low + 1; m <= high - 1; m++) {
      let scale = 0;
      for (let i = m; i <= high; i++) scale += Math.abs(H[i][m - 1]);
      if (scale !== 0) {
        let h = 0;
        for (let i = high; i >= m; i--) { ort[i] = H[i][m - 1] / scale; h += ort[i] * ort[i]; }
        let g = Math.sqrt(h); if (ort[m] > 0) g = -g;
        h -= ort[m] * g; ort[m] -= g;
        for (let j = m; j < n; j++) {
          let f = 0;
          for (let i = high; i >= m; i--) f += ort[i] * H[i][j];
          f /= h;
          for (let i = m; i <= high; i++) H[i][j] -= f * ort[i];
        }
        for (let i = 0; i <= high; i++) {
          let f = 0;
          for (let j = high; j >= m; j--) f += ort[j] * H[i][j];
          f /= h;
          for (let j = m; j <= high; j++) H[i][j] -= f * ort[j];
        }
        ort[m] = scale * ort[m];
        H[m][m - 1] = scale * g;
      }
    }
    for (let i = 2; i < n; i++) for (let j = 0; j < i - 1; j++) H[i][j] = 0;
    let nn = n - 1, exshift = 0, p = 0, q = 0, r = 0, s = 0, z = 0, w, x, y, hnorm = 0, iter = 0, total = 0;
    for (let i = 0; i < n; i++) for (let j = Math.max(i - 1, 0); j < n; j++) hnorm += Math.abs(H[i][j]);
    while (nn >= low) {
      let l = nn;
      while (l > low) {
        s = Math.abs(H[l - 1][l - 1]) + Math.abs(H[l][l]);
        if (s === 0) s = hnorm;
        if (Math.abs(H[l][l - 1]) < EPS * s) break;
        l--;
      }
      if (l === nn) {
        H[nn][nn] += exshift; re[nn] = H[nn][nn]; im[nn] = 0; nn--; iter = 0;
      } else if (l === nn - 1) {
        w = H[nn][nn - 1] * H[nn - 1][nn];
        p = (H[nn - 1][nn - 1] - H[nn][nn]) / 2;
        q = p * p + w;
        z = Math.sqrt(Math.abs(q));
        H[nn][nn] += exshift; H[nn - 1][nn - 1] += exshift;
        x = H[nn][nn];
        if (q >= 0) {
          z = p >= 0 ? p + z : p - z;
          re[nn - 1] = x + z; re[nn] = re[nn - 1];
          if (z !== 0) re[nn] = x - w / z;
          im[nn - 1] = 0; im[nn] = 0;
        } else { re[nn - 1] = x + p; re[nn] = x + p; im[nn - 1] = z; im[nn] = -z; }
        nn -= 2; iter = 0;
      } else {
        x = H[nn][nn]; y = 0; w = 0;
        if (l < nn) { y = H[nn - 1][nn - 1]; w = H[nn][nn - 1] * H[nn - 1][nn]; }
        if (iter === 10 || (iter > 30 && iter % 10 === 0)) {
          exshift += x;
          for (let i = low; i <= nn; i++) H[i][i] -= x;
          s = Math.abs(H[nn][nn - 1]) + Math.abs(H[nn - 1][nn - 2]);
          x = y = 0.75 * s; w = -0.4375 * s * s;
        }
        if (iter === 30) {
          s = (y - x) / 2; s = s * s + w;
          if (s > 0) {
            s = Math.sqrt(s); if (y < x) s = -s;
            s = x - w / ((y - x) / 2 + s);
            for (let i = low; i <= nn; i++) H[i][i] -= s;
            exshift += s; x = y = w = 0.964;
          }
        }
        iter++; total++;
        if (total > 300 * n + 3000) { // give up gracefully: report the diagonal of what is left
          for (let i = low; i <= nn; i++) { re[i] = H[i][i] + exshift; im[i] = NaN; }
          break;
        }
        let m = nn - 2;
        while (m >= l) {
          z = H[m][m]; r = x - z; s = y - z;
          p = (r * s - w) / H[m + 1][m] + H[m][m + 1];
          q = H[m + 1][m + 1] - z - r - s;
          r = H[m + 2][m + 1];
          s = Math.abs(p) + Math.abs(q) + Math.abs(r);
          p /= s; q /= s; r /= s;
          if (m === l) break;
          if (Math.abs(H[m][m - 1]) * (Math.abs(q) + Math.abs(r)) <
            EPS * (Math.abs(p) * (Math.abs(H[m - 1][m - 1]) + Math.abs(z) + Math.abs(H[m + 1][m + 1])))) break;
          m--;
        }
        for (let i = m + 2; i <= nn; i++) { H[i][i - 2] = 0; if (i > m + 2) H[i][i - 3] = 0; }
        for (let k = m; k <= nn - 1; k++) {
          const notlast = (k !== nn - 1);
          if (k !== m) {
            p = H[k][k - 1]; q = H[k + 1][k - 1]; r = notlast ? H[k + 2][k - 1] : 0;
            x = Math.abs(p) + Math.abs(q) + Math.abs(r);
            if (x !== 0) { p /= x; q /= x; r /= x; }
          }
          if (x === 0) break;
          s = Math.sqrt(p * p + q * q + r * r);
          if (p < 0) s = -s;
          if (s !== 0) {
            if (k !== m) H[k][k - 1] = -s * x;
            else if (l !== m) H[k][k - 1] = -H[k][k - 1];
            p += s; x = p / s; y = q / s; z = r / s; q /= p; r /= p;
            for (let j = k; j < n; j++) {
              p = H[k][j] + q * H[k + 1][j];
              if (notlast) { p += r * H[k + 2][j]; H[k + 2][j] -= p * z; }
              H[k][j] -= p * x; H[k + 1][j] -= p * y;
            }
            const imax = Math.min(nn, k + 3);
            for (let i = 0; i <= imax; i++) {
              p = x * H[i][k] + y * H[i][k + 1];
              if (notlast) { p += z * H[i][k + 2]; H[i][k + 2] -= p * r; }
              H[i][k] -= p; H[i][k + 1] -= p * q;
            }
          }
        }
      }
    }
    return { re, im };
  }

  // ------------------------------------------------------------------ distances, Gram matrices, classical MDS
  function pairwiseSqDist(X, n, d) {
    const D2 = zeros(n * n);
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
      let s = 0; for (let a = 0; a < d; a++) { const t = X[i * d + a] - X[j * d + a]; s += t * t; }
      D2[i * n + j] = s; D2[j * n + i] = s;
    }
    return D2;
  }
  function gramOf(X, n, d) { // G = X X^T about the coordinate origin (no centring)
    const G = zeros(n * n);
    for (let i = 0; i < n; i++) for (let j = i; j < n; j++) {
      let s = 0; for (let a = 0; a < d; a++) s += X[i * d + a] * X[j * d + a];
      G[i * n + j] = s; G[j * n + i] = s;
    }
    return G;
  }
  function sqDistOfGram(G, n) { // d2_ij = G_ii + G_jj - 2 G_ij
    const D2 = zeros(n * n);
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) D2[i * n + j] = G[i * n + i] + G[j * n + j] - 2 * G[i * n + j];
    return D2;
  }
  // G = -1/2 J D2 J with J = I - 1 m^T; m defaults to uniform weights (origin at the centroid). m must sum to 1.
  function doubleCenter(D2, n, m) {
    const row = zeros(n), col = zeros(n); let tot = 0;
    const wt = (j) => (m ? m[j] : 1 / n);
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { row[i] += D2[i * n + j] * wt(j); col[j] += D2[i * n + j] * wt(i); }
    for (let i = 0; i < n; i++) tot += row[i] * wt(i);
    const G = zeros(n * n);
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) G[i * n + j] = -0.5 * (D2[i * n + j] - row[i] - col[j] + tot);
    return G;
  }
  // Coordinates from a Gram matrix: X = V_k sqrt(max(lambda_k, 0)). Returns all eigenvalues too.
  function embedGram(G, n, k) {
    const E = symEig(G, n), X = zeros(n * k);
    for (let c = 0; c < k; c++) { const s = Math.sqrt(Math.max(E.vals[c], 0)); for (let i = 0; i < n; i++) X[i * k + c] = E.vecs[i * n + c] * s; }
    return { X, vals: E.vals, vecs: E.vecs };
  }
  function classicalMDS(D2, n, k) { return embedGram(doubleCenter(D2, n), n, k); }

  // Orthogonal Procrustes: rotate/reflect (and translate) X (n*d) to best match Y (n*d). d = 2 or 3. Returns a new array.
  function procrustes(X, Y, n, d, opts) {
    opts = opts || {};
    const mx = zeros(d), my = zeros(d);
    for (let i = 0; i < n; i++) for (let a = 0; a < d; a++) { mx[a] += X[i * d + a] / n; my[a] += Y[i * d + a] / n; }
    const M = zeros(d * d); // M = Xc^T Yc
    for (let i = 0; i < n; i++) for (let a = 0; a < d; a++) for (let b = 0; b < d; b++) M[a * d + b] += (X[i * d + a] - mx[a]) * (Y[i * d + b] - my[b]);
    // polar factor R = M (M^T M)^{-1/2}; X R ~ Y
    const MtM = matmul(transpose(M, d), M, d), E = symEig(MtM, d);
    const S = zeros(d * d);
    const top = Math.max(E.vals[0], 1e-300);
    let rankDef = false;
    for (let c = 0; c < d; c++) {
      if (E.vals[c] <= 1e-12 * top) { rankDef = true; continue; }
      const inv = 1 / Math.sqrt(E.vals[c]);
      for (let a = 0; a < d; a++) for (let b = 0; b < d; b++) S[a * d + b] += inv * E.vecs[a * d + c] * E.vecs[b * d + c];
    }
    let R = matmul(M, S, d);
    if (rankDef) { // complete to an orthogonal matrix: send the left null directions of M (X side) to its right null directions (Y side)
      const EL = symEig(matmul(M, transpose(M, d), d), d);
      for (let c = 0; c < d; c++) if (E.vals[c] <= 1e-12 * top) for (let a = 0; a < d; a++) for (let b = 0; b < d; b++) R[a * d + b] += EL.vecs[a * d + c] * E.vecs[b * d + c];
    }
    if (opts.noReflect) { // force det +1 by flipping the weakest direction
      const det = d === 2 ? R[0] * R[3] - R[1] * R[2]
        : R[0] * (R[4] * R[8] - R[5] * R[7]) - R[1] * (R[3] * R[8] - R[5] * R[6]) + R[2] * (R[3] * R[7] - R[4] * R[6]);
      if (det < 0) { const c = d - 1; for (let a = 0; a < d; a++) { let pa = 0; for (let b = 0; b < d; b++) pa += R[a * d + b] * E.vecs[b * d + c]; for (let b = 0; b < d; b++) R[a * d + b] -= 2 * pa * E.vecs[b * d + c]; } }
    }
    const out = zeros(n * d);
    for (let i = 0; i < n; i++) for (let b = 0; b < d; b++) {
      let s = 0; for (let a = 0; a < d; a++) s += (X[i * d + a] - mx[a]) * R[a * d + b];
      out[i * d + b] = s + (opts.keepCentre ? mx[b] : my[b]);
    }
    return out;
  }

  // ------------------------------------------------------------------ graphs
  // A graph is { n, nbr: Int32Array[] (per node), w: Float64Array[] (affinity, larger = closer), len: Float64Array[] (edge length) }.
  // Graphs are stored symmetric unless a function says otherwise.
  function emptyGraph(n) { return { n, nbr: Array.from({ length: n }, () => []), w: Array.from({ length: n }, () => []), len: Array.from({ length: n }, () => []) }; }
  function addEdge(g, i, j, w, len) {
    if (i === j) return;
    const set = (a, b) => { const k = g.nbr[a].indexOf(b); if (k >= 0) { g.w[a][k] = w; g.len[a][k] = len; } else { g.nbr[a].push(b); g.w[a].push(w); g.len[a].push(len); } };
    set(i, j); set(j, i);
  }
  function removeEdge(g, i, j) {
    const del = (a, b) => { const k = g.nbr[a].indexOf(b); if (k >= 0) { g.nbr[a].splice(k, 1); g.w[a].splice(k, 1); g.len[a].splice(k, 1); } };
    del(i, j); del(j, i);
  }
  function edgeList(g) { const E = []; for (let i = 0; i < g.n; i++) for (let k = 0; k < g.nbr[i].length; k++) { const j = g.nbr[i][k]; if (j > i) E.push([i, j, g.w[i][k], g.len[i][k]]); } return E; }
  // Gaussian-kernel graph on points: w = exp(-|x-y|^2 / (2 sigma^2)), kept if |x-y| <= cut*sigma (default 3) and/or among the k nearest.
  // opts: { sigma, cut, k (mutual-or kNN, symmetrised by union), minW }. Edge length = Euclidean distance.
  function kernelGraph(X, n, d, opts) {
    const g = emptyGraph(n), sigma = opts.sigma, cut = opts.cut === undefined ? 3 : opts.cut, k = opts.k || 0;
    const r2max = sigma ? (cut * sigma) * (cut * sigma) : Infinity;
    for (let i = 0; i < n; i++) {
      const cand = [];
      for (let j = 0; j < n; j++) {
        if (j === i) continue;
        let s = 0; for (let a = 0; a < d; a++) { const t = X[i * d + a] - X[j * d + a]; s += t * t; }
        if (k || s <= r2max) cand.push([s, j]);
      }
      if (k) { cand.sort((p, q) => p[0] - q[0]); cand.length = Math.min(cand.length, k); }
      for (const [s, j] of cand) {
        if (!k && j < i) continue;
        if (sigma && !k && s > r2max) continue;
        const w = sigma ? Math.exp(-s / (2 * sigma * sigma)) : 1;
        addEdge(g, i, j, w, Math.sqrt(s));
      }
    }
    return g;
  }
  function degrees(g) { const q = zeros(g.n); for (let i = 0; i < g.n; i++) { let s = 0; for (const w of g.w[i]) s += w; q[i] = s; } return q; }
  function components(g) {
    const comp = new Int32Array(g.n).fill(-1); let c = 0;
    for (let s = 0; s < g.n; s++) {
      if (comp[s] >= 0) continue;
      const stack = [s]; comp[s] = c;
      while (stack.length) { const u = stack.pop(); for (const v of g.nbr[u]) if (comp[v] < 0) { comp[v] = c; stack.push(v); } }
      c++;
    }
    return { comp, count: c };
  }
  // Dense matrices from a graph.
  function affinityMatrix(g) { const n = g.n, W = zeros(n * n); for (let i = 0; i < n; i++) for (let k = 0; k < g.nbr[i].length; k++) W[i * n + g.nbr[i][k]] = g.w[i][k]; return W; }
  function walkMatrix(W, n, lazy) { // row-stochastic P = D^-1 W; optional laziness: P <- (1-lazy) P + lazy I. Isolated nodes stay put.
    const P = zeros(n * n);
    for (let i = 0; i < n; i++) {
      let s = 0; for (let j = 0; j < n; j++) s += W[i * n + j];
      if (s <= 0) { P[i * n + i] = 1; continue; }
      for (let j = 0; j < n; j++) P[i * n + j] = W[i * n + j] / s;
    }
    if (lazy) for (let i = 0; i < n * n; i++) P[i] *= (1 - lazy);
    if (lazy) for (let i = 0; i < n; i++) P[i * n + i] += lazy;
    return P;
  }
  function laplacianMatrix(W, n) { // combinatorial L = D - W  (positive semi-definite)
    const L = zeros(n * n);
    for (let i = 0; i < n; i++) { let s = 0; for (let j = 0; j < n; j++) { if (j !== i) { L[i * n + j] = -W[i * n + j]; s += W[i * n + j]; } } L[i * n + i] = s; }
    return L;
  }
  // Sinkhorn: scale a symmetric nonnegative W to a symmetric doubly stochastic matrix D W D.
  function sinkhornSym(W, n, iters) {
    const d = zeros(n).fill(1);
    for (let it = 0; it < (iters || 200); it++) {
      let maxdev = 0;
      for (let i = 0; i < n; i++) {
        let s = 0; for (let j = 0; j < n; j++) s += W[i * n + j] * d[j];
        const t = s > 0 ? 1 / s : 1;
        maxdev = Math.max(maxdev, Math.abs(d[i] * s - 1));
        d[i] = Math.sqrt(d[i] * t); // damped (geometric-mean) update keeps the symmetric iteration from oscillating
      }
      if (maxdev < 1e-13) break;
    }
    const N = zeros(n * n);
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) N[i * n + j] = d[i] * W[i * n + j] * d[j];
    return N;
  }

  // ------------------------------------------------------------------ shortest paths
  function dijkstra(g, src, useLen) { // useLen false -> hop counts
    const n = g.n, dist = zeros(n).fill(Infinity), prev = new Int32Array(n).fill(-1);
    const heap = [[0, src]]; dist[src] = 0;
    const push = (item) => { heap.push(item); let i = heap.length - 1; while (i > 0) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; const t = heap[p]; heap[p] = heap[i]; heap[i] = t; i = p; } };
    const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; let i = 0; for (;;) { const l = 2 * i + 1, r = l + 1; let m = i; if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (r < heap.length && heap[r][0] < heap[m][0]) m = r; if (m === i) break; const t = heap[m]; heap[m] = heap[i]; heap[i] = t; i = m; } } return top; };
    while (heap.length) {
      const [du, u] = pop();
      if (du > dist[u]) continue;
      const nb = g.nbr[u], ln = g.len[u];
      for (let k = 0; k < nb.length; k++) {
        const v = nb[k], nd = du + (useLen === false ? 1 : ln[k]);
        if (nd < dist[v]) { dist[v] = nd; prev[v] = u; push([nd, v]); }
      }
    }
    return { dist, prev };
  }
  function allPairs(g, useLen) { const n = g.n, D = zeros(n * n); for (let s = 0; s < n; s++) D.set(dijkstra(g, s, useLen).dist, s * n); return D; }
  function pathTo(prev, t) { const p = []; for (let u = t; u >= 0; u = prev[u]) p.push(u); return p.reverse(); }

  // ------------------------------------------------------------------ stress layouts
  // One SMACOF (Guttman) step for unit weights: X <- (1/n) B(X) X. D holds target distances (n*n, finite). Returns the raw stress.
  function smacofStep(X, n, d, D) {
    const Y = zeros(n * d); let stress = 0;
    for (let i = 0; i < n; i++) {
      for (let j = 0; j < n; j++) {
        if (i === j) continue;
        let s = 0; for (let a = 0; a < d; a++) { const t = X[i * d + a] - X[j * d + a]; s += t * t; }
        const dij = Math.sqrt(s), del = D[i * n + j];
        if (j > i) stress += (dij - del) * (dij - del);
        const b = dij > 1e-12 ? del / dij : 0;
        for (let a = 0; a < d; a++) Y[i * d + a] += b * (X[i * d + a] - X[j * d + a]);
      }
    }
    for (let i = 0; i < n * d; i++) X[i] = Y[i] / n;
    return stress;
  }
  // One sweep of stochastic stress descent (Zheng, Pawar & Goodman 2018) with weights w_ij = D_ij^-2. Pairs with
  // non-finite D are skipped, so disconnected pieces simply stop interacting. eta has units of distance^2: each pair moves
  // a fraction min(1, eta / D_ij^2) of the way to its target length, so eta = max(D)^2 is a hard reset and eta ~ 0.1 min(D)^2
  // a gentle polish (anneal between them, or hold a small constant value for a live layout). Returns the weighted stress.
  function sgdStressSweep(X, n, d, D, eta, rand) {
    let stress = 0; const order = [];
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) if (isFinite(D[i * n + j]) && D[i * n + j] > 0) order.push(i * n + j);
    if (rand) rand.shuffle(order);
    for (const idx of order) {
      const i = (idx / n) | 0, j = idx - i * n, del = D[idx];
      let s = 0; for (let a = 0; a < d; a++) { const t = X[i * d + a] - X[j * d + a]; s += t * t; }
      const dij = Math.sqrt(s) || 1e-9, mu = Math.min(1, eta / (del * del)), r = (dij - del) / 2 * mu / dij;
      stress += (dij - del) * (dij - del) / (del * del);
      for (let a = 0; a < d; a++) { const t = (X[i * d + a] - X[j * d + a]) * r; X[i * d + a] -= t; X[j * d + a] += t; }
    }
    return stress;
  }
  // Normalised stress (Kruskal stress-1) between an embedding and target distances, over finite pairs.
  function stress1(X, n, d, D) {
    let num = 0, den = 0;
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
      const del = D[i * n + j]; if (!isFinite(del)) continue;
      let s = 0; for (let a = 0; a < d; a++) { const t = X[i * d + a] - X[j * d + a]; s += t * t; }
      num += (Math.sqrt(s) - del) * (Math.sqrt(s) - del); den += del * del;
    }
    return den > 0 ? Math.sqrt(num / den) : 0;
  }

  // ------------------------------------------------------------------ optimal transport (small, exact)
  // Hungarian algorithm for a square cost matrix (n*n). Returns { assign: Int32Array (row -> col), cost }.
  function hungarian(C, n) {
    const u = zeros(n + 1), v = zeros(n + 1), p = new Int32Array(n + 1), way = new Int32Array(n + 1);
    for (let i = 1; i <= n; i++) {
      p[0] = i; let j0 = 0; const minv = zeros(n + 1).fill(Infinity), used = new Uint8Array(n + 1);
      do {
        used[j0] = 1; const i0 = p[j0]; let delta = Infinity, j1 = 0;
        for (let j = 1; j <= n; j++) if (!used[j]) {
          const cur = C[(i0 - 1) * n + (j - 1)] - u[i0] - v[j];
          if (cur < minv[j]) { minv[j] = cur; way[j] = j0; }
          if (minv[j] < delta) { delta = minv[j]; j1 = j; }
        }
        for (let j = 0; j <= n; j++) { if (used[j]) { u[p[j]] += delta; v[j] -= delta; } else minv[j] -= delta; }
        j0 = j1;
      } while (p[j0] !== 0);
      do { const j1 = way[j0]; p[j0] = p[j1]; j0 = j1; } while (j0);
    }
    const assign = new Int32Array(n); let cost = 0;
    for (let j = 1; j <= n; j++) { assign[p[j] - 1] = j - 1; cost += C[(p[j] - 1) * n + (j - 1)]; }
    return { assign, cost };
  }
  // Exact W1 between two discrete measures with rational-ish masses: mu on m points, nu on k points, cost m*k.
  // Solved as a transportation problem by the network simplex-free route: north-west start + MODI is overkill here, so we
  // use successive shortest augmenting paths on the bipartite flow network (fine for m,k <= ~40).
  function wasserstein1(mu, nu, C, m, k) {
    const a = Float64Array.from(mu), b = Float64Array.from(nu), flow = zeros(m * k), pu = zeros(m), pv = zeros(k);
    let total = 0, remaining = 0; for (let i = 0; i < m; i++) remaining += a[i];
    const TOL = 1e-12;
    while (remaining > TOL) {
      // Dijkstra on the residual graph with reduced costs, from all rows with supply, to any column with demand.
      const dr = zeros(m).fill(Infinity), dc = zeros(k).fill(Infinity), prevC = new Int32Array(k).fill(-1), prevR = new Int32Array(m).fill(-1);
      const doneR = new Uint8Array(m), doneC = new Uint8Array(k);
      for (let i = 0; i < m; i++) if (a[i] > TOL) dr[i] = 0;
      let end = -1;
      for (;;) {
        let best = Infinity, bi = -1, isRow = true;
        for (let i = 0; i < m; i++) if (!doneR[i] && dr[i] < best) { best = dr[i]; bi = i; isRow = true; }
        for (let j = 0; j < k; j++) if (!doneC[j] && dc[j] < best) { best = dc[j]; bi = j; isRow = false; }
        if (bi < 0) break;
        if (isRow) {
          doneR[bi] = 1;
          for (let j = 0; j < k; j++) { const nd = best + C[bi * k + j] - pu[bi] + pv[j]; if (nd < dc[j] - 1e-15) { dc[j] = nd; prevC[j] = bi; } }
        } else {
          doneC[bi] = 1;
          if (b[bi] > TOL) { end = bi; break; }
          for (let i = 0; i < m; i++) if (flow[i * k + bi] > TOL) { const nd = best - (C[i * k + bi] - pu[i] + pv[bi]); if (nd < dr[i] - 1e-15) { dr[i] = nd; prevR[i] = bi; } }
        }
      }
      if (end < 0) break;
      const dEnd = dc[end];
      for (let i = 0; i < m; i++) if (doneR[i]) pu[i] -= dr[i] - dEnd;
      for (let j = 0; j < k; j++) if (doneC[j]) pv[j] -= dc[j] - dEnd;
      // bottleneck along the path
      let amt = b[end], j = end, i;
      for (;;) { i = prevC[j]; if (prevR[i] < 0 && dr[i] === 0 && a[i] > TOL) { amt = Math.min(amt, a[i]); break; } const jp = prevR[i]; amt = Math.min(amt, flow[i * k + jp]); j = jp; }
      j = end;
      for (;;) { i = prevC[j]; flow[i * k + j] += amt; if (prevR[i] < 0 && dr[i] === 0 && a[i] > TOL) { a[i] -= amt; break; } const jp = prevR[i]; flow[i * k + jp] -= amt; j = jp; }
      b[end] -= amt; remaining -= amt;
    }
    for (let i = 0; i < m; i++) for (let j = 0; j < k; j++) total += flow[i * k + j] * C[i * k + j];
    return { cost: total, flow };
  }

  // ------------------------------------------------------------------ heat, Green's function
  // Spectral functions of a symmetric matrix from its eigendecomposition E: sum_k f(vals_k) v_k v_k^T.
  function spectralFn(E, n, f) {
    const M = zeros(n * n), fv = Array.from(E.vals, f);
    for (let k = 0; k < n; k++) { const c = fv[k]; if (c === 0) continue; for (let i = 0; i < n; i++) { const a = c * E.vecs[i * n + k]; if (a === 0) continue; for (let j = 0; j < n; j++) M[i * n + j] += a * E.vecs[j * n + k]; } }
    return M;
  }

  // ------------------------------------------------------------------ sample shapes (shared by the graph stages)
  // Each sampler returns { X: Float64Array(n*3), n, d: 3, u: Float64Array(n) (an intrinsic coordinate in [0,1] for colouring),
  // intrinsic: 1|2, name }. Deterministic for a given seed. Sizes are O(1): the bounding radius is about 1.
  function fibSphere(n) { const X = zeros(n * 3), ga = Math.PI * (3 - Math.sqrt(5)); for (let i = 0; i < n; i++) { const z = 1 - 2 * (i + 0.5) / n, r = Math.sqrt(1 - z * z), a = ga * i; X[3 * i] = r * Math.cos(a); X[3 * i + 1] = r * Math.sin(a); X[3 * i + 2] = z; } return X; }
  const shapes = {
    circle(n, seed) { const r = rng(seed || 1), X = zeros(n * 3), u = zeros(n); for (let i = 0; i < n; i++) { const t = (i + 0.25 * (r() - 0.5)) / n; u[i] = t; X[3 * i] = Math.cos(2 * Math.PI * t); X[3 * i + 1] = Math.sin(2 * Math.PI * t); } return { X, n, d: 3, u, intrinsic: 1, name: 'circle' }; },
    // Archimedean spiral sampled at (nearly) equal arc length, 2.25 turns: neighbouring arms are close in the plane, far along the curve.
    spiral(n, seed) {
      const r = rng(seed || 1), X = zeros(n * 3), u = zeros(n), a0 = 1.2 * Math.PI, a1 = 5.7 * Math.PI, arc = (a) => 0.5 * (a * Math.sqrt(1 + a * a) + Math.asinh(a));
      const s0 = arc(a0), s1 = arc(a1);
      for (let i = 0; i < n; i++) { const t = (i + 0.3 * (r() - 0.5)) / (n - 1), target = s0 + Math.min(1, Math.max(0, t)) * (s1 - s0); let lo = a0, hi = a1; for (let it = 0; it < 40; it++) { const mid = 0.5 * (lo + hi); if (arc(mid) < target) lo = mid; else hi = mid; } const a = 0.5 * (lo + hi), rad = a / a1; u[i] = Math.min(1, Math.max(0, t)); X[3 * i] = rad * Math.cos(a); X[3 * i + 1] = rad * Math.sin(a); }
      return { X, n, d: 3, u, intrinsic: 1, name: 'spiral' };
    },
    // Swiss roll: a flat strip (length along the roll, width v) rolled up in 3D. u is the along-roll coordinate.
    swissRoll(n, seed) {
      const r = rng(seed || 1), X = zeros(n * 3), u = zeros(n), v = zeros(n), a0 = 1.5 * Math.PI, a1 = 4.5 * Math.PI, arc = (a) => 0.5 * (a * Math.sqrt(1 + a * a) + Math.asinh(a)), s0 = arc(a0), s1 = arc(a1);
      for (let i = 0; i < n; i++) { const t = r(), target = s0 + t * (s1 - s0); let lo = a0, hi = a1; for (let it = 0; it < 40; it++) { const mid = 0.5 * (lo + hi); if (arc(mid) < target) lo = mid; else hi = mid; } const a = 0.5 * (lo + hi), rad = a / a1, w = r(); u[i] = t; v[i] = w; X[3 * i] = rad * Math.cos(a); X[3 * i + 1] = rad * Math.sin(a); X[3 * i + 2] = 1.1 * (w - 0.5); }
      return { X, n, d: 3, u, v, intrinsic: 2, name: 'swiss roll' };
    },
    sphere(n) { const X = fibSphere(n), u = zeros(n); for (let i = 0; i < n; i++) u[i] = 0.5 * (X[3 * i + 2] + 1); return { X, n, d: 3, u, intrinsic: 2, name: 'sphere' }; },
    // Three arms meeting at a point: not a manifold at the junction.
    yJunction(n, seed) { const r = rng(seed || 1), X = zeros(n * 3), u = zeros(n), arm = new Int8Array(n); for (let i = 0; i < n; i++) { const k = i % 3, t = (Math.floor(i / 3) + 0.5 + 0.3 * (r() - 0.5)) / Math.ceil(n / 3), a = Math.PI / 2 + k * 2 * Math.PI / 3; arm[i] = k; u[i] = (k + t) / 3; X[3 * i] = t * Math.cos(a); X[3 * i + 1] = t * Math.sin(a); } return { X, n, d: 3, u, arm, intrinsic: 1, name: 'Y junction' }; },
    // Two discs joined by a thin bridge.
    dumbbell(n, seed) {
      const r = rng(seed || 1), X = zeros(n * 3), u = zeros(n), nb = Math.max(4, Math.round(n * 0.08)), nd = Math.floor((n - nb) / 2), ga = Math.PI * (3 - Math.sqrt(5));
      let q = 0;
      for (let side = -1; side <= 1; side += 2) for (let i = 0; i < nd; i++) { const rad = 0.42 * Math.sqrt((i + 0.5) / nd), a = ga * i + side; X[3 * q] = side * 0.62 + rad * Math.cos(a); X[3 * q + 1] = rad * Math.sin(a); u[q] = side < 0 ? 0.15 : 0.85; q++; }
      while (q < n) { const t = (q - 2 * nd + 0.5) / (n - 2 * nd); X[3 * q] = -0.2 + 0.4 * t; X[3 * q + 1] = 0.02 * (r() - 0.5); u[q] = 0.35 + 0.3 * t; q++; }
      return { X, n, d: 3, u, intrinsic: 2, name: 'dumbbell' };
    },
    // Flat jittered grid patch in the plane (m x m nodes).
    patch(m, seed, jitter) { const r = rng(seed || 1), n = m * m, X = zeros(n * 3), u = zeros(n), jit = jitter === undefined ? 0.25 : jitter; for (let i = 0; i < m; i++) for (let j = 0; j < m; j++) { const q = i * m + j; X[3 * q] = -1 + 2 * (j + jit * (r() - 0.5)) / (m - 1); X[3 * q + 1] = -1 + 2 * (i + jit * (r() - 0.5)) / (m - 1); u[q] = j / (m - 1); } return { X, n, d: 3, u, intrinsic: 2, name: 'flat patch' }; },
    torus(n, seed) { const r = rng(seed || 1), X = zeros(n * 3), u = zeros(n), R = 0.68, rr = 0.3; let q = 0; while (q < n) { const a = 2 * Math.PI * r(), b = 2 * Math.PI * r(); if (r() > (R + rr * Math.cos(b)) / (R + rr)) continue; X[3 * q] = (R + rr * Math.cos(b)) * Math.cos(a); X[3 * q + 1] = (R + rr * Math.cos(b)) * Math.sin(a); X[3 * q + 2] = rr * Math.sin(b); u[q] = a / (2 * Math.PI); q++; } return { X, n, d: 3, u, intrinsic: 2, name: 'torus' }; },
  };

  return {
    EPS, rng, zeros, eye, matmul, transpose, matvec, vecmat, dot, norm,
    symEig, symEigTop, eigvalsGeneral,
    pairwiseSqDist, gramOf, sqDistOfGram, doubleCenter, embedGram, classicalMDS, procrustes,
    emptyGraph, addEdge, removeEdge, edgeList, kernelGraph, degrees, components,
    affinityMatrix, walkMatrix, laplacianMatrix, sinkhornSym,
    dijkstra, allPairs, pathTo, smacofStep, sgdStressSweep, stress1,
    hungarian, wasserstein1, spectralFn, fibSphere, shapes,
  };
})();
if (typeof module !== 'undefined' && module.exports) module.exports = GG;
