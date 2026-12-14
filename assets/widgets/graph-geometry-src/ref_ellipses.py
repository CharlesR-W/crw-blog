"""Reference numerics for stage 2 (ellipses), written independently of stage-ellipses.js.

    uv run --with numpy --with scipy python ref_ellipses.py     ->  fixtures/ellipses.json

Conventions: generator L = b.grad + (1/2) a : grad grad,  metric g = a^-1,  one step of time eps.
Checks recorded here:
  rows      row moments (mean hop / eps, central covariance / eps) of the two lattice kernels on the two-hills preset
  geodesic  exact A -> B distances for the presets that have a closed form, and a direct curve minimisation on the hills
  affinity  the drift carried by the affinity kernel exp(-d^2 / 2 eps), d^2 = dx^T (g(x) + g(x'))/2 dx, under uniform
            sampling of the chart: continuum quadrature against the small-eps formula
                b_i = (1/2) d_l a_il + (1/4) a_il d_l log det a
            ( = the Laplace-Beltrami drift of (1/2) Delta_g  plus  a grad log q,  q = |g|^(-1/2) the sampling density
              relative to Riemannian volume ).
"""
import json
from pathlib import Path

import numpy as np
from scipy.optimize import minimize

M = 21
H = 2 / (M - 1)
EPS = (1.4 * H) ** 2
OMEGA = 6.0
HILLS = [(-0.25, -0.1, 0.85, 0.42), (0.55, 0.5, 0.4, 0.3)]
KAPPA_S = np.sqrt(0.5)
KAPPA_P2 = 0.25
STRETCH = (np.pi / 6, 1.5, 0.62)
PA, PB = (-0.8, -0.4), (0.6, 0.2)


def hill(x, y):
    return sum(Hh * np.exp(-((x - cx) ** 2 + (y - cy) ** 2) / (2 * w * w)) for cx, cy, Hh, w in HILLS)


def hill_grad(x, y):
    gx = sum(-Hh * np.exp(-((x - cx) ** 2 + (y - cy) ** 2) / (2 * w * w)) * (x - cx) / (w * w) for cx, cy, Hh, w in HILLS)
    gy = sum(-Hh * np.exp(-((x - cx) ** 2 + (y - cy) ** 2) / (2 * w * w)) * (y - cy) / (w * w) for cx, cy, Hh, w in HILLS)
    return gx, gy


def g_mountain(x, y):
    gx, gy = hill_grad(x, y)
    return np.stack([1 + gx * gx, gx * gy, 1 + gy * gy], -1)


def g_sphere(x, y):
    f = (1 + KAPPA_S ** 2 * (x * x + y * y)) ** -2
    return np.stack([f, 0 * f, f], -1)


def g_poincare(x, y):
    f = (1 - KAPPA_P2 * (x * x + y * y)) ** -2
    return np.stack([f, 0 * f, f], -1)


def inv3(s):
    det = s[..., 0] * s[..., 2] - s[..., 1] ** 2
    return np.stack([s[..., 2] / det, -s[..., 1] / det, s[..., 0] / det], -1)


def moments(w, dx, dy, eps):
    w = w / w.sum()
    mx, my = (w * dx).sum(), (w * dy).sum()
    return [mx / eps, my / eps], [(w * (dx - mx) ** 2).sum() / eps, (w * (dx - mx) * (dy - my)).sum() / eps, (w * (dy - my) ** 2).sum() / eps]


def kernel_row(gfun, xi, yi, X, Y, eps, mode, drift):
    """Unnormalised row of the kernel from (xi, yi) to the sample points (X, Y)."""
    gi = gfun(np.array(xi), np.array(yi))
    dx, dy = X - xi, Y - yi
    b = (-OMEGA * yi, OMEGA * xi) if drift else (0.0, 0.0)
    if mode == "noise":
        ex, ey = dx - eps * b[0], dy - eps * b[1]
        return np.exp(-(gi[0] * ex * ex + 2 * gi[1] * ex * ey + gi[2] * ey * ey) / (2 * eps))
    gm = 0.5 * (gi + gfun(X, Y))
    tilt = dx * (gi[0] * b[0] + gi[1] * b[1]) + dy * (gi[1] * b[0] + gi[2] * b[1])
    return np.exp(-(gm[..., 0] * dx * dx + 2 * gm[..., 1] * dx * dy + gm[..., 2] * dy * dy) / (2 * eps) + tilt)


def lattice_rows():
    ax = -1 + H * np.arange(M)
    X, Y = np.meshgrid(ax, ax)          # node q = r*M + c at (ax[c], ax[r])
    out = []
    for (r, c) in [(9, 12), (13, 5), (15, 15), (6, 8)]:
        for mode in ("noise", "affinity"):
            for drift in (False, True):
                w = kernel_row(g_mountain, ax[c], ax[r], X, Y, EPS, mode, drift)
                mean, cov = moments(w, X - ax[c], Y - ax[r], EPS)
                out.append({"q": r * M + c, "mode": mode, "drift": drift, "mean": mean, "cov": cov})
    return out


def formula_drift(gfun, x, y, d=1e-4):
    """(1/2) d_l a_il + (1/4) a_il d_l log det a, by central differences of a = g^-1."""
    a = lambda u, v: inv3(gfun(np.array(u), np.array(v)))
    a0 = a(x, y)
    dax, day = (a(x + d, y) - a(x - d, y)) / (2 * d), (a(x, y + d) - a(x, y - d)) / (2 * d)
    ld = lambda s: np.log(s[0] * s[2] - s[1] ** 2)
    lx, ly = (ld(a(x + d, y)) - ld(a(x - d, y))) / (2 * d), (ld(a(x, y + d)) - ld(a(x, y - d))) / (2 * d)
    return [0.5 * (dax[0] + day[1]) + 0.25 * (a0[0] * lx + a0[1] * ly), 0.5 * (dax[1] + day[2]) + 0.25 * (a0[1] * lx + a0[2] * ly)]


def lb_drift(gfun, x, y, d=1e-4):
    """Drift of (1/2) Delta_g in the chart: (1/2) |g|^(-1/2) d_k ( |g|^(1/2) a_kl )."""
    def f(u, v):
        g = gfun(np.array(u), np.array(v)); a = inv3(g); s = np.sqrt(g[0] * g[2] - g[1] ** 2)
        return s * a, s
    fx1, _ = f(x + d, y); fx0, _ = f(x - d, y); fy1, _ = f(x, y + d); fy0, _ = f(x, y - d); _, s = f(x, y)
    dfx, dfy = (fx1 - fx0) / (2 * d), (fy1 - fy0) / (2 * d)
    return [0.5 * (dfx[0] + dfy[1]) / s, 0.5 * (dfx[1] + dfy[2]) / s]


def continuum_drift(gfun, x, y, eps, half=None, k=601):
    """mean hop / eps of the affinity kernel with the chart sampled uniformly (fine quadrature grid around x)."""
    half = half or 7 * np.sqrt(eps * 1.6)
    t = np.linspace(-half, half, k)
    DX, DY = np.meshgrid(t, t)
    w = kernel_row(gfun, x, y, x + DX, y + DY, eps, "affinity", False)
    return moments(w, DX, DY, eps)[0]


def affinity_check():
    out = []
    for name, gfun, (x, y) in [("mountain", g_mountain, (0.2, -0.1)), ("sphere", g_sphere, (0.3, -0.2)), ("poincare", g_poincare, (0.3, -0.2))]:
        f = formula_drift(gfun, x, y)
        rows = []
        for div in (1, 4, 16, 64):
            m = continuum_drift(gfun, x, y, EPS / div)
            rows.append({"eps_over": div, "mean": m, "err": float(np.hypot(m[0] - f[0], m[1] - f[1]))})
        out.append({"metric": name, "x": [x, y], "formula": f, "laplace_beltrami": lb_drift(gfun, x, y), "quadrature": rows})
        errs = [r["err"] for r in rows]
        assert errs[-1] < 0.02 * np.hypot(*f) and errs[3] < errs[2] < errs[1], (name, errs)   # converges as eps -> 0
    return out


def geodesics():
    (x0, y0), (x1, y1) = PA, PB
    dx, dy = x1 - x0, y1 - y0
    ang, s1, s2 = STRETCH
    u, v = (np.cos(ang) * dx + np.sin(ang) * dy) / s1, (-np.sin(ang) * dx + np.cos(ang) * dy) / s2
    R = 1 / (2 * KAPPA_S)

    def sph(x, y):
        a, b = KAPPA_S * x, KAPPA_S * y; q = 1 + a * a + b * b
        return np.array([2 * a / q, 2 * b / q, (1 - a * a - b * b) / q])
    k = np.sqrt(KAPPA_P2)
    z0, z1 = k * np.array(PA), k * np.array(PB)
    delta = 2 * ((z0 - z1) ** 2).sum() / ((1 - (z0 ** 2).sum()) * (1 - (z1 ** 2).sum()))

    # two hills: minimise the length of a polyline on the surface z = h(x, y) with fixed ends
    K = 120
    s = np.linspace(0, 1, K + 1)

    def length(p):
        xs = np.concatenate([[x0], p[: K - 1], [x1]]); ys = np.concatenate([[y0], p[K - 1:], [y1]])
        zs = hill(xs, ys)
        return np.sqrt(np.diff(xs) ** 2 + np.diff(ys) ** 2 + np.diff(zs) ** 2).sum()
    best = np.inf
    for bow in (-0.6, -0.45, -0.3, -0.15, 0.0, 0.15, 0.3, 0.45, 0.6):       # several starting curves, bowed to either side of the chord
        xs = x0 + dx * s - bow * dy * np.sin(np.pi * s); ys = y0 + dy * s + bow * dx * np.sin(np.pi * s)
        r = minimize(length, np.concatenate([xs[1:-1], ys[1:-1]]), method="L-BFGS-B", options={"maxiter": 20000, "maxfun": 200000, "ftol": 1e-15, "gtol": 1e-11})
        best = min(best, r.fun)
    line = length(np.concatenate([(x0 + dx * s)[1:-1], (y0 + dy * s)[1:-1]]))
    return {"A": list(PA), "B": list(PB), "flat": float(np.hypot(dx, dy)), "stretch": float(np.hypot(u, v)),
            "sphere": float(R * np.arccos(np.clip(sph(x0, y0) @ sph(x1, y1), -1, 1))), "poincare": float(np.arccosh(1 + delta) / (2 * k)),
            "mountain": float(best), "mountain_straight_line": float(line)}


if __name__ == "__main__":
    fx = {"m": M, "eps": EPS, "omega": OMEGA, "rows": lattice_rows(), "geodesic": geodesics(), "affinity": affinity_check()}
    rnd = lambda o: round(o, 10) if isinstance(o, float) else [rnd(v) for v in o] if isinstance(o, list) else {k: rnd(v) for k, v in o.items()} if isinstance(o, dict) else o
    out = Path(__file__).parent / "fixtures" / "ellipses.json"
    out.write_text(json.dumps(rnd(fx), separators=(",", ":")))
    print(out, out.stat().st_size, "bytes")
    print("geodesic", {k: (round(v, 4) if isinstance(v, float) else v) for k, v in fx["geodesic"].items()})
    for a in fx["affinity"]:
        print(a["metric"], "formula", np.round(a["formula"], 4), "LB", np.round(a["laplace_beltrami"], 4), "errs", [round(r["err"], 5) for r in a["quadrature"]])
