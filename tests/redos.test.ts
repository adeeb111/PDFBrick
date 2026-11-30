import { describe, it, expect } from 'vitest';
import { Calc } from '../src/office/formula';

describe('slow patterns on hostile text', () => {
  it('a formula of thousands of quote marks is read quickly', () => {
    const f = "='" + "''".repeat(15000);
    const c = new Calc({ raw: () => f, sheets: () => ['S'] });
    const t = performance.now(); c.value('S', 0, 0); expect(performance.now() - t).toBeLessThan(500);
  });
  it('the number pattern awk uses is linear', () => {
    const re = /^\s*[-+]?(\d+(?:\.\d*)?|\.\d+)(e[-+]?\d+)?\s*$/i;
    const t = performance.now(); re.test('1'.repeat(50000) + 'x'); expect(performance.now() - t).toBeLessThan(100);
  });
});
