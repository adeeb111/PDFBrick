// @vitest-environment happy-dom
// Ask: claims without numbers checked against the files, invoice lines that must add up, people and projects across
// files, several versions of one file, and questions worked out in steps (which, how many, average, biggest, unpaid).
import { describe, it, expect, beforeEach } from 'vitest';
import { claimsHold, factCheck, lineItems, linesAddUp } from '../src/agent/facts';
import { factsOf, versionKey, planOf, runPlan } from '../src/agent/ontology';
import { respond } from './ask-engine';

beforeEach(() => localStorage.clear());
const d = (n: string, t: string, modified?: number) => ({ path: n, name: n, modified, units: [{ where: 'Page 1', page: 1, text: t }] });
const src = (docs: ReturnType<typeof d>[], ask?: string) => ({ docs: async () => docs, attached: [], model: !!ask, ask: ask ? async () => ask : undefined } as never);

describe('claims without numbers', () => {
  const lease = ['Pets are not allowed in the unit. Tenants may park one car in the rear lot.'];
  it('a statement the files do not make, or the opposite of what they say, fails', () => {
    expect(claimsHold('Pets are allowed in the unit.', lease).ok).toBe(false);
    expect(claimsHold('Pets are not allowed in the unit.', lease).ok).toBe(true);
    expect(claimsHold('Smoking is permitted on the balcony and terrace.', lease).ok).toBe(false);
    expect(claimsHold('You may park one car in the rear lot.', lease).ok).toBe(true);
    expect(factCheck('can I have a cat?', 'Yes, pets are allowed in the unit.', lease).ok).toBe(false);
  });
  it("a model's answer that flips the file is not given; the file's own line is", async () => {
    const r = await respond('are pets allowed in the unit?', src([d('Lease.pdf', lease[0])], JSON.stringify({ found: true, answer: 'Yes, pets are allowed in the unit.', cites: [1] })));
    expect(JSON.stringify(r)).toContain('Pets are not allowed');
    expect(JSON.stringify(r)).not.toContain('Yes, pets are allowed');
  });
});

describe('invoice lines', () => {
  const INV = 'INVOICE INV-77. From: Acme Ltd. Invoice date: March 3, 2026. Description Qty Unit price Amount Widget A 2 $10.00 $20.00 Gadget B 3 $5.50 $16.50 Cable C 10 $1.25 $12.50 Subtotal: $49.00 HST 13%: $6.37 Total: $55.37';
  it('reads each line with its quantity, price and amount, and checks them', () => {
    expect(lineItems(INV).map(l => [l.item, l.qty, l.price, l.amount, l.ok])).toEqual([['Widget A', 2, 10, 20, true], ['Gadget B', 3, 5.5, 16.5, true], ['Cable C', 10, 1.25, 12.5, true]]);
    expect(linesAddUp(INV)).toMatchObject({ sum: 49, stated: 49, ok: true });
    expect(linesAddUp(INV.replace('$16.50', '$18.50'))?.why).toBe('Gadget B: 3 × 5.50 is 16.50, not 18.50');
    expect(linesAddUp(INV.replace('Subtotal: $49.00', 'Subtotal: $52.00'))?.why).toBe('the lines add up to 49.00, the subtotal says 52.00');
  });
  it("a total says when an invoice's lines do not add up", async () => {
    const r = await respond('how much did Acme bill us?', src([d('INV-77.pdf', INV.replace('Subtotal: $49.00', 'Subtotal: $52.00'))]));
    expect(r.kind === 'sum' && r.mismatch?.[0].why).toMatch(/add up to 49.00/);
  });
});

describe('people, projects and versions', () => {
  it('reads people and projects by their labels, and lists every file about one', async () => {
    const a = d('Timesheet.pdf', 'TIMESHEET. Employee: Sam Lee. Project: Falcon Upgrade. Hours: 38.');
    const b = d('Expense.pdf', 'EXPENSE CLAIM. Submitted by: Sam Lee. Total: $120.00');
    const c = d('Memo.pdf', 'MEMO. Prepared by: Ana Ruiz. Budget review.');
    expect(factsOf(a).parties).toEqual(expect.arrayContaining(['Sam Lee', 'Falcon Upgrade']));
    const r = await respond('everything about Sam Lee', src([a, b, c]));
    expect(r.kind === 'files' && r.files.map(f => f.name).sort()).toEqual(['Expense.pdf', 'Timesheet.pdf']);
  });
  it('several versions of one file: the newest answers', async () => {
    expect(versionKey('Lease v2 FINAL (1).pdf')).toBe(versionKey('lease-2026-03-01.pdf'));
    const r = await respond('what is the monthly rent?', src([d('Lease v1.pdf', 'Monthly rent: $1,400.', 1), d('Lease v2 FINAL.pdf', 'Monthly rent: $1,500.', 2)]));
    /* (the older one is named beside it, as older) */
    expect(r).toMatchObject({ kind: 'answer', text: expect.stringContaining('$1,500'), note: expect.stringMatching(/older version.*Lease v1/) });
    expect(r.kind === 'answer' && r.text).not.toContain('$1,400');
  });
});

describe('questions in steps', () => {
  const inv = (n: string, who: string, amt: string, extra = '') => d(n, `INVOICE ${n.replace('.pdf', '')}. From: ${who}. Invoice date: March 3, 2026. Total: ${amt}. ${extra}`);
  const docs = [inv('A1.pdf', 'Acme Ltd', 'CAD 500.00'), inv('A2.pdf', 'Acme Ltd', 'CAD 300.00', 'Balance due: CAD 300.00'), inv('G1.pdf', 'Globex Inc', 'CAD 650.00', 'Balance due: CAD 0.00'), inv('U1.pdf', 'Umbrella Corp', 'USD 900.00')];
  it('plans which company we paid the most, one total per currency', async () => {
    expect(planOf('which company did we pay the most in March 2026?', docs, new Date(2026, 5, 1))?.steps.length).toBe(5);
    /* billed: each currency ranked on its own, the one with most files first */
    const r = await respond('which vendor billed us the most?', src(docs));
    expect(r.kind === 'ranked' && r.rows.map(x => [x.label, x.value, x.currency])).toEqual([['Acme Ltd', 800, 'CA$'], ['Globex Inc', 650, 'CA$'], ['Umbrella Corp', 900, 'US$']]);
    /* paid: only what the files show as paid (Globex's zero balance); the files that do not say are named */
    const p = await respond('which vendor did we pay the most?', src(docs));
    expect(p.kind === 'ranked' && [p.rows.map(x => x.label), p.unknown?.map(c => c.name)]).toEqual([['Globex Inc'], ['A1.pdf', 'U1.pdf']]);
  });
  it('how many, the average, the biggest, and which are unpaid', async () => {
    expect(runPlan(planOf('how many invoices from Acme?', docs)!, docs)[0].value).toBe(2);
    expect(runPlan(planOf('what is the average invoice?', docs)!, docs).map(x => [x.currency, x.value])).toEqual([['CA$', 483.33], ['US$', 900]]);
    expect(runPlan(planOf('what is the biggest invoice?', docs)!, docs).map(x => x.label)).toEqual(['G1.pdf', 'U1.pdf']);
    const u = await respond('which invoices are unpaid?', src(docs));
    expect(u.kind === 'ranked' && u.rows.map(x => x.label)).toEqual(['A2.pdf']);
  });
});
