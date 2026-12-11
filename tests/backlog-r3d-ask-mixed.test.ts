// @vitest-environment happy-dom
// Round-3 decisions: a question with something to do after it gets the answer and the flow offered beside it (T77-23).
import { describe, it, expect } from 'vitest';
import { respond, mixedAsk } from '../src/agent/chat';
import type { Doc } from '../src/agent/find';

const doc = (path: string, text: string): Doc => ({ path, name: path.split('/').pop()!, units: [{ where: 'Page 1', page: 1, text }] });
const DOCS = [
  doc('C:/q/acme-1.pdf', 'Acme Supplies Ltd. Invoice INV-11. Date: March 4, 2026. Total: $100.00'),
  doc('C:/q/acme-2.pdf', 'Acme Supplies Ltd. Invoice INV-12. Date: March 20, 2026. Total: $600.00'),
  doc('C:/q/other.pdf', 'Northwind Traders. Invoice INV-90. Date: March 9, 2026. Total: $750.00'),
];

describe('a question and a request in one message (T77-23)', () => {
  it('is split into the question and what to do', () => {
    expect(mixedAsk('what is the total for Acme invoices, make them smaller')).toEqual({ q: 'what is the total for Acme invoices?', act: 'make them smaller' });
    expect(mixedAsk('what is the total for Acme invoices and then compress them')).toEqual({ q: 'what is the total for Acme invoices?', act: 'compress them' });
    expect(mixedAsk('what is the total for Acme invoices?')).toBeNull();
    expect(mixedAsk('combine the Acme invoices, then compress them')).toBeNull();
  });
  it('the question is answered and the flow is offered, for the same files', async () => {
    const r = await respond('what is the total for Acme invoices, make them smaller', { docs: async () => DOCS, attached: [], model: false, now: new Date(2026, 11, 8) });
    expect(r.kind).toBe('multi');
    if (r.kind !== 'multi') return;
    expect(r.parts[0].reply.kind).toBe('sum');
    const plan = r.parts[1].reply;
    expect(plan.kind).toBe('plan');
    expect(plan.kind === 'plan' && plan.files.map(f => f.name).sort()).toEqual(['acme-1.pdf', 'acme-2.pdf']);
  });
});
