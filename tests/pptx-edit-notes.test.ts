// @vitest-environment happy-dom
// A deck in Edit: its speaker notes are the presenter's own and never sit on the slide (they were drawn as a yellow
// sticky note over the slide's title); they are shown and typed in a strip under the slide, as in PowerPoint's notes
// pane, and saved back into the file's notes part. Edit PDF text is not offered on slides: its layer of the page's
// text lay over the slide's own boxes and took their clicks.
import { describe, it, expect, vi } from 'vitest';
vi.hoisted(() => { (globalThis as Record<string, unknown>).Worker ??= class { postMessage() {} addEventListener() {} removeEventListener() {} terminate() {} onmessage = null; }; });
import { readFileSync } from 'fs';
import { PDFDocument } from 'pdf-lib';
import { unzipSync, strFromU8 } from 'fflate';
import { emptyPage, type DPage } from '../src/draw/model';
import { pptxToSlides, slidesToPptx } from '../src/office/pptx-io';
import { mergePptx } from '../src/office/package';
import { notesText, setNotesText } from '../src/office/speaker-notes';

vi.mock('../src/engine/pdfium', () => {
  class Renderer {
    loaded = new Map<string, unknown>();
    async sync(id: string, revId: number) { const l = { revId, doc: { pages: [{ index: 0, size: { width: 960, height: 540 } }] } }; this.loaded.set(id, l); return l; }
    get(id: string) { return this.loaded.get(id); }
    async page() { return 'data:,'; }
    async close() { /* nothing held */ }
    async textRuns() { return []; }
    async links() { return []; }
    async pageText() { return ''; }
  }
  return { Renderer, fitScale: (_w: number, _h: number, s: number) => s, MAX_RENDER_PIXELS: 16e6, MAX_VIEW_PIXELS: 64e6 };
});

/* (a save lays the text out: the app's own fonts, from the folder) */
globalThis.fetch = (async (u: string) => new Response(readFileSync(String(u).includes('.wasm') ? 'node_modules/harfbuzzjs/dist/harfbuzz-subset.wasm' : `public/fonts/${String(u).split('/').pop()}`))) as typeof fetch;

const size = { w: 960, h: 540 };
const NOTES = 'Remember budget\nCall Pat';
const slide = (more: Partial<DPage> = {}): DPage => ({ ...emptyPage(), frames: [{ id: 'TF:t', ph: 'title', x: 60, y: 10, w: 840, h: 60, html: '<p>Status update</p>' }], ...more });

describe('speaker notes as words', () => {
  it('reads every sticky note, and writes the words into one; empty words take them away', () => {
    const p = slide({ notes: [{ id: 'DN:a', text: 'One', x: 10, y: 10 }, { id: 'DN:b', text: 'Two', x: 40, y: 40 }] });
    expect(notesText(p)).toBe('One\nTwo');
    setNotesText(p, 'One\nTwo\nThree');
    expect(p.notes).toEqual([{ id: 'DN:a', text: 'One\nTwo\nThree', x: 10, y: 10 }]);
    setNotesText(p, '  ');
    expect(p.notes).toEqual([]);
    setNotesText(p, 'New');
    expect(p.notes.length).toBe(1);
    expect(p.notes[0].text).toBe('New');
  });

  it('notes changed in the strip are saved into the PowerPoint file\'s notes part', () => {
    const file = slidesToPptx([slide({ notes: [{ id: 'DN:1', text: NOTES, x: 0, y: 0 }] })], size, 'x');
    const { slides } = pptxToSlides(file);
    expect(notesText(slides[0])).toBe(NOTES);
    setNotesText(slides[0], 'Remember budget\nCall Pat on Monday');
    const out = mergePptx(file, slidesToPptx(slides, size, 'x'), slides.map(p => ({ slide: p.slide, changed: false })));
    expect(strFromU8(unzipSync(out)['ppt/notesSlides/notesSlide1.xml'])).toContain('Call Pat on Monday');
    expect(notesText(pptxToSlides(out).slides[0])).toBe('Remember budget\nCall Pat on Monday');
  });
});

async function open(name: string, page: DPage) {
  const { controller, state } = await import('../src/app/state');
  const { drawings } = await import('../src/draw/store');
  const pdf = await PDFDocument.create(); pdf.addPage([size.w, size.h]);
  const id = await controller.open(name, await pdf.save());
  drawings.load(id, new Map([[0, page]]));
  Object.assign(state, { activeDoc: id, workspace: 'edit', atStart: false, currentPage: 0 });
  return { id, drawings };
}

describe('Edit: a deck\'s speaker notes', () => {
  it('are in the strip under the slide, not on it, and typing there changes them', async () => {
    const { mountEdit, unmountEdit } = await import('../src/workspaces/edit');
    /* a slide read from a PowerPoint file (its pages say so before the deck is counted as one) */
    const { id, drawings } = await open('meeting.pdf', slide({ slide: 'ppt/slides/slide1.xml', notes: [{ id: 'DN:1', text: NOTES, x: 10, y: 10 }] }));
    const el = document.createElement('div'); document.body.append(el);
    /* (counted as a deck, as opening one does) */
    const { decks, state } = await import('../src/app/state'); decks.add(state.activeDoc!);
    mountEdit(el);
    const strip = el.querySelector<HTMLElement>('.slidenotes')!, ta = strip.querySelector('textarea')!;
    await vi.waitFor(() => expect(strip.hidden).toBe(false));
    expect(ta.value).toBe(NOTES);
    expect(el.querySelector('svg.ink')!.innerHTML).not.toContain('Remember budget');
    /* Edit PDF text is not offered over the slide's own boxes */
    expect(el.querySelector<HTMLElement>('[data-cmd="pdftext"]')!.hidden).toBe(true);
    /* New slide is on Home and Insert too, where a first-time user looks for it */
    expect(el.querySelector<HTMLElement>('[data-g="insert"] [data-pop="newslide"]')!.hidden).toBe(false);
    ta.focus(); ta.value = `${NOTES}\nBring the chart`; ta.dispatchEvent(new Event('input')); ta.blur();
    expect(drawings.page(id, 0).notes.map(n => n.text)).toEqual([`${NOTES}\nBring the chart`]);
    expect(el.querySelector('svg.ink')!.innerHTML).not.toContain('Bring the chart');
    /* (Edit loads its tracked-changes module as it opens: done before the test ends) */
    await import('../src/office/track');
    unmountEdit(); el.remove();
  });

  it('a save leaves Edit as it is, and a strip left behind or just drawn never takes the notes away', async () => {
    const { mountEdit, unmountEdit, keepsUp } = await import('../src/workspaces/edit');
    const { commitDrawings } = await import('../src/draw/commit'), { controller } = await import('../src/app/state');
    const { id, drawings } = await open('meeting.pdf', slide({ frames: [], slide: 'ppt/slides/slide1.xml', notes: [{ id: 'DN:1', text: NOTES, x: 10, y: 10 }] }));
    const el = document.createElement('div'); document.body.append(el);
    mountEdit(el);
    const ta = el.querySelector<HTMLTextAreaElement>('.slidenotes textarea')!;
    await vi.waitFor(() => expect(ta.value).toBe(NOTES));
    expect(keepsUp()).toBe(false);
    ta.focus(); ta.value = `${NOTES}!`; ta.dispatchEvent(new Event('input'));
    expect(await commitDrawings(id, 'editable', true)).toBe(true);
    expect(keepsUp()).toBe(true);
    expect(document.activeElement).toBe(ta);
    /* anything else that changes the pages draws Edit again */
    await controller.apply(id, { kind: 'x', label: 'x', run: async b => b.slice() });
    expect(keepsUp()).toBe(false);
    const next = document.createElement('div'); document.body.append(next);
    unmountEdit(); mountEdit(next);
    ta.dispatchEvent(new Event('blur'));
    const fresh = next.querySelector<HTMLTextAreaElement>('.slidenotes textarea')!;
    fresh.focus(); fresh.dispatchEvent(new Event('blur'));
    expect(drawings.page(id, 0).notes.map(n => n.text)).toEqual([`${NOTES}!`]);
    await vi.waitFor(() => expect(fresh.value).toBe(`${NOTES}!`));
    unmountEdit(); el.remove(); next.remove();
  });

  it('a PDF keeps its sticky notes on the page, Edit PDF text, and no notes strip', async () => {
    const { mountEdit, unmountEdit } = await import('../src/workspaces/edit');
    await open('plain.pdf', { ...emptyPage(), notes: [{ id: 'DN:p', text: 'Check this', x: 10, y: 10 }] });
    const el = document.createElement('div'); document.body.append(el);
    mountEdit(el);
    await vi.waitFor(() => expect(el.querySelector('svg.ink')!.innerHTML).toContain('Check this'));
    expect(el.querySelector<HTMLElement>('.slidenotes')!.hidden).toBe(true);
    expect(el.querySelector<HTMLElement>('[data-g="insert"] [data-pop="newslide"]')!.hidden).toBe(true);
    expect(el.querySelector<HTMLElement>('[data-cmd="pdftext"]')!.hidden).toBe(false);
    /* (Edit loads its tracked-changes module as it opens: done before the test ends) */
    await import('../src/office/track');
    unmountEdit(); el.remove();
  });
});
