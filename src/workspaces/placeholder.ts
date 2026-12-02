// Edit, Draw and Inspect arrive in later milestones. Their tabs exist now so the
// layout never shifts; each says honestly what is coming and when.
import { t } from '../i18n/i18n';

const INFO = (): Record<string, { title: string; text: string; m: number }> => ({
  edit: { title: t('Edit'), text: t('Highlight, comment, text boxes, signatures, forms and redaction.'), m: 2 },
  draw: { title: t('Draw'), text: t('TopoDraw on any page: pens, shapes, connectors, tables, stamps and layers, plus a blank canvas.'), m: 3 },
  inspect: { title: t('PDF Detective'), text: t('Scripts, attachments, links, signatures, revisions, fonts, permissions and metadata.'), m: 4 },
});

export function mountPlaceholder(el: HTMLElement, ws: string) {
  const i = INFO()[ws];
  el.innerHTML = `<div class="empty"><div class="drop"><h1>${i.title}</h1><p>${i.text}</p><p>${t('Arrives in milestone {n}.', { n: i.m })}</p></div></div>`;
}
