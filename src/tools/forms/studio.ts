import type { ToolContext } from '../types';
import { requireDoc } from '../organize/_shared';

/** Form Studio: place, change and give rules to a PDF's form fields (forms/studio.ts). */
export async function run(ctx: ToolContext) {
  requireDoc(ctx);
  const { openFormStudio } = await import('../../forms/studio');
  await openFormStudio();
}
