---
title: "Who Is Near Whom — Graphs, Kernels, Noise and Gram Matrices as One Geometry"
date: 2026-12-14
motivation: "A deterministic map on a finite state space is a permutation, and a permutation knows nothing about which states are close. Add noise and it does: the noise covariance is an inverse metric. A kernel graph is the same statement written as edge weights, and a Gram matrix is the same statement written as inner products. Six interactive frames walk round the loop between these descriptions."
background: "Dynamical systems (Koopman and transfer operators, SDEs and their generators), basic Riemannian geometry, eigenvectors of symmetric matrices. No graph methods or manifold learning are assumed; those are what the page is for."
llm: "Claude"
tags: [widget, graphs, koopman, diffusion-maps, multidimensional-scaling]
math: true
topic: geometry
---

# Who Is Near Whom

A geometry on a set of states can be written down in at least five ways: as **points** in some space, as a table of **distances**, as a weighted **graph** (a kernel), as a **random walk** (noise), or as a table of inner products (a **Gram matrix**). This page is about the arrows between them. Each arrow is a short recipe, and going round the loop loses less than one might expect.

<iframe class="gg-frame" src="{{ '/assets/widgets/graph-geometry.html' | relative_url }}?stage=map"
        style="width:100%; height:290px; border:0; border-radius:12px; background:#000;"
        loading="lazy" title="The map: points, distances, graph, walk, Gram matrix"></iframe>

The same diagram heads each of the six frames below, with that frame's arrows lit. Colours mean the same thing everywhere: blue for points, green for distances and metrics, orange for kernels, graphs and noise, purple for Gram matrices, and red only for things that cannot exist in Euclidean space.

The dynamical-systems reading is in frames 1 and 2: the Koopman operator of a deterministic map carries no geometry at all, noise is what puts one there, and choosing a kernel is the same act as choosing the noise. Frames 3 to 5 are the linear algebra that turns any of these descriptions back into points. Frame 6 is a dictionary from differential geometry to graphs. An earlier post, [Geometry from a Random Walk]({% post_url 2026-12-03-Diffusion-Geometry-Widget %}), goes much further into one corner of this (estimating tangents and curvature from a point cloud); this one is about how the corners connect.

## 1. A permutation has no geometry

<iframe class="gg-frame" src="{{ '/assets/widgets/graph-geometry.html' | relative_url }}?stage=koopman"
        style="width:100%; height:1165px; border:0; border-radius:12px; background:#000;"
        loading="lazy" title="Frame 1: a permutation, noise, and the geometry the noise reveals"></iframe>

Take an invertible map $$T$$ on $$N=61$$ states. Its Koopman operator, $$(Uf)(i)=f(T i)$$, is a permutation matrix. It is orthogonal, every eigenvalue lies on the unit circle, and it is multiplicative: $$U(fg)=(Uf)(Ug)$$. Now rename the states. $$U$$ becomes another permutation matrix with the same cycle structure, and there is nothing in the operator that prefers the old names to the new ones. A bare permutation knows its cycles and nothing else. In particular it does not know that state 17 is "next to" state 18. The ring you see in the first panel is something we drew.

Now blur each step. Let $$K=e^{s(W-I)}$$ be a heat kernel on some graph of neighbours with symmetric walk matrix $$W$$, and set

$$
P = U K ,\qquad (Pf)(i)=\mathbb{E}\,f\big(T i+\text{noise}\big).
$$

Three things happen at once, and the frame shows each in its own panel.

**The eigenvalues fall inside the circle, and how far depends on whether the map respects the noise's idea of nearness.** With noise on ring neighbours, the Fourier mode $$e_k$$ is damped by $$m_k=\exp[-s(1-\cos(2\pi k/61))]$$. The rotation $$x\mapsto x+1$$ keeps each Fourier mode in place, so its smoothest mode decays by only $$m_1=0.9947$$ per step at $$s=1$$. The scrambler $$x\mapsto 2x \bmod 61$$ sends mode $$k$$ to mode $$2k$$, and since 2 is a primitive root mod 61 every mode visits all 60 non-zero frequencies. All 60 non-trivial eigenvalues then share one modulus, the geometric mean of the $$m_k$$, which is $$e^{-61s/60}=0.3618$$ at $$s=1$$. Noise damps the modes that the map moves into rough directions. (This is the mechanism behind Ruelle–Pollicott resonances for chaotic maps, but here it is only an analogy: a permutation of 61 points is not an Anosov system.) Let the noise leak "along the orbit" instead, joining each state to its image, and the scrambler becomes a plain shift on its 60-cycle and decays as slowly as the rotation did.

**The product rule breaks.** The gap $$\tfrac12[P(f^2)-(Pf)^2]$$ is zero for every observable exactly when each row of $$P$$ is a point mass. With noise it is half the one-step variance of $$f$$, and summed over states and doubled it is exactly the energy $$\lVert f\rVert^2-\lVert Pf\rVert^2$$ lost in the step. Divided by the step length and taken to the limit, this gap is the carré du champ of the next frame.

**The operator now contains a geometry, and you can read it back.** Because $$U$$ is orthogonal and $$K$$ is symmetric positive semi-definite, $$P^\top P=K^2$$, so $$K=\sqrt{P^\top P}$$ whatever the states are called. Press "relabel states": the first two panels turn to confetti, and the panel "geometry read from $$P$$", which places states by the leading eigenvectors of $$\sqrt{P^\top P}$$ below eigenvalue 1, still draws the ring. At $$s=0$$ it cannot: $$P^\top P=I$$, every state is equally far from every other, and the panel drifts aimlessly to say so.

So a deterministic map supplies the dynamics and the noise supplies the metric. The second half of that sentence is the next frame.

## 2. Noise ellipses are a metric

<iframe class="gg-frame" src="{{ '/assets/widgets/graph-geometry.html' | relative_url }}?stage=ellipses"
        style="width:100%; height:1075px; border:0; border-radius:12px; background:#000;"
        loading="lazy" title="Frame 2: noise covariance, kernel row, metric"></iframe>

An SDE $$dX=b\,dt+a^{1/2}dW$$ has generator and carré du champ

$$
L=b\cdot\nabla+\tfrac12\,a:\nabla\nabla,\qquad
\Gamma(f,h)=\tfrac12\big[L(fh)-f\,Lh-h\,Lf\big]=\tfrac12\,\nabla f^{\top}a\,\nabla h .
$$

The form $$\Gamma$$ is an inner product on gradients, which is to say an inverse metric: $$g=a^{-1}$$. The drift $$b$$ drops out of it. The frame draws this three times. Left, the noise as an ellipse at each node of a lattice. Middle, the graph whose row $$i$$ is one step of that noise,

$$
P_{ij}\;\propto\;\exp\!\Big(-\tfrac12\,\delta^{\top}(\varepsilon a_i)^{-1}\delta\Big),\qquad \delta=x_j-x_i-\varepsilon b_i .
$$

Right, a surface on which every one of those ellipses is the same round circle, that is, an isometric embedding of $$g$$. Painting "quieter" on the left shrinks ellipses, removes edges in the middle, and makes the surface swell: where there is less noise the same patch of state space takes more steps to cross, so it is bigger. The green curve from A to B is an estimated geodesic of $$g$$ (a lattice path pulled taut); on the left it bends towards noisy regions, where distance is cheap.

Two further switches carry the rest of the argument.

**Drift.** Switch it on and the walkers swirl. The ellipses, the surface and the geodesic do not move. In the middle panel each row's mean hop, divided by $$\varepsilon$$, reads back the drift, and its spread, divided by $$\varepsilon$$, reads back $$a$$. The unity of noise, kernel and metric is local and has exactly this form: the normalised second moment of a row is the inverse metric, the first moment is the drift.

**Graph from an affinity.** Instead of copying the noise, build the graph the way graph methods usually do, from distances alone: $$P_{ij}\propto\exp(-d_{ij}^2/2\varepsilon)$$ with $$d$$ measured by $$g$$. The rows read back nearly the same ellipses, so specifying an affinity really is specifying the noise. They also read back a drift that nobody asked for,

$$
b^i=\tfrac12\,\partial_l a^{il}+\tfrac14\,a^{il}\,\partial_l\log\det a ,
$$

which is the drift that makes $$L=\tfrac12\Delta_g$$ (Brownian motion on the surface), plus a term $$a\nabla\log q$$ from the sampling density $$q=\lvert g\rvert^{-1/2}$$: lattice nodes are uniform in the coordinates, so they are sparse where the surface is large, and a kernel walk drifts towards where the samples are. That second term is the density bias that the $$\alpha$$-normalisation of [Coifman and Lafon](https://doi.org/10.1016/j.acha.2006.04.006) removes. The version of this statement with an arbitrary local kernel, where the first two moments of the kernel set the drift and the metric of the limiting operator, is due to [Berry and Sauer (2016)](https://doi.org/10.1016/j.acha.2015.03.002); [Singer and Coifman (2008)](https://doi.org/10.1016/j.acha.2007.11.001) use the same idea to undo an unknown change of coordinates from local noise covariances.

On this lattice the noise-step rows return $$a$$ to within 0.1% in the interior. The affinity rows are an $$O(\varepsilon)$$ approximation and are off by about 12% on the "two hills" preset.

## 3. Three ways to write down a shape

<iframe class="gg-frame" src="{{ '/assets/widgets/graph-geometry.html' | relative_url }}?stage=mds"
        style="width:100%; height:1090px; border:0; border-radius:12px; background:#000;"
        loading="lazy" title="Frame 3: points, squared distances, Gram matrix"></iframe>

Before going from a graph back to points we need the linear algebra that goes from a table back to points. Coordinates $$X$$, the Gram matrix $$G=XX^{\top}$$ and the squared distances $$D^2$$ are related by

$$
D^2_{ij}=G_{ii}+G_{jj}-2G_{ij},\qquad G=-\tfrac12\,J D^2 J,\quad J=I-\tfrac1n\mathbf 1\mathbf 1^{\top},
$$

and coordinates come back as eigenvectors of $$G$$ scaled by the square roots of its eigenvalues. This is classical multidimensional scaling (Schoenberg 1935; Young and Householder 1938; Torgerson 1952).

The three descriptions differ in how much arbitrary choice they contain, which the frame lets you feel by hand. Turn the picture: neither table changes. Drag the origin: every Gram entry changes and no distance does (double-centring, the $$J$$ above, just picks the centroid as origin). Hover a pair and the first formula appears as a triangle: one green side from two purple arrows.

Then drag a cell of $$D^2$$. A table of distances is a geometry whether or not any points have it, and the eigenvalues of $$G$$ report which case you are in. Two positive eigenvalues: the points fit on the page. A third: they have left it (four equidistant points give three equal eigenvalues, a tetrahedron). A negative eigenvalue, in red: no arrangement of points in any Euclidean space has these distances. Sides 1, 1 and 2.5 break the triangle inequality and give $$-0.375$$. Distances measured along a curved space do it too: eight points equally spaced on a circle, with distances measured along the arc, have smallest eigenvalue $$-\pi^2/4$$, and seven cities with great-circle distances give four positive and two negative eigenvalues.

That last fact matters for everything after: the eigenvalues of a Gram matrix say what kind of space the table came from, and the eigenvectors draw it.

## 4. Forget the coordinates

<iframe class="gg-frame" src="{{ '/assets/widgets/graph-geometry.html' | relative_url }}?stage=forget"
        style="width:100%; height:1010px; border:0; border-radius:12px; background:#000;"
        loading="lazy" title="Frame 4: a shape, its neighbour graph, and the shape the graph remembers"></iframe>

Sample a shape, join each sample to the samples within about $$2\sigma$$ with weight $$e^{-d^2/2\sigma^2}$$, and throw the coordinates away. What is left is a weighted graph. It is a relaxation of the embedded manifold in two senses. As a constraint: an embedded manifold is a very special weighted graph, and a general one is free to be things no manifold is. As a procedure: put a spring between every pair of nodes with rest length equal to their shortest-path distance, start from scrambled positions, and let go.

What the springs find is the shape as the graph remembers it. For the spiral at the default width, they find a line: the graph says the two ends are 14.8 times further apart than the straight-line distance, and the relaxed layout is a strip whose width is 2% of its length. The graph kept the intrinsic geometry and lost the embedding.

Which geometry it kept was decided by $$\sigma$$, and the slider is the main thing to play with. Too narrow and the graph is dust (60 pieces at $$\sigma=0.03$$). Wide enough to reach the next arm of the spiral and shortest paths cut across, the scatter in the middle panel collapses onto the diagonal, and the line coils back into the spiral. In the limit of a very wide kernel, graph distance is ambient distance and you get the embedded shape back unchanged.

Then use the freedom. Click two distant nodes to join them with one edge: the layout folds to make them neighbours, which no deformation of a curve can do. Drag across edges to cut them: a circle cut once opens into a line. The Y-junction is not a manifold at its centre and the graph does not care.

## 5. Every graph is a Gram-matrix factory

<iframe class="gg-frame" src="{{ '/assets/widgets/graph-geometry.html' | relative_url }}?stage=gram"
        style="width:100%; height:1225px; border:0; border-radius:12px; background:#000;"
        loading="lazy" title="Frame 5: four Gram matrices from one graph"></iframe>

Springs are one way back from a graph to points. Frame 3 suggests another: manufacture a Gram matrix and take its eigenvectors. The frame has one pipeline, shape → graph → $$G$$ → eigenvectors → points, and four choices for the middle step. Each is a method with a name.

| Gram matrix | method | what it returns |
|---|---|---|
| $$-\tfrac12 J D^2_{\text{straight}} J$$ | PCA / classical MDS | the shape as embedded |
| $$-\tfrac12 J D^2_{\text{shortest path}} J$$ | Isomap | the shape unrolled; only a candidate Gram matrix, since it can have negative eigenvalues |
| $$H_{2t}\,\Pi^{-1}$$, with $$H_t=e^{t(P-I)}$$ | diffusion map | the shape at scale $$t$$ |
| Green's function $$\sum_{k\ge1}\varphi_k\varphi_k^{\top}/(1-\lambda_k)$$ | commute-time embedding | all scales at once, weighted by relaxation time |

Here $$P$$ is the walk on the graph, $$\pi$$ its stationary distribution, $$\Pi=\operatorname{diag}\pi$$, and $$\lambda_k,\varphi_k$$ its eigenvalues and ($$\pi$$-normalised) eigenvectors. For a reversible walk $$H_t\Pi^{-1}H_t^{\top}=H_{2t}\Pi^{-1}$$: the inner product of two rows of the heat kernel, weighted by $$1/\pi$$, is the heat kernel at twice the time. So "the Gram matrix of the heat kernel" and "the heat kernel" are the same object, and the distance that goes with it, $$G_{ii}+G_{jj}-2G_{ij}$$, is the diffusion distance: how different the walker's whereabouts are after time $$t$$, starting from $$i$$ or from $$j$$. For the Green's function the same expression is the commute time, which is the graph's total weight times the effective resistance between $$i$$ and $$j$$ when edges are resistors.

The time slider is a zoom. At $$t=0$$ the Gram matrix is $$\Pi^{-1}$$: every point is orthogonal to every other, all the centred eigenvalues are equal, and no direction is preferred. As $$t$$ grows the spectrum decays from the rough end and a shape appears. At large $$t$$ only the slowest mode is left: the spiral, whose slowest mode takes about 2,465 steps to relax, becomes a line, and the dumbbell becomes two clumps. This is the same filter as in frame 1. There the noise picked which modes of the dynamics survive; here the dynamics is the noise, and what survives is the large-scale geometry.

## 6. A dictionary

<iframe class="gg-frame" src="{{ '/assets/widgets/graph-geometry.html' | relative_url }}?stage=dictionary"
        style="width:100%; height:1085px; border:0; border-radius:12px; background:#000;"
        loading="lazy" title="Frame 6: differential geometry read off a graph"></iframe>

With the walk $$P=D^{-1}W$$ and $$L=P-I$$ in hand, most of the standard objects have a recipe that never mentions coordinates. The frame's table is the list; click a row and the graph redraws through that lens.

- **Functions** are numbers on nodes; **volume** is degree; a **1-form** is a number on each directed edge that flips sign with direction, and $$df$$ is $$f_j-f_i$$.
- **Squared slope** is $$\Gamma(f,f)_i=\tfrac12\sum_j P_{ij}(f_j-f_i)^2$$ and the **Laplacian** is $$(Lf)_i=\sum_j P_{ij}(f_j-f_i)$$: is this node above or below the average of its neighbours? The identity $$\Gamma(f,f)=\tfrac12[L(f^2)-2f\,Lf]$$ holds exactly on any graph. Against the continuum both carry the step size: for centred steps with covariance $$\varepsilon I$$, $$L\approx\tfrac12\varepsilon\Delta$$ and $$\Gamma\approx\tfrac12\varepsilon\lvert\nabla f\rvert^2$$.
- **Distance** is the fewest hops (or shortest weighted path). Heat does *not* give it here: Varadhan's formula $$d^2=\lim -4t\log p_t$$ is a continuum statement, and on a fixed graph $$p_t(i,j)\sim c\,t^{\,\text{hops}}$$ instead, so the small-time exponent of the heat kernel counts hops.
- **Dimension** is how fast balls grow: if the shell at radius $$r$$ holds about $$r^{s}$$ nodes, the dimension is $$s+1$$. That only works where the growth is a power law at all. The lattice gives 2; on the tree each shell is twice the last, and no dimension comes out.
- **Ricci curvature** is [Ollivier's](https://doi.org/10.1016/j.jfa.2008.11.001): $$\kappa_{xy}=1-W_1(\mu_x,\mu_y)/d(x,y)$$, where $$\mu_x$$ is one step of the walk from $$x$$ and $$W_1$$ is the optimal transport cost. If the neighbours of two neighbours are, on average, closer together than the two points are, the curvature is positive. Hover an edge to see the transport plan. With uniform measures on neighbours and hop-count cost the frame gets $$0$$ on the triangular lattice, $$+0.1$$ on the degree-5-to-6 edges of a subdivided icosahedron, $$-2/7$$ on the $$\{3,7\}$$ hyperbolic tiling, and $$-2/3$$ on both the $$\{7,3\}$$ tiling and the trivalent tree.
- **Holes** are harmonic 1-forms: the kernel of the Hodge Laplacian $$B_1^{\top}B_1+B_2B_2^{\top}$$, flows with no source and no curl, has dimension $$b_1$$. On the patch with a hole there is one, circulating round it; fill the face and it is gone. This is the one row that needs more than the graph: which faces count as filled is extra data, and it is what $$B_2$$ records.

## 7. Ways this page can fool you

- **Frame 1 is a special case.** Reading the geometry from $$\sqrt{P^{\top}P}$$ works because $$P$$ is a permutation times a symmetric positive semi-definite kernel. For a general Markov matrix there is no such clean split. The layout is fixed only up to rotation and reflection.
- **The one-step gap is not yet $$\Gamma$$.** It is half a one-step variance; the generator's $$\Gamma$$ is its limit after dividing by the step. Likewise "$$\Gamma$$ cannot see the drift" is exact only in that limit: at a finite step, the drift's contribution is second order.
- **Kernel → generator is an interior, small-$$\varepsilon$$ statement.** Rows near the wall are cut off (the frame fades them), and the affinity route is only first-order accurate and adds a density drift.
- **The painted surfaces are spring relaxations**, with a misfit of 1–3% shown in a chip, and they bulge upwards by convention. The presets start from their exact embeddings. The hyperbolic preset is a piece: the hyperbolic plane has no complete isometric embedding in $$\mathbb R^3$$.
- **Classical MDS is not least-squares in the distances.** When the table is not Euclidean the drawing in frame 3 drops the negative modes; it is not the arrangement whose distances are closest, and the Gram panel then shows the matrix derived from the table, which is not the Gram matrix of the arrows drawn.
- **Spring layouts are local optima**, and disconnected pieces in frame 4 sit wherever they drift.
- **The walk Gram matrices are weighted by $$\pi$$**, not by equal point masses, and Isomap's Gram matrix is not positive semi-definite in general.
- **The curvature numbers belong to their conventions** (no idleness, hop cost). With these, Ollivier curvature does not tell the $$\{7,3\}$$ tiling from a tree. The hyperbolic patches are small, and edges near the boundary are dimmed and excluded.

## 8. Things to try

- Frame 1: with the scrambler and ring noise, watch the ring of 60 eigenvalues shrink as one; switch to the rotation and watch them peel off the circle one frequency at a time.
- Frame 1: relabel, then let the noise leak along the orbit. Which ring does the last panel draw now?
- Frame 2: on "flat", paint one quiet stripe with the comb brush and move A and B to either side of it.
- Frame 2: on "sphere cap", switch to the affinity graph and look at where the unasked drift points.
- Frame 3: choose the circle with arc distances and count the red bars; then drag one distance on the square until a third bar appears.
- Frame 4: on the swiss roll, find the kernel width where the strip first tears and the width where it first short-circuits.
- Frame 5: on the dumbbell, slide $$t$$ up until only two clumps are left, then switch to Green's function.
- Frame 6: on the sphere, open one face on the holes row, then a second.
- The self-test, [`graph-geometry.html?selftest=1`]({{ '/assets/widgets/graph-geometry.html' | relative_url }}?selftest=1), checks the JavaScript numerics against numpy references and closed forms.

## References

- R. Coifman and S. Lafon, [Diffusion maps](https://doi.org/10.1016/j.acha.2006.04.006) (2006).
- T. Berry and T. Sauer, [Local kernels and the geometric structure of data](https://doi.org/10.1016/j.acha.2015.03.002) (2016).
- A. Singer and R. Coifman, [Non-linear independent component analysis with diffusion maps](https://doi.org/10.1016/j.acha.2007.11.001) (2008).
- G. Froyland, [Dynamic isoperimetry and the geometry of Lagrangian coherent structures](https://arxiv.org/abs/1411.7186) (2015), and R. Banisch and P. Koltai, [Understanding the geometry of transport](https://doi.org/10.1063/1.4971788) (2017): the same constructions applied to transport in dynamical systems.
- M. Blank, G. Keller and C. Liverani, [Ruelle–Perron–Frobenius spectrum for Anosov maps](https://arxiv.org/abs/nlin/0104031) (2002), for the real version of frame 1's analogy.
- J. Tenenbaum, V. de Silva and J. Langford, [A global geometric framework for nonlinear dimensionality reduction](https://doi.org/10.1126/science.290.5500.2319) (2000): Isomap.
- Y. Ollivier, [Ricci curvature of Markov chains on metric spaces](https://doi.org/10.1016/j.jfa.2008.11.001) (2009).
- L.-H. Lim, [Hodge Laplacians on graphs](https://doi.org/10.1137/18M1223101) (2020).
- S. Steinerberger, [Varadhan asymptotics for the heat kernel on finite graphs](https://arxiv.org/abs/1801.02183) (2018).

<script>
window.addEventListener('message', function (e) {
  if (!e.data || e.data.type !== 'gg-widget-height' || !Number.isFinite(e.data.height)) return;
  document.querySelectorAll('iframe.gg-frame').forEach(function (f) {
    if (f.contentWindow === e.source) f.style.height = Math.max(240, e.data.height + 4) + 'px';
  });
});
</script>

---

*Widget and walkthrough written with Claude.  Source: [`graph-geometry.html`]({{ '/assets/widgets/graph-geometry.html' | relative_url }}); modules, numpy references and build script: [`graph-geometry-src/`](https://github.com/CharlesR-W/crw-blog/tree/main/assets/widgets/graph-geometry-src).*
