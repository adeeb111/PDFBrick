import type { ToolContext } from '../types';
// Organize is the Home view's thumbnails: drag to reorder, Ctrl/Shift to select, then rotate or remove.
export async function run(ctx: ToolContext) {
  ctx.goto('home');
  ctx.toast('Drag thumbnails to reorder. Ctrl or Shift selects several; then Rotate or Remove in the toolbar.');
}
