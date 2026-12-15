// @vitest-environment happy-dom
/* A Word run with a double strike keeps it when its paragraph is changed here (it came back as a single strike). */
import { describe, it, expect } from 'vitest';
import { strFromU8 } from 'fflate';
import { safeUnzip, parseSafeXml } from '../src/formats/zip';
import { mergeDocx } from '../src/office/package';
import { docxToHtml, htmlToDocx } from '../src/office/docx-io';
import { docx, SECT_A4 } from './office-make';

const doc = (b: Uint8Array) => strFromU8(safeUnzip(b)['word/document.xml']);
const save = (o: Uint8Array, change: (h: string) => string) => { const d = docxToHtml(o); return mergeDocx(o, htmlToDocx(change(d.html), d.page, 'x', { keep: true, bases: d.bases })); };
const run = (t: string, rpr = '') => `<w:r>${rpr ? `<w:rPr>${rpr}</w:rPr>` : ''}<w:t xml:space="preserve">${t}</w:t></w:r>`;
/* the run properties of the run holding these words */
const rprOf = (x: string, words: string) => x.match(new RegExp(`<w:r>(?:(?!</w:r>)[\\s\\S])*?<w:rPr>((?:(?!</w:r>)[\\s\\S])*?)</w:rPr>(?:(?!</w:r>)[\\s\\S])*${words}`))?.[1] ?? '';

describe('Word double strike', () => {
  const o = () => docx(`<w:p>${run('Plain ')}${run('double_strike ', '<w:dstrike/>')}${run('single ', '<w:strike/>')}${run('both', '<w:dstrike/><w:u w:val="dotted"/>')}</w:p>${SECT_A4}`);

  it('shows as a double line through', () => {
    const h = docxToHtml(o()).html;
    expect(h).toMatch(/text-decoration-line:line-through;text-decoration-style:double">double_strike /);
  });

  it('is written back as a double strike when its paragraph changes, and a single strike stays single', () => {
    const x = doc(save(o(), h => h.replace('Plain', 'Changed')));
    expect(x).toContain('Changed');
    expect(rprOf(x, 'double_strike')).toContain('<w:dstrike/>');
    expect(rprOf(x, 'double_strike')).not.toContain('<w:strike/>');
    expect(rprOf(x, 'single')).toContain('<w:strike/>');
    expect(rprOf(x, 'single')).not.toContain('dstrike');
    parseSafeXml(x);
  });

  it('beside an underline of another kind keeps both as they were', () => {
    const x = doc(save(o(), h => h.replace('Plain', 'Changed')));
    expect(rprOf(x, 'both')).toContain('<w:dstrike/>');
    expect(rprOf(x, 'both')).toContain('<w:u w:val="dotted"/>');
  });

  it('a double line through typed here is a double strike in Word', () => {
    const page = docxToHtml(o()).page;
    const x = doc(htmlToDocx('<p><span style="text-decoration-line:line-through;text-decoration-style:double">gone</span> <s>out</s></p>', page, 'x'));
    expect(rprOf(x, 'gone')).toContain('<w:dstrike/>');
    expect(rprOf(x, 'gone')).not.toContain('<w:u ');
    expect(rprOf(x, 'out')).toContain('<w:strike/>');
  });
});
