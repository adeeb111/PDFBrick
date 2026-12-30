import { ask } from '../../app/form';
import { deletePages } from '../../core/ops';
import type { ToolContext } from '../types';
import { requireDoc } from './_shared';
import { t, tn } from '../../i18n/i18n';

/** Whether a page that is nearly all paper has something drawn on it: a line or a mark of some length that is not at
 *  the paper's edge (a scanner's shadow) nor a speck (dust). A mark that runs off one edge counts when it is made of
 *  strokes and reaches well into the page (a signature at the foot of it): a shadow is filled, or lies along the edge. */
export function hasMark(px: { width: number; height: number; data: Uint8ClampedArray | Uint8Array }, dark: (o: number) => boolean, long = 8): boolean {
  const { width: W, height: H } = px, seen = new Uint8Array(W * H), edge = 3;
  for (let s = 0; s < W * H; s++) {
    if (seen[s] || !dark(s * 4)) continue;
    let x0 = W, x1 = 0, y0 = H, y1 = 0, ink = 0; const todo = [s]; seen[s] = 1;
    while (todo.length) {
      const k = todo.pop()!, x = k % W, y = (k - x) / W;
      ink++;
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
      for (let v = Math.max(0, y - 1); v <= Math.min(H - 1, y + 1); v++) for (let u = Math.max(0, x - 1); u <= Math.min(W - 1, x + 1); u++) { const q = v * W + u; if (!seen[q] && dark(q * 4)) { seen[q] = 1; todo.push(q); } }
    }
    const w = x1 - x0 + 1, h = y1 - y0 + 1, side = x0 < edge || x1 >= W - edge, foot = y0 < edge || y1 >= H - edge;
    if (Math.max(w, h) < long) continue;
    if (!side && !foot) return true;
    const edges = [x0 < edge, x1 >= W - edge, y0 < edge, y1 >= H - edge].filter(Boolean).length;
    if (edges === 1 && (side ? w : h) >= long + edge && ink < w * h * 0.4) return true;
  }
  return false;
}

/** Pages with almost no ink and no text. A title page ("Chapter 3") or a signature page has little ink but is not
 *  blank: any text on the page keeps it, and so does a line or a mark drawn on it (listed in `marked`, for the person
 *  to know). `limit` is the share of dark pixels below which a page is blank. */
export async function blankPages(ctx: ToolContext, bytes: Uint8Array, limit: number, thr: number, marked: number[] = []): Promise<number[]> {
  const blank: number[] = [];
  await ctx.renderer.withDoc(bytes, async (e, doc) => {
    for (let i = 0; i < doc.pages.length; i++) {
      const px = await ctx.renderer.pixels(e, doc, i, 0.4), d = px.data;
      let dark = 0; const n = px.width * px.height;
      for (let k = 0; k < n; k++) { const o = k * 4; if ((d[o] + d[o + 1] + d[o + 2]) / 3 < thr) dark++; }
      if (dark / n >= limit || (await e.extractText(doc, [i]).toPromise()).trim()) continue;
      /* (a mark is seen against the paper's own colour, light pen and highlighter too; paper: the middle of its shades) */
      const mid = (c: number) => { const h = new Uint32Array(256); for (let k = 0; k < n; k++) h[d[k * 4 + c]]++; let s = 0, v = 0; while ((s += h[v]) * 2 < n) v++; return v; };
      const paper = [mid(0), mid(1), mid(2)];
      if (hasMark(px, o => Math.max(Math.abs(d[o] - paper[0]), Math.abs(d[o + 1] - paper[1]), Math.abs(d[o + 2] - paper[2])) > 40)) marked.push(i); else blank.push(i);
    }
  });
  return blank;
}
/** Says which nearly empty pages were kept because something is drawn on them. */
export const keptMarked = (marked: number[]) => tn(marked.length, 'Page {pages} is nearly empty but has a mark on it, so it was kept.', 'Pages {pages} are nearly empty but have marks on them, so they were kept.', { pages: marked.map(i => i + 1).join(', ') });

export async function run(ctx: ToolContext) {
  const id = requireDoc(ctx), rev = ctx.controller.current(id);
  const v = await ctx.form('Remove blank pages', [
    { k: 'range', id: 'ink', label: 'A page counts as blank when ink covers less than', value: 0.3, min: 0.05, max: 3, step: 0.05, unit: '%' },
    { k: 'check', id: 'scans', label: 'Ignore light scanner noise and paper shadows', value: true },
  ], 'Find blank pages');
  if (!v) return;
  const marked: number[] = [], blank = await blankPages(ctx, rev.bytes, Number(v.ink) / 100, v.scans ? 200 : 245, marked);
  const kept = marked.length ? ` ${keptMarked(marked)}` : '';
  if (!blank.length) { ctx.toast(t('No blank pages found.') + kept); return; }
  if (blank.length === rev.pageCount) { ctx.toast(t('Every page looks blank, so nothing was removed. Try a lower setting.'), 'bad'); return; }
  if (!await ask(tn(blank.length, 'Remove {n} blank page: {pages}?', 'Remove {n} blank pages: {pages}?', { pages: blank.map(i => i + 1).join(', ') }) + kept)) return;
  await ctx.controller.apply(id, deletePages(blank));
  const { showResult } = await import('../../ui/result'), all = rev.pageCount, left = all - blank.length;
  showResult(tn(blank.length, '{n} blank page removed', '{n} blank pages removed'), [{ label: t('Before'), value: all, text: tn(all, '{n} page', '{n} pages'), tone: 'ghost' }, { label: t('After'), value: left, text: tn(left, '{n} page', '{n} pages') }], t('Undo brings them back.'));
}
