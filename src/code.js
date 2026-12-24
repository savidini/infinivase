// A design code: every setting of a vase as one line of text.
// "IV1" then one base 36 number per setting (four decimals kept, colours as they are), then a check value.
// To add a setting later, append it to ORDER. Older codes then use its default.
// 'colour' is a slot from the first version. It is always 0 in new codes.
import { CHOICES, HANDLES, clean } from './params.js';

const ORDER = [
  'height', 'width', 'foot', 'belly', 'bellyAt', 'neck', 'neckAt', 'rim', 'ground',
  'formSeed', 'lumps', 'lopsided', 'sway',
  'pattern', 'seed', 'intensity', 'count', 'stretch', 'twist', 'wild', 'crest', 'calmBase', 'calmRim',
  'wall', 'floor', 'colour', 'drag',
  'kind', 'finish', 'c1', 'c2', 'c3', 'c4', 'c5', 'repeats', 'turn', 'layers', 'layerHeight',
];
const scale = (k) => (/^c\d$/.test(k) ? 1 : 1e4);

function check(text) {
  let h = 7;
  for (const c of text) h = (h * 31 + c.charCodeAt(0)) % 1679616;
  return h.toString(36).padStart(4, '0');
}

export function toCode(settings) {
  const p = clean(settings), out = ['IV1'];
  const put = (v, by = 1e4) => out.push(Math.round(v * by).toString(36));
  for (const k of ORDER) {
    if (CHOICES[k]) put(Object.keys(CHOICES[k]).indexOf(p[k]));
    else if (k === 'drag') p.drag.flat().forEach((v) => put(v));
    else put(p[k] ?? 0, scale(k));
  }
  const body = out.join('.');
  return `${body}.${check(body)}`;
}

/** Settings from a code, or null if it is not a complete one. Spaces, line breaks and text around it are fine. */
export function fromCode(text) {
  const found = text.replace(/\s+/g, '').match(/IV1((?:\.-?[0-9a-z]+)+)\.([0-9a-z]{4})(?![0-9a-z.])/);
  if (!found || check(`IV1${found[1]}`) !== found[2]) return null;
  const values = found[1].slice(1).split('.').map((v) => parseInt(v, 36)), p = {};
  let i = 0;
  for (const k of ORDER) {
    if (i >= values.length) break;
    if (CHOICES[k]) p[k] = Object.keys(CHOICES[k])[values[i++] / 1e4];
    else if (k === 'drag') p.drag = Array.from({ length: HANDLES }, () => [values[i++] / 1e4, values[i++] / 1e4]);
    else p[k] = values[i++] / scale(k);
  }
  return clean(p);
}
