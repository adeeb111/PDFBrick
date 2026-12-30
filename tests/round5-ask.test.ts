// @vitest-environment happy-dom
// Ask, fifth round: every word of a request is used by a step, is small talk, or is named; a word that limits or turns
// the request round and was not used leaves no Run. With it: which open files, merge order, corrections, permissions of
// a protected file, a typed password, totals over every open file, counts in a workbook, and PDFBrick's own tools.
import { describe, expect, it, vi } from 'vitest';
vi.mock('../src/app/state', () => ({ renderer: {}, state: { activeDoc: null, workspace: 'home', atStart: false, prefs: { aiMode: 'offline', aiModel: '' }, search: { query: '', hits: [] } }, controller: { list: () => [], current: () => ({ id: 'r', bytes: new Uint8Array(5), pageCount: 1 }), get: () => ({}), setLowMemory: () => {} }, refresh: () => {}, openers: {}, saveIn: async () => null, notes: new Map(), savePrefs: () => {}, onRefresh: () => {}, updateState: {} }));
import { understand } from '../src/agent/understand';
import { coverSecret, permissionsSaid, secretSaid, unreadIn } from '../src/agent/coverage';
import { correct, CALLED_OFF, NOT_CHANGED, turnsDown } from '../src/agent/corrections';
import { openFor, planBefore, openCite, type OpenFile } from '../src/agent/plan-files';
import { readyPlan } from '../src/agent/chat-ui';
import { ownTools } from '../src/agent/own-tools';
import { allTabDocs, type Tab } from '../src/agent/open-tabs';
import { remoteFrom } from '../src/mindbot/remote';
import { askBooks, readBook } from '../src/agent/book-ask';
import { STEPS, type WorkStep } from '../src/workflow/steps';
import type { Msg, Reply } from '../src/agent/chat';
import type { Doc } from '../src/agent/find';

type Plan = Extract<Reply, { kind: 'plan' }>;
const SHOWN = ['by', 'which', 'text', 'word', 'into', 'print', 'copy', 'edit', 'pos', 'start', 'title', 'author', 'level', 'name', 'paper', 'where', 'all'];
/** The steps in short: each with the settings that are not its own defaults. */
const short = (steps: WorkStep[]) => steps.map(s => {
  const d: Record<string, unknown> = { by: 90, which: 'all', level: 'medium', print: true, copy: true, edit: true, into: 'pdf', name: 'Combined', pos: 'bc', start: 1, text: 'CONFIDENTIAL', word: 'Approved', title: '{name}', author: '', where: 'end', all: false, paper: 'a4' };
  const p = SHOWN.filter(k => k in s.params && s.params[k] !== d[k]).map(k => `${k}=${String(s.params[k])}`);
  return s.step + (p.length ? `(${p.join(' ')})` : '') + (s.only ? `[${s.only.join()}]` : '');
}).join(' + ') || '-';
const read = async (q: string, last?: WorkStep[]) => {
  const u = await understand(q, { kinds: { pdf: 2 }, last }), left = unreadIn(u.rest, q);
  return { ...u, short: short(u.steps), left, run: u.steps.length > 0 && !left.guess && !u.somePages };
};

/** What each request comes to: the steps it runs, or NO with what is not run. */
const RUNS: [string, string][] = [
  ['make it smaller', 'compress'], ['make it smalelr', 'compress'], ['compress a lot', 'compress(level=high)'], ['make it as small as possible', 'compress(level=high)'],
  ['compress it, but not too much', 'compress(level=low)'], ['make it smaller without losing quality', 'compress(level=low)'], ['compress as little as possible, keep quality', 'compress(level=low)'],
  ['compress it but keep the original', 'compress'], ['clean it before i send it', 'secure'], ['compress it to 500 KB', 'compress'], ['compress it so it is not over 5 MB', 'compress'],
  ['rotate left', 'rotate(by=270)'], ['rotate -90', 'rotate(by=270)'], ['flip upside down', 'rotate(by=180)'], ['rotate the landscape pages', 'rotate(which=landscape)'],
  ['rotate right and add page numbers bottom left', 'rotate + numbers(pos=bl)'], ['rotate left and add page numbers at the top right', 'rotate(by=270) + numbers(pos=tr)'],
  ['add page numbers at the bottom left and rotate right', 'numbers(pos=bl) + rotate'], ['watermark DRAFT and add page numbers at the top right', 'watermark(text=DRAFT) + numbers(pos=tr)'],
  ['add page numbers starting at 5', 'numbers(start=5)'], ['dont forget to add page numbers', 'numbers'], ["merge these and don't forget the page numbers", 'combine + numbers'],
  ['do not merge these, just number them', 'numbers'], ['instead of compressing, rotate it', 'rotate'], ['compress it, not rotate', 'compress'], ['compress it, no need for a password', 'compress'],
  ['password protect it, without compressing', 'protect'], ['compress? no, number the pages', 'numbers'],
  ['put DRAFT on it', 'watermark(text=DRAFT)'], ['make it smaller and put DRAFT on it', 'compress + watermark(text=DRAFT)'], ['put the word draft on every page', 'watermark(text=DRAFT)'], ['write DRAFT on it', 'watermark(text=DRAFT)'],
  ['watermark it with my name Ada Example', 'watermark(text=ADA EXAMPLE)'], ['watermark it Draft copy', 'watermark(text=DRAFT COPY)'], ['watermark it with "Not for sale" at 20 percent', 'watermark(text=NOT FOR SALE)'],
  ['put a watermark saying take out page 3', 'watermark(text=TAKE OUT PAGE 3)'], ['stamp approved bottom left', 'stamp'], ['stamp them aproved', 'stamp'], ['compress this invoice', 'compress'], ['stamp PAID on every page', 'stamp(word=Paid all=true)'],
  ['set the author to Ada', 'metadata(title= author=Ada)'], ['change the title to Budget', 'metadata(title=Budget)'],
  ['protect it', 'protect'], ['protect it so nobody can print', 'protect(print=false)'], ['protect it so nobody can copy or print', 'protect(print=false copy=false)'], ['protect it, allow printing but no copying', 'protect(copy=false)'],
  ['allow printing but no copying', 'protect(copy=false)'], ['lock it against editing', 'protect(edit=false)'], ['no printing allowed, protect it', 'protect(print=false)'],
  ['protect it with password secret9', 'protect'], ['password protect it with hello world', 'protect'], ['encrypt with password abc and compress', 'compress + protect'],
  ['keep pages 1 to 3 and delete the rest', 'pages(which=1-3)'], ['only pages 2 and 4 please', 'pages(which=2,4)'], ['keep the first three pages', 'pages(which=1-3)'], ['keep the last page', 'pages(which=last)'],
  ['merge the first page of each', 'pages(which=1) + combine'], ['compress then merge', 'compress + combine'], ['merge these and name it Minutes 2026', 'combine(name=Minutes 2026)'],
  ['compress the file after rotating it', 'rotate + compress'], ['turn it into word', 'combine(into=word)'], ['make a web page of it', 'combine(into=web)'], ['convert these to pdf', 'topdf'], ['remove the comments but keep the links', 'nocomments'],
];
const STOPS = ['compress all except the first', 'rotate all pages except the first', 'rotate every page except the last', 'rotate all pages apart from the first', 'number all pages except the first', 'add page numbers but not on the cover',
  'number the pages, skip the first one', 'watermark all pages except the first DRAFT', 'watermark every page but the last with DRAFT', 'merge these and take out page 3', 'merge these, page 3 out', 'merge them newest first', 'rotate by 45 degrees',
  'rotate twice', 'extract pages 2-4 into separate files', 'extract page 2 as an image', 'convert page 2 to jpg', 'convert to grayscale', 'merge and split', 'one file per page', 'compress and delete the original', 'add page numbers like 1/5',
  'compress the biggest file, not the others', 'merge these in reverse order', 'make it a4 landscape', 'stamp it Paid with the date 3 June 2026', 'number the pages from page 2', 'rotate page 2 and compress it'];
/* nothing to run: a plan of the opposite was once made of these */
const NONE = ['take the watermark off', 'remove the watermark', 'take off the stamp', 'no password please', 'unprotect it', 'decrypt', 'unmerge', 'unrotate', 'page 3 can go', 'page 3 should go', 'page 3 out', 'get rid of page 3', 'dont keep page 3',
  'take out page 3', 'keep everything except page 2', 'two pages on one sheet', 'split it', 'sign it', 'please do not rotate it', "don't do anything", 'rename it to Budget 2026'];

/* what people add that changes nothing about the step: it runs */
const ADDED: [string, string][] = [
  ...['add a password so only i can open it', 'add a password so nobody else can open it', 'protect it so nobody else can read it'].map(q => [q, 'protect'] as [string, string]),
  ['lock it so it cant be changed', 'protect(edit=false)'],
  ...['compress it but keep it readable', 'make it smaller but not blurry', 'just compress it, nothing else', 'compress it and leave the rest as is'].map(q => [q, 'compress'] as [string, string]),
  ['clean the hidden data out of this file', 'secure'], ['add page numbers at the bottom only', 'numbers'], ['merge these pdfs, keep the bookmarks', 'combine'], ['merge these in order', 'combine'],
];
it.each([['Turn contract.pdf into Word', 'pdf-to-word'], ['Convert this PDF to Word', 'pdf-to-word'], ['can you convert it to an excel file please', 'pdf-to-excel'], ['save this as powerpoint', 'pdf-to-ppt'], ['make it word', undefined], ['convert these into one word document', undefined], ['convert it to word and compress it', undefined], ['convert page 2 to word', undefined], ['make a summary in word', undefined], ['change the title to Word', undefined], ['save this without the comments as word', undefined], ['convert the word file to excel', undefined], ['convert everything except beta to word', undefined]])('the tool for: %s', async (q, id) => { const { ownTools } = await import('../src/agent/own-tools'); expect(ownTools(q as string)[0]?.[0]).toBe(id); });
it('a file named after the watermark is no part of it', async () => { const { wordsOf } = await import('../src/agent/understand'); expect(['DRAFT to letter.pdf', 'DRAFT on the my-lease.docx', 'Not for sale to Ada', 'Sample for v2.0'].map(wordsOf)).toEqual(['DRAFT', 'DRAFT', 'Not for sale to Ada', 'Sample for v2.0']); });
const STILL_STOPS = ['merge these in date order', 'merge these in the order i opened them', 'compress only beta', 'compress it, only beta', 'take page 2 out of this and compress it', 'leave beta out of these and merge them', 'protect it so only my boss can print it', 'merge these, keep the second one apart', 'add page numbers, only the odd pages'];
describe('every word of a request is used, small talk or named', () => {
  it.each(ADDED)('%s', async (q, want) => { const r = await read(q); expect([r.short, r.run, r.left.words]).toEqual([want, true, []]); });
  it.each(STILL_STOPS)('%s: no Run', async q => { expect((await read(q)).run).toBe(false); });
  it.each(RUNS)('%s', async (q, want) => { const r = await read(q); expect([r.short, r.run, r.left.guess]).toEqual([want, true, false]); });
  it.each(STOPS)('no Run: %s', async q => { expect((await read(q)).run).toBe(false); });
  it.each(NONE)('no step: %s', async q => { expect((await read(q)).short).toBe('-'); });
  it('names what was not understood', async () => {
    expect((await read('rotate all pages except the first')).left.words).toEqual(['except', 'first']);
    const nice = await read('compress it for the auditor'); expect(nice.run).toBe(true); expect(nice.left.words).toEqual(['auditor']);
    expect((await read('compress it and call it Budget 2026')).questions.join()).toContain('Budget 2026');
    expect((await read('please could you make this file smaller, thanks')).left.words).toEqual([]);
  });
});

describe('a typed password is not kept', () => {
  it('is covered in the chat, and in no step, name or line', async () => {
    for (const q of ['protect it with password secret9', 'protect it. password is secret9', 'set password secret9', 'password: secret9', 'lock it with secret9', 'encrypt it with the password "secret9" and compress it']) {
      expect(coverSecret(q), q).not.toContain('secret9');
      for (const x of [q, coverSecret(q)]) { const u = await understand(x); expect(JSON.stringify(u), x).not.toContain('secret9'); expect(u.steps.some(s => s.step === 'protect'), x).toBe(true); expect(u.questions.join(), x).toContain('not kept'); }
    }
  });
  it('is not seen where there is none', () => {
    for (const q of ['add a password and compress it', 'password protect it', 'protect it with a password', 'what is the wifi password for the office?', 'remove the password', 'set a password on it', 'merge these and add a password']) expect(secretSaid(q), q).toBeNull();
  });
});

describe('what a protected file allows', () => {
  it('is read from the words', () => {
    expect(permissionsSaid('protect it so nobody can print')).toMatchObject({ print: false });
    expect(permissionsSaid("don't let anyone copy or change it")).toMatchObject({ copy: false, edit: false });
    expect(permissionsSaid('only allow printing')).toMatchObject({ print: true, copy: false, edit: false });
    expect(permissionsSaid('protect it')).toBeNull();
  });
  it('is named by the step, and a limit is not lifted by the password to open', async () => {
    const step = STEPS.find(s => s.id === 'protect')!, src = await import('node:fs').then(f => f.readFileSync('src/workflow/steps.ts', 'utf8'));
    expect(step.summary({ print: false, copy: false, edit: true })).toMatch(/no printing, no copying/);
    expect(step.summary({ print: true, copy: true })).toBe('Password protect');
    const { sessionPasswords } = await import('../src/workflow/steps'), calls: unknown[][] = [];
    sessionPasswords.set('F1', 'open-me');
    const e = { setDocumentEncryption: (...a: unknown[]) => { calls.push(a); return { toPromise: async () => true }; }, saveAsCopy: () => ({ toPromise: async () => new ArrayBuffer(2) }),
      isOwnerUnlocked: () => ({ toPromise: async () => calls.at(-1)![2] === 'open-me' }) };
    /* (the copy it saved, two bytes long, opens with its password only: the step reads it back) */
    const c = { flowId: 'F1', name: 'a.pdf', log: () => {}, renderer: { withDoc: async (b: Uint8Array, f: (e: unknown, d: unknown) => unknown, pw?: string) => { if (b.length === 2 && pw !== 'open-me') throw new Error('locked'); return f(e, { pages: [{}] }); } } };
    await step.run!(new Uint8Array(1), { print: false, copy: true }, c as never);
    await step.run!(new Uint8Array(1), { print: true, copy: true, edit: true }, c as never);
    sessionPasswords.delete('F1');
    expect(calls[0][1]).toBe('open-me'); expect(calls[0][2]).not.toBe('open-me'); expect(String(calls[0][2]).length).toBeGreaterThan(30);
    expect(calls[1][2]).toBe('open-me'); expect(Number(calls[0][3]) & 4).toBe(0); expect(src).not.toContain('pw: p.pw');
  });
  it('setting the author leaves the title as it is', () => {
    const m = STEPS.find(s => s.id === 'metadata')!;
    expect(m.summary({ title: '', author: 'Ada', subject: '' })).toBe('Author “Ada”');
  });
});

const A = { id: '1', name: 'alpha.pdf' }, B = { id: '2', name: 'beta.pdf' }, G = { id: '3', name: 'gamma.pdf' }, L = { id: '4', name: 'lease 2026.pdf' }, OPEN: OpenFile[] = [A, B, G];
const plan = async (q: string, open = OPEN, front: string | null = '1', files: Plan['files'] = []) => {
  const u = await understand(q), p: Plan = { kind: 'plan', name: '', asked: q, steps: u.steps, labels: [], files, attached: false, questions: [...u.questions], notes: [], fixed: [] };
  await readyPlan(p, q, { open, front, last: null, attached: false });
  return { p, names: p.files.map(f => f.name.replace('.pdf', '')).join(' '), run: p.steps.length > 0 && p.files.length > 0 && !p.blocked };
};
describe('which files, and in what order', () => {
  it.each([
    ['compress all except beta.pdf', 'alpha gamma'], ['merge everything except beta.pdf', 'alpha gamma'], ['merge all but beta', 'alpha gamma'], ['merge alpha and beta but not gamma', 'alpha beta'],
    ['compress everything except alpha and beta', 'gamma'], ['compress all the files without beta', 'alpha gamma'], ['compress beta', 'beta'], ['compress it', 'alpha'], ['compress the file after rotating it', 'alpha'], ['compress all', 'alpha beta gamma'], ['merge these', 'alpha beta gamma'],
    ['merge beta and alpha', 'beta alpha'], ['merge beta and alpha in that order', 'beta alpha'], ['merge alpha and beta, beta first', 'beta alpha'], ['merge alpha, beta and gamma, alpha last', 'beta gamma alpha'],
    ['merge alpha after beta', 'beta alpha'], ['append beta to alpha', 'alpha beta'], ['merge gamma, alpha and beta into one pdf', 'gamma alpha beta'], ['merge alpha and beta with beta in front', 'beta alpha'],
  ])('%s', async (q, want) => {
    const r = await plan(q); expect([r.names, r.run]).toEqual([want, true]);
    if (/beta and alpha|first|last|after beta|append|gamma, alpha|front/.test(q)) expect(r.p.steps.find(s => s.step === 'combine')!.params.order).toBe('as-is');
  });
  it('a file it does not know, or the first of them, is not guessed', async () => {
    for (const q of ['compress all except the first', 'compress everything except delta', 'merge all but the last one', 'swap alpha and beta then merge', 'merge these, newest first']) expect((await plan(q)).run, q).toBe(false);
    expect((await plan('compress all except the first')).p.questions[0]).toMatch(/^Not understood: .*except, first/);
  });
  it('files merged by name are shown in that order', async () => { expect((await plan('merge these', [G, B, A])).names).toBe('alpha beta gamma'); });
  it('a word of one file\'s name is that file', async () => {
    expect((await plan('compress the lease', [A, L])).names).toBe('lease 2026');
    expect(openFor('compress the lease', [L, { id: '9', name: 'lease old.pdf' }], '4').map(f => f.name)).toEqual(['lease 2026.pdf']);
  });
  it('files found in the folders: their words are used, the one left out is not taken', async () => {
    const f = (name: string) => ({ path: `C:/x/${name}`, name, where: 'File name' });
    expect((await plan('compress the March invoices', [], null, [f('March invoice 1.pdf')])).run).toBe(true);
    const r = await plan('compress the invoices except beta.pdf', [], null, [f('invoice.pdf'), f('beta.pdf')]);
    expect([r.names, r.run]).toEqual(['invoice', true]);
  });
});

describe('a correction changes the plan before, or calls it off', () => {
  const steps = async (...qs: string[]) => { let last: WorkStep[] = []; for (const q of qs) { const c = last.length ? await correct(q, last, [A, L]) : null; if (c && 'say' in c) return c.say; last = c ? c.steps : (await understand(q, { last })).steps; } return short(last); };
  it.each([
    [['compress it and add page numbers', 'no, without the page numbers'], 'compress'], [['keep pages 1-2', 'no, pages 2-3'], 'pages(which=2-3)'], [['watermark it DRAFT', 'change it to FINAL'], 'watermark(text=FINAL)'],
    [['compress it', 'not that, rotate it'], 'rotate'], [['rotate it left', 'no, right'], 'rotate'], [['compress it and rotate it', 'no, to the left', 'actually 180'], 'compress + rotate(by=180)'],
    [['compress it and rotate it', 'only rotate it'], 'rotate'], [['compress it', 'the lease instead'], 'compress'], [['compress it', 'no, the lease'], 'compress'], [['compress it', 'instead rotate it'], 'rotate'],
    [['compress it', 'no'], CALLED_OFF], [['compress it', 'not that'], CALLED_OFF], [['compress it', 'undo that'], CALLED_OFF], [['compress it', 'stop'], CALLED_OFF], [['merge these', 'no, bigger'], NOT_CHANGED],
    [['number the pages', 'no, at the top right'], 'numbers(pos=tr)'], [['protect it', 'allow printing but no copying'], 'protect(copy=false)'],
  ] as [string[], string][])('%j', async (qs, want) => { expect(await steps(...qs)).toBe(want); });
  it('is only for what turns the plan down', async () => {
    const last = (await understand('compress it')).steps;
    for (const q of ['what is the total?', 'no, what is the total?', 'and add page numbers', 'merge these']) expect(await correct(q, last, [A]), q).toBeNull();
    expect(['no', 'not that, rotate it', 'the lease instead', 'actually 180'].every(turnsDown)).toBe(true);
    expect(['what is the total?', 'now rotate it', 'number the pages'].some(turnsDown)).toBe(false);
  });
  it('a plan called off is not gone on from, and the files stay with the changed one', async () => {
    const was: Plan = { kind: 'plan', name: '', asked: '', steps: (await understand('keep pages 1-2')).steps, labels: [], files: [openCite(B)], attached: false, questions: [], notes: [], fixed: [] };
    const msgs: Msg[] = [{ id: 'b', who: 'pb', at: 10, reply: was }, { id: 'c', who: 'me', at: 11, text: 'x' }], o = { now: 20, newFiles: false, open: OPEN, front: '2' };
    expect(planBefore(msgs, o)).not.toBeNull(); expect(planBefore([{ ...msgs[0], off: true }, msgs[1]], o)).toBeNull();
    const next: Plan = { ...was, files: [], steps: [{ step: 'pages', params: { which: '2-3' } }] };
    await readyPlan(next, 'no, pages 2-3', { open: OPEN, front: '1', last: { id: 'b', plan: was }, attached: false, fix: { rest: '' } });
    expect([next.files.map(f => f.name), next.blocked]).toEqual([['beta.pdf'], undefined]);
    const other: Plan = { ...was, files: [] };
    await readyPlan(other, 'the lease instead', { open: [A, B, L], front: '2', last: { id: 'b', plan: was }, attached: false, fix: { rest: '' } });
    expect(other.files.map(f => f.name)).toEqual(['lease 2026.pdf']);
  });
});

describe('questions over every open file', () => {
  const tabs: Tab[] = ['a', 'b', 'c'].map(id => ({ id, name: `${id}.pdf`, rev: 900, bytes: new Uint8Array(1) })), words = async (t: Tab): Promise<Doc['units']> => [{ where: 'Page 1', page: 1, text: `Invoice ${t.id} total 10` }];
  it('the one in front is counted once, and is not quoted twice', async () => {
    const docs = await allTabDocs(tabs, 'a', words), r = remoteFrom({ docs: async () => docs, attached: [], model: false } as never);
    expect((await r.all()).map(d => d.name)).toEqual(['a.pdf', 'b.pdf', 'c.pdf']); expect(await r.size()).toBe(3); expect((await r.facts()).length).toBe(3);
    expect((await r.around('invoice total', 8)).docs.map(d => d.name).sort()).toEqual(['b.pdf', 'c.pdf']);
    expect(await allTabDocs([tabs[0]], 'a', words)).toEqual([]);
  });
});

describe('counts in a workbook', () => {
  const csv = 'Date,Vendor,Category,Amount,Paid\n2026-06-01,Tallow,Food,10,Yes\n2026-06-02,Tallow,Printing,20,No\n2026-06-03,Corner,Food,30,Yes\n2026-06-04,Banner,Travel,40,Yes\n2026-06-05,Corner,Food,50,No\n';
  const book = { name: 'spend.csv', path: 'x', sheets: readBook('spend.csv', new TextEncoder().encode(csv)) };
  it.each([['how many are paid?', '3'], ['how many categories are there?', '3'], ['how many vendors are there?', '3'], ['how many rows are there?', '5'], ['how many over 25?', '3']])('%s', async (q, want) => {
    expect(String((await askBooks(q, [book] as never, { now: new Date(2026, 5, 9) }))?.value)).toBe(want);
  });
});

describe('PDFBrick\'s own tools by name', () => {
  it.each([['how do I redact something?', 'redact'], ['how can i black out a name', 'redact'], ['redact the names', 'redact'], ['how do i protect a pdf?', 'protect'], ['how do I add a password?', 'protect'], ['how do i sign this?', 'sign'], ['how do I remove hidden data?', 'secure-export'], ['how do i remove the password', 'unlock']])('%s', (q, id) => expect(ownTools(q).map(x => x[0])).toEqual(id === 'sign' ? ['sign', 'sign-cert'] : [id]));
  it('and nothing else', () => { for (const q of ['what is the wifi password?', 'who signed the lease?', 'protect it with a password', 'can you lock it?', 'I want to protect this file', 'how much is the rent?', 'how do i crop a page?', 'when was it signed?', 'is there hidden text in this file?']) expect(ownTools(q), q).toEqual([]); });
});

describe('a password of several words, or said before the word for it', () => {
  it('is covered whole, and the rest of the request is still read', async () => {
    for (const q of ['protect this, use hunter2 as the password', 'protect it with password my secret phrase', 'lock it. password is my secret phrase', 'use my secret phrase as the password and protect it', 'protect it, the password: my secret phrase, then compress it', 'protect it and set the password to my secret phrase', 'protect it with password hunter2 secret for the file']) {
      const c = coverSecret(q);
      expect(c, q).not.toMatch(/hunter2|secret|phrase/); expect(c, q).toContain('\u2022'); expect(coverSecret(c), q).toBe(c);
      for (const x of [q, c]) { const u = await understand(x); expect(u.steps.some(s => s.step === 'protect'), x).toBe(true); expect(JSON.stringify(u), x).not.toMatch(/hunter2|secret|phrase/); }
    }
    expect(coverSecret('protect it, password is my secret phrase and compress it')).toMatch(/ and compress it$/);
  });
  it('nothing else is covered', () => {
    for (const q of ['the password is needed to open it, add one', 'add a password to the file', 'set a password on all the files and merge them', 'protect it with a password so nobody can print it', 'add a password to my report.pdf', 'lock these files with a password, then compress them', 'use it as the password']) expect(coverSecret(q), q).toBe(q);
  });
});
