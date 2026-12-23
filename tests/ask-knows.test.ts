// @vitest-environment happy-dom
// Ask PDFBrick on PDFBrick itself (its parts, features and code), and which questions go where.
import { describe, expect, it, vi } from 'vitest';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { aboutApp, appKnows, askApp } from '../src/agent/app-knows';
import { packDocs } from '../src/agent/packs';
import { respond, type Sources } from '../src/agent/chat';
import { readBook } from '../src/agent/book-ask';

vi.hoisted(() => { (globalThis as { Worker?: unknown }).Worker ??= class { postMessage() { /* nothing */ } terminate() { /* nothing */ } addEventListener() { /* nothing */ } }; });
const said = async (q: string) => askApp(q, await appKnows(), await packDocs());
const csv = (s: string) => new TextEncoder().encode(s);
const ask = (q: string, o: Partial<Sources> = {}) => respond(q, { docs: async () => [], attached: [], model: false, app: appKnows, packs: packDocs, now: new Date(2026, 11, 8), ...o });

describe('what it knows', () => {
  it('every source file that is not a table or a list, and the documents', async () => {
    const k = await appKnows();
    expect(k.code.length).toBeGreaterThan(500);
    expect(k.docs.map(d => d.file)).toContain('docs/ARCHITECTURE.md');
    /* every document scripts/knows.mjs lists: one renamed or gone would leave Ask without it, with no other sign */
    const listed = [...readFileSync('scripts/knows.mjs', 'utf8').matchAll(/\['([\w./-]+\.md)', '/g)].map(m => m[1]);
    expect(listed.length).toBeGreaterThan(5);
    expect(listed.filter(f => !k.docs.some(d => d.file === f))).toEqual([]);
    expect(k.code.filter(c => !c.about).map(c => c.path).length).toBeLessThan(25);
    expect(JSON.stringify(k).length).toBeLessThan(900_000);
  });
  it('not the example questions of the guide', async () => {
    expect(JSON.stringify(await appKnows())).not.toContain('When does the office lease end');
  });
  it('the architecture names every folder of the code, and only files that exist', () => {
    const md = ['docs/ARCHITECTURE.md', 'docs/THEORY-OF-EVERYTHING.md', 'README.md', 'HOW-TO-USE.md'].map(f => readFileSync(f, 'utf8')).join('\n');
    const dirs = readdirSync('src', { withFileTypes: true }).filter(d => d.isDirectory()).map(d => d.name);
    expect(dirs.filter(d => !md.includes(`src/${d}`))).toEqual([]);
    expect([...readFileSync('docs/ARCHITECTURE.md', 'utf8').matchAll(/`((?:src|src-tauri|scripts|docs|tools|tests)\/[\w./-]+)`/g)].map(m => m[1]).filter(p => !existsSync(p))).toEqual([]);
  });
  it.each([
    ['what is the architecture of PDFBrick?', 'Tauri 2'], ['how does undo work in PDFBrick?', 'revision'], ['how does PDFBrick keep my files private?', 'no server'], ['is PDFBrick free?', 'Apache-2.0'],
    ['what does bookCalc do?', 'src/office/book-calc.ts'], ['what uses book-calc.ts?', 'src/agent/book-ask.ts'], ['which function reads xlsx files?', 'readXlsx'], ['which file handles the tray icon?', 'tray.rs'], ['where is redaction implemented?', 'src/secure/redact.ts'],
    ['what is in src/bricks?', 'safe.ts'], ['how do I add a new tool to the code?', 'registry.ts'], ['what is new in PDFBrick 1.1?', 'Office files without Office'], ['does Sheets support the XLOOKUP function?', '=XLOOKUP('], ['what does PDFBrick do with macros?', 'kept'],
    ['what happens when a workflow crashes in PDFBrick?', 'heartbeat'], ['how many tools does PDFBrick have?', 'tools:'], ['what file formats can PDFBrick open?', '.docx'], ['how do watched folders work in PDFBrick?', 'every new file'], ['what is Your agent in PDFBrick?', 'AI app of yours'], ['what does Chart to table do in PDFBrick?', 'bar or line chart'], ['how do I get back an earlier version of a file in PDFBrick?', 'History and versions'],
  ])('%s', async (q, has) => { expect((await said(q))?.text).toContain(has); });
  it.each(['how does PDFBrick compare to Acrobat?', 'who is the prime minister according to PDFBrick?', 'what is PDFBrick\'s refund policy?'])('%s: it does not know', async q => { expect(await said(q)).toBeNull(); });
});

describe('where a question goes', () => {
  it('to PDFBrick only when it is about PDFBrick', () => {
    expect(['what does my PDFBrick invoice say', 'when does the lease end', 'how much did we pay Acme', 'which file has the deposit?'].map(aboutApp)).toEqual([false, false, false, false]);
    expect(['what is the architecture of pdfbrick', 'where is OCR implemented', 'what does src/agent/find.ts do', 'what is claim_file'].map(aboutApp)).toEqual([true, true, true, true]);
  });
  it('an answer about PDFBrick says where it is from', async () => {
    const r = await ask('how does undo work in PDFBrick?');
    /* ("how does … work" is answered step by step, from the same pack: steps.ts) */
    expect(['answer', 'steps']).toContain(r.kind);
    expect((r.kind === 'answer' || r.kind === 'steps') && r.cites.length > 0 && r.cites.every(c => c.path.startsWith('pack:'))).toBe(true);
  });
  it('your own files answer what they hold, and something to do is still done', async () => {
    const r = await ask('when does the office lease terminate?', { docs: async () => [{ path: 'C:/l.pdf', name: 'l.pdf', units: [{ where: 'Page 1', page: 1, text: 'The office lease terminates on June 30, 2028.' }] }] });
    expect(JSON.stringify(r)).toContain('2028');
    expect((await ask('combine these into one PDF with PDFBrick', { attached: [{ name: 'a.pdf', bytes: new Uint8Array() }] })).kind).toBe('plan');
  });
  it('a workbook attached or open is worked out; other questions pass it by', async () => {
    const bytes = csv('Region,Amount\nNorth,5\nSouth,7\n'), books = async () => [{ name: 'a.csv', sheets: readBook('a.csv', bytes) }];
    expect(await ask('total amount', { attached: [{ name: 'a.csv', bytes }] })).toMatchObject({ kind: 'book', value: '12' });
    expect(await ask('total amount for North', { books })).toMatchObject({ kind: 'book', value: '5' });
    expect(await ask('15% of 200', { books })).toMatchObject({ kind: 'calc', result: '30' });
    expect((await ask('how many pages are in the contract?', { books })).kind).not.toBe('book');
    expect((await ask('is PDFBrick free?', { books })).kind).toBe('answer');
  });
  it.each([['how do I compress a pdf?', 'compress'], ['how do I add a password to a pdf', 'protect'], ['how do I make a scan searchable?', 'ocr'], ['how to merge PDFs', 'merge'], ['can I split a pdf?', 'split'], ['how do I rotate the pages', 'rotate'], ['how do I compress a pdf in PDFBrick?', 'compress'], ['how do I convert a pdf to word?', 'pdf-to-word']])('%s: the tool that does it', async (q, id) => {
    const { findTools } = await import('../src/tools/registry');
    const r = await ask(q, { tools: x => findTools(x).map(t => ({ id: t.id, label: t.label, about: '' })) });
    expect(r.kind === 'tools' && r.tools[0].id).toBe(id);
  });
  it('a model words the answer only from those parts', async () => {
    let seen = ''; const r = await ask('how does undo work in PDFBrick?', { model: true, ask: async (_s, u) => { seen = u; return JSON.stringify({ found: true, answer: 'It keeps 99 revisions.', cites: [1] }); } });
    expect(seen).toContain('revision'); expect(JSON.stringify(r)).not.toContain('99 revisions');
  });
});

describe('a request after another one', () => {
  it.each([['make all pdfs smaller and add page numbers', 'compress numbers'], ['add page numbers to all invoices', 'numbers'], ['also add page numbers', 'combine numbers'], ['make it smaller', 'combine compress'], ['add page numbers', 'combine numbers']])('%s', async (q, steps) => {
    const { understand } = await import('../src/agent/understand');
    const last = (await understand('combine the Acme invoices into one PDF')).steps;
    expect((await understand(q, { last })).steps.map(s => s.step).join(' ')).toBe(steps);
  });
});
