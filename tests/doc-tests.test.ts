// Document unit tests: conditions read, values found and compared, the tests kept inside the PDF and read back.
import { describe, it, expect } from 'vitest';
import { PDFDocument } from 'pdf-lib';
import { condition, valid, compare, valueIn, readingTests, readTests, writeTests } from '../src/inspect/doc-tests';
import type { CheckPage } from '../src/inspect/consistency';

const page = (paras: [string, boolean?][], tables: string[][][] = []): CheckPage => ({ paras: paras.map(([text, heading]) => ({ text, heading: !!heading })), tables });

describe('Document unit tests', () => {
  it('reads conditions and knows a well-formed test', () => {
    expect(condition('Total <= 10,000')).toEqual({ label: 'Total', op: '<=', want: '10,000' });
    expect(condition('Due date ≥ 2027-01-01')).toEqual({ label: 'Due date', op: '>=', want: '2027-01-01' });
    expect(condition('nothing to compare')).toBeNull();
    expect([valid({ k: 'totals' }), valid({ k: 'totals', v: 'x' }), valid({ k: 'pages', v: '3' }), valid({ k: 'pages', v: 'three' }), valid({ k: 'value', v: 'Total < 5' }), valid({ k: 'nope' })]).toEqual([true, false, true, false, true, false]);
  });

  it('compares amounts as numbers, dates as dates, the rest as text', () => {
    expect(compare('$9,950.00', '<=', '10,000')).toBe(true);
    expect(compare('(1,200.00)', '<', '0')).toBe(true);
    expect(compare('1.234,50 €', '>', '1000')).toBe(true);
    expect(compare('2027-03-01', '>=', '2027-01-01')).toBe(true);
    expect(compare('Approved', '=', 'approved')).toBe(true);
  });

  it('finds a value in a sentence or a table row, and runs the reading tests', () => {
    const pages = [page([['Quote for Acme'], ['Terms and conditions', true], ['Valid until: 2027-01-31']], [[['Subtotal', '9,000.00'], ['Total', '', '10,350.00']]])];
    expect(valueIn(pages, 'total')).toBe('10,350.00');
    expect(valueIn(pages, 'Valid until')).toBe('2027-01-31');
    const tests = [{ k: 'section', v: 'terms and conditions' }, { k: 'section', v: 'Warranty' }, { k: 'value', v: 'Total <= 10,000' }, { k: 'value', v: 'Discount < 5%' }, { k: 'totals' }];
    const said = (k: string, v: Record<string, string | number>) => `${k} ${JSON.stringify(v)}`;
    const r = readingTests(tests, { result: { findings: [], passed: { totals: 1, dates: 0, refs: 0 } }, pages }, said);
    expect(tests.map(x => r.get(x)!.ok)).toEqual([true, false, false, false, true]);
    expect(r.get(tests[2])!.why).toContain('10,350.00');
    expect(r.get(tests[3])!.why).toContain('value-missing');
  });

  it('keeps the tests inside the PDF, and nothing else in it changes', async () => {
    const pdf = await PDFDocument.create(); pdf.addPage([200, 200]);
    const bytes = await pdf.save();
    expect(await readTests(bytes)).toEqual({ tests: [], overrides: [] });
    const want = { tests: [{ k: 'totals' }, { k: 'value', v: 'Total ≤ 1 000 €' }], overrides: [{ at: '2027-01-01T00:00:00Z', failed: ['Totals add up'], how: 'print' }] };
    const out = await writeTests(want, 'x').run(bytes);
    expect(await readTests(out)).toEqual(want);
    expect((await PDFDocument.load(out)).getPageCount()).toBe(1);
    expect(await readTests(await writeTests({ tests: [], overrides: [] }, 'x').run(out))).toEqual({ tests: [], overrides: [] });
  });
});
