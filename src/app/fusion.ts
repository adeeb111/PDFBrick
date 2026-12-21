// Document Fusion's working parts: fusing (Collect's table into the "Fused values" workbook), the live values written
// into text (a <span data-live> in a Write document, a slide's text box or a web page), and the waiting updates of
// those, which change nothing until approved. The live values placed as items of a page (Draw, a slide) are the
// project's own Live Bricks and are updated through Inspect ▸ Sources like any other.
import { liveInHtml, setLiveInHtml } from '../project/live-text';
import { drawings } from '../draw/store';
import { currentProject, keepWorkbook, liveNext, projectDocs, recountLive } from '../project/project';
import { FUSION_BOOK, FUSED_SHEET, isFusion, newFusionId, fuseBook, parseLive, liveSpan, fusedValues } from '../inspect/fusion';
import type { LiveRef } from '../draw/model';
import type { MadeFrom, Origin } from '../core/madefrom';
import { t } from '../i18n/i18n';

export const fusionBook = () => currentProject()?.books.find(b => isFusion(b.id)) ?? null;
/* what each Fused values workbook was last fused from (core/madefrom.ts), for this session: open documents are known
   by ids that last while PDFBrick is open */
const fusedFrom = new Map<string, MadeFrom>();
/** The sources that changed, or were closed, since the last fuse in this session; null when not known. */
export async function fusedStale(): Promise<{ changed: Origin[]; gone: Origin[] } | null> {
  const b = fusionBook(), m = b ? fusedFrom.get(b.id) : undefined;
  return m ? (await import('../core/madefrom')).staleness(m) : null;
}
const bookId = () => fusionBook()?.id ?? FUSION_BOOK;

/** Fuses Collect's table into the workbook (made, or written again keeping every value's cell). The number of live
 *  items waiting for approval, the files that could not be read; null when there was nothing to fuse. */
export async function fuse(): Promise<{ waiting: number; rows: number; failed: string[] } | null> {
  const { collected } = await import('../workspaces/collect');
  const { rows, cols, failed } = await collected();
  if (!rows.length || !cols.length) return null;
  const book = fuseBook(rows, cols, { sheet: t('Fused values'), where: t('Where found'), file: t('File') }, fusionBook()?.book, failed);
  const id = fusionBook()?.id ?? newFusionId();
  const waiting = await keepWorkbook({ id, name: t('Fused values'), book });
  const { madeNow } = await import('../core/madefrom'), { sourceKeys } = await import('../workspaces/collect');
  fusedFrom.set(id, await madeNow(sourceKeys()));
  return { waiting, rows: rows.length, failed };
}

export const values = () => { const b = fusionBook(); return b ? fusedValues(b.book) : []; };
/** A fused value's live link, for a page item. */
export const refOf = (r: number, c: number): LiveRef => ({ book: bookId(), sheet: t('Fused values'), sheetId: FUSED_SHEET, range: { r, c, r2: r, c2: c } });
/** A fused value as a live value in text (a Write document, a slide's text, a web page). */
export const spanOf = (r: number, c: number, value: string) => liveSpan(bookId(), FUSED_SHEET, r, c, value);

/** What a live value in text should show now; null when its workbook or cell cannot be found. */
export async function nowOf(attr: string): Promise<string | null> {
  const p = parseLive(attr); if (!p) return null;
  const wb = currentProject()?.books.find(b => b.id === p.book); if (!wb) return null;
  const sheet = wb.book.find(s => s.id === p.sheetId); if (!sheet) return null;
  const v = await liveNext({ book: p.book, sheet: sheet.name, sheetId: p.sheetId, range: { r: p.r, c: p.c, r2: p.r, c2: p.c } });
  return v?.text ?? null;
}

/** A live value in text: its document, page and text box, and which of the box's live items it is (i). */
export interface SpanAt { docId: string; doc: string; page: number; frame: string; i: number; attr: string; was: string }
export interface SpanChange extends SpanAt { now: string }
/** Every live value in text, in every open document's text boxes and Write pages, whose source now says something else
 *  (changes), and those whose source is not here or is empty now (missing: they keep what they say). */
export async function spanReview(): Promise<{ changes: SpanChange[]; missing: SpanAt[] }> {
  const changes: SpanChange[] = [], missing: SpanAt[] = [];
  const cache = new Map<string, string | null>();
  for (const d of projectDocs()) for (const [page, p] of drawings.allPages(d.id)) for (const f of p.frames) {
    for (const x of liveInHtml(f.html)) {
      if (x.chart) continue;
      if (!cache.has(x.attr)) cache.set(x.attr, await nowOf(x.attr));
      const now = cache.get(x.attr), at: SpanAt = { docId: d.id, doc: d.name, page, frame: f.id, i: x.i, attr: x.attr, was: x.text };
      if (!now) missing.push(at); else if (now !== x.text) changes.push({ ...at, now });
    }
  }
  return { changes, missing };
}
export const spanChanges = async () => (await spanReview()).changes;

/** Applies the approved changes (each page changed once, so one Ctrl+Z there takes them back). Only what was approved: a
 *  place that says something else by now, or whose source has changed again, is left and counted (left). */
export async function applySpans(list: SpanChange[]): Promise<{ n: number; steps: string[]; left: number }> {
  const cache = new Map<string, string | null>(), by = new Map<string, SpanChange[]>();
  /* (a document that has left the project since, or belongs to another one, is not changed) */
  const mine = new Set(projectDocs().map(d => d.id));
  for (const c of list) {
    if (!mine.has(c.docId)) continue;
    if (!cache.has(c.attr)) cache.set(c.attr, await nowOf(c.attr));
    if (cache.get(c.attr) !== c.now) continue;
    const k = `${c.docId}\u0001${c.page}`; by.set(k, [...(by.get(k) ?? []), c]);
  }
  let n = 0;
  const steps: string[] = [];
  for (const cs of by.values()) {
    const { docId, page } = cs[0];
    const per = new Map<string, Map<number, { text: string; attr: string; was: string }>>();
    for (const c of cs) { const m = per.get(c.frame) ?? new Map(); m.set(c.i, { text: c.now, attr: c.attr, was: c.was }); per.set(c.frame, m); }
    /* counted first: a page where nothing can change gets no undo step */
    const would = (drawings.allPages(docId).get(page)?.frames ?? []).reduce((k, f) => k + (per.has(f.id) ? setLiveInHtml(f.html, per.get(f.id)!).n : 0), 0);
    if (!would) continue;
    steps.push(docId);
    drawings.change(docId, page, p => { for (const f of p.frames) { const m = per.get(f.id); if (!m) continue; const r = setLiveInHtml(f.html, m); if (r.n) { f.html = r.html; n += r.n; } } });
  }
  if (n) await recountLive();
  return { n, steps, left: list.length - n };
}
