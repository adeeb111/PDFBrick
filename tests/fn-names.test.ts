// Sheets in French and Spanish: the functions have their own names there, the workbook keeps the English ones, and the
// formula bar shows the person's. English names work in every language.
import { describe, it, expect } from 'vitest';
import { Calc, typedHere } from '../src/office/formula';
import { FN_ARGS, formulaContext } from '../src/office/fn-catalog';
import { fnEnglish, fnHere, formulaIn, formulaOut } from '../src/office/fn-names';

const calc = new Calc({ raw: () => '', sheets: () => ['S'] });
const known = (n: string) => String(calc.evaluate('S', `=${n}()`, 0, 0)) !== '#NAME?';

describe('typed names', () => {
  it('French', () => {
    for (const [a, b] of [
      ['=SOMME(A1:A5)', '=SUM(A1:A5)'], ['=somme.si.ens(A:A;B:B;"SOMME(x)")', '=SUMIFS(A:A;B:B;"SOMME(x)")'], ['=SI(ET(A1>1,5;B1=VRAI);FAUX;1)', '=IF(AND(A1>1.5;B1=TRUE);FALSE;1)'],
      ['=ANNÉE(A1)+année(A2)+ANNEE(A3)', '=YEAR(A1)+YEAR(A2)+YEAR(A3)'], ['=SUM(A1:A5)', '=SUM(A1:A5)'], ['=TRIM(A1)', '=TRIM(A1)'], ['=RECHERCHEV (A1;Feuil!A:B;2;0)', '=VLOOKUP (A1;Feuil!A:B;2;0)'],
      ["='SI(x)'!A1+T1[SOMME(a)]+SI!A1", "='SI(x)'!A1+T1[SOMME(a)]+SI!A1"], ['SOMME(A1)', 'SOMME(A1)'],
    ]) expect(typedHere(a, 'fr-CA')).toBe(b);
  });
  it('Spanish, with its one-letter names', () => {
    expect(typedHere('=SI(O(A1=1;Y(B1=2;NO(C1)));SUMA(O:O);AÑO(HOY()))', 'es')).toBe('=IF(OR(A1=1;AND(B1=2;NOT(C1)));SUM(O:O);YEAR(TODAY()))');
    expect(typedHere('=BUSCARV(A1;Y1:Z9;2;FALSO)', 'es-MX')).toBe('=VLOOKUP(A1;Y1:Z9;2;FALSE)');
  });
  it('a name the formula gives itself is not a function', () => {
    const f = '=LET(y,LAMBDA(x,x+1),y(2))';
    expect(formulaIn(f, 'es')).toBe(f); expect(formulaOut(f, 'es')).toBe(f);
  });
  it('other languages are left as they are', () => { for (const l of ['en', 'ar', 'bn', 'zh']) { expect(formulaIn('=SOMME(A1)', l)).toBe('=SOMME(A1)'); expect(formulaOut('=SUM(A1)', l)).toBe('=SUM(A1)'); } });
});

describe('the names', () => {
  it.each(['fr', 'es'])('%s: each stands for one function that Sheets works out, and goes there and back', loc => {
    const seen = new Map<string, string>(), src = [...new Set([...Object.keys(FN_ARGS), ...MORE])];
    for (const en of src) {
      const here = fnHere(en, loc);
      expect(known(en), `${en} is worked out`).toBe(true);
      expect(seen.get(here), `${here} is one function`).toBeUndefined(); seen.set(here, en);
      expect(fnEnglish(here.toLowerCase(), loc)).toBe(en);
      if (here !== en) { expect(known(here), `${here} is no other English function`).toBe(false); expect(formulaIn(formulaOut(`=${en}(A1)`, loc), loc)).toBe(`=${en}(A1)`); }
    }
  });
  it('the help while typing reads accents', () => {
    expect(formulaContext('=ANNÉ', 5).word).toBe('ANNÉ'); expect(formulaContext('=AÑO(A1', 7)).toMatchObject({ fn: 'AÑO', arg: 0 });
  });
});

const MORE = ['ADDRESS', 'AGGREGATE', 'ARABIC', 'ASINH', 'AVEDEV', 'AVERAGEA', 'BIN2DEC', 'BIN2HEX', 'BIN2OCT', 'COMBIN', 'CONVERT', 'COVAR', 'CUMIPMT', 'CUMPRINC', 'DAVERAGE', 'DAYS360', 'DCOUNT', 'DCOUNTA', 'DEC2BIN', 'DEC2HEX', 'DEC2OCT',
    'DECIMAL', 'DEGREES', 'DEVSQ', 'DGET', 'DMAX', 'DMIN', 'DOLLAR', 'DPRODUCT', 'DSUM', 'EFFECT', 'ERROR.TYPE', 'EVEN', 'FACTDOUBLE', 'FIXED', 'FORECAST.LINEAR', 'FREQUENCY', 'GCD', 'GEOMEAN', 'GROWTH', 'HARMEAN', 'HEX2BIN', 'HEX2DEC', 'HEX2OCT',
    'INDIRECT', 'INTERCEPT', 'ISERR', 'ISEVEN', 'ISLOGICAL', 'ISNA', 'ISNONTEXT', 'ISODD', 'ISOWEEKNUM', 'LCM', 'MIRR', 'MMULT', 'NA', 'NETWORKDAYS.INTL', 'NOMINAL', 'NORM.DIST', 'NORM.INV', 'NORM.S.DIST', 'NORM.S.INV', 'NUMBERVALUE', 'OCT2BIN', 'OCT2DEC', 'OCT2HEX',
    'ODD', 'PERCENTRANK', 'PERCENTRANK.EXC', 'PERCENTRANK.INC', 'PERMUT', 'QUOTIENT', 'RADIANS', 'ROMAN', 'RSQ', 'SINH', 'SLN', 'SQRTPI', 'STDEVP', 'SUMSQ', 'TIMEVALUE', 'TREND', 'TRIMMEAN', 'TYPE', 'UNICHAR', 'WORKDAY.INTL', 'XIRR', 'XNPV', 'XOR', 'TRUE', 'FALSE'];
