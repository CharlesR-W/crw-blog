/* Graph-geometry UI kit: DOM helpers, canvases, controls, colour, a 3D orbit view, a matrix heat map,
   the recurring "map" diagram, and the stage framework.  Every stage file calls GGUI.register({...}). */
const GGUI = (() => {
  'use strict';

  // ------------------------------------------------------------------ colour
  // One colour per kind of object, the same on the whole page (and in the map diagram):
  //   points / embedding = blue, distances / metric = green, kernel / graph / noise / walk = orange, Gram = purple,
  //   deterministic drift = paper white.  Red is reserved for "impossible / broken" (e.g. negative eigenvalues).
  const COL = {
    bg: '#080b10', canvas: '#0b0f15', panel: '#10151d', ink: '#f4f1e8', muted: '#9da8b8', faint: '#697487',
    line: 'rgba(255,255,255,.12)', lineStrong: 'rgba(255,255,255,.22)',
    points: '#56b4e9', dist: '#009e73', kernel: '#e69f00', gram: '#cc79a7', drift: '#e7e1d3',
    neg: '#d8c64a', bad: '#ff6b5b', ok: '#4fd1a5', vermillion: '#d55e00',
  };
  const hexRgb = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
  const rgba = (h, a) => { const c = hexRgb(h); return 'rgba(' + c[0] + ',' + c[1] + ',' + c[2] + ',' + a + ')'; };
  const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
  const css = (c) => 'rgb(' + Math.round(c[0]) + ',' + Math.round(c[1]) + ',' + Math.round(c[2]) + ')';
  const BASE = hexRgb('#0d1219'), WHITE = [255, 255, 255];
  // Sequential ramp for a magnitude t in [0,1]: canvas-dark -> the hue -> a little towards white.  Returns [r,g,b].
  function seqRgb(hue, t) {
    t = Math.max(0, Math.min(1, t)); const h = hexRgb(COL[hue] || hue);
    return t < 0.8 ? mix(BASE, h, t / 0.8) : mix(h, WHITE, (t - 0.8) / 0.2 * 0.45);
  }
  const seq = (hue, t) => css(seqRgb(hue, t));
  // Diverging ramp for a signed t in [-1,1]: negative hue <- dark neutral -> positive hue.
  function divRgb(t, posHue, negHue) {
    t = Math.max(-1, Math.min(1, t));
    return t >= 0 ? seqRgb(posHue || 'gram', t) : seqRgb(negHue || 'neg', -t);
  }
  const div = (t, posHue, negHue) => css(divRgb(t, posHue, negHue));

  // ------------------------------------------------------------------ DOM
  function el(tag, props, ...kids) {
    const e = document.createElement(tag);
    if (props) for (const k in props) {
      const v = props[k];
      if (k === 'class') e.className = v; else if (k === 'html') e.innerHTML = v; else if (k === 'text') e.textContent = v;
      else if (k === 'style' && typeof v === 'object') Object.assign(e.style, v);
      else if (k.startsWith('on') && typeof v === 'function') e.addEventListener(k.slice(2), v);
      else if (v !== false && v !== null && v !== undefined) e.setAttribute(k, v);
    }
    for (const kid of kids.flat()) if (kid !== null && kid !== undefined && kid !== false) e.append(kid.nodeType ? kid : document.createTextNode(String(kid)));
    return e;
  }
  const fmt = (v, d) => { if (!isFinite(v)) return '–'; const a = Math.abs(v); d = d === undefined ? 2 : d; if (a !== 0 && (a < Math.pow(10, -d) / 2 || a >= 1e5)) return v.toExponential(1); return v.toFixed(d); };
  const TOUCH = (typeof matchMedia !== 'undefined') && matchMedia('(pointer: coarse)').matches;
  const REDUCED = (typeof matchMedia !== 'undefined') && matchMedia('(prefers-reduced-motion: reduce)').matches;

  // ------------------------------------------------------------------ canvases
  // makeCanvas(parent, { aspect (w/h, default 1) | height (px), drag (bool: claims touch gestures), cls })
  // -> c with: c.cv, c.ctx, c.w, c.h (CSS px), c.draw(fn) to set the painter fn(ctx, w, h), c.redraw() (coalesced),
  //    c.pointer({ down, move, up, hover, leave, wheel }) with handlers called as (p, ev), p = {x, y} in CSS px.
  function makeCanvas(parent, opts) {
    opts = opts || {};
    const cv = el('canvas', { class: 'gg-canvas ' + (opts.cls || ''), tabindex: opts.focusable ? 0 : null });
    if (opts.height) cv.style.height = opts.height + 'px'; else cv.style.aspectRatio = String(opts.aspect || 1);
    if (opts.drag) cv.style.touchAction = 'none';
    parent.append(cv);
    const c = { cv, ctx: cv.getContext('2d'), w: 0, h: 0 };
    let painter = null, queued = false;
    const paint = () => {
      queued = false; if (!painter || !c.w) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      c.ctx.setTransform(dpr, 0, 0, dpr, 0, 0); c.ctx.clearRect(0, 0, c.w, c.h);
      painter(c.ctx, c.w, c.h);
    };
    c.redraw = () => { if (!queued) { queued = true; requestAnimationFrame(paint); } };
    c.paintNow = paint;
    c.draw = (fn) => { painter = fn; c.redraw(); return c; };
    const size = () => {
      const r = cv.getBoundingClientRect(), dpr = Math.min(window.devicePixelRatio || 1, 2);
      if (!r.width) return;
      c.w = r.width; c.h = r.height; cv.width = Math.round(r.width * dpr); cv.height = Math.round(r.height * dpr);
      if (c.onResize) c.onResize(c.w, c.h);
      paint();
    };
    new ResizeObserver(size).observe(cv);
    c.pointer = (h) => {
      const pos = (ev) => { const r = cv.getBoundingClientRect(); return { x: ev.clientX - r.left, y: ev.clientY - r.top }; };
      let active = false;
      cv.addEventListener('pointerdown', (ev) => { active = true; try { cv.setPointerCapture(ev.pointerId); } catch (_) { } if (h.down) h.down(pos(ev), ev); });
      cv.addEventListener('pointermove', (ev) => { if (active) { if (h.move) h.move(pos(ev), ev); } else if (h.hover) h.hover(pos(ev), ev); });
      const end = (ev) => { if (!active) return; active = false; if (h.up) h.up(pos(ev), ev); };
      cv.addEventListener('pointerup', end); cv.addEventListener('pointercancel', end);
      cv.addEventListener('pointerleave', (ev) => { if (!active && h.leave) h.leave(pos(ev), ev); });
      if (h.wheel) cv.addEventListener('wheel', (ev) => { h.wheel(pos(ev), ev); }, { passive: false });
      return c;
    };
    return c;
  }

  // Animation loop that sleeps while the frame is off screen or the tab is hidden. fn(dt seconds, t seconds).
  let onScreen = true;
  if (typeof IntersectionObserver !== 'undefined') {
    document.addEventListener('DOMContentLoaded', () => { new IntersectionObserver((es) => { onScreen = es[es.length - 1].isIntersecting; }).observe(document.body); });
  }
  function loop(fn) {
    let last = 0, run = true, t = 0, pending = 0; // pending: a tick is already queued (stop then start within one frame must not queue a second)
    const tick = (now) => {
      pending = 0; if (!run) return;
      pending = requestAnimationFrame(tick);
      if (!onScreen || document.hidden) { last = 0; return; }
      const dt = last ? Math.min(0.05, (now - last) / 1000) : 0.016; last = now; t += dt;
      fn(dt, t);
    };
    pending = requestAnimationFrame(tick);
    return { stop() { run = false; }, start() { if (!run) { run = true; last = 0; if (!pending) pending = requestAnimationFrame(tick); } } };
  }

  // ------------------------------------------------------------------ drawing helpers (canvas 2D)
  function arrow(ctx, x0, y0, x1, y1, head) {
    head = head || 6; const a = Math.atan2(y1 - y0, x1 - x0);
    ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x1 - head * Math.cos(a - 0.42), y1 - head * Math.sin(a - 0.42));
    ctx.lineTo(x1 - head * Math.cos(a + 0.42), y1 - head * Math.sin(a + 0.42)); ctx.closePath(); ctx.fill();
  }
  // Ellipse {v : v^T C^-1 v = k^2} for a symmetric positive 2x2 matrix C = [cxx, cxy, cyy], centred at (x, y), in pixels.
  function covEllipse(ctx, x, y, cxx, cxy, cyy, k) {
    const tr = cxx + cyy, det = cxx * cyy - cxy * cxy, disc = Math.sqrt(Math.max(0, tr * tr / 4 - det));
    const l1 = Math.max(tr / 2 + disc, 0), l2 = Math.max(tr / 2 - disc, 0);
    const ang = Math.abs(cxy) < 1e-14 && cxx >= cyy ? 0 : Math.atan2(l1 - cxx, cxy);
    ctx.beginPath(); ctx.ellipse(x, y, (k || 1) * Math.sqrt(l1), (k || 1) * Math.sqrt(l2), ang, 0, 2 * Math.PI);
  }
  function dot(ctx, x, y, r, fill, stroke) { ctx.beginPath(); ctx.arc(x, y, r, 0, 2 * Math.PI); if (fill) { ctx.fillStyle = fill; ctx.fill(); } if (stroke) { ctx.strokeStyle = stroke; ctx.stroke(); } }
  function label(ctx, text, x, y, opts) {
    opts = opts || {};
    ctx.font = (opts.weight || 500) + ' ' + (opts.size || 11.5) + 'px Inter, ui-sans-serif, system-ui, sans-serif';
    ctx.textAlign = opts.align || 'left'; ctx.textBaseline = opts.base || 'alphabetic';
    if (opts.halo !== false) { ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(8,11,16,.85)'; ctx.lineJoin = 'round'; ctx.strokeText(text, x, y); }
    ctx.fillStyle = opts.color || COL.muted; ctx.fillText(text, x, y);
  }

  // ------------------------------------------------------------------ controls
  // Each returns { el, value, set(v, silent) }.
  function slider(o) { // { label, min, max, step, value, fmt, oninput, width }
    const val = el('b'), inp = el('input', { type: 'range', min: o.min, max: o.max, step: o.step || 'any', value: o.value, 'aria-label': o.label });
    const show = () => { val.textContent = o.fmt ? o.fmt(+inp.value) : fmt(+inp.value); };
    const wrap = el('div', { class: 'ctl' + (o.wide ? ' wide' : '') }, el('label', null, el('span', { html: o.label }), val), inp);
    const api = { el: wrap, input: inp, get value() { return +inp.value; }, set(v, silent) { inp.value = v; show(); if (!silent && o.oninput) o.oninput(+inp.value); } };
    inp.addEventListener('input', () => { show(); if (o.oninput) o.oninput(+inp.value); });
    show(); return api;
  }
  function seg(o) { // { label, options: [[value, text, title?], ...], value, onchange }
    let cur = o.value; const btns = new Map();
    const row = el('div', { class: 'row', role: 'group', 'aria-label': o.label || '' });
    for (const [v, text, title] of o.options) {
      const b = el('button', { class: 'btn' + (v === cur ? ' on' : ''), type: 'button', title: title || null, 'aria-pressed': v === cur, html: text, onclick: () => api.set(v) });
      btns.set(v, b); row.append(b);
    }
    const wrap = el('div', { class: 'ctl' + (o.wide ? ' wide' : '') }, o.label ? el('label', null, el('span', { html: o.label })) : null, row);
    const api = { el: wrap, get value() { return cur; }, set(v, silent) { cur = v; btns.forEach((b, k) => { b.classList.toggle('on', k === v); b.setAttribute('aria-pressed', k === v); }); if (!silent && o.onchange) o.onchange(v); } };
    return api;
  }
  function toggle(o) { // { text, value, onchange, title }
    let cur = !!o.value;
    const b = el('button', { class: 'btn' + (cur ? ' on' : ''), type: 'button', title: o.title || null, 'aria-pressed': cur, html: o.text, onclick: () => api.set(!cur) });
    const api = { el: b, get value() { return cur; }, set(v, silent) { cur = !!v; b.classList.toggle('on', cur); b.setAttribute('aria-pressed', cur); if (!silent && o.onchange) o.onchange(cur); } };
    return api;
  }
  const button = (text, onclick, title) => el('button', { class: 'btn', type: 'button', title: title || null, html: text, onclick });
  function select(o) { // { label, options: [[value, text], ...], value, onchange }
    const s = el('select', { class: 'btn', 'aria-label': o.label || '' }, o.options.map(([v, t]) => el('option', { value: v, selected: v === o.value ? '' : null }, t)));
    s.addEventListener('change', () => o.onchange && o.onchange(s.value));
    return { el: o.inline ? s : el('div', { class: 'ctl' }, o.label ? el('label', null, el('span', { text: o.label })) : null, s), get value() { return s.value; }, set(v, silent) { s.value = v; if (!silent && o.onchange) o.onchange(v); } };
  }
  function chip(labelHtml, opts) { // -> { el, set(text) }; opts: { big, hue }
    opts = opts || {}; const b = el('b');
    const sw = opts.hue ? el('span', { class: 'sw', style: { background: COL[opts.hue] || opts.hue } }) : null;
    const e = el('span', { class: 'chip' + (opts.big ? ' big' : '') }, sw, el('span', { html: labelHtml }), ' ', b);
    return { el: e, set(t) { b.textContent = t; }, dim(on) { e.classList.toggle('dim', !!on); } };
  }
  // A titled panel holding one view. hue colours the title's swatch so the panel is tied to its object kind.
  function panel(title, opts) {
    opts = opts || {};
    const h = el('h3', null, opts.hue ? el('span', { class: 'sw', style: { background: COL[opts.hue] || opts.hue } }) : null, el('span', { html: title }));
    const body = el('div', { class: 'pbody' }), cap = el('div', { class: 'cap', html: opts.cap || '' });
    const e = el('div', { class: 'panel' + (opts.cls ? ' ' + opts.cls : '') }, h, body, cap);
    return { el: e, body, setTitle(t) { h.lastChild.innerHTML = t; }, setCap(t) { cap.innerHTML = t; } };
  }
  // Tooltip that follows the pointer inside a positioned host element.
  function tooltip(host) {
    host.style.position = 'relative';
    const t = el('div', { class: 'gg-tip' }); host.append(t);
    return {
      show(x, y, html) { t.innerHTML = html; t.style.display = 'block'; const w = t.offsetWidth, hw = host.clientWidth; t.style.left = Math.max(2, Math.min(hw - w - 2, x + 12)) + 'px'; t.style.top = Math.max(2, y - t.offsetHeight - 10) + 'px'; },
      hide() { t.style.display = 'none'; },
    };
  }

  // ------------------------------------------------------------------ matrix heat map
  // matrixView(parent, { n: () => n, value: (i,j) => v, colour: (v) => css, onHover: (i,j|null) => {}, onDown/onDrag/onUp: (i,j,ev,dy),
  //                      labels: (i) => text, gap: bool }) -> { c, redraw(), highlight({ cells:[[i,j]], rows:[i], cols:[j] }), cellAt(p) }
  function matrixView(parent, o) {
    const c = makeCanvas(parent, { aspect: 1, drag: !!o.onDrag, cls: 'gg-matrix' });
    let hl = { cells: [], rows: [], cols: [] }, hover = null;
    const geom = () => { const n = o.n(), pad = o.labels ? 16 : 2, s = (Math.min(c.w, c.h) - pad - 2) / n; return { n, pad, s }; };
    c.draw((ctx, w, h) => {
      const { n, pad, s } = geom(), gap = (o.gap !== false && s > 7) ? 1 : 0;
      for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { ctx.fillStyle = o.colour(o.value(i, j), i, j); ctx.fillRect(pad + j * s, pad + i * s, s - gap, s - gap); }
      if (o.labels && s > 9) for (let i = 0; i < n; i++) {
        label(ctx, o.labels(i), pad + i * s + s / 2, 11, { align: 'center', size: 9.5, color: COL.faint, halo: false });
        label(ctx, o.labels(i), 7, pad + i * s + s / 2 + 3, { align: 'center', size: 9.5, color: COL.faint, halo: false });
      }
      ctx.lineWidth = 1; ctx.strokeStyle = 'rgba(255,255,255,.35)';
      for (const i of hl.rows || []) ctx.strokeRect(pad + 0.5, pad + i * s + 0.5, n * s - 1, s - 1);
      for (const j of hl.cols || []) ctx.strokeRect(pad + j * s + 0.5, pad + 0.5, s - 1, n * s - 1);
      ctx.lineWidth = 2;
      for (const cell of hl.cells || []) { ctx.strokeStyle = cell[2] || '#fff'; ctx.strokeRect(pad + cell[1] * s + 1, pad + cell[0] * s + 1, s - 2 - gap, s - 2 - gap); }
      if (o.after) o.after(ctx, { n, pad, s });
    });
    const cellAt = (p) => { const { n, pad, s } = geom(); const j = Math.floor((p.x - pad) / s), i = Math.floor((p.y - pad) / s); return (i >= 0 && j >= 0 && i < n && j < n) ? [i, j] : null; };
    let dragCell = null, y0 = 0;
    c.pointer({
      hover: (p) => { const cell = cellAt(p); const key = cell ? cell[0] + ',' + cell[1] : null; if (key !== hover) { hover = key; if (o.onHover) o.onHover(cell ? cell[0] : null, cell ? cell[1] : null, p); } },
      leave: () => { hover = null; if (o.onHover) o.onHover(null, null); },
      down: (p, ev) => { dragCell = cellAt(p); y0 = p.y; if (dragCell && o.onDown) o.onDown(dragCell[0], dragCell[1], ev); if (dragCell && o.onHover) o.onHover(dragCell[0], dragCell[1], p); },
      move: (p, ev) => { if (dragCell && o.onDrag) o.onDrag(dragCell[0], dragCell[1], ev, y0 - p.y); },
      up: (p, ev) => { if (dragCell && o.onUp) o.onUp(dragCell[0], dragCell[1], ev); dragCell = null; },
    });
    return { c, redraw: c.redraw, cellAt, geom, highlight(h) { hl = h || { cells: [], rows: [], cols: [] }; c.redraw(); } };
  }

  // ------------------------------------------------------------------ 3D orbit view (orthographic)
  // v = view3d({ yaw, pitch, zoom }); v.fit(w, h, radius) sets the scale; v.project(x, y, z) -> [sx, sy, depth] (depth larger = nearer);
  // v.orbit(c, onChange) wires drag-to-rotate on a makeCanvas canvas; returns a detach flag object { enabled }.
  function view3d(o) {
    o = o || {};
    const v = { yaw: o.yaw === undefined ? 0.6 : o.yaw, pitch: o.pitch === undefined ? 0.45 : o.pitch, zoom: o.zoom || 1, cx: 0, cy: 0, s: 1, centre: [0, 0, 0] };
    v.fit = (w, h, radius) => { v.cx = w / 2; v.cy = h / 2; v.s = 0.46 * Math.min(w, h) / (radius || 1) * v.zoom; };
    v.project = (x, y, z) => {
      x -= v.centre[0]; y -= v.centre[1]; z -= v.centre[2];
      const cy = Math.cos(v.yaw), sy = Math.sin(v.yaw), cp = Math.cos(v.pitch), sp = Math.sin(v.pitch);
      const x1 = cy * x + sy * y, y1 = -sy * x + cy * y;          // yaw about the z axis (z is up)
      const y2 = cp * y1 + sp * z, z2 = -sp * y1 + cp * z;        // pitch: tilt the view down onto the xy plane
      return [v.cx + v.s * x1, v.cy - v.s * z2, -y2];             // screen x, screen y (up = +z), depth (larger = nearer)
    };
    v.orbit = (c, onChange) => {
      const st = { enabled: true }; let last = null;
      c.cv.style.touchAction = 'none'; c.cv.style.cursor = 'grab';
      c.cv.addEventListener('pointerdown', (ev) => { if (!st.enabled) return; last = [ev.clientX, ev.clientY]; try { c.cv.setPointerCapture(ev.pointerId); } catch (_) { } });
      c.cv.addEventListener('pointermove', (ev) => {
        if (!last || !st.enabled) return;
        v.yaw -= (ev.clientX - last[0]) * 0.01; v.pitch = Math.max(-1.55, Math.min(1.55, v.pitch + (ev.clientY - last[1]) * 0.01));
        last = [ev.clientX, ev.clientY]; if (onChange) onChange(); c.redraw();
      });
      const end = () => { last = null; }; c.cv.addEventListener('pointerup', end); c.cv.addEventListener('pointercancel', end);
      return st;
    };
    return v;
  }

  // ------------------------------------------------------------------ the map diagram
  // Five descriptions of one geometry and the arrows between them.  lit: array of arrow ids to light up; nodes at
  // either end of a lit arrow light up too.  Arrow ids:
  //   xd points->distances, dw distances->graph (kernel), wp graph->walk (normalise), pg walk->Gram (heat, Green),
  //   gx Gram->points (eigenvectors), dg distances<->Gram (double centring), pd walk->distances (log of heat, local covariance)
  const MAP_NODES = [
    { id: 'X', label: 'points', sub: 'embedding', hue: 'points' },
    { id: 'D', label: 'distances', sub: 'metric', hue: 'dist' },
    { id: 'W', label: 'graph', sub: 'kernel', hue: 'kernel' },
    { id: 'P', label: 'walk', sub: 'noise', hue: 'kernel' },
    { id: 'G', label: 'Gram', sub: 'inner products', hue: 'gram' },
  ];
  const MAP_ARROWS = [
    { id: 'xd', from: 0, to: 1, text: 'measure' },
    { id: 'dw', from: 1, to: 2, text: 'e<tspan baseline-shift="super" font-size="8">−d²/2ε</tspan>' },
    { id: 'wp', from: 2, to: 3, text: 'normalise' },
    { id: 'pg', from: 3, to: 4, text: 'heat, Green' },
    { id: 'dg', from: 1, to: 4, text: 'double-centre', arc: -1, both: true },
    { id: 'pd', from: 3, to: 1, text: 'one-step spread', arc: 1 },
    { id: 'gx', from: 4, to: 0, text: 'eigenvectors', arc: 1.75 },
  ];
  // Narrow-screen version of the map: the same five boxes round a loop, with the two shortcuts as chords.
  function mapDiagramTall(lit, litNode) {
    const W = 360, H = 268, bw = 96, bh = 36, C = [[180, 26], [304, 112], [272, 236], [88, 236], [56, 112]];
    const clip = (a, b) => { const dx = b[0] - a[0], dy = b[1] - a[1], t = Math.min(dx ? (bw / 2 + 4) / Math.abs(dx) : 1e9, dy ? (bh / 2 + 4) / Math.abs(dy) : 1e9); return [a[0] + dx * t, a[1] + dy * t]; };
    let s = '<svg viewBox="0 0 ' + W + ' ' + H + '" class="gg-map tall" role="img" aria-label="Map: points, distances, graph, walk and Gram matrix, and the conversions between them">';
    s += '<defs>' + ['on', 'off'].map((k) => '<marker id="ggt-' + k + '" viewBox="0 0 10 10" refX="8.5" refY="5" markerWidth="6.5" markerHeight="6.5" orient="auto-start-reverse"><path d="M0,0.8 L9,5 L0,9.2 z" fill="' + (k === 'on' ? COL.ink : '#48525f') + '"/></marker>').join('') + '</defs>';
    for (const a of MAP_ARROWS) {
      const on = lit.has(a.id), col = on ? COL.ink : '#48525f', tcol = on ? COL.ink : '#5d6878', p = clip(C[a.from], C[a.to]), q = clip(C[a.to], C[a.from]), mk = 'url(#ggt-' + (on ? 'on' : 'off') + ')';
      const f = a.id === 'pd' ? 0.42 : 0.5, tx = p[0] + (q[0] - p[0]) * f, ty = p[1] + (q[1] - p[1]) * f + 3.5;
      s += '<path d="M' + p[0].toFixed(1) + ',' + p[1].toFixed(1) + ' L' + q[0].toFixed(1) + ',' + q[1].toFixed(1) + '" fill="none" stroke="' + col + '" stroke-width="' + (on ? 1.8 : 1.1) + '" marker-end="' + mk + '"' + (a.both ? ' marker-start="' + mk + '"' : '') + '/>';
      s += '<text x="' + tx.toFixed(1) + '" y="' + ty.toFixed(1) + '" text-anchor="middle" font-size="10.5" fill="' + tcol + '"' + (on ? ' font-weight="600"' : '') + ' paint-order="stroke" stroke="#0b0f15" stroke-width="5">' + a.text + '</text>';
    }
    MAP_NODES.forEach((nd, i) => {
      const on = litNode.has(i) || lit.has(nd.id), hue = COL[nd.hue], x = C[i][0], y = C[i][1];
      s += '<g opacity="' + (on ? 1 : 0.5) + '"><rect x="' + (x - bw / 2) + '" y="' + (y - bh / 2) + '" width="' + bw + '" height="' + bh + '" rx="9" fill="' + rgba(hue, on ? 0.2 : 0.07) + '" stroke="' + hue + '" stroke-width="' + (on ? 1.6 : 1) + '"/>';
      s += '<text x="' + x + '" y="' + (y - 1) + '" text-anchor="middle" font-size="13" font-weight="650" fill="' + COL.ink + '">' + nd.label + '</text>';
      s += '<text x="' + x + '" y="' + (y + 12) + '" text-anchor="middle" font-size="9.5" fill="' + COL.muted + '">' + nd.sub + '</text></g>';
    });
    return s + '</svg>';
  }
  function mapDiagram(parent, lit) {
    lit = new Set(lit || []);
    const W = 800, H = 150, y0 = 66, xs = [58, 229, 400, 571, 742], bw = 96, bh = 40;
    const litNode = new Set(); MAP_ARROWS.forEach((a) => { if (lit.has(a.id)) { litNode.add(a.from); litNode.add(a.to); } });
    let s = '<svg viewBox="0 0 ' + W + ' ' + H + '" class="gg-map" role="img" aria-label="Map: points, distances, graph, walk and Gram matrix, and the conversions between them">';
    s += '<defs>' + ['on', 'off'].map((k) => '<marker id="ggm-' + k + '" viewBox="0 0 10 10" refX="8.5" refY="5" markerWidth="6.5" markerHeight="6.5" orient="auto-start-reverse"><path d="M0,0.8 L9,5 L0,9.2 z" fill="' + (k === 'on' ? COL.ink : '#48525f') + '"/></marker>').join('') + '</defs>';
    for (const a of MAP_ARROWS) {
      const on = lit.has(a.id), col = on ? COL.ink : '#48525f', tcol = on ? COL.ink : '#5d6878';
      const x1 = xs[a.from], x2 = xs[a.to], dir = Math.sign(x2 - x1);
      let d, tx, ty;
      if (!a.arc) { d = 'M' + (x1 + dir * (bw / 2 + 3)) + ',' + y0 + ' L' + (x2 - dir * (bw / 2 + 5)) + ',' + y0; tx = (x1 + x2) / 2; ty = y0 - 7; }
      else {
        const up = a.arc < 0, mag = Math.abs(a.arc), yEdge = y0 + (up ? -1 : 1) * (bh / 2 + 3), yCtl = y0 + (up ? -1 : 1) * (bh / 2 + 30 * mag + 10);
        const xa = x1 + dir * 18, xb = x2 - dir * 18;
        d = 'M' + xa + ',' + yEdge + ' C' + xa + ',' + yCtl + ' ' + xb + ',' + yCtl + ' ' + xb + ',' + (yEdge + (up ? -2 : 2)); tx = (x1 + x2) / 2; ty = y0 + (up ? -1 : 1) * (bh / 2 + 22.5 * mag + 8) + (up ? -3 : 11);
      }
      s += '<path d="' + d + '" fill="none" stroke="' + col + '" stroke-width="' + (on ? 1.8 : 1.1) + '" marker-end="url(#ggm-' + (on ? 'on' : 'off') + ')"' + (a.both ? ' marker-start="url(#ggm-' + (on ? 'on' : 'off') + ')"' : '') + '/>';
      s += '<text class="gg-map-arrow" x="' + tx + '" y="' + ty + '" text-anchor="middle" font-size="10.5" fill="' + tcol + '"' + (on ? ' font-weight="600"' : '') + ' paint-order="stroke" stroke="#0b0f15" stroke-width="4">' + a.text + '</text>';
    }
    MAP_NODES.forEach((nd, i) => {
      const on = litNode.has(i) || lit.has(nd.id), hue = COL[nd.hue];
      s += '<g opacity="' + (on ? 1 : 0.5) + '"><rect x="' + (xs[i] - bw / 2) + '" y="' + (y0 - bh / 2) + '" width="' + bw + '" height="' + bh + '" rx="9" fill="' + rgba(hue, on ? 0.2 : 0.07) + '" stroke="' + hue + '" stroke-width="' + (on ? 1.6 : 1) + '"/>';
      s += '<text x="' + xs[i] + '" y="' + (y0 - 2) + '" text-anchor="middle" font-size="13.5" font-weight="650" fill="' + COL.ink + '">' + nd.label + '</text>';
      s += '<text x="' + xs[i] + '" y="' + (y0 + 12) + '" text-anchor="middle" font-size="10" fill="' + COL.muted + '">' + nd.sub + '</text></g>';
    });
    s += '</svg>';
    s = s.replace('class="gg-map"', 'class="gg-map wide"') + mapDiagramTall(lit, litNode);
    const wrap = el('div', { class: 'gg-map-wrap', html: s });
    parent.append(wrap);
    return wrap;
  }

  // ------------------------------------------------------------------ stage framework
  const stages = [], tests = [];
  // register({ id, num, eyebrow, title, lede, tryHtml, moreHtml, lit: [arrow ids], build(body, ctx), foot })
  function register(def) { stages.push(def); }
  // addTest(name, fn) where fn returns { ok: bool, detail: string } (or throws); may be async.
  function addTest(name, fn) { tests.push({ name, fn }); }
  function fixtures() { const n = document.getElementById('gg-fixtures'); if (!n) return {}; try { return JSON.parse(n.textContent); } catch (_) { return {}; } }

  function postHeight() {
    const h = Math.ceil(document.documentElement.getBoundingClientRect().height);
    try { parent.postMessage({ type: 'gg-widget-height', stage: STAGE, height: h }, '*'); } catch (_) { }
  }
  let STAGE = 'all';
  function buildStage(root, def) {
    const sec = el('section', { class: 'stage', id: 'stage-' + def.id });
    sec.append(el('div', { class: 'eyebrow', text: (def.num ? def.num + ' · ' : '') + def.eyebrow }));
    sec.append(el('h2', { class: 'title', html: def.title }));
    if (def.lede) sec.append(el('p', { class: 'lede', html: def.lede }));
    if (def.lit) mapDiagram(sec, def.lit);
    if (def.tryHtml) sec.append(el('div', { class: 'try', html: '<b>Try:</b> ' + def.tryHtml + (def.moreHtml ? '<div class="more">' + def.moreHtml + '</div>' : '') }));
    const body = el('div', { class: 'stage-body' }); sec.append(body);
    if (def.foot) sec.append(el('div', { class: 'foot', html: def.foot }));
    root.append(sec);
    try { def.build(body, { stage: def, params: new URLSearchParams(location.search) }); }
    catch (err) { body.append(el('pre', { class: 'err', text: 'This frame failed to start: ' + (err && err.stack || err) })); console.error(err); }
  }
  async function runTests(root) {
    root.append(el('div', { class: 'eyebrow', text: 'self-test' }), el('h2', { class: 'title', text: 'Checks against the reference' }));
    const tb = el('tbody'), table = el('table', { class: 'st' }, el('thead', null, el('tr', null, el('th', { text: '' }), el('th', { text: 'check' }), el('th', { text: 'detail' }))), tb);
    const sum = el('p', { class: 'lede', id: 'selftest-summary', text: 'running…' }); root.append(sum, table);
    let bad = 0;
    for (const t of tests) {
      let res; try { res = await t.fn(fixtures()); } catch (err) { res = { ok: false, detail: String(err && err.stack || err) }; }
      if (!res.ok) bad++;
      tb.append(el('tr', null, el('td', { class: res.ok ? 'ok' : 'bad', text: res.ok ? 'ok' : 'FAIL' }), el('td', { text: t.name }), el('td', { text: res.detail || '' })));
    }
    sum.textContent = bad ? bad + ' of ' + tests.length + ' checks FAILED' : 'all ' + tests.length + ' checks passed';
    sum.dataset.failed = String(bad); postHeight();
  }
  function start() {
    const params = new URLSearchParams(location.search), root = document.getElementById('widget');
    STAGE = params.get('stage') || 'all';
    if (params.get('selftest')) { runTests(root); return; }
    stages.sort((a, b) => (a.num ?? 99) - (b.num ?? 99));
    const todo = STAGE === 'all' ? stages : stages.filter((s) => s.id === STAGE);
    if (!todo.length) root.append(el('p', { class: 'lede', text: 'Unknown stage "' + STAGE + '". Available: ' + stages.map((s) => s.id).join(', ') }));
    document.body.classList.toggle('single', STAGE !== 'all');
    todo.forEach((def) => buildStage(root, def));
    new ResizeObserver(postHeight).observe(document.documentElement);
    window.addEventListener('load', postHeight); postHeight();
  }

  return {
    COL, rgba, seq, seqRgb, div, divRgb, css, hexRgb, el, fmt, TOUCH, REDUCED,
    makeCanvas, loop, arrow, covEllipse, dot, label,
    slider, seg, toggle, button, select, chip, panel, tooltip,
    matrixView, view3d, mapDiagram,
    register, addTest, fixtures, start, postHeight,
  };
})();
