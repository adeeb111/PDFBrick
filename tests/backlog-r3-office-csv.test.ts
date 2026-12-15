// @vitest-environment happy-dom
import { describe, it, expect } from 'vitest';
import { csvSafe, readTable } from '../src/office/delimited';
import { docxToHtml } from '../src/office/docx-io';
import { docx, SECT_A4 } from './office-make';

/* H3-15 T104-1 T91-2: the CSV guard */
describe('CSV guard', () => {
  it('quotes a formula after spaces and a sum that starts with a sign', () => {
    expect(csvSafe(' =2+2')).toBe("' =2+2");
    for (const v of ['-5-3', '-5/2', '+5-3', '-5 (2)']) expect(csvSafe(v)).toBe(`'${v}`);
  });
  it('leaves plain numbers, phone numbers and a lone dash alone', () => {
    for (const v of ['-5', '-1.5', '+1 555 0100', '-', 'abc']) expect(csvSafe(v)).toBe(v);
  });
  it('takes the guard off again for a tab and a space', () => {
    const enc = new TextEncoder();
    const t = readTable(enc.encode(`a,b\n${csvSafe('\tfoo')},"${csvSafe(' =2+2')}"\n`), 'a.csv');
    expect(t.rows[1]).toEqual(['\tfoo', ' =2+2']);
  });
});

/* H3-3: Ethiopic takes the complex-script bold */
it('an Ethiopic run takes bCs', () => {
  const h = docxToHtml(docx(`<w:p><w:r><w:rPr><w:bCs/></w:rPr><w:t>ሰላም</w:t></w:r></w:p>${SECT_A4}`)).html;
  expect(h).toMatch(/font-weight:\s*700;?">ሰላም/);
});

/* H3-18: an error cell is not blank, as Excel's LEN(TRIM()) test says */
import { cfLooks } from '../src/office/sheet-cf';
import { Err } from '../src/office/formula';
it('a blanks rule passes over an error cell', () => {
  const vals: Record<string, unknown> = { '0,0': new Err('#DIV/0!'), '1,0': 'x' };
  const look = { b: true };
  for (const type of ['containsBlanks', 'notContainsBlanks'] as const) {
    const got = cfLooks([{ ref: 'A1:A2', type, look } as never], ['0,0', '1,0'], (r, c) => vals[`${r},${c}`] as never, () => null);
    expect(got.has('0,0')).toBe(false);
  }
});
