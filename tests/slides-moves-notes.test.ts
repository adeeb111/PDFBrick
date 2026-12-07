// @vitest-environment happy-dom
// Slides moved, taken out or copied keep their numbers and sections right; speaker notes keep their look; a document made
// into slides loses nothing; numbers with a decimal comma are numbers.
import { describe, it, expect } from 'vitest';
import { unzipSync, zipSync, strFromU8, strToU8 } from 'fflate';
import { drawings } from '../src/draw/store';
import { emptyPage, type DPage } from '../src/draw/model';
import { footerFrames, distribute } from '../src/office/slide-tools';
import { slideSig } from '../src/office/origin';
import { pptxToSlides, slidesToPptx } from '../src/office/pptx-io';
import { mergePptx } from '../src/office/package';
import { cellNumber, linesToRows, deckFromHtml } from '../src/text/make';
import { checkSlides } from '../src/workspaces/slide-check';

const size = { w: 960, h: 540 };
const slide = (n: number, more: Partial<DPage> = {}): DPage => ({ ...emptyPage(), frames: [{ id: `TF:${n}`, x: 50, y: 50, w: 300, h: 40, html: `<p>Slide ${n}</p>` }, ...footerFrames('Foot', true, n, size)], ...more });
const number = (p: DPage) => /data-field="page"[^>]*>(\d+)</.exec(p.frames.find(f => f.id.startsWith('FT:n'))!.html)![1];

describe('slides moved and taken out', () => {
  it('the numbers follow, and a section goes on from the next slide', () => {
    drawings.changeMany('d1', [0, 1, 2, 3], (p, i) => Object.assign(p, slide(i + 1, i === 1 ? { section: 'Middle' } : {})));
    drawings.remap('d1', [0, -1, 1, 2]);
    const all = drawings.allPages('d1');
    expect([0, 1, 2].map(i => number(all.get(i)!))).toEqual(['1', '2', '3']);
    expect(all.get(1)!.section).toBe('Middle'); expect(all.get(2)!.section).toBeUndefined();
  });
  it('a new number, section or rehearsed time is no change to the slide itself (its animations stay)', () => {
    const a = { ...slide(2), slide: 's' }, b = structuredClone(a); b.section = 'X'; b.secs = 9;
    b.frames.forEach(f => { f.html = f.html.replace('>2<', '>3<'); });
    expect(slideSig(b)).toBe(slideSig(a));
    b.frames[0].html = '<p>Other</p>'; expect(slideSig(b)).not.toBe(slideSig(a));
  });
  it('footer and number come back from the file as footer and number, the number one PowerPoint keeps right', () => {
    const b = slidesToPptx([slide(1), slide(2)], size, 'x');
    expect(strFromU8(unzipSync(b)['ppt/slides/slide2.xml'])).toMatch(/<a:fld id="\{[^"]+\}" type="slidenum">[\s\S]*?<a:t>2<\/a:t><\/a:fld>/);
    const back = pptxToSlides(b).slides[1];
    expect(back.frames.filter(f => f.id.startsWith('FT:')).map(f => f.id.slice(0, 4)).sort()).toEqual(['FT:n', 'FT:t']);
    expect(number(back)).toBe('2');
  });
  it('a transition keeps its length and its way', () => {
    const b = slidesToPptx([{ ...slide(1), transition: { kind: 'split', dir: 'l', ms: 2300 } }, { ...slide(2), transition: { kind: 'split', dir: 'u', ms: 500 } }], size, 'x');
    expect(pptxToSlides(b).slides.map(s => s.transition)).toEqual([{ kind: 'split', dir: 'l', ms: 2300 }, { kind: 'split', dir: 'u', ms: 500 }]);
  });
  it('one wide item among several is still spaced', () => {
    const r = [{ x: 0, y: 0, w: 100, h: 1 }, { x: 10, y: 0, w: 10, h: 1 }, { x: 40, y: 0, w: 10, h: 1 }, { x: 60, y: 0, w: 10, h: 1 }];
    distribute(r, true); expect(r.map(q => q.x)).toEqual([0, 10, 35, 60]);
  });
});

describe('speaker notes', () => {
  const deck = (xml: (s: string) => string) => { const z = unzipSync(slidesToPptx([{ ...slide(1), notes: [{ id: 'DN:1', text: 'One\nTwo\nThree', x: 0, y: 0 }] }], size, 'x')); const n = 'ppt/notesSlides/notesSlide1.xml'; z[n] = strToU8(xml(strFromU8(z[n]))); return zipSync(z); };
  const notesAfter = (o: Uint8Array, text: string) => { const { slides } = pptxToSlides(o); slides[0].notes[0].text = text; const m = mergePptx(o, slidesToPptx(slides, size, 'x'), slides.map(p => ({ slide: p.slide, changed: false }))); return { xml: strFromU8(unzipSync(m)['ppt/notesSlides/notesSlide1.xml']), back: pptxToSlides(m).slides[0].notes[0]?.text }; };
  it('one word changed: the other lines as they were, the changed one in its look', () => {
    const o = deck(s => s.replace(/<a:rPr lang="en-US"\/>(?=<a:t>(?:One|Two))/g, '<a:rPr lang="en-US" b="1" sz="2000"/>'));
    const r = notesAfter(o, 'One\nTwo!\nThree');
    expect(r.back).toBe('One\nTwo!\nThree');
    expect(r.xml).toMatch(/b="1" sz="2000"\/><a:t>One</); expect(r.xml).toMatch(/b="1" sz="2000"\/><a:t>Two!</);
  });
  it('a body without its type is still the notes', () => {
    expect(notesAfter(deck(s => s.replace('type="body" ', '')), 'New').back).toBe('New');
  });
});

describe('made from text', () => {
  it('numbers as people write them', () => {
    expect(['1,5', '1.200,50', '1,200', '1,200.5', '-3,25', '$4', '12%', 'x', '1,2,3'].map(c => cellNumber(c))).toEqual([1.5, 1200.5, 1200, 1200.5, -3.25, 4, 12, null, null]);
  });
  it('a cell in quotes keeps its comma', () => {
    expect(linesToRows(['"Smith, John",4,', 'a, b ,"say ""hi"""'])).toEqual([['Smith, John', '4', ''], ['a', 'b', 'say "hi"']]);
  });
  it('a long section goes on over the next slides; nothing is left out', () => {
    const paras = Array.from({ length: 60 }, (_, i) => `<p>Line ${i} ${'word '.repeat(40)}</p>`).join('');
    const deck = deckFromHtml(`<p>Intro ${'x '.repeat(3000)}</p><p>More intro</p><h1>Title</h1><h2>Long</h2>${paras}<p><span style="color: rgb(255, 0, 0); font-size: 9px">Red</span></p>`);
    const text = deck.map(p => p.frames.map(f => f.html).join('')).join('');
    for (let i = 0; i < 60; i++) expect(text).toContain(`Line ${i} `);
    expect(text).toContain('More intro'); expect(text).toMatch(/color: ?(rgb\(255, 0, 0\)|#ff0000)/i); expect(text).not.toContain('9px');
    expect(deck.filter(p => p.frames[0].html.includes('>Long<')).length).toBeGreaterThan(1);
  });
  it('only small headings: a slide for each', () => { expect(deckFromHtml('<h4>A</h4><p>x</p><h5>B</h5>')).toHaveLength(2); });
});

describe('check slides', () => {
  const find = (p: Partial<DPage>) => checkSlides([{ ...emptyPage(), ...p }], () => size).map(i => i.kind);
  const f = (id: string, html: string, fill?: string) => ({ id, x: 100, y: 100, w: 200, h: 50, html, ...(fill ? { fill } : {}) });
  it('light words over a dark text box read well', () => { expect(find({ frames: [f('TF:a', '', '#111111'), f('TF:b', '<p style="font-size:24px;color:#FFFFFF">Hi</p>')] })).not.toContain('contrast'); });
  it('small grey words need more contrast than large ones', () => {
    expect(find({ frames: [f('TF:a', '<p style="font-size:14px;color:#888888">Hi</p>')] })).toContain('contrast');
    expect(find({ frames: [f('TF:a', '<p style="font-size:28px;color:#888888">Hi</p>')] })).not.toContain('contrast');
  });
  it('a table off the slide or in small text is said', () => { expect(find({ tables: [{ id: 'TB:a', x: 900, y: 10, cols: [100, 100], rows: [['a', 'b']], header: false, fs: 8 }] })).toEqual(['off', 'small']); });
});
