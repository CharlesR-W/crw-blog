#!/usr/bin/env python3
"""Reference numerics for stage 5 ("gram"): writes fixtures/gram.json.

    uv run --with numpy --with scipy python ref_gram.py

Independent of the widget's spectral route: the heat operator comes from scipy's matrix exponential, commute times
from hitting-time linear solves, resistance from numpy's pseudo-inverse.
"""
import json
import pathlib

import numpy as np
from scipy.linalg import expm

HERE = pathlib.Path(__file__).resolve().parent

# --- a small connected weighted graph: 9 points on an open arc, Gaussian weights, far pairs cut
ang = np.linspace(0.3, 4.4, 9) + 0.07 * np.sin(5 * np.arange(9))
pts = np.c_[(1 + 0.15 * np.arange(9)) * np.cos(ang), (1 + 0.15 * np.arange(9)) * np.sin(ang)]
d2 = ((pts[:, None, :] - pts[None, :, :]) ** 2).sum(-1)
W = np.exp(-d2 / (2 * 0.8**2))
W[d2 > (2.2 * 0.8) ** 2] = 0
np.fill_diagonal(W, 0)
n = len(W)
deg = W.sum(1)
vol = deg.sum()
pi = deg / vol
P = W / deg[:, None]
assert np.allclose(pi @ P, pi) and (np.linalg.matrix_power((W > 0).astype(float) + np.eye(n), n) > 0).all()

# --- heat: H_t = e^{t(P-I)};  diffusion Gram = H_t Pi^-1 H_t^T = H_2t Pi^-1
t = 0.7
H_t = expm(t * (P - np.eye(n)))
H_2t = expm(2 * t * (P - np.eye(n)))
gram_a = H_t @ np.diag(1 / pi) @ H_t.T
gram_b = H_2t @ np.diag(1 / pi)
assert np.allclose(gram_a, gram_b, atol=1e-12), "H_t Pi^-1 H_t^T != H_2t Pi^-1"
assert np.allclose(expm(0 * P) @ np.diag(1 / pi), np.diag(1 / pi))

# --- commute times from hitting times: E_i[T_j] solves (I - P)_{-j,-j} h = 1
hit = np.zeros((n, n))
for j in range(n):
    keep = [i for i in range(n) if i != j]
    hit[keep, j] = np.linalg.solve((np.eye(n) - P)[np.ix_(keep, keep)], np.ones(n - 1))
commute = hit + hit.T
Lp = np.linalg.pinv(np.diag(deg) - W)
R = np.add.outer(np.diag(Lp), np.diag(Lp)) - 2 * Lp
assert np.allclose(commute, vol * R), "commute time != vol * resistance"
kemeny_rows = hit @ pi  # sum_j pi_j E_i[T_j]: the same for every start i
assert np.allclose(kemeny_rows, kemeny_rows[0])
lam = np.sort(np.linalg.eigvals(P).real)[::-1]
assert np.isclose(kemeny_rows[0], (1 / (1 - lam[1:])).sum()), "Kemeny != sum 1/(1-lambda_k)"

# --- the path with conductances (1, 2): R = 1.5, commute time 9
Wp = np.array([[0, 1, 0], [1, 0, 2], [0, 2, 0.0]])
Lpp = np.linalg.pinv(np.diag(Wp.sum(1)) - Wp)
Rp = Lpp[0, 0] + Lpp[2, 2] - 2 * Lpp[0, 2]
assert np.isclose(Rp, 1.5) and np.isclose(Wp.sum() * Rp, 9)

# --- the same path: the Green Gram is the GROUP inverse of I - P times Pi^-1, = Pi^-1/2 (I - S)^+ Pi^-1/2 with
#     S = Pi^1/2 P Pi^-1/2 symmetric.  It is NOT the Moore-Penrose (I - P)^+ Pi^-1 unless the graph is regular.
dp = Wp.sum(1); pip = dp / dp.sum(); Pp = Wp / dp[:, None]
Zp = np.linalg.inv(np.eye(3) - Pp + np.outer(np.ones(3), pip))        # fundamental matrix
Gp = (Zp - np.outer(np.ones(3), pip)) @ np.diag(1 / pip)              # sum_{s>=0} (P^s - 1 pi^T) Pi^-1
Sp = np.diag(pip**0.5) @ Pp @ np.diag(pip**-0.5)
assert np.allclose(Sp, Sp.T)
Gp2 = np.diag(pip**-0.5) @ np.linalg.pinv(np.eye(3) - Sp) @ np.diag(pip**-0.5)
Gmp = np.linalg.pinv(np.eye(3) - Pp) @ np.diag(1 / pip)               # the wrong formula
assert np.allclose(Gp, Gp2) and np.allclose(Gp, Gp.T) and np.isclose(Gp[0, 0], 4.5), Gp
assert np.isclose(Gp[0, 0] + Gp[2, 2] - 2 * Gp[0, 2], 9)
assert np.isclose(Gmp[0, 0], 4.0) and not np.allclose(Gmp, Gp), Gmp[0, 0]

# --- double centring of straight-line distances = centred X X^T
rng = np.random.default_rng(5)
X = rng.normal(size=(7, 3))
Xc = X - X.mean(0)
D2 = ((X[:, None, :] - X[None, :, :]) ** 2).sum(-1)
J = np.eye(7) - 1 / 7
assert np.allclose(-0.5 * J @ D2 @ J, Xc @ Xc.T)

out = {
    "n": n, "W": W.tolist(), "t": t, "H_t": H_t.tolist(), "heat_gram": gram_b.tolist(),
    "commute": commute.tolist(), "kemeny": float(kemeny_rows[0]), "vol": float(vol),
    "path_green": Gp.tolist(), "path_green_moore_penrose_00": float(Gmp[0, 0]),
    "Xn": 7, "X": X.tolist(), "centred_gram": (Xc @ Xc.T).tolist(),
}
(HERE / "fixtures").mkdir(exist_ok=True)
(HERE / "fixtures" / "gram.json").write_text(json.dumps(out, separators=(",", ":")))
print(f"wrote fixtures/gram.json  (n={n}, vol={vol:.4f}, Kemeny={kemeny_rows[0]:.6f}, max commute={commute.max():.3f})")
