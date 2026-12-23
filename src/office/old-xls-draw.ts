// The charts and pictures of an Excel 97-2003 sheet as parts of an .xlsx: each chart a real one (its kind, titles, legend,
// colours and the cells it follows), each picture its own file. The records are Microsoft's own ([MS-XLS] 2.2.3, [MS-ODRAW]).
import { strToU8 } from 'fflate';
import { blipFile } from './metafile';

export interface R { id: number; b: Uint8Array; v: DataView }
/** Where something stands: its first and last cell, and how far into each (in 1024ths of the width, 256ths of the height). */
type Box = [number, number, number, number, number, number, number, number];
export interface Tools { esc(s: string): string; text(r: R, o: number, n: number): string; formula(b: Uint8Array): string; rk(n: number): number }
/** What a sheet's records said of its drawings: the drawing's own bytes, and which object came after how many of them. */
export interface Seen { bytes: Uint8Array[]; objects: { at: number; kind: number; chart?: R[] }[] }

const join = (l: Uint8Array[]) => { const o = new Uint8Array(l.reduce((a, b) => a + b.length, 0)); let q = 0; for (const b of l) { o.set(b, q); q += b.length; } return o; };
/** The records of a drawing from `a` to `z`, those that hold others opened. */
function each(b: Uint8Array, a: number, z: number, f: (type: number, inst: number, at: number, end: number) => boolean | void, deep = 0): void {
  const v = new DataView(b.buffer, b.byteOffset, b.length);
  while (a + 8 <= z) { const vi = v.getUint16(a, true), type = v.getUint16(a + 2, true), e = Math.min(z, a + 8 + v.getUint32(a + 4, true)); if (!f(type, vi >> 4, a + 8, e) && (vi & 15) === 15 && deep < 12) each(b, a + 8, e, f, deep + 1); a = e; }
}
/** The pictures the workbook keeps, in their order. */
export function pictureStore(group: Uint8Array[]): ({ ext: string; b: Uint8Array } | null)[] {
  const b = join(group), out: ({ ext: string; b: Uint8Array } | null)[] = [];
  each(b, 0, b.length, (type, _i, at, end) => { if (type !== 0xf007) return; let got: { ext: string; b: Uint8Array } | null = null; if (end - at > 44) each(b, at + 36 + b[at + 33], end, (t, inst, a, z) => { got ??= blipFile(t, inst, b.subarray(a, z)); return true; }); out.push(got); return true; });
  return out;
}

interface Ser { name: string; nameRef: string; cat: string; val: string; size: string; group: number; colour?: string; line?: string; child: boolean; vals: Map<number, string>; cats: Map<number, string>; catText: boolean; /** single slices or columns with a colour of their own */ points: Map<number, string>; none?: boolean }
/** The colours Excel 97 gives series that have none: filled ones, and lines. */
const FILLS = '9999FF 993366 FFFFCC CCFFFF 660066 FF8080 0066CC CCCCFF 000080 FF00FF FFFF00 00FFFF 800080 800000 008080 0000FF'.split(' '), INKS = '000080 FF00FF FFFF00 00FFFF 800080 800000 008080 0000FF 00CCFF 69FFFF E0FFE0 FFFF80 A6CAF0 DD9CB3 B38FEE E3E3E3'.split(' ');
/** One chart as its .xlsx part, or null when nothing in it can be drawn. */
export function chartPart(recs: R[], T: Tools): string | null {
  const ser: Ser[] = [], groups: { n: number; id: number; r: R; axes: number }[] = [], stack: number[] = [], titles = ['', '', '', '']; let axes = 0, last = 0, now: Ser | null = null, part = -1, said = '', legend = -1, labels = false, look = -1, dot = -1, index = 0, dataFor = 0;
  for (const r of recs) try {
    const { id, b, v } = r, u = (o: number) => (o + 2 <= b.length ? v.getUint16(o, true) : 0);
    if (id === 0x1033) { stack.push(last); continue; } if (id === 0x1034) { const was = stack.pop(); if (was === 0x1003) now = null; if (was === 0x1006) look = -1; continue; } last = id; const inside = stack.at(-1);
    if (id === 0x1003) { now = { name: '', nameRef: '', cat: '', val: '', size: '', group: 0, child: false, vals: new Map(), cats: new Map(), points: new Map(), catText: u(0) !== 1 }; ser.push(now); }
    else if (id === 0x1051) { part = b[0]; if (now && inside === 0x1003) { let f = ''; const n = u(6); if (b[1] === 2 && n) try { f = T.formula(b.subarray(8, 8 + n)).replace(/([!:])\$?([A-Z]{1,3})\$?(\d+)(?![\w'])/g, (_m, p, c, q) => `${p}$${c}$${q}`); /* (a chart's cells never move) */ } catch { /* its kept values stay */ } if (part === 0) now.nameRef = f; else if (part === 1) now.val = f; else if (part === 2) now.cat = f; else if (part === 3) now.size = f; } }
    else if (id === 0x100d) { const s = b[2] ? T.text(r, 3, b[2]) : ''; if (now && inside === 0x1003) { if (part === 0) now.name = s; } else said = s; }
    else if (id === 0x1025) said = ''; else if (id === 0x1027) { const k = u(0); if (k >= 1 && k <= 3 && said) titles[k] ||= said; said = ''; }
    else if (id === 0x1045 && now) now.group = u(0); else if (id === 0x104a && now) now.child = true;
    else if (id === 0x1006) { look = u(2); dot = u(0) === 0xffff ? -1 : u(0); } else if (id === 0x100a && inside === 0x1006 && ser[look]) { if (!(u(10) & 1) && u(8)) { const c = hex(v.getUint32(0, true)); if (dot < 0) ser[look].colour = c; else ser[look].points.set(dot, c); } }
    else if (id === 0x1007 && inside === 0x1006 && ser[look] && dot < 0) { if (!(u(8) & 1)) { if (u(4) === 5) ser[look].none = true; else ser[look].line = hex(v.getUint32(0, true)); } }
    else if (id === 0x100c) labels ||= !!(u(0) & 3); else if (id === 0x1015) legend = b[16]; else if (id === 0x1041) axes = u(0);
    else if (id === 0x1014) index = u(18); else if ([0x1017, 0x1018, 0x1019, 0x101a, 0x101b, 0x103e, 0x103f, 0x1040, 0x1061].includes(id)) groups.push({ n: index, id, r, axes });
    else if (id === 0x1065) dataFor = u(0);
    else if ((id === 0x203 || id === 0x204 || id === 0x27e || id === 0x205) && dataFor) { const s = ser[u(2)], into = dataFor === 1 ? s?.vals : dataFor === 2 ? s?.cats : undefined; if (into) { if (id === 0x204) { into.set(u(0), T.text(r, 8, u(6))); if (dataFor === 2) s.catText = true; } else if (id !== 0x205) into.set(u(0), String(id === 0x203 ? v.getFloat64(6, true) : T.rk(v.getInt32(6, true)))); } }
  } catch { /* (one record cut off: the others are read) */ }
  const own = ser.filter(s => !s.child && (s.val || s.vals.size)); if (!own.length || !groups.length) return null;
  const pts = (m: Map<number, string>, tag: 'num' | 'str') => { const l = [...m].filter(([i, x]) => i < 32000 && (tag === 'str' || Number.isFinite(Number(x)))).sort((a, z) => a[0] - z[0]); return `${tag === 'num' ? '<c:formatCode>General</c:formatCode>' : ''}<c:ptCount val="${l.length ? l[l.length - 1][0] + 1 : 0}"/>${l.map(([i, x]) => `<c:pt idx="${i}"><c:v>${T.esc(x)}</c:v></c:pt>`).join('')}`; };
  const data = (f: string, m: Map<number, string>, tag: 'num' | 'str') => (f ? `<c:${tag}Ref><c:f>${T.esc(f)}</c:f>${m.size ? `<c:${tag}Cache>${pts(m, tag)}</c:${tag}Cache>` : ''}</c:${tag}Ref>` : `<c:${tag}Lit>${pts(m, tag)}</c:${tag}Lit>`);
  const words = (s: string) => `<c:title><c:tx><c:rich><a:bodyPr/><a:p><a:r><a:rPr lang="en-US"/><a:t>${T.esc(s)}</a:t></a:r></a:p></c:rich></c:tx><c:overlay val="0"/></c:title>`;
  let body = '', order = 0; const used = new Map<number, 'cat' | 'xy'>(), dl = labels ? '<c:dLbls><c:showLegendKey val="0"/><c:showVal val="1"/><c:showCatName val="0"/><c:showSerName val="0"/><c:showPercent val="0"/><c:showBubbleSize val="0"/></c:dLbls>' : ''; let flat = false;
  for (const g of groups) {
    const mine = own.filter(s => s.group === g.n || (groups.length === 1)); if (!mine.length) continue; const u = (o: number) => (o + 2 <= g.r.b.length ? g.r.v.getUint16(o, true) : 0), xy = g.id === 0x101b, bubble = xy && !!(u(4) & 1), pie = g.id === 0x1019 || g.id === 0x1061, donut = g.id === 0x1019 && u(2) > 0, bar = g.id === 0x1017, area = g.id === 0x101a, radar = g.id === 0x103e || g.id === 0x1040;
    const list = mine.map(s => { const k = order++, solid = (c: string) => `<a:solidFill><a:srgbClr val="${c}"/></a:solidFill>`, filled = bar || area || g.id === 0x1040 || bubble, ink = s.line ?? INKS[k % 16], count = Math.min(200, Math.max(s.vals.size, s.cats.size, ...s.points.keys(), 0));
      /* (every colour is written out: the file has no theme to take one from) */
      const sp = pie ? '' : filled ? `<c:spPr>${solid(s.colour ?? FILLS[k % 16])}${s.line ? `<a:ln>${solid(s.line)}</a:ln>` : ''}</c:spPr>` : `<c:spPr><a:ln w="19050">${s.none ? '<a:noFill/>' : solid(ink)}</a:ln></c:spPr>`, mark = filled || pie ? '' : `<c:marker><c:symbol val="${['diamond', 'square', 'triangle', 'circle'][k % 4]}"/><c:size val="5"/><c:spPr>${solid(ink)}</c:spPr></c:marker>`;
      const dots = pie || (bar && s.points.size) ? (pie ? Array.from({ length: count }, (_, i) => i) : [...s.points.keys()].sort((a, z) => a - z)).map(i => `<c:dPt><c:idx val="${i}"/>${bar ? '<c:invertIfNegative val="0"/>' : ''}<c:bubble3D val="0"/><c:spPr>${solid(s.points.get(i) ?? FILLS[i % 16])}</c:spPr></c:dPt>`).join('') : '';
      const name = s.nameRef ? `<c:tx><c:strRef><c:f>${T.esc(s.nameRef)}</c:f>${s.name ? `<c:strCache><c:ptCount val="1"/><c:pt idx="0"><c:v>${T.esc(s.name)}</c:v></c:pt></c:strCache>` : ''}</c:strRef></c:tx>` : s.name ? `<c:tx><c:v>${T.esc(s.name)}</c:v></c:tx>` : '', cats = s.cat || s.cats.size ? data(s.cat, s.cats, xy && !s.catText ? 'num' : s.cats.size && ![...s.cats.values()].some(x => !Number.isFinite(Number(x))) ? 'num' : 'str') : '';
      return `<c:ser><c:idx val="${k}"/><c:order val="${k}"/>${name}${sp}${bar || bubble ? '<c:invertIfNegative val="0"/>' : ''}${mark}${dots}${dl}${xy ? `${cats ? `<c:xVal>${cats}</c:xVal>` : ''}<c:yVal>${data(s.val, s.vals, 'num')}</c:yVal>${bubble && s.size ? `<c:bubbleSize>${data(s.size, new Map(), 'num')}</c:bubbleSize>` : ''}` : `${cats ? `<c:cat>${cats}</c:cat>` : ''}<c:val>${data(s.val, s.vals, 'num')}</c:val>`}${g.id === 0x1018 || (xy && !bubble) ? '<c:smooth val="0"/>' : ''}</c:ser>`; }).join('');
    const st = bar ? u(4) >> 1 : u(0), group = st & 2 ? 'percentStacked' : st & 1 ? 'stacked' : bar ? 'clustered' : 'standard', ids = `<c:axId val="${g.axes ? 113 : 111}"/><c:axId val="${g.axes ? 114 : 112}"/>`; if (!pie) used.set(g.axes ? 1 : 0, xy ? 'xy' : 'cat');
    if (bar) { flat ||= !!(u(4) & 1); body += `<c:barChart><c:barDir val="${u(4) & 1 ? 'bar' : 'col'}"/><c:grouping val="${group}"/><c:varyColors val="0"/>${list}<c:gapWidth val="${Math.min(500, u(2))}"/>${st & 3 ? '<c:overlap val="100"/>' : ''}${ids}</c:barChart>`; }
    else if (g.id === 0x1018 || g.id === 0x103f) body += `<c:lineChart><c:grouping val="${g.id === 0x103f ? 'standard' : group}"/><c:varyColors val="0"/>${list}<c:marker val="1"/>${ids}</c:lineChart>`;
    else if (area) body += `<c:areaChart><c:grouping val="${group}"/><c:varyColors val="0"/>${list}${ids}</c:areaChart>`;
    else if (radar) body += `<c:radarChart><c:radarStyle val="${g.id === 0x1040 ? 'filled' : 'marker'}"/><c:varyColors val="0"/>${list}${ids}</c:radarChart>`;
    else if (pie) body += donut ? `<c:doughnutChart><c:varyColors val="1"/>${list}<c:firstSliceAng val="${u(0) % 361}"/><c:holeSize val="${Math.max(10, Math.min(90, u(2)))}"/></c:doughnutChart>` : `<c:pieChart><c:varyColors val="1"/>${list}<c:firstSliceAng val="${g.id === 0x1019 ? u(0) % 361 : 0}"/></c:pieChart>`;
    else if (bubble) body += `<c:bubbleChart><c:varyColors val="0"/>${list}${ids}</c:bubbleChart>`; else body += `<c:scatterChart><c:scatterStyle val="lineMarker"/><c:varyColors val="0"/>${list}${ids}</c:scatterChart>`;
  }
  if (!body) return null;
  for (const [k, kind] of [...used].sort((a, z) => a[0] - z[0])) {
    const [a, z] = k ? [113, 114] : [111, 112], low = flat ? 'l' : 'b', side = flat ? (k ? 't' : 'b') : k ? 'r' : 'l', head = (id: number, hide: boolean, pos: string) => `<c:axId val="${id}"/><c:scaling><c:orientation val="minMax"/></c:scaling><c:delete val="${hide ? 1 : 0}"/><c:axPos val="${pos}"/>`, tail = '<c:numFmt formatCode="General" sourceLinked="1"/><c:majorTickMark val="out"/><c:minorTickMark val="none"/><c:tickLblPos val="nextTo"/>';
    body += `<c:${kind === 'xy' ? 'valAx' : 'catAx'}>${head(a, !!k, low)}${!k && titles[3] ? words(titles[3]) : ''}${tail}<c:crossAx val="${z}"/><c:crosses val="autoZero"/></c:${kind === 'xy' ? 'valAx' : 'catAx'}><c:valAx>${head(z, false, side)}${k ? '' : `<c:majorGridlines/>${titles[2] ? words(titles[2]) : ''}`}${tail}<c:crossAx val="${a}"/><c:crosses val="${k ? 'max' : 'autoZero'}"/></c:valAx>`;
  }
  const at = ['b', 'tr', 't', 'r', 'l'][legend] ?? 'r';
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<c:chartSpace xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><c:chart>${titles[1] ? words(titles[1]) : ''}<c:autoTitleDeleted val="${titles[1] ? 0 : 1}"/><c:plotArea><c:layout/>${body}</c:plotArea>${legend >= 0 ? `<c:legend><c:legendPos val="${at}"/><c:overlay val="0"/></c:legend>` : ''}<c:plotVisOnly val="1"/><c:dispBlanksAs val="gap"/></c:chart></c:chartSpace>`;
}
const hex = (n: number) => [n & 255, (n >> 8) & 255, (n >> 16) & 255].map(x => x.toString(16).padStart(2, '0')).join('').toUpperCase();

/** A sheet's drawing and its parts, written into `files`; `sizes`: a column's width and a row's height in pixels. */
export function sheetDrawing(n: number, seen: Seen, store: ({ ext: string; b: Uint8Array } | null)[], files: Record<string, Uint8Array>, T: Tools, sizes: { w(c: number): number; h(r: number): number }, left: Set<string>): { made: boolean; types: string[]; exts: Set<string> } {
  const b = join(seen.bytes), v = new DataView(b.buffer), shapes: { end: number; box?: Box; pib: number }[] = [], types: string[] = [], exts = new Set<string>(), rels: string[] = [], RT = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships', E = (x: number) => Math.round(x * 9525);
  each(b, 0, b.length, (type, _i, at, end) => { if (type !== 0xf004) return; const s: { end: number; box?: Box; pib: number } = { end, pib: 0 }; each(b, at, end, (t, inst, a, z) => { if (t === 0xf010 && z - a >= 18) s.box = [1, 2, 3, 4, 5, 6, 7, 8].map(k => v.getUint16(a + k * 2, true)) as Box; if (t === 0xf00b) for (let k = 0; k < inst && a + k * 6 + 6 <= z; k++) if ((v.getUint16(a + k * 6, true) & 0x3fff) === 0x104) s.pib = v.getUint32(a + k * 6 + 2, true); return true; }); shapes.push(s); return true; });
  let body = '', id = 1;
  for (const o of seen.objects) {
    /* (an object's own record follows the drawing's record of its shape) */
    const s = o.at < 0 ? undefined : shapes.findLast(q => q.end <= o.at), box: Box | undefined = o.at < 0 ? [0, 0, 0, 0, 12, 0, 30, 0] : s?.box; if (!box) { left.add(o.kind === 5 ? 'charts' : 'pictures'); continue; }
    let inner = ''; const rid = `rId${rels.length + 1}`, nv = (what: string) => `<xdr:cNvPr id="${++id}" name="${what} ${id - 1}"/>`;
    if (o.kind === 5) {
      const xml = o.chart ? chartPart(o.chart, T) : null; if (!xml) { left.add('charts'); continue; } const name = `chart${n}_${rels.length + 1}.xml`; files[`xl/charts/${name}`] = strToU8(xml); types.push(`<Override PartName="/xl/charts/${name}" ContentType="application/vnd.openxmlformats-officedocument.drawingml.chart+xml"/>`); rels.push(`<Relationship Id="${rid}" Type="${RT}/chart" Target="../charts/${name}"/>`);
      inner = `<xdr:graphicFrame macro=""><xdr:nvGraphicFramePr>${nv('Chart')}<xdr:cNvGraphicFramePr/></xdr:nvGraphicFramePr><xdr:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/></xdr:xfrm><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/chart"><c:chart xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" r:id="${rid}"/></a:graphicData></a:graphic></xdr:graphicFrame>`;
    } else {
      const p = store[(s?.pib ?? 0) - 1]; if (!p) { left.add('pictures'); continue; } const name = `image${s!.pib}.${p.ext}`; files[`xl/media/${name}`] = p.b; exts.add(p.ext); rels.push(`<Relationship Id="${rid}" Type="${RT}/image" Target="../media/${name}"/>`);
      inner = `<xdr:pic><xdr:nvPicPr>${nv('Picture')}<xdr:cNvPicPr><a:picLocks noChangeAspect="1"/></xdr:cNvPicPr></xdr:nvPicPr><xdr:blipFill><a:blip r:embed="${rid}"/><a:stretch><a:fillRect/></a:stretch></xdr:blipFill><xdr:spPr><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></xdr:spPr></xdr:pic>`;
    }
    const end = (c: number, dx: number, r: number, dy: number) => `<xdr:col>${c}</xdr:col><xdr:colOff>${E((dx / 1024) * sizes.w(c))}</xdr:colOff><xdr:row>${r}</xdr:row><xdr:rowOff>${E((dy / 256) * sizes.h(r))}</xdr:rowOff>`;
    body += `<xdr:twoCellAnchor><xdr:from>${end(box[0], box[1], box[2], box[3])}</xdr:from><xdr:to>${end(box[4], box[5], box[6], box[7])}</xdr:to>${inner}<xdr:clientData/></xdr:twoCellAnchor>`;
  }
  if (!body) return { made: false, types: [], exts };
  files[`xl/drawings/drawing${n}.xml`] = strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<xdr:wsDr xmlns:xdr="http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="${RT}">${body}</xdr:wsDr>`);
  files[`xl/drawings/_rels/drawing${n}.xml.rels`] = strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${rels.join('')}</Relationships>`);
  types.push(`<Override PartName="/xl/drawings/drawing${n}.xml" ContentType="application/vnd.openxmlformats-officedocument.drawing+xml"/>`); return { made: true, types, exts };
}
