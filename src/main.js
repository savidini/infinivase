import { DEFAULTS, PATTERNS, RANGES, SHAPES, START, clean, surprise } from './params.js';
import { DRAFT, PREVIEW, buildInner, buildMesh, buildOuter, exportGrid, measure, silhouette, tipAngle } from './geometry.js';
import { COLOUR_COUNT, FINISHES, KINDS, PRESETS, filament, hex, swatch } from './filament.js';
import { fromCode, toCode } from './code.js';
import { codeText, to3MF, toSTL } from './files.js';
import { createViewer } from './viewer.js';
import { createOutline } from './outline.js';

const $ = (id) => document.getElementById(id);
const KEY = 'infinivase', SHELF = 'infinivase-saved', THEME = 'infinivase-theme', SEEN = 'infinivase-look';
const LOOK = 3; // goes up when the preview looks different, so stored designs are updated once
const read = (key) => { try { return localStorage.getItem(key); } catch { return null; } };
const write = (key, text) => { try { localStorage.setItem(key, text); return true; } catch { return false; } };

// name, unit, factor from stored value to shown value, labels for the two ends
const SLIDERS = {
  height: ['Height', 'mm'], width: ['Width', 'mm'],
  foot: ['Foot', '%', 100], belly: ['Belly', '%', 100], bellyAt: ['Belly height', '%', 100],
  neck: ['Neck', '%', 100], neckAt: ['Neck height', '%', 100], rim: ['Rim', '%', 100],
  ground: ['Ground line', '%', 100],
  lumps: ['Uneven outline', '%', 100, 'Even', 'Lumpy'],
  lopsided: ['Lopsided', '%', 100, 'Round', 'Misshapen'],
  sway: ['Sway', '%', 100, 'Upright', 'Winding'],
  intensity: ['Intensity', '%', 100, 'Mellow', 'Very distinct'],
  count: ['Waves around', ''],
  stretch: ['Length', '%', 100, 'Short', 'Long and flowing'],
  twist: ['Twist', '°', 360],
  wild: ['Randomness', '%', 100, 'Regular', 'Wild'],
  crest: ['Crests', '%', 100, 'Puffy', 'Sharp'],
  calmBase: ['Calm the base', '%', 100], calmRim: ['Calm the rim', '%', 100],
  repeats: ['Colour repeats', '×', 1, 'Slow change', 'Many bands'],
  turn: ['Colour direction', '°'],
  layerHeight: ['Layer height', 'mm'],
  wall: ['Wall thickness', 'mm'], floor: ['Floor thickness', 'mm'],
};
function load() {
  try { return clean(JSON.parse(read(KEY)) ?? START); } catch { return clean(START); }
}
let p = load();
// Print layers used to be off by default.
if (read(SEEN) !== String(LOOK)) { p.layers = 1; write(SEEN, String(LOOK)); }
let rough = false;
let past = [], future = [], last = JSON.stringify(p);

// Settings and history

const fields = {};
/** live: still moving, so a rough preview is enough until commit(). */
function set(change, live = false) { p = clean({ ...p, ...change }); sync(); render(live); }
function commit() {
  if (rough) render();
  const now = JSON.stringify(p);
  if (now === last) return;
  past = [...past.slice(-99), last]; future = []; last = now;
  save();
}
function save() {
  write(KEY, last);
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
    const places = stepSize < 0.1 && by === 1 ? 100 : 10, round = (v) => Math.round(v * by * places) / places;
    const limits = `min="${round(min)}" max="${round(max)}"`;
    const row = document.createElement('div');
    row.className = 'slider'; row.id = `row-${key}`;
    row.innerHTML = `<label for="${key}">${name}</label>
      <input type="number" id="${key}-n" aria-label="${name}, exact value" ${limits} step="any"><i>${unit}</i>
      <input type="range" id="${key}" ${limits} step="${by === 360 ? 5 : by * stepSize}">
      ${low ? `<div class="ends"><span>${low}</span><span>${high}</span></div>` : ''}`;
    box.append(row);
    const [number, range] = row.querySelectorAll('input');
    range.addEventListener('input', () => set({ [key]: range.value / by }, true));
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
  for (const k of ['seed', 'formSeed']) if (document.activeElement !== $(k)) $(k).value = p[k];
  $('undrag').hidden = p.drag.flat().every((v) => !v);
  $('code').value = toCode(p);
  syncFilament();
  markShelf();
}
// Filament

chips($('kinds'), Object.entries(KINDS), (k) => p.kind === k, (kind) => set(filament(kind, Object.values(PRESETS[kind])[0])));
chips($('finishes'), Object.entries(FINISHES), (k) => p.finish === k, (finish) => set({ finish }));
const NOTES = {
  single: 'One colour throughout.',
  gradient: 'The colour changes along the filament, so it runs through the vase from the bottom up.',
  dual: 'Two colours side by side in the strand. Each side of the vase shows its own colour, and it shifts as you walk around.',
  tri: 'Three colours side by side in the strand. The colour depends on which way the wall faces.',
};
const own = [1, 2, 3, 4, 5].map((n) => {
  const box = Object.assign(document.createElement('input'), { type: 'color', id: `c${n}`, ariaLabel: `Colour ${n}` });
  box.addEventListener('input', () => set({ [`c${n}`]: parseInt(box.value.slice(1), 16) }, true));
  box.addEventListener('change', commit);
  $('own').append(box);
  return box;
});
let shownKind = '';
function syncFilament() {
  const count = COLOUR_COUNT[p.kind], now = own.slice(0, count).map((_, i) => p[`c${i + 1}`]);
  if (shownKind !== p.kind) {
    shownKind = p.kind;
    $('presets').replaceChildren(...Object.entries(PRESETS[p.kind]).map(([name, list]) => {
      const b = Object.assign(document.createElement('button'), { type: 'button', title: name, ariaLabel: name });
      b.innerHTML = `<i style="background:${swatch(p.kind, list)}"></i>`;
      b.dataset.colours = list;
      b.addEventListener('click', () => { set(filament(p.kind, list)); commit(); });
      return b;
    }));
  }
  for (const b of $('presets').children) b.setAttribute('aria-pressed', b.dataset.colours === String(now));
  own.forEach((box, i) => { box.hidden = i >= count; box.value = hex(p[`c${i + 1}`]); });
  $('kind-note').textContent = NOTES[p.kind];
  $('row-repeats').hidden = p.kind !== 'gradient';
  $('row-turn').hidden = !['dual', 'tri'].includes(p.kind);
  $('row-layerHeight').hidden = !p.layers;
  $('layers').setAttribute('aria-pressed', p.layers === 1);
}
$('layers').addEventListener('click', () => { set({ layers: 1 - p.layers }); commit(); });

for (const k of ['seed', 'formSeed']) {
  $(k).addEventListener('input', () => { if ($(k).value !== '') set({ [k]: $(k).value }); });
  $(k).addEventListener('change', () => { $(k).value = p[k]; commit(); });
  document.querySelector(`[data-roll=${k}]`).addEventListener('click', () => {
    const change = { [k]: Math.floor(Math.random() * 1e6) };
    // A new shape should show, even when the vase is still perfectly regular.
    if (k === 'formSeed' && !p.lumps && !p.lopsided && !p.sway) Object.assign(change, { lumps: 0.5, lopsided: 0.5, sway: 0.4 });
    if (k === 'seed' && !p.intensity) change.intensity = 0.5;
    set(change); commit();
  });
}
$('surprise').addEventListener('click', () => {
  let next;
  // A few tries for one that stands well, judged on a rough solid.
  for (let i = 0; i < 6; i++) {
    next = surprise(p);
    const trial = buildOuter(next, { cols: 72, rows: 60 });
    if (tipAngle(trial, measure(buildMesh(trial)).weightAt) > 10) break;
  }
  set(next); commit();
});
$('undrag').addEventListener('click', () => { set({ drag: DEFAULTS.drag }); commit(); });
$('undo').addEventListener('click', () => step(past, future));
$('redo').addEventListener('click', () => step(future, past));
addEventListener('keydown', (e) => {
  if (!(e.ctrlKey || e.metaKey) || e.key.toLowerCase() !== 'z' || e.target.matches?.('input:not([type=range], [type=radio], [type=color])')) return;
  e.preventDefault();
  if (e.shiftKey) step(future, past); else step(past, future);
});
$('panel').addEventListener('submit', (e) => e.preventDefault());

// Preview

let viewer = null;
try { viewer = createViewer($('view')); } catch { $('status').textContent = 'The 3D preview needs WebGL, which this browser has turned off. Downloads still work.'; }
const outline = createOutline($('outline'), { get: () => p, set, commit });

/** Builds a vase at preview quality and hands it to the 3D view. */
function build(settings, grid) {
  const outer = buildOuter(settings, grid), inner = buildInner(settings, outer), mesh = buildMesh(outer, inner), m = measure(mesh);
  const sides = 6 * outer.cols * (outer.rows - 1), base = sides + 3 * outer.cols;
  const inside = base + 6 * outer.cols * (inner.rows - 1);
  viewer?.filament(settings);
  viewer?.show(mesh, m, [0, sides, base, inside, inside + 3 * outer.cols], outer, inner);
  return { outer, m };
}

// Changes that leave the shape alone only need new paint.
const PAINT = ['kind', 'finish', 'c1', 'c2', 'c3', 'c4', 'c5', 'repeats', 'turn', 'layers', 'layerHeight'];
const shapeOf = (q) => JSON.stringify({ ...q, ...Object.fromEntries(PAINT.map((k) => [k, 0])) });
let built = '';

let waiting = false;
function render(live = false) {
  rough = live;
  if (waiting) return;
  waiting = true;
  requestAnimationFrame(() => {
    waiting = false;
    const shape = shapeOf(p);
    if (built === shape) { viewer?.filament(p); return; }
    const { outer, m } = build(p, rough ? DRAFT : PREVIEW);
    built = rough ? '' : shape;
    outline.body(silhouette(outer));
    const [[left, right]] = silhouette({ ...outer, rows: 1 }), cm = (v) => (v / 10).toFixed(1);
    const tips = tipAngle(outer, m.weightAt) < 8;
    $('facts').innerHTML = [
      [`${cm(m.size[0])} × ${cm(m.size[1])} × ${cm(m.size[2])} cm`, 'overall size'],
      [`${cm(right - left)} cm`, tips ? 'may tip over' : 'base', tips ? 'warn' : ''],
      [`${Math.min(45, Math.ceil(m.overhang))}°`, 'overhang'],
      [`${Math.round((m.volume / 1000) * 1.24)} g`, 'hollow, in PLA'],
    ].map(([a, b, c = '']) => `<span class="${c}"><b>${a}</b>${b}</span>`).join('');
    $('eased').textContent = outer.eased > 0.4
      ? 'Parts of this vase were softened to stay within 45°. Longer waves and less sway keep more depth.' : '';
  });
}

// Light and dark. Follows the system until the button is used.

const root = document.documentElement;
if (['light', 'dark'].includes(read(THEME))) root.dataset.theme = read(THEME);
$('theme').addEventListener('click', () => {
  const dark = root.dataset.theme ? root.dataset.theme === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches;
  root.dataset.theme = dark ? 'light' : 'dark';
  write(THEME, root.dataset.theme);
});

// Tabs

const tabs = ['design', 'saved'];
function show(name) {
  for (const t of tabs) {
    $(t).hidden = t !== name;
    $(`tab-${t}`).setAttribute('aria-selected', t === name);
    $(`tab-${t}`).tabIndex = t === name ? 0 : -1;
  }
  $('panel').scrollTop = 0;
}
for (const [i, t] of tabs.entries()) {
  $(`tab-${t}`).addEventListener('click', () => show(t));
  $(`tab-${t}`).addEventListener('keydown', (e) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    show(tabs[1 - i]); $(`tab-${tabs[1 - i]}`).focus();
  });
}

// Saved designs: a code and a small picture each, newest first, kept in this browser

function readShelf() {
  try {
    return JSON.parse(read(SHELF)).filter((d) => fromCode(String(d.code)) && /^data:image\/(webp|png);base64,[\w+/=]*$|^$/.test(d.picture));
  } catch { return []; }
}
let shelf = readShelf();

// Designs saved with an older look get a new picture, with print layers.
function retake() {
  const old = shelf.findIndex((d) => d.look !== LOOK);
  if (old < 0 || !viewer) return;
  const design = { ...fromCode(shelf[old].code), layers: 1 };
  build(design, DRAFT);
  const picture = viewer.snapshot();
  built = ''; render();
  if (storeShelf(shelf.map((d, i) => (i === old ? { code: toCode(design), picture, look: LOOK } : d)))) setTimeout(retake, 60);
}

function storeShelf(next) {
  if (!write(SHELF, JSON.stringify(next))) {
    $('status').textContent = 'This browser won’t store designs. Copy the design code under Saved instead.';
    return false;
  }
  shelf = next; drawShelf();
  return true;
}
function drawShelf() {
  $('count-saved').textContent = shelf.length ? `(${shelf.length})` : '';
  $('empty').hidden = shelf.length > 0;
  $('shelf').replaceChildren(...shelf.map(({ code, picture }) => {
    const d = fromCode(code), li = document.createElement('li'), name = `${Math.round(d.height / 10)} cm, ${PATTERNS[d.pattern].toLowerCase()}`;
    li.innerHTML = `<button type="button" class="open" aria-label="Open design: ${name}">${picture ? `<img alt="" src="${picture}">` : ''}</button>
      <button type="button" class="drop" aria-label="Remove design: ${name}" title="Remove"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg></button>${name}`;
    li.dataset.code = code;
    li.querySelector('.open').addEventListener('click', () => { set(d); commit(); });
    li.querySelector('.drop').addEventListener('click', () => remove(code));
    return li;
  }));
  markShelf();
}
function markShelf() {
  const now = $('code').value;
  for (const li of $('shelf').children) li.querySelector('.open').setAttribute('aria-pressed', li.dataset.code === now);
  const kept = shelf.some((d) => d.code === now), label = kept ? 'Remove from saved' : 'Save this design';
  $('keep').setAttribute('aria-pressed', kept);
  $('keep').title = label; $('keep').setAttribute('aria-label', label);
}
function remove(code) {
  const before = shelf;
  if (!storeShelf(shelf.filter((d) => d.code !== code))) return;
  const back = Object.assign(document.createElement('button'), { type: 'button', className: 'quiet', textContent: 'Undo' });
  back.addEventListener('click', () => { if (storeShelf(before)) $('status').textContent = 'Design restored.'; });
  $('status').replaceChildren('Design removed. ', back);
}
$('keep').addEventListener('click', () => {
  const code = $('code').value;
  if (shelf.some((d) => d.code === code)) { remove(code); return; }
  let picture = '';
  try { picture = viewer?.snapshot() ?? ''; } catch { /* saved without a picture */ }
  if (storeShelf([{ code, picture, look: LOOK }, ...shelf])) $('status').textContent = 'Saved in this browser.';
});
// Another tab saved or removed something.
addEventListener('storage', (e) => { if (e.key === SHELF) { shelf = readShelf(); drawShelf(); } });

// Design code

$('copy').addEventListener('click', async () => {
  let done = true;
  try { await navigator.clipboard.writeText($('code').value); } catch { done = false; }
  if (!done) $('code').select();
  $('copy').textContent = done ? 'Copied' : 'Press Ctrl+C';
  setTimeout(() => { $('copy').textContent = 'Copy'; }, 2000);
});
function openCode() {
  const text = $('paste').value, found = fromCode(text), note = $('paste-note');
  note.classList.toggle('bad', !found);
  if (found) { set(found); commit(); $('paste').value = ''; note.textContent = 'Design opened.'; }
  else note.textContent = text.trim() ? 'That code is incomplete or changed. Copy the whole line and try again.' : 'Paste a code first.';
}
$('open').addEventListener('click', openCode);
$('paste').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); openCode(); } });

/** Opens the design inside a file downloaded here. */
async function openFile(file, note) {
  let found = null;
  try { found = fromCode(await codeText(new Uint8Array(await file.arrayBuffer()))); } catch { /* damaged or another kind of file */ }
  note.classList.toggle('bad', !found);
  if (found) { set(found); commit(); }
  note.textContent = found ? 'Design opened.' : 'No design found. It has to be an STL or 3MF as downloaded here, not saved again by another program.';
}
$('pick').addEventListener('click', () => $('file').click());
$('file').addEventListener('change', () => {
  const [file] = $('file').files;
  if (file) openFile(file, $('paste-note'));
  $('file').value = '';
});
// A file can also be dropped anywhere on the page.
addEventListener('dragover', (e) => { if (e.dataTransfer?.types.includes('Files')) e.preventDefault(); });
addEventListener('drop', (e) => {
  const file = e.dataTransfer?.files[0];
  if (!file) return;
  e.preventDefault();
  openFile(file, $('saved').hidden ? $('status') : $('paste-note'));
});

// Download

function deliver(filename, bytes, type) {
  const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(new Blob([bytes], { type })), download: filename });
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
      const bytes = kind === 'stl' ? toSTL(mesh, toCode(p)) : await to3MF(mesh, toCode(p));
      const name = `infinivase-${p.pattern}-${p.seed}-${Math.round(p.height)}mm-${solid ? 'solid' : 'hollow'}.${kind}`;
      deliver(name, bytes, kind === 'stl' ? 'model/stl' : 'model/3mf');
      $('status').textContent = solid
        ? 'File ready. Turn on “Spiral vase” in PrusaSlicer.'
        : 'File ready. Print it as it stands, without supports.';
    } catch (e) {
      console.error(e);
      $('status').textContent = 'The file could not be made. Please try again.';
    }
    savers.forEach((o) => { o.disabled = false; });
  });
}

show('design'); save(); sync(); render(); drawShelf(); setTimeout(retake, 800);
