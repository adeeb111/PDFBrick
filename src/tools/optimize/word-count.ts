import type { ToolContext } from '../types';
import { requireDoc } from '../organize/_shared';
import { t, tn, currentLang } from '../../i18n/i18n';

/** Words, characters and pages, how long it takes to read, and the words on each page. */
export async function run(ctx: ToolContext) {
  const id = requireDoc(ctx), rev = ctx.controller.current(id);
  const { countText } = await import('../../core/pages-tools');
  const texts = await ctx.renderer.withDoc(rev.bytes, async (e, doc) => { const out: string[] = []; for (const pg of doc.pages) out.push((await e.getPageTextRuns(doc, pg).toPromise()).runs.map(r => r.text).join(' ')); return out; });
  const c = countText(texts);
  const lang = currentLang();
  const rows = [[t('Pages'), String(c.pages)], [t('Words'), c.words.toLocaleString(lang)], [t('Characters (without spaces)'), c.chars.toLocaleString(lang)], [t('Reading time'), c.words ? t('about {n} min', { n: c.minutes }) : '—'],
    ...(c.empty ? [[t('Pages with no text'), t('{n} (pictures or scans: Make searchable (OCR) reads them)', { n: c.empty })]] : []),
    ...c.perPage.map((n, i) => [t('Page {n}', { n: i + 1 }), tn(n, '{count} word', '{count} words', { count: n.toLocaleString(lang) })])];
  await ctx.report(t('Word count'), [t('What'), t('Count')], rows);
}
