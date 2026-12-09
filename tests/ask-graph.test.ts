// @vitest-environment happy-dom
// How Ask connects files: a bill's story from quote to payment, the receipt that pays it, newer versions, and pinned
// answers that a changed file has put out of date.
import { it, expect, beforeEach } from 'vitest';
import { buildGraph, saveGraph, lifeLine, staleWhy } from '../src/agent/graph';
import { findNotes } from '../src/agent/notice';
import { factLine } from '../src/agent/chat';
import { factsOf } from '../src/agent/ontology';
import { pin } from '../src/agent/memory';

const NOW = new Date(2026, 11, 9, 10).getTime(), H = 3_600_000;
let n = 0;
const doc = (name: string, text: string, modified = NOW - 2 * H) => ({ path: `/g/${++n}-${name}`, name, modified, units: [{ where: 'Page 1', page: 1, text }] });

beforeEach(() => localStorage.clear());

const quote = doc('acme quote.pdf', 'Acme Ltd.\nQUOTATION\nDate: 1 October 2026\nValid until 1 November 2026\nTotal: CAD 300.00');
const bill = doc('acme invoice 77.pdf', 'Acme Ltd.\nINVOICE INV-77\nInvoice date: 15 October 2026\nBill to: Adeeb\nAmount due: CAD 300.00\nDue date: 14 December 2026');
const reminder = doc('acme reminder.pdf', 'Acme Ltd.\nPayment reminder\nDate: 20 November 2026\nInvoice INV-77 is overdue.\nAmount due: CAD 300.00');
const receipt = doc('acme receipt.pdf', 'Acme Inc.\nReceipt\nDate: 5 December 2026\nInvoice INV-77\nTotal: CAD 300.00\nPaid by Visa');

it("a bill's story: quote, bill, reminder, payment; the reminder is not a second bill", () => {
  const g = buildGraph([quote, bill, reminder, receipt], NOW);
  expect(g.life[bill.path].steps.map(s => s.stage)).toEqual(['quoted', 'billed', 'reminded', 'paid']);
  expect(g.life[reminder.path]).toBeUndefined();
  expect(g.pays).toEqual([[receipt.path, bill.path]]);
  expect(Object.values(g.companies).find(c => c.docs.includes(bill.path))!.docs).toEqual(expect.arrayContaining([receipt.path, quote.path]));
  saveGraph(g);
  expect(lifeLine(bill.path)).toBe('Paid · acme receipt.pdf');
  expect(factLine(factsOf(bill as never), bill.path)).toMatch(/Paid · acme receipt\.pdf$/);
});

it('unpaid with a reminder: the companion says so, with both files', () => {
  const due = findNotes([bill, reminder], NOW).find(x => x.rule === 'due')!;
  expect(due.text).toMatch(/due in 5 days.*no receipt.*A reminder came too \(acme reminder\.pdf\)/);
  expect(due.files.map(f => f.name)).toEqual(['acme invoice 77.pdf', 'acme reminder.pdf']);
  expect(findNotes([bill, reminder, receipt], NOW).some(x => x.rule === 'due')).toBe(false);
});

it('two equal payments that pay two different bills are not one bill paid twice', () => {
  const b1 = doc('a1.pdf', 'Beta Ltd.\nINVOICE INV-1\nInvoice date: 1 December 2026\nBill to: Adeeb\nAmount due: CAD 50.00');
  const b2 = doc('a2.pdf', 'Beta Ltd.\nINVOICE INV-2\nInvoice date: 2 December 2026\nBill to: Adeeb\nAmount due: CAD 50.00');
  const r1 = doc('r1.pdf', 'Beta Inc.\nReceipt\nDate: 3 December 2026\nInvoice INV-1\nTotal: CAD 50.00\nPaid by Visa');
  const r2 = doc('r2.pdf', 'Beta Inc.\nReceipt\nDate: 4 December 2026\nInvoice INV-2\nTotal: CAD 50.00\nPaid by Visa');
  expect(findNotes([b1, b2, r1, r2], NOW).some(x => x.rule === 'twice')).toBe(false);
  expect(findNotes([r1, doc('r1 again.pdf', 'Beta Inc.\nReceipt\nDate: 4 December 2026\nTotal: CAD 50.00\nPaid by Visa')], NOW).some(x => x.rule === 'twice')).toBe(true);
});

it('a pinned answer goes out of date when its file changes, is replaced or is gone; one you typed never does', () => {
  const lease = doc('Lease v1.pdf', 'Rent is CAD 2,000.', NOW - 30 * 24 * H);
  const p = { q: 'what is my rent', text: 'CAD 2,000', cites: [{ path: lease.path, name: lease.name, where: 'Page 1' }], at: NOW - 10 * 24 * H };
  expect(staleWhy(p, [lease], null)).toBeNull();
  expect(staleWhy(p, [{ ...lease, modified: NOW - H }], null)).toEqual({ why: 'changed', name: 'Lease v1.pdf' });
  expect(staleWhy(p, [], null)).toEqual({ why: 'gone', name: 'Lease v1.pdf' });
  const v2 = doc('Lease v2.pdf', 'Rent is CAD 2,100.');
  expect(staleWhy(p, [lease, v2], buildGraph([lease, v2], NOW))).toEqual({ why: 'replaced', name: 'Lease v1.pdf' });
  expect(staleWhy({ ...p, cites: [] }, [], null)).toBeNull();
  pin(p);
  expect(findNotes([lease, v2], NOW).find(x => x.rule === 'stale')!.text).toMatch(/pinned answer to "what is my rent" may be out of date: Lease v1\.pdf has a newer version/);
});
