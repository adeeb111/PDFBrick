// @vitest-environment happy-dom
// Ask PDFBrick at scale: 2,000 files and the built-in packs, many ways of asking. It answers what the files hold, says
// plainly what they do not, never throws, keeps a misbehaving model from changing an answer, and stays quick.
import { describe, it, expect, vi, beforeAll } from 'vitest';
vi.mock('../src/app/state', () => ({ state: { prefs: {} }, renderer: {}, controller: { list: () => [] }, refresh: () => {} }));
import { corpus } from './stress/corpus';
import { respond, type Reply, type Sources } from '../src/agent/chat';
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
  it.each(['what is the capital of France?', 'who won the world cup in 2022?', "what is my wife's birthday?", 'how tall is mount everest?', 'tell me a joke', 'xqzvt plorb', 'what is the meaning of life', "what is the CEO's phone number?", 'when is the next board meeting?', 'how much is a coffee?', 'is it raining today', 'what is the stock price of Apple', 'translate hello into French', 'who is the prime minister of Canada', "'; DROP TABLE users; --", 'مرحبا كيف حالك'])('%s', async q => {
    const r = await ask(q);
    expect(['none', 'say'], `${q} → ${JSON.stringify(r).slice(0, 160)}`).toContain(r.kind);
  });
});

describe('kinds, names, amounts and sums', () => {
  it('lists, filters and adds up by code', async () => {
    const g = await ask('all invoices from Globex over $9,000');
    expect(g.kind === 'files' && g.files.length).toBeGreaterThan(0);
    if (g.kind === 'files') for (const f of g.files) expect(f.name).toMatch(/^Globex-INV/);
    const c = await ask('show me the contracts with Initech');
    if (c.kind === 'files') for (const f of c.files) expect(f.name).toMatch(/^Initech agreement/); else throw new Error(c.kind);
    const sum = await ask('how much did we pay Acme in March 2026?');
    expect(sum.kind).toBe('sum');
    if (sum.kind === 'sum') expect(sum.rows.every(x => x.name.startsWith('Acme-INV'))).toBe(true);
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

describe('a misbehaving model cannot change the answer', () => {
  const q = 'how many vacation days do we get?';
  it.each([
    ['writes garbage', async () => 'not json at all'],
    ['crashes', async () => { throw new Error('model crashed'); }],
    ['never answers', () => new Promise<string | null>(() => {})],
    ['makes up a number', async () => JSON.stringify({ found: true, answer: 'You get 35 days.', cites: [1] })],
    ['cites a passage that is not there', async () => JSON.stringify({ found: true, answer: '20 days.', cites: [7] })],
    ['quotes words the file does not have', async () => JSON.stringify({ found: true, answer: 'The handbook says "vacation is unlimited for managers".', cites: [1] })],
  ])('%s', async (_n, model) => {
    const r = await ask(q, { model: true, ask: model as Sources['ask'], wait: 50 });
    expect(r.kind).toBe('answer');
    if (r.kind === 'answer') { expect(r.from).toBe('files'); expect(r.text).toContain('20 days'); }
  });
  it('a checked model answer is used', async () => {
    const r = await ask(q, { model: true, ask: async () => JSON.stringify({ found: true, answer: 'Each employee gets 20 days a year.', cites: [1] }), wait: 50 });
    expect(r.kind === 'answer' && r.from).toBe('model');
  });
  it('a model that says it does not know does not stop the file\'s answer', async () => {
    const r = await ask(q, { model: true, ask: async () => JSON.stringify({ found: false, answer: '', cites: [] }), wait: 50 });
    expect(r.kind === 'answer' && r.text).toContain('20 days');
  });
  it('an unknown question stays unknown even when the model claims to know', async () => {
    const r = await ask('what is the capital of France?', { model: true, ask: async () => JSON.stringify({ found: true, answer: 'Paris.', cites: [1] }), wait: 50 });
    expect(r.kind).toBe('none');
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
  it('answers each question over 2,000 files in well under half a second once warm', async () => {
    await ask('warm up');
    const qs = ['how many vacation days do we get?', 'when does the office lease end?', 'what is the capital of France?', 'all invoices from Globex over $9,000', 'how much did we pay Acme in March 2026?', 'find the network upgrade report'];
    for (const q of qs) { const t0 = performance.now(); await ask(q); expect(performance.now() - t0, q).toBeLessThan(500); }
  });
});

describe('evidence', () => {
  it('a verified answer says so, with its checks', async () => {
    const r = await ask('how many vacation days do we get?');
    expect(r.kind === 'answer' && r.state).toBe('verified');
    expect(r.kind === 'answer' && r.checks?.every(c => c.ok)).toBe(true);
  });
  it('a model\'s own wording, checked, is inferred', async () => {
    const r = await ask('how many vacation days do we get?', { model: true, ask: async () => JSON.stringify({ found: true, answer: 'Staff get 20 paid vacation days each year.', cites: [1] }), wait: 50 });
    expect(r.kind === 'answer' && r.state).toBe('inferred');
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
