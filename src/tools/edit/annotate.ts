import type { ToolContext } from '../types';
import { t } from '../../i18n/i18n';
export async function run(ctx: ToolContext) {
  ctx.goto('draw');
  ctx.toast(t('Highlighter (H), pen (D), notes (N), stamps (S) and text (T) are in Draw. Keep editable or flatten when you are done.'));
}
