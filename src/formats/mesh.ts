// 3D models (STL, OBJ, glTF binary) read into one triangle mesh, and drawn into pixels with a small z-buffer
// renderer: no WebGL and no library, so a picture of the model can go into a page, a drawing or a PNG anywhere.
import { t } from '../i18n/i18n';
export interface Mesh { pos: Float32Array; tri: Uint32Array; name: string; /** parts made of lines or points (a GLB can hold them), not drawn */ notDrawn?: number;
  /** triangles left out because the file is damaged there (an ASCII STL facet without three good corners) */ skipped?: number;
  /** the file ends early (an ASCII STL with no endsolid line): triangles after the cut are missing */ cut?: boolean }
export const MAX_TRIS = 2_000_000;

const tooBig = () => new Error(t('more than {n} million triangles', { n: (MAX_TRIS / 1e6).toFixed(0) }));

export function readMesh(name: string, bytes: Uint8Array): Mesh {
  if (/\.stl$/i.test(name)) return stl(bytes, name);
  if (/\.obj$/i.test(name)) return obj(new TextDecoder().decode(bytes), name);
  if (/\.glb$/i.test(name)) return glb(bytes, name);
  throw new Error(t('not a 3D model this reads (STL, OBJ or GLB)'));
}

function stl(b: Uint8Array, name: string): Mesh {
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const n = b.length >= 84 ? dv.getUint32(80, true) : 0;
  // binary when the size matches the triangle count (an ASCII file can start with "solid" either way)
  // an ASCII STL starts "solid" and lists facets; its bytes 80–83 can look like a binary count by chance
  const ascii = /^\s*solid\b/i.test(new TextDecoder().decode(b.subarray(0, 80))) && /facet\s+normal/i.test(new TextDecoder().decode(b.subarray(0, 1024)));
  if (!ascii && b.length >= 84 && 84 + n * 50 === b.length) {
    if (n > MAX_TRIS) throw tooBig();
    const pos = new Float32Array(n * 9);
    for (let i = 0; i < n; i++) for (let k = 0; k < 9; k++) pos[i * 9 + k] = dv.getFloat32(84 + i * 50 + 12 + k * 4, true);
    return { pos, tri: seq(n * 3), name };
  }
  // read facet by facet: one damaged vertex line leaves out its own triangle, never shifts every later one onto the
  // wrong corners
  const src = new TextDecoder().decode(b), v: number[] = [], facets = /facet\b([\s\S]*?)\bendfacet\b/gi, vert = /vertex\s+(\S+)\s+(\S+)\s+(\S+)/g;
  let skipped = 0, read = 0;
  for (let f; (f = facets.exec(src));) {
    read++;
    const p: number[] = [];
    for (let m; (m = vert.exec(f[1]));) p.push(+m[1], +m[2], +m[3]);
    vert.lastIndex = 0;
    if (p.length !== 9 || p.some(x => !Number.isFinite(x))) { skipped++; continue; }
    v.push(...p);
    if (v.length > MAX_TRIS * 9) throw tooBig();
  }
  // a facet opened but never closed, or no endsolid line: the file is cut short
  const opened = (src.match(/\bfacet\s+normal\b/gi) ?? []).length;
  const cut = opened > read || !/\bendsolid\b/i.test(src.slice(-4096));
  if (!v.length) throw new Error(cut ? t('no whole triangles in it (the file is cut short)') : t('no triangles in it'));
  return { pos: Float32Array.from(v), tri: seq(v.length / 3), name, ...(skipped ? { skipped } : {}), ...(cut ? { cut: true } : {}) };
}

function obj(src: string, name: string): Mesh {
  const v: number[] = [], f: number[] = [];
  for (const raw of src.split(/\r?\n/)) {
    // a # starts a comment, also at the end of a vertex or face line
    const line = raw.replace(/#.*/, '');
    // any white space after v and f (a tab, as some exporters write)
    if (/^\s*v\s/.test(line)) {
      const p = line.trim().split(/\s+/); v.push(+p[1], +p[2], +p[3]);
      if (v.length > MAX_TRIS * 9) throw tooBig();
    }
    else if (/^\s*f\s/.test(line)) {
      const n = v.length / 3, ix = line.trim().split(/\s+/).slice(1).map(s => { const i = parseInt(s, 10); return i < 0 ? n + i : i - 1; });
      for (let k = 1; k + 1 < ix.length; k++) f.push(ix[0], ix[k], ix[k + 1]);   /* a polygon as a fan of triangles */
      if (f.length > MAX_TRIS * 3) throw tooBig();
    }
  }
  if (!f.length) throw new Error(t('no faces in it'));
  const nv = v.length / 3;
  if (f.some(i => !(i >= 0 && i < nv))) throw new Error(t('a face points at a vertex that is not there'));
  // a vertex line without three numbers keeps its place in the count (later faces still point right), and the
  // triangles that use it are left out and counted, as a damaged STL facet is
  const bad = (i: number) => !(Number.isFinite(v[i * 3]) && Number.isFinite(v[i * 3 + 1]) && Number.isFinite(v[i * 3 + 2]));
  const kept: number[] = []; let skipped = 0;
  for (let k = 0; k < f.length; k += 3) { if (bad(f[k]) || bad(f[k + 1]) || bad(f[k + 2])) skipped++; else kept.push(f[k], f[k + 1], f[k + 2]); }
  if (!kept.length) throw new Error(t('no faces in it'));
  return { pos: Float32Array.from(v, x => (Number.isFinite(x) ? x : 0)), tri: Uint32Array.from(kept), name, ...(skipped ? { skipped } : {}) };
}

type GL = { meshes?: { primitives: { attributes: { POSITION?: number }; indices?: number; mode?: number }[] }[]; accessors: { bufferView?: number; byteOffset?: number; componentType: number; count: number; type: string; sparse?: { count: number; indices: { bufferView: number; byteOffset?: number; componentType: number }; values: { bufferView: number; byteOffset?: number } } }[];
  bufferViews: { buffer: number; byteOffset?: number; byteLength: number; byteStride?: number }[]; nodes?: { mesh?: number; matrix?: number[]; translation?: number[]; scale?: number[]; rotation?: number[]; children?: number[] }[];
  scenes?: { nodes: number[] }[]; scene?: number };

function glb(b: Uint8Array, name: string): Mesh {
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  if (b.length < 20 || dv.getUint32(0, true) !== 0x46546C67) throw new Error(t('not a glTF binary (.glb) file'));
  let at = 12, json: GL | null = null, bin: Uint8Array | null = null;
  while (at + 8 <= b.length) {
    const len = dv.getUint32(at, true), type = dv.getUint32(at + 4, true), body = b.subarray(at + 8, at + 8 + len);
    // (the parser's own words would quote the damaged bytes)
    if (type === 0x4E4F534A) { try { json = JSON.parse(new TextDecoder().decode(body)) as GL; } catch { throw new Error(t("the model's description is damaged (the file may be cut short)")); } }
    else if (type === 0x004E4942) bin = body;
    at += 8 + len;
  }
  if (!json || !bin) throw new Error(t('the model data is missing'));
  const G = json, B = bin;
  /** count items of comps numbers each, from a buffer view (into `out` from item 0) */
  const damaged = () => new Error(t('the file looks damaged or cut short'));
  /** a count from the file: a whole number, and never more items than a model may hold */
  const items = (count: number) => { if (!(Number.isInteger(count) && count >= 0)) throw damaged(); if (count > MAX_TRIS * 3) throw tooBig(); return count; };
  const read = (view: number | undefined, offset: number, type: number, count: number, comps: number) => {
    const bv = G.bufferViews?.[view ?? -1];
    if (!bv) throw new Error(t('the model uses data this does not read (compressed)'));
    // a GLB carries one data block; a view of another buffer (an outside file) cannot be read from it
    if ((bv.buffer ?? 0) !== 0) throw new Error(t('the model keeps part of its data in another file, which a GLB alone does not hold'));
    const size = ({ 5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4 } as Record<number, number>)[type];
    if (!size) throw new Error(t('the model uses a number type this does not read'));
    const stride = bv.byteStride || comps * size, base = (bv.byteOffset ?? 0) + offset;
    // the last item must lie inside the data block: checked before any room is made for the items
    items(count);
    if (count && !(base >= 0 && base + (count - 1) * stride + comps * size <= B.byteLength)) throw damaged();
    const out = new Float64Array(count * comps);
    const d = new DataView(B.buffer, B.byteOffset, B.byteLength);
    for (let i = 0; i < count; i++) for (let c = 0; c < comps; c++) {
      const o = base + i * stride + c * size;
      out[i * comps + c] = type === 5126 ? d.getFloat32(o, true) : type === 5125 ? d.getUint32(o, true) : type === 5123 ? d.getUint16(o, true)
        : type === 5122 ? d.getInt16(o, true) : type === 5121 ? d.getUint8(o) : d.getInt8(o);
    }
    return out;
  };
  const acc = (i: number) => {
    const a = G.accessors?.[i];
    if (!a) throw damaged();
    const comps = ({ SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 } as Record<string, number>)[a.type] ?? 1;
    // with no view of its own, an accessor starts as zeros (a sparse one then sets some of them)
    const out = a.bufferView == null ? new Float64Array(items(a.count) * comps) : read(a.bufferView, a.byteOffset ?? 0, a.componentType, a.count, comps);
    // a sparse accessor changes some items of its base: which ones, then their new values
    if (a.sparse) {
      const n = a.sparse.count, at = read(a.sparse.indices.bufferView, a.sparse.indices.byteOffset ?? 0, a.sparse.indices.componentType, n, 1);
      const vals = read(a.sparse.values.bufferView, a.sparse.values.byteOffset ?? 0, a.componentType, n, comps);
      for (let k = 0; k < n; k++) { const j = at[k]; if (!(j >= 0 && j < a.count)) throw new Error(t('the model is damaged (a change points past its data)')); out.set(vals.subarray(k * comps, k * comps + comps), j * comps); }
    }
    return out;
  };
  let notDrawn = 0;
  const pos: number[] = [], tri: number[] = [];
  const add = (mi: number, m: number[]) => {
    for (const p of G.meshes?.[mi]?.primitives ?? []) {
      // triangles are drawn; lines and points (modes 0 to 3) are counted, so the viewer can say they are not shown
      if (p.attributes.POSITION == null) continue;
      // triangle strips (5) and fans (6) are surfaces too, turned into plain triangles
      const mode = p.mode ?? 4;
      if (mode < 4 || mode > 6) { if (mode < 4) notDrawn++; continue; }
      const P = acc(p.attributes.POSITION), base = pos.length / 3;
      if (pos.length + P.length > MAX_TRIS * 9) throw tooBig();
      for (let i = 0; i < P.length; i += 3) { const x = P[i], y = P[i + 1], z = P[i + 2]; pos.push(m[0] * x + m[4] * y + m[8] * z + m[12], m[1] * x + m[5] * y + m[9] * z + m[13], m[2] * x + m[6] * y + m[10] * z + m[14]); }
      const I = p.indices != null ? acc(p.indices) : Float64Array.from({ length: P.length / 3 }, (_, i) => i);
      if (mode === 4) for (let i = 0; i + 2 < I.length; i += 3) tri.push(base + I[i], base + I[i + 1], base + I[i + 2]);
      /* a strip: each new point makes a triangle with the two before it, every other one turned to keep the facing */
      else if (mode === 5) for (let i = 0; i + 2 < I.length; i++) tri.push(...(i % 2 ? [I[i + 1], I[i], I[i + 2]] : [I[i], I[i + 1], I[i + 2]]).map(k => base + k));
      else for (let i = 1; i + 1 < I.length; i++) tri.push(base + I[0], base + I[i], base + I[i + 1]);
      if (tri.length > MAX_TRIS * 3) throw tooBig();
    }
  };
  /* (a few parts that name each other twice, over and over, would be walked for hours) */
  let walked = 0;
  const walk = (ni: number, parent: number[], depth: number) => {
    const n = G.nodes?.[ni]; if (!n || depth > 32) return;
    if (++walked > 300_000) throw tooBig();
    const m = mul(parent, local(n));
    if (n.mesh != null) add(n.mesh, m);
    n.children?.forEach(c => walk(c, m, depth + 1));
  };
  const roots = G.scenes?.[G.scene ?? 0]?.nodes;
  if (roots?.length) roots.forEach(r => walk(r, I4, 0)); else G.meshes?.forEach((_, i) => add(i, I4));
  if (!tri.length) throw new Error(notDrawn ? t('it holds only lines or points, and only surfaces (triangles) are drawn') : t('no triangles in it'));
  return { pos: Float32Array.from(pos), tri: Uint32Array.from(tri), name, ...(notDrawn ? { notDrawn } : {}) };
}
const I4 = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
function local(n: { matrix?: number[]; translation?: number[]; scale?: number[]; rotation?: number[] }) {
  if (n.matrix?.length === 16) return n.matrix;
  const [x, y, z, w] = n.rotation ?? [0, 0, 0, 1], [sx, sy, sz] = n.scale ?? [1, 1, 1], [tx, ty, tz] = n.translation ?? [0, 0, 0];
  return [(1 - 2 * (y * y + z * z)) * sx, 2 * (x * y + z * w) * sx, 2 * (x * z - y * w) * sx, 0, 2 * (x * y - z * w) * sy, (1 - 2 * (x * x + z * z)) * sy, 2 * (y * z + x * w) * sy, 0,
    2 * (x * z + y * w) * sz, 2 * (y * z - x * w) * sz, (1 - 2 * (x * x + y * y)) * sz, 0, tx, ty, tz, 1];
}
const mul = (a: number[], b: number[]) => Array.from({ length: 16 }, (_, i) => { const c = (i / 4) | 0, r = i % 4; let s = 0; for (let k = 0; k < 4; k++) s += a[k * 4 + r] * b[c * 4 + k]; return s; });
const seq = (n: number) => { const t = new Uint32Array(n); for (let i = 0; i < n; i++) t[i] = i; return t; };

/** Size and centre of a mesh, for the info panel and for framing it. */
export function bounds(m: Mesh) {
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  // a vertex that is not a number (a damaged file) is left out of the size, so it cannot hide the whole model
  for (let i = 0; i < m.pos.length; i += 3) { if (!(Number.isFinite(m.pos[i]) && Number.isFinite(m.pos[i + 1]) && Number.isFinite(m.pos[i + 2]))) continue; for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], m.pos[i + k]); hi[k] = Math.max(hi[k], m.pos[i + k]); } }
  for (let k = 0; k < 3; k++) if (lo[k] > hi[k]) { lo[k] = 0; hi[k] = 0; }
  return { lo, hi, size: hi.map((h, k) => h - lo[k]), centre: hi.map((h, k) => (h + lo[k]) / 2) };
}

export interface View { yaw: number; pitch: number; zoom: number }
export const DEFAULT_VIEW: View = { yaw: -0.6, pitch: 0.45, zoom: 1 };

/** The model drawn into W x H RGBA pixels: flat shading lit from the viewer's upper left, a z-buffer for depth.
 *  every: draw one triangle in that many (a quick preview while the model is turned). */
export function render(m: Mesh, W: number, H: number, v: View, color = [31, 95, 214], every = 1): Uint8ClampedArray {
  const px = new Uint8ClampedArray(W * H * 4), zb = new Float32Array(W * H).fill(Infinity);
  const { centre, size } = bounds(m), r = Math.max(...size) / 2 || 1, k = (Math.min(W, H) * 0.42 * v.zoom) / (r * 1.25);
  const cy = Math.cos(v.yaw), sy = Math.sin(v.yaw), cp = Math.cos(v.pitch), sp = Math.sin(v.pitch);
  const n = m.pos.length / 3, X = new Float32Array(n), Y = new Float32Array(n), Z = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const x = m.pos[i * 3] - centre[0], y = m.pos[i * 3 + 1] - centre[1], z = m.pos[i * 3 + 2] - centre[2];
    // turn about the up axis, then look down on it from the front (pitch); z (up in most CAD and STL files) points up
    // the screen, and d is the distance from the viewer: smaller is nearer
    const x1 = x * cy - y * sy, y1 = x * sy + y * cy, z2 = z * cp + y1 * sp, d = y1 * cp - z * sp;
    X[i] = W / 2 + x1 * k; Y[i] = H / 2 - z2 * k; Z[i] = d;
  }
  const L = norm([-0.45, 0.55, -0.7]);
  for (let t = 0; t < m.tri.length; t += 3 * every) {
    const a = m.tri[t], b = m.tri[t + 1], c = m.tri[t + 2];
    const ax = X[a], ay = Y[a], bx = X[b], by = Y[b], cx = X[c], cy2 = Y[c];
    // the face's normal in view space, for its shade (either side faces the light: models are often not closed)
    const ux = bx - ax, uy = by - ay, uz = (Z[b] - Z[a]) * k, vx = cx - ax, vy = cy2 - ay, vz = (Z[c] - Z[a]) * k;
    const N = norm([uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx]);
    const lit = 0.28 + 0.72 * Math.abs(N[0] * L[0] + N[1] * L[1] + N[2] * L[2]);
    const R = color[0] * lit + 40 * (1 - lit), Gc = color[1] * lit + 40 * (1 - lit), Bc = color[2] * lit + 48 * (1 - lit);
    const area = (bx - ax) * (cy2 - ay) - (by - ay) * (cx - ax);
    if (!area) continue;
    const x0 = Math.max(0, Math.floor(Math.min(ax, bx, cx))), x1 = Math.min(W - 1, Math.ceil(Math.max(ax, bx, cx)));
    const y0 = Math.max(0, Math.floor(Math.min(ay, by, cy2))), y1 = Math.min(H - 1, Math.ceil(Math.max(ay, by, cy2)));
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const pxx = x + 0.5, pyy = y + 0.5;
      const w0 = ((bx - pxx) * (cy2 - pyy) - (by - pyy) * (cx - pxx)) / area, w1 = ((cx - pxx) * (ay - pyy) - (cy2 - pyy) * (ax - pxx)) / area, w2 = 1 - w0 - w1;
      if (w0 < 0 || w1 < 0 || w2 < 0) continue;
      const z = w0 * Z[a] + w1 * Z[b] + w2 * Z[c], i = y * W + x;
      if (z >= zb[i]) continue;
      zb[i] = z; px[i * 4] = R; px[i * 4 + 1] = Gc; px[i * 4 + 2] = Bc; px[i * 4 + 3] = 255;
    }
  }
  return px;
}
const norm = (v: number[]) => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
