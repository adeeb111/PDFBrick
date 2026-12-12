// R5A-06: functions that gave other answers than Excel's (ATAN2's order, the older always-cumulative statistics
// names, the right-tail inverses, COUNTA of empty text), checked against the examples in Excel's own documentation;
// and an edit elsewhere keeps Excel's saved answer for functions worked out only approximately.
import { describe, expect, it, test } from 'vitest';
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

describe('answers as in Excel', () => {
  test.each([
    ['=ATAN2(1,1)', 0.785398163], ['=ATAN2(-1,-1)', -2.35619449], ['=ATAN2(1,2)', 1.107148718], ['=ATAN2(-1,0)', Math.PI],
    ['=NORMSDIST(1.333333)', 0.908788726], ['=NORM.S.DIST(1.333333,TRUE)', 0.908788726], ['=NORM.S.DIST(1.333333,FALSE)', 0.164010148],
    ['=CHIDIST(18.307,10)', 0.050000589], ['=CHISQ.DIST.RT(18.307,10)', 0.050000589], ['=CHIDIST(0.5,1)', 0.479500122],
    ['=CHISQ.DIST(0.5,1,TRUE)', 0.52049988], ['=CHISQ.DIST(2,3,FALSE)', 0.20755375],
    ['=CHIINV(0.050001,10)', 18.30697346], ['=CHISQ.INV.RT(0.050001,10)', 18.30697346], ['=CHISQ.INV(0.93,1)', 3.283020287],
    ['=FDIST(15.2069,6,4)', 0.01], ['=F.DIST.RT(15.2069,6,4)', 0.01], ['=F.DIST(15.2069,6,4,TRUE)', 0.99], ['=F.DIST(15.2069,6,4,FALSE)', 0.0012238],
    ['=FINV(0.01,6,4)', 15.20686486], ['=F.INV.RT(0.01,6,4)', 15.20686486], ['=F.INV(0.01,6,4)', 0.10930991],
    ['=LOGNORMDIST(4,3.5,1.2)', 0.0390836], ['=LOGNORM.DIST(4,3.5,1.2,TRUE)', 0.0390836], ['=LOGNORM.DIST(4,3.5,1.2,FALSE)', 0.0176176],
    ['=TINV(0.05464493,60)', 1.959999998], ['=T.INV.2T(0.546449,60)', 0.606533], ['=T.INV(0.75,2)', 0.8164966],
    ['=T.DIST(60,1,TRUE)', 0.99469533], ['=T.DIST(8,3,FALSE)', 0.00073691], ['=T.DIST.RT(-1,10)', 0.829553434],
    ['=TDIST(1.959999998,60,2)', 0.054644930], ['=TDIST(1.959999998,60,1)', 0.027322465],
    ['=T.TEST({3,4,5,8,9,1,2,4,5},{6,19,3,2,14,4,5,17,1},2,1)', 0.196016], ['=TTEST({1,2,3,4,5},{2,3,4,9},2,2)', 0.375017337],
    ['=TTEST({1,2,3,4,5},{2,3,4,9},1,3)', 0.213400139],
    ['=CHISQ.TEST({58,35;11,25;10,23},{45.35,47.65;17.56,18.44;16.09,16.91})', 0.0003082], ['=CHITEST({1,2,3},{1.5,2,2.5})', 0.875173319],
    ['=BETADIST(2,8,10,1,3)', 0.6854706], ['=ERF(0.745)', 0.70792892], ['=ERF(1,2)', 0.152621472],
    ['=COUNTA({1,"",TRUE})', 3], ['=COUNTA(1,"")', 2], ['=COUNTA(A1:A6)', 4], ['=COUNTA(A3)', 1], ['=COUNTA(A2)', 0], ['=COUNTBLANK(A1:A6)', 3],
  ])('%s', (f, want) => { const x = ev(f); expect(typeof x).toBe('number'); expect(x as number).toBeCloseTo(want, 6); });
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

it('an edit elsewhere keeps the answers Excel saved: right ones are not overwritten, approximate ones not rounded', () => {
  const rows = '<row r="1"><c r="A1"><v>1</v></c><c r="B1"><f>ATAN2(A1,2)</f><v>1.1071487177940904</v></c><c r="C1"><f>NORMSDIST(A1)</f><v>0.84134474606854304</v></c>'
    + '<c r="D1"><f>CHIINV(0.05,2)</f><v>5.9914645471079799</v></c><c r="E1"><f>TINV(0.05,10)</f><v>2.2281388519862744</v></c><c r="F1"><f>BESSELJ(A1,0)</f><v>0.76519768655796661</v></c>'
    + '<c r="G1"><f>F.DIST.RT(2,3,4)</f><v>0.25638719752817624</v></c><c r="H1"><f>COUNTA({1,"",TRUE})</f><v>3</v></c>'
    + '<c r="J1"><f>CELL("filename")</f><v>7</v></c><c r="K1"><f>BESSELJ(A2,0)</f><v>0.76519768655796661</v></c><c r="Z1"><v>1</v></c></row><row r="2"><c r="A2"><v>1</v></c></row>';
  const orig = saved(rows);
  const out = editSave(orig, b => b[0].cells.set(key(0, 25), '2'));
  expect(v(out, 'Z1')).toBe('2');
  for (const [r, want] of [['B1', '1.1071487177940904'], ['C1', '0.84134474606854304'], ['D1', '5.9914645471079799'], ['E1', '2.2281388519862744'], ['F1', '0.76519768655796661'], ['G1', '0.25638719752817624'], ['H1', '3'], ['J1', '7']]) expect(v(out, r), r).toBe(want);
  /* the cell it depends on changed: the new answer is written */
  const out2 = editSave(orig, b => b[0].cells.set(key(1, 0), '2'));
  expect(Number(v(out2, 'K1'))).toBeCloseTo(0.223890779, 7);
  expect(v(out2, 'F1')).toBe('0.76519768655796661');
});
