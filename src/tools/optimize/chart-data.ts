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
  const { bytes, pageCount } = ctx.controller.current(ctx.docId);
  /* (without its window there is no page in view: it is asked for) */
  const asked = ctx.unattended ? await ctx.form('Chart to table', [{ k: 'number', id: 'page', label: 'Page', value: 1, min: 1, max: pageCount, step: 1, maxOfFile: true }]) : {};
  if (!asked) return;
  const index = ctx.unattended ? Number(asked.page) - 1 : ctx.currentPage;
  const [{ PDFDocument }, C, { charRunsOf, closeChars }] = await Promise.all([import('pdf-lib'), import('../../inspect/chart-data'), import('../../engine/text-chars')]);
  const doc = await PDFDocument.load(bytes, { updateMetadata: false, ignoreEncryption: true });
  const page = doc.getPage(index);
  const { shapes, forms } = await C.shapesOfPage(doc, page);
  const key = `chart:${ctx.docId}:${bytes.length}`;
  const runs = await charRunsOf(key, bytes, index);
  closeChars(key);
  /* (without the page's words no value can be read, and a chart without any must not be said to have no axis) */
  if (!runs?.size) { ctx.toast(t('This page could not be read.'), 'bad'); return; }
  const c = C.chartSpace(shapes, runs), r = C.readChart(c.shapes, c.words, c.size, forms);
  if (!r.ok) { ctx.toast(why(r.why), 'bad'); return; }
  const fmt = (v: number | null) => (v === null ? '' : v.toLocaleString(undefined, { maximumFractionDigits: 6 }));
  const rows = r.categories.map((c, i) => [c || t('Item {n}', { n: i + 1 }), ...r.series.map(s => fmt(s.values[i]))]);
  const note = r.scaled
    ? t('Estimated from the drawing on page {page}: each value may be off by about {within}. Check the ones that matter against the source.', { page: index + 1, within: fmt(r.within ?? 0) })
    : t('No numbers were found on the value axis of the chart on page {page}: each value is its share of the tallest, in %.', { page: index + 1 });
  /* what the reading itself is less sure of, apart from how precisely the chart is drawn */
  const doubts = [...(r.unsure.includes('names') ? [t('Some categories had no name under them: check that each row is the bar you expect.')] : []), ...(r.unsure.includes('legend') ? [t('No legend was found, so the series are numbered: check which colour is which.')] : []), ...(r.unsure.includes('curve') ? [t('The line has many points: one value is read above each name under it.')] : [])];
  await ctx.report(t('Chart to table'), [t('Category'), ...r.series.map(s => (/^Series \d+$/.test(s.name) ? t('Series {n}', { n: s.name.slice(7) }) : s.name))], rows, [note, ...doubts, t('Experimental: tried on charts drawn as shapes; look the table over before you use it.')].join(' '));
}
