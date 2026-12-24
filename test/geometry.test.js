import test from 'node:test';
import assert from 'node:assert/strict';
import { buildInner, buildMesh, buildOuter, exportGrid, measure } from '../src/geometry.js';
import { DEFAULTS, PATTERNS, SHAPES, clean, surprise } from '../src/params.js';
import { rng } from '../src/noise.js';
import { codeText, to3MF, toSTL } from '../src/files.js';
import { fromCode, toCode } from '../src/code.js';

/** Every edge must be used once in each direction: closed, and facing one way. */
function assertClosed({ indices: t }, vertices) {
  const seen = new Set();
  for (let i = 0; i < t.length; i += 3) {
    for (let k = 0; k < 3; k++) {
      const key = t[i + k] * vertices + t[i + ((k + 1) % 3)];
      assert.ok(!seen.has(key), 'edge used twice in one direction');
      seen.add(key);
    }
  }
  for (const key of seen) assert.ok(seen.has((key % vertices) * vertices + Math.floor(key / vertices)), 'open edge');
}

const hard = { intensity: 1, stretch: 0, wild: 1, calmBase: 0, calmRim: 0 };
const odd = { lumps: 1, lopsided: 1, sway: 1 };
const random = rng(1);
const cases = {
  default: DEFAULTS,
  ...Object.fromEntries(Object.keys(PATTERNS).map((pattern) => [`extreme ${pattern}`, { ...hard, pattern, twist: 1, count: 24, crest: 1 }])),
  ...Object.fromEntries(Object.entries(SHAPES).map(([k, s]) => [k, s])),
  'short and wide': { height: 60, width: 300, foot: 0.15, belly: 1, rim: 0.15, ...hard },
  'tall and thin': { height: 400, width: 40, foot: 0.15, wall: 6, ...hard },
  'raised ground': { ground: 0.45, foot: 0.15 },
  ...Object.fromEntries([1, 2, 3, 4].map((formSeed) => [`strangest form ${formSeed}`, { ...odd, ...(formSeed > 2 ? hard : {}), formSeed }])),
  'strange, short and wide': { ...odd, ...hard, height: 60, width: 300 },
  'strange, tall and thin': { ...odd, height: 400, width: 40, wall: 3 },
  'dragged outline': { drag: [[0, -0.4], [0.3, 0.5], [-0.2, -0.6], [0, 0.5], [0, -0.5], [0, 0.4], [0, -0.3]] },
  ...Object.fromEntries(Array.from({ length: 12 }, (_, i) => [`random ${i}`, surprise(DEFAULTS, random)])),
};

for (const [name, raw] of Object.entries(cases)) {
  test(`prints: ${name}`, () => {
    const p = clean(raw);
    const outer = buildOuter(p, { cols: 240, rows: 201 });
    const inner = buildInner(p, outer);
    for (const mesh of [buildMesh(outer, inner), buildMesh(outer)]) {
      assertClosed(mesh, mesh.positions.length / 3);
      const m = measure(mesh);
      assert.ok(m.volume > 0, 'faces outward');
      assert.ok(m.overhang <= 45, `overhang ${m.overhang}`);
      assert.ok(Math.abs(m.size[2] - p.height) < 1e-3, 'height is exact');
    }
  });
}

test('wall is never thinner than asked, measured between surfaces', () => {
  const p = clean({ ...odd, intensity: 0.8, wall: 2 });
  const outer = buildOuter(p, exportGrid(p)), inner = buildInner(p, outer);
  const at = (g, i, j) => { const a = (j / g.cols) * Math.PI * 2, r = g.r[i * g.cols + ((j + g.cols) % g.cols)]; return [g.x[i] + r * Math.cos(a), g.y[i] + r * Math.sin(a), g.z[i]]; };
  let least = Infinity;
  for (let i = 5; i < inner.rows; i += 9) for (let j = 0; j < inner.cols; j += 5) {
    const q = at(inner, i, j), row = Math.round(q[2] / outer.z[1]);
    for (let k = Math.max(0, row - 6); k <= Math.min(outer.rows - 1, row + 6); k++) for (let s = -30; s <= 30; s++) {
      const o = at(outer, k, j + s);
      least = Math.min(least, Math.hypot(o[0] - q[0], o[1] - q[1], o[2] - q[2]));
    }
  }
  assert.ok(least >= 1.98 && least < 2.3, `thinnest ${least}`);
});

test('same seed gives the same vase, another seed does not', () => {
  const grid = { cols: 64, rows: 50 }, make = (seed) => buildOuter(clean({ seed }), grid).r;
  assert.deepEqual(make(5), make(5));
  assert.notDeepEqual(make(5), make(6));
});

test('bad settings are repaired', () => {
  const p = clean({ height: 1e9, wall: 'x', pattern: 'toString', drag: [1] });
  assert.equal(p.height, 400); assert.equal(p.wall, DEFAULTS.wall);
  assert.equal(p.pattern, 'drapery'); assert.equal(p.drag.length, 7);
});

test('files have the right structure', async () => {
  const mesh = buildMesh(buildOuter(DEFAULTS, { cols: 32, rows: 20 }));
  assert.equal(toSTL(mesh).length, 84 + 50 * (mesh.indices.length / 3));
  assert.deepEqual([...(await to3MF(mesh)).slice(0, 4)], [0x50, 0x4b, 3, 4]);
});

test('a design code brings back exactly the same vase', () => {
  const r = rng(9);
  for (let i = 0; i < 200; i++) {
    const p = { ...surprise({ ...DEFAULTS, height: 60 + 340 * r(), wall: 0.8 + r(), layers: 1 }, r), c1: Math.floor(r() * 0xffffff) };
    assert.deepEqual(fromCode(toCode(p)), p);
  }
  const code = toCode(DEFAULTS);
  assert.deepEqual(fromCode(`My vase: ${code}\n`), clean(DEFAULTS));
  assert.deepEqual(fromCode(code.replace(/(.{40})/g, '$1\n')), clean(DEFAULTS), 'line breaks from a mail are fine');
});

test('codes from the first version still open', () => {
  const p = fromCode('IV1.16v7k.ppxc.4s8.7ps.38o.3uw.6sg.4bk.0.iv0g.3h0.3uw.334.0.p1pf4.3uw.1i0g.4mo.rs.48s.0.rs.1xg.ccg.ffk.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.7r0w');
  assert.deepEqual([p.height, p.lumps, p.wall, p.kind, p.layerHeight], [200, 0.45, 1.6, 'gradient', 0.2]);
});

test('damaged codes are refused', () => {
  const code = toCode(DEFAULTS);
  for (const bad of ['', 'hello', code.slice(0, -9), code.replace('.1', '.2')]) assert.equal(fromCode(bad), null);
});

test('surprise always switches to another filament type, in silk', () => {
  let p = { ...DEFAULTS, finish: 'matte' };
  const seen = new Set();
  for (let i = 0; i < 60; i++) {
    const next = surprise(p);
    assert.notEqual(next.kind, p.kind);
    assert.equal(next.finish, 'silk');
    seen.add(next.kind);
    p = { ...next, finish: 'matte' };
  }
  assert.equal(seen.size, 4);
});

test('downloaded files carry their design', async () => {
  const p = surprise({ ...DEFAULTS, height: 400 }), mesh = buildMesh(buildOuter(p, { cols: 64, rows: 60 })), code = toCode(p);
  for (const file of [toSTL(mesh, code), await to3MF(mesh, code)]) assert.deepEqual(fromCode(await codeText(file)), p);
  assert.equal(toSTL(mesh, code).length, toSTL(mesh).length, 'no extra data at the end');
  for (const other of [toSTL(mesh), await to3MF(mesh), new Uint8Array(0), new TextEncoder().encode('solid something\n'.repeat(20))]) {
    assert.equal(fromCode(await codeText(other)), null);
  }
});
