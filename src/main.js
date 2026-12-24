import { DEFAULTS, PATTERNS, RANGES, SHAPES, START, clean, surprise } from './params.js';
import { DRAFT, PREVIEW, buildInner, buildMesh, buildOuter, exportGrid, measure, silhouette, tipAngle } from './geometry.js';
import { fromCode, toCode } from './code.js';
import { to3MF, toSTL } from './files.js';
import { createViewer } from './viewer.js';
import { createOutline } from './outline.js';

const $ = (id) => document.getElementById(id);
const KEY = 'infinivase', SHELF = 'infinivase-saved', THEME = 'infinivase-theme';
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
  wall: ['Wall thickness', 'mm'], floor: ['Floor thickness', 'mm'],
};
const COLOURS = {
  Lagoon: ['#0b4fd6', '#0aa5a0', '#2fbf71', '#1573e6'],
  Sherbet: ['#ffd84d', '#ff7fb0', '#9a8cff', '#5fd0ee'],
  Pearl: ['#fff6ec', '#f3e3ea', '#e4ecf5'],
  Ink: ['#20242e', '#3b4668', '#1a1c24'],
};

function load() {
  try { return clean(JSON.parse(read(KEY)) ?? START); } catch { return clean(START); }
}
let p = load();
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
  colours.forEach((b, i) => b.setAttribute('aria-pressed', i === p.colour));
  markShelf();
}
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
  if (!(e.ctrlKey || e.metaKey) || e.key.toLowerCase() !== 'z' || e.target.matches?.('input:not([type=range]):not([type=radio])')) return;
  e.preventDefault();
  if (e.shiftKey) step(future, past); else step(past, future);
});
$('panel').addEventListener('submit', (e) => e.preventDefault());

// Preview

let viewer = null;
try { viewer = createViewer($('view')); } catch { $('status').textContent = 'The 3D preview needs WebGL, which this browser has turned off. Downloads still work.'; }
const outline = createOutline($('outline'), { get: () => p, set, commit });

let waiting = false;
function render(live = false) {
  rough = live;
  if (waiting) return;
  waiting = true;
  requestAnimationFrame(() => {
    waiting = false;
    const outer = buildOuter(p, rough ? DRAFT : PREVIEW), inner = buildInner(p, outer), mesh = buildMesh(outer, inner), m = measure(mesh);
    const sides = 6 * outer.cols * (outer.rows - 1), base = sides + 3 * outer.cols;
    const inside = base + 6 * outer.cols * (inner.rows - 1);
    viewer?.colour(Object.values(COLOURS)[p.colour]);
    viewer?.show(mesh, m, [0, sides, base, inside, inside + 3 * outer.cols]);
    outline.body(silhouette(outer));
    const [[left, right]] = silhouette({ ...outer, rows: 1 }), cm = (v) => (v / 10).toFixed(1);
    $('facts').innerHTML = [
      [`${cm(m.size[0])} × ${cm(m.size[1])} × ${cm(m.size[2])} cm`, 'overall size, waves included'],
      [`${cm(right - left)} cm`, tipAngle(outer, m.weightAt) < 8 ? 'base, may tip over' : 'base width'],
      [`${Math.min(45, Math.ceil(m.overhang))}°`, 'steepest overhang'],
      [`${Math.round((m.volume / 1000) * 1.24)} g`, 'hollow, in PLA'],
    ].map(([a, b]) => `<span><b>${a}</b>${b}</span>`).join('');
    $('eased').textContent = outer.eased > 0.4
      ? 'Parts of this vase were softened to stay within 45°. Longer waves and less sway keep more depth.' : '';
  });
}

const colours = Object.entries(COLOURS).map(([name, stops], colour) => {
  const b = document.createElement('button');
  b.type = 'button'; b.title = name; b.setAttribute('aria-label', name);
  b.innerHTML = `<i style="background:linear-gradient(0deg,${stops})"></i>`;
  b.addEventListener('click', () => { set({ colour }); commit(); });
  $('colours').append(b);
  return b;
});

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
  if (storeShelf([{ code, picture }, ...shelf])) $('status').textContent = 'Saved in this browser.';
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

show('design'); save(); sync(); render(); drawShelf();
