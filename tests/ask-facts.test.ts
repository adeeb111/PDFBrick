// @vitest-environment happy-dom
// Ask's facts engine and the review's Phase 1 (PB-152 to PB-207): values tied to their labels, kept with their sign and
// currency, read in any grouping; a model's number checked against the field asked about; conflicts by field, in one
// file too; "Not right" for one line in one file version; flow memory that keeps word order; long IDs kept; rewrites that
// change a number said.
import { describe, it, expect, beforeEach } from 'vitest';
import { factsIn, moneyIn, readNumber, factCheck, conflict, numbersChanged } from '../src/agent/facts';
import { grounded, quotesHold, retrieve, type Doc } from '../src/agent/find';
import { disagree } from '../src/agent/evidence';
import { respond } from '../src/agent/chat';
import { remember, recall } from '../src/agent/agent';
import { recordMiss } from '../src/agent/memory';
import { writingOf } from '../src/ai/assistant';

beforeEach(() => localStorage.clear());
const P = (text: string, path = 'Lease.pdf') => ({ path, name: path, where: 'Page 1', page: 1, text } as never);
const LEASE = 'OFFICE LEASE. Landlord: Maple Properties Inc. Monthly rent: $1,500. Security deposit: $500. The lease terminates on June 30, 2028.';

describe('facts: each value with its label', () => {
  it('reads labels before values, in one sentence or across several', () => {
    expect(factsIn(LEASE).map(f => [f.field, f.raw])).toEqual([['monthly rent', '$1,500'], ['security deposit', '$500'], ['lease terminate', 'June 30, 2028']]);
    expect(factsIn('Amount due: CAD 750.00 by April 2, 2026. Invoice date: March 3, 2026').map(f => [f.field, f.raw])).toEqual([['amount due', 'CAD 750.00'], ['invoice date', 'March 3, 2026']]);
  });
  it('keeps sign and currency, and reads any grouping', () => {
    expect(moneyIn('Opening balance -$200.00, fee ($15.00), closing $1,234.56').map(m => [m.n, m.cur])).toEqual([[-200, '$'], [-15, '$'], [1234.56, '$']]);
    expect(moneyIn('USD 500, CAD 500, C$20, 1.234,56 EUR, 1.500 €, Tk. 2,00,000').map(m => [m.n, m.cur])).toEqual([[500, 'USD'], [500, 'CAD'], [20, 'CAD'], [1234.56, 'EUR'], [1500, 'EUR'], [200000, 'BDT']]);
    expect(['1,234.56', '1.234,56', '1 234,56', "1'234.56", '(200)', '−75', '1,23,456', '12,5'].map(readNumber)).toEqual([1234.56, 1234.56, 1234.56, 1234.56, -200, -75, 123456, 12.5]);
  });
});

describe('a model\'s numbers are checked against the field asked about (PB-152 to PB-156)', () => {
  it('the deposit is not the rent', () => {
    expect(factCheck('what is my monthly rent?', 'Your monthly rent is $500.', [LEASE])).toEqual({ ok: false, why: '$500 is the security deposit, not the monthly rent' });
    expect(factCheck('what is my monthly rent?', 'Your monthly rent is $1,500.', [LEASE]).ok).toBe(true);
    expect(grounded('Your monthly rent is $500.', [P(LEASE)], 'what is my monthly rent?')).toBe(false);
  });
  it('a lost minus sign, another currency or a made-up number fails; a year from a date passes', () => {
    expect(factCheck('what is the balance?', 'The balance is -$200.', ['The balance is $200.']).ok).toBe(false);
    expect(factCheck('how much is due?', 'USD 500 is due.', ['Amount due: CAD 500']).ok).toBe(false);
    expect(factCheck('how much is due?', '$500 is due.', ['Amount due: CAD 500']).ok).toBe(true);
    expect(factCheck('when does it end?', 'It ends in June 2028.', [LEASE]).ok).toBe(true);
    expect(factCheck('', 'It costs $520.', [LEASE]).ok).toBe(false);
    expect(factCheck('', 'Both files say so (2 files).', ['a', 'b']).ok).toBe(true);
  });
  it('quotes of any length must be in the files', () => {
    expect(quotesHold('It says "No fee".', [P('A fee of $50 applies.')])).toBe(false);
    expect(quotesHold('It says "a fee".', [P('A fee of $50 applies.')])).toBe(true);
  });
  it('a model that answers with the deposit is not shown: the file\'s own lines are', async () => {
    const docs = async () => [{ path: 'L.pdf', name: 'Lease.pdf', units: [{ where: 'Page 1', page: 1, text: LEASE }] }];
    const r = await respond('what is my monthly rent?', { docs, attached: [], model: true, ask: async () => JSON.stringify({ found: true, answer: 'Your monthly rent is $500.', cites: [1] }) } as never);
    expect(r.kind === 'answer' && [r.from, r.text.includes('$1,500')]).toEqual(['files', true]);
  });
});

describe('conflicts by field (PB-159 to PB-162)', () => {
  it('two end dates in one file disagree; the same date in two files agrees', () => {
    expect(disagree('when does the lease end?', [{ text: 'The lease ends June 30, 2028.', path: 'a' }, { text: 'Lease ends on June 30, 2029.', path: 'a' }])).toBe(true);
    expect(disagree('when does the lease end?', [{ text: 'The lease ends June 30, 2028.', path: 'a' }, { text: 'Lease ends on June 30, 2028.', path: 'b' }])).toBe(false);
  });
  it('CAD is not USD, and one shared value among others is not agreement', () => {
    expect(conflict('how much is due?', [{ text: 'Amount due: USD 500', path: 'a' }, { text: 'Amount due: CAD 500', path: 'b' }])?.values.map(v => v.raw)).toEqual(['USD 500', 'CAD 500']);
    expect(disagree('how much is due?', [{ text: 'Due $500 and $900', path: 'a' }, { text: 'Due $500 and $700', path: 'b' }])).toBe(true);
  });
  it('lines that give another field than the one asked are the closest, not verified (PB-157)', async () => {
    const docs = async () => [{ path: 'D.pdf', name: 'Deposit.pdf', units: [{ where: 'Page 1', page: 1, text: 'Office lease rent terms. Security deposit: $500.' }] }];
    const r = await respond('how much is the office lease rent?', { docs, attached: [], model: false } as never);
    expect(r.kind === 'answer' && [r.state, r.checks?.some(c => /security deposit, not what was asked/.test(c.label))]).toEqual(['closest', true]);
  });
});

describe('Phase 1 fixes', () => {
  it('a long ID in a question is kept (PB-167)', async () => {
    const id = 'sha256:9f2c1e7a0b3d4c5e6f708192a3b4c5d6e7f8091a2b3c4d5e6f7081';
    const r = await respond(`find ${id}`, { docs: async () => [{ path: 'h.txt', name: 'h.txt', units: [{ where: 'Line 1', text: `checksum ${id}` }] }], attached: [], model: false } as never);
    expect(r.kind).not.toBe('none');
  });
  it('a long file gives up to 4 passages, not 2 (PB-176)', () => {
    const long: Doc = { path: 'big.pdf', name: 'big.pdf', units: Array.from({ length: 20 }, (_, i) => ({ where: `Page ${i + 1}`, page: i + 1, text: `Clause ${i}: the tenant shall maintain the premises and pay rent on time.` })) };
    expect(retrieve([long], 'tenant maintain premises rent', 10).length).toBe(4);
  });
  it('flow memory keeps word order and "all" (PB-186 to PB-188)', () => {
    remember('rotate the pages then watermark them', [{ brick: 'rotate' }, { brick: 'watermark' }] as never);
    expect(recall('rotate the pages then watermark them')).not.toBeNull();
    expect(recall('watermark the pages then rotate them')).toBeNull();
    remember('compress all the pdfs', [{ brick: 'compress' }] as never);
    expect(recall('compress the pdfs')).toBeNull();
  });
  it('"Not right" leaves out that line, in that version of the file only (PB-191, PB-192)', async () => {
    const text = 'Monthly rent: $1,500. Rent was $1,200 in the old lease.';
    const docs = (modified: number) => async () => [{ path: 'L.pdf', name: 'Lease.pdf', modified, units: [{ where: 'Page 1', page: 1, text }] }];
    recordMiss('what is the monthly rent', 'L.pdf', 'Lease.pdf', 1, 'Rent was $1,200 in the old lease.', 1);
    const why: string[] = [];
    const r = await respond('what is the monthly rent?', { docs: docs(1), attached: [], model: false, why } as never);
    expect(r.kind === 'answer' && r.text.includes('$1,200')).toBe(false);
    expect(why.join(' ')).toMatch(/1 line you said were not right/);
    const why2: string[] = [];
    await respond('what is the monthly rent?', { docs: docs(2), attached: [], model: false, why: why2 } as never);
    expect(why2.join(' ')).not.toMatch(/not right/);
  });
  it('a rewrite that changes a number says which (PB-201, PB-202)', () => {
    expect(numbersChanged('Rent is $1,500 from June 30, 2028.', 'Le loyer est de 1 500 $ à partir du 30 juin 2028.')).toEqual({ gone: [], added: [] });
    expect(numbersChanged('Rent is $1,500.', 'Rent is $1,600.')).toEqual({ gone: ['$1,500'], added: ['$1,600'] });
  });
  it('"review the claims" is the renamed action (PB-203)', () => {
    expect(writingOf('review the claims')?.action).toBe('facts');
  });
});

it('a translation writes its numbers its own way; one that really changed is still said', () => {
  const en = 'The rent is 1,500 a month, 12.5% in 2025, 1,200.50 in all.';
  for (const x of ['Le loyer est de 1 500 par mois, 12,5 % en 2025, 1 200,50 en tout.', 'Le loyer est de 1\u202f500 par mois, 12,5\u00a0% en 2025, 1\u202f200,50 en tout.', 'Die Miete beträgt 1.500 im Monat, 12,5 % in 2025, 1.200,50 insgesamt.']) expect(numbersChanged(en, x, true)).toEqual({ gone: [], added: [] });
  expect(numbersChanged(en, 'Le loyer est de 1 600 par mois, 12,5 % en 2025, 1 200,50 en tout.', true).gone).toEqual(['1,500']);
  expect(numbersChanged('It costs 1,500.', 'It costs 1.500.').gone).toEqual(['1,500']);
});
