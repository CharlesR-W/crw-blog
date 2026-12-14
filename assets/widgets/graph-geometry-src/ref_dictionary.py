"""Reference numbers for stage 6 (the dictionary), computed independently of the widget's JavaScript.

Run:  uv run --with numpy --with scipy python ref_dictionary.py
Writes fixtures/dictionary.json (a few kB).

Everything is rebuilt here from the definitions: the graphs (triangular patch, subdivided icosahedron, trivalent tree,
the {3,7} and {7,3} hyperbolic tilings through Moebius maps of the disc), Ollivier curvature by linear programming,
the Hodge 1-Laplacian's kernel by dense eigenvalues, the heat kernel by the matrix exponential.
"""
import itertools, json, math
from collections import Counter, deque
from pathlib import Path
import numpy as np
from scipy.linalg import expm
from scipy.optimize import linprog

SQ3 = math.sqrt(3)


def graph(n, edges):
    edges = sorted({(min(a, b), max(a, b)) for a, b in edges})
    nbr = [[] for _ in range(n)]
    for a, b in edges:
        nbr[a].append(b); nbr[b].append(a)
    return {"n": n, "edges": edges, "nbr": nbr}


def hops(g):
    n = g["n"]; D = np.full((n, n), np.inf)
    for s in range(n):
        D[s, s] = 0; q = deque([s])
        while q:
            u = q.popleft()
            for v in g["nbr"][u]:
                if D[s, v] == np.inf:
                    D[s, v] = D[s, u] + 1; q.append(v)
    return D


def ollivier(g, D, x, y):
    """kappa = 1 - W1(mu_x, mu_y) / d(x, y): uniform measures on the neighbours (idleness 0), hop cost, exact LP."""
    A, B = g["nbr"][x], g["nbr"][y]; a, b = len(A), len(B)
    cost = np.array([[D[u, v] for v in B] for u in A]).ravel()
    Aeq = np.zeros((a + b, a * b)); beq = np.r_[np.full(a, 1 / a), np.full(b, 1 / b)]
    for i in range(a):
        Aeq[i, i * b:(i + 1) * b] = 1
    for j in range(b):
        Aeq[a + j, j::b] = 1
    r = linprog(cost, A_eq=Aeq, b_eq=beq, bounds=(0, None), method="highs")
    return 1 - r.fun / D[x, y]


def curvature_classes(g, typical):
    """Curvature of every edge whose two ends both have the full degree of the uncut tiling, grouped by value."""
    D = hops(g); deg = [len(v) for v in g["nbr"]]; out = Counter(); cut = 0
    for x, y in g["edges"]:
        if deg[x] in typical and deg[y] in typical:
            out[round(ollivier(g, D, x, y), 6)] += 1
        else:
            cut += 1
    return {"classes": sorted([[k, v] for k, v in out.items()], reverse=True), "cut": cut, "V": g["n"], "E": len(g["edges"])}


# ---------------------------------------------------------------- the graphs
def tri_patch(R, hole=-1):
    hn = lambda a, b: max(abs(a), abs(b), abs(a + b))
    pts = [(a, b) for a in range(-R, R + 1) for b in range(-R, R + 1) if hole < hn(a, b) <= R]
    idx = {p: i for i, p in enumerate(pts)}
    E = [(idx[p], idx[(p[0] + da, p[1] + db)]) for p in pts for da, db in ((1, 0), (0, 1), (-1, 1)) if (p[0] + da, p[1] + db) in idx]
    pos = np.array([[(a + b / 2) / R, b * SQ3 / 2 / R] for a, b in pts])
    return graph(len(pts), E), pos, pts


def icosphere(freq):
    t = (1 + math.sqrt(5)) / 2
    V = np.array([p for s1 in (1, -1) for s2 in (t, -t) for p in ((0, s1, s2), (s1, s2, 0), (s2, 0, s1))], float)
    L = min(np.linalg.norm(V[i] - V[j]) for i in range(12) for j in range(i))
    faces = [f for f in itertools.combinations(range(12), 3) if all(abs(np.linalg.norm(V[a] - V[b]) - L) < 1e-9 for a, b in itertools.combinations(f, 2))]
    key, pts, E, F = {}, [], set(), []
    def node(p):
        p = p / np.linalg.norm(p); k = tuple(np.round(p, 6) + 0.0)
        if k not in key:
            key[k] = len(pts); pts.append(p)
        return key[k]
    for a, b, c in faces:
        grid = {(i, j): node((V[a] * (freq - i - j) + V[b] * i + V[c] * j) / freq) for i in range(freq + 1) for j in range(freq + 1 - i)}
        for (i, j) in grid:
            if (i + 1, j) in grid and (i, j + 1) in grid:
                F.append((grid[i, j], grid[i + 1, j], grid[i, j + 1]))
            if (i + 1, j) in grid and (i + 1, j - 1) in grid:
                F.append((grid[i, j], grid[i + 1, j], grid[i + 1, j - 1]))
    for f in F:
        E.update(itertools.combinations(f, 2))
    return graph(len(pts), E), sorted({tuple(sorted(f)) for f in F})


def tree(depth):
    par, dep = [-1], [0]; h = 0
    while h < len(par):
        if dep[h] < depth:
            for _ in range(3 if h == 0 else 2):
                par.append(h); dep.append(dep[h] + 1)
        h += 1
    return graph(len(par), [(i, par[i]) for i in range(1, len(par))])


def moebius(M, z):
    return (M[0, 0] * z + M[0, 1]) / (M[1, 0] * z + M[1, 1])


def tiling37(depth):
    """Vertices of the {3,7} tiling of the Poincare disc within `depth` edges of the origin, with their frames."""
    c = math.cos(2 * math.pi / 7); r = math.tanh(math.acosh(c / (1 - c)) / 2)
    rot = lambda th: np.array([[np.exp(1j * th / 2), 0], [0, np.exp(-1j * th / 2)]])
    step = [rot(2 * math.pi * k / 7) @ np.array([[1, r], [r, 1]]) @ rot(math.pi) for k in range(7)]
    key = lambda z: (round(z.real, 5) + 0.0, round(z.imag, 5) + 0.0)
    seen = {key(0j): 0}; frames = [np.eye(2, dtype=complex)]; zs = [0j]; ring = [0]; E = set(); i = 0
    while i < len(frames):
        for S in step:
            M = frames[i] @ S; z = moebius(M, 0j); k = key(z)
            if k not in seen and ring[i] < depth:
                seen[k] = len(frames); frames.append(M / np.sqrt(np.linalg.det(M))); zs.append(z); ring.append(ring[i] + 1)
            if k in seen:
                E.add((i, seen[k]))
        i += 1
    return graph(len(frames), E), frames, r


def heptagons(depth):
    """{7,3}: the heptagon round every vertex of the {3,7} patch (its corners are the centres of the seven triangles there)."""
    _, frames, _ = tiling37(depth)
    rho = math.tanh(math.acosh(1 / (math.tan(math.pi / 7) * math.tan(math.pi / 3))) / 2)
    key = lambda z: (round(z.real, 5) + 0.0, round(z.imag, 5) + 0.0)
    seen, E = {}, set()
    for M in frames:
        ids = []
        for k in range(7):
            z = moebius(M, rho * np.exp(1j * (math.pi / 7 + 2 * math.pi * k / 7)))
            ids.append(seen.setdefault(key(z), len(seen)))
        E.update((ids[k], ids[(k + 1) % 7]) for k in range(7))
    return graph(len(seen), E), len(frames)


# ---------------------------------------------------------------- Hodge
def triangles(g):
    S = [set(v) for v in g["nbr"]]
    return [(a, b, c) for a, b in g["edges"] for c in sorted(S[a] & S[b]) if c > b]


def harmonic_dim(g, faces):
    """dim ker(B1^T B1 + B2 B2^T), faces given as cyclic vertex lists."""
    eid = {e: k for k, e in enumerate(g["edges"])}; m = len(eid)
    B1 = np.zeros((g["n"], m))
    for (a, b), k in eid.items():
        B1[a, k] = -1; B1[b, k] = 1
    B2 = np.zeros((m, len(faces)))
    for f, cyc in enumerate(faces):
        for a, b in zip(cyc, cyc[1:] + cyc[:1]):
            B2[eid[(min(a, b), max(a, b))], f] += 1 if a < b else -1
    assert not faces or np.abs(B1 @ B2).max() < 1e-12
    w = np.linalg.eigvalsh(B1.T @ B1 + B2 @ B2.T)
    return int((w < 1e-8).sum())


def main():
    out = {}
    flat, pos, pts = tri_patch(5)
    sphere, sfaces = icosphere(3)
    tr = tree(5)
    h3, _, r37 = tiling37(3)
    h4, _, _ = tiling37(4)
    hp2, _ = heptagons(2)
    hp3, _ = heptagons(3)
    out["curvature"] = {
        "flat": curvature_classes(flat, {6}), "sphere": curvature_classes(sphere, {5, 6}), "tree": curvature_classes(tr, {3}),
        "hyp": curvature_classes(h3, {7}), "hyp_deeper": curvature_classes(h4, {7}),
        "hept": curvature_classes(hp2, {3}), "hept_deeper": curvature_classes(hp3, {3}),
    }
    # sphere curvature by the degrees of the two ends
    D = hops(sphere); deg = [len(v) for v in sphere["nbr"]]; by = {}
    for x, y in sphere["edges"]:
        by.setdefault("".join(map(str, sorted((deg[x], deg[y])))), set()).add(round(ollivier(sphere, D, x, y), 6))
    out["curvature"]["sphere_by_degree"] = {k: sorted(v) for k, v in by.items()}
    out["r37"] = r37

    ann, _, apts = tri_patch(5, 1)
    aidx = {p: i for i, p in enumerate(apts)}
    rim_axial = [(2, 0), (1, 1), (0, 2), (-1, 2), (-2, 2), (-2, 1), (-2, 0), (-1, -1), (0, -2), (1, -2), (2, -2), (2, -1)]
    rim = [aidx[p] for p in rim_axial]
    tri_a = [list(t) for t in triangles(ann)]
    st = [list(t) for t in sfaces]
    out["hodge"] = {
        "annulus": {"V": ann["n"], "E": len(ann["edges"]), "triangles": len(tri_a), "open": harmonic_dim(ann, tri_a), "filled": harmonic_dim(ann, tri_a + [rim])},
        "sphere": {"V": sphere["n"], "E": len(sphere["edges"]), "F": len(st), "closed": harmonic_dim(sphere, st), "one_open": harmonic_dim(sphere, st[1:]), "two_open": harmonic_dim(sphere, st[1:-1])},
        "tree": harmonic_dim(tr, []),
    }

    # walk, Gamma, Laplacian on the flat patch
    n = flat["n"]; P = np.zeros((n, n))
    for a, b in flat["edges"]:
        P[a, b] = P[b, a] = 1
    P /= P.sum(1, keepdims=True); L = P - np.eye(n)
    x, y = pos[:, 0], pos[:, 1]
    gam = lambda f: 0.5 * (L @ (f * f) - 2 * f * (L @ f))
    full = np.array([len(v) == 6 for v in flat["nbr"]])
    q = x * x + y * y
    out["calculus"] = {
        "sum_gamma_x": float(gam(x).sum()), "sum_gamma_q": float(gam(q).sum()), "sum_Lq_sq": float(((L @ q) ** 2).sum()),
        "Lq_interior": [float((L @ q)[full].min()), float((L @ q)[full].max())],
        "gamma_x_interior": [float(gam(x)[full].min()), float(gam(x)[full].max())],
    }
    # heat from the centre to the nodes k steps along a lattice axis
    c = pts.index((0, 0)); t = 0.05; H = expm(t * L)
    out["heat"] = {"t": t, "p": [float(H[c, pts.index((k, 0))]) for k in range(6)],
                   "slope": [float(np.log(expm(2e-3 * L)[c, pts.index((k, 0))] / expm(1e-3 * L)[c, pts.index((k, 0))]) / np.log(2)) for k in range(1, 6)]}
    Dh = hops(flat); Dt = hops(tr)
    out["shells"] = {"flat": [int((Dh[c] == r).sum()) for r in range(1, 6)], "tree": [int((Dt[0] == r).sum()) for r in range(1, 6)]}

    path = Path(__file__).parent / "fixtures" / "dictionary.json"
    path.write_text(json.dumps(out, separators=(",", ":")))
    print(json.dumps(out, indent=1)[:3000]); print("wrote", path, path.stat().st_size, "bytes")


if __name__ == "__main__":
    main()
