// @vitest-environment happy-dom
// Word's text columns, page borders, line numbers and drop caps: named when a file opens; a drop cap's letter stays
// with its paragraph.
import { it, expect } from 'vitest';
import { docxToHtml, htmlToDocx } from '../src/office/docx-io';
import { mergeDocx } from '../src/office/package';
import { officeLosses, keptOnSave } from '../src/office/losses';
import { docx, p } from './office-make';

const MAR = '<w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" w:header="708" w:footer="708" w:gutter="0"/>';
const sect = (x: string) => `<w:sectPr><w:pgSz w:w="11906" w:h="16838"/>${MAR}${x}<w:docGrid w:linePitch="360"/></w:sectPr>`;
const DROP = '<w:p><w:pPr><w:keepNext/><w:framePr w:dropCap="drop" w:lines="3" w:wrap="around" w:vAnchor="text" w:hAnchor="text"/><w:spacing w:after="0" w:line="827" w:lineRule="exact"/><w:textAlignment w:val="baseline"/></w:pPr><w:r><w:rPr><w:position w:val="-10"/><w:sz w:val="110"/></w:rPr><w:t>D</w:t></w:r></w:p><w:p><w:r><w:t xml:space="preserve">rop cap paragraph.</w:t></w:r></w:p>';
const text = (h: string) => { const d = document.createElement('div'); d.innerHTML = h; return [...d.querySelectorAll('p')].map(e => e.textContent); };

it('text columns, page borders and line numbers are named, and kept when saved back into the Word file', () => {
  const two = docx(p('a') + sect('<w:cols w:num="2" w:space="708"/>'));
  const borders = docx(p('a') + sect('<w:pgBorders><w:top w:val="single" w:sz="4" w:space="24" w:color="auto"/></w:pgBorders><w:cols w:space="708"/>'));
  const lines = docx(p('a') + sect('<w:lnNumType w:countBy="1"/><w:cols w:space="708"/>'));
  expect(officeLosses('a.docx', two)).toEqual(['text columns']);
  expect(officeLosses('a.docx', borders)).toEqual(['page borders']);
  expect(officeLosses('a.docx', lines)).toEqual(['line numbers']);
  expect(officeLosses('a.docx', docx(p('a') + sect('<w:cols w:space="708"/>')))).toEqual([]);
  expect(officeLosses('a.docx', docx(p('a') + sect('<w:cols w:num="1" w:space="708"/>')))).toEqual([]);
  expect(keptOnSave('a.docx', ['text columns', 'page borders', 'line numbers']).lost).toEqual([]);
});

it('a drop cap is named, and its letter stays at the start of its paragraph', () => {
  const src = docx(DROP + p('Next.'));
  expect(officeLosses('a.docx', src)).toEqual(['drop caps']);
  const a = docxToHtml(src);
  expect(text(a.html)).toEqual(['Drop cap paragraph.', 'Next.']);
  expect(text(docxToHtml(htmlToDocx(a.html, a.page, 't')).html)).toEqual(['Drop cap paragraph.', 'Next.']);
  const kept = docxToHtml(mergeDocx(src, htmlToDocx(a.html, a.page, 'x', { keep: true, bases: a.bases })));
  expect(text(kept.html)).toEqual(['Drop cap paragraph.', 'Next.']);
});
