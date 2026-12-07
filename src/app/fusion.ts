// Document Fusion's working parts: fusing (Collect's table into the "Fused values" workbook), the live values written
// into text (a <span data-live> in a Write document, a slide's text box or a web page), and the waiting updates of
// those, which change nothing until approved. The live values placed as items of a page (Draw, a slide) are the
// project's own Live Bricks and are updated through Inspect ▸ Sources like any other.
import { controller } from './state';
import { drawings } from '../draw/store';
import { currentProject, keepWorkbook, liveNext } from '../project/project';
import { FUSION_BOOK, FUSED_SHEET, fuseBook, parseLive, liveSpan, fusedValues } from '../inspect/fusion';
import type { LiveRef } from '../draw/model';
import { t } from '../i18n/i18n';

export const fusionBook = () => currentProject()?.books.find(b => b.id === FUSION_BOOK) ?? null;

/** Fuses Collect's table into the workbook (made, or written again keeping every value's cell). The number of live
 *  items waiting for approval, the files that could not be read; null when there was nothing to fuse. */
export async function fuse(): Promise<{ waiting: number; rows: number; failed: string[] } | null> {
  const { collected } = await import('../workspaces/collect');
  const { rows, cols, failed } = await collected();
  if (!rows.length || !cols.length) return null;
  const book = fuseBook(rows, cols, { sheet: t('Fused values'), where: t('Where found'), file: t('File') }, fusionBook()?.book);
  const waiting = await keepWorkbook({ id: FUSION_BOOK, name: t('Fused values'), book });
  return { waiting: waiting + (await spanChanges()).length, rows: rows.length, failed };
}

export const values = () => { const b = fusionBook(); return b ? fusedValues(b.book) : []; };
/** A fused value's live link, for a page item. */
export const refOf = (r: number, c: number): LiveRef => ({ book: FUSION_BOOK, sheet: t('Fused values'), sheetId: FUSED_SHEET, range: { r, c, r2: r, c2: c } });
/** A fused value as a live value in text (a Write document, a slide's text, a web page). */
export const spanOf = (r: number, c: number, value: string) => liveSpan(FUSION_BOOK, FUSED_SHEET, r, c, value);

/** What a live value in text should show now; null when its workbook or cell cannot be found. */
export async function nowOf(attr: string): Promise<string | null> {
  const p = parseLive(attr); if (!p) return null;
  const wb = currentProject()?.books.find(b => b.id === p.book); if (!wb) return null;
  const sheet = wb.book.find(s => s.id === p.sheetId); if (!sheet) return null;
  const v = await liveNext({ book: p.book, sheet: sheet.name, sheetId: p.sheetId, range: { r: p.r, c: p.c, r2: p.r, c2: p.c } });
  return v?.text ?? null;
}

export interface SpanChange { docId: string; doc: string; page: number; frame: string; attr: string; was: string; now: string }
/** Every live value in text whose source now says something else: in every open document's text boxes and Write
 *  pages. */
export async function spanChanges(): Promise<SpanChange[]> {
  const out: SpanChange[] = [];
  const cache = new Map<string, string | null>();
  for (const d of controller.list()) for (const [i, p] of drawings.allPages(d.id)) for (const f of p.frames) {
    if (!f.html.includes('data-live=')) continue;
    for (const m of f.html.matchAll(/<span\b[^>]*\bdata-live="([^"]+)"[^>]*>([\s\S]*?)<\/span>/g)) {
      const attr = m[1], was = unesc(m[2].replace(/<[^>]+>/g, ''));
      if (!cache.has(attr)) cache.set(attr, await nowOf(attr));
      const now = cache.get(attr);
      if (now != null && now !== was) out.push({ docId: d.id, doc: d.name, page: i, frame: f.id, attr, was, now });
    }
  }
  return out;
}
const unesc = (s: string) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&');
const esc = (s: string) => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));

/** Applies the approved changes (each document changed once, so one Ctrl+Z there takes them back). */
export function applySpans(list: SpanChange[]): { n: number; steps: string[] } {
  const by = new Map<string, SpanChange[]>();
  for (const c of list) { const k = `${c.docId}\u0001${c.page}`; by.set(k, [...(by.get(k) ?? []), c]); }
  let n = 0;
  const steps: string[] = [];
  for (const cs of by.values()) {
    steps.push(cs[0].docId);
    drawings.change(cs[0].docId, cs[0].page, p => {
    for (const c of cs) {
      const f = p.frames.find(x => x.id === c.frame); if (!f) continue;
      const before = f.html;
      f.html = f.html.replace(new RegExp(`(<span\\b[^>]*\\bdata-live="${c.attr.replace(/[|\\^$.*+?()[\]{}]/g, '\\$&')}"[^>]*>)[\\s\\S]*?(</span>)`, 'g'), (_w, a: string, z: string) => `${a}${esc(c.now)}${z}`);
      if (f.html !== before) n++;
    }
  });
  }
  return { n, steps };
}
