// @vitest-environment happy-dom
import { it, expect } from 'vitest';
import { docxToHtml, htmlToDocx } from '../src/office/docx-io';
import { officeLosses } from '../src/office/losses';
import { docx } from './office-make';

const ruby = (base: string, guide: string) => `<w:r><w:ruby><w:rubyPr><w:rubyAlign w:val="center"/><w:hps w:val="10"/><w:hpsRaise w:val="18"/><w:hpsBaseText w:val="21"/><w:lid w:val="ja-JP"/></w:rubyPr><w:rt><w:r><w:t>${guide}</w:t></w:r></w:rt><w:rubyBase><w:r><w:t>${base}</w:t></w:r></w:rubyBase></w:ruby></w:r>`;

it('words with a phonetic guide over them (furigana) are kept, and the guide is named as left out', () => {
  const src = docx(`<w:p><w:r><w:t xml:space="preserve">私は</w:t></w:r>${ruby('漢字', 'かんじ')}<w:r><w:t>が好き</w:t></w:r></w:p>`);
  const a = docxToHtml(src), text = (h: string) => { const d = document.createElement('div'); d.innerHTML = h; return d.textContent; };
  expect(text(a.html)).toBe('私は漢字が好き');
  expect(officeLosses('a.docx', src)).toContain('phonetic guides');
  expect(text(docxToHtml(htmlToDocx(a.html, a.page, 't')).html)).toBe('私は漢字が好き');
});
