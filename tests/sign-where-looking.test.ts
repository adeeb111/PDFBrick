// @vitest-environment happy-dom
import { describe, it, expect } from 'vitest';
import { signAt } from '../src/app/sign';

/* a page 1400 px high, seen through a window from 150 to 750 on the screen */
const at = (top: number, height = 1400) => signAt({ top, height, from: 150, to: 750 });

describe('where a signature is put on the page', () => {
  it('in the lower part when that is in view, or when nothing is known', () => {
    expect(signAt(null)).toBe(0.78);
    expect(at(170, 500)).toBe(0.78);
    expect(at(-650)).toBe(0.78);
  });
  it('in the middle of what the person sees when they are looking at the top or the middle of the page', () => {
    expect(at(170)).toBeCloseTo((750 - 170) / 1400 / 2);
    expect(at(-200)).toBeCloseTo((350 + 950) / 1400 / 2);
  });
  it('a page scrolled out of the window gives the usual place', () => { expect(at(900)).toBe(0.78); });
});
