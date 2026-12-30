// Visio drawings (.vsdx) into Draw: every page becomes a page of a drawing, its shapes boxes (a router, switch, server…
// by its master's name gets that device's icon), its connectors lines between them, its texts and pictures kept. Ported
// from topogram's TopoDraw (readVsdx, src/page/27b_diagram_import.part) with Adeeb's permission. Read here, nothing sent.
import { strFromU8 } from 'fflate';
import { safeUnzip, parseSafeXml } from '../formats/zip';
import { uid, mapInk, type DBox, type DPage } from './model';
import { textWidth } from './display';
import { Left } from './left';
import { t, tn } from '../i18n/i18n';

const xml = (s: string) => parseSafeXml(s);
// by local name, whatever the namespace prefix (some XML parsers do not match '*' namespaces)
const all = (root: Document | Element, name: string) => Array.from(root.getElementsByTagName('*')).filter(e => e.localName === name);
const kids = (el: Element | null, name: string) => (el ? Array.from(el.children).filter(c => c.localName === name) : []);
const kid = (el: Element | null, name: string) => kids(el, name)[0] ?? null;
const rid = (el: Element | null) => (el ? Array.from(el.attributes).find(a => /(^|:)id$/.test(a.name) && /relationships/.test(a.namespaceURI ?? ''))?.value ?? el.getAttribute('r:id') : null);
const relPath = (base: string, t: string | null | undefined) => {
  if (!t) return null;
  if (t.startsWith('/')) return t.slice(1);
  const p = base.split('/').slice(0, -1);
  for (const s of t.split('/')) { if (s === '..') p.pop(); else if (s !== '.') p.push(s); }
  return p.join('/');
};
const MIME: Record<string, string> = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', bmp: 'image/bmp', svg: 'image/svg+xml' };

/** What a shape is, from its master's name and text: a device icon key, 'router', 'circle' or a plain box. */
export function shapeOf(name: string, ellipse: boolean): { shape: DBox['shape']; icon?: string } {
  const s = name.toLowerCase();
  if (ellipse) return { shape: 'circle' };
  if (/router/.test(s)) return { shape: 'router' };
  const pairs: [RegExp, string][] = [[/switch/, 'switch'], [/firewall/, 'firewall'], [/server/, 'server'], [/cloud/, 'cloud'], [/internet|globe/, 'internet'], [/laptop/, 'laptop'],
    [/\bpc\b|computer|workstation|desktop/, 'pc'], [/phone|mobile|handset|\bue\b/, 'phone'], [/tower|antenna|enb|gnb/, 'tower'], [/satellite/, 'sat'], [/database|storage/, 'database'], [/user|people/, 'users']];
  for (const [re, k] of pairs) if (re.test(s)) return { shape: 'box', icon: k };
  return { shape: 'box' };
}

/** Flowchart shapes by their master's name (only the master's: a box that merely says "Start" stays a box). */
function flowShape(name: string): DBox['shape'] | null {
  const s = name.toLowerCase();
  if (/decision/.test(s)) return 'diamond';
  if (/^data\b|\bdata$|input|output/.test(s)) return 'slant';
  if (/start|terminat|\bend\b/.test(s)) return 'circle';
  return null;
}

// Visio's standard colour indexes (a file can list its own in document.xml, read first)
const PALETTE = ['#000000', '#FFFFFF', '#FF0000', '#00FF00', '#0000FF', '#FFFF00', '#FF00FF', '#00FFFF', '#800000', '#008000', '#000080', '#808000', '#800080', '#008080', '#C0C0C0', '#808080'];

/** A 2-D transform [a b c d e f]: (x, y) to (a x + c y + e, b x + d y + f). */
type Mx = [number, number, number, number, number, number];
const mul = (m: Mx, n: Mx): Mx => [m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1], m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3], m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5]];
const app = (m: Mx, x: number, y: number): [number, number] => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];

export interface VisioPage { name: string; w: number; h: number; page: DPage; skipped: number }

/** What the last readVsdx left out, in plain words. */
export const visioNotes: string[] = [];

export function readVsdx(bytes: Uint8Array): VisioPage[] {
  let z: Record<string, Uint8Array>;
  try { z = safeUnzip(bytes); } catch (e) {
    // the .vsd advice is for an old binary drawing only; a .vsdx (a zip) that cannot be unpacked is damaged
    if (bytes[0] === 0xd0 && bytes[1] === 0xcf && bytes[2] === 0x11 && bytes[3] === 0xe0) throw new Error(t('it is an older .vsd drawing; save it as .vsdx in Visio and open that'));
    if (bytes[0] === 0x50 && bytes[1] === 0x4b) throw new Error(/limit|more than/.test((e as Error).message) ? (e as Error).message : t('the drawing is damaged or cut short'));
    throw new Error(t('not a .vsdx file'));
  }
  const text = (p: string | null) => (p && z[p] ? strFromU8(z[p]) : '');
  const rels = (p: string) => { const out: Record<string, string> = {}; const d = text(p); if (d) for (const r of (all(xml(d), 'Relationship'))) out[r.getAttribute('Id') ?? ''] = r.getAttribute('Target') ?? ''; return out; };
  const cell = (sh: Element | null, n: string) => kids(sh, 'Cell').find(c => c.getAttribute('N') === n)?.getAttribute('V') ?? null;
  // colour indexes as this file numbers them
  const palette = [...PALETTE];
  const docXml = text('visio/document.xml');
  if (docXml) for (const e of all(xml(docXml), 'ColorEntry')) { const i = Number(e.getAttribute('IX')), v = e.getAttribute('RGB') ?? ''; if (Number.isInteger(i) && i >= 0 && i < 256 && /^#[0-9a-f]{6}$/i.test(v)) palette[i] = v.toUpperCase(); }
  const pagesXml = text('visio/pages/pages.xml');
  if (!pagesXml) throw new Error(t('no pages in this drawing'));
  const prel = rels('visio/pages/_rels/pages.xml.rels');
  // background pages (title blocks, borders, logos) are not pages of their own: they are drawn behind the pages that
  // use them (BackPage)
  const allPages = (all(xml(pagesXml), 'Page')).map(p => ({ id: p.getAttribute('ID') ?? '', bg: p.getAttribute('Background') === '1', back: p.getAttribute('BackPage') ?? '', name: p.getAttribute('NameU') || p.getAttribute('Name') || 'Page', path: relPath('visio/pages/pages.xml', prel[rid(kid(p, 'Rel')) ?? '']), ps: kid(p, 'PageSheet') }));
  const listed = allPages.filter(p => !p.bg);
  const list = listed.filter(p => p.path && z[p.path]);
  const backs = allPages.filter(p => p.bg && p.path && z[p.path]);
  // masters: their name (Router, Switch…) and cells, for a shape that does not set its own size, colour or text
  const masters: Record<string, { name: string; sh: Element | null }> = {};
  const mx = text('visio/masters/masters.xml'), mrel = rels('visio/masters/_rels/masters.xml.rels');
  if (mx) for (const m of (all(xml(mx), 'Master'))) {
    const mp = relPath('visio/masters/masters.xml', mrel[rid(kid(m, 'Rel')) ?? '']), md = mp ? text(mp) : '';
    masters[m.getAttribute('ID') ?? ''] = { name: m.getAttribute('NameU') || m.getAttribute('Name') || '', sh: md ? all(xml(md), 'Shape')[0] ?? null : null };
  }
  // what did not come in is said: pages missing from the file, and pages past the first 50
  visioNotes.length = 0;
  if (listed.length > list.length) visioNotes.push(tn(listed.length - list.length, '{n} page listed in the file but missing from it', '{n} pages listed in the file but missing from it'));
  if (list.length > 50) visioNotes.push(tn(list.length - 50, '{n} page after the first 50', '{n} pages after the first 50'));
  if (backs.length > 10) visioNotes.push(tn(backs.length - 10, '{n} background page after the first 10 (title blocks or borders on the pages that use them)', '{n} background pages after the first 10 (title blocks or borders on the pages that use them)'));
  const out: VisioPage[] = [], bgDone = new Map<string, { page: DPage; h: number }>();
  const lost = new Left();
  let turned = 0, hidden = 0, outlined = 0, tiny = 0, big = 0;
  for (const pg of [...backs.slice(0, 10), ...list.slice(0, 50)]) {
    // a page part's own relationships sit beside it in _rels, whatever the part is called
    const doc = xml(text(pg.path)), prels = rels(pg.path!.replace(/([^/]+)$/, '_rels/$1.rels'));
    let W = Number(cell(pg.ps, 'PageWidth')) || 0, H = Number(cell(pg.ps, 'PageHeight')) || 0;
    // a scaled drawing (a floor plan at 1 in = 10 ft) is measured in drawing units: the paper is that times the scale
    const scale = (() => { const p = parseFloat(cell(pg.ps, 'PageScale') ?? ''), d = parseFloat(cell(pg.ps, 'DrawingScale') ?? ''); return p > 0 && d > 0 && Number.isFinite(p / d) ? p / d : 1; })();
    // layers that are neither shown nor printed: shapes only on those are left out, as Visio leaves them off the page
    const offLayers = new Set(kids(kids(pg.ps, 'Section').find(x => x.getAttribute('N') === 'Layer') ?? null, 'Row')
      .filter(r => kids(r, 'Cell').find(x => x.getAttribute('N') === 'Visible')?.getAttribute('V') === '0').map(r => r.getAttribute('IX') ?? ''));
    type Up = { x: number; y: number };
    const boxes: (Omit<DBox, 'x' | 'y'> & Up & { key: string; pt?: number })[] = [], texts: { text: string; cx: number; cy: number; pt?: number; color?: string | null; b?: true }[] = [];
    const pics: { src: string; x: number; y: number; w: number; h: number }[] = [], oneD: Record<string, { a: [number, number]; b: [number, number]; label: string; color: string | null; dash: '' | 'dash' | 'dot'; arrow: '' | 'to' | 'from' | 'both'; width: number; bends: boolean; off: boolean; pt?: number; big?: boolean; op?: number }> = {};
    const lines: { pts: [number, number][]; col: string; width: number; fill?: string; dash: '' | 'dash' | 'dot'; op?: number }[] = [];
    let skipped = 0;
    // mParent: the master of the group being walked, mGroup: that group's own shape in the master (its subshapes are
    // found there by MasterShape), T: from the group's coordinates to the page's
    const walk = (shapes: Element | null, T: Mx, mParent: { name: string; sh: Element | null } | null, mGroup: Element | null, depth = 0) => {
      // groups inside groups past any real drawing's depth: a crafted file, refused before the stack overflows
      if (depth > 40) throw new Error(t('its groups are nested too deeply'));
      for (const sh of kids(shapes, 'Shape')) {
        const own = masters[sh.getAttribute('Master') ?? ''], M = own ?? mParent;
        const subId = sh.getAttribute('MasterShape');
        // a subshape of a master's group takes its cells from the same subshape in the master, not from the master's top
        const ms = own ? own.sh : subId && mGroup ? (all(mGroup, 'Shape').find(x => x.getAttribute('ID') === subId) ?? null) : null;
        const c = (n: string) => cell(sh, n) ?? cell(ms, n), num = (n: string, d: number) => { const v = parseFloat(c(n) ?? ''); return isNaN(v) ? d : v; };
        const id = sh.getAttribute('ID') ?? '', label = (kid(sh, 'Text') ?? (sh.getAttribute('Master') ? null : kid(ms, 'Text')))?.textContent?.replace(/\r/g, '').trim() ?? ''; /* an instance without its own text does not show its master's placeholder */
        const layers = (c('LayerMember') ?? kids(kids(sh, 'Section').find(x => x.getAttribute('N') === 'LayerMem') ?? null, 'Row').map(r => kids(r, 'Cell').find(x => x.getAttribute('N') === 'LayerMember')?.getAttribute('V') ?? '')[0] ?? '').split(';').filter(Boolean);
        if (layers.length && layers.every(l => offLayers.has(l))) { hidden++; continue; }
        const w = num('Width', 1), h = num('Height', 0.75);
        // the shape's place: moved to its pin, turned by Angle, mirrored by FlipX / FlipY (about its local pin)
        const ang = num('Angle', 0), sx = c('FlipX') === '1' ? -1 : 1, sy = c('FlipY') === '1' ? -1 : 1, cos = Math.cos(ang), sin = Math.sin(ang);
        const rs: Mx = [cos * sx, sin * sx, -sin * sy, cos * sy, 0, 0], lx = num('LocPinX', w / 2), ly = num('LocPinY', h / 2);
        const S = mul(T, [rs[0], rs[1], rs[2], rs[3], num('PinX', 0) - (rs[0] * lx + rs[2] * ly), num('PinY', 0) - (rs[1] * lx + rs[3] * ly)]);
        // where it lies on the page: its centre, and its size as the page shows it (a quarter turn swaps width and
        // height; another angle cannot be shown, so the shape stands upright and that is said)
        const [cx, cy] = app(S, w / 2, h / 2);
        const square = Math.abs(S[0] * S[2] + S[1] * S[3]) < 1e-6 && (Math.abs(S[0]) < 1e-6 || Math.abs(S[1]) < 1e-6);
        const pw = square ? Math.abs(S[0]) * w + Math.abs(S[2]) * h : w, ph = square ? Math.abs(S[1]) * w + Math.abs(S[3]) * h : h;
        const left = cx - pw / 2, bottom = cy - ph / 2;
        // colours as #rrggbb, as RGB(r,g,b) as some writers store them, or as an index into the file's colours
        const col = (v: string | null) => {
          if (!v) return null;
          if (/^#[0-9a-f]{6}$/i.test(v)) return v.toUpperCase();
          if (/^\d+$/.test(v.trim())) return palette[Number(v)] ?? null;
          const m = /^RGB\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*\)$/i.exec(v.trim());
          return m ? `#${[m[1], m[2], m[3]].map(n => Math.min(255, +n).toString(16).padStart(2, '0')).join('').toUpperCase()}` : null;
        };
        // the text's own size and colour (Character section, first run) and the line's weight, as the drawing set them
        const charCell = (e: Element | null, n: string) => { const sec = kids(e, 'Section').find(x => x.getAttribute('N') === 'Character'); const row = kid(sec ?? null, 'Row'); return kids(row, 'Cell').find(x => x.getAttribute('N') === n)?.getAttribute('V') ?? null; };
        const ch = (n: string) => charCell(sh, n) ?? charCell(ms, n);
        const pt = (() => { const v = parseFloat(ch('Size') ?? ''); if (isNaN(v)) return undefined; if (label && Math.round(v * 72) > 48 && (c('BeginX') == null || c('EndX') == null)) big++; /* a connector's words are counted when they come in as words (below) */ return Math.max(6, Math.min(48, Math.round(v * 72))); })();
        const lw = (() => { const v = parseFloat(c('LineWeight') ?? ''); return isNaN(v) ? 1.5 : Math.max(0.5, Math.min(8, v * 72)); })();
        const lineCol = c('LinePattern') === '0' ? null : col(c('LineColor')) ?? '#000000', pat = Number(c('LinePattern') ?? 1), dash: '' | 'dash' | 'dot' = pat === 3 || pat === 10 ? 'dot' : pat >= 2 ? 'dash' : '';
        // bold and slanted words, how solid it is, and its data; what Draw has no place for is counted by its name
        const style = parseInt(ch('Style') ?? '', 10), firm: { b?: boolean; i?: boolean } = Number.isFinite(style) ? { b: (style & 1) === 1, ...(style & 2 ? { i: true } : {}) } : {}, strong = firm.b ? { b: true as const } : {};
        const solid = (n: string) => { const v = Math.round((1 - num(n, 0)) * 100) / 100; return v < 1 ? { op: Math.max(0, v) } : {}; };
        const listed = (e: Element | null, n: string) => kids(kids(e, 'Section').find(x => x.getAttribute('N') === n) ?? null, 'Row').filter(r => r.getAttribute('Del') !== '1');
        const given = new Map<string, { k?: string; v?: string }>();
        for (const e of [ms, sh]) for (const r of listed(e, 'Property')) { const id0 = r.getAttribute('N') ?? r.getAttribute('IX') ?? '', q = given.get(id0) ?? {}, k = cell(r, 'Label'), v = cell(r, 'Value'); given.set(id0, { k: k?.trim() || q.k, v: v === null ? q.v : v.trim() }); }
        const props: Record<string, string> = Object.fromEntries([...given].flatMap(([id0, q]) => (q.v ? [[q.k || id0, q.v]] : [])));
        const lose = () => { if (Object.keys(props).length) lost.add('data'); if (firm.i && label) lost.add('italic'); };
        if (listed(sh, 'Hyperlink').length || listed(ms, 'Hyperlink').length) lost.add('web');
        if (num('ShdwPattern', 0) > 0) lost.add('shadow');
        if (num('FillPattern', 1) > 1 || c('FillGradientEnabled') === '1') lost.add('shade');
        // a shape's geometry rows, its own or its master's (the sections that are shown)
        const geoSecs = (e: Element | null) => kids(e, 'Section').filter(x => x.getAttribute('N') === 'Geometry' && kids(x, 'Cell').find(q => q.getAttribute('N') === 'NoShow')?.getAttribute('V') !== '1');
        const secs = geoSecs(sh).length ? geoSecs(sh) : geoSecs(ms);
        const rows = secs.flatMap(g => kids(g, 'Row'));
        if (c('BeginX') != null && c('EndX') != null) {
          lose();
          const ba = Number(c('BeginArrow')) > 0, ea = Number(c('EndArrow')) > 0;
          // a connector drawn with bends (more than two points) comes in as a right-angle line
          const bends = rows.filter(r => /^(Rel)?(MoveTo|LineTo)$/.test(r.getAttribute('T') ?? '')).length > 2;
          oneD[id] = { a: app(T, num('BeginX', 0), num('BeginY', 0)), b: app(T, num('EndX', 0), num('EndY', 0)), label, color: lineCol, dash, arrow: ea && ba ? 'both' : ea ? 'to' : ba ? 'from' : '', width: lw, bends, off: c('LinePattern') === '0', pt, ...solid('LineColorTrans'), big: !!label && Math.round(parseFloat(ch('Size') ?? '') * 72) > 48 };
          continue;
        }
        if (sh.getAttribute('Type') === 'Foreign') {
          const fd = kid(sh, 'ForeignData'), path = fd ? relPath(pg.path!, prels[rid(kid(fd, 'Rel')) ?? '']) : null, ext = path?.split('.').pop()?.toLowerCase() ?? '';
          if (path && z[path] && MIME[ext]) { let s = ''; const b = z[path]; for (let i = 0; i < b.length; i += 32768) s += String.fromCharCode(...b.subarray(i, i + 32768)); pics.push({ src: `data:${MIME[ext]};base64,${btoa(s)}`, x: left, y: bottom + ph, w: pw, h: ph }); }
          else skipped++;
          continue;
        }
        if (!square) turned++;
        if (sh.getAttribute('Type') === 'Group' && kid(sh, 'Shapes')) {
          lose();
          const msub = own ? own.sh : subId ? ms : mGroup;
          walk(kid(sh, 'Shapes'), S, M, msub, depth + 1);
          if (label) texts.push({ text: label, cx, cy, pt, color: col(ch('Color')), ...strong });
          continue;
        }
        // geometry made of straight lines that is not the shape's rectangle: an open line (a bracket) is drawn as lines
        // with no fill, a closed outline (a triangle) as that outline, filled; a diamond stays a diamond box
        const path = outline(secs, w, h);
        const fill = c('FillPattern') === '0' || path?.noFill ? null : col(c('FillForegnd'));
        if (!fill && !lineCol) { lose(); if (label) texts.push({ text: label, cx, cy, pt, color: col(ch('Color')), ...strong }); continue; }
        /* one opacity a shape: its fill's when it has one, else its line's */
        const seen = solid(fill ? 'FillForegndTrans' : 'LineColorTrans'), more = { ...firm, ...seen, ...(Object.keys(props).length ? { props } : {}), ...(label && col(ch('Color')) ? { tc: col(ch('Color'))! } : {}) };
        /* measured on the paper: a scaled drawing's units are larger than they print */
        if (!label && !fill && w * h * scale * scale < 0.02) { tiny++; continue; }
        if (path && path.kind === 'diamond' && !path.open) {
          boxes.push({ key: id, id: uid('DB:'), text: label, shape: 'diamond', x: left, y: bottom + ph, w: pw, h: ph, color: lineCol ?? fill ?? '#1F5FD6', fill: fill ?? '#FFFFFF', pt, ...more });
          continue;
        }
        if (path && path.kind === 'other') {
          outlined++; lose();
          for (const sub of path.subs) lines.push({ pts: sub.pts.map(q => app(S, q[0], q[1])), col: lineCol ?? fill!, width: lineCol ? lw : 0.5, dash, ...seen, ...(fill && !sub.open && !path.noFill ? { fill } : {}) });
          if (label) texts.push({ text: label, cx, cy, pt, color: col(ch('Color')), ...strong });
          continue;
        }
        // an ellipse by its geometry (a row of type Ellipse); by the master's name only when the shape has no geometry
        const ellipse = rows.length ? rows.some(r => r.getAttribute('T') === 'Ellipse') : /ellipse|circle/i.test(M?.name ?? '');
        const flow = ellipse ? null : flowShape(M?.name ?? '');
        const kind = flow ? { shape: flow } : shapeOf(`${M?.name ?? ''} ${label}`, ellipse);
        /* (arcs and other curves: a box with straight sides stands for it) */
        if (!path && kind.shape === 'box' && !('icon' in kind && kind.icon)) lost.add('curve');
        boxes.push({ key: id, id: uid('DB:'), text: label, ...kind, x: left, y: bottom + ph, w: pw, h: ph, color: lineCol ?? fill ?? '#1F5FD6', fill: fill ?? (path?.noFill ? 'none' : '#FFFFFF'), pt, ...more });
      }
    };
    walk(kid(doc.documentElement, 'Shapes'), [1, 0, 0, 1, 0, 0], null, null);
    if (!W || !H) { let R = 1, T = 1; for (const b of [...boxes, ...pics]) { R = Math.max(R, b.x + b.w); T = Math.max(T, b.y); } for (const t of texts) { R = Math.max(R, t.cx + 1); T = Math.max(T, t.cy + 0.5); } W = R + 0.5; H = T + 0.5; }
    // Visio measures in inches from the bottom (in drawing units on a scaled drawing); a PDF page here in points from
    // the top
    const k = 72 * scale;
    const P = (x: number, y: number) => ({ x: x * k, y: (H - y) * k });
    const page: DPage = { boxes: [], texts: [], notes: [], links: [], ink: [], tables: [], pics: [], frames: [], covers: [] };
    const ids = new Map<string, string>();
    for (const b of boxes) {
      const tl = P(b.x, b.y), ww = b.w * k, hh = b.h * k;
      ids.set(b.key, b.id);
      const { key: _k, pt: fsPt, ...rest } = b;
      page.boxes.push({ ...rest, ...(b.icon ? { w: Math.min(48, Math.max(28, Math.min(ww, hh))), h: Math.min(48, Math.max(28, Math.min(ww, hh))) } : { w: Math.max(18, ww), h: Math.max(14, hh) }), x: tl.x + ww / 2, y: tl.y + hh / 2, fs: fsPt ?? 10 });
    }
    const glue: Record<string, { a?: string; b?: string }> = {};
    for (const cn of (all(doc, 'Connect'))) { const f = cn.getAttribute('FromSheet') ?? ''; (glue[f] ??= {})[cn.getAttribute('FromCell') === 'EndX' ? 'b' : 'a'] = cn.getAttribute('ToSheet') ?? ''; }
    for (const [id, d] of Object.entries(oneD)) {
      const p1 = P(d.a[0], d.a[1]), p2 = P(d.b[0], d.b[1]);
      // a connector with no line is a helper Visio does not draw: only its words come in
      if (d.off) { if (d.label) { page.texts.push({ id: uid('DT:'), text: d.label, x: (p1.x + p2.x) / 2, y: (p1.y + p2.y) / 2, size: d.pt ?? 10, color: '#16181D' }); if (d.big) big++; } continue; }
      // glued to a box: that box; glued to a group or a shape that did not come in as a box: the box under the end. A
      // connector glued at one end only joins the box its other end lies on, so it moves with both
      const under = (q: [number, number]) => { const pp = P(q[0], q[1]); return page.boxes.find(x => Math.abs(x.x - pp.x) <= x.w / 2 + 2 && Math.abs(x.y - pp.y) <= x.h / 2 + 2)?.id; };
      const g = glue[id] ?? {}, glued = !!(g.a || g.b);
      const a = (g.a && ids.get(g.a)) || (glued ? under(d.a) : undefined), b = (g.b && ids.get(g.b)) || (glued ? under(d.b) : undefined);
      if (a && b) page.links.push({ id: uid('DL:'), a, b, color: d.color ?? '#16181D', width: d.width, curve: d.bends ? 'elbow' : '', dash: d.dash, arrow: d.arrow, ...(d.op !== undefined ? { op: d.op } : {}), ...(d.label ? { label: d.label } : {}) });
      else {
        page.ink.push({ id: uid('K:'), col: d.color ?? '#16181D', kind: d.arrow ? 'arrow' : 'pen', straight: true, ...(d.dash ? { dash: d.dash } : {}), ...(d.op !== undefined ? { op: d.op } : {}), pts: [[p1.x, p1.y, d.width], [p2.x, p2.y, d.width]] });
        if (d.label) { page.texts.push({ id: uid('DT:'), text: d.label, x: (p1.x + p2.x) / 2, y: (p1.y + p2.y) / 2, size: d.pt ?? 10, color: '#16181D' }); if (d.big) big++; }
      }
    }
    for (const l of lines) page.ink.push({ id: uid('K:'), col: l.col, kind: 'pen', straight: true, ...(l.dash ? { dash: l.dash } : {}), ...(l.fill ? { fill: l.fill } : {}), ...(l.op !== undefined ? { op: l.op } : {}), pts: l.pts.map(q => { const pp = P(q[0], q[1]); return [pp.x, pp.y, l.width] as [number, number, number]; }) });
    // words on their own are centred in their shape, as Visio shows them
    for (const t of texts) {
      const size = t.pt ?? 10, rows = t.text.split('\n'), c0 = P(t.cx, t.cy), wide = Math.max(...rows.map(r => textWidth(r, size, false)));
      page.texts.push({ id: uid('DT:'), text: t.text, x: c0.x - wide / 2, y: c0.y - ((rows.length - 1) * size * 1.3) / 2 + size * 0.35, size, color: t.color ?? '#16181D', ...(t.b ? { b: true } : {}) });
    }
    for (const p of pics) { const tl = P(p.x, p.y); page.pics.push({ id: uid('DP:'), x: tl.x, y: tl.y, w: p.w * k, h: p.h * k, src: p.src }); }
    if (pg.bg) { bgDone.set(pg.id, { page, h: H * k }); continue; }
    // its background's items go first, so they sit behind (a background can have a background of its own). Visio lines a
    // background up by the bottom-left corner, so on a page of another height its items move down by the difference
    for (let b = pg.back, n = 0; b && n < 5; n++) {
      const bp = bgDone.get(b); if (!bp) break;
      const items = structuredClone(bp.page), dy = H * k - bp.h;
      if (dy) {
        for (const x of [...items.boxes, ...items.texts, ...items.notes, ...items.tables, ...items.pics]) x.y += dy;
        for (const x of items.ink) mapInk(x, q => [q[0], q[1] + dy, q[2]]);
      }
      for (const key of ['boxes', 'texts', 'notes', 'links', 'ink', 'tables', 'pics'] as const) (page[key] as unknown[]).unshift(...(items[key] as unknown[]));
      b = backs.find(x => x.id === b)?.back ?? '';
    }
    page.title = pg.name.slice(0, 60); out.push({ name: pg.name, w: W * k, h: H * k, page, skipped });
  }
  if (turned) visioNotes.push(tn(turned, '{n} shape turned at an angle Draw cannot show (they stand upright)', '{n} shapes turned at an angle Draw cannot show (they stand upright)'));
  if (hidden) visioNotes.push(tn(hidden, '{n} shape on hidden layers', '{n} shapes on hidden layers'));
  if (outlined) visioNotes.push(tn(outlined, '{n} shape with an outline of their own, kept as lines (they cannot be resized as boxes)', '{n} shapes with an outline of their own, kept as lines (they cannot be resized as boxes)'));
  if (tiny) visioNotes.push(tn(tiny, '{n} tiny shape with no fill and no words, left out', '{n} tiny shapes with no fill and no words, left out'));
  if (big) visioNotes.push(tn(big, '{n} text larger than 48 pt, shown at 48 pt', '{n} texts larger than 48 pt, shown at 48 pt'));
  if (lost.list) visioNotes.push(lost.list);
  if (!out.length) throw new Error(t('no page in this drawing'));
  return out;
}

/** A shape's straight-line geometry in its own inches: 'rect' (its rectangle, or nothing to go by), 'diamond', or 'other'
 *  with each path's points. Null when a row is a curve (arcs, splines): the shape comes in as before. */
function outline(secs: Element[], w: number, h: number): { kind: 'rect' | 'diamond' | 'other'; noFill: boolean; open?: boolean; subs: { pts: [number, number][]; open: boolean }[] } | null {
  if (!secs.length) return { kind: 'rect', noFill: false, subs: [] };
  const v = (r: Element, n: string) => parseFloat(kids(r, 'Cell').find(x => x.getAttribute('N') === n)?.getAttribute('V') ?? '');
  const subs: { pts: [number, number][]; open: boolean }[] = [];
  let noFill = false;
  for (const sec of secs) {
    if (kids(sec, 'Cell').find(x => x.getAttribute('N') === 'NoFill')?.getAttribute('V') === '1') noFill = true;
    const rows = kids(sec, 'Row').sort((a, b) => Number(a.getAttribute('IX')) - Number(b.getAttribute('IX')));
    let cur: [number, number][] = [];
    for (const r of rows) {
      const t = r.getAttribute('T') ?? '', rel = t.startsWith('Rel'), x = v(r, 'X') * (rel ? w : 1), y = v(r, 'Y') * (rel ? h : 1);
      if (t === 'Ellipse') return { kind: 'rect', noFill, subs: [] };
      if (!/^(Rel)?(MoveTo|LineTo)$/.test(t)) return null;
      if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
      if (/MoveTo$/.test(t)) { if (cur.length > 1) subs.push({ pts: cur, open: true }); cur = [[x, y]]; }
      else { if (!cur.length) cur = [[0, 0]]; cur.push([x, y]); }
    }
    if (cur.length > 1) subs.push({ pts: cur, open: true });
  }
  const near = (a: [number, number], b: [number, number]) => Math.abs(a[0] - b[0]) < 1e-3 * Math.max(1, w) && Math.abs(a[1] - b[1]) < 1e-3 * Math.max(1, h);
  for (const s of subs) s.open = !near(s.pts[0], s.pts[s.pts.length - 1]);
  if (subs.length !== 1 || subs[0].open) return { kind: 'other', noFill, subs };
  // the four corners (a rectangle) or the four side middles (a diamond), in any order
  const pts = subs[0].pts.slice(0, -1), has = (q: [number, number][]) => pts.length === 4 && q.every(c => pts.some(p => near(p, c)));
  if (has([[0, 0], [w, 0], [w, h], [0, h]])) return { kind: 'rect', noFill, subs };
  if (has([[w / 2, 0], [w, h / 2], [w / 2, h], [0, h / 2]])) return { kind: 'diamond', noFill, open: false, subs };
  return { kind: 'other', noFill, subs };
}
