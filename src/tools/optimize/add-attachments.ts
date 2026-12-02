import type { ToolContext } from '../types';
import { requireDoc } from '../organize/_shared';
import { t, tn } from '../../i18n/i18n';

/** Files carried inside the PDF, such as the spreadsheet behind a report. Extract attachments takes them out. */
export async function run(ctx: ToolContext) {
  const id = requireDoc(ctx);
  const files = await ctx.pickFiles('*', true);
  if (!files.length) return;
  const { attach } = await import('../../core/pages-more');
  await ctx.controller.apply(id, { kind: 'attach', label: tn(files.length, 'Attached {n} file', 'Attached {n} files'), run: b => attach(b, files) });
  ctx.toast(files.length === 1 ? t('Attached {names}. Undo takes it out.', { names: files[0].name }) : t('Attached {names}. Undo takes them out.', { names: files.map(f => f.name).join(', ') }));
}
