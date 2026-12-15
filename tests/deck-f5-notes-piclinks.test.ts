// @vitest-environment happy-dom
// Decks (owner, 2026-12-14): F5 starts the slideshow in a deck as in PowerPoint and never also reloads; a deck's PDF
// opened again is still a deck, so its sticky notes stay off its slides; a link on a picture alone in a .pptx is a
// link in the PDF too, and goes back into PowerPoint.
import { describe, it, expect, vi, beforeAll } from 'vitest';
import { unzipSync, zipSync, strFromU8 } from 'fflate';
import { PDFDocument, PDFArray, PDFDict, PDFName, PDFString, PDFHexString } from 'pdf-lib';
vi.hoisted(() => { (globalThis as Record<string, unknown>).Worker ??= class { postMessage() {} addEventListener() {} removeEventListener() {} terminate() {} onmessage = null; }; });
const H = vi.hoisted(() => ({ asked: 0 }));
vi.mock('../src/app/form', () => ({ ask: async () => { H.asked++; return false; } }));
/* (the slideshow's pages are never drawn here: there is no PDF engine in the tests) */
vi.mock('../src/app/state', async o => ({ ...(await o<typeof import('../src/app/state')>()), renderer: { sync: () => new Promise(() => {}) } }));
import { emptyPage, sanitizePage, type DPage } from '../src/draw/model';
import { saveDrawingsOp, emptyLayout, readDeckMark, readDrawings, readStored } from '../src/draw/pdf';
import { pptxToSlides, slidesToPptx } from '../src/office/pptx-io';
import { slideshowFrom, guardReload } from '../src/app/reload';
import { isDeck } from '../src/office/hidden-slides';
import { drawings } from '../src/draw/store';
import { decks, controller } from '../src/app/state';
import { present } from '../src/workspaces/present';

const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
const size = { w: 960, h: 540 };
const blank = async (n = 1) => { const d = await PDFDocument.create(); for (let i = 0; i < n; i++) d.addPage([size.w, size.h]); return d.save(); };
const key = (init: KeyboardEventInit) => new KeyboardEvent('keydown', { ...init, cancelable: true, bubbles: true });

beforeAll(() => { globalThis.fetch = (async () => new Response(new Uint8Array())) as typeof fetch; });

describe('F5 in a deck', () => {
  it('starts from the first slide, Shift+F5 from the slide shown; other keys are not the slideshow', () => {
    expect(slideshowFrom(key({ key: 'F5' }), 4)).toBe(0);
    expect(slideshowFrom(key({ key: 'F5', shiftKey: true }), 4)).toBe(4);
    expect(slideshowFrom(key({ key: 'F5', ctrlKey: true }), 4)).toBeNull();
    expect(slideshowFrom(key({ key: 'F5', altKey: true }), 4)).toBeNull();
    expect(slideshowFrom(key({ key: 'F11' }), 4)).toBeNull();
  });

  it('a key the shell took for the slideshow is not also a reload', async () => {
    let reloads = 0;
    /* (the shell's listener comes first and takes F5 for the show, as in shell.ts) */
    const shell = (e: KeyboardEvent) => { if (slideshowFrom(e, 0) !== null) e.preventDefault(); };
    addEventListener('keydown', shell);
    guardReload(() => ['Deck.pdf'], () => { reloads++; });
    dispatchEvent(key({ key: 'F5' }));
    dispatchEvent(key({ key: 'F5', shiftKey: true }));
    await new Promise(r => setTimeout(r, 0));
    expect(H.asked).toBe(0);
    expect(reloads).toBe(0);
    removeEventListener('keydown', shell);
    /* (in any other file F5 is still the reload key: with unsaved work it asks first) */
    dispatchEvent(key({ key: 'F5' }));
    await new Promise(r => setTimeout(r, 0));
    expect(H.asked).toBe(1);
  });

  it('the show keeps F5 to itself (no reload), and Esc ends it', async () => {
    const id = await controller.open('Deck.pdf', await blank(3));
    present({ docId: id, page: 1, notes: false });
    expect(document.querySelector('.present')).not.toBeNull();
    const f5 = key({ key: 'F5' });
    document.body.dispatchEvent(f5);
    expect(f5.defaultPrevented).toBe(true);
    expect(document.querySelector('.present')).not.toBeNull();
    document.body.dispatchEvent(key({ key: 'Escape' }));
    expect(document.querySelector('.present')).toBeNull();
  });
});

describe('a deck\'s PDF opened again', () => {
  const slide = (): DPage => ({ ...emptyPage(), frames: [{ id: 'TF:t', ph: 'title', x: 60, y: 30, w: 840, h: 60, html: '<p>Plan</p>' }], notes: [{ id: 'DN:1', text: 'Private', x: 0, y: 0 }] });

  it('carries the deck mark, without the notes; a plain drawing has no mark', async () => {
    const deck = await saveDrawingsOp(new Map([[0, slide()]]), 'editable', emptyLayout(), [], { slides: true }).run(await blank());
    expect(await readDeckMark(deck)).toBe(true);
    expect((await readDrawings(deck)).get(0)!.notes).toEqual([]);
    const plain = await saveDrawingsOp(new Map([[0, { ...emptyPage(), texts: [{ id: 'DT:1', text: 'Hi', x: 10, y: 10 }] }]]), 'editable', emptyLayout()).run(await blank());
    expect(await readDeckMark(plain)).toBe(false);
  });

  it('a blank deck (no drawing on any slide) keeps its mark: saved and opened again, it is still a deck', async () => {
    const out = await saveDrawingsOp(new Map([[0, emptyPage()], [1, emptyPage()]]), 'editable', emptyLayout(), [], { slides: true }).run(await blank(2));
    expect(await readDeckMark(out)).toBe(true);
    const plain = await saveDrawingsOp(new Map([[0, emptyPage()]]), 'editable', emptyLayout()).run(await blank());
    expect(await readDeckMark(plain)).toBe(false);
  });

  it('opening reads the drawings, states and deck mark from one reading of the PDF', async () => {
    const deck = await saveDrawingsOp(new Map([[0, slide()]]), 'editable', emptyLayout(), [], { slides: true }).run(await blank());
    const load = vi.spyOn(PDFDocument, 'load');
    const got = await readStored(deck);
    expect(load).toHaveBeenCalledTimes(1);
    load.mockRestore();
    expect(got.deck).toBe(true);
    expect(got.drawings.get(0)!.frames[0].ph).toBe('title');
    expect(got.states).toEqual([]);
    const actions = (await import('node:fs')).readFileSync('src/app/actions.ts', 'utf8');
    expect(actions).not.toMatch(/readDrawings\(|readStates\(|readDeckMark\(/);
  });

  it('is a deck: by the mark, or (saved before the mark, notes and all) by its slides\' placeholders or design', async () => {
    /* (an older save kept the notes in the file: its slides still say it is a deck, so they stay off the slides) */
    const old = await saveDrawingsOp(new Map([[0, slide()]]), 'editable', emptyLayout()).run(await blank());
    expect(await readDeckMark(old)).toBe(false);
    drawings.load('old-deck', await readDrawings(old));
    expect(drawings.page('old-deck', 0).notes.length).toBe(1);
    expect(isDeck('old-deck')).toBe(true);
    drawings.load('themed', new Map([[0, { ...emptyPage(), theme: { name: 'Plain', head: 'Arial', body: 'Arial', text: '#000000', accent: '#000000', bg: '#FFFFFF' } }]]));
    expect(isDeck('themed')).toBe(true);
    drawings.load('drawing', new Map([[0, { ...emptyPage(), notes: [{ id: 'DN:2', text: 'A note', x: 0, y: 0 }], frames: [{ id: 'TF:x', x: 0, y: 0, w: 100, h: 20, html: '<p>Text</p>' }] }]]));
    expect(isDeck('drawing')).toBe(false);
    decks.add('drawing');
    expect(isDeck('drawing')).toBe(true);
    decks.delete('drawing');
  });
});

/** The links on a PDF page: where each goes (a web address, or a page number) and its area. */
async function links(bytes: Uint8Array, page = 0) {
  const doc = await PDFDocument.load(bytes), annots = doc.getPage(page).node.lookup(PDFName.of('Annots')), refs = doc.getPages().map(p => p.ref.toString());
  if (!(annots instanceof PDFArray)) return [];
  return annots.asArray().map(r => doc.context.lookup(r)).filter((a): a is PDFDict => a instanceof PDFDict && a.get(PDFName.of('Subtype'))?.toString() === '/Link').map(a => {
    const act = a.lookup(PDFName.of('A')), uri = act instanceof PDFDict ? act.lookup(PDFName.of('URI')) : undefined, dest = a.lookup(PDFName.of('Dest'));
    return {
      to: uri instanceof PDFString || uri instanceof PDFHexString ? uri.decodeText() : dest instanceof PDFArray ? `page ${refs.indexOf(dest.get(0).toString()) + 1}` : '',
      rect: (a.lookup(PDFName.of('Rect')) as PDFArray).asArray().map(n => Math.round(Number(n.toString()))),
    };
  });
}

describe('a link on a picture', () => {
  const URL = 'https://example.com/logo';
  const deck = () => slidesToPptx([
    { ...emptyPage(), pics: [{ id: 'DP:a', x: 100, y: 50, w: 200, h: 100, src: PNG, href: URL }, { id: 'DP:b', x: 400, y: 300, w: 50, h: 40, src: PNG, href: '#page=2' }, { id: 'DP:c', x: 600, y: 300, w: 50, h: 40, src: PNG }] },
    { ...emptyPage(), texts: [{ id: 'DT:1', text: 'Two', x: 60, y: 60 }] },
  ], size, 'Deck');

  it('is written into PowerPoint and read back from it, web address and jump to a slide', () => {
    const z = unzipSync(deck()), xml = strFromU8(z['ppt/slides/slide1.xml']), rels = strFromU8(z['ppt/slides/_rels/slide1.xml.rels']);
    expect((xml.match(/<p:pic>.*?<\/p:pic>/g) ?? []).filter(p => p.includes('hlinkClick')).length).toBe(2);
    expect(rels).toContain(`Target="${URL}" TargetMode="External"`);
    expect(xml).toContain('action="ppaction://hlinksldjump"');
    const back = pptxToSlides(deck()).slides[0].pics.filter(p => !p.lock);
    expect(back.map(p => p.href)).toEqual([URL, '#page=2', undefined]);
  });

  it('is a link over the picture in the PDF', async () => {
    const pages = new Map([[0, pptxToSlides(deck()).slides[0]], [1, emptyPage()]]);
    const out = await saveDrawingsOp(pages, 'flatten', emptyLayout(), [], { slides: true }).run(await blank(2));
    const got = await links(out);
    /* (PDF space: y up from the page's foot; the picture's box is 100..300 across, 50..150 down from the top) */
    expect(got).toContainEqual({ to: URL, rect: [100, 390, 300, 490] });
    expect(got).toContainEqual({ to: 'page 2', rect: [400, 200, 450, 240] });
    expect(got.length).toBe(2);
  });

  it('only a web or mail address or a page of the file is kept from a saved drawing', () => {
    const pic = (href: string) => sanitizePage({ ...emptyPage(), pics: [{ id: 'p', x: 0, y: 0, w: 10, h: 10, src: PNG, href }] }).pics[0].href;
    expect(pic(URL)).toBe(URL);
    expect(pic('mailto:a@b.c')).toBe('mailto:a@b.c');
    expect(pic('#page=3')).toBe('#page=3');
    expect(pic('javascript:alert(1)')).toBeUndefined();
    for (const bad of ['JaVaScRiPt:alert(1)', ' javascript:alert(1)', 'vbscript:msgbox(1)', 'data:text/html,<script>alert(1)</script>', 'file:///C:/Windows/System32/calc.exe',
      'https://x.test/"><script>', 'https://x.test/a b', 'http:', '#page=', '#page=1;js', 'launch:calc', `https://x.test/${'a'.repeat(2100)}`]) expect(pic(bad), bad).toBeUndefined();
  });

  it('an unsafe or broken address never becomes a link: not in the PDF, not in PowerPoint', async () => {
    /* (in memory, as if every check before had been skipped) */
    const bad = ['javascript:alert(1)', 'file:///C:/x.exe', 'data:text/html,x', '#page=0', '#page=99', 'launch:calc'];
    const page: DPage = { ...emptyPage(), pics: bad.map((href, i) => ({ id: `DP:${i}`, x: 10 + i * 60, y: 10, w: 50, h: 50, src: PNG, href })) };
    const out = await saveDrawingsOp(new Map([[0, page]]), 'flatten', emptyLayout(), [], { slides: true }).run(await blank());
    expect(await links(out)).toEqual([]);
    const z = unzipSync(slidesToPptx([page], size, 'Deck'));
    expect(strFromU8(z['ppt/slides/slide1.xml'])).not.toContain('hlinkClick');
    const rels = z['ppt/slides/_rels/slide1.xml.rels'] ? strFromU8(z['ppt/slides/_rels/slide1.xml.rels']) : '';
    for (const b of ['javascript', 'file:', 'data:', 'launch']) expect(rels).not.toContain(b);
  });

  it('a PowerPoint link to an unsafe address, or to a slide that is not there, is not read', () => {
    const z = unzipSync(deck());
    const rels = strFromU8(z['ppt/slides/_rels/slide1.xml.rels']);
    for (const bad of ['javascript:alert(1)', 'file:///C:/x.exe', 'vbscript:x']) {
      z['ppt/slides/_rels/slide1.xml.rels'] = new TextEncoder().encode(rels.replace(URL, bad));
      expect(pptxToSlides(zipSync(z)).slides[0].pics.filter(p => !p.lock).map(p => p.href)[0], bad).toBeUndefined();
    }
  });
});
