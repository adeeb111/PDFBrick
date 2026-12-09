/* Opening a document's diagram in Draw: the kinds the writing holds are offered (the best fit first), and the one
   picked opens as a drawing of boxes and links to move and edit. */
import { t } from '../i18n/i18n';
import { toast } from '../app/dom';
import type { DiagramKind } from './fromdoc';

const NAME: Record<DiagramKind, () => string> = {
  decision: () => t('Flowchart with decisions'),
  steps: () => t('Flowchart of the steps'),
  timeline: () => t('Timeline'),
  links: () => t('Boxes and links'),
  outline: () => t('Outline of the headings'),
};

/** Draws `text` (the writing Visual Notes reads) as a diagram in Draw. Says so when there is nothing to draw. */
export async function openDocDiagram(text: string, name: string): Promise<void> {
  const { diagramsOf } = await import('./fromdoc');
  const found = diagramsOf(text, name);
  if (!found.length) { toast(t('Nothing to draw: add headings, numbered steps, dates, or lines like "A sends to B".'), 'bad'); return; }
  let pick = found[0];
  if (found.length > 1) {
    const { askForm } = await import('../app/form');
    const v = await askForm(t('Diagram from this document'), [{ k: 'select', id: 'kind', label: t('Draw it as'), value: found[0].kind, options: found.map(d => [d.kind, `${NAME[d.kind]()} (${t('{n} boxes', { n: d.boxes })})`]) }], t('Draw'),
      t('Each box holds words from the document, so you can find it there.'));
    if (!v) return;
    pick = found.find(d => d.kind === v.kind) ?? found[0];
  }
  try {
    const { readMermaid } = await import('../formats/diagrams');
    await (await import('../office/newfile')).openDrawingPages(`${name.replace(/[\\/:*?"<>|]/g, '').slice(0, 80) || 'diagram'} - ${NAME[pick.kind]()}.pdf`, await readMermaid(pick.mermaid));
  } catch (err) { toast(t('That could not be made: {reason}', { reason: (err as Error).message }), 'bad'); }
}
