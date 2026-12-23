// @vitest-environment happy-dom
// The review of 9f84666 (PB-C01 to PB-C08) and its conversation examples, each checked.
import { it, expect, beforeEach, vi } from 'vitest';
vi.mock('../src/app/state', () => ({ renderer: {}, state: { activeDoc: null, workspace: 'home', prefs: {}, search: {} }, controller: { list: () => [], current: () => ({ bytes: new Uint8Array() }), get: () => ({}) }, refresh: () => {}, onRefresh: () => {} }));
import { csvCells, learnKnowledge } from '../src/agent/knowledge';
import { masked, heard, keepThread, opened, followOn, whichOne, backTo } from '../src/agent/thread';
import { choose, shapeCommand } from '../src/agent/style';
import { usePlainWords, plain } from '../src/agent/plain';
import W from '../src/agent/plain-words.json';
const { respond } = await import('../src/agent/chat');

beforeEach(() => { localStorage.clear(); sessionStorage.clear(); usePlainWords(W as never); });
const doc = (path: string, units: [string, string][]) => ({ path, name: path.split('/').pop()!, modified: 1, units: units.map(([where, text]) => ({ where, text })) });

it('PB-C01: a quoted comma stays inside its cell', async () => {
  expect(csvCells('"Acme, Inc.",AC-1,"He said ""hi"""', ',')).toEqual(['Acme, Inc.', 'AC-1', 'He said "hi"']);
  const k = await learnKnowledge([doc('/d/v.csv', [['Line 1', 'Vendor,Account,City'], ['Line 2', '"Acme, Inc.",AC-1,Ottawa']])]);
  expect(k.facts).toEqual(expect.arrayContaining([expect.objectContaining({ s: 'Acme, Inc.', p: 'Account', o: 'AC-1' }), expect.objectContaining({ s: 'Acme, Inc.', p: 'City', o: 'Ottawa' })]));
});

it('PB-C02: numbers, emails and passwords are masked before anything is kept; keeping can be turned off', () => {
  expect(masked('my card is 4111 1111 1111 1111 and email me at a@b.com, password is hunter2')).toBe('my card is [number] and email me at [email], password is [hidden]');
  heard('my SIN is 123 456 789');
  expect(localStorage.getItem('pdfbrick.ask.thread')).not.toMatch(/123 456 789/);
  keepThread(false);
  heard('this should not be kept');
  expect(localStorage.getItem('pdfbrick.ask.thread')).not.toMatch(/should not be kept/);
});

it('PB-C04 and the review example: two things fit, so Ask asks which, and the answer settles it', () => {
  const now = Date.now();
  opened('setback', '', 'my car broke down yesterday', now - 60_000);
  opened('setback', '', 'my laptop also stopped working', now - 30_000);
  expect(followOn('it is fixed now', now)).toBe('Good news! Do you mean your laptop or your car?');
  expect(whichOne('the car', now)).toBe('Good to hear your car got sorted.');
  expect(followOn('the laptop still does not work', now)).toMatch(/your laptop/);
});

it('PB-C05: when every line is banned, no banned words are said', () => {
  shapeCommand('stop saying sorted');
  const l = choose(['All sorted.', 'Sorted!']);
  expect(l.toLowerCase()).not.toMatch(/sorted/);
});

it('PB-C06: what is past 30 days is deleted when read, not at the next save', () => {
  localStorage.setItem('pdfbrick.ask.thread', JSON.stringify({ turns: [{ at: Date.now() - 40 * 86_400_000, text: 'old secret' }, { at: Date.now(), text: 'new' }], open: [] }));
  expect(backTo('back to the nothing')).toBeNull();
  expect(localStorage.getItem('pdfbrick.ask.thread')).not.toMatch(/old secret/);
});

it('PB-C07: two tables on one sheet, a blank row between, each read with its own heading row', async () => {
  const k = await learnKnowledge([doc('/d/s.xlsx', [
    ['S · A1', 'Name'], ['S · B1', 'Phone'], ['S · A2', 'Sam Lee'], ['S · B2', '613-555-0101'],
    ['S · A4', 'Vendor'], ['S · B4', 'Account'], ['S · A5', 'Northline'], ['S · B5', 'R-12'],
  ])]);
  expect(k.facts).toEqual(expect.arrayContaining([expect.objectContaining({ s: 'Sam Lee', p: 'Phone' }), expect.objectContaining({ s: 'Northline', p: 'Account', o: 'R-12' })]));
  expect(k.facts.some(f => f.s === 'Vendor' || f.p === 'Sam Lee')).toBe(false);
});

it('punctuation as meant, without touching numbers', () => {
  expect(plain('chek the invoice??').text).toBe('check the invoice?');
  expect(plain('wow!!! ok... thanks – bye').text).toBe('wow! ok. thanks, bye');
  expect(plain('the 2026 - 2027 budget').text).toBe('the 2026 - 2027 budget');
});

it('the review example: a hello, a thanks, typos, and "the other invoice" from the question before', async () => {
  const docs = [
    doc('/d/acme.pdf', [['Page 1', 'Acme Ltd.\nINVOICE INV-77\nInvoice date: 1 December 2026\nBill to: Sam\nAmount due: CAD 300.00']]),
    doc('/d/northline.pdf', [['Page 1', 'Northline Ltd.\nINVOICE R-12\nInvoice date: 3 December 2026\nBill to: Sam\nAmount due: CAD 95.00']]),
  ];
  const why: string[] = [];
  const r = await respond('heyy, thnaks for that – can u plz chek the other invoice??', { why, docs: async () => docs, attached: [], model: false, prev: 'what is the total on the Acme invoice' } as never) as { kind: string; lead?: string };
  expect(r.lead).toMatch(/^(Hi|Hey|Hello)\b.*\b(Any time|Sure|Happy to help)/);
  expect(r.lead).not.toMatch(/annoying/);
  expect(why.join(' ')).toMatch(/Read "the other" as: .*Northline/);
});

it('natural corrections and coming back to a topic', async () => {
  const docs = [doc('/d/acme.pdf', [['Page 1', 'Acme Ltd.\nINVOICE INV-77\nInvoice date: 1 December 2026\nBill to: Sam\nAmount due: CAD 300.00']]), doc('/d/northline.pdf', [['Page 1', 'Northline Ltd.\nINVOICE R-12\nInvoice date: 3 December 2026\nBill to: Sam\nAmount due: CAD 95.00']])];
  const why: string[] = [];
  await respond('no, I meant Northline', { why, docs: async () => docs, attached: [], model: false, prev: 'how much did I pay Acme' } as never);
  expect(why.join(' ')).toMatch(/Read as a correction with one part changed: how much did I pay Northline/);
  heard('what is the rent on the lease?');
  heard('my car broke down');
  expect(backTo('anyway, back to the lease')).toBe('what is the rent on the lease?');
});
