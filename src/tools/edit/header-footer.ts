import type { ToolContext } from '../types';
import { requireDoc } from '../organize/_shared';
import { parsePages } from '../../core/page-range';
import { t } from '../../i18n/i18n';


/** Text at the top and bottom of pages: left, centre and right, with page numbers and dates filled in. Any language. */
export async function run(ctx: ToolContext) {
  const id = requireDoc(ctx), rev = ctx.controller.current(id);
  const v = await ctx.form('Header and footer', [
    { k: 'text', id: 'hl', label: 'Header, left', value: '' },
    { k: 'text', id: 'hc', label: 'Header, centre', value: '' },
    { k: 'text', id: 'hr', label: 'Header, right', value: '{date}' },
    { k: 'text', id: 'fl', label: 'Footer, left', value: '{file}' },
    { k: 'text', id: 'fc', label: 'Footer, centre', value: '' },
    { k: 'text', id: 'fr', label: 'Footer, right', value: 'Page {page} of {pages}' },
    { k: 'number', id: 'size', label: 'Text size', value: 9, min: 5, max: 36, unit: 'pt' },
    { k: 'color', id: 'color', label: 'Colour', value: '#4B5563' },
    { k: 'number', id: 'margin', label: 'Distance from the edge', value: 24, min: 4, max: 144, unit: 'pt' },
    { k: 'pages', id: 'pages', label: 'Pages', value: '', total: rev.pageCount },
    { k: 'note', text: '{page}, {pages}, {date}, {file} and {title} are filled in.' },
  ], 'Add');
  if (!v) return;
  // six empty boxes would add nothing, yet still be an undo step and a "changed" file
  if (!(['hl', 'hc', 'hr', 'fl', 'fc', 'fr'] as const).some(f => String(v[f]).trim())) { ctx.toast(t('Type at least one header or footer.'), 'bad'); return; }
  const { PDFDocument } = await import('pdf-lib');
  const { Stamper } = await import('../_text');
  const { place } = await import('./page-numbers');
  const pages = parsePages(String(v.pages), rev.pageCount), name = ctx.docName();
  await ctx.controller.apply(id, { kind: 'header-footer', label: t('Added header and footer'), run: async b => {
    const doc = await PDFDocument.load(b, { updateMetadata: false }), st = new Stamper(doc), size = Number(v.size), date = new Date().toLocaleDateString();
    const fill = (s: string, i: number) => s.replace(/\{page\}/g, () => String(i + 1)).replace(/\{pages\}/g, () => String(doc.getPageCount())).replace(/\{date\}/g, () => date).replace(/\{file\}/g, () => name.replace(/\.pdf$/i, '')).replace(/\{title\}/g, () => doc.getTitle() || name.replace(/\.pdf$/i, ''));
    for (const i of pages) {
      const page = doc.getPage(i), { w, h } = Stamper.size(page);
      const stamps = (['hl', 'hc', 'hr', 'fl', 'fc', 'fr'] as const).filter(f => String(v[f]).trim()).map(f => ({ s: fill(String(v[f]), i), size, color: String(v.color), ...place(`${f[0] === 'h' ? 't' : 'b'}${f[1] === 'l' ? 'l' : f[1] === 'r' ? 'r' : 'c'}`, w, h, Number(v.margin), size) }));
      if (stamps.length) await st.draw(page, stamps);
    }
    await st.finish();
    return doc.save();
  } });
  ctx.toast(t('Added the header and footer. Undo takes them off.'));
}
