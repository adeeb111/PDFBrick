import type { ToolContext } from '../types';

/** Two scans of a double-sided stack (all fronts, then all backs) mixed into one file in page order. */
export async function run(ctx: ToolContext) {
  ctx.toast('Pick the scan of the fronts, then the scan of the backs.');
  const [fronts] = await ctx.pickPdfs(false);
  if (!fronts) return;
  const [backs] = await ctx.pickPdfs(false);
  if (!backs) return;
  const v = await ctx.form('Mix fronts and backs', [
    { k: 'check', id: 'rev', label: 'The backs were scanned last page first (usual when the stack is turned over)', value: true },
  ], 'Mix', `Fronts: ${fronts.name}. Backs: ${backs.name}.`);
  if (!v) return;
  const { collate } = await import('../../core/pages-more');
  await ctx.openAsNew(fronts.name.replace(/\.pdf$/i, '') + '-both-sides.pdf', await collate(fronts.bytes, backs.bytes, !!v.rev));
  ctx.toast('Mixed into one file. It opened as a new tab.');
}
