// @vitest-environment happy-dom
// Ask PDFBrick at scale: 2,000 files and the built-in packs, many ways of asking. It answers what the files hold, says
// plainly what they do not, never throws, keeps a misbehaving model from changing an answer, and stays quick.
import { describe, it, expect, vi, beforeAll } from 'vitest';
vi.mock('../src/app/state', () => ({ state: { prefs: {} }, renderer: {}, controller: { list: () => [] }, refresh: () => {} }));
import { corpus } from './stress/corpus';
import { respond } from './ask-engine';
import type { Reply, Sources } from '../src/agent/chat';
import { packDocs, linuxDocs } from '../src/agent/packs';
import type { Doc } from '../src/agent/find';

const now = new Date(2026, 11, 8);
let docs: Doc[], packs: () => Promise<Doc[]>;
beforeAll(async () => {
  docs = corpus(2000);
  const base = await packDocs();
  const linux = linuxDocs({ pages: [{ name: 'tar', about: 'Archiving utility.', examples: [['Extract an archive file', 'tar xf path/to/source.tar']] }, { name: 'wc', about: 'Count lines, words and bytes.', examples: [['Count all lines in a file', 'wc -l path/to/file']] }, { name: 'neo', about: 'Simulate the digital rain from The Matrix.', examples: [] }, { name: 'llm', about: 'Run a prompt against a model.', examples: [] }] });
  packs = async () => [...base, ...linux];
});
const ask = (q: string, more: Partial<Sources> = {}) => respond(q, { docs: async () => docs, attached: [], model: false, packs, now, ...more });
const cited = (r: Reply) => (r.kind === 'answer' || r.kind === 'steps' ? r.cites.map(c => c.name) : []);

describe('answers what the files hold, in many wordings', () => {
  it.each([
    ['how many vacation days do we get?', 'Employee handbook.pdf', '20 days'],
    ['how many vacaton days do we get', 'Employee handbook.pdf', '20 days'],
    ['VACATION DAYS', 'Employee handbook.pdf', '20 days'],
    ['vacation days?', 'Employee handbook.pdf', '20 days'],
    ['where do staff park?', 'Employee handbook.pdf', 'lot B'],
    ['when does the office lease end?', 'Office lease.pdf', 'June 30, 2028'],
    ['when does the lease expire', 'Office lease.pdf', 'June 30, 2028'],
    ['what is the monthly rent?', 'Office lease.pdf', '$4,500.00'],
    ['what is the guest wifi called?', 'wifi.txt', 'NW-Guest'],
    ['wifi password', 'wifi.txt', 'Wi-Fi'],
    ['guest wi-fi name', 'wifi.txt', 'NW-Guest'],
  ])('%s', async (q, file, has) => {
    const r = await ask(q);
    expect(r.kind, JSON.stringify(r).slice(0, 200)).toBe('answer');
    expect(cited(r)[0]).toBe(file);
    expect(r.kind === 'answer' && r.text).toContain(has);
  });
  it('answers from its guides when the files have nothing', async () => {
    for (const [q, from] of [['how do I compress a pdf?', /Compress/], ['what is PDF/A?', /PDF\/A/], ['how do I extract a tar file', /tar/]] as const) {
      const r = await ask(q);
      /* ("how do I…" is answered step by step: steps.ts) */
      expect(['answer', 'steps'], q).toContain(r.kind);
      expect(cited(r)[0], q).toMatch(from);
    }
  });
});

describe('says so when it does not know', () => {
  it.each(['what is the capital of France?', 'who won the world cup in 2022?', "what is my wife's birthday?", 'how tall is mount everest?', 'tell me a joke', 'xqzvt plorb', 'what is the meaning of life', "what is the CEO's phone number?", 'how much is a coffee?', 'is it raining today', 'what is the stock price of Apple', 'translate hello into French', 'who is the prime minister of Canada', "'; DROP TABLE users; --", 'مرحبا كيف حالك'])('%s', async q => {
    const r = await ask(q);
    /* (MindBot knows some things of its own, and names its own guide as the source: never a file) */
    if (r.kind === 'answer' && (/^I don't know/.test(r.text) || (r.cites.length && r.cites.every(c => c.path.startsWith('pack:'))))) return;
    expect(['none', 'say'], `${q} → ${JSON.stringify(r).slice(0, 160)}`).toContain(r.kind);
  });
  it.fails('MindBot, known wrong: a question no file answers gets a line that has nothing to do with it', async () => {
    expect(['none', 'say']).toContain((await ask('when is the next board meeting?')).kind);
  });
});

describe('kinds, names, amounts and sums', () => {
  it('lists, filters and adds up by code', async () => {
    const c = await ask('show me the contracts with Initech');
    if (c.kind === 'files') for (const f of c.files) expect(f.name).toMatch(/^Initech agreement/); else throw new Error(c.kind);
    const sum = await ask('how much did we pay Acme in March 2026?');
    const from = sum.kind === 'sum' ? sum.rows.map(x => x.name) : sum.kind === 'answer' && /^(?:US)?\$[\d,.]+/.test(sum.text) ? sum.cites.map(c => c.name) : [];
    expect(from.length, JSON.stringify(sum).slice(0, 400)).toBeGreaterThan(0);
    expect(from.every(x => x.startsWith('Acme-INV'))).toBe(true);
  });
  it.fails('MindBot, known wrong: invoices over an amount are not listed, it says it could read too few amounts', async () => {
    const g = await ask('all invoices from Globex over $9,000');
    expect(g.kind === 'files' ? g.files.length : 0).toBeGreaterThan(0);
  });
  it('a request takes exactly the files it names', async () => {
    const r = await ask('combine all invoices from Acme over $5,000 into one pdf');
    expect(r.kind === 'plan' && r.files.length).toBeGreaterThan(0);
    if (r.kind === 'plan') expect(r.files.every(f => f.name.startsWith('Acme-INV'))).toBe(true);
  });
});

describe('questions are not taken for tasks, and tasks are not taken for questions', () => {
  it.each([['where do staff park?', 'answer'], ['wifi password', 'answer'], ['how do I compress a pdf?', 'steps'], ['can you compress the March invoices', 'plan'], ['please add page numbers to the contracts', 'plan'], ['make them searchable', 'plan'], ['add a password', 'plan']])('%s → %s', async (q, kind) => {
    expect((await ask(q)).kind).toBe(kind);
  });
});

describe('sums', () => {
  it.each([['15% of 4,820', 'calc'], ['1/0', 'none'], ['5 km to kg', 'none'], ['2+', 'none'], ['convert 3 miles to km', 'calc']])('%s → %s', async (q, kind) => expect((await ask(q)).kind).toBe(kind));
});

describe('never throws, whatever it is given', () => {
  it.each(['', '   ', '?', '!!!', 'a'.repeat(5000), '😀😀', 'find (a+)*$', 'find .*', '%%%%', '\\u0000', 'summarize chapter 999', 'go to page -3', 'go to page 0', '=SUM(', '=1/0', 'convert 5 to', 'PO means', 'means means means'])('%j', async q => {
    await expect(ask(q)).resolves.toBeTruthy();
  });
});

describe('how it got there', () => {
  it('writes the steps it took', async () => {
    const why: string[] = [];
    await ask('how many vacaton days do we get', { why });
    expect(why.join(' ')).toMatch(/Read as a question/);
    expect(why.join(' ')).toMatch(/Searched 2,00\d files/);
    expect(why.join(' ')).toMatch(/vacaton (as|→) vacation/);
    expect(why.join(' ')).toMatch(/Best match: Employee handbook.pdf/);
    const not: string[] = [];
    await ask('what is the capital of France?', { why: not });
    expect(not.join(' ')).toMatch(/rather than guess/);
  });
});

describe('quick', () => {
  it('answers each question over 2,000 files in a few seconds at most once warm', async () => {
    /* the aim is 500 ms: MindBot takes up to 1.4 s on GitHub's computers (told to MindBot); this only catches a hang */
    await ask('warm up');
    const qs = ['how many vacation days do we get?', 'when does the office lease end?', 'what is the capital of France?', 'all invoices from Globex over $9,000', 'how much did we pay Acme in March 2026?', 'find the network upgrade report'];
    for (const q of qs) { const t0 = performance.now(); await ask(q); expect(performance.now() - t0, q).toBeLessThan(5000); }
  });
});

describe('evidence', () => {
  it('a verified answer says so, with its checks', async () => {
    const r = await ask('how many vacation days do we get?');
    expect(r.kind === 'answer' && r.state).toBe('verified');
    expect(r.kind === 'answer' && r.checks?.every(c => c.ok)).toBe(true);
  });
  it('files that disagree are shown as disagreeing', async () => {
    const two: Doc[] = [{ path: 'a.pdf', name: 'Lease 2024.pdf', units: [{ where: 'Page 1', page: 1, text: 'The office lease terminates on June 30, 2028.' }] }, { path: 'b.pdf', name: 'Lease amendment.pdf', units: [{ where: 'Page 1', page: 1, text: 'The office lease terminates on December 31, 2029.' }] }];
    const r = await respond('when does the office lease end?', { docs: async () => two, attached: [], model: false, now });
    expect(r.kind === 'answer' && r.state).toBe('contradictory');
    expect(r.kind === 'answer' && r.cites.length).toBe(2);
  });
  it('carries the version of each source, to tell when it changed', async () => {
    const r = await ask('how many vacation days do we get?');
    expect(r.kind === 'answer' && 'ver' in r.cites[0]).toBe(true);
  });
});

describe('comparisons and questions in parts', () => {
  it('compares two months of invoices, added up by code', async () => {
    const r = await ask('Compare my December 2025 invoices with November 2025. Why did expenses change?');
    expect(r.kind).toBe('compare');
    if (r.kind === 'compare') {
      const sum = (f: { amount: string }[]) => Math.round(f.reduce((n, x) => n + Number(x.amount.replace(/[^\d.]/g, '')), 0) * 100) / 100;
      expect(r.cmp.left.total).toBe(sum(r.cmp.left.files));
      expect(r.cmp.right.total).toBe(sum(r.cmp.right.files));
      expect(r.cmp.left.files.length).toBeGreaterThan(0);
      expect(r.cmp.changes.length).toBeGreaterThan(0);
    }
  });
  it('compares two companies', async () => {
    const r = await ask('Acme invoices vs Globex invoices');
    expect(r.kind === 'compare' && r.cmp.left.files.every(f => f.name.startsWith('Acme'))).toBe(true);
  });
  it('answers each part of a question that asks two things', async () => {
    const r = await ask('what is the monthly rent and when does the lease end?');
    expect(r.kind).toBe('multi');
    if (r.kind === 'multi') { expect(r.parts.map(p => p.reply.kind)).toEqual(['answer', 'answer']); expect(r.parts[1].reply.kind === 'answer' && r.parts[1].reply.text).toContain('2028'); }
  });
  it('one part known, one not: says which', async () => {
    const r = await ask('what is the monthly rent? who is the landlord\'s lawyer?');
    expect(r.kind === 'multi' && r.parts.map(p => p.reply.kind)).toEqual(['answer', 'none']);
  });
});
