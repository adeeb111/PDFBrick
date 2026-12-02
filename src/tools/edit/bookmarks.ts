import { ask } from '../../app/form';
import type { ToolContext } from '../types';
import { requireDoc } from '../organize/_shared';
import { readMarks, writeMarks, unkeepable, targetText, headingsOn, type FlatMark } from '../_bookmarks';
import { esc } from '../../app/dom';

/** Bookmark editor: titles, target pages and nesting, like the bookmarks pane in Acrobat. */
export async function run(ctx: ToolContext) {
  const id = requireDoc(ctx), rev = ctx.controller.current(id);
  let marks = await readMarks(ctx.renderer, rev.bytes);
  const result = await new Promise<FlatMark[] | null>(resolve => {
    const wrap = document.createElement('div');
    wrap.className = 'dialog-wrap';
    wrap.innerHTML = `<div class="dialog report" role="dialog" aria-modal="true" aria-label="Edit bookmarks"><h2>Edit bookmarks</h2>
      <p class="hint">Type to rename. Arrows move or nest a bookmark. Page numbers start at 1.</p>
      <div class="bmlist" style="max-height:50vh;overflow:auto"></div>
      <div class="row" style="justify-content:space-between"><span><button class="secondary press" data-add>Add bookmark for page ${ctx.currentPage + 1}</button> <button class="secondary press" data-auto>Make from headings</button></span>
      <span><button class="secondary press" data-x>Cancel</button> <button class="primary press" data-ok>Save bookmarks</button></span></div></div>`;
    document.body.append(wrap);
    const list = wrap.querySelector<HTMLElement>('.bmlist')!;
    const draw = () => {
      list.innerHTML = marks.length ? marks.map((m, i) => `<div class="bm" style="display:flex;gap:6px;align-items:center;margin:3px 0;padding-left:${m.level * 18}px">
        <input data-t="${i}" value="${esc(m.title)}" aria-label="Title" style="flex:1;height:30px">
        ${m.page < 0 && m.target ? `<span class="hint" title="${esc(targetText(m.target))}" style="width:64px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">Link</span>`
          : `<input data-p="${i}" type="number" min="1" max="${rev.pageCount}" value="${m.page + 1}" aria-label="Page" style="width:64px;height:30px">`}
        <button class="iconbtn" data-mv="${i}:-1" aria-label="Move up">↑</button><button class="iconbtn" data-mv="${i}:1" aria-label="Move down">↓</button>
        <button class="iconbtn" data-lv="${i}:-1" aria-label="Less indent">←</button><button class="iconbtn" data-lv="${i}:1" aria-label="More indent">→</button>
        <button class="iconbtn" data-rm="${i}" aria-label="Remove">✕</button></div>`).join('') : '<p class="hint">No bookmarks yet.</p>';
    };
    draw();
    // as in the other dialogs: the focus starts in the list (or on Add when it is empty), and Escape cancels
    (list.querySelector<HTMLElement>('input') ?? wrap.querySelector<HTMLElement>('[data-add]'))?.focus();
    wrap.addEventListener('keydown', e => { if (e.key === 'Escape') { e.preventDefault(); wrap.remove(); resolve(null); } });
    list.addEventListener('input', e => {
      const t = e.target as HTMLInputElement;
      if (t.dataset.t) marks[Number(t.dataset.t)].title = t.value;
      if (t.dataset.p) marks[Number(t.dataset.p)].page = Math.min(rev.pageCount, Math.max(1, Number(t.value) || 1)) - 1;
    });
    wrap.addEventListener('click', async e => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('button'); if (!b) return;
      const d = b.dataset;
      if (d.mv) { const [i, k] = d.mv.split(':').map(Number), j = i + k; if (j >= 0 && j < marks.length) [marks[i], marks[j]] = [marks[j], marks[i]]; draw(); }
      if (d.lv) { const [i, k] = d.lv.split(':').map(Number); const max = i ? marks[i - 1].level + 1 : 0; marks[i].level = Math.max(0, Math.min(max, marks[i].level + k)); draw(); }
      if (d.rm) { marks.splice(Number(d.rm), 1); draw(); }
      if (d.add !== undefined) { marks.push({ title: `Page ${ctx.currentPage + 1}`, page: ctx.currentPage, level: 0 }); draw(); }
      if (d.auto !== undefined) {
        // headings = the largest text on each page (first line in a size clearly above body text)
        const found: FlatMark[] = [];
        await ctx.renderer.sync(`${id}#bm`, rev.id, rev.bytes);
        try {
        for (let p = 0; p < rev.pageCount; p++) found.push(...headingsOn(await ctx.renderer.textRuns(`${id}#bm`, p), p));
        } finally { await ctx.renderer.close(`${id}#bm`); }
        if (!found.length) { ctx.toast('No headings found (text larger than the body text).'); return; }
        // the bookmarks made by hand are not thrown away without asking
        if (marks.some(m => m.title.trim()) && !await ask(`Replace the ${marks.length} bookmark${marks.length === 1 ? '' : 's'} in the list with ${found.length} made from the headings? Cancel keeps the list as it is.`)) return;
        marks = found; draw();
      }
      if (d.x !== undefined) { wrap.remove(); resolve(null); }
      if (d.ok !== undefined) { wrap.remove(); resolve(marks.filter(m => m.title.trim())); }
    });
  });
  if (!result) return;
  // bookmarks that open another file's page or run an action cannot be written back: asked before they lose it
  const lost = unkeepable(result);
  if (lost.length && !await ask(`${lost.length} bookmark${lost.length === 1 ? ' opens' : 's open'} another file or ${lost.length === 1 ? 'runs an action' : 'run actions'} that cannot be kept (${lost.slice(0, 3).map(m => m.title).join(', ')}). Saving leaves ${lost.length === 1 ? 'it' : 'them'} with no target. Save anyway?`)) return;
  await ctx.controller.apply(id, { kind: 'bookmarks', label: 'Edited bookmarks', run: bytes => writeMarks(ctx.renderer, bytes, result) });
  ctx.toast(`Saved ${result.length} bookmark${result.length === 1 ? '' : 's'}.`);
}
