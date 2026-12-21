import type { ToolContext } from '../types';
import { t } from '../../i18n/i18n';
export async function run(ctx: ToolContext) {
  /* (no window: highlights words, the Terminal's highlight) */
  if (ctx.unattended) { await (await import('./highlight')).highlightWords(ctx); return; }
  ctx.goto('draw');
  ctx.toast(t('Pen, highlighter, notes and stamps are in Draw.'));
}
