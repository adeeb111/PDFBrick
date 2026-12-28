// The words of a PDF, page by page in the order they are read, with the app's own reader: each page letter by letter
// (engine/text-read.ts), put into runs (engine/char-runs.ts), columns (rebuild/reading-lines.ts) and lines (text/run-lines.ts).
import { readPage, type Beside } from '../../src/engine/text-read';
import { runsFrom } from '../../src/engine/char-runs';
import { columnParts, PUA } from '../../src/rebuild/reading-lines';
import { linesOf, linesRead } from '../../src/text/run-lines';
import { withPdf, type Opened } from './pdfium';
import type { Ops, TextPart } from './types';

/** Pages `from` on, at most `max` of them and for about `ms` milliseconds (at least one): their lines, and which could
 *  not be read. */
function readPages(bytes: Uint8Array, from = 1, max = Infinity, ms = Infinity) {
  return withPdf(bytes, async ({ key, pages: total, M, doc }) => {
    const pages: { page: number; lines: string[] }[] = [], unread: number[] = [], empty: number[] = [], beside = new Map<number, Beside>(), end = Date.now() + ms, about = from > 1 ? [] : aboutFile(M, doc);
    from = Math.max(1, Math.floor(from) || 1);
    const last = Math.min(total, from - 1 + (max >= 0 ? Math.floor(max) : 0)); let late = false;
    for (let n = from; n <= last; n++) {
      if (n > from && Date.now() > end) { late = true; break; }
      let lines: string[] = [];
      try {
        const { page, fonts, ...more } = await readPage({ id: 0, key, page: n - 1, written: true });
        beside.set(n, more); if (more.empty) empty.push(n);
        if (!page) unread.push(n);
        /* (read standing, whichever way the page is turned: its lines are put together where its words stand upright) */
        else lines = columnParts(await runsFrom(page, fonts, key, bytes, n - 1, true, true)).flatMap(p => linesRead(linesOf(p))).map(l => l.replace(PUA, '•')).filter(l => l.trim());
      } catch (e) { if (e instanceof WebAssembly.RuntimeError) throw e; unread.push(n); }
      pages.push({ page: n, lines });
    }
    return { pages, unread, empty, beside, about, total, late };
  });
}

/* what the file as a whole has that its pages do not say: 2 and 3 are forms with a second copy of their answers (XFA) */
function aboutFile(M: Opened['M'], doc: number): string[] {
  const P = M.pdfium, out: string[] = [], said = (get: (buf: number, len: number) => number, wide: boolean) => { const len = get(0, 0); if (len < 2 || len > 100_000) return ''; const b = P.wasmExports.malloc(len) as number; if (!b) return ''; get(b, len); const s = wide ? P.UTF16ToString(b) : P.UTF8ToString(b); P.wasmExports.free(b); return s.replace(/\s+/g, ' ').trim().slice(0, 200); };
  const signed: string[] = [];
  for (let i = 0, n = Math.min(M.FPDF_GetSignatureCount(doc), 100); i < n; i++) {
    const s = M.FPDF_GetSignatureObject(doc, i); if (!s) continue; const why = said((b, n) => M.FPDFSignatureObj_GetReason(s, b, n), true), at = /^D:(\d{4})(\d\d)(\d\d)/.exec(said((b, n) => M.FPDFSignatureObj_GetTime(s, b, n), false));
    /* (a place to sign that is still empty has none of these) */
    if (why || at || M.FPDFSignatureObj_GetSubFilter(s, 0, 0) || M.FPDFSignatureObj_GetContents(s, 0, 0)) signed.push([at && `on ${at[1]}-${at[2]}-${at[3]}`, why && `reason: ${why}`].filter(Boolean).join(', '));
  }
  if (signed.length) { const known = signed.filter(Boolean); out.push(`It has ${signed.length === 1 ? 'a digital signature' : `${signed.length} digital signatures`}${known.length ? ` (${known.join('; ')})` : ''}: who signed, and whether that still holds, is not read.`); }
  if (M.FPDF_GetFormType(doc) > 1) out.push('It is a form with a second copy of its answers inside (XFA): only what its pages show is read.');
  if (M.FPDFDoc_GetAttachmentCount(doc) > 0) out.push(OBJECTS);
  return out;
}
const OBJECTS = 'Files and objects put into it are not read.';

/** "3, 5 to 7" */
const list = (n: number[]) => { const out: string[] = []; for (let i = 0; i < n.length;) { let j = i; while (n[j + 1] === n[j] + 1) j++; out.push(j - i > 1 ? `${n[i]} to ${n[j]}` : n.slice(i, j + 1).join(', ')); i = j + 1; } return out.length > 12 ? `${out.slice(0, 12).join(', ')} and more` : out.join(', '); };

type Read = Awaited<ReturnType<typeof readPages>>;
/** "Page 3 is empty." */
const onPages = (n: number[], one: string, more: string) => (n.length ? [`${n.length === 1 ? `Page ${n[0]} ${one}` : `Pages ${list(n)} ${more}`}.`] : []);
/** What was left out of the pages read, and of the file (that with its first page). */
function leftOut({ beside, about }: Read): string[] {
  const on = (k: 'hidden' | 'more' | 'long' | 'files') => [...beside].filter(([, b]) => b.left?.[k]).map(([n]) => n);
  return [...about, ...(on('files').length && !about.includes(OBJECTS) ? [OBJECTS] : []), ...onPages(on('hidden'), 'has words that do not show, which are not read', 'have words that do not show, which are not read'),
    ...onPages(on('long'), 'has a very long text: only its first part was read', 'have a very long text: only its first part was read'), ...onPages(on('more'), 'has very many notes: only the first were read', 'have very many notes: only the first were read')];
}
/** The words of each page; what its comments say (they do not show on the page), and what is ticked or chosen in its form,
 *  each in a part of their own after it. */
export async function pdfText(bytes: Uint8Array, maxPages = Infinity): Promise<{ parts: TextPart[]; pages: number; notes: string[] }> {
  const r = await readPages(bytes, 1, maxPages), { pages, unread, empty, beside, total } = r, notes: string[] = [], parts: TextPart[] = [];
  const say = (...a: Parameters<typeof onPages>) => { notes.push(...onPages(...a)); };
  for (const p of pages) {
    if (p.lines.length) parts.push({ where: `Page ${p.page}`, page: p.page, text: p.lines.join('\n') });
    const { ticks, comments } = beside.get(p.page) ?? {};
    if (ticks?.length) parts.push({ where: `Page ${p.page}, form`, page: p.page, text: ticks.join('\n') });
    if (comments?.length) parts.push({ where: `Page ${p.page}, comments`, page: p.page, text: comments.join('\n') });
  }
  const bare = pages.filter(p => !p.lines.length && !unread.includes(p.page) && !empty.includes(p.page)).map(p => p.page);
  if (!total) notes.push('No pages were found in it.');
  if (bare.length && bare.length === total) notes.push(`It has no words to read${[...beside.values()].some(b => b.comments?.length) ? ' but its comments' : ''}: it may be a scan (pictures of pages).`); else say(bare, 'has no words to read: it may be a scan (a picture of a page)', 'have no words to read: they may be scans (pictures of pages)');
  say(empty, 'is empty', 'are empty'); say(unread, 'could not be read', 'could not be read');
  if (pages.length < total) notes.push(`Only the first ${pages.length} of ${total} pages were read.`);
  notes.push(...leftOut(r));
  return { parts, pages: total, notes };
}

/** Pages with their lines, for a program that indexes documents: every page asked for, also one without words,
 *  with what is written beside them and what was left out (`notes`). */
export async function pdfLines(a: Ops['pdfLines']['in']): Promise<Ops['pdfLines']['out']> {
  const r = await readPages(a.bytes, a.from, a.maxPages, a.ms);
  const { unread, empty, beside, total, late } = r, notes = leftOut(r), pages = r.pages.map(p => { const { comments, ticks } = beside.get(p.page) ?? {}; return { ...p, ...(comments?.length ? { comments } : {}), ...(ticks?.length ? { form: ticks } : {}) }; });
  return { pages, total, ...(empty.length ? { empty } : {}), ...(notes.length ? { notes } : {}), ...(unread.length ? { unread } : {}), ...(late ? { late } : {}) };
}

export const pdfPageCount = (bytes: Uint8Array): Promise<number> => withPdf(bytes, async o => o.pages);
