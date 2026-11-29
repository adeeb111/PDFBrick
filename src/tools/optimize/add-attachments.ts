import type { ToolContext } from '../types';
import { requireDoc } from '../organize/_shared';

/** Files carried inside the PDF, such as the spreadsheet behind a report. Extract attachments takes them out. */
export async function run(ctx: ToolContext) {
  const id = requireDoc(ctx);
  const files = await ctx.pickFiles('*', true);
  if (!files.length) return;
  const { attach } = await import('../../core/pages-more');
  await ctx.controller.apply(id, { kind: 'attach', label: `Attached ${files.length} file${files.length === 1 ? '' : 's'}`, run: b => attach(b, files) });
  ctx.toast(`Attached ${files.map(f => f.name).join(', ')}. Undo takes ${files.length === 1 ? 'it' : 'them'} out.`);
}
