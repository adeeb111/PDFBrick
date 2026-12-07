import type { ToolContext } from '../types';
import { t } from '../../i18n/i18n';
export async function run(ctx: ToolContext) {
  ctx.goto('draw');
  ctx.toast(t('Pen, highlighter, notes and stamps are in Draw.'));
}
