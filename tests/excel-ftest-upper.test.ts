import { describe, expect, it, test } from 'vitest';
import { Calc, Err, parseRef, type Val } from '../src/office/formula';
import { key } from '../src/office/sheet-io';
import { book, editSave, cell } from './helpers/xlsx-book';

/* R5R-04: F.TEST and FTEST give the two-tailed probability that the two variances differ, as Excel does, not the
   variance ratio. R5R-10: UPPER, LOWER and PROPER change letters one for one, as Excel does (ß stays ß). */
function calc(cells: Record<string, string>) {
  const at = new Map<string, string>();
  for (const [k, v] of Object.entries(cells)) { const p = parseRef(k)!; at.set(`${p.r},${p.c}`, v); }
  const c = new Calc({ raw: (_s, r, cc) => at.get(`${r},${cc}`) ?? '', sheets: () => ['S'], formulas: () => [...at].filter(([, v]) => v.startsWith('=')).map(([k, v]) => { const [r, cc] = k.split(',').map(Number); return [r, cc, v] as [number, number, string]; }) });
  return (f: string): Val => { at.set('99,0', f); c.reset(); const x = c.value('S', 99, 0); return x instanceof Err ? x.code : x; };
}
/* Microsoft's example for F.TEST: 6,7,9,15,21 and 20,28,31,38,40 give 0.648317847 */
const ev = calc({ A1: '6', A2: '7', A3: '9', A4: '15', A5: '21', B1: '20', B2: '28', B3: '31', B4: '38', B5: '40', C1: 'x' });

describe('F.TEST and FTEST', () => {
  test.each([
    ['=F.TEST(A1:A5,B1:B5)', 0.648317847], ['=FTEST(A1:A5,B1:B5)', 0.648317847], ['=_xlfn.F.TEST(A1:A5,B1:B5)', 0.648317847],
    ['=F.TEST(B1:B5,A1:A5)', 0.648317847], ['=F.TEST(A1:A5,B1:B5)*2', 1.296635694],
    /* variances 12.5 and 2.5, F = 5 with 4 and 4 degrees of freedom: the right tail is 1 - I(5/6; 2, 2) = 2/27 */
    ['=F.TEST({1,2,3,4,10},{2,3,4,5,6})', 4 / 27],
  ])('%s', (f, want) => { const x = ev(f); expect(typeof x).toBe('number'); expect(x as number).toBeCloseTo(want, 6); });
  test.each([
    ['=F.TEST(A1,B1:B5)', '#DIV/0!'], ['=F.TEST({1,1,1},{1,2,3})', '#DIV/0!'], ['=F.TEST(A1:A5,C1)', '#DIV/0!'],
  ])('%s', (f, want) => { expect(ev(f)).toBe(want); });
});

describe('UPPER, LOWER and PROPER change one letter for one', () => {
  test.each([
    ['=UPPER("straße")', 'STRAßE'], ['=UPPER("ﬁx")', 'ﬁX'], ['=UPPER("abc é")', 'ABC É'],
    ['=LOWER("ABC É")', 'abc é'], ['=LOWER("ΟΔΟΣ")', 'οδοσ'], ['=LOWER("İ")', 'i'], ['=PROPER("straße ßa")', 'Straße ßa'], ['=PROPER("hello wORLD")', 'Hello World'],
  ])('%s', (f, want) => { expect(ev(f)).toBe(want); });
});

it('an unrelated edit keeps F.TEST and UPPER as Excel saved them', () => {
  const D = [6, 7, 9, 15, 21], E = [20, 28, 31, 38, 40];
  const CASES: [string, string][] = [['_xlfn.F.TEST(D1:D5,E1:E5)', '0.648317846786174'], ['FTEST(D1:D5,E1:E5)', '0.648317846786174'], ['F.TEST(D1:D5,E1:E5)*2', '1.29663569357235'], ['UPPER("straße")', 'STRAßE']];
  let rows = '';
  for (let i = 0; i < 5; i++) {
    const r = i + 1, c = CASES[i];
    const f = c ? `<c r="B${r}"${isNaN(Number(c[1])) ? ' t="str"' : ''}><f>${c[0].replace(/"/g, '&quot;')}</f><v>${c[1]}</v></c>` : '';
    rows += `<row r="${r}">${f}<c r="D${r}"><v>${D[i]}</v></c><c r="E${r}"><v>${E[i]}</v></c><c r="Z${r}"><v>1</v></c></row>`;
  }
  const { saved } = editSave(book([{ name: 'S', rows }]), b => b[0].cells.set(key(0, 25), '2'));
  CASES.forEach(([, want], i) => {
    const got = /<v>([^<]*)<\/v>/.exec(cell(saved, 1, `B${i + 1}`))?.[1] ?? '';
    if (isNaN(Number(want))) expect(got).toBe(want);
    else expect(Number(got)).toBeCloseTo(Number(want), 9);
  });
});
