// Text functions count as Excel does: in UTF-16 units, so an emoji or a character past U+FFFF counts 2, and LEN, LEFT,
// RIGHT, MID, FIND and SEARCH agree on where a character is.
import { it, expect } from 'vitest';
import { Calc } from '../src/office/formula';

const z = (f: string, cells: Record<string, string> = {}) => {
  const all: Record<string, string> = { ...cells, Z1: f };
  const v = new Calc({ raw: (_s, r, c) => all[`${String.fromCharCode(65 + c)}${r + 1}`] ?? '', sheets: () => ['Sheet1'] }).value('Sheet1', 0, 25);
  return typeof v === 'object' && v ? String(v) : v;
};

it('LEN counts an emoji as 2, as Excel does', () => {
  expect(z('=LEN("😀")')).toBe(2);
  expect(z('=LEN("a😀b")')).toBe(4);
  expect(z('=LEN("𠀀")')).toBe(2);
  expect(z('=LEN("বাংলা")')).toBe(5);
  expect(z('=LEN("é")')).toBe(1);
});

it('LEFT, RIGHT and MID count the same way, and never cut an emoji in half', () => {
  expect(z('=LEFT("😀b",2)')).toBe('😀');
  expect(z('=RIGHT("a😀",2)')).toBe('😀');
  expect(z('=MID("a😀b",2,2)')).toBe('😀');
  expect(z('=MID("a😀b",4,1)')).toBe('b');
  expect(z('=MID(A1,FIND("x",A1),3)', { A1: '😀😀xyz' })).toBe('xyz');
  expect(z('=LEFT(A1,FIND("x",A1)-1)', { A1: '😀😀xyz' })).toBe('😀😀');
  expect(z('=RIGHT(A1,LEN(A1)-FIND("x",A1)+1)', { A1: '😀😀xyz' })).toBe('xyz');
  /* half an emoji is left out, not written as a broken character */
  expect(z('=LEFT("😀b",1)')).toBe('');
  expect(z('=RIGHT("a😀",1)')).toBe('');
  expect(z('=MID("😀b",2,2)')).toBe('b');
  expect(z('=LEFT("abc")')).toBe('a');
  expect(z('=RIGHT("abc",0)')).toBe('');
  expect(z('=MID("abc",5,2)')).toBe('');
});

it('UNICODE and UNICHAR read and make a character past U+FFFF whole, as Excel does', () => {
  expect(z('=UNICODE("😀")')).toBe(128512);
  expect(z('=UNICHAR(128512)')).toBe('😀');
  expect(z('=UNICODE("A")')).toBe(65);
  expect(z('=UNICHAR(65)')).toBe('A');
  expect(z('=UNICODE("")')).toBe('#VALUE!');
  expect(z('=UNICHAR(0)')).toBe('#VALUE!');
  expect(z('=UNICHAR(1114112)')).toBe('#VALUE!');
});
