// @vitest-environment happy-dom
// Slides and Write to Office and back, 0.7.1 test findings: speaker notes, page breaks, Word's special characters,
// page numbers.
import { describe, it, expect } from 'vitest';
import { unzipSync, strFromU8, zipSync, strToU8 } from 'fflate';
import { slidesToPptx, pptxToSlides } from '../src/office/pptx-io';
import { htmlToDocx, docxToHtml } from '../src/office/docx-io';
import { officeLosses } from '../src/office/losses';
import { emptyPage, type DPage } from '../src/draw/model';

it('slide notes go out as speaker notes and come back (PT-002)', () => {
  const s1: DPage = { ...emptyPage(), boxes: [{ id: 'A', text: 'Start', shape: 'box', x: 200, y: 200, w: 120, h: 60 }] };
  const s2: DPage = { ...emptyPage(), boxes: [{ id: 'B', text: 'Shown', shape: 'box', x: 200, y: 200, w: 120, h: 60 }],
    notes: [{ id: 'N', text: 'Say this out loud: speaker note', x: 10, y: 10 }], texts: [{ id: 'T', text: 'on the notes layer only', x: 50, y: 500, layer: 'notes' }] };
  const bytes = slidesToPptx([s1, s2], { w: 960, h: 540 }, 'deck');
  const z = unzipSync(bytes), parts = Object.keys(z);
  expect(parts).toContain('ppt/notesSlides/notesSlide2.xml');
  expect(parts).toContain('ppt/notesMasters/notesMaster1.xml');
  expect(parts).not.toContain('ppt/notesSlides/notesSlide1.xml');
  expect(strFromU8(z['ppt/slides/slide2.xml'])).not.toContain('notes layer only');
  expect(strFromU8(z['[Content_Types].xml'])).toContain('/ppt/notesSlides/notesSlide2.xml');
  expect(strFromU8(z['ppt/presentation.xml'])).toContain('notesMasterIdLst');
  const back = pptxToSlides(bytes);
  expect(back.slides[1].notes.map(n => n.text)).toEqual(['Say this out loud: speaker note\non the notes layer only']);
  expect(back.slides[1].texts).toHaveLength(0);
  expect(officeLosses('deck.pptx', bytes)).not.toContain('speaker notes');
});

describe('Word files', () => {
  const W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"';
  const mk = (body: string) => zipSync({ 'word/document.xml': strToU8(`<?xml version="1.0"?><w:document ${W}><w:body>${body}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/></w:sectPr></w:body></w:document>`) });
  const paras = (html: string) => [...new DOMParser().parseFromString(html, 'text/html').querySelectorAll('p')].map(p => `${p.hasAttribute('data-break') ? '|' : ''}${p.textContent}`);
  it('a page break after a paragraph\'s words starts the next paragraph on a new page (PT-151)', () => {
    expect(paras(docxToHtml(mk('<w:p><w:r><w:t>Page one ends here</w:t></w:r><w:r><w:br w:type="page"/></w:r></w:p><w:p><w:r><w:t>Page two</w:t></w:r></w:p>')).html)).toEqual(['Page one ends here', '|Page two']);
    expect(paras(docxToHtml(mk('<w:p><w:r><w:t>One</w:t></w:r></w:p><w:p><w:r><w:br w:type="page"/><w:t>Two</w:t></w:r></w:p>')).html)).toEqual(['One', '|Two']);
  });
  it('keeps a carriage return, a non-breaking hyphen and a symbol (PT-152)', () => {
    const h = docxToHtml(mk('<w:p><w:r><w:t>line1</w:t><w:cr/><w:t>line2</w:t><w:sym w:font="Wingdings" w:char="F0FC"/></w:r></w:p><w:p><w:r><w:t>e</w:t><w:noBreakHyphen/><w:t>mail</w:t></w:r></w:p>')).html;
    expect(h).toMatch(/line1<br>line2✔/);
    expect(h).toContain('e‑mail');
  });
  it('page numbers come back as the setting, with no warning about footers (PT-458)', () => {
    const b = htmlToDocx('<p>x</p>', { w: 595.28, h: 841.89, margin: 72, numbers: true }, 'T');
    expect(docxToHtml(b).page.numbers).toBe(true);
    expect(officeLosses('x.docx', b)).not.toContain('headers and footers');
    expect(docxToHtml(htmlToDocx('<p>x</p>', { w: 595.28, h: 841.89, margin: 72 }, 'T')).page.numbers).toBeUndefined();
  });
});
