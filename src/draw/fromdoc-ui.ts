/* Opening a document's diagram in Draw: the kinds the writing holds are offered (the best fit first), and the one
   picked opens as a drawing of boxes and links to move and edit. */
import { t, tn } from '../i18n/i18n';
import { toast } from '../app/dom';
import type { DiagramKind, DocDiagram } from './fromdoc';

const NAME: Record<DiagramKind, () => string> = {
  decision: () => t('Flowchart with decisions'),
  steps: () => t('Flowchart of the steps'),
  timeline: () => t('Timeline'),
  links: () => t('Boxes and links'),
  outline: () => t('Outline of the headings'),
};

/** A file name made from the document's name and the diagram's kind: no marks Windows refuses, never empty. */
export const fileNameOf = (name: string, kind: string) =>
  `${String(name ?? '').replace(/[\\/:*?"<>|\u0000-\u001f]/g, '').replace(/\s+/g, ' ').trim().slice(0, 80).replace(/[. ]+$/, '') || 'diagram'} - ${kind}.pdf`;

const choice = (d: DocDiagram) => `${NAME[d.kind]()} (${t('{n} boxes', { n: d.boxes })}${d.more ? `, ${t('{n} left out', { n: d.more })}` : ''})`;

/** Draws `text` (the writing Visual Notes reads) as a diagram in Draw. Says so when there is nothing to draw. Text
 *  that is already a Mermaid flowchart opens as it is. */
export async function openDocDiagram(text: string, name: string): Promise<void> {
  const src = String(text ?? '');
  const open = async (mermaid: string, kind: string) => {
    const { readMermaid } = await import('../formats/diagrams');
    await (await import('../office/newfile')).openDrawingPages(fileNameOf(name, kind), await readMermaid(mermaid));
  };
  const failed = (err: unknown) => toast(t('That could not be made: {reason}', { reason: (err as Error)?.message ?? String(err) }), 'bad');
  if ((await import('./mermaid')).looksLikeMermaid(src)) { try { await open(src, /^\s*sequenceDiagram/im.test(src) ? t('Sequence diagram') : t('Flowchart')); } catch (err) { failed(err); } return; }
  const { diagramsOf } = await import('./fromdoc');
  const found = diagramsOf(src, name);
  if (!found.length) { toast(t('Nothing to draw: add headings, numbered steps, dates, or lines like "A sends to B".'), 'bad'); return; }
  let pick = found[0];
  if (found.length > 1) {
    const { askForm } = await import('../app/form');
    const v = await askForm(t('Diagram from this document'), [{ k: 'select', id: 'kind', label: t('Draw it as'), value: found[0].kind, options: found.map(d => [d.kind, choice(d)]) }], t('Draw'),
      t('Each box holds words from the document, so you can find it there.'),
      { show: async (value, stop) => (await import('./picture-ui')).mermaidPicture((found.find(d => d.kind === value('kind')) ?? found[0]).mermaid, stop) });
    if (!v) return;
    pick = found.find(d => d.kind === v.kind) ?? found[0];
  }
  try {
    await open(pick.mermaid, NAME[pick.kind]());
    if (pick.more) toast(tn(pick.more, '{n} more item did not fit. Select part of the document and draw again to see it.', '{n} more items did not fit. Select part of the document and draw again to see them.'));
  } catch (err) { failed(err); }
}
