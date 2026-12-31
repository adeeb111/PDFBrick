// @vitest-environment happy-dom
// Ask PDFBrick: answers only from your files (with file and page), misspelled words still found, numbers checked
// against the passages, "not found" said plainly, and requests to do something turned into a flow on the right files.
import { describe, it, expect, beforeEach } from 'vitest';
import { retrieve, quoteAnswer, answer, grounded, intent, filesAbout, subjectOf, terms, enough, type Doc } from '../src/agent/find';
import { respond } from './ask-engine';

const DOCS: Doc[] = [
  { path: 'C:/inv/Acme-INV-2231.pdf', name: 'Acme-INV-2231.pdf', units: [{ where: 'Page 1', page: 1, text: 'Acme Supplies Ltd. Invoice INV-2231. Date: March 4, 2026. Bill to: Northwind. Total due: $3,100.00. Payment terms: net 30.' }] },
  { path: 'C:/inv/Acme-INV-2264.pdf', name: 'Acme-INV-2264.pdf', units: [{ where: 'Page 1', page: 1, text: 'Acme Supplies Ltd. Invoice INV-2264. Date: March 21, 2026. Total due: $1,720.00.' }] },
  { path: 'C:/inv/Globex-INV-88.pdf', name: 'Globex-INV-88.pdf', units: [{ where: 'Page 1', page: 1, text: 'Globex Corporation. Invoice 88. Date: April 2, 2026. Total due: $950.00.' }] },
  { path: 'C:/hr/handbook.docx', name: 'handbook.docx', units: [{ where: 'Paragraph 12', text: 'Vacation: each employee gets 20 days of paid vacation a year. Unused days carry over up to 5 days.' }] },
];
const docs = async () => structuredClone(DOCS);
beforeEach(() => localStorage.clear());

describe('finding passages', () => {
  it('ranks the passage that holds the question words first, with its file and page', () => {
    const ps = retrieve(DOCS, 'How many vacation days do employees get?');
    expect(ps[0].name).toBe('handbook.docx');
    expect(ps[0].where).toBe('Paragraph 12');
    expect(enough(ps)).toBe(true);
  });

  it('matches misspelled words to words the files contain', () => {
    const ps = retrieve(DOCS, 'how many vacaton days');
    expect(ps.fixed).toContainEqual(['vacaton', 'vacation']);
    expect(ps[0].name).toBe('handbook.docx');
  });

  it('finds nothing to answer from when the files do not hold it', () => {
    expect(enough(retrieve(DOCS, 'When does our office lease end?'))).toBe(false);
  });

  it('keeps the meaning words and drops the asking ones', () => {
    expect(terms('What did we pay Acme in March?')).toEqual(['pay', 'acme', 'march']);
    expect(terms('Invoices invoicing')).toEqual(['invoic', 'invoic']);
  });
});

describe('answers', () => {
  it('without a model, answers with the lines of the file, cited', () => {
    const a = quoteAnswer('vacation days', retrieve(DOCS, 'vacation days'));
    expect(a.found).toBe(true);
    expect(a.text).toContain('20 days of paid vacation');
    expect(a.cites[0].where).toBe('Paragraph 12');
  });

  it('every number in a model answer must be in a cited passage', () => {
    const ps = retrieve(DOCS, 'Acme March total');
    expect(grounded('$3,100 and $1,720', ps)).toBe(true);
    expect(grounded('$4,999', ps)).toBe(false);
  });

  it('a model answer that is not in the files is replaced by the files\' own lines', async () => {
    const ps = retrieve(DOCS, 'how much vacation');
    const a = await answer('how much vacation', ps, async () => JSON.stringify({ found: true, answer: 'You get 30 days.', cites: [1] }));
    expect(a.from).toBe('files');
    expect(a.text).toContain('20 days');
    expect(a.note).toBeTruthy();
  });

  it('a checked model answer is kept with its citations', async () => {
    const ps = retrieve(DOCS, 'how much vacation');
    const a = await answer('how much vacation', ps, async () => JSON.stringify({ found: true, answer: '20 days a year.', cites: [1] }));
    expect(a.from).toBe('model');
    expect(a.cites[0].name).toBe('handbook.docx');
  });

  it('a quoted line that is not in the file is not believed', async () => {
    const ps = retrieve(DOCS, 'how much vacation');
    const bad = await answer('how much vacation', ps, async () => JSON.stringify({ found: true, answer: 'The handbook says "vacation is unlimited for everyone".', cites: [1] }));
    expect(bad.from).toBe('files');
    const good = await answer('how much vacation', ps, async () => JSON.stringify({ found: true, answer: 'The handbook says "each employee gets 20 days of paid vacation".', cites: [1] }));
    expect(good.from).toBe('model');
  });

  it('a citation to a passage that is not there is not believed', async () => {
    const ps = retrieve(DOCS, 'how much vacation');
    const a = await answer('how much vacation', ps, async () => JSON.stringify({ found: true, answer: '20 days.', cites: [9] }));
    expect(a.from).toBe('files');
  });
});

describe('what a message is', () => {
  it.each([
    ['What did we pay Acme in March?', false, 'ask'],
    ['when does the lease end', false, 'ask'],
    ['find the Acme invoices', false, 'find'],
    ['combine the March invoices into one sheet', true, 'act'],
    ['make them searchable', true, 'act'],
    ['hi', false, 'hello'],
    ['what can you do', false, 'help'],
  ] as const)('%s → %s', (text, steps, want) => expect(intent(text, steps)).toBe(want));

  it('names the files a request is about', () => {
    expect(subjectOf('put all March invoices in one sheet', new Set(['sheet']))).toBe('march invoic');
    expect(filesAbout(DOCS, 'march invoic').map(d => d.name)).toEqual(['Acme-INV-2231.pdf', 'Acme-INV-2264.pdf']);
  });
});

describe('the chat', () => {
  it('answers a question from the index, cited', async () => {
    const r = await respond('How many vacation days do we get?', { docs, attached: [], model: false });
    expect(r.kind).toBe('answer');
    if (r.kind === 'answer') { expect(r.cites[0].name).toBe('handbook.docx'); expect(r.from).toBe('files'); }
  });

  it('says plainly what it could not find', async () => {
    const r = await respond('When does our office lease end?', { docs, attached: [], model: false });
    expect(r).toMatchObject({ kind: 'none', text: expect.stringMatching(/^I (couldn't|didn't) find/) });
  });

  it('says when no folders are indexed', async () => {
    const r = await respond('what did we pay acme', { docs: async () => [], attached: [], model: false });
    expect(r).toMatchObject({ kind: 'none', text: 'No folders are indexed yet. Add the folders with your files, then ask again.' });
  });

  it('turns a request into a flow on the files it names', async () => {
    const r = await respond('combine the March invoices into a spreadsheet', { docs, attached: [], model: false });
    expect(r.kind).toBe('plan');
    if (r.kind === 'plan') { expect(r.steps.map(s => s.step)).toContain('combine'); expect(r.files.map(f => f.name)).toEqual(['Acme-INV-2231.pdf', 'Acme-INV-2264.pdf']); }
  });

  it('asks which files when the request names none', async () => {
    const r = await respond('make them searchable', { docs, attached: [], model: false });
    expect(r.kind).toBe('plan');
    if (r.kind === 'plan') { expect(r.files).toEqual([]); expect(r.questions[0]).toMatch(/Which files/); }
  });

  it('uses attached files for a request', async () => {
    const r = await respond('make these searchable', { docs, attached: [{ name: 'a.png', bytes: new Uint8Array(8) }], kinds: { image: 1 }, model: false });
    expect(r.kind === 'plan' && r.attached).toBe(true);
  });

  it('finds files by what is in them', async () => {
    const r = await respond('find the Globex invoice', { docs, attached: [], model: false });
    expect(r.kind === 'files' && r.files[0].name).toBe('Globex-INV-88.pdf');
  });
});

describe('misspelled doing words', () => {
  it('do not stop the files being found', async () => {
    const r = await respond('combine the March invoices into one spredsheet', { docs, attached: [], model: false });
    expect(r.kind === 'plan' && r.files.length).toBe(2);
  });
});
