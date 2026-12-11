// @vitest-environment happy-dom
// Backlog round 3, agentD: how a request becomes bricks (understand.ts, words.ts). Ways of saying no, follow-ups,
// stamp and watermark words, page and file counts in words, property values, names, kinds of file, and words that
// describe the files rather than ask for a brick.
import { describe, it, expect, beforeEach } from 'vitest';
import { understand } from '../src/agent/understand';
import { tokens } from '../src/agent/words';
import type { WorkStep } from '../src/workflow/steps';

const ids = async (text: string, ctx = {}) => (await understand(text, ctx)).steps.map(s => s.step);
const step = async (text: string, id: string, ctx = {}) => (await understand(text, ctx)).steps.find(s => s.step === id);
const last: WorkStep[] = [{ step: 'watermark', params: { text: 'DRAFT' } }, { step: 'compress', params: { level: 'medium' } }];
beforeEach(() => localStorage.clear());

describe('ways of saying no (T69-5, T72-7, T74-12, T75-17, T75-18, T76-27, T79-22, T80-15, T81-18, T82-18, T83-18, T84-2)', () => {
  it.each([
    'never compress these files', 'stop compressing these', 'avoid compressing these', 'disable compressing these', "don’t compress them",
    "can't compress them", "won't compress them", "shouldn't compress them", 'turn off compressing', 'switch off the compress step', 'take out compress',
    'get rid of compress', 'leave out compress', 'do away with compress', 'cut out compress', 'take away compress', 'omit compress', 'exclude compress',
    'eliminate compress', 'forgo compress', 'withdraw compress', 'rescind compress', 'discontinue compress', 'suppress compress', 'halt compress',
    'cease compress', 'revert compress', 'abandon compress', 'scrap compress', 'ditch compress', 'axe compress', 'kill compress', 'nix compress',
    'veto compress', 'pass on compress', 'cross out compress', 'strike out compress', 'black out compress', 'hide compress', 'block compress',
    'refuse compress', 'decline compress', 'reject compress', 'prohibit compress', 'discard compress', 'throw away compress', 'quit compress',
    'lift compress', 'expunge compress', 'mask compress', 'conceal compress', 'ignore compress', 'redact compress', 'lose compress', 'miss compress',
    'cut compress', 'prevent compress', 'forbid compress', 'ban compress', 'erase compress', 'strip compress', 'cancel compress', 'clear compress',
    'take off compress', 'leave off compress', 'wipe out compress', "didn't want compress", "doesn't need compress", "mustn't compress",
  ])('"%s" with a watermark flow before takes Compress out', async q => {
    const u = await understand(q, { last });
    expect(u.followUp).toBe(true);
    expect(u.steps.map(s => s.step)).toEqual(['watermark']);
  });

  it('a "no" reaches only to the next brick, or over "or"', async () => {
    expect(await ids("don't watermark them, compress them")).toEqual(['compress']);
    expect(await ids('never compress them, just watermark them')).toEqual(['watermark']);
    expect(await ids('never compress or watermark them', { last })).toEqual([]);
  });
});

describe('follow-ups (T74-13, T76-28, H1-3)', () => {
  it.each(['not the watermark', 'do not watermark these', 'delete the watermark'])('"%s" changes the last flow', async q => {
    const u = await understand(q, { last });
    expect(u.followUp).toBe(true);
    expect(u.steps.map(s => s.step)).toEqual(['compress']);
    expect(u.questions).not.toContain('There is no earlier flow to take that out of.');
  });

  it('"instead" with its own files starts anew; without them it changes the last flow', async () => {
    const own = await understand('combine the March invoices into one PDF instead of a spreadsheet', { last });
    expect(own.followUp).toBe(false);
    expect(own.steps.map(s => [s.step, s.params.into])).toEqual([['combine', 'pdf']]);
    const plain = await understand('a web page instead', { last });
    expect(plain.followUp).toBe(true);
    expect(plain.steps.map(s => s.step)).toEqual(['watermark', 'compress', 'combine']);
  });
});

describe('settings from the wording', () => {
  it('rotate 270 turns the pages 270 (T66-8)', async () => {
    expect((await step('rotate them 270 degrees', 'rotate'))?.params.by).toBe(270);
  });

  it('reads the title, author and subject said (T68-22, T68-23)', async () => {
    const m = await step('set the title to Final Report and author to Acme', 'metadata');
    expect(m?.params).toMatchObject({ title: 'Final Report', author: 'Acme' });
    expect(await ids('set the title to Final Report and author to Acme')).toEqual(['metadata']);
    expect((await step('set the subject to Q1', 'metadata'))?.params.subject).toBe('Q1');
  });

  it('a name ends at "into", is read from quotes, and keeps an "and" inside it (T67-6, T72-9)', async () => {
    expect((await step('combine the March invoices called Q1 pack into one PDF', 'combine'))?.params.name).toBe('Q1 pack');
    expect((await step('combine them named "Q1 pack" into one PDF', 'combine'))?.params.name).toBe('Q1 pack');
    expect((await step('combine them called Sales and Marketing', 'combine'))?.params.name).toBe('Sales and Marketing');
    expect((await step('combine them called Q1 and compress them', 'combine'))?.params.name).toBe('Q1');
  });

  it('watermark text in title case is kept (T71-11)', async () => {
    expect((await step('watermark Top Secret', 'watermark'))?.params.text).toBe('TOP SECRET');
    expect((await step('watermark them', 'watermark'))?.params.text).toBe('CONFIDENTIAL');
  });

  it.each([
    ['stamp these urgent', 'Urgent'], ['stamp these files reviewed', 'Reviewed'], ['stamp them cancelled', 'Cancelled'], ['stamp them secret', 'Secret'],
    ['stamp them endorsed', 'Endorsed'], ['stamp them executed', 'Executed'], ['stamp them initialled', 'Initialled'], ['stamp them legalized', 'Legalized'],
    ['stamp them corrected', 'Corrected'], ['stamp them franked', 'Franked'], ['stamp these as final', 'Final'], ['mark them as paid', 'Paid'],
    ['stamp them fully paid', 'Fully paid'], ['stamp them in progress', 'In progress'], ['stamp them selected', 'Selected'], ['stamp them aproved', 'Approved'],
  ])('"%s" stamps %s (T74-11, T75-16, T76-26, T78-23, T80-16, T81-19, T82-19, T83-19, T84-7)', async (q, word) => {
    expect((await step(q, 'stamp'))?.params.word).toBe(word);
  });

  it('a stamp with no word, or only a place, keeps the default word', async () => {
    expect((await step('stamp them in the top left', 'stamp'))?.params).toMatchObject({ word: 'Approved', spot: 'tl' });
  });
});

describe('pages and files counted in words (T66-5, T67-7, T85-7, T68-13)', () => {
  it.each([
    ['keep the first fifteen pages', '1-15'], ['keep the first twenty-one pages', '1-21'], ['keep pages three and five', '3,5'], ['keep page two', '2'],
    ['keep pages two and three', '2,3'], ['keep the third page', '3'], ['keep only the second page', '2'], ['keep only the final page', 'last'],
    ['keep only the closing page', 'last'], ['keep the 4th page', '4'],
  ])('"%s" keeps %s', async (q, which) => {
    expect((await step(q, 'pages'))?.params.which).toBe(which);
  });

  it('"the first fifteen files" runs on fifteen files', async () => {
    expect((await step('compress the first fifteen files', 'compress'))?.first).toBe(15);
  });

  it('"the last 3 pages" asks for the numbers instead of keeping every page', async () => {
    const u = await understand('keep the last 3 pages');
    expect(u.questions.some(q => q.startsWith('Which pages, by number?'))).toBe(true);
  });
});

describe('kinds of file (T69-9, T72-2, T74-9, T74-10, T75-15, T76-23, T76-24)', () => {
  it('"only" takes every kind said', async () => {
    expect((await step('compress only the PDFs and pictures', 'compress'))?.only).toEqual(['pdf', 'image']);
    expect(await ids('compress only the pictures and the word files')).toEqual(['topdf', 'compress']);
  });

  it.each(['rotate these pictures', 'rotate these docx files', 'rotate these doc files', 'rotate these gif files', 'rotate these xls files',
    'rotate these ppt files', 'rotate these odt files', 'rotate these htm files', 'rotate these rtf files', 'rotate these json files',
    'rotate these yaml files', 'rotate these tsv files', 'rotate the Word documents'])('"%s" makes PDFs first', async q => {
    expect(await ids(q)).toEqual(['topdf', 'rotate']);
  });

  it('a target is not a file to make a PDF of', async () => {
    expect(await ids('combine them into a word document')).toEqual(['combine']);
  });
});

describe('near-synonyms (T85-9, T68-24, T66-6, T72-8)', () => {
  it.each([
    ['resize the pdf', ['paper']], ['set the paper to letter', ['paper']], ['set the paper to legal', ['paper']], ['fit them to letter', ['paper']],
    ['append a page', ['blank']], ['append a blank page', ['blank']], ['append these PDFs', ['combine']],
  ])('"%s" is %j', async (q, want) => {
    expect(await ids(q)).toEqual(want);
  });

  it('letter paper is not a Word file', async () => {
    expect((await step('set the paper to letter', 'paper'))?.params.paper).toBe('letter');
  });
});

describe('words that describe the files, and words never corrected (T76-30, T75-19, T76-29)', () => {
  it.each([
    ['compress the searched files', ['compress']], ['rotate the compressed files', ['rotate']], ['compress the watermarked files', ['compress']],
    ['compress the files marked as draft', ['compress']], ['compress the stamped PDFs', ['compress']],
  ])('"%s" is %j', async (q, want) => {
    expect(await ids(q)).toEqual(want);
  });

  it('switch, research, clear and selected are left as said', async () => {
    expect(tokens('switch research clear selected elected').every(t => !t.fixed)).toBe(true);
    expect(await ids('switch them to dark mode')).toEqual(['dark']);
    expect(await ids('do some research and make them dark')).toEqual(['dark']);
  });
});
