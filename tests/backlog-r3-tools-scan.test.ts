import { describe, it, expect, vi } from 'vitest';
import { readingOrder, small } from '../src/scan/detect';

describe('Scan Studio detection', () => {
  it('splits items in reading order, whatever order they are found in (T95-1)', () => {
    const A = { n: 'A', x0: 20, y0: 0 }, B = { n: 'B', x0: 10, y0: 5 }, C = { n: 'C', x0: 0, y0: 9 };
    for (const input of [[A, B, C], [B, C, A], [C, A, B], [C, B, A]]) expect(readingOrder(input, 8).map(x => x.n)).toEqual(['B', 'A', 'C']);
  });
  it('a very wide picture is scaled back each way on its own (T95-2)', () => {
    vi.stubGlobal('OffscreenCanvas', class { width: number; height: number; constructor(w: number, h: number) { this.width = w; this.height = h; } getContext() { return { drawImage() { /* nothing to draw */ }, getImageData: (_x: number, _y: number, w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) }) }; } });
    const s = small({ width: 12000, height: 200 } as unknown as OffscreenCanvas);
    expect([s.w, s.h]).toEqual([360, 8]);
    expect(s.kx).toBeCloseTo(12000 / 360, 6);
    expect(s.ky).toBe(25);
    vi.unstubAllGlobals();
  });
});
