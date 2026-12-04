"""Numerical reference for the diffusion-geometry widget (assets/widgets/diffusion-geometry.html).

The widget's JavaScript core (`<script id="dg-core">`) implements exactly the rules below; this file is
the slow, readable version it is checked against.

Conventions
  kernel      k_ij = exp(-|x_i - x_j|^2 / (2 sigma^2)) for i != j and |x_i - x_j| < 5 sigma, else 0
              (no self-loops; truncated at 5 sigma)
  alpha       q_i = sum_j k_ij ;  k^a_ij = k_ij / (q_i^a q_j^a)        (Coifman-Lafon 2006, sec. 3.1)
  walk        d_i = sum_j k^a_ij ;  P = D^-1 K^a (row-stochastic) ;  pi_i = d_i / sum d
  generator   L = (2 / sigma^2) (P - I)   (negative semidefinite; -> +Laplace-Beltrami for alpha = 1)
  carre du champ
              Gamma_i(f,h) = (1/sigma^2) sum_j P_ij (f_j - f_i)(h_j - h_i)
                           = 1/2 (L(fh) - f Lh - h Lf)            (exact identity for this P and L)

Rules (shared with the widget)
  1. dedup: scan in input order, keep a point iff its distance to every kept point is >= 1e-6
  2. active: a point with another point at squared distance < (3 sigma)^2
  3. edges: squared distance < (5 sigma)^2 between active points; components by BFS in index order
  4. components with < 5 points are dropped (made inactive)
  5. "selected component": the one containing `select` (index into the active points), else the largest,
     ties -> lowest label (labels are numbered in order of each component's lowest index)
  6. spectrum: top k_eff = min(12, n_C) algebraically largest eigenpairs of S = D^-1/2 K^a D^-1/2 built on
     the selected component alone
  7. local dimension (Jones, arXiv:2411.04100): eigenvalues l1 >= l2 (>= l3) of G_i = [Gamma_i(x_a, x_b)],
     argmax of (1 - l1, l1 - l2, ..., l_D), first maximum on ties
  8. curvature (this widget's own estimator, not from a paper): in 2D, kappa_i = (n_i . (Lx)_i) n_i with
     n_i the eigenvector of G_i for its smallest eigenvalue; defined only where dim == 1, l2 < 0.25 and
     n_eff >= 8, where n_eff_i = 1 / sum_j P_ij^2

Usage
  python reference.py                 run a numpy subset of the seeded demo checks (Part B of the widget's self-test)
  python reference.py --fixtures F    write the frozen Part A fixtures to F (JSON)
  python reference.py --embed HTML    write the fixtures into the widget between its fixture markers
"""
import json
import sys

import numpy as np

DEDUP_EPS = 1e-6
ACTIVE_R = 3.0
EDGE_R = 5.0
MIN_COMP = 5
K_MODES = 12
CURV_GATE = 0.25
NEFF_MIN_CURV = 8


# ----------------------------------------------------------------------------------------------- core
def dedup(X):
    keep = []
    for i in range(len(X)):
        if all(np.sum((X[i] - X[j]) ** 2) >= DEDUP_EPS ** 2 for j in keep):
            keep.append(i)
    return X[keep] if keep else X[:0]


def sqdist(X):
    return ((X[:, None, :] - X[None, :, :]) ** 2).sum(-1)


def active_set(X, sigma):
    """Returns (mask over X, labels over X[mask], bipartite flag per label)."""
    n = len(X)
    if n == 0:
        return np.zeros(0, bool), np.zeros(0, int), []
    d2 = sqdist(X)
    np.fill_diagonal(d2, np.inf)
    act = (d2 < (ACTIVE_R * sigma) ** 2).any(1)
    idx = np.flatnonzero(act)
    A = d2[np.ix_(idx, idx)] < (EDGE_R * sigma) ** 2
    lab = -np.ones(len(idx), int)
    colour = np.zeros(len(idx), int)
    bip = []
    c = 0
    for s in range(len(idx)):
        if lab[s] >= 0:
            continue
        lab[s] = c
        colour[s] = 0
        ok = True
        queue = [s]
        while queue:
            u = queue.pop(0)
            for v in np.flatnonzero(A[u]):
                if lab[v] < 0:
                    lab[v] = c
                    colour[v] = 1 - colour[u]
                    queue.append(v)
                elif colour[v] == colour[u]:
                    ok = False
        bip.append(ok)
        c += 1
    sizes = np.bincount(lab, minlength=c) if c else np.zeros(0, int)
    keep_comp = sizes >= MIN_COMP
    keep = keep_comp[lab] if c else np.zeros(0, bool)
    mask = np.zeros(n, bool)
    mask[idx[keep]] = True
    # relabel surviving components 0.. in order of first appearance
    old = lab[keep]
    new_of = {}
    for o in old:
        if o not in new_of:
            new_of[o] = len(new_of)
    labels = np.array([new_of[o] for o in old], int)
    bipart = [bip[o] for o in sorted(new_of, key=new_of.get)]
    return mask, labels, bipart


def build(X, sigma, alpha):
    """X must be an active set (every point has a neighbour within 3 sigma)."""
    d2 = sqdist(X)
    K = np.exp(-d2 / (2 * sigma ** 2))
    K[d2 >= (EDGE_R * sigma) ** 2] = 0.0
    np.fill_diagonal(K, 0.0)
    q = K.sum(1)
    Ka = K / np.outer(q ** alpha, q ** alpha)
    d = Ka.sum(1)
    P = Ka / d[:, None]
    return dict(X=X, sigma=sigma, alpha=alpha, Ka=Ka, d=d, P=P, pi=d / d.sum(),
                neff=1.0 / (P ** 2).sum(1), L=(2 / sigma ** 2) * (P - np.eye(len(X))))


def pipeline(X, sigma, alpha=1.0, select=None):
    X = dedup(np.asarray(X, float))
    mask, labels, bipart = active_set(X, sigma)
    XA = X[mask]
    if len(XA) == 0:
        return dict(X=X, mask=mask, empty=True)
    sizes = np.bincount(labels)
    comp = labels[select] if select is not None else int(np.argmax(sizes))  # argmax: first on ties
    C = labels == comp
    return dict(X=X, mask=mask, XA=XA, labels=labels, bipartite=bipart, comp=comp, C=C,
                Mall=build(XA, sigma, alpha), MC=build(XA[C], sigma, alpha), empty=False)


def spectrum(M, k=K_MODES):
    """Top-k eigenpairs of S; returns (lam desc, v [n,k] Euclidean-orthonormal, psi [n,k] in L2(pi))."""
    d = M['d']
    k = min(k, len(d))
    S = M['Ka'] / np.sqrt(np.outer(d, d))
    w, V = np.linalg.eigh((S + S.T) / 2)
    idx = np.argsort(-w, kind='stable')[:k]
    v = V[:, idx]
    psi = v / np.sqrt(d)[:, None] * np.sqrt(d.sum())
    return w[idx], v, psi


def gamma(M, f, h):
    df = f[None, :] - f[:, None]
    dh = h[None, :] - h[:, None]
    return (M['P'] * df * dh).sum(1) / M['sigma'] ** 2


def gamma_product(M, f, h):
    L = M['L']
    return 0.5 * (L @ (f * h) - f * (L @ h) - h * (L @ f))


def metric(M):
    X = M['X']
    D = X.shape[1]
    G = np.zeros((len(X), D, D))
    for a in range(D):
        for b in range(a, D):
            G[:, a, b] = G[:, b, a] = gamma(M, X[:, a], X[:, b])
    return G


def local_dim(G):
    lam = np.sort(np.linalg.eigvalsh(G), axis=1)[:, ::-1]
    gaps = np.concatenate([1 - lam[:, :1], lam[:, :-1] - lam[:, 1:], lam[:, -1:]], 1)
    return gaps.argmax(1), lam


def curvature(M, G):
    """2D only. Returns (kappa [n,2] with NaN where undefined, shown mask)."""
    LX = M['L'] @ M['X']
    w, V = np.linalg.eigh(G)
    nrm = V[:, :, 0]
    kv = (nrm * LX).sum(1)[:, None] * nrm
    dim, lam = local_dim(G)
    shown = (dim == 1) & (lam[:, 1] < CURV_GATE) & (M['neff'] >= NEFF_MIN_CURV)
    kv[~shown] = np.nan
    return kv, shown


def scalar_curvature(M):
    """Jones (arXiv:2411.04100) Hessian-from-Gamma + Gauss equation; S = 2K for surfaces."""
    X = M['X']
    D = X.shape[1]
    n = len(X)
    G = metric(M)
    T = np.zeros((n, D, D, D))
    for k in range(D):
        for i in range(D):
            for j in range(i, D):
                T[:, k, i, j] = T[:, k, j, i] = gamma(M, X[:, k], G[:, i, j])
    H = np.zeros((n, D, D, D))
    for a in range(D):
        for i in range(D):
            for j in range(D):
                H[:, a, i, j] = 0.5 * (T[:, i, j, a] + T[:, j, i, a] - T[:, a, i, j])
    tr = np.einsum('naii->na', H)
    return (tr ** 2).sum(1) - np.einsum('naij,naji->n', H, H)


# -------------------------------------------------------------------------------------------- presets
def circle(rng, n=300, R=0.7):
    th = rng.uniform(0, 2 * np.pi, n)
    return np.c_[R * np.cos(th), R * np.sin(th)], th


def lumpy(rng, n=400, c=0.6, R=0.7):
    th = []
    while len(th) < n:
        t = rng.uniform(0, 2 * np.pi)
        if rng.random() * (1 + c) < 1 + c * np.cos(t):
            th.append(t)
    th = np.array(th)
    return np.c_[R * np.cos(th), R * np.sin(th)], th


def disk(rng, n, c=(0, 0), r=0.7):
    rr = r * np.sqrt(rng.random(n))
    t = 2 * np.pi * rng.random(n)
    return np.c_[c[0] + rr * np.cos(t), c[1] + rr * np.sin(t)]


def spiral(rng, n=400):
    u = np.sort(rng.random(n))
    tt = 1.5 * np.pi * (1 + 2 * u)
    p = np.c_[tt * np.cos(tt), tt * np.sin(tt)]
    return p / np.abs(p).max() * 0.85 + rng.normal(0, 0.004, (n, 2))


def ellipse(rng, n=500):
    t = rng.uniform(0, 2 * np.pi, n)
    return np.c_[0.8 * np.cos(t), 0.4 * np.sin(t)], t


def torus(rng, n=1200, R0=0.6, r0=0.25):
    th, ph = [], []
    while len(th) < n:
        a, b = rng.uniform(0, 2 * np.pi, 2)
        if rng.random() * (R0 + r0) < R0 + r0 * np.cos(b):
            th.append(a)
            ph.append(b)
    th, ph = np.array(th), np.array(ph)
    X = np.c_[(R0 + r0 * np.cos(ph)) * np.cos(th), (R0 + r0 * np.cos(ph)) * np.sin(th), r0 * np.sin(ph)]
    return X, ph, 2 * np.cos(ph) / (r0 * (R0 + r0 * np.cos(ph)))


# --------------------------------------------------------------------------------- Part B (numpy) checks
def part_b(seeds=range(10)):
    rows = []

    def check(name, vals, ok_fn):
        ok = [bool(ok_fn(v)) for v in vals]
        rows.append((name, sum(ok), len(ok), vals))

    R = 0.7
    t1 = []
    for s in seeds:
        rng = np.random.default_rng(1000 + s)
        X, th = circle(rng)
        P = pipeline(X, 0.1, 1.0)
        w, v, psi = spectrum(P['MC'], 5)
        mu = -2 * (w - 1) / 0.01 * R ** 2
        t1.append(mu[1:3])
    check('T1a circle -mu_{1,2} R^2 in [0.88,1.10]', t1, lambda m: 0.88 <= m.min() and m.max() <= 1.10)
    t2 = []
    for s in seeds:
        rng = np.random.default_rng(2000 + s)
        X, th = lumpy(rng)
        cv = []
        for a in (0.0, 1.0):
            P = pipeline(X, 0.1, a)
            w, v, psi = spectrum(P['MC'], 3)
            r = np.linalg.norm(psi[:, 1:3], axis=1)
            cv.append(r.std() / r.mean())
        t2.append(cv)
    check('T2 lumpy CV(a=0)>0.40 and CV(a=1)<0.15', t2, lambda c: c[0] > 0.40 and c[1] < 0.15)
    t10 = []
    for s in seeds:
        rng = np.random.default_rng(3000 + s)
        X, t = ellipse(rng)
        P = pipeline(X, 0.05, 1.0)
        M = P['Mall']
        kv, shown = curvature(M, metric(M))
        tt = t[P['mask']]
        inward = -np.c_[0.4 * np.cos(tt), 0.8 * np.sin(tt)]
        inward /= np.linalg.norm(inward, axis=1)[:, None]
        k = kv[shown]
        ang = np.degrees(np.arccos(np.clip((k * inward[shown]).sum(1) / np.linalg.norm(k, axis=1), -1, 1)))
        kap = 0.32 / (0.64 * np.sin(tt) ** 2 + 0.16 * np.cos(tt) ** 2) ** 1.5
        est = np.linalg.norm(k, axis=1)
        t10.append((np.percentile(ang, 90), np.corrcoef(est, kap[shown])[0, 1], np.median(est / kap[shown])))
    check('T10 ellipse p90 angle<5deg, corr>0.93, ratio in [0.95,1.10]', t10,
          lambda r: r[0] < 5 and r[1] > 0.93 and 0.95 <= r[2] <= 1.10)
    for name, n_ok, n, vals in rows:
        print(f'{name:55s} {n_ok}/{n}   ' + '; '.join(np.array2string(np.atleast_1d(np.asarray(v, float)),
                                                                        precision=3) for v in vals[:3]) + ' ...')
    return rows


# ------------------------------------------------------------------------------------------- fixtures
def _r(a, nd=15):
    a = np.asarray(a, float)
    return [None if not np.isfinite(x) else float(f'{x:.{nd}g}') for x in a.ravel()]


def make_fixture(name, X, sigma, alpha, n_probe=10):
    P = pipeline(X, sigma, alpha)
    out = dict(name=name, sigma=sigma, alpha=alpha, points=_r(np.asarray(X, float)))
    out['n_dedup'] = int(len(P['X']))
    out['active'] = [int(i) for i in np.flatnonzero(P['mask'])]
    out['labels'] = [int(l) for l in P['labels']]
    out['bipartite'] = [bool(b) for b in P['bipartite']]
    out['selected'] = int(P['comp'])
    lam, v, psi = spectrum(P['MC'])
    out['lam'] = _r(lam)
    out['v4'] = _r(v[:, :4].T)            # row l = eigenvector l over the selected component
    M = P['Mall']
    G = metric(M)
    probe = np.linspace(0, len(P['XA']) - 1, n_probe).round().astype(int)
    out['probe'] = [int(i) for i in probe]
    out['gxx'] = _r(G[probe, 0, 0])
    out['gxy'] = _r(G[probe, 0, 1])
    out['gyy'] = _r(G[probe, 1, 1])
    out['neff'] = _r(M['neff'][probe])
    dim, _ = local_dim(G)
    out['dims'] = [int(x) for x in dim]
    kv, shown = curvature(M, G)
    out['kshown'] = [bool(s) for s in shown]
    out['kx'] = _r(kv[probe, 0])
    out['ky'] = _r(kv[probe, 1])
    return out


def fixtures():
    rng = np.random.default_rng(20261203)
    F = []
    X, _ = circle(rng, 200)
    F.append(make_fixture('circle200', X, 0.1, 1.0))
    X = rng.uniform(-0.8, 0.8, (300, 2))
    F.append(make_fixture('square300', X, 0.14, 0.5))
    X = np.r_[disk(rng, 130, (-0.5, 0), 0.3), disk(rng, 120, (0.5, 0), 0.3),
              [[0.0, 0.9]], [[0.9, 0.9], [0.92, 0.9], [0.9, 0.92]]]
    F.append(make_fixture('dumbbell0', X, 0.07, 1.0))
    X, _ = ellipse(rng, 250)
    F.append(make_fixture('ellipse250', X, 0.06, 1.0))
    return F


def embed(html_path, F):
    start, end = '<script type="application/json" id="dg-fixtures">', '</script>'
    s = open(html_path).read()
    i = s.index(start) + len(start)
    j = s.index(end, i)
    s = s[:i] + json.dumps(F, separators=(',', ':')) + s[j:]
    open(html_path, 'w').write(s)
    print(f'embedded {len(F)} fixtures into {html_path}')


if __name__ == '__main__':
    if len(sys.argv) >= 3 and sys.argv[1] == '--fixtures':
        json.dump(fixtures(), open(sys.argv[2], 'w'), separators=(',', ':'))
    elif len(sys.argv) >= 3 and sys.argv[1] == '--embed':
        embed(sys.argv[2], fixtures())
    else:
        part_b()
