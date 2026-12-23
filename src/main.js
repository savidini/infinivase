import { DEFAULTS, PATTERNS, RANGES, SHAPES, clean, surprise } from './params.js';
import { PREVIEW, buildInner, buildMesh, buildOuter, exportGrid, meanLine, measure } from './geometry.js';
import { to3MF, toSTL } from './files.js';
import { createViewer } from './viewer.js';
import { createOutline } from './outline.js';

const $ = (id) => document.getElementById(id);
const KEY = 'infinivase';

// name, unit, factor from stored value to shown value, labels for the two ends
const SLIDERS = {
  height: ['Height', 'mm'], width: ['Width', 'mm'],
  foot: ['Foot', '%', 100], belly: ['Belly', '%', 100], bellyAt: ['Belly height', '%', 100],
  neck: ['Neck', '%', 100], neckAt: ['Neck height', '%', 100], rim: ['Rim', '%', 100],
  ground: ['Ground line', '%', 100],
  intensity: ['Intensity', '%', 100, 'Mellow', 'Very distinct'],
  count: ['Waves around', ''],
  stretch: ['Length', '%', 100, 'Short', 'Long and flowing'],
  twist: ['Twist', '°', 360],
  wild: ['Randomness', '%', 100, 'Regular', 'Wild'],
  crest: ['Crests', '%', 100, 'Puffy', 'Sharp'],
  calmBase: ['Calm the base', '%', 100], calmRim: ['Calm the rim', '%', 100],
  wall: ['Wall thickness', 'mm'], floor: ['Floor thickness', 'mm'],
};
const COLOURS = {
  Lagoon: ['#0b4fd6', '#0aa5a0', '#2fbf71', '#1573e6'],
  Sherbet: ['#ffd84d', '#ff7fb0', '#9a8cff', '#5fd0ee'],
  Pearl: ['#fff6ec', '#f3e3ea', '#e4ecf5'],
  Ink: ['#20242e', '#3b4668', '#1a1c24'],
};

function load() {
  try { return clean(JSON.parse(localStorage.getItem(KEY))); } catch { return clean(DEFAULTS); }
}
let p = load();
let past = [], future = [], last = JSON.stringify(p);

// Settings and history

const fields = {};
function set(change) { p = clean({ ...p, ...change }); sync(); render(); }
function commit() {
  const now = JSON.stringify(p);
  if (now === last) return;
  past = [...past.slice(-99), last]; future = []; last = now;
  save();
}
function save() {
  try { localStorage.setItem(KEY, last); } catch { /* private window: nothing is remembered */ }
  $('undo').disabled = !past.length; $('redo').disabled = !future.length;
}
function step(from, to) {
  if (!from.length) return;
  to.push(last); last = from.pop();
  p = clean(JSON.parse(last)); save(); sync(); render();
}

for (const box of document.querySelectorAll('[data-sliders]')) {
  for (const key of box.dataset.sliders.split(' ')) {
    const [name, unit, by = 1, low, high] = SLIDERS[key], [min, max, stepSize] = RANGES[key];
    const round = (v) => Math.round(v * by * 10) / 10;
    const limits = `min="${round(min)}" max="${round(max)}"`;
    const row = document.createElement('div');
    row.className = 'slider';
    row.innerHTML = `<label for="${key}">${name}</label>
      <input type="number" id="${key}-n" aria-label="${name}, exact value" ${limits} step="any"><i>${unit}</i>
      <input type="range" id="${key}" ${limits} step="${by === 360 ? 5 : by * stepSize}">
      ${low ? `<div class="ends"><span>${low}</span><span>${high}</span></div>` : ''}`;
    box.append(row);
    const [number, range] = row.querySelectorAll('input');
    range.addEventListener('input', () => set({ [key]: range.value / by }));
    range.addEventListener('change', commit);
    number.addEventListener('change', () => { if (number.value !== '') set({ [key]: number.value / by }); number.value = round(p[key]); commit(); });
    fields[key] = () => { range.value = round(p[key]); number.value = round(p[key]); };
  }
}

const shapeOn = (name) => Object.entries(SHAPES[name]).every(([k, v]) => Math.abs(p[k] - v) < 0.005) && p.drag.flat().every((v) => !v);
function chips(box, names, on, pick) {
  for (const [id, name] of names) {
    const b = document.createElement('button');
    b.type = 'button'; b.textContent = name;
    b.addEventListener('click', () => { pick(id); commit(); });
    box.append(b);
    fields[`${box.id}-${id}`] = () => b.setAttribute('aria-pressed', on(id));
  }
}
chips($('shapes'), Object.keys(SHAPES).map((s) => [s, s]), shapeOn, (s) => set({ ...SHAPES[s], drag: DEFAULTS.drag }));
chips($('patterns'), Object.entries(PATTERNS), (k) => p.pattern === k, (pattern) => set({ pattern }));

function sync() {
  for (const f of Object.values(fields)) f();
  if (document.activeElement !== $('seed')) $('seed').value = p.seed;
  $('undrag').hidden = p.drag.flat().every((v) => !v);
}
$('seed').addEventListener('input', () => { if ($('seed').value !== '') set({ seed: $('seed').value }); });
$('seed').addEventListener('change', () => { $('seed').value = p.seed; commit(); });
$('shuffle').addEventListener('click', () => { set({ seed: Math.floor(Math.random() * 1e6) }); commit(); });
$('surprise').addEventListener('click', () => { set(surprise(p)); commit(); });
$('undrag').addEventListener('click', () => { set({ drag: DEFAULTS.drag }); commit(); });
$('undo').addEventListener('click', () => step(past, future));
$('redo').addEventListener('click', () => step(future, past));
addEventListener('keydown', (e) => {
  if (!(e.ctrlKey || e.metaKey) || e.key.toLowerCase() !== 'z' || e.target.matches?.('input[type=number]')) return;
  e.preventDefault();
  if (e.shiftKey) step(future, past); else step(past, future);
});
$('panel').addEventListener('submit', (e) => e.preventDefault());

// Preview

let viewer = null;
try { viewer = createViewer($('view')); } catch { $('status').textContent = 'The 3D preview needs WebGL, which this browser has turned off. Downloads still work.'; }
const outline = createOutline($('outline'), { get: () => p, set, commit });

let waiting = false;
function render() {
  if (waiting) return;
  waiting = true;
  requestAnimationFrame(() => {
    waiting = false;
    const outer = buildOuter(p, PREVIEW), inner = buildInner(p, outer), mesh = buildMesh(outer, inner), m = measure(mesh);
    const sides = 6 * outer.cols * (outer.rows - 1), base = sides + 3 * outer.cols;
    const inside = base + 6 * outer.cols * (inner.rows - 1);
    viewer?.show(mesh, m.size, [0, sides, base, inside, inside + 3 * outer.cols]);
    outline.body(meanLine(outer));
    const ground = 2 * meanLine({ ...outer, rows: 1 })[0], cm = (v) => (v / 10).toFixed(1);
    $('facts').innerHTML = [
      [`${cm(m.size[0])} × ${cm(m.size[1])} × ${cm(m.size[2])} cm`, 'overall size, waves included'],
      [`${cm(ground)} cm`, ground < p.height * 0.22 ? 'base, narrow: may tip over' : 'base width'],
      [`${Math.min(45, Math.ceil(m.overhang))}°`, 'steepest overhang'],
      [`${Math.round((m.volume / 1000) * 1.24)} g`, 'hollow, in PLA'],
    ].map(([a, b]) => `<span><b>${a}</b>${b}</span>`).join('');
    $('eased').textContent = outer.eased > 0.25
      ? `${Math.round(outer.eased * 100)}% of the surface was softened to stay within 45°. Longer waves keep more of their depth.` : '';
  });
}

const paints = Object.entries(COLOURS).map(([name, stops]) => {
  const b = document.createElement('button');
  b.type = 'button'; b.title = name; b.setAttribute('aria-label', name);
  b.innerHTML = `<i style="background:linear-gradient(0deg,${stops})"></i>`;
  b.addEventListener('click', () => { viewer?.colour(stops); paints.forEach((o) => o.setAttribute('aria-pressed', o === b)); });
  $('colours').append(b);
  return b;
});
paints[0].click();

// Download

async function deliver(filename, bytes, type) {
  const data = new Blob([bytes], { type });
  if (window.claude?.use) { // shown inside Claude, where plain downloads are blocked
    const downloads = await window.claude.use('downloads');
    if (!downloads) throw new Error('unavailable');
    return downloads.save({ filename, data });
  }
  const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(data), download: filename });
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}

const savers = document.querySelectorAll('[data-save]');
for (const b of savers) {
  b.addEventListener('click', async () => {
    const solid = $('kind-solid').checked, kind = b.dataset.save;
    savers.forEach((o) => { o.disabled = true; });
    $('status').textContent = 'Preparing your file…';
    await new Promise((r) => setTimeout(r, 30)); // lets the message appear first
    try {
      const outer = buildOuter(p, exportGrid(p)), mesh = buildMesh(outer, solid ? null : buildInner(p, outer));
      const bytes = kind === 'stl' ? toSTL(mesh) : await to3MF(mesh);
      const name = `infinivase-${p.pattern}-${p.seed}-${Math.round(p.height)}mm-${solid ? 'solid' : 'hollow'}.${kind}`;
      await deliver(name, bytes, kind === 'stl' ? 'model/stl' : 'model/3mf');
      $('status').textContent = solid
        ? 'File ready. Turn on “Spiral vase” in PrusaSlicer.'
        : 'File ready. Print it as it stands, without supports.';
    } catch (e) {
      console.error(e);
      $('status').textContent = 'The file was not saved. Please try again.';
    }
    savers.forEach((o) => { o.disabled = false; });
  });
}

save(); sync(); render();
