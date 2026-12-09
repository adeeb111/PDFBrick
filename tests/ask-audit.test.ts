// @vitest-environment happy-dom
// The audit of December 8 (PB-A01 to PB-A10), each reproduced with the reviewer's own example and checked fixed.
import { describe, it, expect, beforeEach } from 'vitest';
import { claimsHold, factCheck, sameValue, confirms, valuesIn, lineItems, linesAddUp } from '../src/agent/facts';
import { factsOf, totals, planOf, runPlan } from '../src/agent/ontology';

beforeEach(() => localStorage.clear());
const d = (n: string, t: string) => ({ path: n, name: n, units: [{ where: 'Page 1', page: 1, text: t }] });
const inv = (n: string, who: string, amt: string, extra = '') => d(n, `INVOICE ${n.replace('.pdf', '')}. From: ${who}. Invoice date: March 3, 2026. Total: ${amt}. ${extra}`);

describe('PB-A01: currencies are ranked each on its own', () => {
  const docs = [inv('C.pdf', 'Maple Ltd', 'CAD 500.00', 'Paid in full.'), inv('U.pdf', 'Eagle Inc', 'USD 450.00', 'Paid in full.'), inv('B.pdf', 'Dhaka Ltd', 'BDT 10,000.00', 'Paid in full.')];
  it('the biggest invoice is one per currency, not BDT because 10,000 > 500', () => {
    const rows = runPlan(planOf('what is the biggest invoice?', docs)!, docs);
    expect(rows.map(r => [r.currency, r.value]).sort()).toEqual([['CA$', 500], ['US$', 450], ['৳', 10000]].sort());
  });
  it('a ranking keeps each currency together', () => {
    const more = [...docs, inv('C2.pdf', 'Birch Ltd', 'CAD 900.00', 'Paid in full.')];
    const rows = runPlan(planOf('which company did we pay the most?', more)!, more);
    expect(rows.slice(0, 2).map(r => [r.label, r.currency])).toEqual([['Birch Ltd', 'CA$'], ['Maple Ltd', 'CA$']]);
  });
});

describe('PB-A02: short statements are checked for yes and no', () => {
  it('"Pets are allowed" against "Pets are not allowed", "permitted" against "prohibited"', () => {
    expect(claimsHold('Pets are allowed.', ['Pets are not allowed.']).ok).toBe(false);
    expect(claimsHold('Smoking is permitted.', ['Smoking is prohibited.']).ok).toBe(false);
    expect(claimsHold('Pets are not allowed.', ['Pets are not allowed.']).ok).toBe(true);
    expect(claimsHold('Smoking is prohibited.', ['Smoking is prohibited.']).ok).toBe(true);
  });
});

describe('PB-A03: billed is not paid', () => {
  const docs = [inv('P3-A.pdf', 'Acme Ltd', 'CAD 5,000.00'), inv('P3-B.pdf', 'Beta Ltd', 'CAD 900.00', 'Balance due: CAD 0.00'), inv('P3-C.pdf', 'Cedar Ltd', 'CAD 2,000.00', 'Balance due: CAD 1,500.00'), d('P3-R.pdf', 'RECEIPT. From: Delta Ltd. Date: March 4, 2026. Total: CAD 300.00. Thank you for your payment.')];
  it('each file\'s payment status is what it says, unknown when it says nothing', () => {
    expect(docs.map(x => factsOf(x).status)).toEqual(['unknown', 'paid', 'partly', 'paid']);
    expect(factsOf(inv('P3-V.pdf', 'Acme Ltd', 'CAD 10.00', 'VOID')).status).toBe('cancelled');
  });
  it('who we paid the most counts what was paid, and names the invoice that does not say', () => {
    const rows = runPlan(planOf('which company did we pay the most?', docs)!, docs);
    expect(rows.map(r => [r.label, r.value])).toEqual([['Beta Ltd', 900], ['Cedar Ltd', 500], ['Delta Ltd', 300]]);
    expect(rows.unknown?.map(x => x.name)).toEqual(['P3-A.pdf']);
    expect(runPlan(planOf('which company billed us the most?', docs)!, docs)[0].label).toBe('Acme Ltd');
  });
});

describe('PB-A04: two companies\' INV-100 for CAD 500 are two invoices', () => {
  it('counted twice when the issuers differ, once when it is the same invoice again', () => {
    const a = inv('P4-a.pdf', 'Acme Ltd', 'CAD 500.00', 'Invoice # INV-100'), b = inv('P4-b.pdf', 'Globex Inc', 'CAD 500.00', 'Invoice # INV-100');
    expect(totals([a, b].map(x => ({ d: x, f: factsOf(x) }))).byCurrency).toEqual([['CA$', 1000]]);
    const again = { ...a, path: 'copy/P4-a.pdf', units: [{ ...a.units[0], text: `${a.units[0].text} (copy)` }] };
    expect(totals([a, again].map(x => ({ d: x, f: factsOf(x) }))).byCurrency).toEqual([['CA$', 500]]);
  });
});

describe('PB-A05: units and currencies are kept', () => {
  it('30 days is not 30 months; 500 kg is not $500; "USD 500" for a bare "$500" is not confirmed', () => {
    const [days] = valuesIn('30 days'), [months] = valuesIn('30 months'), [kg] = valuesIn('500 kg'), [usd] = valuesIn('USD 500'), [bare] = valuesIn('$500');
    expect(sameValue(days.v, months.v)).toBe(false);
    expect(sameValue(kg.v, bare.v)).toBe(false);
    expect(confirms(usd.v, bare.v)).toBe(false);
    expect(confirms(bare.v, usd.v)).toBe(true);
    expect(factCheck('what is the notice period?', 'The notice period is 30 months.', ['Notice period: 30 days.']).ok).toBe(false);
    expect(factCheck('how much is due?', 'USD 500 is due.', ['Amount due: $500']).ok).toBe(false);
  });
});

describe('PB-A06, A07, A10', () => {
  it('February 31 is not a date', () => {
    expect(valuesIn('Due February 31, 2026').filter(x => x.v.kind === 'date')).toEqual([]);
    expect(valuesIn('Due February 28, 2026').filter(x => x.v.kind === 'date')).toHaveLength(1);
  });
  it('two lines with the same item are two lines', () => {
    const t = 'Description Qty Unit price Amount Widget 2 $10.00 $20.00 Widget 3 $10.00 $30.00 Cable 1 $5.00 $5.00 Subtotal: $55.00';
    expect(lineItems(t).map(l => [l.item, l.qty])).toEqual([['Widget', 2], ['Widget', 3], ['Cable', 1]]);
    expect(linesAddUp(t)).toMatchObject({ ok: true, verified: 'full', sum: 55 });
  });
  it('lines with no subtotal or total to check against are partly verified, not verified', () => {
    expect(linesAddUp('Description Qty Unit price Amount Widget 2 $10.00 $20.00 Cable 1 $5.00 $5.00')).toMatchObject({ ok: true, verified: 'partial' });
  });
});
