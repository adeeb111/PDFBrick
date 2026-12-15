// Inspect ▸ Across files: values that disagree between files, information one file leaves out, two values in one.
import { describe, it, expect } from 'vitest';
import { harvest, type CollectSource } from '../src/inspect/collect';
import { across } from '../src/inspect/across';

const doc = (id: string, paras: string[]): CollectSource => ({ id, name: `${id}.pdf`, paras: paras.map(text => ({ text, page: 1 })), tables: [] });

describe('Across files', () => {
  it('finds the one file that disagrees, names it, and leaves each file its own numbers and dates', () => {
    const r = across([
      doc('contract', ['Contract value: $120,000', 'Start date: 1 March 2027', 'Invoice number: 1001', 'Term: 24 months']),
      doc('proposal', ['Contract value: 120,000.00', 'Start date: 1 March 2027', 'Invoice number: 1002', 'Term: 24 months']),
      doc('slides', ['Contract value: $125,000', 'Start date: 1 April 2027', 'Invoice number: 1003']),
    ].map(harvest));
    expect(r.disagree.map(d => [d.key, d.level, d.odd])).toEqual([['contract value', 'bad', ['slides']], ['start date', 'bad', ['slides']]]);
    expect(r.missing.map(m => [m.key, m.missingIn.map(x => x.file)])).toEqual([['term', ['slides']]]);
  });

  it('two files that differ are to look at (neither can be called the odd one)', () => {
    const r = across([doc('a', ['Total: 500.00']), doc('b', ['Total: 550.00'])].map(harvest));
    expect(r.disagree).toMatchObject([{ key: 'total', level: 'look', odd: [] }]);
    expect(r.missing).toEqual([]);
  });

  it('the same number in another currency, or as a %, disagrees; one that leaves its currency out does not (tester round)', () => {
    /* "€120,000" and "$120,000" used to count as the same value */
    const cur = across([doc('contract', ['Contract value: €120,000']), doc('proposal', ['Contract value: €120,000.00']), doc('slides', ['Contract value: $120,000'])].map(harvest));
    expect(cur.disagree.map(d => [d.key, d.level, d.odd])).toEqual([['contract value', 'bad', ['slides']]]);
    const pct = across([doc('a', ['Discount: 15%']), doc('b', ['Discount: 15'])].map(harvest));
    expect(pct.disagree.map(d => d.key)).toEqual(['discount']);
    const loose = across([doc('a', ['Fee: 900.00']), doc('b', ['Fee: €900']), doc('c', ['Fee: EUR 900'])].map(harvest));
    expect(loose.disagree).toEqual([]);
    const dollars = across([doc('a', ['Fee: 900.00']), doc('b', ['Fee: $900']), doc('c', ['Fee: US$ 900'])].map(harvest));
    expect(dollars.disagree).toEqual([]);
  });

  it('a label given two values in one file is said too', () => {
    const r = across([doc('a', ['Fee: 900.00', 'Fee: 950.00'])].map(harvest));
    expect(r.within).toMatchObject([{ file: 'a', key: 'fee', values: ['900.00', '950.00'] }]);
  });
});
