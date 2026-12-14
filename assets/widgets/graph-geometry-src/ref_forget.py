#!/usr/bin/env python3
"""Reference numerics for stage "forget" (run: uv run --with numpy --with scipy python ref_forget.py).

Independent of the widget's JavaScript: builds the Gaussian-kernel graph (edges kept out to 2 sigma, edge length =
Euclidean distance), all-pairs shortest paths and connected components with scipy, and the detour and stress
statistics the stage displays.  Writes fixtures/forget.json; the in-page self-test compares against it.
"""
import json
import pathlib

import numpy as np
from scipy.sparse import csr_matrix
from scipy.sparse.csgraph import connected_components, shortest_path

CUT = 2.0
rng = np.random.default_rng(4)

# 60 points on a 1.25-turn spiral in the plane (z = 0), unevenly spaced so that a small sigma leaves it in pieces.
theta = np.sort(1.5 * np.pi + 2.5 * np.pi * (np.arange(60) + 0.6 * rng.random(60)) / 60)
r = theta / theta.max()
X = np.stack([r * np.cos(theta), r * np.sin(theta), np.zeros_like(theta)], axis=1)
n = len(X)
E = np.linalg.norm(X[:, None] - X[None], axis=-1)

nn = np.sort(np.where(np.eye(n, dtype=bool), np.inf, E).min(axis=1))
spacing = float(nn[n // 2])  # upper median, as in the widget
worm_len = spacing


SAMPLE = [(int(i), int(j)) for i, j in rng.integers(0, n, size=(16, 2)) if i != j]


def graph(sigma, worm=None):
    A = np.where((E <= CUT * sigma) & ~np.eye(n, dtype=bool), E, 0.0)
    if worm is not None:
        i, j = worm
        A[i, j] = A[j, i] = worm_len
    return A


def case(sigma, worm=None):
    A = graph(sigma, worm)
    D = shortest_path(csr_matrix(A), method="D", directed=False)
    ncomp, _ = connected_components(csr_matrix(A), directed=False)
    iu = np.triu_indices(n, 1)
    fin = np.isfinite(D[iu])
    ratio = D[iu][fin] / E[iu][fin]
    return {
        "sigma": sigma,
        "worm": worm,
        "edges": int((A > 0).sum() // 2),
        "components": int(ncomp),
        "detour": float(ratio.max()) if fin.any() else 0.0,
        "maxD": float(D[iu][fin].max()) if fin.any() else 0.0,
        "minD": float(D[iu][fin].min()) if fin.any() else 0.0,
        # the full matrix would be large; a sum over finite entries, their count, and 16 fixed entries pin it down
        "Dsum": float(D[iu][fin].sum()),
        "Dfinite": int(fin.sum()),
        "Dsample": [[int(i), int(j), None if not np.isfinite(D[i, j]) else float(D[i, j])] for i, j in SAMPLE],
    }, D


cases, Ds = [], []
for sigma, worm in [(0.03, None), (0.09, None), (0.12, None), (0.3, None), (2.0, None), (0.09, [3, 55])]:
    c, D = case(sigma, worm)
    cases.append(c)
    Ds.append(D)
    print(f"sigma {sigma} worm {worm}: {c['edges']} edges, {c['components']} pieces, detour x{c['detour']:.3f}, max D {c['maxD']:.3f}")

stats_case = 2
assert cases[stats_case]["components"] == 1 and cases[0]["components"] > 1 and abs(cases[4]["detour"] - 1) < 1e-12
# guard against borderline edges (a pair sitting within rounding of the 2 sigma cut-off would make the test flaky)
for c in cases:
    assert np.abs(E - CUT * c["sigma"]).min() > 1e-6

layout = rng.normal(size=(n, 2))
D = Ds[stats_case]
iu = np.triu_indices(n, 1)
dy = np.linalg.norm(layout[:, None] - layout[None], axis=-1)[iu]
stress = float(np.sqrt(((dy - D[iu]) ** 2).sum() / (D[iu] ** 2).sum()))

out = {
    "points": X.tolist(),
    "spacing": spacing,
    "wormLen": worm_len,
    "cases": cases,
    "statsCase": stats_case,
    "layout": layout.tolist(),
    "layoutStress": stress,
}
path = pathlib.Path(__file__).resolve().parent / "fixtures" / "forget.json"
path.write_text(json.dumps(out, separators=(",", ":")))
print(f"wrote {path} ({path.stat().st_size / 1024:.0f} kB)")
