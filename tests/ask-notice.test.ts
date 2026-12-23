// @vitest-environment happy-dom
// What Ask notices by itself: it connects the files (a bill and its receipt, two bills from one company, two
// versions of one file), says at most one note every 4 hours, never one it said or was told was not useful.
import { it, expect, beforeEach } from 'vitest';
import { findNotes, pick, noticeNow, notUseful, mute, noticed, forgetNote, rate, ratings, resetRule } from '../src/agent/notice';

const NOW = new Date(2026, 11, 9, 10).getTime(), H = 3_600_000;
let n = 0;
const doc = (name: string, text: string, modified = NOW - 2 * H) => ({ path: `/f/${++n}-${name}`, name, modified, units: [{ where: 'Page 1', page: 1, text }] });
const bill = (co: string, date: string, amount: string, extra = '', name = `${co}-${date}.pdf`, modified?: number) =>
  doc(name, `${co} Ltd.\nINVOICE\nInvoice date: ${date}\nBill to: Sam\n${extra}Amount due: CAD ${amount}`, modified);
const receipt = (co: string, date: string, amount: string, name = `receipt-${co}-${date}.pdf`, modified?: number) =>
  doc(name, `${co} Inc.\nReceipt\nDate: ${date}\nTotal: CAD ${amount}\nPaid by Visa`, modified);
const rules = (ns: { rule: string }[]) => ns.map(x => x.rule);

beforeEach(() => localStorage.clear());

it('the same amount paid to one company twice in a few days, in two receipts', () => {
  const a = receipt('Green Grocer', '3 December 2026', '54.20'), b = receipt('Green Grocer', '4 December 2026', '54.20');
  const ns = findNotes([a, b], NOW);
  expect(rules(ns)).toContain('twice');
  expect(ns.find(x => x.rule === 'twice')!.files.map(f => f.name)).toEqual([a.name, b.name]);
});

it('a second copy of one receipt is not a second payment', () => {
  const a = receipt('Green Grocer', '3 December 2026', '54.20', 'grocer receipt.pdf'), b = receipt('Green Grocer', '3 December 2026', '54.20', 'grocer receipt (1).pdf');
  expect(rules(findNotes([a, b], NOW))).not.toContain('twice');
});

it('a bill due soon: noticed only when no receipt for it is found', () => {
  const b = bill('Sample Utility', '1 December 2026', '120.00', 'Due date: 15 December 2026\n');
  const due = findNotes([b], NOW).find(x => x.rule === 'due')!;
  expect(due.text).toMatch(/CA\$120\.00 to Sample Utility Ltd is due in 6 days.*no receipt/);
  expect(rules(findNotes([b, receipt('Sample Utility', '5 December 2026', '120.00')], NOW))).not.toContain('due');
});

it('a policy ending within 30 days', () => {
  const p = doc('Home insurance policy.pdf', 'Policy agreement between the parties. This policy expires on 28 December 2026.', NOW - 60 * 24 * H);
  expect(findNotes([p], NOW).find(x => x.rule === 'ending')!.text).toMatch(/ends in 19 days, on 28 Dec 2026/);
});

it('a new bill 10% or more above the one before from the same company', () => {
  const old = bill('Northline', '1 November 2026', '100.00', '', 'northline nov.pdf', NOW - 30 * 24 * H), now = bill('Northline', '1 December 2026', '112.00', '', 'northline dec.pdf');
  expect(findNotes([old, now], NOW).find(x => x.rule === 'rise')!.text).toMatch(/latest bill is CA\$112\.00, 12% more than the one before \(CA\$100\.00\)/);
  const small = bill('Northline', '1 December 2026', '104.00', '', 'northline dec2.pdf');
  expect(rules(findNotes([old, small], NOW))).not.toContain('rise');
});

it('a new version of a file: the newer one answers', () => {
  const v1 = doc('Lease v1.pdf', 'Lease for unit 4.', NOW - 90 * 24 * H), v2 = doc('Lease v2 FINAL.pdf', 'Lease for unit 4, amended.');
  expect(findNotes([v1, v2], NOW).find(x => x.rule === 'newer')!.text).toMatch(/Lease v2 FINAL\.pdf looks like a new version of Lease v1\.pdf/);
});

it('only what changed in the last 48 hours (dates coming up aside)', () => {
  const old = NOW - 5 * 24 * H;
  const a = receipt('Green Grocer', '3 December 2026', '54.20', undefined, old), b = receipt('Green Grocer', '4 December 2026', '54.20', undefined, old);
  expect(rules(findNotes([a, b], NOW))).not.toContain('twice');
});

it('one note at most every 4 hours, never twice, and "not useful" or a mute keeps its kind quiet', () => {
  const v1 = doc('Lease v1.pdf', 'Lease.', NOW - 90 * 24 * H), v2 = doc('Lease v2.pdf', 'Lease, amended.');
  const a = receipt('Green Grocer', '3 December 2026', '54.20'), b = receipt('Green Grocer', '4 December 2026', '54.20');
  const said: string[] = [];
  const first = noticeNow([v1, v2, a, b], x => said.push(x.rule), NOW)!;
  expect(first.rule).toBe('twice');
  expect(noticeNow([v1, v2, a, b], x => said.push(x.rule), NOW + H)).toBeNull();
  expect(noticeNow([v1, v2, a, b], x => said.push(x.rule), NOW + 5 * H)!.rule).toBe('newer');
  expect(said).toEqual(['twice', 'newer']);
  expect(noticed().map(x => x.rule)).toEqual(['twice', 'newer']);
  forgetNote(first.id);
  expect(noticed().map(x => x.rule)).toEqual(['newer']);
  expect(pick([v1, v2, a, b], NOW + 10 * H)).toBeNull();

  localStorage.clear();
  const c = doc('Plan v1.pdf', 'Plan.', NOW - 90 * 24 * H), d = doc('Plan v2.pdf', 'Plan, again.');
  notUseful('x', 'newer');
  expect(pick([c, d], NOW)?.rule).toBe('newer');
  mute('newer');
  expect(pick([c, d], NOW)).toBeNull();
  mute('newer', false);
  expect(pick([c, d], NOW)?.rule).toBe('newer');
});

it('Useful raises a kind; a "Not useful" tapped by mistake is undone, or reset in Memory', () => {
  const v1 = doc('Memo v1.pdf', 'Memo.', NOW - 90 * 24 * H), v2 = doc('Memo v2.pdf', 'Memo, again.');
  const n = pick([v1, v2], NOW)!;
  rate(n.id, 'newer', 'dull'); rate('y', 'newer', 'dull');
  expect(pick([v1, v2], NOW)).toBeNull();
  rate(n.id, 'newer', 'dull', true);
  expect(pick([v1, v2], NOW)?.id).toBe(n.id);
  expect(ratings()).toEqual([{ rule: 'newer', good: 0, dull: 1 }]);
  rate('z', 'newer', 'useful');
  expect(ratings()).toEqual([{ rule: 'newer', good: 1, dull: 1 }]);
  resetRule('newer');
  expect(ratings()).toEqual([]);
});
