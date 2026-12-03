// @vitest-environment happy-dom
/* 1.1 Part 8, tester R: saving again and again changes nothing more, and notes added to a slide are kept. */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { strFromU8 } from 'fflate';
import { safeUnzip } from '../src/formats/zip';
import { mergeDocx, mergePptx } from '../src/office/package';
import { docxToHtml, htmlToDocx } from '../src/office/docx-io';
import { pptxToSlides, slidesToPptx } from '../src/office/pptx-io';
import type { DPage } from '../src/draw/model';

const load = (f: string) => new Uint8Array(readFileSync(join(__dirname, 'fixtures/office-corpus', f)));
const s = (b: Uint8Array, n: string) => { const p = safeUnzip(b)[n]; return p ? strFromU8(p) : ''; };
/** Saved here as Ctrl+S does: read, written, laid into the file it came from. */
const saveWord = (b: Uint8Array) => { const d = docxToHtml(b); return mergeDocx(b, htmlToDocx(d.html, d.page, 'x'), {}); };
const paras = (b: Uint8Array) => (s(b, 'word/document.xml').match(/<w:p\b/g) ?? []).length;
const savePpt = (o: Uint8Array, pages: DPage[], changed: (i: number) => boolean) => {
  const own = <T extends { id: string }>(l: T[]) => l.filter(x => !/^(LY|KP|CV:bg)/.test(x.id));
  return mergePptx(o, slidesToPptx(pages.map(p => (p.slide ? { ...p, covers: own(p.covers), pics: own(p.pics), frames: own(p.frames), boxes: own(p.boxes), ink: own(p.ink) } : p)), { w: 720, h: 540 }, 'x'), pages.map((p, i) => ({ slide: p.slide, changed: changed(i) })));
};

describe('Word saved again and again', () => {
  for (const f of ['comment-bodylevel.docx', 'report-headers-footnotes.docx', 'text-box.docx', 'two-boxes.docx', 'text-boxes-group.docx']) {
    it(`${f}: no paragraph more each time`, () => {
      const a = saveWord(load(f)), b = saveWord(a), c = saveWord(b);
      expect(paras(c)).toBe(paras(b));
    });
  }
  it('pictures are not copied again on every save', () => {
    const a = saveWord(load('pictures.docx')), b = saveWord(a), c = saveWord(b);
    const media = (x: Uint8Array) => Object.keys(safeUnzip(x)).filter(n => n.startsWith('word/media/')).length;
    expect(media(c)).toBe(media(load('pictures.docx')));
  });
  it('the file\'s own paragraph and table styles stay', () => {
    expect(s(saveWord(load('toc.docx')), 'word/document.xml')).toMatch(/<w:pStyle w:val="TOCHeading"\/>/);
    expect(s(saveWord(load('report-headers-footnotes.docx')), 'word/document.xml')).toMatch(/<w:tblStyle w:val="TableGrid"\/>/);
  });
});

describe('PowerPoint notes added here', () => {
  it('are read again after saving, and not wiped by the next save', () => {
    const o = load('deck.pptx'), { slides } = pptxToSlides(o);
    const i = slides.findIndex(p => !p.notes.length);
    slides[i].notes = [{ id: 'DN:x', text: 'Added here', x: 10, y: 10 }];
    const a = savePpt(o, slides, k => k === i);
    const back = pptxToSlides(a).slides;
    expect(back[i].notes.map(n => n.text).join(' ')).toContain('Added here');
    const b = savePpt(a, back, () => false);
    expect(pptxToSlides(b).slides[i].notes.map(n => n.text).join(' ')).toContain('Added here');
  });
  it('in a deck with no notes master: one is added, and the notes kept', () => {
    const o = load('chart-deck.pptx'), { slides } = pptxToSlides(o);
    expect(Object.keys(safeUnzip(o)).some(n => n.startsWith('ppt/notesMasters/'))).toBe(false);
    slides[0].notes = [{ id: 'DN:y', text: 'First notes', x: 10, y: 10 }];
    const a = savePpt(o, slides, k => k === 0);
    expect(s(a, 'ppt/presentation.xml')).toMatch(/<p:sldMasterIdLst>[\s\S]*<\/p:sldMasterIdLst><p:notesMasterIdLst><p:notesMasterId r:id="[^"]+"\/><\/p:notesMasterIdLst>/);
    expect(pptxToSlides(a).slides[0].notes.map(n => n.text).join(' ')).toContain('First notes');
  });
});
