// Database Studio: what the 1.1 audit found (PB-NEW-089 to 120, and the bugs seen beside them).
import { describe, it, expect } from 'vitest';
import { createRequire } from 'module';
import * as M from '../src/database/model';
import { toSqlite, fromSqlite, sqlite } from '../src/database/sqlite';

const require = createRequire(import.meta.url);
const locate = (f: string) => require.resolve(`sql.js/dist/${f}`);
const base = (...tables: M.Table[]): M.Base => ({ ...M.newBase('B'), tables });
const field = (t: M.Table, name: string) => t.fields.find(f => f.name === name)!;
const col = (t: M.Table, name: string) => t.rows.map(r => r.v[field(t, name).id]);
const make = async (sql: string, args?: unknown[]) => { const SQL = await sqlite(locate), db = new SQL.Database(); if (args) db.run(sql, args as never); else db.run(sql); const b = db.export(); db.close(); return b; };
const edit = async (bytes: Uint8Array, sql: string) => { const SQL = await sqlite(locate), db = new SQL.Database(bytes); db.run(sql); const b = db.export(); db.close(); return b; };

describe('what a column holds', () => {
  it('codes, long numbers, phone numbers stay as written (096)', () => {
    const t = M.tableFrom('T', [['Code', 'Card', 'Phone', 'N'], ['00123', '4111111111111111', '613 555 0199', '12'], ['7', '4111111111111112', '613 555 0100', '0.5']]);
    expect(t.fields.map(f => f.type)).toEqual(['text', 'text', 'text', 'number']);
    expect(col(t, 'Code')).toEqual(['00123', '7']);
    expect(M.sheetText('00123')).toBe("'00123"); expect(M.sheetText('=1+1')).toBe("'=1+1"); expect(M.sheetText('Pen')).toBe('Pen'); expect(M.sheetText(12)).toBe('12');
  });
  it('keeps the currency, and never adds two together (097)', () => {
    const t = M.tableFrom('T', [['A', 'B'], ['€10.00', '€10.00'], ['€5.50', '$5.50']]);
    expect(t.fields.map(f => [f.type, f.unit])).toEqual([['money', 'EUR'], ['text', undefined]]);
    expect(M.toText(t.fields[0], 10)).toMatch(/10.00 EUR/);
    const f = t.fields[0];
    expect(M.typed(t, f, '$7').v).toBe('$7'); expect(M.typed(t, f, '7').v).toBe(7); expect(M.typed(t, f, '7 €').v).toBe(7);
    expect(M.aggregate([10, 5.5, '$7'], 'sum')).toBe(15.5); expect(M.notNumbers([10, '$7', null])).toBe(1);
    /* a field with no currency yet takes the first one typed */
    expect(M.typed(t, { id: 'x', name: 'x', type: 'money' }, '£3')).toEqual({ v: 3, unit: 'GBP' });
  });
  it('percent keeps its meaning (098)', () => {
    const t = M.tableFrom('T', [['Rate', 'Mixed'], ['5%', '5%'], ['12.5 %', '0.05']]);
    expect(t.fields.map(f => [f.type, f.unit])).toEqual([['number', '%'], ['text', undefined]]);
    expect(M.toText(t.fields[0], 12.5)).toBe('12.5%');
  });
  it('dates: real ones only, whole ones only (099, 101)', () => {
    expect(M.isoDate('31/02/2026')).toBeNull(); expect(M.isoDate('2026-02-30')).toBeNull(); expect(M.isoDate('2028-02-29')).toBe('2028-02-29'); expect(M.isoDate('2026-02-29')).toBeNull();
    expect(M.isoDate('2026-11-30 14:20')).toBeNull(); expect(M.isoDate('2026-11-305')).toBeNull(); expect(M.isoDate('2026-11-30 00:00:00')).toBe('2026-11-30');
  });
  it('03/04/2026 goes by its column, or is asked (100)', () => {
    expect(M.isoDate('03/04/2026', 'dmy')).toBe('2026-04-03'); expect(M.isoDate('03/04/2026', 'mdy')).toBe('2026-03-04'); expect(M.isoDate('03/04/2026', null)).toBeNull();
    const us = [['D'], ['03/04/2026'], ['12/25/2026']], doubt = [['D'], ['03/04/2026'], ['05/06/2026']];
    expect(col(M.tableFrom('T', us, 'dmy'), 'D')).toEqual(['2026-03-04', '2026-12-25']);
    expect(M.doubtfulDates(us)).toEqual([]); expect(M.doubtfulDates(doubt)).toEqual([{ name: 'D', example: '03/04/2026' }]);
    expect(col(M.tableFrom('T', doubt, 'mdy'), 'D')).toEqual(['2026-03-04', '2026-05-06']);
    /* a column that has both cannot be told apart: it stays as written */
    expect(M.tableFrom('T', [['D'], ['13/04/2026'], ['04/13/2026'], ['03/04/2026']]).fields[0].type).toBe('text');
  });
});

describe('totals and filters', () => {
  it('are not rounded, and are empty when there is nothing to total (102, 103)', () => {
    expect(M.aggregate([0.001, 0.002], 'sum')).toBe(0.003); expect(M.aggregate([0.1, 0.2], 'sum')).toBe(0.3); expect(M.aggregate([1, 2, 2], 'avg')).toBeCloseTo(5 / 3, 12);
    for (const fn of ['sum', 'avg', 'min', 'max'] as const) expect(M.aggregate([null, 'TBD'], fn)).toBeNull();
    expect(M.aggregate(Array.from({ length: 300_000 }, (_, i) => i), 'max')).toBe(299_999);
  });
  it('say what they leave out (104)', () => {
    const t = M.tableFrom('T', [['Who', 'N'], ['a', '1'], ['b', '2']]); t.rows[1].v[t.fields[1].id] = 'TBD';
    const r = M.runQuery(base(t), { table: t.id, filters: [], match: 'all', group: t.fields[0].id, aggs: [{ fn: 'sum', field: t.fields[1].id }] });
    expect(r.skipped).toBe(1); expect(r.rows).toEqual([['a', 1], ['b', '']]);
  });
  it('a filter on a field that is gone lets nothing through (105)', () => {
    const t = M.tableFrom('T', [['Who'], ['a'], ['b']]);
    expect(M.visible(t, { filters: [{ field: 'gone', op: 'is', value: 'a' }] })).toEqual([]);
  });
  it('groups links by record, and names with commas stay whole (106, 107)', () => {
    const c = M.tableFrom('C', [['Name'], ['Smith, John'], ['Lee'], ['Lee']]), o = M.tableFrom('O', [['N'], ['1'], ['2'], ['3']]), l: M.Field = { id: 'lk', name: 'C', type: 'link', link: c.id };
    o.fields.push(l); o.rows.forEach((r, i) => { r.v.lk = [c.rows[i].id]; });
    const b = base(c, o);
    expect(M.runQuery(b, { table: o.id, filters: [], match: 'all', group: 'lk', aggs: [{ fn: 'sum', field: o.fields[0].id }] }).rows).toEqual([['Lee', 2], ['Lee', 3], ['Smith, John', 1]]);
    expect(M.visible(o, { filters: [{ field: 'lk', op: 'is', value: 'smith, john' }] }, b)).toHaveLength(1);
  });
  it('the largest groups come first when asked', () => {
    const t = M.tableFrom('T', [['Who', 'N'], ['a', '1'], ['b', '9'], ['c', '4']]);
    expect(M.runQuery(base(t), { table: t.id, filters: [], match: 'all', group: t.fields[0].id, aggs: [{ fn: 'sum', field: t.fields[1].id }], largest: true }).rows.map(r => r[0])).toEqual(['b', 'c', 'a']);
  });
  it('stay quick on many equal rows (111, 112, 114)', () => {
    const t = M.tableFrom('T', [['Who'], ...Array.from({ length: 150_000 }, () => ['same'])]), at = Date.now();
    expect(M.duplicates(t, [t.fields[0].id])[0]).toHaveLength(150_000);
    expect(M.runQuery(base(t), { table: t.id, filters: [], match: 'all', group: t.fields[0].id, aggs: [] }).rows).toEqual([['same', 150_000]]);
    expect(Date.now() - at).toBeLessThan(20_000);
  }, 60_000);
});

describe('duplicates', () => {
  it('C, C++ and C# are three; Bengali vowels count (110)', () => {
    const t = M.tableFrom('T', [['L'], ['C'], ['C++'], ['C#'], ['কি'], ['কা'], ['Café Inc.'], ['cafe  inc']]);
    expect(M.duplicates(t, [t.fields[0].id]).map(g => g.map(r => r.v[t.fields[0].id]))).toEqual([['Café Inc.', 'cafe  inc']]);
  });
  it('what would be lost is told, and "no" is an answer (108, 109)', () => {
    const t = M.tableFrom('T', [['Who', 'Phone', 'Paid', 'Note'], ['A', '1-1', 'no', ''], ['A', '2-2', 'yes', 'hi']]), [who, phone, paid, note] = t.fields;
    expect(M.conflicts(t, t.rows).map(c => [c.field.name, c.kept, c.lost])).toEqual([['Phone', '1-1', ['2-2']], ['Paid', '☐', ['✓']]]);
    const m = M.merge(base(t), t.id, t.rows.map(r => r.id)).tables[0].rows;
    expect([who, phone, paid, note].map(f => m[0].v[f.id])).toEqual(['A', '1-1', false, 'hi']);
  });
});

describe('kept whole', () => {
  it('nothing is cut when a database is read back (115)', () => {
    const t = M.tableFrom('T', [['A'], ['x']]); t.fields[0].options = Array.from({ length: 900 }, (_, i) => `o${i}`); t.rows[0].v[t.fields[0].id] = 'y'.repeat(300_000);
    for (let i = 0; i < 700; i++) t.fields.push({ id: `f${i}`, name: 'n'.repeat(200), type: 'text' });
    expect(M.cleanBase(JSON.parse(JSON.stringify(base(t))))!.tables[0]).toEqual(t);
  });
  it('a Live record keeps its line when others are deleted, added or sorted (117)', () => {
    const t = M.tableFrom('T', [['A', 'B'], ['x', '1'], ['y', '2'], ['z', '3']]), b = base(t); b.lines = M.linesOf(b);
    const c = M.copyBase(b); c.tables[0].rows = [c.tables[0].rows[2], { id: 'new', v: { [t.fields[0].id]: 'n' } }, c.tables[0].rows[0]]; c.tables[0].fields.reverse(); c.lines = M.linesOf(c);
    expect(M.liveGrid(c.tables[0], c)).toEqual([['A', 'B'], ['x', '1'], ['', ''], ['z', '3'], ['n', '']]);
    expect(M.cleanBase(JSON.parse(JSON.stringify(c)))!.lines).toEqual(c.lines);
  });
  it('a kind changed and changed back keeps the values; a link finds its records by name', () => {
    const c = M.tableFrom('C', [['Name'], ['Bell'], ['Smith, John']]), t = M.tableFrom('T', [['P', 'Who'], ['$1,240.50', 'bell'], ['$3.00', 'Smith, John'], ['$1.00', 'Nobody']]), b = base(c, t), [p, who] = t.fields;
    const text: M.Field = { ...p, type: 'text', unit: undefined }; M.retype(b, t, p, text); const back: M.Field = { id: p.id, name: 'P', type: 'money' }; M.retype(b, t, text, back);
    expect(t.rows.map(r => r.v[p.id])).toEqual([1240.5, 3, 1]); expect(back.unit).toBe('$');
    M.retype(b, t, who, { ...who, type: 'link', link: c.id });
    expect(t.rows.map(r => r.v[who.id])).toEqual([[c.rows[0].id], [c.rows[1].id], ['Nobody']]);
  });
  it('Clean leaves several currencies alone', () => {
    const t = M.tableFrom('T', [['P'], ['$1.00'], ['€2.00']]), r = M.clean(base(t), t.id, t.fields[0].id, 'numbers');
    expect([r.changed, r.units]).toEqual([0, ['$', 'EUR']]);
  });
});

describe('SQLite', () => {
  it('what another program changed in a file saved here comes in, with the views kept (089)', async () => {
    const c = M.tableFrom('C', [['Name'], ['Bell'], ['Hydro']]), o = M.tableFrom('O', [['What', 'N', 'Old'], ['one', '1', 'p'], ['two', '2', 'q'], ['three', '3', 'r']]);
    o.fields.push({ id: 'lk', name: 'Cust', type: 'link', link: c.id }); o.rows.forEach((r, i) => { r.v.lk = i < 2 ? [c.rows[i].id] : []; });
    o.views.push({ id: 'vb', name: 'Mine', kind: 'gallery' });
    const b = base(c, o), file = await toSqlite(b, locate);
    expect(await fromSqlite(file, 'x', locate)).toEqual(b);
    const g = await fromSqlite(await edit(file, `UPDATE O SET N = 20 WHERE id = 2; DELETE FROM O WHERE id = 1; INSERT INTO O (id, What, N) VALUES (9, 'nine', 9); ALTER TABLE O DROP COLUMN Old; ALTER TABLE O ADD COLUMN Extra TEXT; UPDATE O SET Extra = 'e' WHERE id = 3;
      INSERT INTO "O Cust" VALUES (3, 2), (9, 1); CREATE TABLE more (a TEXT); INSERT INTO more VALUES ('m')`), 'x', locate), t = g.tables[1];
    expect(col(t, 'What')).toEqual(['two', 'three', 'nine']); expect(col(t, 'N')).toEqual([20, 3, 9]); expect(col(t, 'Extra')).toEqual([null, 'e', null]); expect(field(t, 'Old')).toBeUndefined();
    expect(t.rows.slice(0, 2).map(r => r.id)).toEqual([o.rows[1].id, o.rows[2].id]); expect(t.views).toEqual(o.views);
    expect(t.rows.map(r => M.toText(field(t, 'Cust'), r.v.lk, g))).toEqual(['Hydro', 'Hydro', 'Bell']);
    expect(g.tables[2].name).toBe('more');
  });
  it('a table too big is refused, many tables are not (090, 091)', async () => {
    await expect(fromSqlite(await make('CREATE TABLE big (a INTEGER); WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 200001) INSERT INTO big SELECT i FROM n'), 'x', locate)).rejects.toThrow(/200/);
    expect((await fromSqlite(await make(Array.from({ length: 230 }, (_, i) => `CREATE TABLE t${i} (a)`).join(';')), 'x', locate)).tables).toHaveLength(230);
  }, 60_000);
  it('bytes come in and go out as they are (092)', async () => {
    const b = await fromSqlite(await edit(await make('CREATE TABLE p (name TEXT, pic BLOB)'), "INSERT INTO p VALUES ('a', x'00ff10'), ('b', NULL)"), 'x', locate), t = b.tables[0];
    expect(M.toText(field(t, 'pic'), t.rows[0].v[field(t, 'pic').id])).toBe('(3 bytes)');
    const SQL = await sqlite(locate), db = new SQL.Database(await toSqlite(b, locate));
    expect(db.exec('SELECT hex(pic), typeof(pic) FROM p')[0].values).toEqual([['00FF10', 'blob'], ['', 'null']]); db.close();
    expect(await fromSqlite(await toSqlite(b, locate), 'x', locate)).toEqual(b);
  });
  it('tables without row ids; keys of several columns; links that find nothing (093, 094, 095)', async () => {
    const b = await fromSqlite(await make(`CREATE TABLE room (b TEXT, n INTEGER, label TEXT, PRIMARY KEY (b, n)) WITHOUT ROWID; INSERT INTO room VALUES ('East', 1, 'E1'), ('West', 1, 'W1'), ('West', 2, 'W2');
      CREATE TABLE desk (id INTEGER PRIMARY KEY, name TEXT, b TEXT, n INTEGER, boss INTEGER REFERENCES desk(id), FOREIGN KEY (b, n) REFERENCES room(b, n)); INSERT INTO desk VALUES (1, 'd1', 'West', 1, NULL), (2, 'd2', 'East', 1, 1), (3, 'd3', 'West', 2, 77)`), 'x', locate);
    const d = b.tables.find(t => t.name === 'desk')!, say = (n: string) => d.rows.map(r => M.toText(field(d, n), r.v[field(d, n).id], b));
    expect(say('room')).toEqual(['W1', 'E1', 'W2']); expect(say('b')).toEqual(['West', 'East', 'West']); expect(say('boss')).toEqual(['', 'd1', '77']);
    expect(await fromSqlite(await toSqlite(b, locate), 'x', locate)).toEqual(b);
  });
  it('codes, times and long numbers are not changed (096)', async () => {
    const b = await fromSqlite(await make("CREATE TABLE t (code TEXT, at DATETIME, big INTEGER, day DATE, ok BOOLEAN); INSERT INTO t VALUES ('00123', '2026-11-30 14:20:00', 9007199254740993, '2026-11-30', 1), ('5', '2026-12-01 08:00:00', 2, NULL, NULL)"), 'x', locate), t = b.tables[0];
    expect(['code', 'at', 'big', 'day', 'ok'].map(n => col(t, n))).toEqual([['00123', '5'], ['2026-11-30 14:20:00', '2026-12-01 08:00:00'], ['9007199254740993', '2'], ['2026-11-30', null], [true, null]]);
  });
  it('a table that cannot be read is named, the others open', async () => {
    const f = await edit(await make("CREATE TABLE t (a TEXT); INSERT INTO t VALUES ('x')"), "PRAGMA writable_schema = ON; INSERT INTO sqlite_master (type, name, tbl_name, rootpage, sql) VALUES ('table', 'find', 'find', 0, 'CREATE VIRTUAL TABLE find USING nosuch(a)')");
    const left: string[] = [], b = await fromSqlite(f, 'x', locate, left);
    expect(b.tables.map(t => t.name)).toEqual(['t']); expect(left).toEqual(['find']);
  });
});

describe('a table whose name SQLite keeps for itself', () => {
  it('saves and opens again with its name (sqlite_export from a CSV)', async () => {
    const b: M.Base = { id: 'b1', name: 'x', created: 1, updated: 2, tables: [{ id: 't1', name: 'sqlite_export', fields: [{ id: 'f1', name: 'Name', type: 'text' }], rows: [{ id: 'r1', v: { f1: 'a' } }], views: [{ id: 'v1', name: 'Grid', kind: 'grid' }] }] };
    const file = await toSqlite(b, locate);
    expect(await fromSqlite(file, 'x', locate)).toEqual(b);
    const SQL = await sqlite(locate), db = new SQL.Database(file);
    expect(db.exec("SELECT name FROM sqlite_master WHERE type = 'table' AND name LIKE '%export'")[0].values.flat()).toEqual(['_sqlite_export']);
    db.close();
  });
});
