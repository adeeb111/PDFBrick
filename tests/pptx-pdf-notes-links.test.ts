// @vitest-environment happy-dom
// A PowerPoint deck saved as a PDF: its speaker notes are the presenter's own and never printed on the slides (they
// were drawn as a sticky note over the slide's title), and a web link on a slide stays a link the reader can click.
import { it, expect, beforeAll } from 'vitest';
import fs from 'fs';
import { unzipSync, strFromU8 } from 'fflate';
import { PDFDocument, PDFArray, PDFDict, PDFName, PDFRawStream, PDFString, PDFHexString, decodePDFRawStream } from 'pdf-lib';
import { emptyPage, type DPage } from '../src/draw/model';
import { saveDrawingsOp, emptyLayout, webAreas, type TextLayout } from '../src/draw/pdf';
import { pptxToSlides, slidesToPptx } from '../src/office/pptx-io';

beforeAll(async () => {
  const { setSubsetWasm } = await import('../src/text/embed');
  const w = fs.readFileSync('node_modules/harfbuzzjs/dist/harfbuzz-subset.wasm');
  setSubsetWasm(w.buffer.slice(w.byteOffset, w.byteOffset + w.byteLength) as ArrayBuffer);
  globalThis.fetch = (async (u: string) => new Response(fs.readFileSync(`public/fonts/${String(u).split('/').pop()}`))) as typeof fetch;
});

const URL = 'https://example.com/plan';
const NOTES = 'Private: mention the budget cut';
const size = { w: 960, h: 540 };

/** A one-slide deck with a title, a web link on its words and speaker notes, written as PowerPoint and read back. */
function deck(): DPage {
  const page: DPage = { ...emptyPage(), frames: [
    { id: 'TF:t', ph: 'title', x: 60, y: 30, w: 840, h: 60, html: '<p style="font-size:40px">Quarterly plan</p>' },
    { id: 'TF:b', ph: 'body', x: 60, y: 140, w: 840, h: 40, html: `<p>See <a href="${URL}">the full plan</a> online</p>` },
  ], notes: [{ id: 'DN:1', text: NOTES, x: 0, y: 0 }] };
  const file = slidesToPptx([page], size, 'Deck');
  const z = unzipSync(file);
  expect(Object.keys(z).some(k => /^ppt\/notesSlides\/notesSlide1\.xml$/.test(k))).toBe(true);
  expect(strFromU8(z['ppt/slides/slide1.xml'])).toContain('hlinkClick');
  const back = pptxToSlides(file).slides[0];
  expect(back.notes.map(n => n.text)).toEqual([NOTES]);
  expect(back.frames.some(f => f.html.includes(`href="${URL}"`))).toBe(true);
  return back;
}

/** Every content stream of the first page, decoded, as text. */
async function content(bytes: Uint8Array): Promise<string> {
  const doc = await PDFDocument.load(bytes), c = doc.getPage(0).node.lookup(PDFName.of('Contents'));
  const refs = c instanceof PDFArray ? c.asArray() : [doc.getPage(0).node.get(PDFName.of('Contents'))];
  return refs.map(r => { const s = doc.context.lookup(r); return s instanceof PDFRawStream ? new TextDecoder('latin1').decode(decodePDFRawStream(s).decode()) : ''; }).join('\n');
}

/** The web links on the first page: their addresses and areas. */
async function webLinks(bytes: Uint8Array) {
  const doc = await PDFDocument.load(bytes), annots = doc.getPage(0).node.lookup(PDFName.of('Annots'));
  if (!(annots instanceof PDFArray)) return [];
  return annots.asArray().map(r => doc.context.lookup(r)).filter((a): a is PDFDict => a instanceof PDFDict && a.get(PDFName.of('Subtype'))?.toString() === '/Link').map(a => {
    const act = a.lookup(PDFName.of('A')), uri = act instanceof PDFDict ? act.lookup(PDFName.of('URI')) : undefined;
    return { uri: uri instanceof PDFString || uri instanceof PDFHexString ? uri.decodeText() : '', rect: (a.lookup(PDFName.of('Rect')) as PDFArray).asArray().map(n => Number(n.toString())) };
  });
}

/** Whether the page writes these words (a standard font writes them as hex codes). */
const writes = (c: string, words: string) => c.toLowerCase().includes(`<${Buffer.from(words, 'latin1').toString('hex')}>`) || c.includes(`(${words})`);

const blank = async () => { const d = await PDFDocument.create(); d.addPage([size.w, size.h]); return d.save(); };

it('speaker notes are not drawn on a deck\'s slides, a plain drawing\'s sticky notes still are', async () => {
  const page = deck(), pages = new Map([[0, page]]);
  /* (no embedded fonts: the words a drawing writes are then plain text in the page, easy to look for) */
  const layout = emptyLayout();
  const slides = await content(await saveDrawingsOp(pages, 'flatten', layout, [], { slides: true }).run(await blank()));
  const drawing = await content(await saveDrawingsOp(pages, 'flatten', layout).run(await blank()));
  const line = 'Private: mention the';
  expect(writes(drawing, line)).toBe(true);
  expect(writes(slides, line)).toBe(false);
  /* (the sticky note's yellow is not painted either) */
  const yellow = /1 0\.95\d* 0\.76\d* rg/;
  expect(drawing).toMatch(yellow);
  expect(slides).not.toMatch(yellow);
});

it('what was put on the notes layer of a slide is not drawn either', async () => {
  const page: DPage = { ...emptyPage(), texts: [{ id: 'DT:s', text: 'Shown words', x: 60, y: 60 }, { id: 'DT:n', text: 'Layer secret', x: 60, y: 100, layer: 'notes' }] };
  const out = await content(await saveDrawingsOp(new Map([[0, page]]), 'editable', emptyLayout(), [], { slides: true }).run(await blank()));
  expect(writes(out, 'Shown words')).toBe(true);
  expect(writes(out, 'Layer secret')).toBe(false);
});

/** The slide's text boxes laid out as the app's browser lays them (text/layout.ts: each word placed, the words of a link
 *  carrying its address); happy-dom places nothing, so the words are put where a browser would put them. */
function laidOut(page: DPage, link = true): TextLayout {
  const layout = emptyLayout(), font = 'Carlito|400';
  layout.fonts.set(font, { bytes: new Uint8Array(fs.readFileSync('public/fonts/Carlito-Regular.ttf')), fakeBold: false, fakeItalic: false });
  for (const f of page.frames) {
    const words = (f.html.replace(/<[^>]+>/g, '').match(/\S+/g) ?? []), linked = link && /href=/.test(f.html) ? ['the', 'full', 'plan'] : [];
    let x = f.x;
    layout.frames.set(f.id, words.map(s => { const w = s.length * 9, run = { t: 'run' as const, id: f.id, x, y: f.y + 24, s, size: 18, color: '#16181D', font, fit: w, ...(linked.includes(s) ? { href: URL, w } : {}) }; x += w + 5; return run; }));
  }
  return layout;
}

it('a deck saved as a PDF keeps its title, leaves out the notes and keeps the web link over its words', async () => {
  const page = deck(), pages = new Map([[0, page]]);
  const out = await saveDrawingsOp(pages, 'editable', laidOut(page), [], { slides: true }).run(await blank());
  const links = await webLinks(out);
  expect(links.map(l => l.uri)).toEqual([URL]);
  /* (one area over "the full plan" in the body, below the title: in PDF space, y counted up from the page's bottom) */
  const body = page.frames.find(f => f.html.includes('href'))!, [x1, y1, x2, y2] = links[0].rect;
  /* ("See " before it: 3 letters of 9 pt and a 5 pt gap; then "the full plan": 3, 4 and 4 letters with two gaps) */
  expect(x1).toBeCloseTo(body.x + 3 * 9 + 5, 3);
  expect(x2).toBeCloseTo(body.x + 3 * 9 + 5 + 3 * 9 + 5 + 4 * 9 + 5 + 4 * 9, 3);
  expect(y1).toBeGreaterThan(540 - (body.y + 24 + 18 * 0.3) - 0.01); expect(y2).toBeLessThan(540 - body.y);
  /* (the title's and the body's words are drawn, and no sticky note) */
  const c = await content(out);
  expect((c.match(/\bTJ\b|\bTj\b/g) ?? []).length).toBeGreaterThanOrEqual(9);
  expect(writes(c, 'Private: mention the')).toBe(false);
  expect(c).not.toMatch(/1 0\.95\d* 0\.76\d* rg/);
  /* saved again: the link is replaced, never doubled */
  const again = await saveDrawingsOp(pages, 'editable', laidOut(page), [], { slides: true }).run(out);
  expect((await webLinks(again)).map(l => l.uri)).toEqual([URL]);
  /* and once the link is gone from the slide, so is its annotation */
  expect(await webLinks(await saveDrawingsOp(pages, 'editable', laidOut(page, false), [], { slides: true }).run(again))).toEqual([]);
}, 60_000);

it('the words of one link on one line make one area', () => {
  const run = (x: number, y: number, href?: string) => ({ t: 'run' as const, id: 'F', x, y, s: 'w', size: 10, color: '#000', font: 'f', w: 20, ...(href ? { href } : {}) });
  const a = webAreas([run(10, 50, URL), run(32, 50, URL), run(60, 50), run(10, 70, URL)]);
  expect(a.map(r => [r.x1, r.x2, r.y1])).toEqual([[10, 52, 50 - 9.5], [10, 30, 70 - 9.5]]);
});

/** Every stream of the file, unpacked, and its other objects as written: all that a person could dig out of it. */
async function everything(bytes: Uint8Array): Promise<string> {
  const doc = await PDFDocument.load(bytes), out: string[] = [];
  for (const [, o] of doc.context.enumerateIndirectObjects()) {
    if (o instanceof PDFRawStream) { try { out.push(new TextDecoder().decode(decodePDFRawStream(o).decode())); } catch { out.push(new TextDecoder('latin1').decode(o.contents)); } }
    else out.push(o.toString());
  }
  return out.join('\n');
}

it('a deck saved as a PDF that can be changed again keeps no trace of its speaker notes, also not in its undo states (owner 2026-12-14)', async () => {
  const page = deck(), states = [{ id: 's1', at: 1, label: 'Moved', pages: [[0, page]] as [number, DPage][] }];
  const out = await saveDrawingsOp(new Map([[0, page]]), 'editable', emptyLayout(), states, { slides: true }).run(await blank());
  const all = await everything(out);
  expect(all).not.toContain('budget cut');
  /* (a plain drawing's sticky notes are its own, kept with it to change again) */
  const plain = await saveDrawingsOp(new Map([[0, deck()]]), 'editable', emptyLayout(), []).run(await blank());
  expect(await everything(plain)).toContain('budget cut');
});
