import { ask } from '../../app/form';
import { reverse } from '../../core/ops';
import type { ToolContext } from '../types';
import { requireDoc, applyPages } from './_shared';
import { t } from '../../i18n/i18n';

export async function run(ctx: ToolContext) {
  const docId = requireDoc(ctx), n = ctx.controller.current(docId).pageCount;
  if (n < 2) { ctx.toast(t('This file has one page, so there is no order to reverse.')); return; }
  if (!await ask(t('Put all {n} pages in the opposite order (page {n} first)? Ctrl+Z undoes it.', { n }))) return;
  await applyPages(ctx, docId, reverse(ctx.controller.current(docId).pageCount));
}
