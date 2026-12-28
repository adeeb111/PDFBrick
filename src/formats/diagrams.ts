// Diagrams from other drawing tools, opened as editable Draw pages: draw.io / diagrams.net files (.drawio, .dio, and
// the PNG and SVG pictures draw.io saves with the diagram inside), Excalidraw scenes, SVG pictures and Mermaid
// flowcharts. Shapes become boxes, connectors become lines that stay attached, labels become text; what has no match
// (a custom stencil) comes in as its nearest plain shape and is counted, and a look or a link that Draw has no place for
// (a shadow, a gradient, a web address) is named: nothing is dropped without a word.
import { Inflate, strFromU8 } from 'fflate';
import { fromBase64 } from '../rebuild/ooxml';
import { namedLetter } from '../text/entities';
import { Left } from '../draw/left';
import type { DPage, DBox, DLink, DText, DInk, Shape } from '../draw/model';

/** lost: pages of the file that could not be read (told on its first page). told: what of the whole file
 *  was not kept, in words (on its first page too) */
export interface DiagramPage { name: string; w: number; h: number; page: DPage; skipped: number; lost?: number; told?: string }
export const blank = (): DPage => ({ boxes: [], texts: [], notes: [], links: [], ink: [], tables: [], pics: [], frames: [], covers: [] });
const MARGIN = 40;
/** The refusal for a file that declares XML entities of its own (they can grow to gigabytes inside the parser). */
export const ENTITIES = 'it declares its own XML entities, which PDFBrick does not read';
let seq = 0;
export const nid = (p: string) => `${p}${Date.now().toString(36)}${(seq++).toString(36)}`;
/* a letter written as its number: &#233; or &#xE9; */
/* (a number that is no letter, or half of a pair, stays as written) */
const letter = (all: string, n: string) => { const v = /^x/i.test(n) ? parseInt(n.slice(1), 16) : Number(n); return v > 0 && v <= 0x10ffff && !(v >= 0xd800 && v <= 0xdfff) ? String.fromCodePoint(v) : all; };
/** A named HTML entity (&copy; &mdash; &apos; …) as its letter, as a browser reads it; unknown names stay as written. */
export const named = (all: string, name: string): string => namedLetter(name) ?? all;
const plain = (html: string) => html.replace(/<br\s*\/?>/gi, '\n').replace(/<\/(div|p|li)>/gi, '\n').replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#(x[0-9a-f]+|\d+);/gi, letter)
  .replace(/&(?!amp;)([a-z][a-z0-9]{1,31});/gi, named).replace(/&amp;/g, '&').replace(/\n{2,}/g, '\n').trim();
/** An opacity given as 0 to 100 (draw.io's opacity, fillOpacity and strokeOpacity, Excalidraw's opacity) as the
 *  Draw model keeps it: left out when solid or unreadable. */
export const opOf = (...pcts: (string | number | undefined)[]): { op?: number } => {
  const v = pcts.reduce<number>((t, x) => { const n = Number(x); return x === undefined || x === '' || !Number.isFinite(n) ? t : t * Math.min(1, Math.max(0, n / 100)); }, 1);
  return v < 1 ? { op: Math.round(v * 100) / 100 } : {};
};
export const colour = (c: string | undefined) => (c && /^#[0-9a-f]{3,8}$/i.test(c) ? c.slice(0, 7).toUpperCase() : undefined);

/** The longest side a PDF page can have (14,400 pt, 5 m). */
const LONGEST = 14400;
/** Moves everything so the drawing starts at the margin, and sizes the page round it (at least A4 across; a drawing
 *  larger than any page is made smaller as a whole). */
export function fit(p: DPage, name: string, skipped: number, reach: { x: number; y: number }[] = []): DiagramPage {
  let L = Infinity, T = Infinity, R = -Infinity, B = -Infinity;
  /* (and within a billion points: a drawing from -1e308 to 1e308 is infinitely wide, and scaling it by 0 gave a page
     NaN wide; found by tests/fuzz) */
  const ok = (v: number) => (Number.isFinite(v) ? Math.max(-1e9, Math.min(1e9, v)) : 0);
  const see = (x: number, y: number) => { L = Math.min(L, ok(x)); R = Math.max(R, ok(x)); T = Math.min(T, ok(y)); B = Math.max(B, ok(y)); };
  for (const b of p.boxes) { b.w = ok(b.w); b.h = ok(b.h); see(b.x - b.w / 2, b.y - b.h / 2); see(b.x + b.w / 2, b.y + b.h / 2); }
  for (const t of p.texts) { see(t.x, t.y - (t.size ?? 12)); see(t.x + t.text.length * (t.size ?? 12) * 0.55, t.y); }
  for (const k of p.ink) for (const [x, y] of k.pts) see(x, y);
  for (const pc of p.pics) { pc.w = ok(pc.w); pc.h = ok(pc.h); see(pc.x, pc.y); see(pc.x + pc.w, pc.y + pc.h); }
  /* (a link that goes far round the boxes: up to 15 points into the margin, never off the page) */
  const over = MARGIN - 15;
  for (const q of reach) { L = Math.min(L, q.x + over); R = Math.max(R, q.x - over); T = Math.min(T, q.y + over); B = Math.max(B, q.y - over); }
  if (L > R) { L = 0; T = 0; R = 595; B = 842; }
  const k = Math.min(1, (LONGEST - 2 * MARGIN) / Math.max(R - L, B - T, 1));
  const X = (x: number) => (ok(x) - L) * k + MARGIN, Y = (y: number) => (ok(y) - T) * k + MARGIN;
  for (const b of p.boxes) { b.x = X(b.x); b.y = Y(b.y); if (k < 1) { b.w *= k; b.h *= k; if (b.fs) b.fs *= k; } }
  for (const t of p.texts) { t.x = X(t.x); t.y = Y(t.y); if (k < 1) t.size = (t.size ?? 12) * k; }
  for (const i of p.ink) for (const q of i.pts) { q[0] = X(q[0]); q[1] = Y(q[1]); q[2] *= k; }
  for (const pc of p.pics) { pc.x = X(pc.x); pc.y = Y(pc.y); pc.w *= k; pc.h *= k; }
  return { name, w: Math.max(595, Math.ceil((R - L) * k + 2 * MARGIN)), h: Math.max(420, Math.ceil((B - T) * k + 2 * MARGIN)), page: p, skipped };
}

// ---------------------------------------------------------------- draw.io
/** Unpacked, up to 100 MB: a small file made to unpack to gigabytes is refused. */
function unpack(b: Uint8Array): Uint8Array {
  const parts: Uint8Array[] = []; let n = 0;
  const z = new Inflate(x => { n += x.length; if (n > 100_000_000) throw new Error('the diagram unpacks to more than 100 MB'); parts.push(x); });
  for (let i = 0; i < b.length; i += 65536) z.push(b.subarray(i, i + 65536), i + 65536 >= b.length);
  const out = new Uint8Array(n); let at = 0;
  for (const x of parts) { out.set(x, at); at += x.length; }
  return out;
}
/** The diagram XML a draw.io file carries: plain, or compressed (base64, raw deflate, then URL-encoded). */
function diagramXml(d: Element): string | null {
  const model = d.getElementsByTagName('mxGraphModel')[0];
  if (model) return new XMLSerializer().serializeToString(model);
  const packed = (d.textContent ?? '').trim(); if (!packed) return null;
  try {
    const bin = fromBase64(packed); if (!bin) return null;
    return decodeURIComponent(strFromU8(unpack(bin)));
  } catch { return null; }
}
/** The mxfile inside a .drawio file, or inside the PNG (a zTXt/tEXt "mxfile" chunk) or SVG (its content attribute) that
 *  draw.io saves with the diagram in it. */
export function mxfileOf(bytes: Uint8Array): string | null {
  const head = strFromU8(bytes.subarray(0, 8)), isPng = bytes[0] === 0x89 && head.includes('PNG');
  if (isPng) {
    for (let i = 8; i + 8 < bytes.length;) {
      const len = (bytes[i] << 24 | bytes[i + 1] << 16 | bytes[i + 2] << 8 | bytes[i + 3]) >>> 0, type = strFromU8(bytes.subarray(i + 4, i + 8));
      if (type === 'tEXt' || type === 'zTXt') {
        const data = bytes.subarray(i + 8, i + 8 + len), z = data.indexOf(0), key = strFromU8(data.subarray(0, z));
        if (key === 'mxfile') {
          // (a damaged diagram inside the picture is said in words, not in the unpacker's)
          try {
            const raw = type === 'zTXt' ? strFromU8(unpack(data.subarray(z + 2))) : strFromU8(data.subarray(z + 1), true);
            return decodeURIComponent(raw);
          } catch (e) { if (/100 MB/.test((e as Error).message)) throw e; throw new Error('the diagram in it is damaged'); }
        }
      }
      i += 12 + len;
    }
    return null;
  }
  const text = strFromU8(bytes);
  if (/^\s*<svg\b/i.test(text.replace(/^\s*<\?xml[^>]*>/, '')) || /<svg\b/i.test(text.slice(0, 2000))) {
    /* (the picture's own content attribute, holding a diagram: any other "content" in the file is not draw.io's) */
    const m = /<svg\b(?:[^>"']|"[^"]*"|'[^']*')*?\scontent=(?:"([^"]*)"|'([^']*)')/i.exec(text); if (!m) return null;
    const x = (m[1] ?? m[2]).replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#(x[0-9a-f]+|\d+);/gi, letter).replace(/&amp;/g, '&');
    return /<mxfile\b|<mxGraphModel\b/.test(x) ? x : null;
  }
  return /<mxfile\b|<mxGraphModel\b/.test(text) ? text : null;
}

const styleOf = (s: string) => { const o: Record<string, string> = {}; for (const part of s.split(';')) { const i = part.indexOf('='); if (i > 0) o[part.slice(0, i)] = part.slice(i + 1); else if (part) o[part] = '1'; } return o; };

/** Every page of a draw.io file. */
export function readDrawio(xml: string): DiagramPage[] {
  if (/<!ENTITY/i.test(xml)) throw new Error(ENTITIES);
  const doc = new DOMParser().parseFromString(xml, 'application/xml');
  if (doc.getElementsByTagName('parsererror').length) throw new Error('this is not a draw.io diagram');
  const diagrams = [...doc.getElementsByTagName('diagram')];
  const models = diagrams.length ? diagrams.map(d => ({ name: d.getAttribute('name') ?? 'Page', xml: diagramXml(d), packed: !!d.textContent?.trim() })) : [{ name: 'Page-1', xml, packed: false }];
  const out: DiagramPage[] = [], left = new Left();
  let lost = 0;
  for (const m of models) {
    if (!m.xml) { if (m.packed) lost++; continue; }
    if (/<!ENTITY/i.test(m.xml)) throw new Error(ENTITIES);
    const g = new DOMParser().parseFromString(m.xml, 'application/xml');
    const cells = [...g.getElementsByTagName('mxCell')], inside = new Map<string, Element[]>();
    for (const x of cells) { const of = x.getAttribute('parent') ?? '', l = inside.get(of); if (l) l.push(x); else inside.set(of, [x]); }
    /* (a shape given a link, a tooltip or data stands inside an <object> or <UserObject>, which then holds its id and
       its words) */
    const holder = (c: Element) => (c.parentElement && /^(object|UserObject)$/.test(c.parentElement.tagName) ? c.parentElement : c);
    const idOf = (c: Element) => holder(c).getAttribute('id') ?? c.getAttribute('id') ?? '';
    const wordsOf = (c: Element) => { const h = holder(c), v = (h === c ? c.getAttribute('value') : h.getAttribute('label') ?? c.getAttribute('value')) ?? ''; return plain(h !== c && h.getAttribute('placeholders') === '1' ? v.replace(/%([\w .-]+)%/g, (all, k: string) => h.getAttribute(k) ?? all) : v); };
    /* the shape's own data: every attribute of its <object> that is not draw.io's */
    const dataOf = (c: Element): Record<string, string> => { const h = holder(c); return h === c ? {} : Object.fromEntries([...h.attributes].filter(a => !/^(id|label|placeholders|link|tooltip|tags|xmlns)$/.test(a.name) && a.value.trim()).map(a => [a.name, plain(a.value)])); };
    /* what a shape or line has that Draw has no place for */
    const missed = (c: Element, st: Record<string, string>, box: boolean) => {
      const h = holder(c); if (h.getAttribute('link')) left.add('web'); if (h.getAttribute('tooltip')) left.add('tip');
      if (st.shadow === '1') left.add('shadow'); if (st.gradientColor && st.gradientColor !== 'none') left.add('shade');
      if (box && ((Number(st.rotation) || 0) % 360 || st.flipH === '1' || st.flipV === '1' || (st.direction && st.direction !== 'east'))) left.add('turned');
      if (box && st.dashed === '1' && st.strokeColor !== 'none') left.add('dash'); if (box && st.strokeWidth && Number(st.strokeWidth) !== 1 && st.strokeColor !== 'none') left.add('width');
    };
    const byId = new Map(cells.map(c => [idOf(c), c]));
    const p = blank(); let skipped = 0;
    const ids = new Map<string, string>();
    const spots = new Map<string, [number, number]>();
    /* a cell inside a group or container is placed relative to it */
    const origin = (c: Element | undefined): [number, number] => {
      let x = 0, y = 0;
      /* (however deep; a group inside itself is followed once) */
      for (const seen = new Set<Element>(); c && !seen.has(c);) {
        seen.add(c);
        const par = byId.get(c.getAttribute('parent') ?? '');
        if (!par || par.getAttribute('vertex') !== '1') break;
        const geo = par.getElementsByTagName('mxGeometry')[0];
        x += Number(geo?.getAttribute('x') ?? 0); y += Number(geo?.getAttribute('y') ?? 0); c = par;
      }
      return [x, y];
    };
    for (const c of cells) {
      if (c.getAttribute('vertex') !== '1') continue;
      const st = styleOf(c.getAttribute('style') ?? ''), geo = c.getElementsByTagName('mxGeometry')[0];
      if (!geo) continue;
      const parent = byId.get(c.getAttribute('parent') ?? '');
      /* a label on a line belongs to the line */
      if (parent?.getAttribute('edge') === '1') continue;
      const [ox, oy] = origin(c);
      /* relative geometry: x and y are shares of the parent's size (0.5 is halfway across), then an offset in points */
      const pg = geo.getAttribute('relative') === '1' && parent?.getAttribute('vertex') === '1' ? parent.getElementsByTagName('mxGeometry')[0] : undefined;
      const off = pg ? [...geo.getElementsByTagName('mxPoint')].find(q => q.getAttribute('as') === 'offset') : undefined;
      const gx = Number(geo.getAttribute('x') ?? 0), gy = Number(geo.getAttribute('y') ?? 0);
      const x = (pg ? gx * Number(pg.getAttribute('width') ?? 0) + Number(off?.getAttribute('x') ?? 0) : gx) + ox, y = (pg ? gy * Number(pg.getAttribute('height') ?? 0) + Number(off?.getAttribute('y') ?? 0) : gy) + oy;
      const w = Number(geo.getAttribute('width') ?? 80), h = Number(geo.getAttribute('height') ?? 40);
      /* a line may join a text or a picture too: their middles, for drawing it */
      spots.set(idOf(c), [x + w / 2, y + h / 2]);
      /* a hidden shape stays hidden, and a group is only what holds its shapes together */
      let up: Element | undefined = c, hidden = false;
      for (let k = 0; up && k < 50; k++) { if (up.getAttribute('visible') === '0') hidden = true; up = byId.get(up.getAttribute('parent') ?? ''); }
      if (hidden) continue;
      const label = wordsOf(c);
      if (st.group === '1' && !label && !st.strokeColor && !st.fillColor) continue;
      missed(c, st, true);
      const bare = () => { if (Object.keys(dataOf(c)).length) left.add('data'); };
      if (st.text === '1' || (st.strokeColor === 'none' && st.fillColor === 'none')) {
        bare(); if (Number(st.fontStyle) & 2 && label) left.add('italic');
        if (label) p.texts.push({ id: nid('DT:'), text: label, x, y: y + Math.min(h, (Number(st.fontSize) || 12) * 1.2), size: Number(st.fontSize) || 12, ...(colour(st.fontColor) ? { color: colour(st.fontColor) } : {}), b: (Number(st.fontStyle) & 1) === 1, ...opOf(st.opacity, st.textOpacity) } as DText);
        continue;
      }
      if (st.shape === 'image' || st.image) {
        bare();
        let src = st.image ?? '';
        /* draw.io writes data:image/png,BASE64 without ";base64" */
        src = src.replace(/^data:image\/(png|jpeg|jpg|gif|svg\+xml),(?!.*;base64)/, (_w, k: string) => `data:image/${k === 'jpg' ? 'jpeg' : k};base64,`);
        if (/^data:image\//.test(src)) { p.pics.push({ id: nid('DP:'), x, y, w, h, src }); ids.set(idOf(c), ''); }
        else skipped++;
        /* its words stand under it, as draw.io draws them */
        if (label) { const size = Number(st.fontSize) || 12; p.texts.push({ id: nid('DT:'), text: label, x: x + w / 2 - label.length * size * 0.26, y: y + h + size * 1.3, size, ...(colour(st.fontColor) ? { color: colour(st.fontColor) } : {}) }); }
        continue;
      }
      const shape: Shape = st.ellipse === '1' || st.shape === 'ellipse' || st.shape === 'doubleEllipse' ? 'circle' : st.rhombus === '1' || st.shape === 'rhombus' ? 'diamond' : st.shape === 'cloud' ? 'cloud' : st.shape === 'parallelogram' ? 'slant' : 'box';
      if (st.shape && !['ellipse', 'doubleEllipse', 'rhombus', 'cloud', 'parallelogram', 'rectangle', 'label', 'swimlane', 'process'].includes(st.shape)) skipped++;
      const id = nid('DB:'), props = dataOf(c), bits = Number(st.fontStyle), ink = colour(st.fontColor);
      /* (as PDFBrick writes them, the data also stands under the words) */
      const rows = label.split('\n'), named = Object.entries(props);
      for (let i = named.length - 1; i >= 0 && rows.length; i--) { const [k, v] = named[i], last = rows[rows.length - 1], own = last.slice(0, last.length - v.length - 2); if (last !== `${own}: ${v}` || (own !== k && own.replace(/[^\p{L}\p{N}_.-]/gu, '_') !== k)) break; named[i][0] = own; rows.pop(); }
      ids.set(idOf(c), id);
      p.boxes.push({ id, text: rows.join('\n'), shape, x: x + w / 2, y: y + h / 2, w, h, ...(colour(st.strokeColor) ? { color: colour(st.strokeColor) } : {}), ...(colour(st.fillColor) ? { fill: colour(st.fillColor) } : {}), ...(Number(st.fontSize) ? { fs: Number(st.fontSize) } : {}), ...(st.fontStyle !== undefined && Number.isFinite(bits) ? { b: (bits & 1) === 1, ...(bits & 2 ? { i: true } : {}) } : {}), ...(ink ? { tc: ink } : {}), ...(named.length ? { props: Object.fromEntries(named) } : {}), ...opOf(st.opacity, colour(st.fillColor) ? st.fillOpacity : st.strokeOpacity) } as DBox);
    }
    for (const c of cells) {
      if (c.getAttribute('edge') !== '1') continue;
      const st = styleOf(c.getAttribute('style') ?? ''), cid = idOf(c);
      const labels = [wordsOf(c), ...(inside.get(cid) ?? []).map(x => wordsOf(x))].filter(Boolean);
      const a = ids.get(c.getAttribute('source') ?? ''), b = ids.get(c.getAttribute('target') ?? '');
      missed(c, st, false); if (Object.keys(dataOf(c)).length) left.add('data');
      const dash = st.dashed !== '1' ? '' as const : /^1 /.test(st.dashPattern ?? '') ? 'dot' as const : 'dash' as const, wide = Math.min(40, Number(st.strokeWidth)) || 0;
      const end = st.endArrow !== 'none', start = !!st.startArrow && st.startArrow !== 'none';
      if (a && b) {
        if (c.getElementsByTagName('Array')[0]?.getElementsByTagName('mxPoint').length) left.add('bends');
        p.links.push({ id: nid('DL:'), a, b, ...(labels.length ? { label: labels.join(' ') } : {}), ...(colour(st.strokeColor) ? { color: colour(st.strokeColor) } : {}), dash, arrow: end && start ? 'both' : end ? 'to' : start ? 'from' : '', curve: /orthogonal|elbow/i.test(st.edgeStyle ?? '') ? 'elbow' : '', ...(wide > 0 ? { width: wide } : {}), ...opOf(st.opacity, st.strokeOpacity) } as DLink);
        continue;
      }
      /* a line not joined to two shapes: drawn as it is, from its points */
      const geo = c.getElementsByTagName('mxGeometry')[0], [ox, oy] = origin(c);
      const pt = (as: string) => { const e = [...(geo?.getElementsByTagName('mxPoint') ?? [])].find(x => x.getAttribute('as') === as); return e ? [Number(e.getAttribute('x') ?? 0) + ox, Number(e.getAttribute('y') ?? 0) + oy] as [number, number] : null; };
      const mids = [...(geo?.getElementsByTagName('Array')[0]?.getElementsByTagName('mxPoint') ?? [])].map(e => [Number(e.getAttribute('x') ?? 0) + ox, Number(e.getAttribute('y') ?? 0) + oy] as [number, number]);
      const centre = (id?: string) => { const bx = p.boxes.find(x => x.id === id); return bx ? [bx.x, bx.y] as [number, number] : null; };
      const s = centre(a) ?? spots.get(c.getAttribute('source') ?? '') ?? pt('sourcePoint'), e = centre(b) ?? spots.get(c.getAttribute('target') ?? '') ?? pt('targetPoint');
      if (!s || !e) { skipped++; continue; }
      p.ink.push({ id: nid('K:'), col: colour(st.strokeColor) ?? '#16181D', kind: end ? 'arrow' : 'pen', straight: true, ...(dash ? { dash } : {}), ...opOf(st.opacity, st.strokeOpacity), pts: [s, ...mids, e].map(([x, y]) => [x, y, wide || 1.5]) } as DInk);
      if (labels.length) p.texts.push({ id: nid('DT:'), text: labels.join(' '), x: (s[0] + e[0]) / 2 + 4, y: (s[1] + e[1]) / 2 - 4, size: 11 } as DText);
    }
    out.push(fit(p, m.name, skipped));
  }
  if (!out.length) throw new Error(lost ? 'the diagram in it is damaged' : 'the diagram has no pages');
  if (lost) out[0].lost = lost;
  if (left.told) out[0].told = left.told;
  return out;
}

// ---------------------------------------------------------------- Excalidraw
interface XEl { id: string; type: string; opacity?: number; x: number; y: number; width: number; height: number; strokeColor?: string; backgroundColor?: string; text?: string; fontSize?: number; points?: [number, number][]; startBinding?: { elementId: string } | null; endBinding?: { elementId: string } | null; endArrowhead?: string | null; startArrowhead?: string | null; strokeStyle?: string; containerId?: string | null; isDeleted?: boolean; boundElements?: { id: string; type: string }[] | null }
/** An Excalidraw scene (.excalidraw, or the JSON it copies): rectangles, ellipses, diamonds, arrows and lines, text,
 *  free-hand strokes. */
export function readExcalidraw(json: string): DiagramPage[] {
  let scene: { type?: string; elements?: XEl[] } | null;
  try { scene = JSON.parse(json) as typeof scene; } catch { throw new Error('this is not an Excalidraw scene'); }
  if (!scene || !Array.isArray(scene.elements)) throw new Error('this is not an Excalidraw scene');
  /* (an element or a point that is not there, null in the file, is passed over) */
  /* past 20,000 elements the rest are left out, and counted */
  const live = scene.elements.filter(e => e && typeof e === 'object' && !e.isDeleted), els = live.slice(0, 20000), p = blank(); let skipped = live.length - els.length;
  const xy = (q: unknown): q is [number, number] => Array.isArray(q) && q.length >= 2;
  for (const e of els) if (Array.isArray(e.points)) e.points = e.points.filter(xy); else if (e.points != null) e.points = undefined;
  const ids = new Map<string, string>();
  const col = (c?: string) => (c && c !== 'transparent' ? colour(c) : undefined);
  const inside = new Map<string, string>();
  /* (text whose shape is gone stands by itself) */
  const holders = new Set(els.filter(e => ['rectangle', 'ellipse', 'diamond', 'arrow', 'line'].includes(e.type)).map(e => e.id)), held = (e: XEl) => !!e.containerId && holders.has(e.containerId);
  for (const e of els) if (e.type === 'text' && held(e)) inside.set(e.containerId!, e.text ?? '');
  for (const e of els) {
    if (e.type === 'rectangle' || e.type === 'ellipse' || e.type === 'diamond') {
      const id = nid('DB:'); ids.set(e.id, id);
      p.boxes.push({ id, text: inside.get(e.id) ?? '', shape: e.type === 'ellipse' ? 'circle' : e.type === 'diamond' ? 'diamond' : 'box', x: e.x + e.width / 2, y: e.y + e.height / 2, w: Math.abs(e.width), h: Math.abs(e.height), ...(col(e.strokeColor) ? { color: col(e.strokeColor) } : {}), ...(col(e.backgroundColor) ? { fill: col(e.backgroundColor) } : {}), ...opOf(e.opacity) } as DBox);
    } else if (e.type === 'text' && !held(e)) p.texts.push({ id: nid('DT:'), text: e.text ?? '', x: e.x, y: e.y + (e.fontSize ?? 20), size: Math.round((e.fontSize ?? 20) * 0.75), ...(col(e.strokeColor) ? { color: col(e.strokeColor) } : {}), ...opOf(e.opacity) } as DText);
    else if (e.type === 'freedraw' && e.points?.length) p.ink.push({ id: nid('K:'), col: col(e.strokeColor) ?? '#16181D', kind: 'pen', ...opOf(e.opacity), pts: e.points.map(([x, y]) => [e.x + x, e.y + y, 2]) } as DInk);
    else if (e.type !== 'arrow' && e.type !== 'line' && e.type !== 'text') skipped++;
  }
  for (const e of els) {
    if (e.type !== 'arrow' && e.type !== 'line') continue;
    const a = ids.get(e.startBinding?.elementId ?? ''), b = ids.get(e.endBinding?.elementId ?? '');
    const end = e.type === 'arrow' ? e.endArrowhead !== null : !!e.endArrowhead, start = !!e.startArrowhead;
    const label = inside.get(e.id);
    if (a && b) { p.links.push({ id: nid('DL:'), a, b, ...(label ? { label } : {}), dash: e.strokeStyle === 'dashed' || e.strokeStyle === 'dotted' ? 'dash' : '', arrow: end && start ? 'both' : end ? 'to' : start ? 'from' : '', ...opOf(e.opacity) } as DLink); continue; }
    /* a stroke has its head at its end only: one with a head at its start alone is drawn the other way round */
    if (e.points?.length) { const pts = e.points.map(([x, y]) => [e.x + x, e.y + y, 1.5]); p.ink.push({ id: nid('K:'), col: col(e.strokeColor) ?? '#16181D', kind: end || start ? 'arrow' : 'pen', straight: true, ...opOf(e.opacity), pts: start && !end ? pts.reverse() : pts } as DInk); }
    /* (a line not joined to two shapes keeps its words, at its middle) */
    if (label && e.points?.length) { const q = e.points[Math.floor(e.points.length / 2)], z = e.points[Math.ceil(e.points.length / 2) - 1]; p.texts.push({ id: nid('DT:'), text: label, x: e.x + (q[0] + z[0]) / 2 + 4, y: e.y + (q[1] + z[1]) / 2 - 4, size: 11 } as DText); }
  }
  return [fit(p, 'Excalidraw', skipped)];
}

// ---------------------------------------------------------------- SVG
export { readSvgShapes, pathPoints } from './svg-shapes';

// ---------------------------------------------------------------- Mermaid
/** A Mermaid flowchart or sequence diagram (.mmd, .mermaid) laid out as a drawing. */
export async function readMermaid(text: string): Promise<DiagramPage[]> {
  const M = await import('../draw/mermaid');
  if (!M.looksLikeMermaid(text)) throw new Error('only Mermaid flowcharts (graph or flowchart) and sequence diagrams open here');
  const clip = M.mermaidDrawing(text, 300, 300);
  const { linkRoute, routeCtx } = await import('../draw/display'), ctx = routeCtx(clip.page);
  return [{ ...fit(structuredClone(clip.page), 'Mermaid', 0, clip.page.links.flatMap(l => linkRoute(clip.page, l, ctx)?.pts ?? [])), ...(clip.told ? { told: clip.told } : {}) }];
}
