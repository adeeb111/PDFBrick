import { describe, it, expect } from 'vitest';
import { brickBounds } from '../src/draw/bricks';
import type { Clip } from '../src/draw/features';

const clip = (page: Partial<Clip['page']>): Clip => ({ kind: 'pdfbrick-drawing', page: { boxes: [], texts: [], notes: [], ink: [], tables: [], pics: [], frames: [], covers: [], ...page } as Clip['page'] });

describe('brickBounds', () => {
  it('measures a freehand drawing with hundreds of thousands of points without overflowing the stack', () => {
    const pts: number[][] = [];
    for (let i = 0; i < 300_000; i++) pts.push([10 + (i % 500), 20 + (i % 300)]);
    const b = brickBounds(clip({ ink: [{ id: 'k', pts } as never] }));
    expect(b).toEqual({ x: 10, y: 20, w: 499, h: 299 });
  });
  it('an empty brick has no size', () => {
    expect(brickBounds(clip({}))).toEqual({ x: 0, y: 0, w: 0, h: 0 });
  });
  it('text with very many lines still measures', () => {
    const text = Array.from({ length: 200_000 }, (_, i) => (i === 5 ? 'abcd' : 'a')).join('\n');
    const b = brickBounds(clip({ texts: [{ id: 't', x: 0, y: 12, text, size: 10 } as never] }));
    expect(b.w).toBeCloseTo(24);
  });
});
