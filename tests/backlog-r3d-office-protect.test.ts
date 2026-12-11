// H3-7: on a protected sheet, merged cells, highlight rules, allowed values, tables and sparklines are format changes:
// refused unless the protection allows Format cells, as Excel does.
import { describe, it, expect } from 'vitest';
import { newSheet, key, bookToJson, bookFromJson, type Sheet } from '../src/office/sheet-io';
import { broken } from '../src/office/sheet-protect';

const copy = (s: Sheet): Sheet => bookFromJson(JSON.parse(JSON.stringify(bookToJson([s]))))[0];
function sheet(a: Record<string, string>): Sheet {
  const s = newSheet('P'); s.cells.set(key(0, 0), 'x'); s.cells.set(key(1, 0), '2');
  s.protect = { a: { sheet: '1', ...a } };
  return s;
}
const changes: [string, (s: Sheet) => void][] = [
  ['merge', s => { s.merges = ['A1:B1']; }],
  ['highlight rule', s => { s.cf = [{ ref: 'A1:A2', type: 'cellIs', op: 'greaterThan', f: ['1'], fill: '#eeeeee' } as never]; }],
  ['rule of allowed values', s => { s.valid = [{ ref: 'A2', type: 'whole', op: 'between', f1: '1', f2: '9' } as never]; }],
  ['table', s => { s.tables = [{ name: 'T1', ref: 'A1:A2' } as never]; }],
  ['sparkline', s => { s.sparks = [{ at: 'B2', src: 'A1:A2', kind: 'line' } as never]; }],
];

describe('a protected sheet and format changes', () => {
  for (const [name, f] of changes) {
    it(`refuses a ${name} by default`, () => {
      const was = sheet({}), now = copy(was); f(now);
      expect(broken(was, now)).toBe(true);
    });
    it(`lets a ${name} through when Format cells is allowed`, () => {
      const was = sheet({ formatCells: '0' }), now = copy(was); f(now);
      expect(broken(was, now)).toBe(false);
    });
  }
  it('still refuses typing in a locked cell when Format cells is allowed', () => {
    const was = sheet({ formatCells: '0' }), now = copy(was); now.cells.set(key(0, 0), 'y');
    expect(broken(was, now)).toBe(true);
  });
});
