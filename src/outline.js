// The 2D editor: a mirrored outline with draggable handles and a draggable ground line.
import { curve, handles } from './geometry.js';

const NS = 'http://www.w3.org/2000/svg';
const make = (tag, attrs, parent) => {
  const el = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  parent?.append(el);
  return el;
};
const NAMES = ['Foot', 'Lower body', 'Belly', 'Shoulder', 'Neck', 'Upper neck', 'Rim'];

export function createOutline(svg, { get, set, commit }) {
  const cut = make('path', { class: 'cut' }, svg), body = make('path', { class: 'body' }, svg), wish = make('path', { class: 'wish' }, svg);
  const line = make('g', { tabindex: 0, role: 'slider', 'aria-label': 'Ground line', 'aria-orientation': 'vertical' }, svg);
  const lineHit = make('rect', { class: 'hit', height: 32, x: 0 }, line);
  const dash = make('line', { class: 'ground' }, line), grip = make('rect', { class: 'grip', width: 34, height: 18, rx: 9 }, line);
  const label = make('text', { x: 0 }, line);
  label.textContent = 'Ground';
  const knobs = NAMES.map((name) => {
    const g = make('g', { tabindex: 0, role: 'group', 'aria-label': `${name} handle, arrow keys move it` }, svg);
    make('circle', { class: 'hit', r: 18 }, g); make('circle', { class: 'knob', r: 7 }, g);
    return g;
  });

  let box = {}, edges = [];
  const x = (r, side = 1) => box.w / 2 + side * r * box.half;
  const y = (t) => box.top + (1 - t) * box.tall;

  function draw() {
    const p = get(), w = svg.clientWidth || 350, h = svg.clientHeight || 330;
    // One scale for both directions, so the drawing has the real proportions.
    const full = p.height / (1 - p.ground);
    const scale = Math.min((h - 34) / full, (w - 130) / p.width);
    box = { w, tall: full * scale, half: (p.width / 2) * scale, top: (h - 20 - full * scale) / 2 + 6 };

    const pts = handles(p), f = curve(pts), steps = Array.from({ length: 81 }, (_, i) => i / 80);
    const at = (side) => ([t, r]) => `${x(r, side).toFixed(1)} ${y(t).toFixed(1)}`;
    const mirror = (list) => `M${list.map(at(1)).join('L')}L${[...list].reverse().map(at(-1)).join('L')}Z`;
    cut.setAttribute('d', p.ground ? mirror(steps.map((s) => [s * p.ground, f(s * p.ground)])) : '');
    // The filled shape is the real vase seen from the front, with its irregularity.
    const spot = (side) => (e, i) => `${(w / 2 + e[side] * scale).toFixed(1)} ${y(p.ground + (1 - p.ground) * (i / (edges.length - 1))).toFixed(1)}`;
    body.setAttribute('d', edges.length ? `M${edges.map(spot(1)).join('L')}L${edges.map(spot(0)).reverse().join('L')}Z` : '');
    wish.setAttribute('d', mirror(steps.map((t) => [t, f(t)])));
    pts.forEach(([t, r], i) => knobs[i].setAttribute('transform', `translate(${x(r)} ${y(t)})`));
    const gy = y(p.ground);
    for (const [k, v] of Object.entries({ x1: 0, x2: w, y1: gy, y2: gy })) dash.setAttribute(k, v);
    lineHit.setAttribute('width', w); lineHit.setAttribute('y', gy - 16);
    grip.setAttribute('y', gy - 9);
    label.setAttribute('y', gy - 14);
    line.setAttribute('aria-valuemin', 0); line.setAttribute('aria-valuemax', 45); line.setAttribute('aria-valuenow', Math.round(p.ground * 100));
  }

  /** Moves a handle by storing its distance from where the sliders alone would put it. */
  function move(i, t, r) {
    const p = get(), plain = handles({ ...p, drag: p.drag.map(() => [0, 0]) })[i];
    const drag = p.drag.map((d) => [...d]);
    drag[i] = [i === 0 || i === knobs.length - 1 ? 0 : t - plain[0], Math.min(1, Math.max(0.1, r)) - plain[1]];
    set({ drag }, true);
  }

  function draggable(el, onMove) {
    el.addEventListener('pointerdown', (e) => {
      e.preventDefault(); el.focus({ preventScroll: true }); el.setPointerCapture(e.pointerId);
      const rect = svg.getBoundingClientRect(), start = box;
      const go = (ev) => onMove((ev.clientX - rect.left - start.w / 2) / start.half, 1 - (ev.clientY - rect.top - start.top) / start.tall);
      el.addEventListener('pointermove', go);
      el.addEventListener('lostpointercapture', () => { el.removeEventListener('pointermove', go); commit(); }, { once: true });
    });
  }
  knobs.forEach((g, i) => {
    draggable(g, (r, t) => move(i, t, r));
    g.addEventListener('keydown', (e) => {
      const d = { ArrowLeft: [0, -0.02], ArrowRight: [0, 0.02], ArrowUp: [0.02, 0], ArrowDown: [-0.02, 0] }[e.key];
      if (!d) return;
      e.preventDefault();
      const [t, r] = handles(get())[i];
      move(i, t + d[0], r + d[1]); commit();
    });
  });
  draggable(line, (_, t) => set({ ground: Math.round(Math.min(0.45, Math.max(0, t)) * 100) / 100 }, true));
  line.addEventListener('keydown', (e) => {
    const d = { ArrowUp: 0.01, ArrowDown: -0.01 }[e.key];
    if (!d) return;
    e.preventDefault(); set({ ground: get().ground + d }); commit();
  });

  const sized = new ResizeObserver(draw);
  sized.observe(svg);
  return { body(list) { edges = list; draw(); } };
}
