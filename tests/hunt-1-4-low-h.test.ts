// @vitest-environment happy-dom
// The smaller findings of the 1.4 hunt about search, Your files, notes, Research, study cards and the print counter.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import './fake-idb';
vi.hoisted(() => { (globalThis as Record<string, unknown>).Worker ??= class { postMessage() {} addEventListener() {} removeEventListener() {} terminate() {} onmessage = null; }; });
const io = vi.hoisted(() => ({ folders: [] as string[], files: {} as Record<string, { path: string; size: number; modified: number; cloud?: boolean }[]>, text: {} as Record<string, string>, fail: false, toasts: [] as string[], can: [] as string[] }));
vi.mock('@tauri-apps/api/core', () => ({ isTauri: () => true, invoke: async (c: string, a: { folder: string; path: string }) => {
  if (c === 'search_folders') return io.folders.slice();
  if (c === 'remove_search_folder') { io.folders = io.folders.filter(f => f !== a.path); return null; }
  if (c === 'list_search_files') return io.files[a.folder] ?? [];
  if (c === 'read_search_file') { if (io.fail) throw new Error('offline'); return new TextEncoder().encode(io.text[a.path] ?? '').buffer; }
  return null;
} }));
vi.mock('../src/app/native', async orig => ({ ...(await orig<object>()), isTauri: () => true, recentFiles: () => [], readPaths: async (ps: string[]) => ps.filter(p => io.can.includes(p)).map(p => ({ name: p, bytes: new Uint8Array(1), path: p })) }));
vi.mock('../src/app/dom', async orig => ({ ...(await orig<object>()), toast: (m: string) => { io.toasts.push(m); } }));
vi.mock('../src/core/kit', () => ({ kit: { readText: async (_n: string, b: Uint8Array) => ({ ok: true, parts: [{ where: 'Text', text: new TextDecoder().decode(b) }], notes: [] }) } }));
vi.mock('../src/mindbot/facts', () => ({ saveFacts: () => undefined }));
vi.mock('../src/agent/ask-docs', () => ({ summarizeForAsk: () => undefined }));

import { state, controller, renderer } from '../src/app/state';
import { PDFDocument } from 'pdf-lib';
import * as F from '../src/search/folders';
import * as S from '../src/search/store';
import { coverageLine, coverageOf } from '../src/search/coverage';
import { runSearch, closeSearch, hitCount } from '../src/search/search';
import { PatternRun, TooSlow } from '../src/search/pattern';
import { attachOmni } from '../src/search/omni';
import { AMOUNT, amountOf } from '../src/library/money';
import { untex } from '../src/research/bibtex';
import { styleCtx } from '../src/research/styles';
import { saveSource, sources, changeSource, type Source } from '../src/research/library';
import { isNew, review, schedule } from '../src/reader/study';
import { all, put, type Book, type Card } from '../src/reader/store';
import { memoryBackend, newNotebook, packNotebook, unpackNotebook, type Notebook } from '../src/notes/store';
import { openNotes, closeNotes, useBackend } from '../src/notes/notebook';
import { Orders, EMPTY, UNPAID_MS, today } from '../src/counter/orders';
import { Desk, type Machine } from '../src/counter/desk';
import { newShop } from '../src/counter/door';

const SLOW = 60_000, wait = (ms = 30) => new Promise(r => setTimeout(r, ms));
beforeEach(() => { io.toasts.length = 0; });

describe('searching folders', () => {
  const at = (folder: string, name: string, x = {}) => ({ path: `${folder}\\${name}`, size: 50, modified: 1, ...x });
  it('a file two folders hold stays when one of them goes (H7-3)', async () => {
    const f = at('C:\\Docs\\Work', 'plan.txt'), own = at('C:\\Docs2', 'x.txt'); io.text = { [f.path]: 'harbour', [own.path]: 'harbour' };
    io.folders = ['C:\\Docs', 'C:\\Docs\\Work', 'C:\\Docs2']; io.files = { 'C:\\Docs': [f], 'C:\\Docs\\Work': [f], 'C:\\Docs2': [own] };
    await F.refreshIndex();
    const owner = (await S.listed()).get(f.path)!.folder;
    await F.removeFolder(owner); await F.removeFolder('C:\\Docs2');
    expect((await F.indexed()).map(l => l.path)).toEqual([f.path]);
    expect((await S.listed()).get(f.path)!.folder).not.toBe(owner);
    await F.removeFolder(io.folders[0]); expect(await F.indexed()).toEqual([]);
  }, SLOW);
  it('a cloud file that could not be downloaded takes nothing of the day (H7-4)', async () => {
    F.setCloud(true); const f = at('D:\\Cloud', 'far.txt', { cloud: true, size: 1000 }); io.folders = ['D:\\Cloud']; io.files = { 'D:\\Cloud': [f] }; io.text = { [f.path]: 'word' };
    const spent = () => (JSON.parse(localStorage.getItem('pdfbrick.files.cloudday') ?? '{"n":0}') as { n: number }).n;
    io.fail = true; await F.refreshIndex(); expect(spent()).toBe(0);
    io.fail = false; await F.refreshIndex(); expect(spent()).toBe(1000); F.setCloud(false);
  }, SLOW);
  it('the coverage names the category searched (T13-2)', () => {
    const e = { name: 'a.txt', path: 'a.txt', folder: 'C', size: 1, words: 3 } as never;
    expect(coverageLine(coverageOf([e, e]), 'Contracts').replace(/[\u2066-\u2069]/g, '')).toBe('Searched all 2 files in Contracts, not your other files.');
    expect(coverageLine(coverageOf([e, e]))).toBe('Searched all 2 files in your folders.');
  });
});

describe('a person\'s own pattern', () => {
  it('one that never ends is stopped (T3-5)', async () => {
    let ended = 0;
    vi.stubGlobal('Worker', class { postMessage() {} terminate() { ended++; } });
    try { await expect(new PatternRun(/(a+)+$/g).find(['aaab'], 5, 20)).rejects.toBeInstanceOf(TooSlow); expect(ended).toBe(1); } finally { vi.unstubAllGlobals(); }
  });
  it('gives each match\'s place, empty ones left out', async () => {
    vi.stubGlobal('Worker', undefined);
    try { expect(await new PatternRun(/a*/g).find(['baab a', 'x'], 5, 1000)).toEqual([[[1, 2], [5, 1]], []]); } finally { vi.unstubAllGlobals(); }
  });
});

describe('searching open files', () => {
  it('says when there are more than the ones listed, and stays closed (T13-9, T7-5)', async () => {
    const d = await PDFDocument.create(); d.addPage(); const id = await controller.open('a.pdf', await d.save());
    vi.spyOn(renderer, 'sync').mockResolvedValue(undefined as never); vi.spyOn(renderer, 'pageText').mockResolvedValue('');
    const some = (n: number) => vi.spyOn(renderer, 'search').mockResolvedValue(Array.from({ length: n }, () => ({ pageIndex: 0, rects: [], context: { before: '', match: 'word', after: '' } })) as never);
    Object.assign(state.search, { query: 'word', scope: null });
    some(2000); await runSearch(); expect([state.search.hits.length, state.search.more, hitCount(2000)]).toEqual([2000, false, '2,000']);
    some(3000); await runSearch(); expect([state.search.hits.length, state.search.more, hitCount(2000)]).toEqual([2000, true, '2,000+']);
    closeSearch(); await runSearch(id); expect(state.search.open).toBe(false);
  }, SLOW);
  it('the box at the top groups its list and says how many match (H10-21, T13-7)', async () => {
    document.body.innerHTML = '<label class="search"><input id="q"></label>';
    const q = document.querySelector<HTMLInputElement>('#q')!, list = () => document.querySelector<HTMLElement>('.omni')!;
    attachOmni(q, () => undefined); expect(q.getAttribute('aria-autocomplete')).toBe('list');
    q.value = 'pdf'; q.dispatchEvent(new Event('input')); await vi.waitFor(() => expect(list().hidden).toBe(false), 30_000);
    expect([...list().children].every(c => ['group', 'option', 'presentation'].includes(c.getAttribute('role')!))).toBe(true);
    const tools = [...list().querySelectorAll('[role="group"]')].find(g => g.getAttribute('aria-label')!.startsWith('Tools'))!;
    expect(tools.querySelectorAll('[role="option"]')).toHaveLength(5); expect(tools.getAttribute('aria-label')!.replace(/[\u2066-\u2069]/g, '')).toMatch(/^Tools \(5 of \d+\)$/);
    expect([...list().querySelectorAll('[role="option"]')].map(o => o.id)).toEqual([...list().querySelectorAll('[role="option"]')].map((_, i) => `omni-${i}`));
  }, SLOW);
});

describe('amounts and references', () => {
  it('an amount with four decimals is not its whole part (T6-4)', () => {
    const read = (s: string) => { const m = new RegExp(AMOUNT, 'u').exec(s); return m ? amountOf(m.groups!)?.value : undefined; };
    expect([read('Total $1.2345'), read('Total €0.9876'), read('Total $1,234.5678')]).toEqual([undefined, undefined, undefined]);
    expect([read('Total $1,234.56.'), read('Total $12, then'), read('Total 1.234,5 €')]).toEqual([1234.56, 12, 1234.5]);
  });
  it('formatting inside formatting goes too (T14-8)', () => {
    expect([untex('\\textbf{\\emph{In vitro}}'), untex('\\emph{the {DNA} repair}')]).toEqual(['In vitro', 'the DNA repair']);
  });
  it('year letters only where the citations are the same (T14-11)', () => {
    const r = (tag: string, author: string, title: string) => ({ tag, author, title, year: '2020' }) as never;
    const three = [r('a', 'Smith, A; Lee, B; Park, C', 'One'), r('b', 'Smith, A; Lee, B; Kim, C', 'Two')], none = [r('c', '', 'Tides'), r('d', '', 'Winds')];
    expect(styleCtx('chicago', three).letter.size).toBe(0); expect(styleCtx('apa', three).letter.size).toBe(2);
    for (const s of ['apa', 'chicago', 'harvard'] as const) expect(styleCtx(s, none).letter.size).toBe(0);
    expect(styleCtx('harvard', [r('e', 'Smith, A', 'One'), r('f', 'Smith, A', 'Two')]).letter.size).toBe(2);
  });
  it('a change is made to the source as it is kept, not to an older copy of it (T7-3)', async () => {
    await saveSource({ tag: 's1', author: 'A', title: 'T', year: '2020', added: 1, topics: [] } as Source);
    /* (one after another: the in-memory database here does not hold back a second transaction, as a real one does) */
    await changeSource('s1', s => { s.answers = { ...s.answers, one: '1' }; }); await changeSource('s1', s => { s.answers = { ...s.answers, two: '2' }; }); await changeSource('s1', s => { s.screen = 'in'; });
    expect((await sources())[0]).toMatchObject({ answers: { one: '1', two: '2' }, screen: 'in' });
    expect(await changeSource('gone', () => undefined)).toBeUndefined();
  });
});

describe('reading', () => {
  const card = (o: Partial<Card> = {}): Card => ({ id: 'c1', front: 'Q', back: 'A', deck: 'D', due: 1000, interval: 0, ease: 2.5, reps: 0, created: 1000, ...o });
  it('a forgotten card is not a new one, and a due deck can be printed and seen (T11-2, T11-3)', async () => {
    expect(isNew(card())).toBe(true); expect(isNew(schedule(card({ interval: 30, reps: 5, due: 5000 }), 0, 5000))).toBe(false);
    await put('cards', card()); await review();
    expect(document.querySelector('.studydlg [data-flip]')).not.toBeNull(); expect(document.querySelector('.studydlg [data-print]')).not.toBeNull();
    document.querySelector<HTMLElement>('.studydlg [data-manage]')!.click(); expect(document.querySelectorAll('.studydlg .slist li')).toHaveLength(1);
    document.querySelector<HTMLElement>('.studydlg [data-x]')!.click();
  });
  it('a book record with parts missing is shown, one with no name is not (T5-6)', async () => {
    await put('books', { fid: 'b1', keys: ['k'], name: 'Tides.pdf', page: 3 }); await put('books', { fid: 'b2', keys: ['k'], page: 3 });
    expect(await all<Book>('books')).toEqual([expect.objectContaining({ fid: 'b1', page: 3, furthest: 3, minutes: 0, pages: 0, collections: [] })]);
  });
});

describe('notes', () => {
  const book = (): Notebook => ({ id: 'nb1', name: 'Work', at: 1, sections: [{ id: 'sc1', name: 'S', pages: [{ id: 'pg1', title: 'One', html: '<p>a</p>', at: 2, files: [{ id: 'nf1', name: 'a.txt', size: 1 }] }, { id: 'pg2', title: 'Two', html: '<p>b</p>', at: 2 }] }] });
  it('a page\'s file goes only once the notebook is kept without the page (T4-2)', async () => {
    const be = memoryBackend(); await be.putBook(book()); await be.putFile('nf1', new Uint8Array([7])); useBackend(be); await openNotes();
    let full = true; const keep = be.putBook.bind(be); be.putBook = async (b, seen) => { if (full) throw new Error('full'); return keep(b, seen); };
    const del = async () => { document.querySelector<HTMLElement>('[data-a="delpage"]')!.click(); await vi.waitFor(() => expect(document.querySelector('.dialog .primary, .dialog [data-ok]')).not.toBeNull(), 20_000); document.querySelector<HTMLElement>('.dialog .primary, .dialog [data-ok]')!.click(); await wait(100); };
    await del(); expect(await be.file('nf1')).not.toBeNull(); expect((await be.book('nb1'))!.sections[0].pages).toHaveLength(2);
    full = false; const ed = document.querySelector<HTMLElement>('.nb-ed')!; ed.innerHTML = '<p>b and more</p>'; closeNotes(); await wait(100);
    expect((await be.book('nb1'))!.sections[0].pages).toHaveLength(1); expect(await be.file('nf1')).toBeNull();
  }, SLOW);
  it('one file named many times is held to the size of an import (T3-6)', async () => {
    const nb = newNotebook('N', 'S'), big = new Uint8Array(200 * 1024 * 1024); nb.sections[0].pages[0].files = Array.from({ length: 8 }, () => ({ id: 'f', name: 'a.bin', size: 1 }));
    const got = unpackNotebook(await packNotebook(nb, async () => big)); if (typeof got === 'string') throw new Error(got);
    expect([got.files.size, got.missing]).toEqual([5, 3]);
  }, SLOW);
});

describe('the print counter', () => {
  it('an order that did not print is not kept for good (H9-5)', () => {
    const o = new Orders(today(null, 1000)), a = o.add({ name: 'a', pages: 1, copies: 1, colour: false, both: false, price: 1, pdf: new Uint8Array(5) }, 1000)!; a.state = 'failed';
    expect(o.sweep(1000 + UNPAID_MS - 1)).toEqual([]); expect(o.sweep(1000 + UNPAID_MS + 1)).toEqual([a]); expect(a.pdf).toBeNull();
  });
  it('a failure of the shop\'s PC is not blamed on the file, and the phone is always told (T4-7)', async () => {
    const said: unknown[] = [], pc: Machine = { toPdf: async () => { throw new Error('no converter'); }, print: async () => undefined };
    const d = new Desk(await newShop(), { ...EMPTY }, [], pc, null, { change: () => undefined, day: () => undefined });
    const v = { pair: { note: (x: unknown) => said.push(x), stop: () => undefined }, file: null, orders: new Set(), busy: false, coming: 0, since: Date.now() }, D = d as unknown as { take(v: unknown, n: string, b: unknown): void };
    D.take(v, 'a.pdf', new Blob(['x'])); await vi.waitFor(() => expect(said).toEqual([{ k: 'bad', why: 'shop' }]));
    D.take(v, 'a.pdf', { size: 1, arrayBuffer: async () => { throw new Error('gone'); } }); await vi.waitFor(() => expect(said).toHaveLength(2)); expect(said[1]).toEqual({ k: 'bad', why: 'shop' }); d.stop();
  });
});
