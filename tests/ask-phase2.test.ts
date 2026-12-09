// @vitest-environment happy-dom
// Ask, phase 2: a table's cell answered by row and column, follow-up questions read with the one before, conditions kept
// with a fact, and the phase 1 checks that had no test yet (answerability, pins below files, totals by currency).
import { describe, it, expect, beforeEach } from 'vitest';
import { factsIn, tableFacts, factCheck } from '../src/agent/facts';
import { respond, followUp } from '../src/agent/chat';
import { totals } from '../src/agent/ontology';

beforeEach(() => localStorage.clear());
const doc = (name: string, text: string, modified?: number) => ({ path: name, name, modified, units: [{ where: 'Page 1', page: 1, text }] });
const PAY = 'PAY STATEMENT. Employee: Sam Lee. Pay date: March 15, 2026. Description Current YTD Gross pay $3,200.00 $64,000.00 Income tax $650.00 $13,000.00 CPP $190.00 $3,800.00 Net pay $2,360.00 $47,200.00';

describe('tables', () => {
  it('reads each cell with its row and column', () => {
    const t = tableFacts(PAY);
    const tax = t.filter(f => /income tax/.test(f.field));
    expect(tax.map(f => [f.table?.row, f.table?.col, f.raw])).toEqual([['Income tax', 'Current', '$650.00'], ['Income tax', 'YTD', '$13,000.00']]);
    expect(tableFacts('The rent is $1,500 and the deposit is $500, due on signing.')).toEqual([]);
  });
  it('answers one cell, not the whole table', async () => {
    const r = await respond('How much income tax have I paid this year?', { docs: async () => [doc('Payslip.pdf', PAY)], attached: [], model: false } as never);
    expect(r.kind).toBe('answer');
    const text = JSON.stringify(r);
    expect(text).toContain('13,000.00');
    expect(text).toContain('Read from a table');
  });
});

describe('follow-up questions', () => {
  it('builds the whole question from the one before', () => {
    expect(followUp('What is the monthly rent?', 'and the deposit?')).toBe('What is the deposit?');
    expect(followUp('How much did we pay Acme this year?', 'what about last year?')).toBe('How much did we pay Acme last year?');
    expect(followUp('Who is the landlord?', 'what about the tenant?')).toBe('Who is the tenant?');
    expect(followUp('What is the rent?', 'summarize this report')).toBeNull();
    expect(followUp('What is the rent?', 'what is the deposit?')).toBeNull();
  });
  it('answers the follow-up from the files', async () => {
    const r = await respond('and the deposit?', { prev: 'What is the monthly rent?', docs: async () => [doc('Lease.pdf', 'OFFICE LEASE. Monthly rent: $1,500. Security deposit: $500.')], attached: [], model: false } as never);
    const text = JSON.stringify(r);
    expect(text).toContain('$500');
    expect(r.kind === 'answer' && r.fixed[0]).toEqual(['and the deposit?', 'What is the deposit?']);
  });
});

describe('conditions on a fact', () => {
  it('keeps "unless" and "if" with the value', () => {
    const f = factsIn('Late fee: $50 if rent is paid after the 5th.');
    expect(f[0]?.conditions?.join(' ')).toMatch(/after the 5th/);
  });
  it('fails an answer that drops the condition', () => {
    const src = ['Late fee: $50 if rent is paid after the 5th.'];
    expect(factCheck('what is the late fee?', 'The late fee is $50.', src, 1).ok).toBe(false);
    expect(factCheck('what is the late fee?', 'The late fee is $50 if rent is paid after the 5th.', src, 1).ok).toBe(true);
  });
});

describe('answerability and totals', () => {
  it('says not found when the files have no value of the kind asked', async () => {
    const r = await respond('how much is the parking fee?', { docs: async () => [doc('Lease.pdf', 'OFFICE LEASE. Parking is available in the rear lot for tenants.')], attached: [], model: false } as never);
    expect(r.kind).not.toBe('answer');
  });
  it('keeps currencies apart and counts a repeated invoice once', () => {
    const d = (t: string) => ({ path: t, name: t, units: [{ where: 'Page 1', text: t }] });
    /* (the same issuer and day: a repeated number from another company would be another invoice) */
    const f = (id: string, currency: string, value: number) => ({ ids: [id], total: { currency, value }, parties: ['Acme Ltd'], dates: [1] });
    const t = totals([
      { d: d('INV-1 a'), f: f('INV-1', 'USD', 100.1) }, { d: d('INV-1 copy'), f: f('INV-1', 'USD', 100.1) }, { d: d('INV-2'), f: f('INV-2', 'USD', 0.2) }, { d: d('INV-3'), f: f('INV-3', 'CAD', 50) },
    ] as never);
    expect(t.byCurrency).toEqual([['USD', 100.3], ['CAD', 50]]);
    expect(t.twice.map(x => x.name)).toEqual(['INV-1 copy']);
  });
});
