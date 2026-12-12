// R5A-07: TEXT of a negative date is #VALUE! as in Excel; a saved text answer written another way (&apos; for ') is
// the same answer and stays as Excel saved it; BESSELJ's last digits stay Excel's after an edit elsewhere.
import { describe, expect, it } from 'vitest';
import { strFromU8, strToU8, zipSync } from 'fflate';
import { Calc, Err, parseRef, type Val } from '../src/office/formula';
import { safeUnzip } from '../src/formats/zip';
import { readXlsx, writeXlsx, key } from '../src/office/sheet-io';
import { mergeXlsx } from '../src/office/package';
import { bookCalc } from '../src/office/book-calc';

function book(cells: Record<string, string>) {
  const at = new Map<string, string>();
  for (const [k, v] of Object.entries(cells)) { const p = parseRef(k)!; at.set(`${p.r},${p.c}`, v); }
  const calc = new Calc({ raw: (_s, r, c) => at.get(`${r},${c}`) ?? '', sheets: () => ['S'], formulas: () => [...at].filter(([, v]) => v.startsWith('=')).map(([k, v]) => { const [r, c] = k.split(',').map(Number); return [r, c, v] as [number, number, string]; }) });
  return (f: string): Val => { at.set('99,0', f); calc.reset(); const x = calc.value('S', 99, 0); return x instanceof Err ? x.code : x; };
}
const ev = book({ A1: '1', A3: '=""', A4: 'x', A5: '=1/0' });

describe('TEXT', () => {
  it('of a date before Excel\'s first day is #VALUE!', () => {
    expect(ev('=TEXT(-45000,"yyyy")')).toBe('#VALUE!');
    expect(ev('=TEXT(-0.5,"h:mm")')).toBe('#VALUE!');
    expect(ev('=TEXT(-45000,"0")')).toBe('-45000');
    expect(ev('=TEXT(45000,"yyyy")')).toBe('2023');
  });
});

/* a workbook whose formulas Excel saved with its own answers; an unrelated cell (Z1) is then edited */
function saved(rows: string) {
  return zipSync({
    '[Content_Types].xml': strToU8('<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>'),
    '_rels/.rels': strToU8('<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>'),
    'xl/workbook.xml': strToU8('<?xml version="1.0" encoding="UTF-8"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="S" sheetId="1" r:id="rId1"/></sheets></workbook>'),
    'xl/_rels/workbook.xml.rels': strToU8('<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>'),
    'xl/worksheets/sheet1.xml': strToU8(`<?xml version="1.0" encoding="UTF-8"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${rows}</sheetData></worksheet>`),
  });
}
function editSave(orig: Uint8Array, edit: (b: ReturnType<typeof readXlsx>) => void) {
  const b = readXlsx(orig); b.forEach((s, i) => { s.from = i; });
  const calc = bookCalc(() => b);
  edit(b);
  return mergeXlsx(orig, writeXlsx(b, 'x', (s, r, c) => calc.value(s.name, r, c)), b);
}
const v = (b: Uint8Array, ref: string) => /<v>([^<]*)<\/v>/.exec(new RegExp(`<c r="${ref}"(?:\\s[^>]*)?(?:/>|>[\\s\\S]*?</c>)`).exec(strFromU8(safeUnzip(b)['xl/worksheets/sheet1.xml']))?.[0] ?? '')?.[1];

it('an edit elsewhere keeps a text answer written another way, and BESSELJ\'s digits', () => {
  const rows = '<row r="1"><c r="A1"><v>1</v></c><c r="B1" t="str"><f>"it&apos;s"&amp;A1</f><v>it&apos;s1</v></c><c r="C1" t="str"><f>"&quot;"&amp;A1</f><v>&quot;1</v></c><c r="F1"><f>BESSELJ(A1,0)</f><v>0.76519768655796661</v></c><c r="Z1"><v>1</v></c></row>';
  const out = editSave(saved(rows), b => b[0].cells.set(key(0, 25), '2'));
  expect(v(out, 'Z1')).toBe('2');
  expect(v(out, 'B1')).toBe('it&apos;s1');
  expect(v(out, 'C1')).toBe('&quot;1');
  expect(v(out, 'F1')).toBe('0.76519768655796661');
});
