// Placing a file's pages on new sheets (pages per sheet, booklet, poster, fit to paper, all on one page) the way they
// show on screen: only their visible (crop) area, turned as the file turns them, with filled form answers and printed
// comments drawn in. Print Studio does the same in print/build.ts; pdf-lib's embedPages alone takes a page as stored
// (whole media box, never turned) and leaves out everything that sits on top of it.
import { visibleBox } from './page-size';
import { PDFDocument, PDFName, PDFDict, PDFArray, PDFNumber, PDFRef, PDFString, PDFHexString, PDFObjectCopier, degrees, type PDFPage, type PDFEmbeddedPage } from 'pdf-lib';
import { flattenForPrint } from '../print/annots';
import { refreshFields } from './form-flatten';
import { carryLayers, markLayers, named } from './carry';
import { userUnit } from './page-size';

/** An embedded page: its turn, its size as shown in points (/UserUnit counted) and its user unit `u` (how many
 *  points one of its own units is), so it is drawn at its shown size. */
export interface Shown { e: PDFEmbeddedPage; turn: number; w: number; h: number; u: number; src: PDFPage }

/** Form answers and printable comments become part of each page, and an empty page gets empty content, so the pages
 *  can be placed. With `keepFields` the form fields stay as they are (to be placed live by placeFields). Changes the
 *  loaded copy only. */
export async function readyToPlace(src: PDFDocument, keepFields = false): Promise<PDFDocument> {
  if (!keepFields) await refreshFields(src);
  // what shows on screen is placed, so a comment shown but not marked for printing is drawn too (hidden ones are not)
  for (const p of src.getPages()) {
    const annots = p.node.lookup(PDFName.of('Annots'));
    if (!(annots instanceof PDFArray)) continue;
    for (let k = 0; k < annots.size(); k++) {
      const a = annots.lookup(k);
      if (!(a instanceof PDFDict) || (keepFields && a.get(PDFName.of('Subtype'))?.toString() === '/Widget')) continue;
      const f = a.lookup(PDFName.of('F')), flags = f instanceof PDFNumber ? f.asNumber() : 0;
      if (flags & (2 | 32)) continue;
      a.set(PDFName.of('F'), PDFNumber.of(flags | 4));
      if (!a.has(PDFName.of('AP'))) appearance(src, a);
    }
  }
  flattenForPrint(src, src.getPageIndices(), true, keepFields, 'screen');
  for (const p of src.getPages()) if (!p.node.get(PDFName.of('Contents'))) p.node.set(PDFName.of('Contents'), src.context.register(src.context.stream('')));
  return src;
}

const nums = (v: unknown) => (v instanceof PDFArray ? v.asArray().map(n => (n instanceof PDFNumber ? n.asNumber() : NaN)) : []);
const f2 = (v: number) => (Number.isFinite(v) ? +v.toFixed(2) : 0);

/** A plain look for a comment written without one (readers draw their own; a copy of the page needs it written).
 *  Boxes, circles, lines, ink, text markup, typed comments and note icons; anything else stays as it is. */
export function appearance(doc: PDFDocument, a: PDFDict) {
  const sub = a.get(PDFName.of('Subtype'))?.toString() ?? '', r = nums(a.lookup(PDFName.of('Rect')));
  if (r.length < 4 || r.some(Number.isNaN)) return;
  const x0 = Math.min(r[0], r[2]), y0 = Math.min(r[1], r[3]), w = Math.abs(r[2] - r[0]), h = Math.abs(r[3] - r[1]);
  if (!(w > 0 && h > 0)) return;
  const c = nums(a.lookup(PDFName.of('C'))), ic = nums(a.lookup(PDFName.of('IC')));
  const col = (k: number[], op: string) => (k.length === 3 ? `${k.map(f2).join(' ')} ${op}` : k.length === 1 ? `${f2(k[0])} ${op === 'RG' ? 'G' : 'g'}` : '');
  const bs = a.lookup(PDFName.of('BS')), bw = bs instanceof PDFDict && bs.lookup(PDFName.of('W')) instanceof PDFNumber ? (bs.lookup(PDFName.of('W')) as PDFNumber).asNumber() : 1;
  const pt = (x: number, y: number) => `${f2(x - x0)} ${f2(y - y0)}`;
  const ops: string[] = [];
  let font = false;
  if (sub === '/Square' || sub === '/Circle') {
    const i = bw / 2, k = 0.5523, cx = w / 2, cy = h / 2, rx = w / 2 - i, ry = h / 2 - i;
    const path = sub === '/Square' ? `${f2(i)} ${f2(i)} ${f2(w - bw)} ${f2(h - bw)} re`
      : `${f2(cx + rx)} ${f2(cy)} m ${f2(cx + rx)} ${f2(cy + ry * k)} ${f2(cx + rx * k)} ${f2(cy + ry)} ${f2(cx)} ${f2(cy + ry)} c ${f2(cx - rx * k)} ${f2(cy + ry)} ${f2(cx - rx)} ${f2(cy + ry * k)} ${f2(cx - rx)} ${f2(cy)} c ${f2(cx - rx)} ${f2(cy - ry * k)} ${f2(cx - rx * k)} ${f2(cy - ry)} ${f2(cx)} ${f2(cy - ry)} c ${f2(cx + rx * k)} ${f2(cy - ry)} ${f2(cx + rx)} ${f2(cy - ry * k)} ${f2(cx + rx)} ${f2(cy)} c`;
    ops.push(`${f2(bw)} w`, col(c.length ? c : [0], 'RG'), col(ic, 'rg'), `${path} ${ic.length ? 'B' : 'S'}`);
  } else if (sub === '/Line' || sub === '/Ink') {
    const lines = sub === '/Line' ? [nums(a.lookup(PDFName.of('L')))] : (a.lookup(PDFName.of('InkList')) instanceof PDFArray ? (a.lookup(PDFName.of('InkList')) as PDFArray).asArray().map(l => nums(l instanceof PDFRef ? doc.context.lookup(l) : l)) : []);
    ops.push(`${f2(bw)} w 1 J 1 j`, col(c.length ? c : [0], 'RG'));
    for (const l of lines) if (l.length >= 4) ops.push(`${pt(l[0], l[1])} m ${Array.from({ length: l.length / 2 - 1 }, (_, j) => `${pt(l[2 + j * 2], l[3 + j * 2])} l`).join(' ')} S`);
  } else if (['/Highlight', '/Underline', '/StrikeOut', '/Squiggly'].includes(sub)) {
    const q = nums(a.lookup(PDFName.of('QuadPoints')));
    ops.push(sub === '/Highlight' ? '/GS0 gs' : '1 w', col(c.length ? c : [1, 1, 0], sub === '/Highlight' ? 'rg' : 'RG'));
    for (let k = 0; k + 7 < q.length; k += 8) {
      const xs = [q[k], q[k + 2], q[k + 4], q[k + 6]], ys = [q[k + 1], q[k + 3], q[k + 5], q[k + 7]];
      const l = Math.min(...xs), rr = Math.max(...xs), b = Math.min(...ys), t = Math.max(...ys);
      if (sub === '/Highlight') ops.push(`${pt(l, b)} ${f2(rr - l)} ${f2(t - b)} re f`);
      else { const y = sub === '/StrikeOut' ? (b + t) / 2 : b + 1; ops.push(`${pt(l, y)} m ${pt(rr, y)} l S`); }
    }
  } else if (sub === '/FreeText') {
    const da = String((a.lookup(PDFName.of('DA')) as PDFString | undefined)?.decodeText?.() ?? '');
    const size = Number(/([\d.]+)\s+Tf/.exec(da)?.[1]) || 11, colour = /([\d.]+\s+[\d.]+\s+[\d.]+\s+rg|[\d.]+\s+g)\s*$/.exec(da.replace(/\/\S+\s+[\d.]+\s+Tf/, '').trim())?.[1] ?? '0 g';
    const v = a.lookup(PDFName.of('Contents')), text = v instanceof PDFString || v instanceof PDFHexString ? v.decodeText() : '';
    /* (accented Latin letters have the same numbers in the font; other scripts are not in it) */
    const safe = (s: string) => s.normalize('NFC').replace(/([\\()])/g, '\\$1').replace(/[^\x20-\x7E]/gu, c => (/[\u00a0-\u00ff]/.test(c) ? `\\${c.charCodeAt(0).toString(8)}` : '?'));
    ops.push(col(c, 'RG') ? `${col(c, 'RG')} 1 w 0.5 0.5 ${f2(w - 1)} ${f2(h - 1)} re S` : '', 'BT', `/Helv ${f2(size)} Tf ${colour}`, `2 ${f2(h - size - 2)} Td ${f2(size * 1.2)} TL`);
    for (const line of text.split(/\r\n|\r|\n/)) ops.push(`(${safe(line)}) Tj T*`);
    ops.push('ET');
    font = true;
  } else if (sub === '/Text') {
    // the note icon: a small filled square in the note's colour, as readers show a closed note
    const s = Math.min(w, h, 20);
    ops.push(col(c.length ? c : [1, 0.9, 0.3], 'rg'), '0 G 0.5 w', `0.5 ${f2(h - s + 0.5)} ${f2(s - 1)} ${f2(s - 1)} re B`);
  } else return;
  const res: Record<string, unknown> = {};
  if (font) res.Font = { Helv: { Type: 'Font', Subtype: 'Type1', BaseFont: 'Helvetica', Encoding: 'WinAnsiEncoding' } };
  if (sub === '/Highlight') res.ExtGState = { GS0: { BM: 'Multiply' } };
  const stream = doc.context.stream(ops.filter(Boolean).join('\n'), { Type: 'XObject', Subtype: 'Form', BBox: [0, 0, w, h], Resources: res } as never);
  a.set(PDFName.of('AP'), doc.context.obj({ N: doc.context.register(stream) }));
}

/** The pages embedded by their visible area, with their turn and their size as shown (a page that sets /UserUnit
 *  shows that many times its boxes' numbers). */
export async function embedShown(out: PDFDocument, pages: PDFPage[]): Promise<Shown[]> {
  const boxes = pages.map(p => { const b = visibleBox(p); return { left: b.x, bottom: b.y, right: b.x + b.width, top: b.y + b.height }; });
  if (pages.length) markLayers(pages[0].doc);
  const emb = await out.embedPages(pages, boxes);
  // a layer hidden in the file stays hidden
  if (pages.length) carryLayers(pages[0].doc, out);
  return emb.map((e, k) => {
    const turn = ((pages[k].getRotation().angle % 360) + 360) % 360, u = userUnit(pages[k]);
    return { e, turn, w: (turn % 180 ? e.height : e.width) * u, h: (turn % 180 ? e.width : e.height) * u, u, src: pages[k] };
  });
}

/** Where a point of the source page lands on the sheet when the page is drawn with its shown bottom-left corner at
 *  (x, y) and scaled by s. */
function mapper(p: Shown, x: number, y: number, s: number) {
  const b = visibleBox(p.src), r = p.turn, W = p.w * s, H = p.h * s;
  return (px: number, py: number): [number, number] => {
    const u = (px - b.x) * s * p.u, v = (py - b.y) * s * p.u;
    if (r === 90) return [x + v, y + H - u];
    if (r === 180) return [x + W - u, y + H - v];
    if (r === 270) return [x + W - v, y + u];
    return [x + u, y + v];
  };
}

/** Draws a page with its shown bottom-left corner at (x, y), scaled by s, upright as it shows on screen. */
export function drawShown(sheet: PDFPage, p: Shown, x: number, y: number, s: number) {
  const W = p.w * s, H = p.h * s, r = p.turn;
  const [ox, oy] = r === 90 ? [x, y + H] : r === 180 ? [x + W, y + H] : r === 270 ? [x + W, y] : [x, y];
  sheet.drawPage(p.e, { x: ox, y: oy, xScale: s * p.u, yScale: s * p.u, rotate: degrees(-r) });
}

const num = (a: PDFArray, k: number) => { const v = a.lookup(k); return v instanceof PDFNumber ? v.asNumber() : NaN; };

/** The page's links, placed on the sheet where the page was drawn: web links keep their address, and a link to a
 *  page of the file opens the sheet that page went to (`sheetOf`, by the source page's index). */
export function placeLinks(out: PDFDocument, sheet: PDFPage, p: Shown, x: number, y: number, s: number, sheetOf: (srcIndex: number) => PDFRef | undefined, srcPages: PDFPage[]) {
  const annots = p.src.node.lookup(PDFName.of('Annots'));
  if (!(annots instanceof PDFArray)) return;
  const at = mapper(p, x, y, s), b = visibleBox(p.src);
  const index = new Map(srcPages.map((q, i) => [q.ref.toString(), i]));
  for (let k = 0; k < annots.size(); k++) {
    const a = annots.lookup(k);
    if (!(a instanceof PDFDict) || a.get(PDFName.of('Subtype'))?.toString() !== '/Link') continue;
    const rect = a.lookup(PDFName.of('Rect'));
    if (!(rect instanceof PDFArray) || rect.size() < 4) continue;
    // only the part of the link inside the visible area
    const x0 = Math.max(b.x, Math.min(num(rect, 0), num(rect, 2))), x1 = Math.min(b.x + b.width, Math.max(num(rect, 0), num(rect, 2)));
    const y0 = Math.max(b.y, Math.min(num(rect, 1), num(rect, 3))), y1 = Math.min(b.y + b.height, Math.max(num(rect, 1), num(rect, 3)));
    if (!(x1 > x0 && y1 > y0)) continue;
    const act = a.lookup(PDFName.of('A'));
    let target: Record<string, unknown> | undefined;
    const uri = act instanceof PDFDict && act.get(PDFName.of('S'))?.toString() === '/URI' ? act.lookup(PDFName.of('URI')) : undefined;
    if (uri instanceof PDFString || uri instanceof PDFHexString) target = { A: { S: 'URI', URI: uri.clone() } };
    else {
      const goTo = (x: unknown) => (x instanceof PDFDict && x.get(PDFName.of('S'))?.toString() === '/GoTo' ? x.lookup(PDFName.of('D')) : undefined);
      /* the page it opens: its /Dest, its action, or a GoTo among its extra actions (on release, on press) */
      const aa = a.lookup(PDFName.of('AA')), extra = aa instanceof PDFDict ? ['U', 'D'].map(k => goTo(aa.lookup(PDFName.of(k)))).find(x => x !== undefined) : undefined;
      let dest = named(p.src.doc, a.lookup(PDFName.of('Dest')) ?? goTo(act) ?? extra);
      if (dest instanceof PDFDict) dest = dest.lookup(PDFName.of('D'));
      /* a page reference, or the page's number in the file */
      const to = dest instanceof PDFArray ? dest.get(0) : undefined;
      const i = to instanceof PDFRef ? index.get(to.toString()) : to instanceof PDFNumber && Number.isInteger(to.asNumber()) && to.asNumber() >= 0 && to.asNumber() < srcPages.length ? to.asNumber() : undefined;
      const ref = i === undefined ? undefined : sheetOf(i);
      if (ref) target = { Dest: [ref, PDFName.of('Fit')] };
      /* a link that opens another file or runs a reader command (next page, print) keeps its action */
      else if (act instanceof PDFDict && ['/GoToR', '/GoToE', '/Launch', '/Named'].includes(act.get(PDFName.of('S'))?.toString() ?? '')) target = { A: PDFObjectCopier.for(p.src.doc.context, out.context).copy(act) };
    }
    if (!target) continue;
    const pts = [at(x0, y0), at(x1, y1)];
    const r = [Math.min(pts[0][0], pts[1][0]), Math.min(pts[0][1], pts[1][1]), Math.max(pts[0][0], pts[1][0]), Math.max(pts[0][1], pts[1][1])];
    const link = out.context.register(out.context.obj({ Type: 'Annot', Subtype: 'Link', Rect: r, Border: [0, 0, 0], ...target } as never));
    const list = sheet.node.lookup(PDFName.of('Annots'));
    if (list instanceof PDFArray) list.push(link); else sheet.node.set(PDFName.of('Annots'), out.context.obj([link]));
  }
}

/** The form, live, on pages placed one to one and unturned (each sheet turned as its page was): the fields keep their
 *  answers and can still be filled, each box moved and sized to where its page went. Only for pages readied with
 *  readyToPlace(src, true). */
export function placeFields(src: PDFDocument, out: PDFDocument, placed: { p: Shown; sheet: PDFPage; x: number; y: number; s: number }[]) {
  const acro = src.catalog.lookup(PDFName.of('AcroForm'));
  if (!(acro instanceof PDFDict)) return;
  const ctx = out.context, copier = PDFObjectCopier.for(src.context, ctx);
  // a box names its page (/P) and a button may open a page: those point at the new sheets, so the copy does not
  // bring the old pages along
  const mapped = (copier as unknown as { traversedObjects: Map<unknown, unknown> }).traversedObjects;
  for (const { p, sheet } of placed) mapped.set(p.src.ref, sheet.ref);
  const form = ctx.obj({});
  for (const [k, v] of acro.entries()) if (k.asString() !== '/XFA') form.set(k, copier.copy(v));
  out.catalog.set(PDFName.of('AcroForm'), ctx.register(form));
  for (const { p, sheet, x, y, s } of placed) {
    const annots = p.src.node.lookup(PDFName.of('Annots'));
    if (!(annots instanceof PDFArray)) continue;
    const at = mapper({ ...p, turn: 0 }, x, y, s);
    for (let k = 0; k < annots.size(); k++) {
      const raw = annots.get(k), a = annots.lookup(k);
      if (!(a instanceof PDFDict) || a.get(PDFName.of('Subtype'))?.toString() !== '/Widget') continue;
      const rect = a.lookup(PDFName.of('Rect'));
      if (!(rect instanceof PDFArray) || rect.size() < 4) continue;
      const copy = copier.copy(raw), ref = copy instanceof PDFRef ? copy : ctx.register(copy as PDFDict), d = ctx.lookup(ref);
      if (!(d instanceof PDFDict)) continue;
      const [x0, y0] = at(num(rect, 0), num(rect, 1)), [x1, y1] = at(num(rect, 2), num(rect, 3));
      d.set(PDFName.of('Rect'), ctx.obj([Math.min(x0, x1), Math.min(y0, y1), Math.max(x0, x1), Math.max(y0, y1)]));
      d.set(PDFName.of('P'), sheet.ref);
      // a signature signed the old file's bytes and would be shown as broken in the new one: its look stays, the
      // signature itself does not
      for (let f: unknown = d, guard = 0; f instanceof PDFDict && guard < 50; f = f.lookup(PDFName.of('Parent')), guard++) {
        if (f.has(PDFName.of('FT'))) { if (f.get(PDFName.of('FT'))?.toString() === '/Sig' && f.has(PDFName.of('V'))) { f.delete(PDFName.of('V')); form.delete(PDFName.of('SigFlags')); } break; }
      }
      const list = sheet.node.lookup(PDFName.of('Annots'));
      if (list instanceof PDFArray) list.push(ref); else sheet.node.set(PDFName.of('Annots'), ctx.obj([ref]));
    }
  }
}
