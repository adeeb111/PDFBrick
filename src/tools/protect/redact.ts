// Redact: a window to mark areas and words, then take them out (workspaces/redact.ts). With no window (the Terminal,
// pdfbrick run, an AI agent) it takes out words and patterns found on the pages, as the window's Mark all and Redact
// do: the same finder, the same redaction and the same check, which must pass or nothing is changed.
import type { ToolContext } from '../types';
import { t } from '../../i18n/i18n';

export async function run(ctx: ToolContext) {
  if (!ctx.unattended) { (await import('../../workspaces/redact')).openRedact(); return; }
  const W = await import('../../workspaces/redact');
  const v = await ctx.form(t('Redact'), [
    { k: 'text', id: 'text', label: t('Words to find'), value: '' },
    { k: 'select', id: 'pattern', label: t('What to find'), value: '', options: W.PATTERNS.map(([k, name]) => [k, k ? name : 'none'] as [string, string]) },
    { k: 'text', id: 'box', label: t('An area: x,y,width,height from the page\'s top left'), value: '' },
    { k: 'select', id: 'unit', label: t('Unit of the area'), value: 'mm', options: [['mm', 'mm'], ['pt', 'pt'], ['%', '%']] },
    { k: 'text', id: 'pages', label: t('Pages of the area'), value: '' },
    { k: 'check', id: 'strongest', label: t('Strongest (pages with marks become pictures)'), value: false },
  ]);
  if (!v) return;
  const q = String(v.text ?? '').trim(), pat = String(v.pattern ?? ''), re = pat ? new RegExp(W.PATTERNS.find(p => p[0] === pat)![2], 'g') : null;
  const boxText = String(v.box ?? '').trim();
  if (!q && !re && !boxText) { ctx.toast(t('Say what to take out: --text WORDS, --pattern (email, phone, ipv4…) or --box x,y,w,h.'), 'bad'); return; }
  const id = ctx.docId!, rev = ctx.controller.current(id), key = `${id}#redact`;
  await ctx.renderer.sync(key, rev.id, rev.bytes);
  const m = q || re ? await W.markText(key, rev.pageCount, rev.bytes, q, re) : { found: new Map() as Awaited<ReturnType<typeof W.markText>>['found'], n: 0, missed: [] as number[], cleaned: [] as string[], elsewhere: [] as string[] };
  /* (an area: the same box on each page named, in the page as shown, as the window's drawn marks are) */
  if (boxText) {
    const { areaOnPages } = await import('../../core/area');
    let areas: Awaited<ReturnType<typeof areaOnPages>>;
    try { areas = await areaOnPages(rev.bytes, boxText, String(v.unit ?? 'mm'), String(v.pages ?? '')); } catch (e) { ctx.toast((e as Error).message, 'bad'); return; }
    for (const [i, b] of areas) { const a = m.found.get(i) ?? []; a.push(b); m.found.set(i, a); m.n++; }
  }
  if (!m.n) { ctx.toast(t('Nothing found on the pages.'), 'bad'); return; }
  const { redact } = await import('../../secure/redact');
  const res = await redact(ctx.renderer, rev.bytes, m.found, !!v.strongest, [...(re ? [re] : []), ...(q ? [q] : [])]);
  if (!res.passed) { ctx.toast(t('The check found something left, so the file was not changed.'), 'bad'); return; }
  await ctx.controller.apply(id, { kind: 'redact', label: t('Redacted'), run: async () => res.out });
  ctx.toast(`${t('Took out {n} places.', { n: m.n })}${m.missed.length ? ` ${t('Pages {pages} also have the words split over lines: not taken out.', { pages: m.missed.join(', ') })}` : ''}${m.elsewhere.length ? ` ${t('They are also in {places}, which Redact does not change.', { places: m.elsewhere.join(', ') })}` : ''}`);
}
