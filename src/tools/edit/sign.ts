import type { ToolContext } from '../types';
import { requireDoc } from '../organize/_shared';

/** Sign by drawing with a finger, pen or mouse, or by typing your name; it lands on the page in view. */
export async function run(ctx: ToolContext) {
  requireDoc(ctx);
  (await import('../../app/sign')).openSign();
}
