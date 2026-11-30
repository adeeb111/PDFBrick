import { describe, expect, it } from 'vitest';
import { calculate, LIMITS } from '../src/forms/expr';

describe('form formulas from untrusted PDFs', () => {
  it('works out a chain in order', () => {
    const r = calculate({ Total: 'Sub + Tax', Tax: 'Sub * 0.13' }, { Sub: '100' });
    expect(r.values.Total).toBe('113');
    expect(r.errors).toEqual({});
  });
  it('names a loop instead of hanging', () => {
    const r = calculate({ A: 'B + 1', B: 'A + 1' }, {});
    expect(Object.values(r.errors).join(' ')).toMatch(/loop/);
  });
  it('a field that refers to itself is a loop', () => {
    expect(calculate({ A: 'A + 1' }, {}).errors.A).toMatch(/loop/);
  });
  it('refuses a formula that is too long', () => {
    const r = calculate({ A: '1+'.repeat(LIMITS.length) + '1' }, {});
    expect(r.errors.A).toMatch(/Too long/);
  });
  it('very deep brackets are an error for that field, not a crash', () => {
    const r = calculate({ A: '('.repeat(900) + '1' + ')'.repeat(900) }, {});
    expect(r.values.A === '1' || /nested|bracket|Too/i.test(r.errors.A ?? '')).toBe(true);
  });
  it('stops after the formula limit, and a long chain does not run out of stack', () => {
    const f: Record<string, string> = {};
    for (let i = 0; i < LIMITS.formulas + 50; i++) f[`F${i}`] = i ? `F${i - 1} + 1` : '1';
    const r = calculate(f, {});
    expect(r.values[`F${LIMITS.formulas - 1}`]).toBe(String(LIMITS.formulas));
    expect(r.errors[`F${LIMITS.formulas}`]).toMatch(/more than/);
  });
});
