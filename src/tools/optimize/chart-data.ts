/* Chart to table: the numbers of a bar or line chart on the page in view, read from how it is drawn (inspect/chart-data),
   shown as a table to copy or save as CSV. Each value is an estimate, and the table says so. */
import type { ToolContext } from '../types';
import { t } from '../../i18n/i18n';

const why = (k: 'none' | 'stacked' | 'scale' | 'forms' | 'many' | 'busy') => ({
  none: t('No bar or line chart drawn as shapes was found on this page. A chart that is a picture (a scan, a screenshot) cannot be read.'),
  stacked: t('This looks like a stacked chart, which this tool does not read yet: its parts cannot be told apart reliably.'),
  scale: t('The value axis is not on a straight scale (a log scale, say), so the values cannot be read.'),
  many: t('There seems to be more than one chart on this page, so none is read: their bars would be mixed.'),
  busy: t('This page has too many shapes to be a chart (a drawing or a map), so it is not read.'),
  forms: t('The chart is drawn inside a reused part of the page, which this tool does not read yet.'),
})[k];

export async function run(ctx: ToolContext) {
  if (!ctx.docId) return;
  const bytes = ctx.controller.current(ctx.docId).bytes, index = ctx.currentPage;
  const [{ PDFDocument }, C, { charRunsOf }] = await Promise.all([import('pdf-lib'), import('../../inspect/chart-data'), import('../../engine/text-chars')]);
  const doc = await PDFDocument.load(bytes, { updateMetadata: false, ignoreEncryption: true });
  /* the page as it shows (its crop box): the words are read from its corner, the shapes are in the page's own space */
  const page = doc.getPage(index), { x: cx, y: cy, width: w, height: h } = page.getCropBox();
  const { shapes, forms } = await C.shapesOfPage(doc, page);
  /* the words in the shapes' space: points up from the page's bottom (the reader gives them from the top left of the
     shown box, which on a cropped page is not the page's 0,0) */
  const runs = (await charRunsOf(`chart:${ctx.docId}:${bytes.length}`, bytes, index)) ?? [];
  const words = runs.filter(r => r.text.trim()).map(r => ({ text: r.text.trim(), x: cx + r.rect.origin.x, y: cy + h - r.rect.origin.y - r.rect.size.height, w: r.rect.size.width, h: r.rect.size.height }));
  const r = C.readChart(shapes, words, { w, h }, forms);
  if (!r.ok) { ctx.toast(why(r.why), 'bad'); return; }
  const fmt = (v: number | null) => (v === null ? '' : v.toLocaleString(undefined, { maximumFractionDigits: 6 }));
  const rows = r.categories.map((c, i) => [c || t('Item {n}', { n: i + 1 }), ...r.series.map(s => fmt(s.values[i]))]);
  const note = r.scaled
    ? t('Estimated from the drawing on page {page}: each value may be off by about {within}. Check the ones that matter against the source.', { page: index + 1, within: fmt(r.within ?? 0) })
    : t('No numbers were found on the value axis of the chart on page {page}: each value is its share of the tallest, in %.', { page: index + 1 });
  /* what the reading itself is less sure of, apart from how precisely the chart is drawn */
  const doubts = [...(r.unsure.includes('names') ? [t('Some categories had no name under them: check that each row is the bar you expect.')] : []), ...(r.unsure.includes('legend') ? [t('No legend was found, so the series are numbered: check which colour is which.')] : [])];
  await ctx.report(t('Chart to table'), [t('Category'), ...r.series.map(s => (/^Series \d+$/.test(s.name) ? t('Series {n}', { n: s.name.slice(7) }) : s.name))], rows, [note, ...doubts, t('Experimental: tried on charts drawn as shapes; look the table over before you use it.')].join(' '));
}
