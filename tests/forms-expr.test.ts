import { describe, expect, it } from 'vitest';
import { calculate, LIMITS, toNum } from '../src/forms/expr';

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

describe('form formulas (0.7.1 data findings ML4 to ML7)', () => {
  it('a division by zero is an error for that field, not 0', () => {
    const r = calculate({ Out: 'A / B' }, { A: '5', B: '0' });
    expect(r.errors.Out).toMatch(/zero/);
    expect(r.values.Out).toBe('');
  });
  it('reads decimal commas and thousands marks', () => {
    expect(toNum('1.234,56')).toBe(1234.56);
    expect(toNum('1,234.56')).toBe(1234.56);
    expect(toNum('1 234,56')).toBe(1234.56);
    expect(toNum('12,5')).toBe(12.5);
    expect(toNum('1,234')).toBe(1234);
    expect(toNum('(12)')).toBe(-12);
  });
  it('MIN and MAX of nothing are 0; ROUND with negative places rounds to tens', () => {
    expect(calculate({ A: 'MIN()', B: 'MAX()', C: 'ROUND(1234, -2)' }, {}).values).toMatchObject({ A: '0', B: '0', C: '1200' });
  });
  it('every field on a loop is an error, none worked out from another\'s old value', () => {
    const r = calculate({ A: 'B + 1', B: 'A + 1', C: '2' }, { A: '5', B: '7' });
    expect(r.errors.A).toMatch(/loop/);
    expect(r.errors.B).toMatch(/loop/);
    expect(r.errors.C).toBeUndefined();
    expect(r.values.C).toBe('2');
  });
  it('an answer no number can hold is an error, never Infinity or NaN read as 0 by the next field', () => {
    const r = calculate({ T: '10 ^ 400', V: '(-8) ^ (1/3)', W: '2 ^ 70', X: 'W + 1', Z: '0 - 0.0000001' }, {});
    expect(r.errors.T).toBeTruthy(); expect(r.values.T).toBe('');
    expect(r.errors.V).toBeTruthy(); expect(r.values.V).toBe('');
    expect(r.values.W).toMatch(/^\d+$/);
    expect(Number(r.values.W)).toBe(2 ** 70);
    expect(Number(r.values.X)).toBeGreaterThan(1e21);
    expect(r.values.Z).toBe('0');
  });
});
