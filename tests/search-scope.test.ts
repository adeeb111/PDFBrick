// @vitest-environment happy-dom
// R1 PB-R1-005: "Find in this file" searched every open file and jumped to another document. The reading bar now
// searches the file shown (state.search.scope); the box at the top still searches them all.
import { describe, it, expect, vi } from 'vitest';
import { readFileSync } from 'node:fs';
vi.hoisted(() => { (globalThis as Record<string, unknown>).Worker ??= class { postMessage() {} addEventListener() {} removeEventListener() {} terminate() {} onmessage = null; }; });
import { PDFDocument } from 'pdf-lib';
import { state, controller, renderer } from '../src/app/state';
import { runSearch } from '../src/search/search';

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
});

describe('Enter with the same words', () => {
  it('steps through hits only when they were found with the same scope', () => {
    const home = readFileSync('src/workspaces/home.ts', 'utf8'), shell = readFileSync('src/app/shell.ts', 'utf8');
    /* the reading bar's scope is this file, or every open file with its All open files button on */
    expect(home).toContain('const scope = findAll ? null : state.activeDoc;');
    expect(home).toContain('s.hits.length && s.scope === scope) gotoHit(');
    expect(shell).toContain('state.search.hits.length && state.search.scope === null) stepHit(');
  });
});
