// Scan: the page found among other things on a table, its bowed sides followed, and the paper cleaned with its colours
// kept (src/scan/edges.ts, src/scan/clean.ts).
import { describe, it, expect } from 'vitest';
import { findSheet, follow, STEPS } from '../src/scan/edges';
import { clean } from '../src/scan/clean';

type P = { x: number; y: number };
const W = 180, H = 240;
function scene(back: (x: number, y: number) => number[], page: (x: number, y: number) => number[] | null) {
  const d = new Uint8ClampedArray(W * H * 4);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const c = page(x, y) ?? back(x, y), i = (y * W + x) * 4; d[i] = c[0]; d[i + 1] = c[1]; d[i + 2] = c[2]; d[i + 3] = 255; }
  return d;
}
const inside = (q: P[], x: number, y: number) => q.every((p, i) => { const n = q[(i + 1) % 4]; return (n.x - p.x) * (y - p.y) - (n.y - p.y) * (x - p.x) >= 0; });
const near = (got: P[], want: P[], by: number) => got.forEach((p, i) => { expect(Math.hypot(p.x - want[i].x, p.y - want[i].y)).toBeLessThan(by); });

describe('finding the page', () => {
  const q = [{ x: 40, y: 38 }, { x: 142, y: 50 }, { x: 128, y: 204 }, { x: 28, y: 190 }];
  const print = (x: number, y: number) => (y % 9 < 2 && x > 55 && x < 112 && y > 65 && y < 180 ? [40, 40, 40] : [246, 246, 244]);
  it('among other papers and cloth', () => {
    /* a dark table, a beige envelope across one corner, and a speckled mat */
    const back = (x: number, y: number) => (x + y < 70 ? ((x * 7 + y * 13) % 5 < 2 ? [170, 30, 40] : [70, 60, 60]) : x > 120 && y < 70 && x - y > 70 ? [205, 185, 150] : [70, 72, 76]);
    const f = findSheet(scene(back, (x, y) => (inside(q, x, y) ? print(x, y) : null)), W, H)!;
    expect(f).not.toBeNull(); near(f.quad, q, 6);
  });
  it('white paper on a white table', () => {
    const f = findSheet(scene(() => [222, 222, 220], (x, y) => (inside(q, x, y) ? print(x, y) : null)), W, H)!;
    expect(f).not.toBeNull(); near(f.quad, q, 6);
  });
  it('a page that fills the picture is not cut down to a box printed on it', () => {
    const box = (x: number, y: number) => ((Math.abs(x - 20) < 1 || Math.abs(x - 160) < 1) && y > 24 && y < 216) || ((Math.abs(y - 24) < 1 || Math.abs(y - 216) < 1) && x > 20 && x < 160);
    expect(findSheet(scene(() => [248, 248, 247], (x, y) => (box(x, y) ? [60, 60, 60] : null)), W, H)).toBeNull();
  });
  it('an empty table has no page', () => { expect(findSheet(scene((x, y) => [120 + (x * 31 + y * 17) % 9, 118, 116], () => null), W, H)).toBeNull(); });
  it('follows a side that bows in', () => {
    const bow = (y: number) => 6 * Math.sin(Math.PI * (y - 30) / 180);
    const d = scene(() => [70, 72, 76], (x, y) => (y >= 30 && y <= 210 && x >= 30 + bow(y) && x <= 150 ? [245, 245, 244] : null));
    const s = follow(d, W, H, [{ x: 31, y: 30 }, { x: 150, y: 30 }, { x: 150, y: 210 }, { x: 31, y: 210 }]);
    expect(s.bends).not.toBeNull();
    expect(s.bends![3][STEPS / 2].x).toBeGreaterThan(3); expect(Math.abs(s.bends![1][STEPS / 2].x)).toBeLessThan(2);
  });
});

describe('the Auto look', () => {
  /* paper lit unevenly (bright on the left, in shadow on the right) with print, a red band and a dark photo */
  const w = 400, h = 560, img = { width: w, height: h, data: new Uint8ClampedArray(w * h * 4) };
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const light = 0.95 - 0.4 * x / w, c = y < 60 ? [0.85, 0.12, 0.18] : x > 240 && y > 90 && y < 200 ? [0.3, 0.2, 0.15] : y > 230 && y % 14 < 3 && x > 30 && x < 370 ? [0.2, 0.2, 0.2] : [0.98, 0.96, 0.92], i = (y * w + x) * 4;
    img.data[i] = c[0] * light * 255; img.data[i + 1] = c[1] * light * 255; img.data[i + 2] = c[2] * light * 255; img.data[i + 3] = 255;
  }
  const at = (x: number, y: number) => [...img.data.slice((y * w + x) * 4, (y * w + x) * 4 + 3)];
  clean(img);
  it('makes the paper white on the bright side and in the shadow', () => { for (const x of [15, 200, 388]) expect(Math.min(...at(x, 215))).toBeGreaterThan(244); });
  it('keeps the print dark', () => { for (const x of [60, 340]) expect(Math.max(...at(x, 14 * 25 + 1))).toBeLessThan(70); });
  it('keeps colours and photos', () => { const r = at(100, 30); expect(r[0]).toBeGreaterThan(150); expect(r[1]).toBeLessThan(80); const p = at(300, 140); expect(p[0]).toBeGreaterThan(p[2]); expect(p[0]).toBeLessThan(140); });
});
