// A question about the file on screen while your folders are indexed: the index's files come as their saved facts,
// without words, and an open tab is not one of them. It is handed over with its words all the same.
import { it, expect, vi, beforeAll } from 'vitest';
import './fake-idb';
import type { Sources } from '../src/agent/chat';
import type { Remote } from '../src/mindbot/bridge';
const kept = new Map<string, string>();
vi.stubGlobal('localStorage', { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v), removeItem: (k: string) => void kept.delete(k) });
vi.mock('../src/app/state', () => ({ state: {}, renderer: {}, refresh: () => {}, controller: {} }));
vi.mock('../src/app/dom', () => ({ esc: (s: string) => s, toast: () => {} }));
vi.mock('../src/app/native', () => ({ isTauri: () => true, readPaths: async () => [] }));

const PAGE = 'Example Company Invoice 1001\nDate: 2026-01-15 Customer: Sample Person\nItem Qty Price Amount\nPaper 4 12.50 50.00\nInk 2 38.25 76.50\nFolders 10 1.20 12.00\nTotal 138.50';
const tab = (id: string, name: string, text: string, front = false) => ({ path: `open:${id}`, name, modified: 2, units: [{ where: 'Page 1', page: 1, text }], ...(front ? { front: true } : {}) });
const here = { name: 'bill.pdf', rev: '1', pages: 1, current: 1, text: async () => PAGE, outline: async () => [] };
const tabs = [tab('1', 'bill.pdf', PAGE, true), tab('2', 'letter.docx', 'Dear Sam, the garden is ready.')];
let lazy: unknown[] = [];

beforeAll(async () => {
  const S = await import('../src/search/store');
  const files: [string, string][] = [['other-bill.txt', 'Invoice INV-7\nFrom: Globex\nDate: 2026-03-01\nTotal: $250.00\nBalance due: $250.00'], ...Array.from({ length: 30 }, (_, i): [string, string] => [`note-${i}.txt`, `Ideas about the garden, number ${i}.`])];
  for (const [name, text] of files) await S.save({ path: `C:\\Docs\\${name}`, name, folder: 'C:\\Docs', modified: 1, size: text.length, units: [{ where: 'Page 1', page: 1, text }] });
  await S.flushWords();
  lazy = [...(await S.listed()).values()].map(l => ({ path: l.path, name: l.name, modified: l.modified, units: [], lazy: true }));
}, 30_000);

const Q = 'What is the total of this invoice?';
const sources = (open: unknown[]) => ({ docs: async () => [...open, ...lazy], attached: [], model: false, here }) as unknown as Sources;

it('open tabs are handed over with the saved facts of the indexed files', async () => {
  const { remoteFrom } = await import('../src/mindbot/remote');
  const got = await remoteFrom(sources(tabs)).facts();
  expect(got.filter(d => d.path.startsWith('open:')).map(d => [d.name, d.units.length])).toEqual([['bill.pdf', 1], ['letter.docx', 1]]);
  expect(got).toHaveLength(lazy.length + 2);
  expect(got.filter(d => !d.path.startsWith('open:')).every(d => !d.units.length)).toBe(true);
});

it.each([['with other tabs open', tabs], ['open alone', []]])('the total of the invoice on screen is its own, %s', async (_, open) => {
  const [{ createEngine }, { remoteFrom, askFrom }] = await Promise.all([import('../src/mindbot/engine'), import('../src/mindbot/remote')]);
  const m = new Map<string, string>();
  const store = { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k), keys: (p: string) => [...m.keys()].filter(k => k.startsWith(p)) };
  const src = sources(open), engine = createEngine(remoteFrom(src, { text: Q }) as Remote, { store } as never);
  const { reply } = await engine.respond(askFrom(Q, src), src as never);
  const said = JSON.stringify(reply);
  expect(said).toContain('138.5');
  expect(said).not.toContain('250');
}, 40_000);

it('only a question about the file on screen alone is kept to it', async () => {
  const { aboutFront, remoteFrom } = await import('../src/mindbot/remote');
  expect([Q, 'who is the customer of the open file?', 'when is this bill due?'].map(aboutFront)).toEqual([true, true, true]);
  expect(['what is the total of my invoices?', 'is this invoice higher than the others?', 'compare this invoice with INV-7', 'which invoices are unpaid?', 'how much did I spend this month?'].map(aboutFront)).toEqual([false, false, false, false, false]);
  expect(await remoteFrom(sources(tabs), { text: 'what is the total of my invoices?' }).facts()).toHaveLength(lazy.length + 2);
});

it('a question about the file on screen is answered from it alone, however it is named', async () => {
  const [{ createEngine }, { remoteFrom, askFrom }] = await Promise.all([import('../src/mindbot/engine'), import('../src/mindbot/remote')]);
  const text = 'Residential lease\nThe monthly rent is $1,450.00, due on the first day of each month.\nThe tenant pays a security deposit of $900.00 before moving in.\nThe lease begins on 1 May 2026 and ends on 30 April 2027.';
  const other = { path: 'C:\\Docs\\notes.md', name: 'notes.md', modified: 1, units: [{ where: 'Page 1', page: 1, text: 'Lease v1: Monthly rent: $1,700. Deposit: $500.\nThe lease ends on June 30, 2027.' }] };
  for (const [q, right] of [['what is the monthly rent in this file?', '1,450'], ['how much is the deposit on this page?', '900'], ['when does this lease end?', '30 April 2027'], ['how much is the deposit in lease.pdf?', '900']]) {
    const src = { docs: async () => [tab('1', 'lease.pdf', text, true), other], attached: [], model: false, here: { ...here, name: 'lease.pdf', text: async () => text } } as unknown as Sources;
    const { reply } = await createEngine(remoteFrom(src, { text: q }) as Remote).respond(askFrom(q, src), src as never);
    const said = JSON.stringify(reply);
    expect(said, q).toContain(right);
    expect(said, q).not.toMatch(/notes\.md|1,700|\$500|June/);
  }
}, 40_000);
