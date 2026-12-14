#!/usr/bin/env python3
"""Reference numerics for stage "mds" (points / squared distances / Gram matrix).

    uv run --with numpy python ref_mds.py     # writes fixtures/mds.json

Independent numpy versions of what the widget computes in JS, for its ?selftest=1 checks.
"""
import json
import pathlib

import numpy as np

OUT = pathlib.Path(__file__).resolve().parent / "fixtures" / "mds.json"


def double_centre(D2, m=None):
    """G = -1/2 J D2 J^T with J = I - 1 m^T (m sums to 1; uniform by default)."""
    n = len(D2)
    m = np.full(n, 1 / n) if m is None else m
    J = np.eye(n) - np.outer(np.ones(n), m)
    return -0.5 * J @ D2 @ J.T


def eig_desc(G):
    return np.linalg.eigvalsh(G)[::-1]


out = {}

# 1. Eight equally spaced points on a unit circle, arc-length distances.
n = 8
k = np.abs(np.arange(n)[:, None] - np.arange(n)[None, :])
arc = 2 * np.pi * np.minimum(k, n - k) / n
out["arcs"] = {"n": n, "eig": eig_desc(double_centre(arc**2)), "min_closed_form": -np.pi**2 / 4}

# 2. World cities, great-circle distances on a unit sphere (degrees: latitude, longitude).
cities = [("London", 51.51, -0.13), ("New York", 40.71, -74.01), ("Tokyo", 35.68, 139.69), ("Sydney", -33.87, 151.21),
          ("São Paulo", -23.55, -46.63), ("Cape Town", -33.92, 18.42), ("Los Angeles", 34.05, -118.24)]
lat = np.radians([c[1] for c in cities])
lon = np.radians([c[2] for c in cities])
U = np.stack([np.cos(lat) * np.cos(lon), np.cos(lat) * np.sin(lon), np.sin(lat)], axis=1)
ang = np.arccos(np.clip(U @ U.T, -1, 1))
np.fill_diagonal(ang, 0)
Dc2 = ang**2
Gc = double_centre(Dc2)
w, V = np.linalg.eigh(Gc)
w, V = w[::-1], V[:, ::-1]
X3 = V[:, :3] * np.sqrt(w[:3])                      # classical MDS coordinates, top three modes
d_draw = np.linalg.norm(X3[:, None] - X3[None, :], axis=2)
iu = np.triu_indices(len(cities), 1)
err = np.sqrt(((d_draw - ang)[iu] ** 2).sum() / (ang[iu] ** 2).sum())
# Gram about a displaced origin o' (in the drawing's coordinates): weights m = 1/n + V3 L3^{-1/2} o' put the origin there.
o_prime = np.array([0.4, -0.3, 0.25])
m = np.full(len(cities), 1 / len(cities)) + V[:, :3] @ (o_prime / np.sqrt(w[:3]))
Gm = double_centre(Dc2, m)
out["cities"] = {"names": [c[0] for c in cities], "latlon": [[c[1], c[2]] for c in cities], "D2": Dc2, "eig": w,
                 "X3": X3, "draw_error": err, "o": o_prime, "gram_about_o": Gm, "eig_about_o": eig_desc(Gm)}

# 3. Six planar points and a raw Gram matrix about an arbitrary origin.
rng = np.random.default_rng(7)
X = rng.uniform(-1, 1, size=(6, 2))
o = np.array([-0.45, 0.3])
D2 = ((X[:, None] - X[None, :]) ** 2).sum(-1)
G_raw = (X - o) @ (X - o).T
out["planar"] = {"X": X, "o": o, "D2": D2, "gram_about_o": G_raw, "eig_about_o": eig_desc(G_raw), "eig_centred": eig_desc(double_centre(D2))}

# 4. Four mutually equidistant points (edge 1.6) and a triangle whose inequality is broken (sides 1, 1, 2.5).
T = 1.6**2 * (1 - np.eye(4))
out["tetra"] = {"edge": 1.6, "eig": eig_desc(double_centre(T))}
d = np.array([[0, 1, 2.5], [1, 0, 1], [2.5, 1, 0]])
out["broken_triangle"] = {"D2": d**2, "eig": eig_desc(double_centre(d**2))}


def clean(v):
    if isinstance(v, np.ndarray):
        return [clean(x) for x in v.tolist()]
    if isinstance(v, (list, tuple)):
        return [clean(x) for x in v]
    if isinstance(v, dict):
        return {k: clean(x) for k, x in v.items()}
    if isinstance(v, (float, np.floating)):
        return float(f"{float(v):.13g}")
    return v


OUT.parent.mkdir(exist_ok=True)
OUT.write_text(json.dumps(clean(out), separators=(",", ":"), ensure_ascii=False))
print(f"wrote {OUT} ({OUT.stat().st_size} bytes)")
print("arcs eig", np.round(out["arcs"]["eig"], 4), "closed form", -np.pi**2 / 4)
print("cities eig", np.round(w, 4), "draw error", round(float(err), 4))
print("cities eig about o", np.round(out["cities"]["eig_about_o"], 4))
print("tetra eig", np.round(out["tetra"]["eig"], 4), "broken triangle eig", np.round(out["broken_triangle"]["eig"], 4))
