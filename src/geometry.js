// Turns settings into a printable surface. Nothing here touches the page.
//
// The outer wall is a grid of radii: one row per height, one column per angle.
// Each column may lean in or out by at most MAX_LEAN per millimetre of height.
// Every wall triangle contains one edge that runs along a column, so no triangle
// can be shallower than that edge: the limit holds for the exported mesh itself.

import { makeNoise, rng } from './noise.js';
import { HANDLES } from './params.js';

export const MAX_LEAN = Math.tan((44.5 * Math.PI) / 180); // 45 degrees, with a small margin
const TAU = Math.PI * 2;
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const smooth = (t) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };

/** Monotone cubic through sorted points: smooth, and never bulges past a point. */
export function curve(pts) {
  const n = pts.length, h = [], d = [], m = new Array(n);
  for (let i = 0; i < n - 1; i++) {
    h[i] = pts[i + 1][0] - pts[i][0];
    d[i] = (pts[i + 1][1] - pts[i][1]) / h[i];
  }
  m[0] = d[0]; m[n - 1] = d[n - 2];
  for (let i = 1; i < n - 1; i++) {
    if (d[i - 1] * d[i] <= 0) m[i] = 0;
    else {
      const a = 2 * h[i] + h[i - 1], b = h[i] + 2 * h[i - 1];
      m[i] = (a + b) / (a / d[i - 1] + b / d[i]);
    }
  }
  return (x) => {
    let i = 0;
    while (i < n - 2 && x > pts[i + 1][0]) i++;
    const t = clamp((x - pts[i][0]) / h[i], 0, 1), t2 = t * t, t3 = t2 * t;
    return (2 * t3 - 3 * t2 + 1) * pts[i][1] + (t3 - 2 * t2 + t) * h[i] * m[i]
      + (3 * t2 - 2 * t3) * pts[i + 1][1] + (t3 - t2) * h[i] * m[i + 1];
  };
}

/** The outline handles as [height, radius], both 0..1: slider shape plus whatever was dragged. */
export function handles(p) {
  const base = curve([[0, p.foot], [p.bellyAt, p.belly], [p.neckAt, p.neck], [1, p.rim]]);
  const at = [0, p.bellyAt / 2, p.bellyAt, (p.bellyAt + p.neckAt) / 2, p.neckAt, (p.neckAt + 1) / 2, 1];
  const pts = at.map((t, i) => [t + p.drag[i][0], clamp(base(t) + p.drag[i][1], 0.1, 1)]);
  // Handles keep their order, with a gap between neighbours.
  const gap = 0.02;
  pts[0][0] = 0; pts[HANDLES - 1][0] = 1;
  for (let i = 1; i < HANDLES - 1; i++) {
    pts[i][0] = clamp(pts[i][0], pts[i - 1][0] + gap, 1 - gap * (HANDLES - 1 - i));
  }
  return pts;
}

/** Seeded wave height, about -1..1, at an angle and a height (0..1). */
function waves(p) {
  const random = rng(p.seed);
  const noise = makeNoise(random);
  const [a, b, c] = [random() * TAU, random() * TAU, random() * TAU];
  const lift = random() * 100;
  const n = p.count;
  const tall = p.height / p.width; // keeps waves in proportion on tall and short vases
  const rise = (1.6 - 1.35 * p.stretch) * tall;
  const drift = 1 + random() * 0.6;

  // Noise read on a circle, so there is no seam where the angle wraps round.
  const around = (ang, k, z) => noise(Math.cos(ang) * k + lift, Math.sin(ang) * k - lift, z);
  const warp = (ang, t) => around(ang, 1.1 * drift, t * rise * 2.4 + a)
    + 0.45 * around(ang, 2.6, t * rise * 4.6 + b);

  const kinds = {
    drapery(ang, t) {
      return Math.sin(n * ang + a + p.wild * 7 * warp(ang, t));
    },
    swell(ang, t) {
      const w = p.wild * 1.1 * warp(ang, t);
      return clamp(1.7 * around(ang + w * 0.6, n / 3.2, t * rise * n * 0.42 + w), -1, 1);
    },
    ridge(ang, t) {
      const w = p.wild * warp(ang, t);
      const v = around(ang + w * 0.5, n / 4.2, t * rise * n * 0.3 + w);
      return 1 - 2 * Math.min(1, Math.sqrt(v * v * 5 + 0.006));
    },
    weave(ang, t) {
      const climb = (3 + n * 0.5) * rise * 1.6 * t, w = p.wild * 4 * warp(ang, t);
      return 0.5 * (Math.sin(n * ang + climb + w + a) + Math.sin(n * ang - climb + w * 0.6 + b))
        + 0.18 * Math.sin((n + 3) * ang + c + w);
    },
  };
  const kind = kinds[p.pattern];
  const power = p.crest >= 0 ? 1 + 2.2 * p.crest : 1 / (1 - 2.2 * p.crest);
  return (ang, t) => {
    const v = clamp(kind(ang - p.twist * TAU * t, t) * 0.5 + 0.5, 0, 1);
    return 2 * Math.pow(v, power) - 1;
  };
}

/** Smooths rows or columns with repeated 1-2-1 averaging. Averaging never makes a column lean more. */
function blur(r, rows, cols, passes, alongRows) {
  const tmp = new Float64Array(alongRows ? cols : rows);
  const lines = alongRows ? rows : cols, len = tmp.length;
  for (let l = 0; l < lines; l++) {
    const at = alongRows ? (i) => l * cols + i : (i) => i * cols + l;
    for (let k = 0; k < passes; k++) {
      for (let i = 0; i < len; i++) tmp[i] = r[at(i)];
      for (let i = 0; i < len; i++) {
        const lo = alongRows ? (i + len - 1) % len : Math.max(0, i - 1);
        const hi = alongRows ? (i + 1) % len : Math.min(len - 1, i + 1);
        r[at(i)] = (tmp[lo] + 2 * tmp[i] + tmp[hi]) / 4;
      }
    }
  }
}

/** Largest surface that stays under r and leans no more than allowed. */
function under(r, z, rows, cols) {
  for (let i = 1; i < rows; i++) {
    const s = MAX_LEAN * (z[i] - z[i - 1]);
    for (let j = 0; j < cols; j++) r[i * cols + j] = Math.min(r[i * cols + j], r[(i - 1) * cols + j] + s);
  }
  for (let i = rows - 2; i >= 0; i--) {
    const s = MAX_LEAN * (z[i + 1] - z[i]);
    for (let j = 0; j < cols; j++) r[i * cols + j] = Math.min(r[i * cols + j], r[(i + 1) * cols + j] + s);
  }
  return r;
}

/** Eases r to the lean limit, halfway between trimming bumps and filling hollows. */
function ease(r, z, rows, cols) {
  const low = under(r.slice(), z, rows, cols);
  const high = under(r.map((v) => -v), z, rows, cols);
  return low.map((v, i) => (v - high[i]) / 2);
}

export const PREVIEW = { cols: 256, rows: 180 };
export const exportGrid = (p) => ({ cols: 480, rows: Math.ceil(p.height / Math.max(0.6, p.height / 360)) + 1 });

/** The outer wall. */
export function buildOuter(p, { cols, rows }) {
  const outline = curve(handles(p));
  const wave = waves(p);
  const half = p.width / 2, dz = p.height / (rows - 1);
  const z = Float64Array.from({ length: rows }, (_, i) => i * dz);

  // The outline is eased first, so waves ride on a shape that can be printed.
  let line = Float64Array.from({ length: rows }, (_, i) => half * outline(p.ground + (1 - p.ground) * (i / (rows - 1))));
  line = ease(line, z, rows, 1);
  blur(line, rows, 1, Math.min(400, Math.round((0.012 * p.height / dz) ** 2 * 2)), false);

  const wanted = new Float64Array(rows * cols);
  let mean = 0;
  for (const v of line) mean += v / rows;
  for (let i = 0; i < rows; i++) {
    const t = i / (rows - 1);
    const calm = (p.calmBase ? 1 - p.calmBase * (1 - smooth(t / 0.3)) : 1)
      * (p.calmRim ? 1 - p.calmRim * (1 - smooth((1 - t) / 0.3)) : 1);
    const amp = p.intensity * 0.3 * (0.6 * line[i] + 0.4 * mean) * calm;
    for (let j = 0; j < cols; j++) wanted[i * cols + j] = line[i] + amp * wave((j / cols) * TAU, t);
  }

  const r = ease(wanted, z, rows, cols);
  let moved = 0;
  for (let i = 0; i < r.length; i++) if (Math.abs(r[i] - wanted[i]) > 0.3) moved++;

  // Rounds off the creases that easing leaves. Radius in mm, so preview and export match.
  const soft = 0.009 * Math.sqrt(p.height * p.width);
  blur(r, rows, cols, Math.min(60, Math.round(2 * (soft / dz) ** 2)), false);
  blur(r, rows, cols, Math.min(60, Math.round(2 * (0.6 * soft / (TAU * mean / cols)) ** 2)), true);
  const least = p.wall + 5;
  for (let i = 0; i < r.length; i++) r[i] = Math.max(r[i], least);

  return { r, z, rows, cols, eased: moved / r.length };
}

/** The inner wall: at least p.wall away from the outer one, measured in every direction. */
export function buildInner(p, outer) {
  const { r, z, rows, cols } = outer;
  const dz = z[1] - z[0], step = TAU / cols;
  let first = 0;
  while (z[first] <= p.floor + 1e-6) first++;
  const zi = Float64Array.from([p.floor, ...z.slice(first)]);
  const n = zi.length, inner = new Float64Array(n * cols);

  for (let i = 0; i < n; i++) {
    const near = i ? first + i - 1 : p.floor / dz;
    const from = Math.max(0, Math.ceil(near - p.wall / dz)), to = Math.min(rows - 1, Math.floor(near + p.wall / dz));
    for (let j = 0; j < cols; j++) {
      let best = Infinity;
      for (let k = from; k <= to; k++) {
        const here = r[k * cols + j];
        // A little extra covers the gaps between sampled points.
        const gap = here * step * 0.6;
        const reach2 = p.wall ** 2 + gap * gap - (z[k] - zi[i]) ** 2;
        if (reach2 <= 0) continue;
        best = Math.min(best, here - Math.sqrt(reach2));
        const reach = Math.sqrt(reach2);
        for (let s = 1; s < cols / 6; s++) {
          let hit = false;
          const sn = Math.sin(s * step), cs = Math.cos(s * step);
          for (const q of [j + s, j - s]) {
            const rr = r[k * cols + ((q + cols) % cols)], off = rr * sn;
            if (off < reach) { hit = true; best = Math.min(best, rr * cs - Math.sqrt(reach2 - off * off)); }
          }
          if (!hit && s * step * p.wall > reach) break;
          if (!hit && s > 3 && here * sn > reach * 4) break;
        }
      }
      inner[i * cols + j] = Math.max(1, best);
    }
  }
  under(inner, zi, n, cols);
  return { r: inner, z: zi, rows: n, cols };
}

function place(grid, out, offset) {
  const { r, z, rows, cols } = grid;
  for (let j = 0; j < cols; j++) {
    const c = Math.cos((j / cols) * TAU), s = Math.sin((j / cols) * TAU);
    for (let i = 0; i < rows; i++) {
      const o = (offset + i * cols + j) * 3, v = r[i * cols + j];
      out[o] = v * c; out[o + 1] = v * s; out[o + 2] = z[i];
    }
  }
}

function wall(rows, cols, offset, flip, tri) {
  for (let i = 0; i < rows - 1; i++) {
    for (let j = 0; j < cols; j++) {
      const a = offset + i * cols + j, b = offset + i * cols + ((j + 1) % cols), c = a + cols, d = b + cols;
      if (flip) tri.push(a, d, b, a, c, d); else tri.push(a, b, d, a, d, c);
    }
  }
}

function disc(offset, cols, centre, up, tri) {
  for (let j = 0; j < cols; j++) {
    const a = offset + j, b = offset + ((j + 1) % cols);
    if (up) tri.push(centre, a, b); else tri.push(centre, b, a);
  }
}

/** One closed mesh, z up, in millimetres. Without an inner wall it is a solid block for vase mode. */
export function buildMesh(outer, inner) {
  const { rows, cols, z } = outer;
  const no = rows * cols, ni = inner ? inner.rows * cols : 0;
  const pos = new Float32Array((no + ni + 2) * 3), tri = [];
  place(outer, pos, 0);
  wall(rows, cols, 0, false, tri);
  const bottom = no + ni, other = bottom + 1;
  disc(0, cols, bottom, false, tri);
  if (inner) {
    place(inner, pos, no);
    wall(inner.rows, cols, no, true, tri);
    pos[other * 3 + 2] = inner.z[0];
    disc(no, cols, other, true, tri);
    const o = no - cols, i = no + ni - cols;
    for (let j = 0; j < cols; j++) {
      const k = (j + 1) % cols;
      tri.push(o + j, o + k, i + k, o + j, i + k, i + j);
    }
  } else {
    pos[other * 3 + 2] = z[rows - 1];
    disc(no - cols, cols, other, true, tri);
  }
  return { positions: pos, indices: Uint32Array.from(tri) };
}

/** Facts about a finished mesh, measured from its triangles. */
export function measure({ positions: v, indices: t }) {
  let volume = 0, steepest = 0;
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < v.length; i++) {
    min[i % 3] = Math.min(min[i % 3], v[i]); max[i % 3] = Math.max(max[i % 3], v[i]);
  }
  for (let i = 0; i < t.length; i += 3) {
    const a = t[i] * 3, b = t[i + 1] * 3, c = t[i + 2] * 3;
    const ux = v[b] - v[a], uy = v[b + 1] - v[a + 1], uz = v[b + 2] - v[a + 2];
    const wx = v[c] - v[a], wy = v[c + 1] - v[a + 1], wz = v[c + 2] - v[a + 2];
    const nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx;
    volume += (v[a] * nx + v[a + 1] * ny + v[a + 2] * nz) / 6;
    const ground = v[a + 2] === 0 && v[b + 2] === 0 && v[c + 2] === 0;
    if (nz < 0 && !ground) steepest = Math.max(steepest, Math.atan2(-nz, Math.hypot(nx, ny)));
  }
  return { volume, overhang: (steepest * 180) / Math.PI, size: max.map((m, i) => m - min[i]) };
}

/** Mean radius of each row, for drawing the outline. */
export function meanLine({ r, rows, cols }) {
  return Array.from({ length: rows }, (_, i) => {
    let s = 0;
    for (let j = 0; j < cols; j++) s += r[i * cols + j];
    return s / cols;
  });
}
