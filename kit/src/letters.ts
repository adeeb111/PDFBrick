// How much is in a diagram given as boxes and links, counted no further than it has to be.
import type { DrawInput } from './types';

/** The letters of its ids, names and groups, and a few for each box and link; it stops counting past `most`. */
export function lettersOf(input: DrawInput, most: number): number {
  let n = typeof input.title === 'string' ? input.title.length : 0;
  const words = (v: unknown) => (typeof v === 'string' ? v.length : 0);
  for (const b of Array.isArray(input.boxes) ? input.boxes : []) { n += 8 + words(b?.id) + words(b?.label) + words(b?.group); if (n > most) return n; }
  for (const l of Array.isArray(input.links) ? input.links : []) { n += 8 + words(l?.id) + words(l?.from) + words(l?.to) + words(l?.label); if (n > most) return n; }
  return n;
}
