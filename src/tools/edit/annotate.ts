import type { ToolContext } from '../types';
export async function run(ctx: ToolContext) {
  ctx.goto('draw');
  ctx.toast('Highlighter (H), pen (D), notes (N), stamps (S) and text (T) are in Draw. Keep editable or flatten when you are done.');
}
