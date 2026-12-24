// Writes meshes as binary STL and as 3MF, both in millimetres, and finds the design code in such a file again.
// 3MF: the code is in the Description. STL: it is spread over the two spare bytes that follow each triangle,
// because the header is too short and slicers reject extra data at the end.

export function toSTL({ positions: v, indices: t }, code = '') {
  const n = t.length / 3, buf = new ArrayBuffer(84 + n * 50), d = new DataView(buf);
  new Uint8Array(buf).set(new TextEncoder().encode('infinivase, millimetres, design code in the attribute bytes'));
  d.setUint32(80, n, true);
  for (let i = 0, o = 84; i < n; i++, o += 50) {
    const [a, b, c] = [t[i * 3] * 3, t[i * 3 + 1] * 3, t[i * 3 + 2] * 3];
    const u = [0, 1, 2].map((k) => v[b + k] - v[a + k]), w = [0, 1, 2].map((k) => v[c + k] - v[a + k]);
    const m = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
    const l = Math.hypot(...m) || 1;
    for (let k = 0; k < 3; k++) {
      d.setFloat32(o + k * 4, m[k] / l, true);
      d.setFloat32(o + 12 + k * 4, v[a + k], true);
      d.setFloat32(o + 24 + k * 4, v[b + k], true);
      d.setFloat32(o + 36 + k * 4, v[c + k], true);
    }
  }
  for (let i = 0; i < code.length; i++) d.setUint8(attribute(i >> 1) + (i & 1), code.charCodeAt(i));
  return new Uint8Array(buf);
}
const attribute = (triangle) => 84 + triangle * 50 + 48;

const TABLE = Uint32Array.from({ length: 256 }, (_, n) => {
  for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1;
  return n;
});
function crc32(bytes) {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) c = TABLE[(c ^ bytes[i]) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

async function deflate(bytes) {
  const stream = new Blob([bytes]).stream().pipeThrough(new CompressionStream('deflate-raw'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

async function zip(files) {
  const enc = new TextEncoder(), parts = [], index = [];
  let at = 0;
  const add = (list, bytes) => { list.push(bytes); return bytes.length; };
  for (const [name, text] of files) {
    const path = enc.encode(name), raw = enc.encode(text), data = await deflate(raw), crc = crc32(raw);
    // Fields shared by the local header and the index entry.
    const common = new DataView(new ArrayBuffer(26));
    [[0, 20], [4, 8], [8, 0x21]].forEach(([o, x]) => common.setUint16(o, x, true));
    common.setUint32(10, crc, true); common.setUint32(14, data.length, true); common.setUint32(18, raw.length, true);
    common.setUint16(22, path.length, true);
    const shared = new Uint8Array(common.buffer), start = at;
    at += add(parts, Uint8Array.of(0x50, 0x4b, 3, 4)) + add(parts, shared) + add(parts, path) + add(parts, data);
    const tail = new DataView(new ArrayBuffer(14));
    tail.setUint32(10, start, true);
    index.push(Uint8Array.of(0x50, 0x4b, 1, 2, 20, 0), shared, new Uint8Array(tail.buffer), path);
  }
  const size = index.reduce((s, b) => s + b.length, 0), end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, files.length, true); end.setUint16(10, files.length, true);
  end.setUint32(12, size, true); end.setUint32(16, at, true);
  const all = [...parts, ...index, new Uint8Array(end.buffer)];
  const out = new Uint8Array(all.reduce((s, b) => s + b.length, 0));
  let o = 0;
  for (const b of all) { out.set(b, o); o += b.length; }
  return out;
}

export async function to3MF({ positions: v, indices: t }, code = '') {
  const x = [];
  for (let i = 0; i < v.length; i += 3) x.push(`<vertex x="${v[i].toFixed(4)}" y="${v[i + 1].toFixed(4)}" z="${v[i + 2].toFixed(4)}"/>`);
  x.push('</vertices><triangles>');
  for (let i = 0; i < t.length; i += 3) x.push(`<triangle v1="${t[i]}" v2="${t[i + 1]}" v3="${t[i + 2]}"/>`);
  const head = '<?xml version="1.0" encoding="UTF-8"?>\n';
  return zip([
    ['[Content_Types].xml', `${head}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/></Types>`],
    ['_rels/.rels', `${head}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="r1" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel" Target="/3D/3dmodel.model"/></Relationships>`],
    ['3D/3dmodel.model', `${head}<model unit="millimeter" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02"><metadata name="Title">infinivase</metadata><metadata name="Description">Design code: ${code}</metadata><resources><object id="1" type="model"><mesh><vertices>${x.join('')}</triangles></mesh></object></resources><build><item objectid="1"/></build></model>`],
  ]);
}

/** The part of an STL or 3MF file that holds the design code, as text. Empty if it is neither. */
export async function codeText(bytes) {
  const d = new DataView(bytes.buffer, bytes.byteOffset, bytes.length);
  if (bytes.length > 22 && d.getUint32(0, true) === 0x04034b50) return modelStart(bytes, d);
  const n = bytes.length >= 84 ? d.getUint32(80, true) : 0;
  if (!n || bytes.length !== attribute(n - 1) + 2) return '';
  let text = '';
  for (let i = 0; i < Math.min(n, 1000); i++) text += String.fromCharCode(bytes[attribute(i)], bytes[attribute(i) + 1]);
  return text;
}

/** The beginning of the model in a 3MF, which is a zip file. Metadata comes before the mesh. */
async function modelStart(bytes, d) {
  let end = bytes.length - 22;
  while (end > 0 && d.getUint32(end, true) !== 0x06054b50) end--;
  for (let at = d.getUint32(end + 16, true), left = d.getUint16(end + 10, true); left > 0; left--) {
    const [name, extra, comment] = [28, 30, 32].map((o) => d.getUint16(at + o, true));
    if (/\.model$/i.test(new TextDecoder().decode(bytes.subarray(at + 46, at + 46 + name)))) {
      const start = d.getUint32(at + 42, true), from = start + 30 + d.getUint16(start + 26, true) + d.getUint16(start + 28, true);
      const data = bytes.subarray(from, from + d.getUint32(at + 20, true));
      return new TextDecoder().decode(d.getUint16(at + 10, true) ? await inflateStart(data, 65536) : data.subarray(0, 65536));
    }
    at += 46 + name + extra + comment;
  }
  return '';
}

async function inflateStart(data, limit) {
  const reader = new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();
  const out = new Uint8Array(limit);
  let size = 0;
  while (size < limit) {
    const { done, value } = await reader.read();
    if (done) break;
    out.set(value.subarray(0, limit - size), size);
    size += value.length;
  }
  reader.cancel().catch(() => {});
  return out.subarray(0, size);
}
