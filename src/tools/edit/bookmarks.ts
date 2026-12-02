import { ask } from '../../app/form';
import type { ToolContext } from '../types';
import { requireDoc } from '../organize/_shared';
import { readMarks, writeMarks, unkeepable, targetText, headingsOn, type FlatMark } from '../_bookmarks';
import { esc } from '../../app/dom';
import { t, tn } from '../../i18n/i18n';

/** Bookmark editor: titles, target pages and nesting, like the bookmarks pane in Acrobat. */
export async function run(ctx: ToolContext) {
  const id = requireDoc(ctx), rev = ctx.controller.current(id);
  let marks = await readMarks(ctx.renderer, rev.bytes);
  const result = await new Promise<FlatMark[] | null>(resolve => {
    const wrap = document.createElement('div');
    wrap.className = 'dialog-wrap';
    wrap.innerHTML = `<div class="dialog report" role="dialog" aria-modal="true" aria-label="${esc(t('Edit bookmarks'))}"><h2>${esc(t('Edit bookmarks'))}</h2>
      <p class="hint">${esc(t('Type to rename. Arrows move or nest a bookmark. Page numbers start at 1.'))}</p>
      <div class="bmlist" style="max-height:50vh;overflow:auto"></div>
      <div class="row" style="justify-content:space-between"><span><button class="secondary press" data-add>${esc(t('Add bookmark for page {n}', { n: ctx.currentPage + 1 }))}</button> <button class="secondary press" data-auto>${esc(t('Make from headings'))}</button></span>
      <span><button class="secondary press" data-x>${esc(t('Cancel'))}</button> <button class="primary press" data-ok>${esc(t('Save bookmarks'))}</button></span></div></div>`;
    document.body.append(wrap);
    const list = wrap.querySelector<HTMLElement>('.bmlist')!;
    const draw = () => {
      list.innerHTML = marks.length ? marks.map((m, i) => `<div class="bm" style="display:flex;gap:6px;align-items:center;margin:3px 0;padding-inline-start:${m.level * 18}px">
        <input data-t="${i}" value="${esc(m.title)}" aria-label="${esc(t('Title'))}" style="flex:1;height:30px">
        ${m.page < 0 && m.target ? `<span class="hint" title="${esc(targetText(m.target))}" style="width:64px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(t('Link'))}</span>`
          : `<input data-p="${i}" type="number" min="1" max="${rev.pageCount}" value="${m.page + 1}" aria-label="${esc(t('Page'))}" style="width:64px;height:30px">`}
        <button class="iconbtn" data-mv="${i}:-1" aria-label="${esc(t('Move up'))}">↑</button><button class="iconbtn" data-mv="${i}:1" aria-label="${esc(t('Move down'))}">↓</button>
        <button class="iconbtn" data-lv="${i}:-1" aria-label="${esc(t('Less indent'))}">←</button><button class="iconbtn" data-lv="${i}:1" aria-label="${esc(t('More indent'))}">→</button>
        <button class="iconbtn" data-rm="${i}" aria-label="${esc(t('Remove'))}">✕</button></div>`).join('') : `<p class="hint">${esc(t('No bookmarks yet.'))}</p>`;
    };
    draw();
    // as in the other dialogs: the focus starts in the list (or on Add when it is empty), and Escape cancels
    (list.querySelector<HTMLElement>('input') ?? wrap.querySelector<HTMLElement>('[data-add]'))?.focus();
    wrap.addEventListener('keydown', e => { if (e.key === 'Escape') { e.preventDefault(); wrap.remove(); resolve(null); } });
    list.addEventListener('input', e => {
      const el = e.target as HTMLInputElement;
      if (el.dataset.t) marks[Number(el.dataset.t)].title = el.value;
      if (el.dataset.p) marks[Number(el.dataset.p)].page = Math.min(rev.pageCount, Math.max(1, Number(el.value) || 1)) - 1;
    });
    wrap.addEventListener('click', async e => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('button'); if (!b) return;
      const d = b.dataset;
      if (d.mv) { const [i, k] = d.mv.split(':').map(Number), j = i + k; if (j >= 0 && j < marks.length) [marks[i], marks[j]] = [marks[j], marks[i]]; draw(); }
      if (d.lv) { const [i, k] = d.lv.split(':').map(Number); const max = i ? marks[i - 1].level + 1 : 0; marks[i].level = Math.max(0, Math.min(max, marks[i].level + k)); draw(); }
      if (d.rm) { marks.splice(Number(d.rm), 1); draw(); }
      if (d.add !== undefined) { marks.push({ title: t('Page {n}', { n: ctx.currentPage + 1 }), page: ctx.currentPage, level: 0 }); draw(); }
      if (d.auto !== undefined) {
        // headings = the largest text on each page (first line in a size clearly above body text)
        const found: FlatMark[] = [];
        await ctx.renderer.sync(`${id}#bm`, rev.id, rev.bytes);
        try {
        for (let p = 0; p < rev.pageCount; p++) found.push(...headingsOn(await ctx.renderer.textRuns(`${id}#bm`, p), p));
        } finally { await ctx.renderer.close(`${id}#bm`); }
        if (!found.length) { ctx.toast(t('No headings found (text larger than the body text).')); return; }
        // the bookmarks made by hand are not thrown away without asking
        if (marks.some(m => m.title.trim()) && !await ask(tn(marks.length, 'Replace the {n} bookmark in the list with {found} made from the headings? Cancel keeps the list as it is.', 'Replace the {n} bookmarks in the list with {found} made from the headings? Cancel keeps the list as it is.', { found: found.length }))) return;
        marks = found; draw();
      }
      if (d.x !== undefined) { wrap.remove(); resolve(null); }
      if (d.ok !== undefined) { wrap.remove(); resolve(marks.filter(m => m.title.trim())); }
    });
  });
  if (!result) return;
  // bookmarks that open another file's page or run an action cannot be written back: asked before they lose it
  const lost = unkeepable(result);
  if (lost.length && !await ask(tn(lost.length, '{n} bookmark opens another file or runs an action that cannot be kept ({titles}). Saving leaves it with no target. Save anyway?', '{n} bookmarks open another file or run actions that cannot be kept ({titles}). Saving leaves them with no target. Save anyway?', { titles: lost.slice(0, 3).map(m => m.title).join(', ') }))) return;
  await ctx.controller.apply(id, { kind: 'bookmarks', label: t('Edited bookmarks'), run: bytes => writeMarks(ctx.renderer, bytes, result) });
  ctx.toast(tn(result.length, 'Saved {n} bookmark.', 'Saved {n} bookmarks.'));
}
