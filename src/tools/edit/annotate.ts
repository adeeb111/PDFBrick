import type { ToolContext } from '../types';
import { t } from '../../i18n/i18n';
import { may } from '../../core/rights';
export async function run(ctx: ToolContext) {
  if (ctx.docId && !may(ctx.docId, 'edit')) { ctx.goto('home'); ctx.toast(t('Select text on the page to highlight it or add a note.')); return; }
  ctx.goto('draw');
  ctx.toast(t('Pen, highlighter, notes and stamps are in Draw.'));
}
