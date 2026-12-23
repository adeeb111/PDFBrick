// Tables pasted into Write and Slides, from Sheets, Excel or a web page: cleaned HTML in (text/sanitize.ts), a table
// PDFBrick can edit and save out.

/** `html` with its tables made ready, and the table itself when nothing else was copied with it. */
export function pastedTables(html: string): { html: string; only: HTMLTableElement | null } {
  const d = new DOMParser().parseFromString(`<body>${html}</body>`, 'text/html'), all = [...d.querySelectorAll('table')];
  if (!all.length) return { html, only: null };
  for (const t of all) {
    for (const c of t.querySelectorAll<HTMLElement>('td, th')) {
      /* (Excel's cells never wrap: a long one pushed the table off the page; and an empty cell has no line to type in) */
      c.style.removeProperty('white-space'); c.style.removeProperty('height');
      if (!c.getAttribute('style')) c.removeAttribute('style');
      if (!c.textContent!.trim() && !c.querySelector('img, br')) c.innerHTML = '<br>';
    }
  }
  const t = all[0], rest = d.body.cloneNode(true) as HTMLElement;
  rest.querySelectorAll('table').forEach(x => x.remove());
  const only = all.length === 1 && t.rows.length > 0 && !rest.textContent!.trim() && !rest.querySelector('img') ? t : null;
  return { html: only ? only.outerHTML : d.body.innerHTML, only };
}

/** Where a table goes on a slide and how large its words are: in the empty box it was pasted into, else under the text
 *  of that box, else in the middle; as large as lets every row show, from 18 points down to 8. */
export function tablePlace(rows: number, cols: number, W: number, H: number, box?: { x: number; y: number; w: number; h: number; empty: boolean }) {
  const x = Math.max(0, box ? box.x : 40), w = Math.max(120, Math.min(box?.w ?? W - 80, W - x - 20)), least = rows * 15;
  let y = !box ? Math.round(H * 0.25) : box.empty ? box.y : box.y + box.h + 12;
  if (H - 20 - y < least) y = Math.max(20, H - 20 - least);
  const tall = (H - 20 - y) / rows, size = Math.max(8, Math.min(18, Math.floor((tall - 5) / 1.2), Math.floor(w / cols / 5)));
  return { x, y, w, size };
}

/** The table with its words at `size`, spread over the width of its box. */
export function sizeTable(t: HTMLTableElement, size: number) {
  t.querySelectorAll('col, colgroup').forEach(c => c.remove());
  for (const e of [t, ...t.querySelectorAll<HTMLElement>('*')]) for (const k of ['font-size', 'width', 'height', 'line-height', 'margin-left', 'text-indent']) e.style.removeProperty(k);
  t.removeAttribute('width'); t.style.width = '100%';
  for (const c of t.querySelectorAll<HTMLElement>('td, th')) { c.removeAttribute('width'); c.removeAttribute('height'); c.style.fontSize = `${size}px`; }
}
