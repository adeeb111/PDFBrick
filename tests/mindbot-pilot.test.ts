// The MindBot pilot on PDFBrick's one index: MindBot's reads of your files come from the index on disk (only the files
// the word list says fit a question have their words read), it is told how many files there are, and it asks the page
// for tools with its own words.
import { it, expect, vi } from 'vitest';
import './fake-idb';
import { FACTS_V } from '../src/mindbot/facts';
vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => {}, removeItem: () => {} });
vi.mock('../src/app/state', () => ({ state: {}, renderer: {}, refresh: () => {}, controller: {} }));
vi.mock('../src/app/dom', () => ({ esc: (s: string) => s, toast: () => {} }));
vi.mock('../src/app/native', () => ({ isTauri: () => true, readPaths: async () => [] }));

const entry = (name: string, text: string) => ({ path: `C:\\Docs\\${name}`, name, folder: 'C:\\Docs', modified: 1, size: text.length, units: [{ where: 'Page 1', page: 1, text }] });
const files = [
  entry('lease.md', 'The monthly rent is $1,450, due on the first day of each month.'),
  entry('hr.md', 'Employees get 20 days of paid vacation each year.'),
  ...Array.from({ length: 30 }, (_, i) => entry(`note-${i}.txt`, `Ideas about the garden, number ${i}.`)),
];

it('MindBot gets the files a question is about from the index on disk, with only their words read', async () => {
  const S = await import('../src/search/store');
  for (const f of files) await S.save(f);
  await S.flushWords();
  /* the files as Ask has them: no words in memory */
  const lazy = [...(await S.listed()).values()].map(l => ({ path: l.path, name: l.name, modified: l.modified, units: [], lazy: true }));
  const F = await import('../src/search/folders');
  const read = vi.spyOn(F, 'filesWords');
  const { around, remoteFrom } = await import('../src/mindbot/remote');
  const got = await around(lazy, 'what is the monthly rent?');
  expect(got[0].name).toBe('lease.md');
  expect(got[0].units[0].text).toContain('$1,450');
  /* (the 30 notes were never read for it) */
  expect(read.mock.calls.flatMap(c => c[0]).some(p => p.includes('note-'))).toBe(false);
  const remote = remoteFrom({ docs: async () => lazy, attached: [], model: false, tools: () => [{ id: 'compress', label: 'Compress', about: 'smaller files' }] } as never);
  expect(await remote.size()).toBe(32);
  expect((await remote.tools('make it smaller')).map(t => t.id)).toEqual(['compress']);
});

it('a question about every file gets the newest files, up to a budget of words', async () => {
  const lazy = files.map((f, i) => ({ path: f.path, name: f.name, modified: i, units: [], lazy: true }));
  const { newestWords } = await import('../src/agent/ask-docs');
  const some = (await newestWords(lazy, undefined, 200)).filter(d => !d.lazy);
  expect(some.length).toBeGreaterThan(0);
  expect(some.length).toBeLessThan(files.length);
  /* (the newest are the ones read; the files keep their order) */
  expect(some.map(d => d.name)).toContain('note-29.txt');
  expect(some.map(d => d.name)).not.toContain('lease.md');
});

it('a question about every file gets each file as its saved facts, and only the files the answer uses with words (MB-15)', async () => {
  const S = await import('../src/search/store');
  await S.save(entry('invoice-7.txt', 'Invoice INV-7\nFrom: Globex\nDate: 2026-03-01\nTotal: $250.00\nBalance due: $250.00'));
  await S.flushWords();
  const lazy = [...(await S.listed()).values()].map(l => ({ path: l.path, name: l.name, modified: l.modified, units: [], lazy: true }));
  const { remoteFrom } = await import('../src/mindbot/remote');
  const remote = remoteFrom({ docs: async () => lazy, attached: [], model: false } as never);
  const facts = await remote.facts();
  expect(facts).toHaveLength(lazy.length);
  expect(facts.every(d => d.units.length === 0)).toBe(true);
  const inv = facts.find(d => d.name === 'invoice-7.txt') as unknown as { facts: unknown; chars: number };
  expect(inv.facts).toBeTruthy();
  expect(inv.chars).toBeGreaterThan(40);
  /* (saved beside the file, so the next question does not make them again) */
  expect([...(await S.listed()).values()].every(l => l.sum?.mb?.v === FACTS_V)).toBe(true);
  const got = await remote.docs(['C:\\Docs\\invoice-7.txt', 'C:\\Elsewhere\\secret.txt']);
  expect(got.map(d => d.name)).toEqual(['invoice-7.txt']);
  expect(got[0].units[0].text).toContain('Globex');
});
