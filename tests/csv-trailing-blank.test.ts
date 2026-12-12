// Blank lines at the end of a CSV file are no rows, as in Excel (whose sheet ends at the last line with something in it);
// blank lines between rows stay where they are.
import { it, expect } from 'vitest';
import { parseDelimited, readTable } from '../src/office/delimited';

const enc = (s: string) => new TextEncoder().encode(s);

it('a file ending in a blank line, or several, has no empty row at the end', () => {
  expect(parseDelimited('a\n', ',')).toEqual([['a']]);
  expect(parseDelimited('a\n\n', ',')).toEqual([['a']]);
  expect(parseDelimited('a,b\r\n1,2\r\n\r\n\r\n', ',')).toEqual([['a', 'b'], ['1', '2']]);
  expect(parseDelimited('a,b\n1,2\n\n', ',', undefined, Infinity, true)).toEqual([['a', 'b'], ['1', '2'], ['']]);
  expect(readTable(enc('name,n\nx,1\n\n'), 'a.csv').rows).toEqual([['name', 'n'], ['x', '1']]);
});

it('a blank line between rows, and a row with something in it at the end, stay', () => {
  expect(parseDelimited('a\n\nb\n', ',')).toEqual([['a'], [''], ['b']]);
  expect(parseDelimited('a\n"x"', ',')).toEqual([['a'], ['x']]);
  expect(parseDelimited('a\n,1\n', ',')).toEqual([['a'], ['', '1']]);
  expect(parseDelimited('\n', ',')).toEqual([]);
  /* a line with "" or a separator on it is a row */
  expect(parseDelimited('a\n""\n', ',')).toEqual([['a'], ['']]);
  expect(parseDelimited('a\n,\n', ',')).toEqual([['a'], ['', '']]);
});
