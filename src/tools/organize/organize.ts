import type { ToolContext } from '../types';
import { t } from '../../i18n/i18n';
// Organize is the Home view's thumbnails: drag to reorder, Ctrl/Shift to select, then rotate or remove.
export async function run(ctx: ToolContext) {
  ctx.goto('home');
  ctx.toast(t('Drag thumbnails to reorder. Ctrl or Shift selects several; then Rotate or Remove in the toolbar.'));
}
