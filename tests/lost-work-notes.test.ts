// @vitest-environment happy-dom
// Notes open in two windows: neither one's words are written over by the other's.
import { describe, it, expect, vi, beforeEach } from 'vitest';
vi.hoisted(() => { (globalThis as Record<string, unknown>).Worker ??= class { postMessage() {} addEventListener() {} removeEventListener() {} terminate() {} onmessage = null; }; });
const H = vi.hoisted(() => ({ toasts: [] as string[] }));
vi.mock('../src/app/dom', async orig => ({ ...(await orig<object>()), toast: (m: string) => { H.toasts.push(m); } }));
import { memoryBackend, type Notebook } from '../src/notes/store';
import { openNotes, closeNotes, useBackend } from '../src/notes/notebook';

const book = (): Notebook => ({ id: 'nb1', name: 'Work', at: 1, sections: [{ id: 'sc1', name: 'Meetings', pages: [{ id: 'pg1', title: 'Meeting', html: '<p>agenda</p>', at: 2, files: [{ id: 'nf1', name: 'a.txt', size: 1 }] }] }] });
const wait = (ms = 30) => new Promise(r => setTimeout(r, ms));
const htmls = (b: Notebook) => b.sections.flatMap(s => s.pages.map(p => p.html));
let be: ReturnType<typeof memoryBackend>;
/** What the other window kept meanwhile. */
const otherWindow = async () => { const b = (await be.book('nb1'))!; b.at = 5000; b.sections[0].pages[0].html = '<p>agenda and an hour of notes</p>'; b.sections[0].pages.push({ id: 'pg2', title: 'New', html: '<p>second page</p>', at: 5000 }); await be.putBook(b); };
beforeEach(async () => { H.toasts.length = 0; be = memoryBackend(); await be.putBook(book()); await be.putFile('nf1', new Uint8Array([7])); useBackend(be); await openNotes(); });

describe('a notebook open in two windows', () => {
  it('closing the one where nothing was typed writes nothing', async () => {
    await otherWindow(); closeNotes(); await wait();
    expect((await be.books()).map(htmls)).toEqual([['<p>agenda and an hour of notes</p>', '<p>second page</p>']]);
    expect(H.toasts).toEqual([]);
  });
  it('typing in both keeps both, and says so', async () => {
    await otherWindow();
    document.querySelector<HTMLElement>('.nb-ed')!.innerHTML = '<p>agenda, typed here</p>';
    closeNotes(); await wait();
    const all = await be.books(), mine = all.find(b => b.id !== 'nb1')!;
    expect(all).toHaveLength(2);
    expect(htmls(all.find(b => b.id === 'nb1')!)).toEqual(['<p>agenda and an hour of notes</p>', '<p>second page</p>']);
    expect(htmls(mine)).toEqual(['<p>agenda, typed here</p>']);
    expect(mine.name).toBe('Work (changed in this window)');
    /* its files are its own */
    const f = mine.sections[0].pages[0].files![0].id;
    expect(f).not.toBe('nf1'); expect(await be.file(f)).toEqual(new Uint8Array([7]));
    expect(H.toasts.join()).toContain('was also changed in another window');
  });
  it('typing twice in one window is no clash', async () => {
    for (const w of ['one', 'two']) { document.querySelector<HTMLElement>('.nb-ed')!.innerHTML = `<p>${w}</p>`; document.querySelector('.nb-ed')!.dispatchEvent(new KeyboardEvent('keydown', { key: 's', ctrlKey: true, bubbles: true })); }
    closeNotes(); await wait();
    expect((await be.books()).map(htmls)).toEqual([['<p>two</p>']]);
  });
});
