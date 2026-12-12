import { it, expect } from 'vitest';
import { csvOf } from '../src/database/csv';
import { readTable } from '../src/office/delimited';
import type { Table } from '../src/database/model';

const table: Table = {
  id: 't', name: 'T', views: [],
  fields: [{ id: 'a', name: 'Note', type: 'text' }, { id: 'b', name: 'Price', type: 'money', unit: 'EUR' }, { id: 'c', name: 'Qty', type: 'number' }],
  rows: [
    { id: '1', v: { a: '=1+1', b: 96.1, c: -5 } },
    { id: '2', v: { a: '+x', b: -3, c: 2 } },
    { id: '3', v: { a: '-x', b: null, c: null } },
    { id: '4', v: { a: '@x', b: null, c: null } },
    { id: '5', v: { a: 'plain, with comma', b: null, c: null } },
  ],
};

it('a CSV export guards formula-like text and keeps a money field\'s currency', () => {
  const csv = csvOf(table);
  const lines = csv.split('\r\n');
  expect(lines[0]).toBe('Note,Price,Qty');
  expect(lines[1]).toBe("'=1+1,96.1 EUR,-5");
  expect(lines[2]).toBe("'+x,'-3 EUR,2");
  expect(lines[3]).toBe("'-x,,");
  expect(lines[4]).toBe("'@x,,");
  expect(lines[5]).toBe('"plain, with comma",,');
  /* and it reads back as it was written */
  const back = readTable(new TextEncoder().encode(csv), 'T.csv');
  expect(back.rows.map(r => r[0])).toEqual(['Note', '=1+1', '+x', '-x', '@x', 'plain, with comma']);
  expect(back.rows[1][1]).toBe('96.1 EUR');
});
