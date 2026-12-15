// @vitest-environment happy-dom
/* A Word paragraph changed here keeps Word's own highlight (not shading of the same colour) and its hidden words. */
import { describe, it, expect } from 'vitest';
import { strFromU8 } from 'fflate';
import { safeUnzip, parseSafeXml } from '../src/formats/zip';
import { mergeDocx } from '../src/office/package';
import { docxToHtml, htmlToDocx } from '../src/office/docx-io';
import { docx, p, SECT_A4 } from './office-make';

const doc = (b: Uint8Array) => strFromU8(safeUnzip(b)['word/document.xml']);
const save = (o: Uint8Array, change: (h: string) => string) => { const d = docxToHtml(o); return mergeDocx(o, htmlToDocx(change(d.html), d.page, 'x', { keep: true, bases: d.bases })); };
const run = (t: string, rpr = '') => `<w:r>${rpr ? `<w:rPr>${rpr}</w:rPr>` : ''}<w:t xml:space="preserve">${t}</w:t></w:r>`;

describe('Word highlight saved back', () => {
  const o = () => docx(`<w:p>${run('Plain ')}${run('yellow', '<w:highlight w:val="yellow"/>')}${run(' and ')}${run('teal', '<w:shd w:val="clear" w:color="auto" w:fill="20B2AA"/>')}${run(' end')}</w:p>${p('Other')}${SECT_A4}`);
  it('a word highlighted in Word keeps w:highlight when another word of its paragraph changes', () => {
    const x = doc(save(o(), h => h.replace('Plain', 'Changed')));
    expect(x).toContain('Changed');
    expect(x).toMatch(/<w:highlight w:val="yellow"\/>(?:(?!<\/w:r>)[\s\S])*yellow<\/w:t>/);
    expect(x).not.toMatch(/w:fill="FFFF00"/);
    /* (a colour Word's highlighter does not have stays shading) */
    expect(x).toMatch(/<w:shd w:val="clear" w:color="auto" w:fill="20B2AA"\/>/);
    parseSafeXml(x);
  });
  it('the highlighted word itself changed keeps w:highlight, before the underline as the schema orders them', () => {
    const x = doc(save(docx(`<w:p>${run('mark me', '<w:u w:val="single"/><w:highlight w:val="green"/>')}</w:p>${SECT_A4}`), h => h.replace('mark me', 'marked')));
    expect(x).toMatch(/<w:highlight w:val="green"\/><w:u w:val="single"\/>(?:(?!<\/w:r>)[\s\S])*marked/);
    parseSafeXml(x);
  });
  it('a highlight chosen here in a standard colour is Word highlight, another colour shading', () => {
    const page = docxToHtml(o()).page;
    const x = doc(htmlToDocx('<p><span style="background-color:#00ffff">a</span> <span style="background-color:#123456">b</span></p>', page, 'x'));
    expect(x).toContain('<w:highlight w:val="cyan"/>');
    expect(x).toContain('w:fill="123456"');
  });
});

describe('Word hidden text saved back', () => {
  const o = () => docx(`<w:p>${run('visible ')}${run('internal draft', '<w:vanish/>')}</w:p><w:p>${run('Start ')}${run('secret', '<w:vanish/>')}${run(' middle words')}</w:p>${p('Final line')}${SECT_A4}`);
  it('editing the shown words keeps the hidden run at the end', () => {
    const x = doc(save(o(), h => h.replace('visible', 'shown')));
    expect(x).toContain('shown');
    expect(x).toMatch(/shown <\/w:t><\/w:r><w:r><w:rPr><w:vanish\/><\/w:rPr><w:t xml:space="preserve">internal draft<\/w:t><\/w:r><\/w:p>/);
    parseSafeXml(x);
  });
  it('hidden words between shown ones go back between the same words', () => {
    const x = doc(save(o(), h => h.replace('middle words', 'middle words changed')));
    const para = /<w:p>(?:(?!<\/w:p>)[\s\S])*secret(?:(?!<\/w:p>)[\s\S])*<\/w:p>/.exec(x)?.[0] ?? '';
    expect(para.indexOf('Start')).toBeLessThan(para.indexOf('secret'));
    expect(para.indexOf('secret')).toBeLessThan(para.indexOf('middle words changed'));
    expect(para).toMatch(/<w:vanish\/>(?:(?!<\/w:r>)[\s\S])*secret/);
    /* (once only) */
    expect(x.split('secret').length).toBe(2);
    parseSafeXml(x);
  });
  it('hidden words in a table cell stay when the table changes', () => {
    const cell = (inner: string) => `<w:tc><w:tcPr><w:tcW w:w="4000" w:type="dxa"/></w:tcPr><w:p>${inner}</w:p></w:tc>`;
    const t = `<w:tbl><w:tblPr><w:tblW w:w="0" w:type="auto"/></w:tblPr><w:tblGrid><w:gridCol w:w="4000"/><w:gridCol w:w="4000"/></w:tblGrid><w:tr>${cell(run('A1 ') + run('note', '<w:vanish/>'))}${cell(run('B1'))}</w:tr></w:tbl>`;
    const x = doc(save(docx(`${p('x')}${t}${p('y')}${SECT_A4}`), h => h.replace('B1', 'B1 changed')));
    expect(x).toContain('B1 changed');
    expect(x).toMatch(/<w:vanish\/>(?:(?!<\/w:r>)[\s\S])*note/);
    parseSafeXml(x);
  });
});
