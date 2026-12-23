import { describe, it, expect } from 'vitest';
import { createRequire } from 'module';
import { newBase, tableFrom, fromText, num, isoDate, guessType, visible, runQuery, duplicates, merge, clean, toText, gridOf, cleanBase, uid, type Base, type Table } from '../src/database/model';
import { toSqlite, fromSqlite, sqlite } from '../src/database/sqlite';

const require = createRequire(import.meta.url);
const locate = (f: string) => require.resolve(`sql.js/dist/${f}`);

function shop(): Base {
  const b = newBase('Shop');
  const customers = tableFrom('Customers', [['Name', 'City'], ['ACME Supplies', 'Ottawa'], ['Northline', 'Toronto'], ['acme  supplies', 'Ottawa']]);
  const bills = tableFrom('Bills', [['Bill', 'Amount', 'Date', 'Status'], ['0412', '$1,240.00', '2026-11-30', 'Paid'], ['0398', '$980.50', '30/10/2026', 'Due'], ['55', '$96.10', 'Nov 18, 2026', 'Paid'], ['56', '$40.00', '2026-12-01', 'Due'], ['57', '$12.00', '2026-12-02', 'Paid'], ['58', '$8.00', '2026-12-03', 'Due']]);
  const link = { id: uid('f'), name: 'Customer', type: 'link' as const, link: customers.id };
  bills.fields.push(link);
  bills.rows[0].v[link.id] = [customers.rows[0].id]; bills.rows[1].v[link.id] = [customers.rows[2].id]; bills.rows[2].v[link.id] = [customers.rows[1].id];
  b.tables = [customers, bills];
  return b;
}
const field = (t: Table, name: string) => t.fields.find(f => f.name === name)!;

describe('values', () => {
  it('numbers, dates and kinds of column', () => {
    expect(num('$1,240.00')).toBe(1240); expect(num('1.240,50')).toBe(1240.5); expect(num('(12)')).toBe(-12); expect(num('abc')).toBeNull();
    expect(isoDate('30/10/2026')).toBe('2026-10-30'); expect(isoDate('Nov 18, 2026')).toBe('2026-11-18'); expect(isoDate('nope')).toBeNull();
    expect(guessType(['$1.00', '$2.50'])).toBe('money'); expect(guessType(['1', '2.5'])).toBe('number'); expect(guessType(['2026-01-01', '1/2/2026'])).toBe('date');
    expect(guessType(['a@b.co'])).toBe('email'); expect(guessType(['Paid', 'Due', 'Paid', 'Due', 'Paid', 'Due'])).toBe('select'); expect(guessType(['yes', 'no'])).toBe('check');
  });
  it('a table read from rows of text', () => {
    const b = shop(), bills = b.tables[1];
    expect(bills.fields.map(f => f.type)).toEqual(['text', 'money', 'date', 'select', 'link']);
    expect(bills.rows[1].v[field(bills, 'Date').id]).toBe('2026-10-30');
    expect(toText(field(bills, 'Customer'), bills.rows[0].v[field(bills, 'Customer').id], b)).toBe('ACME Supplies');
    expect(fromText({ id: 'x', name: 'x', type: 'tags' }, 'a, b;c')).toEqual(['a', 'b', 'c']);
  });
});

describe('views and queries', () => {
  it('filters (all or any), search and sort', () => {
    const b = shop(), t = b.tables[1], st = field(t, 'Status'), amt = field(t, 'Amount');
    expect(visible(t, { filters: [{ field: st.id, op: 'is', value: 'paid' }], sort: [{ field: amt.id, desc: true }] }, b).map(r => r.v[amt.id])).toEqual([1240, 96.1, 12]);
    expect(visible(t, { filters: [{ field: amt.id, op: 'gt', value: '500' }, { field: st.id, op: 'is', value: 'Due' }], match: 'any' }, b)).toHaveLength(4);
    expect(visible(t, { filters: [{ field: field(t, 'Customer').id, op: 'contains', value: 'acme' }] }, b)).toHaveLength(2);
    expect(visible(t, { filters: [{ field: field(t, 'Date').id, op: 'lt', value: '2026-11-01' }] }, b)).toHaveLength(1);
    expect(visible(t, {}, b, 'northline')).toHaveLength(1);
  });
  it('grouped with sums; dates by month', () => {
    const b = shop(), t = b.tables[1];
    expect(runQuery(b, { table: t.id, filters: [], match: 'all', group: field(t, 'Status').id, aggs: [{ fn: 'count' }, { field: field(t, 'Amount').id, fn: 'sum' }] })).toEqual({ columns: ['Status', 'Count', 'Sum of Amount'], rows: [['Due', 3, 1028.5], ['Paid', 3, 1348.1]] });
    expect(runQuery(b, { table: t.id, filters: [], match: 'all', group: field(t, 'Date').id, aggs: [{ fn: 'count' }] }).rows.map(r => r[0])).toEqual(['2026-10', '2026-11', '2026-12']);
  });
});

describe('duplicates and cleaning', () => {
  it('finds records that are the same but for case and spaces, and merges them (links follow)', () => {
    const b = shop(), c = b.tables[0], bills = b.tables[1];
    const groups = duplicates(c, [field(c, 'Name').id]);
    expect(groups).toHaveLength(1);
    const m = merge(b, c.id, groups[0].map(r => r.id));
    expect(m.tables[0].rows).toHaveLength(2);
    expect(m.tables[1].rows[1].v[field(bills, 'Customer').id]).toEqual([c.rows[0].id]);
    expect(b.tables[0].rows).toHaveLength(3);
  });
  it('tidies a field', () => {
    const b = shop(), c = b.tables[0], r = clean(b, c.id, field(c, 'Name').id, 'title');
    expect(r.changed).toBe(2);
    expect(r.base.tables[0].rows[2].v[field(c, 'Name').id]).toBe('Acme  Supplies');
    expect(clean(r.base, c.id, field(c, 'Name').id, 'trim').base.tables[0].rows[2].v[field(c, 'Name').id]).toBe('Acme Supplies');
  });
});

describe('saved and read back', () => {
  it('a database survives being kept (and junk does not)', () => {
    const b = shop();
    expect(cleanBase(JSON.parse(JSON.stringify(b)))).toEqual(b);
    expect(cleanBase({ id: 'x y', tables: [] })).toBeNull();
  });
  it('rows of text for Sheets', () => { const b = shop(); expect(gridOf(b.tables[1], b)[1]).toEqual(['0412', '1240', '2026-11-30', 'Paid', 'ACME Supplies']); });
  it('SQLite: saved here, opened exactly as it was', async () => {
    const b = shop(), bytes = await toSqlite(b, locate);
    expect(bytes.subarray(0, 15)).toEqual(new TextEncoder().encode('SQLite format 3'));
    expect(await fromSqlite(bytes, 'shop.sqlite', locate)).toEqual(b);
  });
  it('SQLite: real tables, with a join table for each link', async () => {
    const SQL = await sqlite(locate), db = new SQL.Database(await toSqlite(shop(), locate));
    expect(db.exec('SELECT COUNT(*) FROM "Bills"')[0].values[0][0]).toBe(6);
    expect(db.exec('SELECT SUM("Amount") FROM "Bills"')[0].values[0][0]).toBeCloseTo(2376.6);
    expect(db.exec('SELECT COUNT(*) FROM "Bills Customer"')[0].values[0][0]).toBe(3);
    db.close();
  });
  it("SQLite: someone else's file, foreign keys read as links", async () => {
    const SQL = await sqlite(locate), db = new SQL.Database();
    db.run('CREATE TABLE customers (id INTEGER PRIMARY KEY, name TEXT); CREATE TABLE orders (id INTEGER PRIMARY KEY, total REAL, customer INTEGER REFERENCES customers(id), placed DATE)');
    db.run("INSERT INTO customers VALUES (1, 'ACME'), (2, 'Northline'); INSERT INTO orders VALUES (10, 99.5, 2, '2026-11-02'), (11, 5, 1, '2026-11-03')");
    const b = await fromSqlite(db.export(), 'shop.db', locate); db.close();
    const orders = b.tables.find(t => t.name === 'orders')!, cust = field(orders, 'customer');
    expect(b.name).toBe('shop');
    expect(cust.type).toBe('link');
    expect(toText(cust, orders.rows[0].v[cust.id], b)).toBe('Northline');
    expect(field(orders, 'placed').type).toBe('date');
    expect(b.tables.find(t => t.name === 'customers')!.fields[0].name).toBe('name');
    await expect(fromSqlite(new TextEncoder().encode('not a db'), 'x.db', locate)).rejects.toThrow();
  });
  it("reads a column's kind from its name too", () => {
    const tb = tableFrom('Bills', [['Client', 'Status', 'Amount', 'Tags'], ['ACME', 'Open', '1240.00', 'office, paper'], ['Zeta', 'Paid', '55.50', 'phone'], ['Power', 'Open', '180.00', '']]);
    expect(tb.fields.map(f => f.type)).toEqual(['text', 'select', 'money', 'tags']);
    expect(tb.fields[1].options).toEqual(['Open', 'Paid']);
    expect(tb.fields[3].options).toEqual(['office', 'paper', 'phone']);
    expect(tb.rows[0].v[tb.fields[3].id]).toEqual(['office', 'paper']);
  });
});
