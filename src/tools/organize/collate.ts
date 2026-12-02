import type { ToolContext } from '../types';
import { t } from '../../i18n/i18n';

/** Two scans of a double-sided stack (all fronts, then all backs) mixed into one file in page order. */
export async function run(ctx: ToolContext) {
  ctx.toast(t('Pick the scan of the fronts, then the scan of the backs.'));
  const [fronts] = await ctx.pickPdfs(false);
  if (!fronts) return;
  const [backs] = await ctx.pickPdfs(false);
  if (!backs) return;
  const same = fronts.bytes.length === backs.bytes.length && fronts.bytes.every((b, i) => b === backs.bytes[i]);
  if (same) { ctx.toast(t('The same file was picked twice. Pick the scan of the fronts, then the scan of the backs.'), 'bad'); return; }
  const { PDFDocument } = await import('pdf-lib');
  const nf = (await PDFDocument.load(fronts.bytes, { ignoreEncryption: true })).getPageCount(), nb = (await PDFDocument.load(backs.bytes, { ignoreEncryption: true })).getPageCount();
  const v = await ctx.form('Mix fronts and backs', [
    ...(nf !== nb ? [{ k: 'note' as const, text: Math.abs(nf - nb) === 1 ? t('The fronts have {nf} pages and the backs {nb}. Pages are paired in order and the extra page goes at the end; check that no sheet was missed.', { nf, nb }) : t('The fronts have {nf} pages and the backs {nb}. Pages are paired in order and the extra pages go at the end; check that no sheet was missed.', { nf, nb }) }] : []),
    { k: 'check', id: 'rev', label: 'The backs were scanned last page first (usual when the stack is turned over)', value: true },
  ], 'Mix', t('Fronts: {fronts}. Backs: {backs}.', { fronts: fronts.name, backs: backs.name }));
  if (!v) return;
  const { collate } = await import('../../core/pages-more');
  await ctx.openAsNew(fronts.name.replace(/\.pdf$/i, '') + '-both-sides.pdf', await collate(fronts.bytes, backs.bytes, !!v.rev));
  ctx.toast(t('Mixed into one file. It opened as a new tab.'));
}
