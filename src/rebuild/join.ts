/* A table that runs over a page break is read as one table on each page. In a document whose text flows (Word,
   Markdown) its parts are one table again: the heading row stands once, and Word repeats it where the table breaks. */
import type { RPage, Table } from './extract';
import { numberOf } from './xlsx';

const goesOn = (a: Table, b: Table) => a.cols.length === b.cols.length && Math.abs(a.x - b.x) < 4 && Math.abs(a.size - b.size) < 0.6 && a.cols.every((w, i) => Math.abs(w - b.cols[i]) < 4);

/** The pages with each table that goes on at the top of the next page joined to its first part (the pages given are not
 *  changed). A page left with nothing of its own has no blocks. */
export function joinTables(pages: RPage[]): RPage[] {
  const out: RPage[] = [];
  let open: Table | null = null, size: RPage | null = null, low = false;
  /* a table goes on only from the lower part of its page: one that ends higher up is whole */
  const reaches = (t: Table, p: RPage) => t.y + t.h > p.h * 0.6;
  for (const p of pages) {
    const blocks = [...p.blocks], first = blocks[0];
    let goneOn: Table | null = null;
    if (open && low && size && first?.kind === 'table' && Math.abs(p.w - size.w) < 1 && Math.abs(p.h - size.h) < 1 && goesOn(open, first)) {
      /* (a heading row written again at the top of the page is the same one: the first, or one under a row of group
         headings ("Sales" over "Q1 Q2") that is not written again; a row of figures is data, however alike) */
      const top = first.rows[0]?.join('\t'), k = open.rows.slice(0, 3).findIndex(r => r.join('\t') === top);
      const again = k === 0 || (k > 0 && !first.rows[0].some(c => numberOf(c)));
      /* (the links in its cells go with them, row by row) */
      if (open.links || first.links) { const of = (t: Table) => t.links ?? t.rows.map(r => r.map(() => [])); open.links = [...of(open), ...(again ? of(first).slice(1) : of(first))]; }
      open.rows.push(...(again ? first.rows.slice(1) : first.rows)); open.h += first.h;
      blocks.shift();
      if (!blocks.length) { low = reaches(first, p); out.push({ ...p, blocks }); continue; }
      goneOn = reaches(first, p) ? open : null;
    }
    const last = blocks[blocks.length - 1];
    /* a table that went on down this page while other text stands beside it (a page in columns) may go on again */
    if (goneOn && last?.kind !== 'table') { size = p; low = true; out.push({ ...p, blocks }); continue; }
    open = last?.kind === 'table' ? { ...last, rows: [...last.rows], ...(last.links ? { links: [...last.links] } : {}) } : null; size = p; low = last?.kind === 'table' && reaches(last, p);
    if (open) blocks[blocks.length - 1] = open;
    out.push({ ...p, blocks });
  }
  return out;
}
