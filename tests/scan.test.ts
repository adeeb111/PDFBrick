// @vitest-environment happy-dom
import { describe, it, expect } from 'vitest';
import { squareToQuad } from '../src/phone/scan';

const map = (m: number[], u: number, v: number) => { const d = m[6] * u + m[7] * v + 1; return [(m[0] * u + m[1] * v + m[2]) / d, (m[3] * u + m[4] * v + m[5]) / d]; };

describe('scan straightening', () => {
  it('maps the square corners onto the four corners', () => {
    const q = [{ x: 10, y: 20 }, { x: 300, y: 5 }, { x: 320, y: 410 }, { x: 0, y: 400 }];
    const m = squareToQuad(q);
    [[0, 0], [1, 0], [1, 1], [0, 1]].forEach(([u, v], i) => {
      const [x, y] = map(m, u, v);
      expect(x).toBeCloseTo(q[i].x, 6); expect(y).toBeCloseTo(q[i].y, 6);
    });
  });
});
