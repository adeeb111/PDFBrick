// @vitest-environment happy-dom
// Phone Mark and Sign: a point on the page as shown lands on the same spot in the PDF on a turned page too.
import { describe, it, expect, vi } from 'vitest';
vi.hoisted(() => { (globalThis as Record<string, unknown>).Worker ??= class { postMessage() {} addEventListener() {} removeEventListener() {} terminate() {} onmessage = null; }; });
import { toUser } from '../src/mobile/pageedit';

// a portrait page 200 wide and 300 tall whose box starts at (10, 20)
const box = { x: 10, y: 20, width: 200, height: 300 };
/* where the shown page's top-left corner and a point near it land, for each turn (Rotate is clockwise) */
const cases: [number, [number, number], { x: number; y: number }][] = [
  [0, [0, 0], { x: 10, y: 320 }],      /* top-left of the page */
  [0, [5, 7], { x: 15, y: 313 }],
  [90, [0, 0], { x: 10, y: 20 }],      /* turned right: the page's bottom-left is shown top-left */
  [90, [5, 7], { x: 17, y: 25 }],
  [180, [0, 0], { x: 210, y: 20 }],    /* upside down: bottom-right shown top-left */
  [180, [5, 7], { x: 205, y: 27 }],
  [270, [0, 0], { x: 210, y: 320 }],   /* turned left: top-right shown top-left */
  [270, [5, 7], { x: 203, y: 315 }],
];

describe('phone marks on turned pages (toUser)', () => {
  for (const [rot, [u, v], want] of cases) it(`Rotate ${rot}: shown (${u}, ${v})`, () => { expect(toUser(rot, box, u, v)).toEqual(want); });
  it('the shown page is the page turned: its far corner is the opposite corner', () => {
    /* shown size is 300 x 200 when turned by 90 or 270 */
    expect(toUser(90, box, 300, 200)).toEqual({ x: 210, y: 320 });
    expect(toUser(270, box, 300, 200)).toEqual({ x: 10, y: 20 });
  });
});
