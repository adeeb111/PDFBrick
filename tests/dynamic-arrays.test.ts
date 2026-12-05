import { describe, expect, test } from 'vitest';
import { Calc, Err, mayArray, toFileFormula, fromFileFormula, addr, parseRef, type Val } from '../src/office/formula';

/** A one-sheet book from a map of A1-style cells. */
function book(cells: Record<string, string>) {
  const at = new Map<string, string>();
  for (const [k, v] of Object.entries(cells)) { const p = parseRef(k)!; at.set(`${p.r},${p.c}`, v); }
  const calc = new Calc({
    raw: (_s, r, c) => at.get(`${r},${c}`) ?? '',
    sheets: () => ['S'],
    formulas: () => [...at].filter(([, v]) => v.startsWith('=')).map(([k, v]) => { const [r, c] = k.split(',').map(Number); return [r, c, v] as [number, number, string]; }),
  });
  const v = (a: string): Val => { const p = parseRef(a)!; return calc.value('S', p.r, p.c); };
  const show = (x: Val) => (x instanceof Err ? x.code : x);
  /** the values from a cell down a column, n of them */
  const down = (a: string, n: number) => { const p = parseRef(a)!; return Array.from({ length: n }, (_, i) => show(v(addr(p.r + i, p.c)))); };
  const across = (a: string, n: number) => { const p = parseRef(a)!; return Array.from({ length: n }, (_, i) => show(v(addr(p.r, p.c + i)))); };
  return { calc, v: (a: string) => show(v(a)), down, across, set: (a: string, x: string) => { const p = parseRef(a)!; if (x) at.set(`${p.r},${p.c}`, x); else at.delete(`${p.r},${p.c}`); calc.reset(); } };
}

const NUMS = { A1: '3', A2: '1', A3: '2', A4: '1' };

describe('spilling', () => {
  test('SORT, UNIQUE and FILTER fill the cells below', () => {
    const b = book({ ...NUMS, C1: '=SORT(A1:A4)', D1: '=UNIQUE(A1:A4)', E1: '=FILTER(A1:A4,A1:A4>1)' });
    expect(b.down('C1', 5)).toEqual([1, 1, 2, 3, null]);
    expect(b.down('D1', 4)).toEqual([3, 1, 2, null]);
    expect(b.down('E1', 3)).toEqual([3, 2, null]);
  });
  test('the cells below can be read before the formula is', () => {
    const b = book({ ...NUMS, C1: '=SORT(A1:A4)', F1: '=SUM(C2:C4)' });
    expect(b.v('C3')).toBe(2);
    expect(b.v('F1')).toBe(6);
  });
  test('SEQUENCE fills rows and columns', () => {
    const b = book({ A1: '=SEQUENCE(2,3,10,5)' });
    expect(b.across('A1', 3)).toEqual([10, 15, 20]);
    expect(b.across('A2', 3)).toEqual([25, 30, 35]);
  });
  test('a cell in the way gives #SPILL! and nothing spills', () => {
    const b = book({ ...NUMS, C1: '=SORT(A1:A4)', C3: 'x' });
    expect(b.v('C1')).toBe('#SPILL!');
    expect(b.v('C2')).toBe(null);
    expect(b.v('C3')).toBe('x');
    expect(b.calc.spillAt('S', 0, 2)).toMatchObject({ blocked: true, rows: 4, cols: 1 });
    b.set('C3', '');
    expect(b.v('C1')).toBe(1);
    expect(b.v('C3')).toBe(2);
  });
  test('two spills over the same cells: the second is #SPILL!', () => {
    const b = book({ B1: '=SEQUENCE(3)', A2: '=SEQUENCE(1,3)' });
    expect([b.v('B1'), b.v('A2')].filter(x => x === '#SPILL!')).toHaveLength(1);
  });
  test('B2# is the whole spilled answer', () => {
    const b = book({ ...NUMS, C1: '=UNIQUE(A1:A4)', D1: '=SUM(C1#)', E1: '=ROWS(C1#)', F1: '=C1#*10' });
    expect(b.v('D1')).toBe(6);
    expect(b.v('E1')).toBe(3);
    expect(b.down('F1', 3)).toEqual([30, 10, 20]);
    expect(b.v('C2')).toBe(1);
  });
  test('a spilled reference to a cell that does not spill is #REF!', () => {
    const b = book({ A1: '5', B1: '=SUM(A1#)' });
    expect(b.v('B1')).toBe('#REF!');
  });
  test('spilled cells and the cell itself are known', () => {
    const b = book({ C1: '=SEQUENCE(3)' });
    expect(b.calc.spilled('S', 1, 2)).toBe(true);
    expect(b.calc.spilled('S', 3, 2)).toBe(false);
    expect(b.calc.spillAt('S', 2, 2)).toMatchObject({ r: 0, c: 2, rows: 3, cols: 1 });
  });
  test('an empty cell in the answer shows 0', () => {
    const b = book({ A1: '1', A3: '3', C1: '=A1:A3' });
    expect(b.down('C1', 3)).toEqual([1, 0, 3]);
  });
  test('a range typed in a cell spills (Excel 365); with @ it is the cell in this row', () => {
    const b = book({ A1: '1', A2: '2', A3: '3', B2: '=A1:A3*2', C2: '=@A1:A3' });
    expect(b.down('B2', 3)).toEqual([2, 4, 6]);
    expect(b.v('C2')).toBe(2);
  });
  test('a sheet given without its formula cells shows one value, as before', () => {
    const c = new Calc({ raw: (_s, r, cc) => (cc === 0 ? String(r + 1) : r === 1 && cc === 1 ? '=A1:A3' : ''), sheets: () => ['S'] });
    expect(c.value('S', 1, 1)).toBe(2);
  });
});

describe('cell by cell', () => {
  test('operators, IF and functions of one value work on blocks', () => {
    const b = book({ A1: 'ab', A2: 'cde', A3: '', B1: '=LEN(A1:A3)', C1: '=IF(LEN(A1:A3)>2,"long","short")', D1: '=A1:A3&"!"' });
    expect(b.down('B1', 3)).toEqual([2, 3, 0]);
    expect(b.down('C1', 3)).toEqual(['short', 'long', 'short']);
    expect(b.down('D1', 3)).toEqual(['ab!', 'cde!', '!']);
  });
  test('a row and a column make a table; blocks of different sizes give #N/A past the shorter', () => {
    const b = book({ A1: '={1;2;3}*{10,20}', D1: '={1;2;3}+{1;2}' });
    expect(b.across('A3', 2)).toEqual([30, 60]);
    expect(b.down('D1', 3)).toEqual([2, 4, '#N/A']);
  });
  test('SUMPRODUCT and SUM over a worked-out block', () => {
    const b = book({ ...NUMS, B1: '=SUM((A1:A4>1)*A1:A4)', B2: '=SUMPRODUCT((A1:A4=1)*1)' });
    expect(b.v('B1')).toBe(5);
    expect(b.v('B2')).toBe(2);
  });
  test('IFERROR and ISERROR work cell by cell', () => {
    const b = book({ A1: '1', A2: '0', B1: '=IFERROR(1/A1:A2,"none")', C1: '=ISERROR(1/A1:A2)' });
    expect(b.down('B1', 2)).toEqual([1, 'none']);
    expect(b.down('C1', 2)).toEqual([false, true]);
  });
});

describe('the functions', () => {
  const one = (f: string, cells: Record<string, string> = {}) => book({ ...cells, Z1: f });
  test('FILTER by columns, with a fallback, and none left', () => {
    expect(one('=FILTER({1,2,3},{1,0,1})').across('Z1', 3)).toEqual([1, 3, null]);
    expect(one('=FILTER(A1:A4,A1:A4>5,"none")', NUMS).v('Z1')).toBe('none');
    expect(one('=FILTER(A1:A4,A1:A4>5)', NUMS).v('Z1')).toBe('#CALC!');
    expect(one('=FILTER(A1:A4,{1;0})', NUMS).v('Z1')).toBe('#VALUE!');
  });
  test('SORT by a column, descending, and across', () => {
    const cells = { A1: 'b', B1: '2', A2: 'a', B2: '9', A3: 'C', B3: '5' };
    const b = one('=SORT(A1:B3,2,-1)', cells);
    expect(b.down('Z1', 3)).toEqual(['a', 'C', 'b']);
    expect(b.down('AA1', 3)).toEqual([9, 5, 2]);
    expect(one('=SORT(A1:A3)', cells).down('Z1', 3)).toEqual(['a', 'b', 'C']);
    expect(one('=SORT({3,1,2},1,1,TRUE)').across('Z1', 3)).toEqual([1, 2, 3]);
    expect(one('=SORT(A1:A3,3)', cells).v('Z1')).toBe('#VALUE!');
  });
  test('SORT puts numbers before text and keeps equal rows in order', () => {
    expect(one('=SORT({"b";2;"a";1;TRUE})').down('Z1', 5)).toEqual([1, 2, 'a', 'b', true]);
  });
  test('SORTBY another column', () => {
    const b = one('=SORTBY(A1:A3,B1:B3,-1)', { A1: 'x', A2: 'y', A3: 'z', B1: '1', B2: '3', B3: '2' });
    expect(b.down('Z1', 3)).toEqual(['y', 'z', 'x']);
  });
  test('UNIQUE ignores case; exactly once', () => {
    expect(one('=UNIQUE({"a";"A";"b"})').down('Z1', 3)).toEqual(['a', 'b', null]);
    expect(one('=UNIQUE(A1:A4,,TRUE)', NUMS).down('Z1', 3)).toEqual([3, 2, null]);
    expect(one('=UNIQUE({1,1,2},TRUE)').across('Z1', 3)).toEqual([1, 2, null]);
  });
  test('SEQUENCE edges', () => {
    expect(one('=SEQUENCE(0)').v('Z1')).toBe('#CALC!');
    expect(one('=SEQUENCE(-1)').v('Z1')).toBe('#VALUE!');
    expect(one('=SEQUENCE(1)').v('Z1')).toBe(1);
  });
  test('RANDARRAY stays in bounds', () => {
    const b = one('=RANDARRAY(5,1,1,3,TRUE)');
    for (const x of b.down('Z1', 5)) expect([1, 2, 3]).toContain(x);
  });
  test('TAKE, DROP, CHOOSEROWS, CHOOSECOLS', () => {
    expect(one('=TAKE(SEQUENCE(5),2)').down('Z1', 3)).toEqual([1, 2, null]);
    expect(one('=TAKE(SEQUENCE(5),-2)').down('Z1', 2)).toEqual([4, 5]);
    expect(one('=DROP(SEQUENCE(5),3)').down('Z1', 3)).toEqual([4, 5, null]);
    expect(one('=DROP(SEQUENCE(2),5)').v('Z1')).toBe('#CALC!');
    expect(one('=CHOOSEROWS(SEQUENCE(5),5,-5)').down('Z1', 2)).toEqual([5, 1]);
    expect(one('=CHOOSECOLS(SEQUENCE(1,4),{2,4})').across('Z1', 2)).toEqual([2, 4]);
    expect(one('=CHOOSEROWS(SEQUENCE(3),4)').v('Z1')).toBe('#VALUE!');
  });
  test('VSTACK and HSTACK pad with #N/A', () => {
    const b = one('=VSTACK({1,2},3)');
    expect(b.across('Z1', 2)).toEqual([1, 2]);
    expect(b.across('Z2', 2)).toEqual([3, '#N/A']);
    expect(one('=HSTACK(1,{2;3})').down('AA1', 2)).toEqual([2, 3]);
  });
  test('TOCOL, TOROW, EXPAND, WRAPROWS, WRAPCOLS, TRANSPOSE', () => {
    expect(one('=TOCOL({1,2;3,4})').down('Z1', 4)).toEqual([1, 2, 3, 4]);
    expect(one('=TOCOL({1,2;3,4},0,TRUE)').down('Z1', 4)).toEqual([1, 3, 2, 4]);
    expect(one('=TOROW(A1:A3,1)', { A1: '1', A3: '3' }).across('Z1', 3)).toEqual([1, 3, null]);
    expect(one('=EXPAND({1},2,2,0)').across('Z2', 2)).toEqual([0, 0]);
    expect(one('=WRAPROWS(SEQUENCE(5),2)').across('Z3', 2)).toEqual([5, '#N/A']);
    expect(one('=WRAPCOLS(SEQUENCE(4),2)').across('Z1', 2)).toEqual([1, 3]);
    expect(one('=TRANSPOSE({1,2,3})').down('Z1', 3)).toEqual([1, 2, 3]);
  });
  test('TEXTSPLIT, TEXTBEFORE, TEXTAFTER', () => {
    const b = one('=TEXTSPLIT("a,b;c",",",";")');
    expect(b.across('Z1', 2)).toEqual(['a', 'b']);
    expect(b.across('Z2', 2)).toEqual(['c', '#N/A']);
    expect(one('=TEXTSPLIT("a,,b",",",,TRUE)').across('Z1', 3)).toEqual(['a', 'b', null]);
    expect(one('=TEXTBEFORE("a-b-c","-")').v('Z1')).toBe('a');
    expect(one('=TEXTBEFORE("a-b-c","-",-1)').v('Z1')).toBe('a-b');
    expect(one('=TEXTAFTER("a-b-c","-",2)').v('Z1')).toBe('c');
    expect(one('=TEXTAFTER("abc","-")').v('Z1')).toBe('#N/A');
    expect(one('=TEXTAFTER("aXb","x",1,1)').v('Z1')).toBe('b');
    expect(one('=TEXTBEFORE(A1:A2,"@")', { A1: 'me@x', A2: 'you@y' }).down('Z1', 2)).toEqual(['me', 'you']);
  });
  test('LET, LAMBDA and the functions that take one', () => {
    expect(one('=LET(x,2,y,x*5,x+y)').v('Z1')).toBe(12);
    expect(one('=LET(f,LAMBDA(n,n*n),f(4))').v('Z1')).toBe(16);
    expect(one('=LAMBDA(a,b,a-b)(10,3)').v('Z1')).toBe(7);
    expect(one('=MAP(SEQUENCE(3),LAMBDA(x,x*10))').down('Z1', 3)).toEqual([10, 20, 30]);
    expect(one('=REDUCE(0,SEQUENCE(4),LAMBDA(a,x,a+x))').v('Z1')).toBe(10);
    expect(one('=SCAN(0,SEQUENCE(3),LAMBDA(a,x,a+x))').down('Z1', 3)).toEqual([1, 3, 6]);
    expect(one('=BYROW({1,2;3,4},LAMBDA(r,SUM(r)))').down('Z1', 2)).toEqual([3, 7]);
    expect(one('=BYCOL({1,2;3,4},LAMBDA(c,MAX(c)))').across('Z1', 2)).toEqual([3, 4]);
    expect(one('=MAKEARRAY(2,2,LAMBDA(r,c,r*10+c))').across('Z2', 2)).toEqual([21, 22]);
    expect(one('=LAMBDA(x,x)').v('Z1')).toBe('#CALC!');
    expect(one('=LET(x,1)').v('Z1')).toBe('#VALUE!');
  });
  test('a LAMBDA kept as a defined name can call itself', () => {
    const c = new Calc({ raw: (_s, r, cc) => (r === 0 && cc === 0 ? '=FACT2(5)' : ''), sheets: () => ['S'], names: () => ({ FACT2: '=LAMBDA(n,IF(n<=1,1,n*FACT2(n-1)))' }) });
    expect(c.value('S', 0, 0)).toBe(120);
  });
  test('ERROR.TYPE knows #SPILL! and #CALC!', () => {
    const b = book({ A1: '=SEQUENCE(2)', A2: 'x', B1: '=ERROR.TYPE(A1)', C1: '=ERROR.TYPE(SEQUENCE(0))' });
    expect(b.v('B1')).toBe(9);
    expect(b.v('C1')).toBe(14);
  });
});

describe('which formulas may spill', () => {
  test('single-value formulas never do', () => {
    for (const f of ['=A1*2', '=SUM(A1:A9)', '=VLOOKUP(A1,B:C,2,0)', '=IF(A1>0,1,2)', '=@A1:A3', '=A1:A1', '=INDEX(A1:A9,3)', '=LEN(A1)']) expect(mayArray(f)).toBe(false);
  });
  test('blocks and array functions may', () => {
    for (const f of ['=A1:A3', '=SORT(A1:A9)', '=A1:A3*2', '=LEN(A1:A3)', '=IF(A1:A3>0,1,2)', '=B2#', '=INDEX(A1:C3,0,1)', '={1,2}', '=XLOOKUP(1,A:A,B:C)']) expect(mayArray(f)).toBe(true);
  });
});

describe('in the file', () => {
  test('B2# and @ are written as Excel stores them, and read back', () => {
    expect(toFileFormula('SUM(B2#)')).toBe('SUM(_xlfn.ANCHORARRAY(B2))');
    expect(toFileFormula("SUM('My data'!B2#)")).toBe("SUM(_xlfn.ANCHORARRAY('My data'!B2))");
    expect(fromFileFormula('SUM(_xlfn.ANCHORARRAY(B2))')).toBe('SUM(B2#)');
    expect(toFileFormula('@A1:A3')).toBe('A1:A3');
    expect(toFileFormula('@(A1:A3*2)')).toBe('A1:A3*2');
    expect(toFileFormula('SUM(@A1:A3)+1')).toBe('SUM(_xlfn.SINGLE(A1:A3))+1');
    expect(fromFileFormula('SUM(_xlfn.SINGLE(A1:A3))')).toBe('SUM(@(A1:A3))');
  });
  test('LET and LAMBDA names get their prefix', () => {
    expect(toFileFormula('LET(x,2,x*3)')).toBe('_xlfn.LET(_xlpm.x,2,_xlpm.x*3)');
    expect(toFileFormula('MAP(A1:A3,LAMBDA(v,v+1))')).toBe('_xlfn.MAP(A1:A3,_xlfn.LAMBDA(_xlpm.v,_xlpm.v+1))');
    expect(fromFileFormula('_xlfn.LET(_xlpm.x,2,_xlpm.x*3)')).toBe('LET(x,2,x*3)');
  });
  test('text in quotes is left alone', () => {
    expect(toFileFormula('"a#"&B2#')).toBe('"a#"&_xlfn.ANCHORARRAY(B2)');
    expect(toFileFormula('"@x"')).toBe('"@x"');
  });
});
