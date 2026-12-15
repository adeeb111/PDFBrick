// @vitest-environment happy-dom
// 1.1 Part 10: BrickNote notebooks.
import { describe, it, expect, vi, beforeEach } from 'vitest';
vi.hoisted(() => { (globalThis as Record<string, unknown>).Worker ??= class { postMessage() {} addEventListener() {} removeEventListener() {} terminate() {} onmessage = null; }; });
const H = vi.hoisted(() => ({ toasts: [] as string[], kept: [] as { name: string; bytes: Uint8Array }[], answer: 'Work' as string | null, picks: [] as { name: string; bytes: Uint8Array }[], opened: [] as string[] }));
vi.mock('../src/app/dom', async orig => ({ ...(await orig<typeof import('../src/app/dom')>()), toast: (m: string) => { H.toasts.push(m); }, pickWith: async () => H.picks }));
vi.mock('../src/app/form', async orig => ({ ...(await orig<typeof import('../src/app/form')>()), askText: async () => H.answer, ask: async () => true }));
vi.mock('../src/app/native', async orig => ({ ...(await orig<typeof import('../src/app/native')>()), keepFile: async (name: string, bytes: Uint8Array) => { H.kept.push({ name, bytes }); return 'download'; } }));
vi.mock('../src/office/newfile', () => ({ newDocument: async (_p: unknown, html: string, name: string) => { H.opened.push(`${name}|${html}`); } }));
import { zipSync, strToU8 } from 'fflate';
import { cleanNotebook, packNotebook, unpackNotebook, searchNotebook, memoryBackend, newNotebook, MARK, type Notebook } from '../src/notes/store';
import { openNotes, useBackend, importNotebook } from '../src/notes/notebook';

const wait = (ms = 0) => new Promise(r => setTimeout(r, ms));
const until = async (ok: () => unknown | Promise<unknown>, ms = 3000) => { const end = Date.now() + ms; while (Date.now() < end) { if (await ok()) return; await wait(20); } };
const book = (): Notebook => ({ id: 'nb1', name: 'Work', at: 1, sections: [{ id: 'sc1', name: 'Meetings', pages: [
  { id: 'pg1', title: 'Weekly meeting', html: '<h1>Action items</h1><ul data-check="1"><li data-check="1">Review documents</li><li data-check="0">Send summary</li></ul>', at: 2, files: [{ id: 'nf1', name: 'Budget.xlsx', size: 3 }], ink: [{ d: 'M1 1 L5 5', c: '#2F6FDE', w: 2 }] },
  { id: 'pg2', title: 'Café plans', html: '<p>Résumé &amp; notes</p>', at: 3 },
] }] });

describe('notebooks as data', () => {
  it('keep their own parts, cleaned', () => {
    const nb = cleanNotebook({ ...book(), extra: 1, sections: [{ ...book().sections[0], pages: [{ ...book().sections[0].pages[0], html: '<p onclick="x()">Hi<script>bad()</script></p><img src="https://evil/x.png">' }] }] })!;
    const p = nb.sections[0].pages[0];
    expect(p.html).toBe('<p>Hi</p>');
    expect((nb as unknown as Record<string, unknown>).extra).toBeUndefined();
    expect(p.files).toEqual([{ id: 'nf1', name: 'Budget.xlsx', size: 3 }]);
  });
  it('drop ink that is not plain lines, bad colours and ids, and keep ids unique', () => {
    const nb = cleanNotebook({ id: '../x', name: 'N', sections: [{ id: 'a', name: 'S', pages: [
      { id: 'a', title: 'T', html: '<p>x</p>', ink: [{ d: 'M1 1 C 2 2 3 3 4 4', c: '#000', w: 2 }, { d: 'M1 1 L2 2', c: 'url(x)', w: 2 }, { d: 'M1 1 L2 2', c: '#000', w: 99 }, { d: 'M1 1 L2 2', c: '#000', w: 1 }] },
    ] }] })!;
    expect(nb.id).not.toBe('../x');
    expect(nb.sections[0].pages[0].id).not.toBe(nb.sections[0].id);
    expect(nb.sections[0].pages[0].ink).toEqual([{ d: 'M1 1 L2 2', c: '#000', w: 1 }]);
    expect(cleanNotebook({ sections: 'no' })).toBeNull();
    expect(cleanNotebook(null)).toBeNull();
  });
  it('go into one .bricknote file and come back as a new notebook with their files', async () => {
    const be = memoryBackend(); await be.putFile('nf1', new Uint8Array([1, 2, 3]));
    const bytes = await packNotebook(book(), id => be.file(id));
    const got = unpackNotebook(bytes);
    if (typeof got === 'string') throw new Error(got);
    expect(got.notebook.id).not.toBe('nb1');
    expect(got.notebook.sections[0].pages.map(p => p.title)).toEqual(['Weekly meeting', 'Café plans']);
    const f = got.notebook.sections[0].pages[0].files![0];
    expect(f.name).toBe('Budget.xlsx');
    expect([...got.files.get(f.id)!]).toEqual([1, 2, 3]);
    expect(got.missing).toBe(0);
  });
  it('a backup with many files, and a very long page, comes back whole', async () => {
    const be = memoryBackend(), nb = book();
    nb.sections[0].pages[0].files = Array.from({ length: 300 }, (_, i) => ({ id: `nf${i}`, name: `f${i}.pdf`, size: 1 }));
    nb.sections[0].pages[1].html = `<p>${'x'.repeat(25_000_000)}</p>`;
    for (let i = 0; i < 300; i++) await be.putFile(`nf${i}`, new Uint8Array([i % 256]));
    const got = unpackNotebook(await packNotebook(nb, id => be.file(id)));
    if (typeof got === 'string') throw new Error(got);
    expect(got.files.size).toBe(300);
    expect(got.notebook.sections[0].pages[1].html.length).toBeGreaterThan(25_000_000);
  });
  it('say what is wrong with a file that is not a notebook', () => {
    expect(unpackNotebook(new Uint8Array([1, 2, 3]))).toBeTypeOf('string');
    expect(unpackNotebook(zipSync({ 'bricknote.json': strToU8('{"mark":"other"}') }))).toBe('not a notebook');
    expect(unpackNotebook(zipSync({ 'bricknote.json': strToU8('{bad') }))).toBe('damaged');
    const lost = unpackNotebook(zipSync({ 'bricknote.json': strToU8(JSON.stringify({ mark: MARK, version: 1, notebook: book() })) }));
    expect(typeof lost !== 'string' && lost.missing).toBe(1);
  });
  it('are searched across sections, by every word, accents and case aside', () => {
    const nb = book();
    expect(searchNotebook(nb, 'cafe RESUME').map(r => r.page.id)).toEqual(['pg2']);
    expect(searchNotebook(nb, 'send summary')[0].snippet).toContain('Send summary');
    expect(searchNotebook(nb, 'budget').map(r => r.page.id)).toEqual(['pg1']);
    expect(searchNotebook(nb, 'nothing here')).toEqual([]);
  });
});

describe('BrickNote', () => {
  beforeEach(() => { document.querySelector('.noteapp')?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); document.body.innerHTML = ''; H.toasts.length = 0; H.kept.length = 0; H.opened.length = 0; });

  it('starts a first notebook, keeps typing, and adds pages and sections', async () => {
    const be = memoryBackend(); useBackend(be);
    await openNotes();
    const app = document.querySelector<HTMLElement>('.noteapp')!;
    expect((await be.books())).toHaveLength(1);
    app.querySelector<HTMLInputElement>('.nb-title')!.value = 'Groceries';
    const ed = app.querySelector<HTMLElement>('.nb-ed')!;
    ed.innerHTML = '<p>Milk</p>'; ed.dispatchEvent(new Event('input'));
    await wait(700);
    const kept = (await be.books())[0];
    expect(kept.sections[0].pages[0].title).toBe('Groceries');
    expect(kept.sections[0].pages[0].html).toBe('<p>Milk</p>');
    app.querySelector<HTMLElement>('[data-a="addpage"]')!.click(); await wait();
    expect((await be.books())[0].sections[0].pages).toHaveLength(2);
    expect(app.querySelectorAll('[data-list="pages"] [data-page]')).toHaveLength(2);
    H.answer = 'Ideas';
    app.querySelector<HTMLElement>('[data-a="addsec"]')!.click(); await until(async () => (await be.books())[0].sections.length === 2);
    expect((await be.books())[0].sections.map(s => s.name)).toEqual(['Notes', 'Ideas']);
    app.querySelector<HTMLElement>('[data-a="close"]')!.click();
    expect(document.querySelector('.noteapp')).toBeNull();
  });

  it('opened twice at once is one window and one first notebook', async () => {
    const be = memoryBackend(); useBackend(be);
    await Promise.all([openNotes(), openNotes()]);
    expect(document.querySelectorAll('.noteapp')).toHaveLength(1);
    expect(await be.books()).toHaveLength(1);
  });
  it('ticks a checklist item when its box is clicked', async () => {
    const be = memoryBackend(); await be.putBook(book()); useBackend(be);
    await openNotes();
    const li = document.querySelector<HTMLElement>('.nb-ed li[data-check="0"]')!;
    li.getBoundingClientRect = () => ({ left: 100, right: 400, top: 0, bottom: 20, width: 300, height: 20, x: 100, y: 0, toJSON() {} }) as DOMRect;
    li.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: 105 }));
    expect(li.getAttribute('data-check')).toBe('1');
    li.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: 300 }));
    expect(li.getAttribute('data-check')).toBe('1');
  });

  it('finds pages, and opens the one picked', async () => {
    const be = memoryBackend(); await be.putBook(book()); useBackend(be);
    await openNotes();
    const find = document.querySelector<HTMLInputElement>('[data-f="find"]')!;
    find.value = 'café'; find.dispatchEvent(new Event('input'));
    const hits = document.querySelectorAll<HTMLElement>('[data-list="pages"] [data-page]');
    expect(hits).toHaveLength(1);
    hits[0].click();
    expect(document.querySelector<HTMLInputElement>('.nb-title')!.value).toBe('Café plans');
  });

  it('saves a notebook as a file and opens it again as another notebook', async () => {
    const be = memoryBackend(); await be.putBook(book()); await be.putFile('nf1', new Uint8Array([9])); useBackend(be);
    await openNotes();
    const app = document.querySelector<HTMLElement>('.noteapp')!;
    const bookAction = async (k: string) => { app.querySelector<HTMLElement>('[data-a="bookmenu"]')!.click(); await until(() => document.querySelector(`[data-k="${k}"]`), 15_000); document.querySelector<HTMLElement>(`[data-k="${k}"]`)!.click(); await until(() => H.kept.length); };
    await bookAction('export');
    expect(H.kept[0]?.name).toBe('Work.bricknote');
    expect(await importNotebook('Work.bricknote', H.kept[0].bytes)).toBe(true);
    const all = await be.books();
    expect(all).toHaveLength(2);
    const copy = all.find(b => b.id !== 'nb1')!;
    expect([...(await be.file(copy.sections[0].pages[0].files![0].id))!]).toEqual([9]);
    expect(await importNotebook('x.bricknote', new Uint8Array([1]))).toBe(false);
  });

  it('sends a page to Write, with its checklist as boxes', async () => {
    const be = memoryBackend(); await be.putBook(book()); useBackend(be);
    await openNotes();
    document.querySelector<HTMLElement>('[data-a="write"]')!.click(); await wait(20);
    expect(H.opened[0]).toMatch(/^Weekly meeting\.pdf\|<h1>Weekly meeting<\/h1><h1>Action items<\/h1><p>☑ Review documents<\/p><p>☐ Send summary<\/p>$/);
    expect(document.querySelector('.noteapp')).toBeNull();
  });

  it('a new notebook has its own first section', () => {
    const nb = newNotebook('A', 'Notes');
    expect(nb.sections[0].name).toBe('Notes');
    expect(nb.sections[0].pages).toHaveLength(1);
  });
});
