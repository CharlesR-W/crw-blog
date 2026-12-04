---
title: "Geometry from a Random Walk — a Diffusion Geometry Widget"
date: 2026-12-03
motivation: "A point cloud has no grid, no mesh and no coordinates on the shape it samples. A random walk that can only see a few neighbours still recovers the shape's vibration modes, its dimension, its tangent lines and how much it bends. The bridge is one formula, the carré du champ, which measures how much a function jiggles when the walker takes a single step. Draw your own shapes and break the estimators on purpose."
background: "Random walks and Markov matrices, the heat equation, eigenvectors of symmetric matrices, gradients and the curvature of a plane curve. Diffusion maps or manifold learning help but are not assumed."
llm: "Claude"
tags: [widget, diffusion-maps, spectral-geometry, manifold-learning]
math: true
topic: geometry
---

# Geometry from a Random Walk

Draw a squiggle. A random walker that can only see a few multiples of a length $$\sigma$$ around itself will tell you the squiggle's vibration modes, its dimension, its tangent lines and how much it bends, using nothing but which points are near which. This post builds that up in six small frames: first the diffusion maps of [Coifman and Lafon (2006)](https://doi.org/10.1016/j.acha.2006.04.006), then the newer *diffusion geometry* of [Iolo Jones (2024)](https://arxiv.org/abs/2405.10858), where a single operator, the **carré du champ**, does all of the geometric work.

The six flat frames share a toolbar (the bonus torus frame has its own controls). "Inspect" pins a point, and "spray" and "pen" add points; anything you draw in one of them turns up as "My drawing" in the preset menu of the others.

<iframe class="dg-frame" src="{{ '/assets/widgets/diffusion-geometry.html' | relative_url }}?stage=walk"
        style="width:100%; height:1480px; border:0; border-radius:12px; background:#000;"
        loading="lazy" title="Diffusion geometry 1: random walk and heat"></iframe>

## 1. A walker with bad eyesight

Start with points $$x_1,\dots,x_N$$ in the plane and a length $$\sigma$$. Give every pair of distinct points a Gaussian affinity

$$
k_{ij}=\exp\!\Big(-\frac{\lVert x_i-x_j\rVert^2}{2\sigma^2}\Big),\qquad i\neq j,
$$

(set to zero beyond $$5\sigma$$, and with no self-loops), and let the walker hop from $$i$$ to $$j$$ with probability proportional to it:

$$
P_{ij}=\frac{k_{ij}}{d_i},\qquad d_i=\sum_j k_{ij}.
$$

That is the whole model, apart from housekeeping: the widget drops duplicate points, points with no neighbour within $$3\sigma$$, and pieces of fewer than five points, and it computes heat and spectra on one connected piece at a time. $$\sigma$$ is the walker's typical step length in each direction, which is the sense in which it has bad eyesight: on a well-sampled, nearly flat patch most steps are shorter than $$2\sigma$$, and steps beyond $$5\sigma$$ are impossible.

Put all the probability on one point and push it forward, $$u_\tau=e_i^\top P^\tau$$. The colour in the frame is $$u_\tau$$ divided by the walk's equilibrium distribution, on a log scale. On the default spiral the heat crawls along the arm and leaves the neighbouring arm, about 0.38 away, untouched: over ten random spirals at $$\sigma=0.05$$, the probability that ends up far along the spiral (more than 120 points away in order along the arm) after 20 steps is zero to three decimals. Raise $$\sigma$$ to $$0.15$$ and 6–15% ends up that far within the same 20 steps. Part of that travelled along the arm with the longer steps, so read it as evidence of short circuits onto the next arm, not as their probability; the colours show the jumps directly. Shrink $$\sigma$$ instead and the cloud falls apart into pieces the walk cannot cross. At a fixed number of points there is no "true" $$\sigma$$ to converge to by shrinking it; there is a window where the walk sees the shape and not the gaps.

Why does a walk on points know about a shape? Take a smooth function $$f$$ and a patch of shape that is close to flat at scale $$\sigma$$ and evenly sampled. A step $$\delta$$ has mean zero and covariance $$\sigma^2 I$$ along the shape (strictly, $$c_d\,\sigma^2 I$$ with $$c_2\approx0.99995$$, because of the $$5\sigma$$ cutoff; the continuum formulas in this post all neglect that correction), so Taylor expansion gives

$$
\sum_j P_{ij}\,(f_j-f_i)\;\approx\;\tfrac12\sigma^2\,\nabla^2 f(x_i).
$$

So the generator

$$
L=\frac{2}{\sigma^2}\,(P-I)
$$

tends to the Laplacian *of the shape*, and $$P^\tau\approx e^{tL}$$ with $$t=\tau\sigma^2/2$$ is a discrete heat flow on it, at least for the slowly varying, low-frequency part of the heat. Two honest qualifications. This is a limit (many points, small $$\sigma$$), and the Gaussian is the heat kernel of flat space, not of the spiral; the spiral's own heat kernel only emerges from many steps. And the expansion assumed even sampling. The default spiral is uniform in angle, which makes it about three times denser near the centre, and §3 shows that uneven density adds a drift of the *same* order. The qualitative picture, heat running along the arm, survives.

Watch the chip labelled "one-step spread". It is the mean squared length of a single step, divided by $$\sigma^2$$:

$$
\frac{1}{\sigma^2}\sum_j P_{ij}\,\lVert x_j-x_i\rVert^2 .
$$

On a curve it averages about 1 and on a filled region about 2, though it is noisy point by point. That number comes back in §5.

## 2. The shape's own Fourier basis

<iframe class="dg-frame" src="{{ '/assets/widgets/diffusion-geometry.html' | relative_url }}?stage=harmonics"
        style="width:100%; height:1580px; border:0; border-radius:12px; background:#000;"
        loading="lazy" title="Diffusion geometry 2: eigenfunctions and diffusion maps"></iframe>

The smooth, slowly varying patterns of the walk are the eigenvectors of $$P$$ whose eigenvalues sit just below 1. Because $$P=D^{-1}K$$ with $$K$$ symmetric, $$P$$ is similar to the symmetric matrix $$S=D^{-1/2}KD^{-1/2}$$. So its eigenvalues are real, $$1=\lambda_0\ge\lambda_1\ge\dots$$, and its right eigenvectors are $$\psi_l=D^{-1/2}v_l$$, where the $$v_l$$ are eigenvectors of $$S$$. Each eigenvalue gives a generator eigenvalue

$$
\mu_l=\frac{2}{\sigma^2}(\lambda_l-1)\le 0,
$$

and the bars in the frame are the frequencies $$\sqrt{-\mu_l}$$.

On a circle of radius $$R$$ the Laplacian's eigenfunctions are $$\cos k\theta$$ and $$\sin k\theta$$, in pairs, with $$-\mu R^2=k^2=1,1,4,4,9,9,\dots$$; the frequencies form a staircase. The frame's circle has 300 random points with $$R=0.7$$ and $$\sigma=0.1$$. Over ten random draws the first pair came out at $$-\mu R^2$$ between 0.82 and 1.07, and the second pair between 3.1 and 4.3: right on average, with visible sampling noise. On a filled square the dashed ticks are the square roots of the exact Neumann eigenvalues (the same units as the bars), and here the estimates came out low (the first eigenvalue at 84–92% of the exact value over ten draws). Most of that is the boundary. [Coifman and Lafon](https://doi.org/10.1016/j.acha.2006.04.006) show that the limit operator has Neumann (zero normal derivative) boundary conditions, but near an edge a finite $$\sigma$$ is not small compared with the distance to the edge. A little is the finite $$\sigma$$ itself: even with no boundary, a Gaussian step turns a Laplacian eigenvalue $$\nu$$ into $$2\big(1-e^{-\sigma^2\nu/2}\big)/\sigma^2<\nu$$, about 1% low here.

The **diffusion map** uses the first few eigenvectors as coordinates, damped by how fast they decay:

$$
\Psi_\tau(x_i)=\big(\lambda_1^\tau\psi_1(i),\;\lambda_2^\tau\psi_2(i),\;\dots\big).
$$

Euclidean distance in the full set of these coordinates is the **diffusion distance** (the frame's 2D picture keeps only two of them), which compares where walkers started at $$i$$ and $$j$$ have got to after $$\tau$$ steps:

$$
D_\tau(i,j)^2=\sum_m\frac{\big(P^\tau_{im}-P^\tau_{jm}\big)^2}{\pi_m}=\sum_{l\ge1}\lambda_l^{2\tau}\big(\psi_l(i)-\psi_l(j)\big)^2 ,
$$

with $$\pi$$ the stationary distribution and the $$\psi_l$$ normalised in $$L^2(\pi)$$. Tap two points and the frame shows both sides: the 11-mode sum immediately, and the exact left-hand side once two full heat rows have been computed. At small $$\tau$$ they can differ, because 11 modes are not enough.

Pick "spiral". Its first eigenvector $$\psi_1$$ tracks position along the arm: sorting the points by $$\psi_1$$ recovers their order along the spiral up to local jitter (rank correlation with arclength above 0.99 at $$\sigma=0.05$$ on all ten test spirals, though 47–68 of the 399 neighbouring pairs come out swapped). The 2D map $$(\psi_1,\psi_2)$$ is a parabola rather than a straight segment, because $$\psi_2$$ is the second harmonic of the same direction. The "long thin strip" preset makes that failure mode plain: for a $$1.6\times0.3$$ rectangle the second Neumann eigenvalue, $$(2\pi/1.6)^2\approx15.4$$, is far below the first one across the strip, $$(\pi/0.3)^2\approx110$$, so the first two coordinates of the diffusion map spend themselves on the long direction. Raise $$\sigma$$ on the spiral to $$0.15$$ and the short circuits of §1 destroy the unrolling (rank correlation below 0.6 on all ten).

Eigenvalues just below 1 are slow processes. On the dumbbell (two discs joined by a thin bridge) $$\psi_1$$ is roughly constant with opposite signs on the two lobes, and the inverse gap $$1/(1-\lambda_1)$$ came out at 251–267 steps over ten draws. That is the relaxation scale of the slowest positive mode, not a mixing time. (Eigenvalues near $$-1$$ also decay slowly, as an oscillation; the frame flags the extreme case, a walk that alternates forever.) The post [Coarse-Graining the Tangent Kernel]({{ site.baseurl }}/Coarse-Graining-the-Tangent-Kernel/) uses the same construction to find metastable groups.

There is also an optional "sound" toggle that plays the first six frequencies as a chord. It is a nod to Kac's [Can one hear the shape of a drum?](https://en.wikipedia.org/wiki/Hearing_the_shape_of_a_drum), and the honest answer is no: different shapes can share a spectrum. It is still fun to hear a circle and a dumbbell.

## 3. Density is not geometry

<iframe class="dg-frame" src="{{ '/assets/widgets/diffusion-geometry.html' | relative_url }}?stage=density"
        style="width:100%; height:1560px; border:0; border-radius:12px; background:#000;"
        loading="lazy" title="Diffusion geometry 3: density and alpha normalisation"></iframe>

The plain walk has a bias: where points are dense it has more places to step, so it lingers there and drifts towards crowds. [Coifman and Lafon](https://doi.org/10.1016/j.acha.2006.04.006) fix this with one extra normalisation. First estimate the local density by $$q_i=\sum_j k_{ij}$$, then divide it out with an exponent $$\alpha$$ before forming the walk:

$$
k^{(\alpha)}_{ij}=\frac{k_{ij}}{q_i^{\alpha}\,q_j^{\alpha}},\qquad P^{(\alpha)}_{ij}=\frac{k^{(\alpha)}_{ij}}{\sum_m k^{(\alpha)}_{im}} .
$$

Their Theorem 2 gives the limit operator. Written in this post's sign convention, where $$L$$ tends to $$+\nabla^2$$, and with $$q$$ the sampling density on the shape, it is

$$
L_\alpha f\;\longrightarrow\;\nabla^2 f+2(1-\alpha)\,\nabla\log q\cdot\nabla f .
$$

The three named cases are theirs:

| $$\alpha$$ | limit of the walk | stationary mass per unit length |
|---|---|---|
| 0 | normalised graph Laplacian: diffusion plus drift towards dense regions | $$\propto q^2$$ |
| ½ | Fokker–Planck diffusion with potential $$-\log q$$ | $$\propto q$$ |
| 1 | Laplace–Beltrami operator: pure geometry, density removed | uniform |

The last column is a short calculation, not from the paper. To leading order each point's stationary probability scales like $$q^{1-2\alpha}$$, and there are $$q$$ points per unit length. That is what the dot sizes show: dense points get big dots at $$\alpha=0$$ and small ones at $$\alpha=1$$.

The frame is a two-dimensional version of the experiment in Coifman and Lafon's Figure 4. The circle is sampled with density proportional to $$1+0.6\cos\theta$$, and the second panel plots $$(\psi_1,\psi_2)$$ coloured by the true angle. At $$\alpha=0$$ it is a lopsided teardrop. At $$\alpha=1$$ it is a round ring: over ten random draws the coefficient of variation of the ring's radius dropped from 0.51–0.75 to 0.012–0.050. This is also why the previous frame runs with $$\alpha=1$$ by default. Even a uniform random sample is lumpy at the scale of $$\sigma$$, and at $$\alpha=0$$ the first circle frequencies on those same ten draws scattered over $$-\mu R^2\in[0.46,1.22]$$ instead of sitting near 1.

Setting $$\alpha=1$$ fixes *bias*, not *missing data*. Push the clumpiness to 0.85 and the sparse side runs short of neighbours (watch the "fewest neighbours" chip); no normalisation can recover geometry from points that are not there.

## 4. Carré du champ: what one step does to a function

<iframe class="dg-frame" src="{{ '/assets/widgets/diffusion-geometry.html' | relative_url }}?stage=gamma"
        style="width:100%; height:1500px; border:0; border-radius:12px; background:#000;"
        loading="lazy" title="Diffusion geometry 4: carré du champ"></iframe>

Here is the formula the rest of the post runs on. For a function $$f$$ on the points, ask how much it changes over one step of the walk, square it, and average:

$$
\Gamma(f,f)(x_i)=\frac{1}{\sigma^2}\sum_j P_{ij}\,\big(f_j-f_i\big)^2 .
$$

The frame's strip plot shows exactly this: each dot is a neighbour $$j$$ at horizontal position $$f_j-f_i$$, sized by $$P_{ij}$$. In the limit, a step of covariance $$\sigma^2 I$$ along the shape gives

$$
\Gamma(f,f)\;\to\;\lvert\nabla f\rvert^2 ,
$$

the squared gradient of $$f$$ *along the shape*. The walk, which only knows which points are near which, has learned to differentiate.

Polarise to get $$\Gamma(f,h)=\frac{1}{\sigma^2}\sum_jP_{ij}(f_j-f_i)(h_j-h_i)$$ and expand the product. Because the rows of $$P$$ sum to 1,

$$
\sum_jP_{ij}(f_j-f_i)(h_j-h_i)=(P(fh))_i-f_i(Ph)_i-h_i(Pf)_i+f_ih_i ,
$$

and replacing $$P$$ by $$I+\tfrac{\sigma^2}{2}L$$ gives

$$
\boxed{\;\Gamma(f,h)=\tfrac12\big(L(fh)-f\,Lh-h\,Lf\big).\;}
$$

On the point cloud this is an exact identity, not an approximation; the frame's "formula" switch computes both sides, and they agree to about $$10^{-13}$$. The right-hand side is the textbook definition of the carré du champ ("square of the field") of a Markov generator. [Bakry, Gentil and Ledoux](https://doi.org/10.1007/978-3-319-00227-9) use the same generator convention as this post. [Jones](https://arxiv.org/abs/2405.10858) writes it with the positive Laplacian $$\Delta=-L$$, as $$\Gamma(f,h)=\tfrac12\big(f\Delta h+h\Delta f-\Delta(fh)\big)$$: same object, opposite sign convention for the operator. In the limit $$\Gamma(f,h)\to\langle\nabla f,\nabla h\rangle$$, the Riemannian metric applied to two gradients.

The gradient arrows in the frame are $$\big(\Gamma(f,x),\Gamma(f,y)\big)=\big(\langle\nabla f,\nabla x\rangle,\langle\nabla f,\nabla y\rangle\big)$$, the gradient of $$f$$ along the shape written in screen coordinates. On a curve they lie approximately along it; the finite $$\Gamma$$ uses straight-line distances between points, not distances measured along the shape.

One more property. In the limit, the density drift of §3 drops out of $$\Gamma$$ entirely. A drift is a first-derivative term, and $$\tfrac12\big(L(fh)-fLh-hLf\big)$$ cancels first-derivative terms by the product rule (this is Remark 3.3 of [Jones (2024b)](https://arxiv.org/abs/2411.04100)). On a finite cloud the cancellation is only approximate. On the lumpy circle of §3, switching $$\alpha$$ from 0 to 1 moved the map of $$\Gamma(x,x)$$ by 4–12% (relative RMS, ten draws) and the average of $$\Gamma(x,x)+\Gamma(y,y)$$ by less than 0.008, while $$Lx$$ moved by order one. Nearly density-blind, then, and the frame shows both numbers.

So the slogan, with its qualifier: **in the limit, the walk knows the metric.**

## 5. Feed it the coordinates

<iframe class="dg-frame" src="{{ '/assets/widgets/diffusion-geometry.html' | relative_url }}?stage=dimension"
        style="width:100%; height:1380px; border:0; border-radius:12px; background:#000;"
        loading="lazy" title="Diffusion geometry 5: tangent spaces and dimension"></iframe>

Now apply $$\Gamma$$ to the coordinate functions themselves. The gradient along the shape of the coordinate $$x_a$$ is the tangential part of the $$a$$-th axis, so

$$
G_{ab}=\Gamma(x_a,x_b)\;\to\;\langle\nabla x_a,\nabla x_b\rangle=(\Pi_T)_{ab},
$$

the orthogonal projector onto the tangent space. On a curve, $$G$$ has eigenvalues $$(1,0)$$, with the eigenvector for 1 pointing along the curve. On a filled region it has $$(1,1)$$. Its trace is the dimension, and for the same walk $$P$$ the trace is also exactly the one-step spread from §1 (frame 1 uses $$\alpha=0$$ and this frame $$\alpha=1$$, so their numbers for the same point can differ):

$$
\mathrm{tr}\,G(x_i)=\frac{1}{\sigma^2}\sum_jP_{ij}\,\lVert x_j-x_i\rVert^2 .
$$

[Jones (2024b)](https://arxiv.org/abs/2411.04100) turns this into a dimension estimate without a threshold: with eigenvalues $$\lambda_1\ge\lambda_2$$ of $$G$$, take whichever of the gaps $$1-\lambda_1$$, $$\lambda_1-\lambda_2$$ and $$\lambda_2$$ is largest, and read off 0, 1 or 2. The frame colours points by that answer and draws the estimated tangent lines.

On the default stick figure the head reads 2 and the limbs read 1. Pick "thick noisy line" (a line blurred by noise of standard deviation 0.04) and drag $$\sigma$$ upwards. At $$\sigma=0.03$$, 92–94% of the points are shown as 2-dimensional: at that scale the line is a ribbon. At $$\sigma=0.2$$, more than 99% read 1. Push $$\sigma$$ down to $$0.01$$ and the median point has only about three effective neighbours; the frame draws such points as hollow "unresolved" rings rather than calling them 0-dimensional. **Dimension is a property of the data at a scale**, not of the data alone.

On these presets junctions read 2 as well: at the shoulders of the stick figure, or the middle of the "cross" preset, the walk spreads in two directions. That is a dimension *anomaly* marking a singular point, not a little patch of plane. [Jones (2024)](https://arxiv.org/abs/2405.10858) reports that diffusion geometry can detect singularities in manifold-like data.

One honest line. The tangent spaces and dimensions here use the coordinates, which is to say the embedding in the screen. What is intrinsic is $$\Gamma$$ itself.

## 6. Bending: the Laplacian of the coordinates

<iframe class="dg-frame" src="{{ '/assets/widgets/diffusion-geometry.html' | relative_url }}?stage=curvature"
        style="width:100%; height:1500px; border:0; border-radius:12px; background:#000;"
        loading="lazy" title="Diffusion geometry 6: curvature"></iframe>

Apply $$L$$, rather than $$\Gamma$$, to the coordinates. On a curve parametrised by arclength $$s$$, the Laplacian along the curve is the second derivative, so

$$
\nabla^2 x=\frac{d^2x}{ds^2}=\kappa\,n ,
$$

the curvature vector: it points to the centre of the best-fitting circle and has length $$1/\text{radius}$$. On a $$d$$-dimensional surface the same computation gives the trace of the second fundamental form, the sum of the principal curvatures times the normal. And $$(Lx)_i$$ is just $$2/\sigma^2$$ times the walker's mean step from $$x_i$$.

The raw $$Lx$$ carries more than curvature. On a filled square, switch the frame to "raw $$L x$$": points near the edges sprout large inward arrows, because there the walker can only step inwards. For points within 0.05 of an edge, the median of $$\sigma\lVert Lx\rVert$$ was 1.07–1.23 over ten draws, so a typical edge arrow has length about $$1/\sigma$$, with individual values from about $$0.3/\sigma$$ to $$3.3/\sigma$$. With $$\alpha<1$$ there is also the density drift of §3, and with random sampling there is a sideways noise term from the gaps between points.

So the frame keeps only the part of $$Lx$$ along the estimated *normal* direction, the eigenvector of $$G=\Gamma(x,x)$$ with the small eigenvalue:

$$
\vec\kappa_i=\big(\hat n_i\cdot(Lx)_i\big)\,\hat n_i ,
$$

and only at points that read 1-dimensional, have second eigenvalue of $$G$$ below 0.25, and have at least 8 effective neighbours. On the filled presets nothing is drawn: there is no normal direction in the interior, and the gate rejected the edge points in every test draw (an observation on these presets, not a guarantee). This estimator, gate included, is this widget's own simple choice, not a method from the papers. The obvious alternative, $$(I-G)\,Lx$$, leaks tangential noise, because the estimated $$G$$ is not exactly a projector.

Hover along the ellipse (semi-axes 0.8 and 0.4, true curvature from 0.63 to 5). The orange osculating circle is the estimate and the dashed one is exact. Over ten draws the 90th-percentile error in direction was 1.1–1.4°, the correlation between estimated and exact curvature 0.97–0.99, and the median ratio 1.01–1.04. On the sine wave the tightest bends came out too gently curved here, because their radius is only a little larger than $$\sigma$$; the scatter panel shows where.

## 7. Bonus: a torus from Γ alone

<iframe class="dg-frame" src="{{ '/assets/widgets/diffusion-geometry.html' | relative_url }}?stage=torus"
        style="width:100%; height:1080px; border:0; border-radius:12px; background:#000;"
        loading="lazy" title="Diffusion geometry 7: curvature of a torus"></iframe>

The curvature of a plane curve is about the embedding; a 1-dimensional creature living on the curve could not detect it. The curvature of a surface can be detected from inside. [Jones (2024b)](https://arxiv.org/abs/2411.04100) gets at it with $$\Gamma$$ as the only differential operator; the embedding coordinates are still used, as the functions $$\Gamma$$ acts on. A Hessian is built from $$\Gamma$$ of $$\Gamma$$,

$$
H(f)(\nabla h_1,\nabla h_2)=\tfrac12\Big(\Gamma\big(h_1,\Gamma(h_2,f)\big)+\Gamma\big(h_2,\Gamma(h_1,f)\big)-\Gamma\big(f,\Gamma(h_1,h_2)\big)\Big),
$$

and applying it to the coordinate functions gives the second fundamental form. The Gauss equation then turns that into the scalar curvature $$S$$, which on a surface is twice the Gaussian curvature. The frame uses an ambient-coordinate variant of Jones's estimator: he contracts over estimated tangent and normal bases, the widget over all three screen coordinates; the two agree in the smooth limit but differ on a finite cloud. For a torus with radii $$R=0.6$$ and $$r=0.25$$, the exact value is $$S=2\cos\phi/\big(r(R+r\cos\phi)\big)$$: positive on the outside, negative in the hole.

The frame does this on 1200 random points. The sign pattern is right; over four draws the correlation with the exact value was 0.94–0.95. The magnitudes are not. On the band of points with $$\cos\phi>0.9$$ (the outer rim) the median estimate was 6.4–7.1 where the exact median is about 9.25, and on the band with $$\cos\phi<-0.9$$ (the inner rim) it was −12 to −14 where the exact median is −21.6 to −21.9. The coordinate Hessians are estimated with nested $$\Gamma$$ at a finite bandwidth, and here $$\sigma=0.09$$ is not small compared with $$r=0.25$$. Treat the pattern as the result and the numbers as a warning.

## 8. What "diffusion geometry" adds

Everything above used one fixed-bandwidth Gaussian kernel with Coifman–Lafon's $$\alpha$$-normalisation and the one-step formula for $$\Gamma$$. That is a deliberate simplification of Jones's estimators. [Jones and Lanners (2026)](https://arxiv.org/abs/2602.06006) use a variable bandwidth (nearest-neighbour distances give a pilot bandwidth for a density estimate, and a negative power of that estimate sets the final bandwidth) and sparse $$k$$-nearest-neighbour kernels. Their implementation prefers a mean-centred variant of the one-step formula, and it works in a compressed basis of Laplacian eigenfunctions. The frames here show the ideas, not a replication of their pipeline; their code is the [DiffusionGeometry](https://github.com/Iolo-Jones/DiffusionGeometry) package.

The idea Jones builds on, from Bakry and Émery, is that a **diffusion Markov triple** (a space, a measure, and a carré du champ $$\Gamma$$ obeying the chain rule $$\Gamma(\phi(f),h)=\phi'(f)\,\Gamma(f,h)$$) is enough to *define* Riemannian geometry. That means vector fields, differential forms with inner product $$\langle f\,dh,\,f'\,dh'\rangle=\int ff'\,\Gamma(h,h')\,d\mu$$, the exterior derivative, Hessians and Hodge Laplacians, and the calculus makes sense on spaces that need not be manifolds. On a closed Riemannian manifold the kernels of the Hodge Laplacians count holes (Hodge's theorem); whether that persists in general, Jones leaves open. A finite point cloud's $$\Gamma$$, the jump-process version used here, has the product-rule identity of §4 but satisfies the chain rule only in the limit; the papers build statistical estimators of the diffusion objects. [Jones (2024)](https://arxiv.org/abs/2405.10858) reports that the resulting topological and geometric features are more robust to noise than persistent homology and local PCA, and reports an application to tumour histology. Nothing here checks those claims; the widget demonstrates the calculus, not the benchmarks.

Curvature has a second, purely diffusive face. The iterated carré du champ $$\Gamma_2(f,f)=\tfrac12\big(L\,\Gamma(f,f)-2\,\Gamma(f,Lf)\big)$$ of the Laplace–Beltrami operator (the $$\alpha=1$$ limit) satisfies Bochner's formula

$$
\Gamma_2(f,f)=\lVert\mathrm{Hess}\,f\rVert^2+\mathrm{Ric}(\nabla f,\nabla f),
$$

so lower bounds on Ricci curvature become inequalities between $$\Gamma_2$$ and $$\Gamma$$, which make sense for any diffusion. Unlike $$\Gamma$$, $$\Gamma_2$$ does see a drift. For the $$\alpha<1$$ limit of §3, $$L=\nabla^2+2(1-\alpha)\nabla\log q\cdot\nabla$$, the Ricci term becomes $$\mathrm{Ric}-2(1-\alpha)\,\mathrm{Hess}\log q$$ (the Bakry–Émery Ricci tensor), and on the finite cloud none of this holds exactly. This curvature-from-diffusion viewpoint is the subject of [Bakry, Gentil and Ledoux](https://doi.org/10.1007/978-3-319-00227-9). The widget does not estimate $$\Gamma_2$$.

## 9. Ways this widget can fool you

- **Smooth pictures are not convergence.** On a 300-point circle the pointwise error of $$\Gamma(x,x)$$ against the exact $$\sin^2\theta$$ is around 0.07 RMS, with single points off by much more. Hollow points (fewer than 5 effective neighbours) and the neighbour-count chip are there to keep you honest.
- **Exact, limit or average?** The product-rule identity and "trace = one-step spread" (for the same $$P$$) are exact. "$$\Gamma\to\lvert\nabla f\rvert^2$$", "$$G\to$$ tangent projector" and "$$L\to$$ Laplacian" are limits. "Trace ≈ 2 on blobs" and "density-blind" hold on average or approximately.
- **Dimension depends on $$\sigma$$**, and "unresolved" is not "0-dimensional".
- **Boundaries** bias everything nearby: on these presets the eigenvalues came out low, the trace dips, and raw $$Lx$$ spikes.
- **$$\alpha=1$$ removes density bias, not undersampling.**
- **Diffusion maps preserve diffusion distance, not arclength**, and the two-coordinate picture only approximates even that. Watch the thin strip and the spiral's parabola.
- **Degenerate eigenvectors are not unique.** On a circle, which rotation of the cos/sin pair you see is arbitrary; the frame rotates it for continuity and says so.
- **Second-order quantities came out too small here**: both the tight bends of the sine and the torus curvature.
- **The quoted numbers use the full presets.** On touch screens the widget caps clouds at 400 points, so expect noisier values there.

## 10. Things to try

- In frame 1, release walkers and compare their spread with the exact curve in the side panel; then find the $$\sigma$$ where the spiral short-circuits.
- In frame 2, draw your own closed loop with the pen and check whether its frequencies form the circle's staircase.
- In frame 3, set $$\alpha=\tfrac12$$ and see which half of the lesson it gets.
- In frame 4, paint a hot spot with "paint f", then look at $$\Gamma(f,f)$$: it is large on the rim of the spot, not at its centre.
- In frame 5, type your name and find the $$\sigma$$ where its strokes turn from ribbons into curves.
- In frame 6, draw a freehand curve with the pen and hover along it.
- Open the frame's self-test, [`diffusion-geometry.html?selftest=1`]({{ '/assets/widgets/diffusion-geometry.html' | relative_url }}?selftest=1), which checks the JavaScript against the numpy reference and re-runs the main demonstrations over ten random seeds.

<script>
window.addEventListener('message', function (e) {
  if (!e.data || e.data.type !== 'dg-widget-height' || !Number.isFinite(e.data.height)) return;
  document.querySelectorAll('iframe.dg-frame').forEach(function (f) {
    if (f.contentWindow === e.source) f.style.height = Math.max(480, e.data.height + 4) + 'px';
  });
});
</script>

---

*Widget and walkthrough written with Claude.  Source: [`diffusion-geometry.html`]({{ '/assets/widgets/diffusion-geometry.html' | relative_url }}); numerical reference: [`reference.py`]({{ '/assets/widgets/diffusion-geometry-src/reference.py' | relative_url }}).*
