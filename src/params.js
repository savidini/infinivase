// Every setting of a vase. Lengths are in millimetres, the rest are fractions unless noted.

import { FINISHES, KINDS, PRESETS, filament } from './filament.js';

export const HANDLES = 7;
const flat = () => Array.from({ length: HANDLES }, () => [0, 0]);

export const DEFAULTS = {
  height: 200, width: 120,
  foot: 0.62, belly: 1, bellyAt: 0.42, neck: 0.5, neckAt: 0.88, rim: 0.56,
  drag: flat(), // [height, radius] offset of each outline handle
  ground: 0,
  formSeed: 311, lumps: 0, lopsided: 0, sway: 0, // irregularity of the overall shape
  pattern: 'drapery', seed: 4207,
  intensity: 0.5, count: 7, stretch: 0.6, twist: 0.1, wild: 0.55, crest: 0,
  calmBase: 0.1, calmRim: 0.25,
  wall: 1.6, floor: 2,
  ...filament('dual', PRESETS.dual['Blue and green']), // kind and c1 to c5
  finish: 'silk',
  repeats: 1, // gradient: how often the colours run through from bottom to top
  turn: 0, // dual and triple: which way the colours face, in degrees
  layers: 1, layerHeight: 0.2, // print preview
};

/** What a first-time visitor sees. */
export const START = { ...DEFAULTS, formSeed: 88, lumps: 0.45, lopsided: 0.5, sway: 0.4 };

/** [min, max, step] */
export const RANGES = {
  height: [60, 400, 1], width: [40, 300, 1],
  foot: [0.15, 1, 0.01], belly: [0.2, 1, 0.01], bellyAt: [0.15, 0.7, 0.01],
  neck: [0.15, 1, 0.01], neckAt: [0.75, 0.95, 0.01], rim: [0.15, 1, 0.01],
  ground: [0, 0.45, 0.01],
  formSeed: [0, 999999, 1], lumps: [0, 1, 0.01], lopsided: [0, 1, 0.01], sway: [0, 1, 0.01],
  seed: [0, 999999, 1],
  intensity: [0, 1, 0.01], count: [2, 24, 1], stretch: [0, 1, 0.01],
  twist: [-1, 1, 0.01], wild: [0, 1, 0.01], crest: [-1, 1, 0.01],
  calmBase: [0, 1, 0.01], calmRim: [0, 1, 0.01],
  wall: [0.8, 6, 0.1], floor: [0.8, 10, 0.1],
  ...Object.fromEntries([1, 2, 3, 4, 5].map((n) => [`c${n}`, [0, 0xffffff, 1]])),
  repeats: [0.25, 6, 0.05], turn: [0, 360, 5],
  layers: [0, 1, 1], layerHeight: [0.08, 0.4, 0.02],
};

export const SHAPES = {
  Cylinder: { foot: 0.9, belly: 0.9, bellyAt: 0.4, neck: 0.9, neckAt: 0.88, rim: 0.9 },
  Belly: { foot: 0.5, belly: 1, bellyAt: 0.4, neck: 0.42, neckAt: 0.9, rim: 0.48 },
  Bottle: { foot: 0.8, belly: 1, bellyAt: 0.28, neck: 0.3, neckAt: 0.8, rim: 0.34 },
  Tulip: { foot: 0.5, belly: 0.72, bellyAt: 0.35, neck: 0.8, neckAt: 0.76, rim: 1 },
  Hourglass: { foot: 1, belly: 0.5, bellyAt: 0.5, neck: 0.85, neckAt: 0.9, rim: 0.95 },
  Cone: { foot: 1, belly: 0.78, bellyAt: 0.42, neck: 0.5, neckAt: 0.88, rim: 0.42 },
};

export const PATTERNS = {
  drapery: 'Drapery', swell: 'Swell', ridge: 'Ridge', weave: 'Weave',
};

export const CHOICES = { pattern: PATTERNS, kind: KINDS, finish: FINISHES };
const WHOLE = ['seed', 'formSeed', 'count', 'layers', 'c1', 'c2', 'c3', 'c4', 'c5'];

// Designs from the first version had one of four fixed colours.
const FIRST_COLOURS = [
  PRESETS.gradient.Lagoon, PRESETS.gradient.Pastel, [0xfff6ec, 0xf3e3ea, 0xe4ecf5], [0x20242e, 0x3b4668, 0x1a1c24],
];

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
// Four decimals everywhere, so a design code gives back exactly the same vase.
const tidy = (v) => Math.round(v * 1e4) / 1e4 + 0; // + 0 turns -0 into 0

/** Fills gaps and pulls every value into range, so saved or edited settings are always safe. */
export function clean(raw) {
  const p = { ...DEFAULTS, ...raw };
  if (raw?.c1 === undefined && FIRST_COLOURS[raw?.colour]) Object.assign(p, filament('gradient', FIRST_COLOURS[raw.colour]));
  delete p.colour;
  for (const [k, [lo, hi]] of Object.entries(RANGES)) {
    const v = Number(p[k]);
    p[k] = Number.isFinite(v) ? tidy(clamp(v, lo, hi)) : DEFAULTS[k];
  }
  for (const k of WHOLE) p[k] = Math.round(p[k]);
  for (const [k, list] of Object.entries(CHOICES)) if (!Object.hasOwn(list, p[k])) p[k] = DEFAULTS[k];
  const ok = Array.isArray(p.drag) && p.drag.length === HANDLES
    && p.drag.every((d) => Array.isArray(d) && d.length === 2 && d.every(Number.isFinite));
  p.drag = ok ? p.drag.map((d) => d.map((v) => tidy(clamp(v, -1, 1)))) : flat();
  return p;
}

/** A random vase, from calm to very strange, in another type of silk filament. Size and walls stay as they are. */
export function surprise(p, random = Math.random) {
  const between = (a, b) => Math.round((a + (b - a) * random()) * 100) / 100;
  const pick = (list) => list[Math.floor(random() * list.length)];
  const near = Object.fromEntries(Object.entries(pick(Object.values(SHAPES)))
    .map(([k, v]) => [k, v + between(-0.15, 0.15)]));
  const kind = pick(Object.keys(KINDS).filter((k) => k !== p.kind));
  return clean({
    ...p, ...filament(kind, pick(Object.values(PRESETS[kind]))), finish: 'silk',
    repeats: between(1, 3), turn: (pick([0, 180]) + between(-35, 35) + 360) % 360, // the colours meet in front
    ...near, ground: 0,
    drag: flat().map(() => [between(-0.04, 0.04), between(-0.15, 0.15)]),
    formSeed: Math.floor(random() * 1e6), lumps: between(0, 1), lopsided: between(0, 1), sway: between(0, 1),
    pattern: pick(Object.keys(PATTERNS)), seed: Math.floor(random() * 1e6),
    intensity: between(0.15, 0.95), count: between(2, 14), stretch: between(0.3, 1),
    twist: between(-0.6, 0.6), wild: between(0, 1), crest: between(-0.7, 0.7),
    calmBase: between(0, 0.4), calmRim: between(0, 0.6),
  });
}
