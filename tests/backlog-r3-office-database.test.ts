// Round 3 (office): Database Studio's amounts, sorting, totals, date order and SQLite search indexes.
import { describe, it, expect } from 'vitest';
import { createRequire } from 'module';
import * as M from '../src/database/model';
import { fromSqlite, sqlite } from '../src/database/sqlite';

const require = createRequire(import.meta.url);
const locate = (f: string) => require.resolve(`sql.js/dist/${f}`);

describe('Database Studio (T52-2, T99-2)', () => {
  it('reads trailing minus, South Asian and apostrophe grouping', () => {
    expect(['1,234.56-', '1.234-', '1,23,456.78', "1'234.56"].map(M.num)).toEqual([-1234.56, -1.234, 123456.78, 1234.56]);
  });
  it('knows more currencies', () => {
    expect(['A$100', 'AU$1,234.56', 'NZ$50', 'HK$100', 'SG$100', 'R$100', 'MX$100', '100 AUD', 'CHF 100', '100 CNY', '₩500', '₽500'].map(x => M.amount(x)?.unit))
      .toEqual(['AUD', 'AUD', 'NZD', 'HKD', 'SGD', 'BRL', 'MXN', 'AUD', 'CHF', 'CNY', 'KRW', 'RUB']);
    expect(['CA$100', 'C$100', 'US$100', '$5'].map(x => M.amount(x)?.unit)).toEqual(['CAD', 'CAD', 'USD', '$']);
  });
});

const table = (vals: M.Value[], extra?: M.Field) => {
  const t = M.newTable('T'), f: M.Field = { id: 'amt', name: 'Amount', type: 'number' };
  t.fields = [{ id: 'name', name: 'Name', type: 'text' }, f, ...(extra ? [extra] : [])];
  t.rows = vals.map((v, i) => ({ id: `r${i}`, v: { name: `n${i}`, amt: v } }));
  return t;
};

describe('sorting newest first (T1-1)', () => {
  it('turns round the order within each kind, numbers still before words', () => {
    const t = table([5, 'b', 20, 'a', null]);
    const got = M.visible(t, { sort: [{ field: 'amt', desc: true }] }).map(r => r.v.amt);
    expect(got).toEqual([null, 20, 5, 'b', 'a']);
  });
});

describe('the totals row (H9-23, T1-18)', () => {
  it('shows the count even when the first column has a total of its own', () => {
    const t = table([1, 2, 3]);
    t.fields = [t.fields[1], t.fields[0]];
    const b: M.Base = { ...M.newBase('B'), tables: [t] };
    const r = M.runQuery(b, { table: t.id, filters: [], match: 'all', aggs: [{ fn: 'sum', field: 'amt' }, { fn: 'count' }] });
    expect(r.rows[r.rows.length - 1]).toEqual([6, '3']);
  });
  it('is not counted as a record', () => {
    const t = table([1, 2, 3, 4, 5]);
    const b: M.Base = { ...M.newBase('B'), tables: [t] };
    const r = M.runQuery(b, { table: t.id, filters: [], match: 'all', aggs: [{ fn: 'count' }] });
    expect([r.rows.length, M.recordCount(r)]).toEqual([6, 5]);
    const g = M.runQuery(b, { table: t.id, filters: [], match: 'all', group: 'name', aggs: [{ fn: 'count' }] });
    expect(M.recordCount(g)).toBe(5);
  });
});

describe('date order (T1-22)', () => {
  it('reads the month first where the year comes first', () => {
    expect([M.orderOf(['year', 'literal', 'month', 'literal', 'day']), M.orderOf(['month', 'literal', 'day', 'literal', 'year']), M.orderOf(['day', 'literal', 'month', 'literal', 'year'])]).toEqual(['mdy', 'mdy', 'dmy']);
  });
});

describe('a SQLite search index (T1-5)', () => {
  it('does not bring in its _content table', async () => {
    const SQL = await sqlite(locate), db = new SQL.Database();
    db.run("CREATE VIRTUAL TABLE docs USING fts4(body); INSERT INTO docs(body) VALUES ('hello'); CREATE TABLE notes(a TEXT); INSERT INTO notes VALUES ('x');");
    const bytes = db.export(); db.close();
    const b = await fromSqlite(bytes, 'f.sqlite', locate);
    expect(b.tables.map(x => x.name)).not.toContain('docs_content');
    expect(b.tables.map(x => x.name)).toContain('notes');
  });
});
