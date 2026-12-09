// @vitest-environment happy-dom
// Invoices: CAD and USD are never one total, a bare "$" stays unresolved, and what an invoice bills is not what is still
// owed on it ("Balance due: CAD 0.00" is a fact: a paid invoice owes nothing).
import { it, expect, beforeEach } from 'vitest';
import { factsOf, totals } from '../src/agent/ontology';
import { respond } from '../src/agent/chat';

beforeEach(() => localStorage.clear());
const d = (n: string, t: string) => ({ path: n, name: n, units: [{ where: 'Page 1', page: 1, text: t }] });
const A = d('A.pdf', 'INVOICE INV-1. From: Acme Ltd. Invoice date: March 3, 2026. Amount due: CAD 100.00');
const B = d('B.pdf', 'INVOICE INV-2. From: Acme Ltd. Invoice date: March 5, 2026. Amount due: USD 200.00');
const C = d('C.pdf', 'INVOICE INV-3. From: Acme Ltd. Invoice date: March 6, 2026. Amount due: $50.00');
const PAID = d('P.pdf', 'INVOICE INV-4. From: Acme Ltd. Invoice date: March 7, 2026. Invoice total: CAD 125.00. Balance due: CAD 0.00');

it('CAD 100 and USD 200 are two totals, and a bare $ stays its own', () => {
  expect(totals([A, B, C].map(x => ({ d: x, f: factsOf(x) }))).byCurrency).toEqual([['CA$', 100], ['US$', 200], ['$', 50]]);
});
it('a paid invoice keeps its total and its zero balance as two facts', async () => {
  const f = factsOf(PAID);
  expect([f.total?.value, f.total?.currency, f.owed?.value, f.owed?.currency]).toEqual([125, 'CA$', 0, 'CA$']);
  const owe = await respond('how much do we owe Acme?', { docs: async () => [A, B, PAID], attached: [], model: false } as never);
  expect(owe.kind === 'sum' && [owe.owed, owe.totals]).toEqual([true, [['CA$', 100], ['US$', 200]]]);
  const billed = await respond('how much did Acme bill us?', { docs: async () => [A, PAID], attached: [], model: false } as never);
  expect(billed.kind === 'sum' && billed.totals).toEqual([['CA$', 225]]);
});
