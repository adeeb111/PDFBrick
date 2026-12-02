import type { ToolContext } from '../types';
import { requireDoc, baseName } from '../organize/_shared';
import { t } from '../../i18n/i18n';

/** A copy for reading at night: light text on dark pages. Text stays searchable; photos come out as negatives. */
export async function run(ctx: ToolContext) {
  const id = requireDoc(ctx);
  const { darkCopy } = await import('../../core/pages-tools');
  await ctx.openAsNew(`${baseName(ctx.docName())}-dark.pdf`, await darkCopy(ctx.controller.current(id).bytes));
  ctx.toast(t('Dark reading copy opened as a new tab. Photos in it look like negatives; the original is unchanged.'));
}
