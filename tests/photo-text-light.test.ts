// A page photographed with the light from one side: its lines are print from end to end (text/photo-text.ts).
import { describe, it, expect } from 'vitest';
import { paperShare, piecesOf, PAPER, type Grey } from '../src/text/photo-text';

/** A page of 40 lines of letter-like shapes, its paper going from `left` to `right` in shade. */
function page(left: number, right: number): Grey {
  const w = 800, h = 1000, g = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) g[y * w + x] = left + ((right - left) * x) / w;
  for (let l = 0; l < 40; l++) for (let x = 60, k = 0; x < 740; k++, x += k % 6 ? 11 : 18) for (let y = 0; y < 10; y++) for (let i = 0; i < 7; i++) if (i < 2 || y < 2 || (k % 2 && y > 7)) g[(60 + l * 22 + y) * w + x + i] = 15;
  return { g, w, h, k: 1 };
}

describe('a page of print under uneven light', () => {
  for (const [a, b] of [[140, 245], [245, 110], [200, 200]]) it(`paper from ${a} to ${b}: the likeliest piece is all of its print, upright`, () => {
    const g = page(a, b), p = piecesOf(g)[0];
    if (a !== b) expect(paperShare(g)).toBeLessThan(PAPER);
    expect(p.up).toBe(false);
    expect((p.w * p.h) / (g.w * g.h)).toBeGreaterThan(0.6);
  });
});
