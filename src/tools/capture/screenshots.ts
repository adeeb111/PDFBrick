import type { ToolContext } from '../types';

/** Screenshot Studio (capture/studio.ts). */
export async function run(_ctx: ToolContext) {
  const { openScreenshotStudio } = await import('../../capture/studio');
  await openScreenshotStudio();
}
