// @vitest-environment happy-dom
// "Explain…", "how does … work": the answer one step at a time, every step in the source's own words.
import { it, expect, vi } from 'vitest';
vi.mock('../src/app/state', () => ({ renderer: {}, state: { activeDoc: null, workspace: 'home', prefs: {}, search: {} }, controller: { list: () => [], current: () => ({ bytes: new Uint8Array() }), get: () => ({}) }, refresh: () => {}, onRefresh: () => {} }));
import { wantsSteps, asksNext, stepsOf, withoutLead } from '../src/agent/steps';
import { packDocs } from '../src/agent/packs';
import { appKnows } from '../src/agent/app-knows';
const { respond } = await import('../src/agent/chat');

it('knows a request to explain from a question for a number', () => {
  for (const q of ['explain the expense policy', 'how does the VPN setup work', 'walk me through the onboarding', 'how to compress a PDF', 'can you explain it step by step']) expect(wantsSteps(q), q).toBe(true);
  for (const q of ['how much did I pay Northline', 'how many invoices are unpaid', 'how are you', 'what is the rent', 'how long is the lease']) expect(wantsSteps(q), q).toBe(false);
  expect(asksNext('next')).toBe(true);
  expect(asksNext('go on')).toBe(true);
  expect(asksNext('next invoice from Acme')).toBe(false);
});

it('a list is its steps; prose is its sentences, short ones joined; nothing added or dropped', () => {
  expect(stepsOf('Setup:\n1. Install the client.\n2. Sign in with your work email.\n3. Pick the Ottawa server.')).toEqual(['Install the client.', 'Sign in with your work email.', 'Pick the Ottawa server.']);
  const prose = 'Submit the receipt within 30 days of the purchase date. Your manager approves it in the portal. Finance pays it on the next payroll. Done.';
  const s = stepsOf(prose)!;
  expect(s).toEqual(['Submit the receipt within 30 days of the purchase date.', 'Your manager approves it in the portal.', 'Finance pays it on the next payroll. Done.']);
  expect(s.join(' ')).toBe(prose);
  expect(stepsOf('The rent is CAD 2,000.')).toBeNull();
  expect(stepsOf(Array.from({ length: 12 }, (_, i) => `This is the full sentence number ${i + 1} here.`).join(' '))!.length).toBe(8);
});

it('in a conversation: an explain question about a file comes back as steps from it', async () => {
  const doc = { path: '/d/expenses.txt', name: 'Expense policy.txt', modified: 1, units: [{ where: 'Line 1', text: 'How to claim an expense. Submit the receipt within 30 days of the purchase date. Your manager approves the claim in the portal. Finance pays approved claims on the next payroll.' }] };
  const r = await respond('explain how to claim an expense', { docs: async () => [doc], attached: [], model: false, packs: packDocs, app: appKnows } as never) as { kind: string; steps?: string[]; shown?: number; cites?: { name: string }[] };
  expect(r.kind).toBe('steps');
  expect(r.shown).toBe(1);
  expect(r.steps!.length).toBeGreaterThanOrEqual(2);
  expect(r.steps!.join(' ')).toMatch(/manager approves/);
  expect(r.cites![0].name).toBe('Expense policy.txt');
});

it("PDFBrick's own how-to comes back as its Learn card's steps, not the sections around them", async () => {
  expect(withoutLead('explain how to merge PDFs')).toBe('how to merge PDFs');
  for (const q of ['how do I merge pdfs?', 'explain how to merge pdfs']) {
    const r = await respond(q, { docs: async () => [], attached: [], model: false, packs: packDocs, app: appKnows } as never) as { kind: string; steps?: string[] };
    expect(r.kind, q).toBe('steps');
    expect(r.steps!.join(' '), q).toMatch(/Copy pages/);
    expect(r.steps!.join(' '), q).not.toMatch(/src\/tools|Workflow Studio/);
  }
});
