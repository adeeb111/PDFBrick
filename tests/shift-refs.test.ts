import { describe, it, expect } from 'vitest';
import { shiftRefs } from '../src/office/sheet-io';

const ins = (f: string, home = 'Sheet1') => shiftRefs(f, { target: 'Sheet1', home, row: true, at: 0, d: 1 });
const del = (f: string, at: number, home = 'Sheet1') => shiftRefs(f, { target: 'Sheet1', home, row: true, at, d: -1 });

describe('row insert and delete move references', () => {
  it('leaves text in quotes alone', () => expect(ins('="A1"&A1')).toBe('="A1"&A2'));
  it('leaves other sheets alone, and moves this sheet from other sheets', () => {
    expect(ins('=Sheet2!A5+A5')).toBe('=Sheet2!A5+A6');
    expect(ins('=Sheet1!A5', 'Sheet2')).toBe('=Sheet1!A6');
    expect(ins("='Sheet1'!A5", 'Sheet2')).toBe("='Sheet1'!A6");
    expect(ins('=A5', 'Sheet2')).toBe('=A5');
  });
  it('moves lower-case references', () => expect(ins('=a5+1')).toBe('=A6+1'));
  it('a range shrinks when its last row goes; the row itself is #REF!', () => {
    expect(del('=SUM(A1:A5)', 4)).toBe('=SUM(A1:A4)');
    expect(del('=SUM(A1:A5)', 0)).toBe('=SUM(A1:A4)');
    expect(del('=A5', 4)).toBe('=#REF!');
    expect(del('=SUM(A5:A5)', 4)).toBe('=SUM(#REF!)');
  });
  it('a range grows when a row goes in inside it', () => expect(shiftRefs('=SUM(A1:A5)', { target: 'Sheet1', home: 'Sheet1', row: true, at: 2, d: 1 })).toBe('=SUM(A1:A6)'));
  it('LOG10 is a name, not a cell', () => expect(ins('=LOG10(A1)')).toBe('=LOG10(A2)'));
});
