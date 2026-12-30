// A drawing as a Visio file (.vsdx): each box a Visio shape with its words, each link a connector glued to the two it
// joins, so they still move together there; words, lines, tables and pictures beside them. The parts are written after
// Microsoft's published description of the format ([MS-VSDX]); visio.ts reads them back.
import { cleanPage } from './clean-pics';
import { zipSync, strToU8 } from 'fflate';
import type { DBox, DLink, DPage } from './model';
import { boxInk, INK, cellRect, linkRoute, outline, routeCtx, ROW_H, textWidth, withoutHidden } from './display';
import type { Pt } from './geometry';
import { styled } from './linktypes';
import { GFILL, GLYPH } from './glyphs';
import { pathOps } from './svgpath';
import { tableSize } from './features';

const NS = 'http://schemas.microsoft.com/office/visio/2012/main', R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships', PR = 'http://schemas.openxmlformats.org/package/2006/relationships', VR = 'http://schemas.microsoft.com/visio/2010/relationships';
const HEAD = '<?xml version="1.0" encoding="utf-8" standalone="yes"?>\n';
const esc = (s: string) => s.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]|[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const n = (v: number) => String(Math.round((v / 72) * 1e6) / 1e6), hex = (c?: string) => (/^#[0-9a-f]{6}$/i.test(c ?? '') ? c!.toUpperCase() : undefined);
const cell = (N: string, V: string | number, more = '') => `<Cell N="${N}" V="${V}"${more}/>`;
type Path = { pts: Pt[]; closed?: boolean };
interface Look { line?: string; width?: number; dash?: string; fill?: string; arrow?: DLink['arrow']; round?: number; op?: number }
interface Words { text: string; size: number; color?: string; bold?: boolean; italic?: boolean; mono?: boolean; align?: 0 | 1; /** at the top of the shape; below it */ top?: boolean; under?: number }

/** An icon's path (on 24 by 24) as lines. */
function lines(d: string): Path[] {
  const out: Path[] = []; let now: Path | null = null, at: Pt = { x: 0, y: 0 };
  for (const o of pathOps(d) as unknown as { name: string; args?: unknown[] }[]) {
    const a = (o.args ?? []).map(v => Number(String(v)));
    if (o.name === 'm') { at = { x: a[0], y: a[1] }; now = { pts: [at] }; out.push(now); }
    else if (o.name === 'l' && now) { at = { x: a[0], y: a[1] }; now.pts.push(at); }
    else if (o.name === 'c' && now) { const p = at; for (let i = 1; i <= 6; i++) { const q = i / 6, r = 1 - q; now.pts.push({ x: r ** 3 * p.x + 3 * r * r * q * a[0] + 3 * r * q * q * a[2] + q ** 3 * a[4], y: r ** 3 * p.y + 3 * r * r * q * a[1] + 3 * r * q * q * a[3] + q ** 3 * a[5] }); } at = { x: a[4], y: a[5] }; }
    else if (o.name === 'h' && now) { now.closed = true; at = now.pts[0]; }
  }
  return out.filter(p => p.pts.length > 1);
}

/** A picture of a kind Visio does not read (SVG, WebP, BMP), as PNG; null when it cannot be read here. */
async function asPng(src: string, w: number, h: number): Promise<string | null> {
  try {
    const el = new Image(); el.src = src; await el.decode();
    /* (an SVG may have no size of its own) */
    const c = document.createElement('canvas'), k = Math.min(1, 6000 / Math.max(el.naturalWidth || w * 2, el.naturalHeight || h * 2));
    c.width = Math.max(1, Math.round((el.naturalWidth || w * 2) * k)); c.height = Math.max(1, Math.round((el.naturalHeight || h * 2) * k));
    c.getContext('2d')!.drawImage(el, 0, 0, c.width, c.height);
    const out = c.toDataURL('image/png'); return out.startsWith('data:image/png;base64,') ? out : null;
  } catch { return null; }
}
/** `left`: how many pictures could not be put in the file, counted here. */
export async function writeVsdx(drawn: DPage, opts: { notes: boolean; drawing: boolean }, size: { w: number; h: number }, name: string, left?: { pics: number }): Promise<Uint8Array> {
  const p = withoutHidden(cleanPage(drawn)), on = (l?: string) => (l === 'notes' ? opts.notes : opts.drawing), shapes: string[] = [], connects: string[] = [], files: Record<string, Uint8Array> = {}, rels: string[] = [], ids = new Map<string, number>(), points = new Map<number, string[]>(); let next = 0;
  const Y = (y: number) => size.h - y;
  const look = (o: Look) => { const see = o.op !== undefined && o.op < 1 ? cell('LineColorTrans', 1 - o.op) + cell('FillForegndTrans', 1 - o.op) : '';
    return `${o.line ? cell('LineColor', o.line) + cell('LineWeight', n(o.width ?? 1), ' U="PT"') + cell('LinePattern', o.dash === 'dash' ? 2 : o.dash === 'dot' ? 3 : 1) : cell('LinePattern', 0)}${o.fill ? cell('FillForegnd', o.fill) + cell('FillPattern', 1) : cell('FillPattern', 0)}${cell('ShdwPattern', 0)}${o.round ? cell('Rounding', n(o.round)) : ''}${o.arrow ? cell('EndArrow', o.arrow === 'to' || o.arrow === 'both' ? 13 : 0) + cell('BeginArrow', o.arrow === 'from' || o.arrow === 'both' ? 13 : 0) : ''}${see}`; };
  const said = (t: Words | undefined, w: number, h: number) => { if (!t?.text.trim()) return ['', '', ''];
    const under = t.under ?? 0, block = under ? cell('TxtPinX', n(w / 2)) + cell('TxtPinY', n(-under / 2)) + cell('TxtWidth', n(Math.max(w, 120))) + cell('TxtHeight', n(under)) + cell('TxtLocPinX', n(Math.max(w, 120) / 2)) + cell('TxtLocPinY', n(under / 2)) : cell('TxtPinX', n(w / 2)) + cell('TxtPinY', n(h / 2)) + cell('TxtWidth', n(w)) + cell('TxtHeight', n(h)) + cell('TxtLocPinX', n(w / 2)) + cell('TxtLocPinY', n(h / 2));
    return [`${block}${cell('VerticalAlign', t.top ? 0 : 1)}${['LeftMargin', 'RightMargin', 'TopMargin', 'BottomMargin'].map(k => cell(k, n(t.top ? 0 : 3), ' U="PT"')).join('')}`,
      `<Section N="Character"><Row IX="0">${cell('Font', t.mono ? 'Courier New' : 'Calibri')}${cell('Color', hex(t.color) ?? '#16181D')}${cell('Style', (t.bold ? 17 : 0) + (t.italic ? 2 : 0))}${cell('Size', n(t.size), ' U="PT"')}</Row></Section><Section N="Paragraph"><Row IX="0">${cell('SpLine', n(t.size * 1.3), ' U="PT"')}${cell('HorzAlign', t.align ?? 1)}</Row></Section>`,
      `<Text><cp IX="0"/><pp IX="0"/>${esc(t.text)}</Text>`]; };
  const geo = (l: Path[], w: number, h: number, filled: boolean) => l.map((q, i) => `<Section N="Geometry" IX="${i}">${cell('NoFill', filled ? 0 : 1)}${cell('NoLine', 0)}${cell('NoShow', 0)}${cell('NoSnap', 0)}${[...q.pts, ...(q.closed ? [q.pts[0]] : [])].map((z, k) => `<Row T="${k ? 'LineTo' : 'MoveTo'}" IX="${k + 1}">${cell('X', n(z.x), w > 0 ? ` F="Width*${Math.round((z.x / w) * 1e6) / 1e6}"` : '')}${cell('Y', n(h - z.y), h > 0 ? ` F="Height*${Math.round(((h - z.y) / h) * 1e6) / 1e6}"` : '')}</Row>`).join('')}</Section>`).join('');
  const oval = (w: number, h: number) => `<Section N="Geometry" IX="0">${cell('NoFill', 0)}${cell('NoLine', 0)}<Row T="Ellipse" IX="1">${cell('X', n(w / 2), ' F="Width*0.5"')}${cell('Y', n(h / 2), ' F="Height*0.5"')}${cell('A', n(w), ' F="Width*1"')}${cell('B', n(h / 2), ' F="Height*0.5"')}${cell('C', n(w / 2), ' F="Width*0.5"')}${cell('D', n(h), ' F="Height*1"')}</Row></Section>`;
  const put = (kind: string, x: number, y: number, w: number, h: number, o: Look, g: string, t?: Words, extra = '', type = 'Shape', body = ''): number => {
    const id = ++next, [tb, tc, tt] = said(t, w, h); w = Math.max(w, 0.01); h = Math.max(h, 0.01);
    shapes.push(`<Shape ID="${id}" NameU="${esc(kind)}.${id}" Name="${esc(kind)}.${id}" Type="${type}" LineStyle="0" FillStyle="0" TextStyle="0">${extra || `${cell('PinX', n(x + w / 2))}${cell('PinY', n(Y(y + h / 2)))}${cell('Width', n(w))}${cell('Height', n(h))}${cell('LocPinX', n(w / 2), ' F="Width*0.5"')}${cell('LocPinY', n(h / 2), ' F="Height*0.5"')}${cell('Angle', 0)}`}${look(o)}${tb}${tc}${g}\u0001${id}\u0001${tt}${body}</Shape>`);
    return id;
  };
  const rect = (w: number, h: number): Path => ({ pts: [{ x: 0, y: 0 }, { x: w, y: 0 }, { x: w, y: h }, { x: 0, y: h }], closed: true });
  /* lines through points: a shape as large as they reach */
  const trail = (l: Path[], o: Look, kind = 'Line') => { const all = l.flatMap(q => q.pts), x = Math.min(...all.map(q => q.x)), y = Math.min(...all.map(q => q.y)), w = Math.max(...all.map(q => q.x)) - x, h = Math.max(...all.map(q => q.y)) - y; return put(kind, x, y, w, h, o, geo(l.map(q => ({ ...q, pts: q.pts.map(z => ({ x: z.x - x, y: z.y - y })) })), w, h, !!o.fill)); };
  const label = (s: string, x: number, y: number, size: number, more: Partial<Words> = {}) => { const rows = s.split('\n'), w = Math.max(...rows.map(r => textWidth(r, size, !!more.bold))) + 4, h = rows.length * size * 1.3; put('Text', x, y, w, h, {}, geo([rect(w, h)], w, h, false).replace('N="NoLine" V="0"', 'N="NoLine" V="1"'), { text: s, size, align: 0, top: true, ...more }); };

  for (const c of p.covers ?? []) put('Cover', c.x, c.y, c.w, c.h, { fill: hex(c.fill) ?? '#FFFFFF' }, geo([rect(c.w, c.h)], c.w, c.h, true));
  const shape = (b: DBox) => {
    const x = b.x - b.w / 2, y = b.y - b.h / 2, line = hex(b.color) ?? '#1F5FD6', o: Look = { line, width: 1.5, fill: b.fill === 'none' ? undefined : hex(b.fill) ?? '#FFFFFF', op: b.op }, t: Words = { text: [b.text, ...Object.entries(b.props ?? {}).map(([k, v]) => `${k}: ${v}`)].join('\n'), size: b.fs || (b.icon ? 10 : 11), bold: b.b !== false, italic: b.i, ...(b.tc ? { color: boxInk(b, INK) } : {}) };
    if (b.icon && GLYPH[b.icon]) { const k = Math.min(b.w, b.h) / 24, dx = (b.w - 24 * k) / 2, dy = (b.h - 24 * k) / 2; return put(b.icon, x, y, b.w, b.h, { line, width: 1.5, fill: GFILL.has(b.icon) ? line : undefined }, geo(lines(GLYPH[b.icon]).map(q => ({ ...q, pts: q.pts.map(z => ({ x: z.x * k + dx, y: z.y * k + dy })) })), b.w, b.h, GFILL.has(b.icon)), { ...t, under: 16 * t.text.split('\n').length }); }
    if (b.shape === 'circle' || b.shape === 'stamp' || b.shape === 'cloud') return put(b.shape === 'cloud' ? 'Cloud' : 'Ellipse', x, y, b.w, b.h, o, oval(b.w, b.h), t);
    const { w, h } = b, s = Math.min(w * 0.18, h * 0.6);
    const pts = b.shape === 'diamond' ? [{ x: w / 2, y: 0 }, { x: w, y: h / 2 }, { x: w / 2, y: h }, { x: 0, y: h / 2 }] : b.shape === 'slant' ? [{ x: s, y: 0 }, { x: w, y: 0 }, { x: w - s, y: h }, { x: 0, y: h }] : rect(w, h).pts;
    const kind = { diamond: 'Decision', slant: 'Data', router: 'Router', server: 'Server', switch: 'Switch' }[b.shape as string] ?? 'Box';
    return put(kind, x, y, w, h, { ...o, ...(b.shape === 'diamond' || b.shape === 'slant' ? {} : { round: b.shape === 'router' ? h / 2.5 : Math.min(6, w / 4, h / 4) }) }, geo([{ pts, closed: true }], w, h, true), t);
  };
  for (const b of p.boxes) if (on(b.layer)) ids.set(b.id, shape(b));
  /* where a line meets a shape: a connection point of the shape, which the line's end is glued to. (Glued to the shape as a
     whole, Visio would place the ends anew: the messages of a sequence diagram would all move to one spot.) */
  const joint = (to: string, q: Pt) => { const b = p.boxes.find(z => z.id === to)!, id = ids.get(to)!, l = points.get(id) ?? [], w = Math.max(b.w, 0.01), h = Math.max(b.h, 0.01), X = q.x - b.x + b.w / 2, U = b.y + b.h / 2 - q.y, f = (v: number) => Math.round(v * 1e6) / 1e6; points.set(id, l);
    l.push(`<Row T="Connection" IX="${l.length}">${cell('X', n(X), ` F="Width*${f(X / w)}"`)}${cell('Y', n(U), ` F="Height*${f(U / h)}"`)}${cell('DirX', 0)}${cell('DirY', 0)}${cell('Type', 0)}${cell('AutoGen', 0)}</Row>`);
    return { F: ` F="PAR(PNT(Sheet.${id}!Connections.X${l.length},Sheet.${id}!Connections.Y${l.length}))"`, to: `ToSheet="${id}" ToCell="Connections.X${l.length}" ToPart="${99 + l.length}"` }; };
  if (opts.drawing) { const ctx = routeCtx(p); for (const l of p.links) {
    const r = ids.has(l.a) && ids.has(l.b) ? linkRoute(p, l, ctx) : null; if (!r || r.pts.length < 2) continue;
    const st = styled(l), a = r.pts[0], b = r.pts[r.pts.length - 1], o: Look = { line: hex(st.color) ?? '#16181D', width: st.width || 1.5, dash: l.radio ? 'dot' : st.dash || undefined, arrow: l.arrow, op: l.op }, w = b.x - a.x, h = a.y - b.y, A = joint(l.a, a), B = joint(l.b, b);
    /* a connector from its begin to its end: its own corner is the begin, up is plus */
    const g = `<Section N="Geometry" IX="0">${cell('NoFill', 1)}${cell('NoLine', 0)}${r.pts.map((q, k) => `<Row T="${k ? 'LineTo' : 'MoveTo'}" IX="${k + 1}">${cell('X', n(q.x - a.x))}${cell('Y', n(a.y - q.y))}</Row>`).join('')}</Section>`;
    const at = `${cell('PinX', n((a.x + b.x) / 2), ' F="GUARD((BeginX+EndX)/2)"')}${cell('PinY', n(Y((a.y + b.y) / 2)), ' F="GUARD((BeginY+EndY)/2)"')}${cell('Width', n(w), ' F="GUARD(EndX-BeginX)"')}${cell('Height', n(h), ' F="GUARD(EndY-BeginY)"')}${cell('LocPinX', n(w / 2), ' F="GUARD(Width*0.5)"')}${cell('LocPinY', n(h / 2), ' F="GUARD(Height*0.5)"')}${cell('Angle', 0, ' F="GUARD(0DA)"')}${cell('BeginX', n(a.x), A.F)}${cell('BeginY', n(Y(a.y)), A.F)}${cell('EndX', n(b.x), B.F)}${cell('EndY', n(Y(b.y)), B.F)}${cell('ObjType', 2)}${cell('ShapeRouteStyle', l.curve === 'elbow' ? 1 : 2)}`;
    const id = ++next, m = r.mid, tw = l.label ? textWidth(l.label, 10) + 8 : 0;
    const t = l.label ? [`${cell('TxtPinX', n(m.x - a.x))}${cell('TxtPinY', n(a.y - m.y))}${cell('TxtWidth', n(tw))}${cell('TxtHeight', n(14))}${cell('TxtLocPinX', n(tw / 2))}${cell('TxtLocPinY', n(7))}${cell('TextBkgnd', '#FFFFFF')}`, `<Section N="Character"><Row IX="0">${cell('Font', 'Calibri')}${cell('Color', '#16181D')}${cell('Style', 0)}${cell('Size', n(10), ' U="PT"')}</Row></Section>`, `<Text><cp IX="0"/>${esc(l.label)}</Text>`] : ['', '', ''];
    shapes.push(`<Shape ID="${id}" NameU="Connector.${id}" Name="Connector.${id}" Type="Shape" LineStyle="0" FillStyle="0" TextStyle="0">${at}${look(o)}${t[0]}${t[1]}${g}${t[2]}</Shape>`);
    connects.push(`<Connect FromSheet="${id}" FromCell="BeginX" FromPart="9" ${A.to}/><Connect FromSheet="${id}" FromCell="EndX" FromPart="12" ${B.to}/>`);
  } }
  for (const k of p.ink) if (on(k.layer) && k.pts.length > 1) { const w = k.pts.reduce((s, q) => s + (q[2] || 2), 0) / k.pts.length, area = k.straight ? null : outline(k.pts);
    trail(area && k.kind === 'pen' ? [{ pts: area, closed: true }] : [{ pts: k.pts.map(q => ({ x: q[0], y: q[1] })) }, ...(k.holes ?? []).map(h => ({ pts: h.map(q => ({ x: q[0], y: q[1] })) }))], area && k.kind === 'pen' ? { line: hex(k.col) ?? '#16181D', width: 0.4, fill: hex(k.col) } : { line: hex(k.col) ?? '#16181D', width: k.kind === 'hl' ? 12 : w, dash: k.dash, fill: hex(k.fill), arrow: k.kind === 'arrow' ? 'to' : '', op: k.kind === 'hl' ? 0.35 : k.op }, 'Ink'); }
  for (const t of p.texts) if (on(t.layer) && t.text.trim()) label(t.text, t.x, t.y - (t.size ?? 12), t.size ?? 12, { color: t.color, bold: t.b, mono: t.mono });
  if (opts.notes) for (const q of p.notes) { const h = Math.max(40, Math.ceil(textWidth(q.text, 11) / 150 + 1) * 15); put('Note', q.x, q.y, 170, h, { line: '#E2C94A', width: 0.75, fill: '#FFF4C2' }, geo([rect(170, h)], 170, h, true), { text: q.text, size: 11, align: 0 }); }
  for (const t of p.tables) if (on(t.layer)) { const s = tableSize(t), rh = ROW_H(t); if (!s.w) continue; t.rows.forEach((r, i) => r.forEach((c, j) => { const q = cellRect(t, i, j); put('Cell', q.x, t.y + i * rh, t.cols[j] ?? 60, rh, { line: '#9AA3AF', width: 0.75, fill: t.header && !i ? '#EEF1F5' : '#FFFFFF' }, geo([rect(t.cols[j] ?? 60, rh)], t.cols[j] ?? 60, rh, true), { text: c, size: t.fs ?? 10, bold: t.header && !i, align: 0 }); })); }
  for (const f of p.frames ?? []) if (on(f.layer)) { const d = new DOMParser().parseFromString(`<body>${f.html}</body>`, 'text/html').body, rows = [...d.querySelectorAll('p,li,h1,h2,h3,h4,h5,h6,tr')].filter(e => !e.querySelector('p,li') && !(e.tagName !== 'TR' && e.closest('tr'))).map(e => (e.tagName === 'TR' ? [...e.children].map(c => c.textContent?.trim()).join('   ') : `${e.tagName === 'LI' ? '• ' : ''}${e.textContent?.trim()}`)), text = (rows.length ? rows.join('\n') : d.textContent ?? '').trim(), h = f.h || 40; if (!text) continue; put('Text', f.x, f.y, f.w, h, { line: hex(f.border), width: 1, fill: hex(f.fill) }, geo([rect(f.w, h)], f.w, h, !!f.fill), { text, size: Number(/font-size:\s*([\d.]+)px/.exec(f.html)?.[1] ?? 12), color: /(?:^|[;"\s])color:\s*(#[0-9a-f]{6})/i.exec(f.html)?.[1], align: 0, top: true }); }
  const kinds = new Set<string>();
  for (const q of p.pics) if (on(q.layer)) {
    const kind = /^data:image\/(png|jpeg|gif);base64,(.+)$/s, m = kind.exec(q.src) ?? kind.exec(await asPng(q.src, q.w, q.h) ?? ''); if (!m) { if (left) left.pics++; continue; }
    const i = rels.length + 1, ext = m[1] === 'jpeg' ? 'jpg' : m[1], file = `image${i}.${ext}`; kinds.add(ext); files[`visio/media/${file}`] = Uint8Array.from(atob(m[2]), c => c.charCodeAt(0));
    rels.push(`<Relationship Id="rId${i}" Type="${R}/image" Target="../media/${file}"/>`);
    put('Picture', q.x, q.y, q.w, q.h, {}, geo([rect(q.w, q.h)], q.w, q.h, false), undefined, `${cell('PinX', n(q.x + q.w / 2))}${cell('PinY', n(Y(q.y + q.h / 2)))}${cell('Width', n(q.w))}${cell('Height', n(q.h))}${cell('LocPinX', n(q.w / 2))}${cell('LocPinY', n(q.h / 2))}${cell('ImgOffsetX', 0)}${cell('ImgOffsetY', 0)}${cell('ImgWidth', n(q.w))}${cell('ImgHeight', n(q.h))}`, 'Foreign', `<ForeignData ForeignType="Bitmap" CompressionType="${m[1].toUpperCase()}"><Rel r:id="rId${i}"/></ForeignData>`);
  }
  if (!next) throw new Error('nothing to write');

  const add = (path: string, s: string) => { files[path] = strToU8(HEAD + s); }, rel = (l: string[]) => `<Relationships xmlns="${PR}">${l.join('')}</Relationships>`;
  add('visio/pages/page1.xml', `<PageContents xmlns="${NS}" xmlns:r="${R}" xml:space="preserve"><Shapes>${shapes.map(q => q.replace(/\u0001(\d+)\u0001/, (_m, id: string) => { const l = points.get(Number(id)); return l ? `<Section N="Connection">${l.join('')}</Section>` : ''; })).join('')}</Shapes>${connects.length ? `<Connects>${connects.join('')}</Connects>` : ''}</PageContents>`);
  if (rels.length) add('visio/pages/_rels/page1.xml.rels', rel(rels));
  add('visio/pages/pages.xml', `<Pages xmlns="${NS}" xmlns:r="${R}" xml:space="preserve"><Page ID="0" NameU="Page-1" Name="${esc([...name].slice(0, 31).join('')) || 'Page-1'}" ViewScale="-1" ViewCenterX="${n(size.w / 2)}" ViewCenterY="${n(size.h / 2)}"><PageSheet LineStyle="0" FillStyle="0" TextStyle="0">${cell('PageWidth', n(size.w))}${cell('PageHeight', n(size.h))}${cell('PageScale', 1, ' U="IN_F"')}${cell('DrawingScale', 1, ' U="IN_F"')}${cell('DrawingSizeType', 3)}${cell('DrawingScaleType', 0)}</PageSheet><Rel r:id="rId1"/></Page></Pages>`);
  add('visio/pages/_rels/pages.xml.rels', rel([`<Relationship Id="rId1" Type="${VR}/page" Target="page1.xml"/>`]));
  add('visio/document.xml', `<VisioDocument xmlns="${NS}" xmlns:r="${R}" xml:space="preserve"><DocumentSettings TopPage="0" DefaultTextStyle="0" DefaultLineStyle="0" DefaultFillStyle="0" DefaultGuideStyle="0"/><Colors/><FaceNames/><StyleSheets><StyleSheet ID="0" NameU="No Style" IsCustomNameU="1" Name="No Style" IsCustomName="1">${cell('EnableLineProps', 1)}${cell('EnableFillProps', 1)}${cell('EnableTextProps', 1)}${cell('HideForApply', 0)}${cell('LineWeight', n(1), ' U="PT"')}${cell('LineColor', '#000000')}${cell('LinePattern', 1)}${cell('Rounding', 0)}${cell('EndArrowSize', 2)}${cell('BeginArrow', 0)}${cell('EndArrow', 0)}${cell('LineCap', 0)}${cell('BeginArrowSize', 2)}${cell('FillForegnd', '#FFFFFF')}${cell('FillBkgnd', '#000000')}${cell('FillPattern', 1)}${cell('ShdwPattern', 0)}${cell('VerticalAlign', 1)}<Section N="Character"><Row IX="0">${cell('Font', 'Calibri')}${cell('Color', '#000000')}${cell('Style', 0)}${cell('Size', n(12), ' U="PT"')}</Row></Section><Section N="Paragraph"><Row IX="0">${cell('IndFirst', 0)}${cell('IndLeft', 0)}${cell('IndRight', 0)}${cell('SpLine', -1.2)}${cell('SpBefore', 0)}${cell('SpAfter', 0)}${cell('HorzAlign', 1)}</Row></Section></StyleSheet></StyleSheets></VisioDocument>`);
  add('visio/_rels/document.xml.rels', rel([`<Relationship Id="rId1" Type="${VR}/pages" Target="pages/pages.xml"/>`]));
  add('docProps/app.xml', '<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties"><Application>Microsoft Visio</Application></Properties>'); add('docProps/core.xml', `<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>${esc(name)}</dc:title></cp:coreProperties>`);
  add('_rels/.rels', rel([`<Relationship Id="rId1" Type="${VR}/document" Target="visio/document.xml"/>`, '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/>', `<Relationship Id="rId3" Type="${R}/extended-properties" Target="docProps/app.xml"/>`]));
  const type = (path: string, t: string) => `<Override PartName="${path}" ContentType="${t}"/>`;
  add('[Content_Types].xml', `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>${[...kinds].map(k => `<Default Extension="${k}" ContentType="image/${k === 'jpg' ? 'jpeg' : k}"/>`).join('')}${type('/visio/document.xml', 'application/vnd.ms-visio.drawing.main+xml')}${type('/visio/pages/pages.xml', 'application/vnd.ms-visio.pages+xml')}${type('/visio/pages/page1.xml', 'application/vnd.ms-visio.page+xml')}${type('/docProps/core.xml', 'application/vnd.openxmlformats-package.core-properties+xml')}${type('/docProps/app.xml', 'application/vnd.openxmlformats-officedocument.extended-properties+xml')}</Types>`);
  /* (the list of parts comes first in the package, as Office writes it) */
  const first = files['[Content_Types].xml']; delete files['[Content_Types].xml'];
  return zipSync({ '[Content_Types].xml': first, ...files });
}
