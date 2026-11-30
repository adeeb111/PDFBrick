import { describe, it, expect } from 'vitest';
import { cpPlan } from '../src/draw/compute-plan.js';

// a white picture with black rectangles and lines, drawn pixel by pixel
function picture(W: number, H: number, draw: (fill: (x0: number, y0: number, x1: number, y1: number) => void) => void) {
  const px = new Uint8ClampedArray(W * H * 4).fill(255);
  draw((x0, y0, x1, y1) => { for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { const i = (y * W + x) * 4; px[i] = px[i + 1] = px[i + 2] = 0; } });
  return px;
}
const frame = (f: (a: number, b: number, c: number, d: number) => void, x: number, y: number, w: number, h: number, t: number) => {
  f(x, y, x + w, y + t); f(x, y + h - t, x + w, y + h); f(x, y, x + t, y + h); f(x + w - t, y, x + w, y + h);
};

describe('Build from picture', () => {
  it('keeps lines between bold boxes apart instead of joining them round the frames', () => {
    const W = 1200, H = 800, t = 7;   /* a 7 px frame: thicker than the 3 px the plan used to take */
    const px = picture(W, H, f => {
      frame(f, 100, 100, 300, 140, t); frame(f, 800, 100, 300, 140, t); frame(f, 100, 550, 300, 140, t); frame(f, 800, 550, 300, 140, t);
      f(400, 168, 800, 172); f(400, 618, 800, 622); f(248, 240, 252, 550); f(948, 240, 952, 550);
    });
    const plan = cpPlan(px, W, H, []);
    expect(plan.boxes).toHaveLength(4);
    expect(plan.links).toHaveLength(4);
    expect(plan.lines).toHaveLength(0);
    const pairs = plan.links.map(l => [l.a, l.b].sort().join('-')).sort();
    expect(pairs).toEqual(['c0-c1', 'c0-c2', 'c1-c3', 'c2-c3']);
  });
});
