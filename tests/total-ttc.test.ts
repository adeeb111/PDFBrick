import { describe, it, expect } from 'vitest';
import { TOTAL } from '../src/inspect/consistency';

describe('French invoice totals', () => {
  it('Total TTC, Total HT and Montant TTC are total rows; Montant alone or a longer word is not', () => {
    for (const s of ['Total TTC', 'total ht', 'Montant TTC', 'Total TTC :', 'Total']) expect(TOTAL.test(s), s).toBe(true);
    for (const s of ['Montant', 'Montant TTCX', 'Totalement']) expect(TOTAL.test(s), s).toBe(false);
  });
});
