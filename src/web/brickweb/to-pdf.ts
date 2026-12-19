// A whole website as one PDF: each page as a computer shows it, cut between lines, with its words there to search and
// copy, its links working (between the website's pages inside the PDF, others to the web) and a bookmark for each page.
import { uriString } from '../../core/info-date';
import { PDFArray, PDFDocument, PDFName, PDFNull, PDFNumber, type PDFRef } from 'pdf-lib';
import { drawing, withPage } from './draw';
import type { Finder } from './page';
import { Stamper } from '../../tools/_text';
import { writeOutline } from '../../core/carry';

/** The width a page is laid out at, and the paper (A4 or Letter). */
const WIDE = 1080, PAPER = { a4: [595.28, 841.89], letter: [612, 792] } as const, EDGE = 24;
type Box = { x: number; y: number; w: number; h: number };
const own = (doc: Document, r: DOMRect): Box => ({ x: r.left + doc.defaultView!.scrollX, y: r.top + doc.defaultView!.scrollY, w: r.width, h: r.height });
/** The page's words where they show. */
function wordsOf(doc: Document, tall: number): (Box & { s: string })[] {
  const out: (Box & { s: string })[] = [], walk = doc.createTreeWalker(doc.body, NodeFilter.SHOW_TEXT), range = doc.createRange(), w = doc.defaultView!; let last: Element | null = null, shows = true;
  while (walk.nextNode() && out.length < 200_000) {
    const n = walk.currentNode as Text, e = n.parentElement; if (!e || !n.data.trim() || /^(script|style|noscript|template)$/i.test(e.tagName)) continue;
    if (e !== last) { last = e; const c = w.getComputedStyle(e); shows = c.visibility === 'visible' && Number(c.opacity) > 0.05; } if (!shows) continue;
    for (const m of n.data.matchAll(/\S+/g)) { range.setStart(n, m.index); range.setEnd(n, m.index + m[0].length); const r = range.getClientRects(); if (r.length !== 1 && !r.length) continue; const b = own(doc, r[0]); if (b.w > 0 && b.h > 0 && b.y >= 0 && b.y < tall && b.x >= -1 && b.x < WIDE) out.push({ ...b, s: m[0] }); }
  }
  return out;
}
/** Where a page is cut: as low as fits, but not through a line of text or a small picture. */
export function cuts(tall: number, room: number, solid: { y: number; h: number }[]): number[] {
  const out = [0], s = solid.filter(b => b.h < room / 2).sort((a, b) => a.y - b.y);
  while (tall - out[out.length - 1] > room + 1 && out.length < 2000) {
    const top = out[out.length - 1]; let y = top + room;
    for (let i = s.length - 1; i >= 0; i--) if (s[i].y < y && s[i].y + s[i].h > y) { if (s[i].y <= top + room * 0.5) { y = top + room; break; } y = s[i].y; }
    out.push(y);
  }
  return [...out, tall];
}
export async function toPdf(f: Finder, pages: string[], o: { title: string; paper?: keyof typeof PAPER; step?: (part: number) => boolean | void }): Promise<{ bytes: Uint8Array; left: string[] } | null> {
  const pdf = await PDFDocument.create(), st = new Stamper(pdf), [PW, PH] = PAPER[o.paper ?? 'a4'], k = (PW - 2 * EDGE) / WIDE, room = Math.floor((PH - 2 * EDGE) / k), left: string[] = [];
  const starts = new Map<string, { sheet: number; cut: number[]; ids: Map<string, number> }>(), links: { sheet: number; box: Box; from: string; href: string }[] = [], names: { title: string; sheet: number }[] = [];
  for (const [i, p] of pages.entries()) {
    if (o.step?.(i / pages.length) === false) return null;
    try {
      await withPage(f, p, WIDE, async doc => {
        const d = await drawing(doc), words = wordsOf(doc, d.height), solid = [...words, ...[...doc.images].map(e => own(doc, e.getBoundingClientRect()))], cut = cuts(d.height, room, solid), first = pdf.getPageCount();
        const ids = new Map<string, number>(); for (const e of doc.querySelectorAll<HTMLElement>('[id], a[name]')) ids.set(e.id || e.getAttribute('name')!, Math.max(0, own(doc, e.getBoundingClientRect()).y));
        starts.set(p, { sheet: first, cut, ids }); names.push({ title: f.files.info(p) && (f.files.info(p) as { title?: string }).title || doc.title || p, sheet: first });
        for (let n = 0; n + 1 < cut.length; n++) {
          if (o.step?.((i + n / cut.length) / pages.length) === false) return;
          const h = cut[n + 1] - cut[n], c = d.part(cut[n], h, 1.6), jpg = await new Promise<Blob | null>(r => c.toBlob(r, 'image/jpeg', 0.86)); c.width = c.height = 0; if (!jpg) throw new Error('picture');
          const sheet = pdf.addPage([PW, PH]), pic = await pdf.embedJpg(await jpg.arrayBuffer()); sheet.drawImage(pic, { x: EDGE, y: PH - EDGE - h * k, width: WIDE * k, height: h * k });
          await st.invisible(sheet, words.filter(w => w.y + w.h / 2 >= cut[n] && w.y + w.h / 2 < cut[n + 1]).map(w => ({ s: w.s, x: EDGE + w.x * k, y: EDGE + (w.y - cut[n]) * k, w: w.w * k, h: w.h * k })));
        }
        for (const a of doc.querySelectorAll('a[href], area[href]')) for (const r of a.getClientRects()) { const b = own(doc, r); if (b.w < 2 || b.h < 2 || b.y >= d.height) continue; const n = Math.max(0, cut.findIndex((_, q) => q + 1 < cut.length && b.y + b.h / 2 < cut[q + 1])); links.push({ sheet: first + n, box: { ...b, y: b.y - cut[n] }, from: p, href: a.getAttribute('href')! }); }
      });
    } catch { left.push(p); }
  }
  if (!pdf.getPageCount()) throw new Error('empty');
  const sheets = pdf.getPages(), ctx = pdf.context, notes = new Map<number, PDFRef[]>(), place = (page: string, hash: string) => { const s = starts.get(page); if (!s) return null; const y = hash ? s.ids.get(hash) ?? 0 : 0, n = Math.max(0, s.cut.findIndex((_, q) => q + 1 < s.cut.length && y < s.cut[q + 1])); return ctx.obj([sheets[s.sheet + n].ref, PDFName.of('XYZ'), PDFNull, PDFNumber.of(hash ? Math.min(PH, PH - EDGE - (y - s.cut[n]) * k + 6) : PH), PDFNull]); };
  for (const l of links) {
    const to = f.follow(l.from, l.href); if (!sheets[l.sheet]) continue; let act: Record<string, unknown> | null = null;
    if ('to' in to) { const d = place(to.to, to.hash); if (d) act = { Dest: d }; } else if ('out' in to && /^(https?:|mailto:|tel:|\/\/)/i.test(to.out)) act = { A: ctx.obj({ S: 'URI', URI: uriString(encodeURI(decodeURI2(to.out.replace(/^\/\//, 'https://')))) }) };
    if (!act) continue; const b = l.box, y = PH - EDGE - b.y * k;
    notes.set(l.sheet, [...notes.get(l.sheet) ?? [], ctx.register(ctx.obj({ Type: 'Annot', Subtype: 'Link', Rect: [EDGE + b.x * k, y - b.h * k, EDGE + (b.x + b.w) * k, y], Border: [0, 0, 0], ...act } as never))]);
  }
  for (const [n, l] of notes) { const a = PDFArray.withContext(ctx); for (const r of l) a.push(r); sheets[n].node.set(PDFName.of('Annots'), a); }
  writeOutline(pdf, names.map(n => ({ title: n.title, page: n.sheet, view: [PDFName.of('Fit')], open: false, kids: [] })), sheets);
  pdf.setTitle(o.title, { showInWindowTitleBar: true }); await st.finish();
  return { bytes: await pdf.save(), left };
}
const decodeURI2 = (u: string) => { try { return decodeURI(u); } catch { return u; } };
