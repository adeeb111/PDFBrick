import { describe, it, expect } from 'vitest';
import { jsonRows } from '../src/office/json-table';

describe('JSON to rows', () => {
  it('turns a list of records into columns, nested fields dotted', () => {
    expect(jsonRows('[{"name":"PE1","loop":{"ip":"1.1.1.1"},"vlans":[10,20]},{"name":"PE2","site":"Ottawa"}]')).toEqual([
      ['name', 'loop.ip', 'vlans', 'site'], ['PE1', '1.1.1.1', '10, 20', ''], ['PE2', '', '', 'Ottawa']]);
  });
  it('finds the list inside a wrapper and names object entries', () => {
    expect(jsonRows('{"routers":[{"n":1},{"n":2}]}')).toEqual([['n'], ['1'], ['2']]);
    expect(jsonRows('{"PE1":{"as":65000},"PE2":{"as":65001}}')).toEqual([['name', 'as'], ['PE1', '65000'], ['PE2', '65001']]);
  });
  it('falls back to key and value, and explains bad JSON', () => {
    expect(jsonRows('{"a":1,"b":{"c":true}}')).toEqual([['key', 'value'], ['a', '1'], ['b.c', 'true']]);
    expect(() => jsonRows('{oops')).toThrow(/not valid JSON/);
  });
});
