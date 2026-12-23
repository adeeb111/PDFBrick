// Pages for an AI app while the person hides words from AI: every place the words stand is covered, every picture is a
// grey box (it could show them, and nothing here can read it), and a page where that cannot be told is not shown at all.
import { PDFDocument, PDFName, PDFRawStream, decodePDFRawStream } from 'pdf-lib';
import type { Renderer } from '../engine/pdfium';
import type { Box } from '../secure/redact';
import { placesIn } from '../app/cli-hidden';

export interface Covered { bytes: Uint8Array; /** what is painted over, by page (from 0) */ boxes: Map<number, Box[]>; /** the pages not shown (from 0) */ never: Set<number>; greyed: number }

const GREY = Uint8Array.of(214, 216, 220);
/** Every picture of the file as one grey dot, drawn as large as the picture was. */
export async function greyPictures(bytes: Uint8Array): Promise<{ bytes: Uint8Array; n: number; inline: Set<number> }> {
  const doc = await PDFDocument.load(bytes, { updateMetadata: false }), N = PDFName.of; let n = 0;
  for (const [ref, o] of doc.context.enumerateIndirectObjects()) if (o instanceof PDFRawStream && o.dict.lookup(N('Subtype')) === N('Image')) {
    doc.context.assign(ref, PDFRawStream.of(doc.context.obj({ Type: 'XObject', Subtype: 'Image', Width: 1, Height: 1, BitsPerComponent: 8, ColorSpace: 'DeviceRGB', Length: 3 }), GREY)); n++;
  }
  /* (a picture written into a page's own drawing has no object to change: such a page is not shown) */
  const inline = new Set<number>(), has = (s: unknown) => { try { return s instanceof PDFRawStream && /(?:^|\s)BI\s[\s\S]{0,400}?\sID\s/.test(new TextDecoder('latin1').decode(decodePDFRawStream(s).decode())); } catch { return true; } };
  const forms = [...doc.context.enumerateIndirectObjects()].some(([, o]) => o instanceof PDFRawStream && o.dict.lookup(N('Subtype')) === N('Form') && has(o));
  doc.getPages().forEach((p, i) => { const c = p.node.Contents(), l = !c ? [] : 'asArray' in c ? (c as { asArray(): unknown[] }).asArray().map((_, k) => (c as unknown as { lookup(i: number): unknown }).lookup(k)) : [c]; if (forms || l.some(has)) inline.add(i); });
  return { bytes: n ? await doc.save({ useObjectStreams: false }) : bytes, n, inline };
}

const plain = (s: string) => s.normalize('NFKD').replace(/\p{M}|\p{Cf}|\ufffe/gu, '').toLowerCase().replace(/ß/g, 'ss');
const times = (s: string, w: string) => (w ? s.split(w).length - 1 : 0);
/** Whether a page's text holds the word in a way the page search does not find. A short word keeps its spaces: its letters
 *  stand side by side in many others. */
export function otherWays(text: string, word: string): boolean {
  const bare = (s: string) => plain(s).replace(/[^\p{L}\p{N}]+/gu, ''), long = bare(word).length > 4, tidy = (s: string) => (long ? bare(s) : plain(s).replace(/\s+/g, ' ').trim());
  return times(tidy(text), tidy(word)) > times(text.toLowerCase(), word.toLowerCase());
}

/** `own`: the pages were made here from an Office file, so their words are all words. */
export async function coverWords(given: Uint8Array, words: string[], own: boolean, renderer: Renderer): Promise<Covered> {
  const { bytes, n, inline } = await greyPictures(given), { placesOf } = await import('../secure/mark-words'), key = `hide-on-pages-${Date.now()}`;
  const pageCount = (await PDFDocument.load(bytes, { updateMetadata: false })).getPageCount(); await renderer.sync(key, 1, bytes);
  try {
    const f = await placesOf(renderer, key, { bytes, pageCount }, { pat: '', words }), boxes = new Map<number, Box[]>(), never = new Set([...f.missed.map(p => p - 1), ...inline]);
    /* (and the words as the answers in text find them, hidden.rs: 1450 for $1,450.00, a name cut off by "…" or with other
       signs between its parts. Each is looked for as the page writes it; one the page search does not find keeps the page out) */
    const find = placesIn(words), said = f.texts.map(x => find(x).map(p => ({ ...p, s: x.slice(p.at, p.end) }))), ways = new Map<string, Map<number, number>>();
    for (const l of said) for (const { s, n } of l) if (s.toLowerCase() !== words[n].toLowerCase()) ways.set(s, new Map());
    for (const [k, s] of [...ways.keys()].entries()) if (k < 500 && !/[\r\n]/.test(s)) for (const h of await renderer.search(key, s, { matchCase: false, wholeWord: false })) {
      const on = ways.get(s)!; on.set(h.pageIndex, (on.get(h.pageIndex) ?? 0) + 1);
      for (const r of h.rects) boxes.set(h.pageIndex, [...(boxes.get(h.pageIndex) ?? []), { x: r.origin.x - 1, y: r.origin.y - 1, w: r.size.width + 2, h: r.size.height + 2 }]);
    }
    said.forEach((l, i) => { for (const s of new Set(l.map(p => p.s))) { const on = ways.get(s); if (on && (on.get(i) ?? 0) < l.filter(p => p.s === s).length) never.add(i); } });
    const rest = f.texts.map((x, i) => { let out = '', from = 0; for (const p of said[i]) if (ways.has(p.s)) { out += `${x.slice(from, p.at)} \n `; from = p.end; } return out + x.slice(from); });
    /* (a word written another way: accents apart, joined letters, a break inside it. The page search does not find those, so the page stays out) */
    rest.forEach((x, i) => { if (words.some(w => otherWays(x, w))) never.add(i); });
    for (const { page, box } of f.boxes) boxes.set(page, [...(boxes.get(page) ?? []), box]);
    /* (one bar over a word: a box for each letter would show their shapes) */
    for (const [p, l] of boxes) { const out: Box[] = []; for (const b of l) { const o = out.at(-1), high = o ? Math.min(o.y + o.h, b.y + b.h) - Math.max(o.y, b.y) : 0; if (o && high > Math.min(o.h, b.h) * 0.3 && b.x - (o.x + o.w) < Math.max(o.h, b.h) * 0.6 && o.x - (b.x + b.w) < Math.max(o.h, b.h) * 0.6) { const x = Math.min(o.x, b.x), y = Math.min(o.y, b.y); out[out.length - 1] = { x, y, w: Math.max(o.x + o.w, b.x + b.w) - x, h: Math.max(o.y + o.h, b.y + b.h) - y }; } else out.push({ ...b }); } boxes.set(p, out); }
    /* (form fields, comments and stamps are drawn on the page too) */
    if (!own) { const { maybeUnread } = await import('../secure/unread-pages'); for (const p of await maybeUnread(f.texts, bytes)) never.add(p - 1); if (f.elsewhere.length || f.cleaned.length) { const d = await PDFDocument.load(bytes, { updateMetadata: false }); d.getPages().forEach((p, i) => { if (p.node.Annots()?.size()) never.add(i); }); } }
    return { bytes, boxes, never, greyed: n };
  } finally { void renderer.close(key); }
}
