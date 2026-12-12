// @vitest-environment happy-dom
// Story: an Arabic story reads right to left in the web page and the photo book, and one damaged picture does not stop
// the photo book.
import { describe, it, expect, vi } from 'vitest';
import { PDFDocument } from 'pdf-lib';

const drawn: { s: string; x: number; anchor?: string }[] = [];
vi.mock('../src/tools/_text', () => ({
  Stamper: class {
    async draw(_p: unknown, items: { s: string; x: number; anchor?: string }[]) { drawn.push(...items); }
    async finish() {}
  },
}));
const measure = { font: '', measureText: (s: string) => ({ width: s.length * 6 }) };
vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(measure as never);

const { newStory, newScene } = await import('../src/story/model');
const { storyHtml } = await import('../src/story/html');
const { photoBook } = await import('../src/story/book');

/* a 1x1 PNG */
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

describe('Story in a right-to-left language', () => {
  it('the web page lets each heading, paragraph and caption take its own direction', () => {
    const s = newStory();
    s.title = 'رحلتنا';
    s.scenes = [newScene('text', { caption: 'رحلتنا إلى البحر', text: 'كان يوما جميلا.\n\nثم عدنا.' }), newScene('text', { caption: 'الفصل الثاني', text: 'نص' }), newScene('picture', { src: PNG, caption: 'صورة البحر' })];
    const doc = new DOMParser().parseFromString(storyHtml(s), 'text/html');
    for (const el of doc.querySelectorAll('h1, h2, p, figcaption')) expect(el.getAttribute('dir'), el.outerHTML).toBe('auto');
  });
  it('the photo book starts an Arabic line at the right margin, an English one at the left', async () => {
    const s = newStory();
    s.scenes = [newScene('text', { caption: 'Cover' }), newScene('text', { caption: 'الفصل الثاني', text: 'Hello there' })];
    drawn.length = 0;
    await photoBook(s);
    const ar = drawn.find(d => d.s === 'الفصل الثاني')!, en = drawn.find(d => d.s === 'Hello there')!;
    expect(ar.anchor).toBe('end');
    expect(en.anchor).toBe('start');
    expect(ar.x).toBeGreaterThan(en.x);
  });
});

describe('Photo book with a damaged picture', () => {
  it('makes the book anyway, with that picture marked and the others in place', async () => {
    const s = newStory();
    s.scenes = [newScene('picture', { src: PNG, caption: 'good' }), newScene('picture', { src: 'data:image/jpeg;base64,AAAAAAAA', caption: 'broken' }), newScene('picture', { src: 'data:image/png;base64,iVBORw0KGgo=', caption: 'cut short' })];
    drawn.length = 0;
    const bytes = await photoBook(s);
    const pdf = await PDFDocument.load(bytes);
    expect(pdf.getPageCount()).toBe(3);
    expect(drawn.filter(d => d.s === 'That picture could not be read.').length).toBe(2);
    expect(drawn.map(d => d.s)).toEqual(expect.arrayContaining(['good', 'broken', 'cut short']));
  });
});
