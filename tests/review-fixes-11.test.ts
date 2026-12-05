// @vitest-environment happy-dom
// From the 1.1 review: tracked undo never puts an old copy over later work; a crafted wildcard never stalls; tables
// and pivot tables with characters XML does not allow stay valid XML.
import { describe, it, expect } from 'vitest';
import { trackEdits, undoTracked } from '../src/office/track';
import { wildRx } from '../src/office/formula';
import { dropHandlers } from '../src/text/sanitize';

describe('tracked undo', () => {
  it('a change made with tracking off drops the tracked steps: Ctrl+Z goes to the browser, nothing is lost', () => {
    document.body.innerHTML = '<div id="root"><div class="ork-frame" contenteditable="true"><p>Hello</p></div></div>';
    const root = document.getElementById('root')!, box = root.querySelector<HTMLElement>('.ork-frame')!;
    let on = true; trackEdits(root, () => on);
    const t = box.querySelector('p')!.firstChild as Text, r = document.createRange(); r.setStart(t, 5); r.collapse(true);
    getSelection()!.removeAllRanges(); getSelection()!.addRange(r);
    t.dispatchEvent(new InputEvent('beforeinput', { inputType: 'insertText', data: ' world', bubbles: true, cancelable: true }));
    expect(box.innerHTML).toContain('world');
    on = false;
    box.querySelector('p')!.append(' and more typed later');
    box.dispatchEvent(new Event('input', { bubbles: true }));
    expect(undoTracked(root)).toBe(false);
    expect(box.innerHTML).toContain('and more typed later');
  });
  it('steps made while tracking are still undone one by one', () => {
    document.body.innerHTML = '<div id="root"><div class="ork-frame" contenteditable="true"><p>Hello</p></div></div>';
    const root = document.getElementById('root')!, box = root.querySelector<HTMLElement>('.ork-frame')!;
    trackEdits(root, () => true);
    const t = box.querySelector('p')!.firstChild as Text, r = document.createRange(); r.setStart(t, 5); r.collapse(true);
    getSelection()!.removeAllRanges(); getSelection()!.addRange(r);
    t.dispatchEvent(new InputEvent('beforeinput', { inputType: 'insertText', data: '!', bubbles: true, cancelable: true }));
    expect(box.textContent).toBe('Hello!');
    expect(undoTracked(root)).toBe(true);
    expect(box.textContent).toBe('Hello');
  });
});

describe('wildcards', () => {
  it('match as Excel does', () => {
    expect(wildRx('a*').test('Apple')).toBe(true); expect(wildRx('?b?').test('abc')).toBe(true); expect(wildRx('a~*').test('a*')).toBe(true);
    expect(wildRx('a~*').test('ab')).toBe(false); expect(wildRx('*x').test('abc')).toBe(false); expect(wildRx('*').test('')).toBe(true);
  });
  it('a crafted pattern never takes long', () => {
    const t0 = performance.now();
    expect(wildRx('*a*a*a*a*a*a*a*a*a*b').test('a'.repeat(5000))).toBe(false);
    expect(performance.now() - t0).toBeLessThan(500);
  });
  it('the sanitizer pre-pass reads a long run of unclosed tags once', () => {
    const t0 = performance.now();
    dropHandlers(' on' + '<a '.repeat(32000));
    expect(performance.now() - t0).toBeLessThan(500);
  });
});

describe('from the Word, PowerPoint and Notes tester', () => {
  it('a new document with a comment is a Word file Word can open (no namespace declared twice)', async () => {
    const { htmlToDocx } = await import('../src/office/docx-io');
    const { unzipSync, strFromU8 } = await import('fflate');
    const { parseSafeXml } = await import('../src/formats/zip');
    const b = htmlToDocx('<p><span data-c="a">word</span></p>', { w: 595, h: 842, margin: 72, comments: [{ id: 'a', author: 'A', html: '<p>note</p>' }] }, 'T');
    const xml = strFromU8(unzipSync(b)['word/comments.xml']);
    expect((xml.match(/xmlns:w14=/g) ?? []).length).toBe(1);
    expect(() => parseSafeXml(xml)).not.toThrow();
  });
  it('a section break read back adds no empty line', async () => {
    const { htmlToDocx, docxToHtml } = await import('../src/office/docx-io');
    const r = docxToHtml(htmlToDocx('<p>a</p><p data-break="1" data-sect="a4" data-sid="s1"><br></p><p>b</p>', { w: 595, h: 842, margin: 72, sects: { s1: {} } }, 'T'));
    expect((r.html.match(/<p\b/g) ?? []).length).toBe(3);
  });
  it('a changed slide keeps its SmartArt drawing', async () => {
    const { readFileSync } = await import('node:fs');
    const { unzipSync, strFromU8 } = await import('fflate');
    const { mergePptx } = await import('../src/office/package');
    const { pptxToSlides, slidesToPptx } = await import('../src/office/pptx-io');
    const o = new Uint8Array(readFileSync('tests/fixtures/office-corpus/full-deck.pptx')), z = unzipSync(o), { slides } = pptxToSlides(o);
    const relOf = (p: string) => p.replace('slides/', 'slides/_rels/') + '.rels';
    const i = slides.findIndex(p => p.slide && /diagramDrawing/.test(strFromU8(z[relOf(p.slide)] ?? new Uint8Array())));
    const own = <T extends { id: string }>(l: T[]) => l.filter(x => !/^(LY|KP)/.test(x.id));
    const plain = slides.map(p => ({ ...p, frames: own(p.frames), pics: own(p.pics), covers: own(p.covers), boxes: own(p.boxes), ink: own(p.ink) }));
    const m = unzipSync(mergePptx(o, slidesToPptx(plain, { w: 720, h: 540 }, 'x'), slides.map((p, k) => ({ slide: p.slide, changed: k === i }))));
    expect(strFromU8(m[relOf(slides[i].slide!)])).toMatch(/diagramDrawing/);
  });
  it('a new slide\'s prompts are not written as slide text', async () => {
    const { slidesToPptx } = await import('../src/office/pptx-io');
    const { unzipSync, strFromU8 } = await import('fflate');
    const page = { boxes: [], texts: [], notes: [], links: [], ink: [], tables: [], pics: [], covers: [], frames: [{ id: 'TF:a', x: 10, y: 10, w: 300, h: 40, html: '<p>Click to add a title</p>' }, { id: 'TF:b', x: 10, y: 60, w: 300, h: 40, html: '<p>Real words</p>' }] };
    const xml = strFromU8(unzipSync(slidesToPptx([page], { w: 720, h: 540 }, 'x'))['ppt/slides/slide1.xml']);
    expect(xml).not.toContain('Click to add a title'); expect(xml).toContain('Real words');
  });
});
