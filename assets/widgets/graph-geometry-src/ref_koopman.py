"""Reference numerics for stage 1 (koopman), independent of the widget's JavaScript.

    uv run --with numpy --with scipy python ref_koopman.py     # writes fixtures/koopman.json

61 states; P = U K with U the permutation of a map T (P[i, j] = K[T(i), j]) and K = expm(s (W - I)), W the walk matrix
of the graph the noise leaks along ('ring': i ~ i +- 1; 'orbit': i ~ T(i)).  The fixture holds the sorted eigenvalue
moduli of P for four cases; the widget's own eigensolver is checked against them in ?selftest=1.
"""
import json
import pathlib

import numpy as np
from scipy.linalg import expm

N = 61


def build(map_kind: str, graph: str, s: float):
    T = np.array([(i + 1) % N if map_kind == "rot" else (2 * i) % N for i in range(N)])
    W = np.zeros((N, N))
    for i in range(N):
        a = (i + 1) % N if graph == "ring" else T[i]
        W[i, a] += 0.5
        W[a, i] += 0.5
    K = expm(s * (W - np.eye(N)))
    return T, K, K[T, :]


cases = []
for map_kind, graph, s in [("scr", "ring", 1.0), ("rot", "ring", 1.0), ("scr", "orbit", 0.7), ("scr", "ring", 0.05)]:
    T, K, P = build(map_kind, graph, s)
    assert np.allclose(P.sum(0), 1) and np.allclose(P.sum(1), 1) and np.linalg.eigvalsh(K).min() > 0
    assert np.abs(P.T @ P - K @ K).max() < 1e-13
    mod = np.sort(np.abs(np.linalg.eigvals(P)))[::-1]
    cases.append({"map": map_kind, "graph": graph, "s": s, "moduli": [round(float(m), 12) for m in mod]})

# closed forms quoted in the post
_, _, P = build("scr", "ring", 1.0)
mod = np.sort(np.abs(np.linalg.eigvals(P)))[::-1]
scr_radius = float(np.exp(-N / (N - 1)))
assert abs(mod[0] - 1) < 1e-10 and np.abs(mod[1:] - scr_radius).max() < 1e-10
_, _, P = build("rot", "ring", 1.0)
mod = np.sort(np.abs(np.linalg.eigvals(P)))[::-1]
rot_first = float(np.exp(-(1 - np.cos(2 * np.pi / N))))
assert abs(mod[1] - rot_first) < 1e-10

out = {"N": N, "cases": cases, "scrambler_radius_s1": scr_radius, "rotation_first_mode_s1": rot_first}
path = pathlib.Path(__file__).resolve().parent / "fixtures" / "koopman.json"
path.parent.mkdir(exist_ok=True)
path.write_text(json.dumps(out, separators=(",", ":")))
print(f"wrote {path} ({path.stat().st_size} bytes); scrambler radius {scr_radius:.6f}, rotation first mode {rot_first:.6f}")
