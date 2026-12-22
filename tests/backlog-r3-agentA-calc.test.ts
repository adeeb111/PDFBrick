// Round-3 backlog, Ask's calculator (src/agent/calc.ts): units, number shapes and sums said in words.
import { describe, it, expect } from 'vitest';
import { formulaOf, calculate } from '../src/agent/calc';

const sum = (q: string) => { const f = formulaOf(q); return f === null ? null : calculate(f); };

describe('units the calculator converts (T64-13, T73-1, T76-39, T77-22, T78-21, T79-24, T80-14, T81-17, T82-17, T83-17, T85-6)', () => {
  it.each([
    ['convert 5 stone to kg', '31.7514659'], ['convert 2 pints to litres', '0.946352946'], ['convert 1 hectare to acres', '2.4710439305'],
    ['convert 2 tablespoons to ml', '29.5735295625'], ['convert 2 fl oz to ml', '59.147059125'], ['convert 100 square feet to square metres', '9.290304'],
    ['convert 10 sq in to sq cm', '64.516'], ['convert 10 cu ft to cu m', '0.2831684659'], ['convert 10 knots to mph', '11.5077944802'],
    ['convert 10 furlongs to metres', '2011.68'], ['convert 2 weeks to days', '14'], ['convert 1 fortnight to days', '14'], ['convert 1 century to years', '100'],
    ['convert 5 mcg to mg', '0.005'], ['convert 1 carat to grams', '0.2'], ['convert 1 petabyte to gigabytes', '1000000'], ['convert 230 volts to millivolts', '230000'],
    ['convert 1 bar to psi', '14.503773773'], ['convert 1 MW to kW', '1000'], ['convert 5 mW to W', '0.005'], ['convert 1 millihenry to henries', '0.001'],
    ['convert 180 degrees to radians', '3.1415926536'], ['convert 1 astronomical unit to km', '149597870.7'], ['convert 1 kibibyte to bytes', '1024'],
    ['convert 1 picosecond to seconds', '1E-12'], ['convert 60 miles per hour to km/h', '96.56064'], ['convert 1 kilowatt-hour to joules', '3600000'],
    ['convert 1 light-second to km', '299792.458'], ['convert 1 katal to kat', '1'], ['convert 1 cc to ml', '1'], ['convert 1 gibibyte to gb', '1.073741824'],
    ['convert 1 micron to mm', '0.001'], ['convert 1 perch to m', '5.0292'], ['how many days are in a week', '7'],
  ])('%s = %s', (q, want) => expect(sum(q)).toBe(want));
  it('a unit that is not a fixed ratio is still not a sum', () => expect([formulaOf('convert 1 dB to W'), formulaOf('convert 5 baud to bit')]).toEqual([null, null]));
});

describe('number shapes', () => {
  it('a decimal comma is a decimal point, and Indian grouping is grouping (T65-2, T65-3, T71-6)', () => {
    expect([sum('12,5 + 3'), sum('convert 12,5 km to miles'), sum('15,5% of 200'), sum('1,23,456 + 1'), sum('3100 + 1,720')]).toEqual(['15.5', '7.767139903', '31', '123457', '4820']);
  });
  it('two dates are not a subtraction (T65-4)', () => expect(formulaOf('2026-03-04 - 2026-03-05')).toBeNull());
  it('scientific notation (T70-12)', () => expect([sum('1e3'), sum('2.5e-3 * 4')]).toEqual(['1000', '0.01']));
});

describe('sums said the way people say them', () => {
  it('"how many X is N Y" (T65-5, T70-13)', () => expect([sum('how many km is 5 miles'), sum('how many miles in 5 km'), sum('how many ml in a cup')]).toEqual(['8.04672', '3.1068559612', '236.5882365']));
  it('percent in words, a discount and a negative percent (T65-1, T66-1, T66-2)', () => {
    expect([sum('15 percent of 4820'), sum('15 per cent of 4,820'), sum('what is 10% off 500'), sum('what is -15% of 4820')]).toEqual(['723', '723', '450', '-723']);
  });
  it('word operators (T67-1) and bare sqrt (T70-11)', () => {
    expect(['5 times 3', '10 divided by 2', '5 plus 3', '8 minus 3', '2 to the power of 3', '5 squared', 'the square root of 25', 'what is sqrt 16'].map(sum)).toEqual(['15', '5', '8', '5', '8', '25', '5', '4']);
  });
  it('implicit multiplication (T68-29), ** (T69-8) and a trailing = (T71-7)', () => expect([sum('2(3+4)'), sum('(1+2)(3+4)'), sum('2 ** 3'), sum('2 + 2 =?')]).toEqual(['14', '21', '8', '4']));
  it('ordinary words are still not sums', () => expect(['how many times did we pay', 'what is 3 pages in the invoice', 'add page numbers'].map(formulaOf)).toEqual([null, null, null]));
});
