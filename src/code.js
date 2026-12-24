// A design code: every setting of a vase as one line of text.
// "IV1" then one base 36 number per setting (four decimals kept), then a check value.
// To add a setting later, append it to ORDER. Older codes then use its default.
import { DEFAULTS, HANDLES, PATTERNS, clean } from './params.js';

const ORDER = [
  'height', 'width', 'foot', 'belly', 'bellyAt', 'neck', 'neckAt', 'rim', 'ground',
  'formSeed', 'lumps', 'lopsided', 'sway',
  'pattern', 'seed', 'intensity', 'count', 'stretch', 'twist', 'wild', 'crest', 'calmBase', 'calmRim',
  'wall', 'floor', 'colour', 'drag',
];
const KINDS = Object.keys(PATTERNS);

function check(text) {
  let h = 7;
  for (const c of text) h = (h * 31 + c.charCodeAt(0)) % 1679616;
  return h.toString(36).padStart(4, '0');
}

export function toCode(settings) {
  const p = clean(settings), out = ['IV1'];
  const put = (v) => out.push(Math.round(v * 1e4).toString(36));
  for (const k of ORDER) {
    if (k === 'pattern') put(KINDS.indexOf(p.pattern));
    else if (k === 'drag') p.drag.flat().forEach(put);
    else put(p[k]);
  }
  const body = out.join('.');
  return `${body}.${check(body)}`;
}

/** Settings from a code, or null if it is not a complete one. Spaces, line breaks and text around it are fine. */
export function fromCode(text) {
  const found = text.replace(/\s+/g, '').match(/IV1((?:\.-?[0-9a-z]+)+)\.([0-9a-z]{4})(?![0-9a-z.])/);
  if (!found || check(`IV1${found[1]}`) !== found[2]) return null;
  const values = found[1].slice(1).split('.').map((v) => parseInt(v, 36) / 1e4), p = { ...DEFAULTS };
  let i = 0;
  for (const k of ORDER) {
    if (i >= values.length) break;
    if (k === 'pattern') p.pattern = KINDS[values[i++]];
    else if (k === 'drag') p.drag = Array.from({ length: HANDLES }, () => [values[i++], values[i++]]);
    else p[k] = values[i++];
  }
  return clean(p);
}
