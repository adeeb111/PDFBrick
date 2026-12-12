import { it, expect } from 'vitest';
import { zipSync, strToU8 } from 'fflate';
import { textUnits } from '../src/search/extract';

const zip = (parts: Record<string, string>) => zipSync(Object.fromEntries(Object.entries(parts).map(([k, v]) => [k, strToU8(v)])));

it('an xlsx is indexed with every run of a rich string and without its Japanese reading guide', () => {
  const u = textUnits('r.xlsx', zip({
    'xl/workbook.xml': '<workbook><sheets><sheet name="S" sheetId="1"/></sheets></workbook>',
    'xl/sharedStrings.xml': '<sst><si><t>東京</t><rPh sb="0" eb="2"><t>トウキョウ</t></rPh><phoneticPr fontId="1"/></si><si/><si><r><t>alpha </t></r><r><rPr><b/></rPr><t>beta</t></r></si></sst>',
    'xl/worksheets/sheet1.xml': '<worksheet><sheetData><row>'
      + '<c r="A1" t="s"><v>0</v></c><c r="A2" t="s"><v>2</v></c>'
      + '<c r="B1" t="inlineStr"><is><r><t>first run </t></r><r><rPr><i/></rPr><t>second run</t></r></is></c>'
      + '<c r="B2" t="inlineStr"><is><t>大阪</t><rPh sb="0" eb="2"><t>オオサカ</t></rPh></is></c>'
      + '</row></sheetData></worksheet>',
  }));
  const at = (ref: string) => u.find(x => x.where.endsWith(ref))?.text;
  expect(at('A1')).toBe('東京');
  expect(at('A2')).toBe('alpha beta');
  expect(at('B1')).toBe('first run second run');
  expect(at('B2')).toBe('大阪');
});
