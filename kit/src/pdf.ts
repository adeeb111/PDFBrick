// The words of a PDF, page by page in the order they are read, with the app's own reader: each page letter by letter
// (engine/text-read.ts), put into runs (engine/char-runs.ts), columns (rebuild/reading-lines.ts) and lines (text/run-lines.ts).
import { readPage } from '../../src/engine/text-read';
import { runsFrom } from '../../src/engine/char-runs';
import { columnParts, PUA } from '../../src/rebuild/reading-lines';
import { linesOf, linesRead } from '../../src/text/run-lines';
import { withPdf } from './pdfium';
import type { Ops, TextPart } from './types';

/** Pages `from` on, at most `max` of them and for about `ms` milliseconds (at least one): their lines, and which could
 *  not be read. */
function readPages(bytes: Uint8Array, from = 1, max = Infinity, ms = Infinity) {
  return withPdf(bytes, async ({ key, pages: total }) => {
    const pages: { page: number; lines: string[] }[] = [], unread: number[] = [], empty: number[] = [], comments = new Map<number, string[]>(), end = Date.now() + ms;
    from = Math.max(1, Math.floor(from) || 1);
    const last = Math.min(total, from - 1 + (max >= 0 ? Math.floor(max) : 0)); let late = false;
    for (let n = from; n <= last; n++) {
      if (n > from && Date.now() > end) { late = true; break; }
      let lines: string[] = [];
      try {
        const { page, fonts, comments: said, empty: none } = await readPage({ id: 0, key, page: n - 1, written: true });
        if (said?.length) comments.set(n, said); if (none) empty.push(n);
        if (!page) unread.push(n);
        /* (read standing, whichever way the page is turned: its lines are put together where its words stand upright) */
        else lines = columnParts(await runsFrom(page, fonts, key, bytes, n - 1, true, true)).flatMap(p => linesRead(linesOf(p))).map(l => l.replace(PUA, '•')).filter(l => l.trim());
      } catch (e) { if (e instanceof WebAssembly.RuntimeError) throw e; unread.push(n); }
      pages.push({ page: n, lines });
    }
    return { pages, unread, empty, comments, total, late };
  });
}

/** "3, 5 to 7" */
const list = (n: number[]) => { const out: string[] = []; for (let i = 0; i < n.length;) { let j = i; while (n[j + 1] === n[j] + 1) j++; out.push(j - i > 1 ? `${n[i]} to ${n[j]}` : n.slice(i, j + 1).join(', ')); i = j + 1; } return out.length > 12 ? `${out.slice(0, 12).join(', ')} and more` : out.join(', '); };

/** The words of each page; what its comments say (they do not show on the page) in a part of their own after it. */
export async function pdfText(bytes: Uint8Array, maxPages = Infinity): Promise<{ parts: TextPart[]; pages: number; notes: string[] }> {
  const { pages, unread, empty, comments, total } = await readPages(bytes, 1, maxPages), notes: string[] = [], parts: TextPart[] = [];
  const say = (n: number[], one: string, more: string) => { if (n.length) notes.push(`${n.length === 1 ? `Page ${n[0]} ${one}` : `Pages ${list(n)} ${more}`}.`); };
  for (const p of pages) {
    if (p.lines.length) parts.push({ where: `Page ${p.page}`, page: p.page, text: p.lines.join('\n') });
    const said = comments.get(p.page); if (said) parts.push({ where: `Page ${p.page}, comments`, page: p.page, text: said.join('\n') });
  }
  const bare = pages.filter(p => !p.lines.length && !unread.includes(p.page) && !empty.includes(p.page)).map(p => p.page);
  if (!total) notes.push('No pages were found in it.');
  if (bare.length && bare.length === total) notes.push(`It has no words to read${comments.size ? ' but its comments' : ''}: it may be a scan (pictures of pages).`); else say(bare, 'has no words to read: it may be a scan (a picture of a page)', 'have no words to read: they may be scans (pictures of pages)');
  say(empty, 'is empty', 'are empty'); say(unread, 'could not be read', 'could not be read');
  if (pages.length < total) notes.push(`Only the first ${pages.length} of ${total} pages were read.`);
  return { parts, pages: total, notes };
}

/** Pages with their lines, for a program that indexes documents: every page asked for, also one without words. */
export async function pdfLines(a: Ops['pdfLines']['in']): Promise<Ops['pdfLines']['out']> {
  const { pages, unread, total, late } = await readPages(a.bytes, a.from, a.maxPages, a.ms);
  return { pages, total, ...(unread.length ? { unread } : {}), ...(late ? { late } : {}) };
}

export const pdfPageCount = (bytes: Uint8Array): Promise<number> => withPdf(bytes, async o => o.pages);
