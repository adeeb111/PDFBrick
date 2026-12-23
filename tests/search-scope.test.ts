// @vitest-environment happy-dom
// R1 PB-R1-005: "Find in this file" searched every open file and jumped to another document. The reading bar now
// searches the file shown (state.search.scope); the box at the top still searches them all.
import { describe, it, expect, vi } from 'vitest';
import { readFileSync } from 'node:fs';
vi.hoisted(() => { (globalThis as Record<string, unknown>).Worker ??= class { postMessage() {} addEventListener() {} removeEventListener() {} terminate() {} onmessage = null; }; });
import { PDFDocument } from 'pdf-lib';
import { state, controller, renderer } from '../src/app/state';
import { runSearch, followFile } from '../src/search/search';

const pdf = async () => { const d = await PDFDocument.create(); d.addPage(); return d.save(); };

describe('search scope', () => {
  it('Find in this file stays in this file; the top box searches every file', async () => {
    const a = await controller.open('a.pdf', await pdf()), b = await controller.open('b.pdf', await pdf());
    vi.spyOn(renderer, 'sync').mockResolvedValue(undefined as never);
    vi.spyOn(renderer, 'pageText').mockResolvedValue('');
    const search = vi.spyOn(renderer, 'search').mockImplementation(async () => [{ pageIndex: 0, rects: [], context: { before: '', match: 'word', after: '' } }] as never);
    Object.assign(state.search, { query: 'word', scope: a });
    await runSearch();
    expect(state.search.hits.map(h => h.docId)).toEqual([a]);
    expect(search.mock.calls.map(c => c[0])).toEqual([a]);
    /* a change in the other file does not add its hits */
    await runSearch(b);
    expect(state.search.hits.map(h => h.docId)).toEqual([a]);
    state.search.scope = null;
    await runSearch();
    expect(state.search.hits.map(h => h.docId)).toEqual([a, b]);
  });
  it('results follow the file shown (W13)', async () => {
    const [a, b] = controller.list().map(d => d.id);
    Object.assign(state.search, { query: 'word', scope: a }); state.activeDoc = a;
    await runSearch(); followFile();
    expect(state.search.hits).toHaveLength(1);
    /* another file: the first one's results go */
    state.activeDoc = b; followFile();
    expect([state.search.open, state.search.hits.length]).toEqual([false, 0]);
    /* a search of every open file takes in one opened since */
    state.search.scope = null;
    await runSearch();
    const c = state.activeDoc = await controller.open('c.pdf', await pdf());
    followFile();
    await vi.waitFor(() => expect(state.search.hits.map(h => h.docId)).toEqual([a, b, c]));
  });
  it('finds the words of an unsaved drawing (draw/features is loaded for it, not at startup)', async () => {
    const { drawings } = await import('../src/draw/store');
    const [a] = controller.list().map(d => d.id);
    vi.spyOn(renderer, 'search').mockResolvedValue([] as never);
    drawings.change(a, 0, p => { p.texts.push({ id: 'DT:1', x: 10, y: 20, text: 'a drawn word here' } as never); });
    Object.assign(state.search, { query: 'drawn', scope: a });
    await runSearch();
    expect(state.search.hits.map(h => [h.drawing, h.match, h.page])).toEqual([[true, 'drawn', 0]]);
  });
});

describe('Enter with the same words', () => {
  it('steps through hits only when they were found with the same scope', () => {
    const home = readFileSync('src/workspaces/home.ts', 'utf8'), shell = readFileSync('src/app/shell.ts', 'utf8');
    /* the reading bar's scope is this file, or every open file with its All open files button on */
    expect(home).toContain('const scope = findAll ? null : state.activeDoc;');
    expect(home).toContain('s.hits.length && s.scope === scope) gotoHit(');
    expect(shell).toContain('state.search.hits.length && state.search.scope === null) stepHit(');
  });
  it('nothing found in a scan: the pages without any text are counted, so it can be said why', async () => {
    const id = await controller.open('scan.pdf', await pdf());
    vi.spyOn(renderer, 'sync').mockResolvedValue(undefined as never);
    vi.spyOn(renderer, 'search').mockResolvedValue([] as never);
    const text = vi.spyOn(renderer, 'pageText').mockResolvedValue(' ');
    Object.assign(state, { activeDoc: id }); Object.assign(state.search, { query: 'word', scope: id });
    await runSearch();
    expect(state.search.bare).toBe(1);
    text.mockResolvedValue('some text'); await runSearch();
    expect(state.search.bare).toBe(0);
  });
});
