// Annotate with no window (the Terminal's highlight, pdfbrick run, AI agents): every place the words (or a pattern:
// emails, phone numbers…) are on the pages gets a real highlight, found by Redact's own finder (workspaces/redact.ts
// markText) and written by core/highlight.ts. With a window, Annotate is Draw's pen, highlighter and notes.
import type { ToolContext } from '../types';
import { requireDoc } from '../organize/_shared';
import { parsePages } from '../../app/form';
import { t, tn } from '../../i18n/i18n';

export async function highlightWords(ctx: ToolContext) {
  const id = requireDoc(ctx), rev = ctx.controller.current(id);
  const W = await import('../../workspaces/redact');
  const v = await ctx.form(t('Highlight'), [
    { k: 'text', id: 'text', label: t('Words to highlight'), value: '' },
    { k: 'select', id: 'pattern', label: t('Or what to find'), value: '', options: W.PATTERNS.map(([k, name]) => [k, k ? name : 'none'] as [string, string]) },
    { k: 'select', id: 'color', label: t('Colour'), value: 'yellow', options: [['yellow', t('Yellow')], ['green', t('Green')], ['pink', t('Pink')], ['blue', t('Blue')]] },
    { k: 'text', id: 'note', label: t('Comment on each (optional)'), value: '' },
    { k: 'pages', id: 'pages', label: t('Pages'), value: '', total: rev.pageCount },
  ], t('Highlight'));
  if (!v) return;
  const q = String(v.text ?? '').trim(), pat = String(v.pattern ?? ''), re = pat ? new RegExp(W.PATTERNS.find(p => p[0] === pat)![2], 'g') : null;
  if (!q && !re) { ctx.toast(t('Say what to highlight: words, or a pattern (email, phone…).'), 'bad'); return; }
  const key = `${id}#highlight`;
  await ctx.renderer.sync(key, rev.id, rev.bytes);
  const m = await W.markText(key, rev.pageCount, rev.bytes, q, re), want = new Set(parsePages(String(v.pages ?? ''), rev.pageCount));
  const boxes = new Map([...m.found].filter(([i]) => want.has(i)));
  const n = [...boxes.values()].reduce((s, b) => s + b.length, 0);
  if (!n) { ctx.toast(t('Nothing found on the pages.'), 'bad'); return; }
  const { addHighlights } = await import('../../core/highlight');
  await ctx.controller.apply(id, { kind: 'highlight', label: t('Highlighted'), run: async bytes => (await addHighlights(bytes, boxes, String(v.color ?? 'yellow'), String(v.note ?? ''))).bytes });
  ctx.toast(`${tn(boxes.size, 'Highlighted {count} places on {n} page.', 'Highlighted {count} places on {n} pages.', { count: n })}${m.missed.length ? ` ${t('Pages {pages} also have the words split over lines: not highlighted.', { pages: m.missed.join(', ') })}` : ''}`);
}
