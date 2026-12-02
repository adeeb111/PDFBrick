// Visio drawings (.vsdx) into Draw: every page becomes a page of a drawing, its shapes boxes (a router, switch, server…
// by its master's name gets that device's icon), its connectors lines between them, its texts and pictures kept. Ported
// from topogram's TopoDraw (readVsdx, src/page/27b_diagram_import.part) with Adeeb's permission. Read here, nothing sent.
import { strFromU8 } from 'fflate';
import { safeUnzip, parseSafeXml } from '../formats/zip';
import { uid, type DBox, type DPage } from './model';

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

export interface VisioPage { name: string; w: number; h: number; page: DPage; skipped: number }

/** What the last readVsdx left out, in plain words. */
export const visioNotes: string[] = [];

export function readVsdx(bytes: Uint8Array): VisioPage[] {
  let z: Record<string, Uint8Array>;
  try { z = safeUnzip(bytes); } catch (e) {
    // the .vsd advice is for an old binary drawing only; a .vsdx (a zip) that cannot be unpacked is damaged
    if (bytes[0] === 0xd0 && bytes[1] === 0xcf && bytes[2] === 0x11 && bytes[3] === 0xe0) throw new Error('it is an older .vsd drawing; save it as .vsdx in Visio and open that');
    if (bytes[0] === 0x50 && bytes[1] === 0x4b) throw new Error(/limit|more than/.test((e as Error).message) ? (e as Error).message : 'the drawing is damaged or cut short');
    throw new Error('not a .vsdx file');
  }
  const text = (p: string | null) => (p && z[p] ? strFromU8(z[p]) : '');
  const rels = (p: string) => { const out: Record<string, string> = {}; const d = text(p); if (d) for (const r of (all(xml(d), 'Relationship'))) out[r.getAttribute('Id') ?? ''] = r.getAttribute('Target') ?? ''; return out; };
  const cell = (sh: Element | null, n: string) => kids(sh, 'Cell').find(c => c.getAttribute('N') === n)?.getAttribute('V') ?? null;
  const pagesXml = text('visio/pages/pages.xml');
  if (!pagesXml) throw new Error('no pages in this drawing');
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
  if (listed.length > list.length) visioNotes.push(`${listed.length - list.length} page${listed.length - list.length === 1 ? '' : 's'} listed in the file but missing from it`);
  if (list.length > 50) visioNotes.push(`${list.length - 50} pages after the first 50`);
  if (backs.length > 10) visioNotes.push(`${backs.length - 10} background page${backs.length - 10 === 1 ? '' : 's'} after the first 10 (title blocks or borders on the pages that use them)`);
  const out: VisioPage[] = [], bgDone = new Map<string, DPage>();
  for (const pg of [...backs.slice(0, 10), ...list.slice(0, 50)]) {
    const doc = xml(text(pg.path)), prels = rels(pg.path!.replace(/pages\/(page\d+\.xml)$/, 'pages/_rels/$1.rels'));
    let W = Number(cell(pg.ps, 'PageWidth')) || 0, H = Number(cell(pg.ps, 'PageHeight')) || 0;
    type Up = { x: number; y: number };
    const boxes: (Omit<DBox, 'x' | 'y'> & Up & { key: string; pt?: number })[] = [], texts: { text: string; x: number; y: number; w: number; h: number; pt?: number; color?: string | null }[] = [];
    const pics: { src: string; x: number; y: number; w: number; h: number }[] = [], oneD: Record<string, { a: [number, number]; b: [number, number]; label: string; color: string | null; dash: '' | 'dash' | 'dot'; arrow: '' | 'to' | 'from' | 'both'; width: number }> = {};
    let skipped = 0;
    const walk = (shapes: Element | null, ox: number, oy: number, mParent: { name: string; sh: Element | null } | null, depth = 0) => {
      // groups inside groups past any real drawing's depth: a crafted file, refused before the stack overflows
      if (depth > 40) throw new Error('its groups are nested too deeply');
      for (const sh of kids(shapes, 'Shape')) {
        const M = masters[sh.getAttribute('Master') ?? ''] ?? mParent, ms = M?.sh ?? null;
        const c = (n: string) => cell(sh, n) ?? cell(ms, n), num = (n: string, d: number) => { const v = parseFloat(c(n) ?? ''); return isNaN(v) ? d : v; };
        const id = sh.getAttribute('ID') ?? '', label = (kid(sh, 'Text') ?? (sh.getAttribute('Master') ? null : kid(ms, 'Text')))?.textContent?.replace(/\r/g, '').trim() ?? ''; /* an instance without its own text does not show its master's placeholder */
        const w = num('Width', 1), h = num('Height', 0.75), left = ox + num('PinX', 0) - num('LocPinX', w / 2), bottom = oy + num('PinY', 0) - num('LocPinY', h / 2);
        // colours as #rrggbb, or as RGB(r,g,b) / HSL as some writers store them
        const col = (v: string | null) => {
          if (!v) return null;
          if (/^#[0-9a-f]{6}$/i.test(v)) return v.toUpperCase();
          const m = /^RGB\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*\)$/i.exec(v.trim());
          return m ? `#${[m[1], m[2], m[3]].map(n => Math.min(255, +n).toString(16).padStart(2, '0')).join('').toUpperCase()}` : null;
        };
        // the text's own size and colour (Character section, first run) and the line's weight, as the drawing set them
        const charCell = (e: Element | null, n: string) => { const sec = kids(e, 'Section').find(x => x.getAttribute('N') === 'Character'); const row = kid(sec ?? null, 'Row'); return kids(row, 'Cell').find(x => x.getAttribute('N') === n)?.getAttribute('V') ?? null; };
        const ch = (n: string) => charCell(sh, n) ?? charCell(ms, n);
        const pt = (() => { const v = parseFloat(ch('Size') ?? ''); return isNaN(v) ? undefined : Math.max(6, Math.min(48, Math.round(v * 72))); })();
        const lw = (() => { const v = parseFloat(c('LineWeight') ?? ''); return isNaN(v) ? 1.5 : Math.max(0.5, Math.min(8, v * 72)); })();
        const lineCol = c('LinePattern') === '0' ? null : col(c('LineColor')) ?? '#000000', pat = Number(c('LinePattern') ?? 1), dash: '' | 'dash' | 'dot' = pat === 3 || pat === 10 ? 'dot' : pat >= 2 ? 'dash' : '';
        if (c('BeginX') != null && c('EndX') != null) {
          const ba = Number(c('BeginArrow')) > 0, ea = Number(c('EndArrow')) > 0;
          oneD[id] = { a: [ox + num('BeginX', 0), oy + num('BeginY', 0)], b: [ox + num('EndX', 0), oy + num('EndY', 0)], label, color: lineCol, dash, arrow: ea && ba ? 'both' : ea ? 'to' : ba ? 'from' : '', width: lw };
          continue;
        }
        if (sh.getAttribute('Type') === 'Foreign') {
          const fd = kid(sh, 'ForeignData'), path = fd ? relPath(pg.path!, prels[rid(kid(fd, 'Rel')) ?? '']) : null, ext = path?.split('.').pop()?.toLowerCase() ?? '';
          if (path && z[path] && MIME[ext]) { let s = ''; const b = z[path]; for (let i = 0; i < b.length; i += 32768) s += String.fromCharCode(...b.subarray(i, i + 32768)); pics.push({ src: `data:${MIME[ext]};base64,${btoa(s)}`, x: left, y: bottom + h, w, h }); }
          else skipped++;
          continue;
        }
        if (sh.getAttribute('Type') === 'Group' && kid(sh, 'Shapes')) { walk(kid(sh, 'Shapes'), left, bottom, M, depth + 1); if (label) texts.push({ text: label, x: left, y: bottom + h, w, h, pt, color: col(ch('Color')) }); continue; }
        const fill = c('FillPattern') === '0' ? null : col(c('FillForegnd'));
        if (!fill && !lineCol) { if (label) texts.push({ text: label, x: left, y: bottom + h, w, h, pt, color: col(ch('Color')) }); continue; }
        if (!label && !fill && w * h < 0.02) continue;
        // an ellipse by its geometry (a row of type Ellipse); by the master's name only when the shape has no geometry
        const geoOf = (e: Element | null) => kids(e, 'Section').filter(x => x.getAttribute('N') === 'Geometry').flatMap(g => kids(g, 'Row'));
        const rows = geoOf(sh).length ? geoOf(sh) : geoOf(ms);
        const ellipse = rows.length ? rows.some(r => r.getAttribute('T') === 'Ellipse') : /ellipse|circle/i.test(M?.name ?? '');
        const kind = shapeOf(`${M?.name ?? ''} ${label}`, ellipse);
        boxes.push({ key: id, id: uid('DB:'), text: label, ...kind, x: left, y: bottom + h, w, h, color: lineCol ?? fill ?? '#1F5FD6', fill: fill ?? '#FFFFFF', pt });
      }
    };
    walk(kid(doc.documentElement, 'Shapes'), 0, 0, null);
    if (!W || !H) { let R = 1, T = 1; for (const b of [...boxes, ...texts, ...pics]) { R = Math.max(R, b.x + b.w); T = Math.max(T, b.y); } W = R + 0.5; H = T + 0.5; }
    // Visio measures in inches from the bottom; a PDF page here in points from the top
    const P = (x: number, y: number) => ({ x: x * 72, y: (H - y) * 72 });
    const page: DPage = { boxes: [], texts: [], notes: [], links: [], ink: [], tables: [], pics: [], frames: [], covers: [] };
    const ids = new Map<string, string>();
    for (const b of boxes) {
      const tl = P(b.x, b.y), ww = b.w * 72, hh = b.h * 72;
      ids.set(b.key, b.id);
      const { key: _k, pt: fsPt, ...rest } = b;
      page.boxes.push({ ...rest, ...(b.icon ? { w: Math.min(48, Math.max(28, Math.min(ww, hh))), h: Math.min(48, Math.max(28, Math.min(ww, hh))) } : { w: Math.max(18, ww), h: Math.max(14, hh) }), x: tl.x + ww / 2, y: tl.y + hh / 2, fs: fsPt ?? 10 });
    }
    const glue: Record<string, { a?: string; b?: string }> = {};
    for (const cn of (all(doc, 'Connect'))) { const f = cn.getAttribute('FromSheet') ?? ''; (glue[f] ??= {})[cn.getAttribute('FromCell') === 'EndX' ? 'b' : 'a'] = cn.getAttribute('ToSheet') ?? ''; }
    for (const [id, d] of Object.entries(oneD)) {
      // glued to a box: that box; glued to a group or a shape that did not come in as a box: the box under the end
      const under = (q: [number, number]) => { const pp = P(q[0], q[1]); return page.boxes.find(x => Math.abs(x.x - pp.x) <= x.w / 2 + 2 && Math.abs(x.y - pp.y) <= x.h / 2 + 2)?.id; };
      const g = glue[id] ?? {}, a = (g.a && ids.get(g.a)) || (g.a ? under(d.a) : undefined), b = (g.b && ids.get(g.b)) || (g.b ? under(d.b) : undefined);
      if (a && b) page.links.push({ id: uid('DL:'), a, b, color: d.color ?? '#16181D', width: d.width, curve: '', dash: d.dash, arrow: d.arrow, ...(d.label ? { label: d.label } : {}) });
      else {
        const p1 = P(d.a[0], d.a[1]), p2 = P(d.b[0], d.b[1]);
        page.ink.push({ id: uid('K:'), col: d.color ?? '#16181D', kind: d.arrow ? 'arrow' : 'pen', pts: [[p1.x, p1.y, d.width], [p2.x, p2.y, d.width]] });
        if (d.label) page.texts.push({ id: uid('DT:'), text: d.label, x: (p1.x + p2.x) / 2, y: (p1.y + p2.y) / 2, size: 10, color: '#16181D' });
      }
    }
    for (const t of texts) { const tl = P(t.x, t.y); page.texts.push({ id: uid('DT:'), text: t.text, x: tl.x, y: tl.y + (t.pt ?? 10) * 1.2, size: t.pt ?? 10, color: t.color ?? '#16181D' }); }
    for (const p of pics) { const tl = P(p.x, p.y); page.pics.push({ id: uid('DP:'), x: tl.x, y: tl.y, w: p.w * 72, h: p.h * 72, src: p.src }); }
    if (pg.bg) { bgDone.set(pg.id, page); continue; }
    // its background's items go first, so they sit behind (a background can have a background of its own)
    for (let b = pg.back, n = 0; b && n < 5; n++) {
      const bp = bgDone.get(b); if (!bp) break;
      for (const k of ['boxes', 'texts', 'notes', 'links', 'ink', 'tables', 'pics'] as const) (page[k] as unknown[]).unshift(...structuredClone(bp[k] as unknown[]));
      b = backs.find(x => x.id === b)?.back ?? '';
    }
    page.title = pg.name.slice(0, 60); out.push({ name: pg.name, w: W * 72, h: H * 72, page, skipped });
  }
  if (!out.length) throw new Error('no page in this drawing');
  return out;
}
