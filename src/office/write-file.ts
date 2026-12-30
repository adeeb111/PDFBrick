// A Word file, a PowerPoint deck or an Excel workbook as the bytes of its file: laid back into the file it was opened
// from, so what was not changed stays as Office wrote it. The windows (saveas.ts, sheet.ts) and a change made with no
// window (changes.ts: the command line and AI apps) write with these.
import type { DFrame, DPage } from '../draw/model';
import { flowSize } from './flow';
import { mergeXlsx } from './package';
import { key, writeXlsx, type Sheet } from './sheet-io';
import { boxOf as tBox, columns as tCols } from './sheet-table';
import type { Calc } from './formula';

/** A Write document as a Word file. `html`: its text, with contents and references filled in; `orig`: the file it was
 *  opened from. */
export async function wordFile(name: string, flow: NonNullable<DFrame['flow']>, html: string, orig?: Uint8Array, /** the text with its marks as they stand (contents not filled in) */ marks = html): Promise<Uint8Array> {
  /* a document opened from a Word file is laid back into that file, keeping what PDFBrick does not edit (and its
     paragraphs and tables not changed here, as Word wrote them) */
  const { htmlToDocx, picturesForWord, wordLang, HF_FILE, hfFileOf } = await import('./docx-io'), { basesOf } = await import('./origin'), [w, h] = flowSize(flow);
  const fresh = htmlToDocx(await picturesForWord(html), { w, h, margin: flow.margin, sides: flow.sides, numbers: flow.numbers, hf: flow.hf, notes: flow.notes, track: flow.track, comments: flow.comments, pageStart: flow.pageStart, pageFmt: flow.pageFmt, sects: flow.sects, styles: flow.styles, sources: flow.sources, lang: flow.lang }, name, orig ? { keep: true, bases: await basesOf(orig) } : {});
  if (!orig) return fresh; await (await import('./shown-pictures')).readyPictures(orig);
  /* headers and footers not changed here stay the original file's own parts */
  const { HF_KEYS } = await import('../draw/model'), hf = flow.hf, keep: Record<string, string> = {}, from: Record<string, string> = {};
  const note = (file: string, p?: { part?: string; from?: string }) => { if (p?.part) keep[`word/${file}`] = p.part; else if (p?.from) from[`word/${file}`] = p.from; };
  if (hf) for (const k of HF_KEYS) note(HF_FILE[k], hf[k]);
  /* later sections' own headers and footers not changed here: the original's parts too */
  for (const [sid, sc] of Object.entries(flow.sects ?? {})) if (sc.hf) for (const k of HF_KEYS) note(hfFileOf(sid, k), sc.hf[k]);
  /* notes not changed here stay the original file's own (the new file numbers them 1, 2… in the order of their marks) */
  const { notesInOrder } = await import('./hf-edit'), keepNotes = { footnote: new Map<string, string>(), endnote: new Map<string, string>() };
  const order = notesInOrder(marks, flow.notes ?? []);
  for (const { note, n } of order) if (note.orig) keepNotes[note.end ? 'endnote' : 'footnote'].set(String(n), note.orig);
  return (await import('./package')).mergeDocx(orig, fresh, keep, keepNotes, { from, ...(flow.lang ? { lang: wordLang(flow.lang) } : {}) });
}

/** Slides as a PowerPoint file, and how many animation steps went with things deleted. `slides`: copies whose pictures
 *  PowerPoint can take; `pages`: the slides as they are; `out`: a picture behind a slide; `orig` and `sigs`: the file it was
 *  opened from and what its slides were then. */
export async function deckFile(name: string, size: { w: number; h: number }, slides: DPage[], pages: DPage[], out: (Uint8Array | null)[], orig?: Uint8Array, sigs?: Map<string, string>): Promise<{ bytes: Uint8Array; lost: number }> {
  /* a deck opened from a PowerPoint file is laid back into that file: slides not changed here stay its own, exactly;
     masters, layouts, the theme, animations and media stay (office/package.ts) */
  const { slidesToPptx, masterParas } = await import('./pptx-io'), O = await import('./origin');
  /* every slide turned into a plain page (a tool that flattened them): merging would replace the file's own slides
     with pictures, so a new deck is made instead (saveBack does not write it over the file) */
  if (orig && sigs && !slides.some(p => p.slide)) return { bytes: slidesToPptx(slides, size, name, out), lost: 0 };
  if (orig && sigs) {
    // the background read from the slide is the slide's own (kept): not drawn again as a shape
    /* (LY: the master's and layout's shapes; KP: what PowerPoint keeps of its own, charts, SmartArt, video) */
    /* (the background colour goes: written as the slide's own p:bg, it takes the place of the one in the file) */
    const own = <T extends { id: string }>(l: T[]) => l.filter(x => !x.id.startsWith('LY') && !x.id.startsWith('KP'));
    /* (a PowerPoint chart not changed here stays PowerPoint's own: not written again) */
    /* (only the first frame of a chart part: any other is written fresh) */
    const keptChart = (p: DPage, f: DFrame) => !!p.slide && !!f.src?.startsWith('ppt/charts/') && !f.mEdit && !!p.charts?.includes(f.src) && p.frames.find(x => x.src === f.src && !x.mEdit) === f;
    const plain = slides.map(p => (p.slide ? { ...p, covers: own(p.covers), pics: own(p.pics), frames: own(p.frames).filter(f => !keptChart(p, f)), boxes: own(p.boxes), ink: own(p.ink) } : p));
    /* (only the slides' own parts are unpacked here: the merge unpacks the whole file, its media too) */
    const parts = new Set(pages.map(p => p.slide)), { safeUnzip } = await import('../formats/zip'), z = safeUnzip(orig, { want: n => parts.has(n) }), text = (p?: string) => (p && z[p] ? new TextDecoder().decode(z[p]) : '');
    /* (new shapes get ids above the original slide's, so its animations never find the wrong one) */
    const above = pages.map(p => { let n = 1; for (const m of text(p.slide).matchAll(/<(?:[\w-]+:)?cNvPr\b[^>]*\sid="(\d{1,10})"/g)) n = Math.max(n, Number(m[1])); return n; });
    const fresh = slidesToPptx(plain, size, name, out, above);
    /* a PDF-level change on the slide (a stamp, a mark, a redaction) changes it too: it is drawn as its background */
    const changed = pages.map((p, i) => !p.slide || out[i] != null || O.slideSig(p) !== sigs.get(p.slide));
    /* texts of the slide master or a layout typed here go into the master (once each); a design goes into the
       deck's theme only when one was chosen here (a footer alone leaves the theme as it is) */
    const mt = new Map<string, string>();
    for (const p of slides) for (const f of p.frames) if (f.src && f.mEdit && !f.src.startsWith('ppt/diagrams/') && !mt.has(f.src)) mt.set(f.src, f.html);
    const masters = [...mt].map(([src, html]) => ({ src, paras: masterParas(html) }));
    const { boxWords } = await import('./smartart'), smart = (p: DPage) => p.frames.filter(f => f.mEdit && f.src?.startsWith('ppt/diagrams/')).map(f => { const [part, id] = f.src!.split('#'); return { part, id, lines: boxWords(f.html) }; });
    const told = { lost: 0 }, bytes = (await import('./package')).mergePptx(orig, fresh, pages.map((p, i) => ({ slide: p.slide, changed: changed[i], show: { builds: p.buildEdit, transition: p.trEdit, secs: p.secs }, section: p.section, smart: smart(p), charts: (p.charts ?? []).map(part => { const f = p.frames.find(x => x.src === part && keptChart(p, x)); return { part, ...(f ? { box: [f.x, f.y, f.w, f.h] as [number, number, number, number] } : {}) }; }) })), pages[0]?.theme?.name ? pages[0].theme : undefined, masters, told);
    return { bytes, lost: told.lost };
  }
  return { bytes: slidesToPptx(slides, size, name, out), lost: 0 };
}

/** A workbook as an Excel file. A table's headings are its columns' names in Excel: each heading cell gets its column's
 *  name (made one of its own, a formula's place taken by the name), as Excel does when it saves. */
export function workbookFile(book: Sheet[], calc: Calc, name: string, orig?: Uint8Array): Uint8Array {
  for (const sh of book) for (const tb of sh.tables ?? []) { if (tb.noHeader) continue; const b = tBox(tb.ref); if (!b) continue; tCols(tb, (r, c) => sh.cells.get(key(r, c)) ?? '').forEach((n, k) => { const kk = key(b.r1, b.c1 + k); if (sh.cells.get(kk) !== n) sh.cells.set(kk, n); }); }
  const fresh = writeXlsx(book, name, (s, r, c) => calc.value(s.name, r, c), (s, r, c) => { const sp = calc.spillAt(s.name, r, c); return sp ? { rows: sp.rows, cols: sp.cols, ...(sp.blocked ? { blocked: true } : {}) } : undefined; }, (s, r, c) => calc.fmtAt(s.name, r, c, s.styles.get(key(r, c))?.fmt));
  return orig ? mergeXlsx(orig, fresh, book) : fresh;
}
