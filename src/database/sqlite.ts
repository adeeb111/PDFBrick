/* SQLite files for Database Studio (sql.js: SQLite as WebAssembly, loaded only when a .sqlite or .db file is opened or
   saved). Saving writes real tables (numbers as REAL, ticks as INTEGER, the rest TEXT), a join table for each link
   field (with foreign keys), and the whole database as PDFBrick keeps it in _pdfbrick, so it opens again exactly.
   Opening reads the real tables, always: what another program changed in a file saved here since comes in, and
   _pdfbrick adds what tables cannot hold (views, kinds of field, choices). In any other SQLite file a column that is a
   foreign key becomes a link to that table. A table too big to open is refused, never cut short. */
import type { SqlJsStatic, Database } from 'sql.js';
import { t } from '../i18n/i18n';
import { uid, guessType, cleanBase, copyBase, isBlob, blobText, blobBytes, type Base, type Table, type Field, type FieldType, type Row, type Value } from './model';

let engine: Promise<SqlJsStatic> | null = null;
/** The SQLite engine (from the app's own files; in the tests, from node_modules). One that did not load is tried again
 *  the next time. */
export function sqlite(locate?: (file: string) => string): Promise<SqlJsStatic> {
  engine ??= (async () => {
    const init = (await import('sql.js')).default;
    if (locate) return init({ locateFile: locate });
    const url = (await import('sql.js/dist/sql-wasm.wasm?url')).default;
    return init({ locateFile: () => url });
  })().catch(e => { engine = null; throw e; });
  return engine;
}

/** The most records a table can have here, and the most bytes of pictures and files in its cells. */
export const MAX_ROWS = 200_000;
const MAX_BLOBS = 100 * 1024 * 1024;
export const tooMany = (name: string, n: number) => new Error(t('{table} has {n} records; a table here holds up to {max}. Nothing was brought in.', { table: name, n: n.toLocaleString(), max: MAX_ROWS.toLocaleString() }));

const q = (s: string) => `"${s.replace(/"/g, '""')}"`;
const sqlType = (t: FieldType) => (t === 'number' || t === 'money' ? 'REAL' : t === 'check' ? 'INTEGER' : 'TEXT');
type Cell = string | number | Uint8Array | null;
const plain = (s: string) => [...s].filter(c => c >= ' ').join('');

/** What a database's tables, columns and join tables are called in its SQLite file. */
function plan(base: Base) {
  const used = new Set<string>(['_pdfbrick']);
  /* (SQLite keeps names starting "sqlite_" for itself and refuses a table called so: a CSV named sqlite_export.csv) */
  const unique = (raw: string) => { const s = /^sqlite_/i.test(plain(raw)) ? `_${raw}` : raw; let n = plain(s).slice(0, 60) || 'table', k = 2; while (used.has(n.toLowerCase())) n = `${plain(s).slice(0, 56)} ${k++}`; used.add(n.toLowerCase()); return n; };
  const names = new Map(base.tables.map(t => [t.id, unique(t.name)]));
  const tables = base.tables.map(t => {
    const taken = new Set<string>(['id']), col = (f: Field) => { let n = plain(f.name).slice(0, 60) || 'field', k = 2; while (taken.has(n.toLowerCase())) n = `${plain(f.name).slice(0, 56)} ${k++}`; taken.add(n.toLowerCase()); return n; };
    return { t, name: names.get(t.id)!, cols: t.fields.filter(f => f.type !== 'link').map(f => ({ f, name: col(f) })) };
  });
  const joins = base.tables.flatMap(t => t.fields.filter(f => f.type === 'link' && f.link && names.has(f.link)).map(f => ({ t, f, name: unique(`${names.get(t.id)} ${f.name}`), from: names.get(t.id)!, to: names.get(f.link!)! })));
  return { tables, joins };
}

/** A database's tables in a new SQLite database. */
function build(SQL: SqlJsStatic, base: Base): Database {
  const db = new SQL.Database(), { tables, joins } = plan(base);
  db.run('PRAGMA foreign_keys = ON');
  db.run('CREATE TABLE _pdfbrick (key TEXT PRIMARY KEY, value TEXT)');
  const rowNo = new Map<string, number>();
  db.run('BEGIN');
  for (const { t, name, cols } of tables) {
    db.run(`CREATE TABLE ${q(name)} (id INTEGER PRIMARY KEY${cols.map(c => `, ${q(c.name)} ${sqlType(c.f.type)}`).join('')})`);
    const ins = db.prepare(`INSERT INTO ${q(name)} VALUES (?${cols.map(() => ', ?').join('')})`);
    t.rows.forEach((r, i) => {
      rowNo.set(r.id, i + 1);
      ins.run([i + 1, ...cols.map(({ f }): Cell => { const v = r.v[f.id]; return v === null || v === undefined ? null : Array.isArray(v) ? v.join(', ') : typeof v === 'boolean' ? (v ? 1 : 0) : isBlob(v) ? blobBytes(v as string) ?? v : v; })]);
    });
    ins.free();
  }
  for (const j of joins) {
    db.run(`CREATE TABLE ${q(j.name)} (from_id INTEGER REFERENCES ${q(j.from)}(id), to_id INTEGER REFERENCES ${q(j.to)}(id))`);
    const ins = db.prepare(`INSERT INTO ${q(j.name)} VALUES (?, ?)`);
    for (const r of j.t.rows) { const v = r.v[j.f.id]; for (const to of (Array.isArray(v) ? v : [])) if (rowNo.has(to)) ins.run([rowNo.get(r.id)!, rowNo.get(to)!]); }
    ins.free();
  }
  db.run('COMMIT');
  return db;
}

/** A database as a SQLite file. */
export async function toSqlite(base: Base, locate?: (file: string) => string): Promise<Uint8Array> {
  const db = build(await sqlite(locate), base);
  try { db.run('INSERT INTO _pdfbrick VALUES (?, ?)', ['database', JSON.stringify(base)]); return db.export(); } finally { db.close(); }
}

/* a whole number too long for a JavaScript number is read as its digits */
const cell = (v: unknown): Cell => (typeof v === 'bigint' ? (v >= BigInt(Number.MIN_SAFE_INTEGER) && v <= BigInt(Number.MAX_SAFE_INTEGER) ? Number(v) : String(v)) : (v as Cell) ?? null);
function read(db: Database, sql: string): Cell[][] {
  const st = db.prepare(sql), out: Cell[][] = [];
  try { while (st.step()) out.push((st.get as (p: null, c: { useBigInt: boolean }) => unknown[]).call(st, null, { useBigInt: true }).map(cell)); } finally { st.free(); }
  return out;
}
interface Col { name: string; decl: string; pk: number }
const columnsOf = (db: Database, name: string): Col[] => read(db, `PRAGMA table_info(${q(name)})`).map(c => ({ name: String(c[1]), decl: String(c[2] ?? '').toUpperCase(), pk: Number(c[5]) }));
/** A table's rows, the columns in the order given. */
function rowsOf(db: Database, name: string, cols: string[], budget: { left: number }): Cell[][] {
  const n = Number(read(db, `SELECT COUNT(*) FROM ${q(name)}`)[0][0]); if (n > MAX_ROWS) throw tooMany(name, n);
  const out = read(db, `SELECT ${cols.map(q).join(', ')} FROM ${q(name)}`);
  for (const r of out) for (const v of r) if (v instanceof Uint8Array && (budget.left -= v.length) < 0) throw new Error(t('its pictures and files add up to more than {n} MB', { n: MAX_BLOBS / 1024 / 1024 }));
  return out;
}

/** The kind of field a column becomes: by how it was declared and by what is in it. Nothing in it may change by being
 *  read as that kind (a code 00123 in a TEXT column stays text, a date with a time keeps the time). */
function fieldFor(c: Col, vs: Cell[]): Field {
  const f = (type: FieldType, more: Partial<Field> = {}): Field => ({ id: uid('f'), name: c.name, type, ...more });
  const xs = vs.filter(v => v !== null), all = (is: (v: Cell) => boolean) => xs.every(is), iso = (v: Cell) => typeof v === 'string' && /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(v);
  if (/BOOL/.test(c.decl) && all(v => v === 0 || v === 1)) return f('check');
  if (/DATE|TIME/.test(c.decl) && all(iso)) return f('date');
  if (xs.length ? all(v => typeof v === 'number') : /INT|REAL|FLOA|DOUB|NUM|DEC/.test(c.decl)) return f('number');
  if (!xs.length || !all(v => typeof v === 'string')) return f('text');
  const words = xs as string[], type = guessType(words, c.name);
  if (type === 'date') return f(all(iso) ? 'date' : 'text');
  if (type === 'select' && words.every(x => x === x.trim() && x)) return f('select', { options: [...new Set(words)] });
  return f(type === 'email' || type === 'url' || type === 'long' ? type : 'text');
}
const value = (f: Field, v: Cell): Value => (v === null ? null : v instanceof Uint8Array ? blobText(v) : f.type === 'check' && typeof v === 'number' ? !!v : typeof v === 'number' && f.type !== 'number' && f.type !== 'money' ? String(v) : v);

/** Tables as another program made them: each column a field, foreign keys links. */
function foreign(db: Database, names: string[], budget: { left: number }, left: string[]): Table[] {
  const made = new Map<string, { t: Table; cols: Col[]; data: Cell[][]; name: string }>();
  for (const n of names) {
    let cols: Col[], data: Cell[][];
    /* (a virtual table whose own code is not here cannot be read; the others can) */
    try { cols = columnsOf(db, n); } catch { left.push(n); continue; }
    if (!cols.length) { left.push(n); continue; }
    data = rowsOf(db, n, cols.map(c => c.name), budget);
    const fs = cols.map((c, i) => fieldFor(c, data.map(r => r[i])));
    made.set(n.toLowerCase(), { name: n, cols, data, t: { id: uid('t'), name: n, fields: fs.slice(), rows: data.map(r => ({ id: uid('r'), v: Object.fromEntries(fs.map((f, i) => [f.id, value(f, r[i])])) })), views: [{ id: uid('v'), name: 'Grid', kind: 'grid' }] } });
  }
  for (const m of made.values()) {
    const keys = new Map<number, { to: string; cols: string[]; toCols: (string | null)[] }>();
    for (const k of read(db, `PRAGMA foreign_key_list(${q(m.name)})`)) { const g = keys.get(Number(k[0])) ?? { to: String(k[2]), cols: [], toCols: [] }; g.cols[Number(k[1])] = String(k[3]); g.toCols[Number(k[1])] = k[4] === null ? null : String(k[4]); keys.set(Number(k[0]), g); }
    const at = (cols: Col[], n: string) => cols.findIndex(c => c.name.toLowerCase() === n.toLowerCase());
    for (const k of keys.values()) {
      const to = made.get(k.to.toLowerCase()); if (!to) continue;
      const pk = to.cols.filter(c => c.pk).sort((a, b) => a.pk - b.pk).map(c => c.name), from = k.cols.map(c => at(m.cols, c)), there = k.toCols.map((c, i) => at(to.cols, c ?? pk[i] ?? ''));
      if ([...from, ...there].some(i => i < 0)) continue;
      const of = (r: Cell[], is: number[]) => JSON.stringify(is.map(i => (r[i] instanceof Uint8Array ? blobText(r[i] as Uint8Array) : String(r[i]))));
      const ids = new Map(to.data.map((r, i) => [of(r, there), to.t.rows[i].id]));
      /* one column: it becomes the link, and a value that finds no record stays there as it is. Several columns that
         point at a record together: they stay, and the link is a field of its own */
      let f = from.length === 1 ? m.t.fields.find(x => x.name === m.cols[from[0]].name) : undefined;
      if (f?.type === 'link') f = undefined;
      if (f) { f.type = 'link'; delete f.options; } else { f = { id: uid('f'), name: to.name, type: 'link' }; m.t.fields.push(f); }
      f.link = to.t.id;
      m.data.forEach((r, i) => { const id = ids.get(of(r, from)); m.t.rows[i].v[f!.id] = from.some(c => r[c] === null) ? [] : id ? [id] : from.length === 1 ? [String(value({ id: '', name: '', type: 'text' }, r[from[0]]))] : []; });
    }
    /* the first text column names the records (an id, or a link, does not) */
    const fs = m.t.fields, pk = new Set(m.cols.filter(c => c.pk).map(c => c.name)), named = fs.findIndex(f => f.type === 'text' && !pk.has(f.name)), first = named >= 0 ? named : fs[0].type === 'link' ? fs.findIndex(f => f.type !== 'link') : 0;
    if (first > 0) fs.unshift(...fs.splice(first, 1));
  }
  return [...made.values()].map(m => m.t);
}

const same = (a: Cell, b: Cell) => a === b || (a instanceof Uint8Array && b instanceof Uint8Array && a.length === b.length && a.every((x, i) => x === b[i]));
/** A database saved here, with what was changed in the file's tables since: they are compared with the tables the saved
 *  copy gives. */
function changedSince(SQL: SqlJsStatic, db: Database, saved: Base, names: string[], budget: { left: number }, left: string[]): Base {
  const was = build(SQL, saved), b = copyBase(saved), { tables, joins } = plan(saved), here = new Map(names.map(n => [n.toLowerCase(), n]));
  try {
    const ids = new Map<string, Map<number, string>>(), gone = new Set<string>();
    for (const p of tables) {
      const t = b.tables.find(x => x.id === p.t.id)!, n = here.get(p.name.toLowerCase()), cols = n ? columnsOf(db, n) : [];
      /* a table taken out, or made anew without the ids it was saved with (it is then read as a new one) */
      if (!n || !cols.some(c => c.name.toLowerCase() === 'id')) { gone.add(t.id); continue; }
      here.delete(p.name.toLowerCase());
      const now = p.cols.filter(c => cols.some(x => x.name.toLowerCase() === c.name.toLowerCase())), fresh = cols.filter(c => c.name.toLowerCase() !== 'id' && !p.cols.some(x => x.name.toLowerCase() === c.name.toLowerCase()));
      const old = new Map(read(was, `SELECT id${now.map(c => `, ${q(c.name)}`).join('')} FROM ${q(p.name)}`).map(r => [Number(r[0]), r])), data = rowsOf(db, n, ['id', ...now.map(c => c.name), ...fresh.map(c => c.name)], budget);
      const added = fresh.map((c, i) => fieldFor(c, data.map(r => r[1 + now.length + i])));
      t.fields = [...t.fields.filter(f => f.type === 'link' || now.some(c => c.f.id === f.id)), ...added];
      if (!t.fields.length) { gone.add(t.id); continue; }
      const known = new Map<number, string>();
      const kept = new Map<number, Row>(), news: Row[] = [];
      for (const r of data) {
        const k = Number(r[0]), o = old.get(k), row: Row = o ? t.rows[k - 1] : { id: uid('r'), v: {} };
        now.forEach((c, i) => { if (!o || !same(o[i + 1], r[i + 1])) { const v = value(c.f, r[i + 1]); row.v[c.f.id] = c.f.type === 'tags' && typeof v === 'string' ? v.split(/\s*[,;]\s*/).filter(Boolean) : c.f.type === 'tags' && v === null ? [] : v; if (c.f.type === 'select' && typeof v === 'string') { const f = t.fields.find(x => x.id === c.f.id)!; if (!f.options?.includes(v)) f.options = [...(f.options ?? []), v]; } } });
        added.forEach((f, i) => { row.v[f.id] = value(f, r[1 + now.length + i]); });
        known.set(k, row.id); if (o) kept.set(k, row); else news.push(row);
      }
      const lost = p.cols.filter(c => !now.includes(c)); for (const r of t.rows) for (const c of lost) delete r.v[c.f.id];
      t.rows = [...t.rows.filter((_, i) => kept.has(i + 1)), ...news];
      ids.set(t.id, known);
    }
    b.tables = b.tables.filter(t => !gone.has(t.id));
    for (const j of joins) {
      const n = here.get(j.name.toLowerCase()), t = b.tables.find(x => x.id === j.t.id); here.delete(j.name.toLowerCase());
      if (!t) continue;
      const from = ids.get(j.t.id)!, to = ids.get(j.f.link!);
      if (!n || !to) { if (t.fields.length > 1) t.fields = t.fields.filter(f => f.id !== j.f.id); for (const r of t.rows) delete r.v[j.f.id]; continue; }
      const lists = (d: Database, name: string) => { const m = new Map<number, number[]>(); for (const [a, z] of read(d, `SELECT from_id, to_id FROM ${q(name)}`)) { const l = m.get(Number(a)); if (l) l.push(Number(z)); else m.set(Number(a), [Number(z)]); } return m; };
      const before = lists(was, j.name), now = lists(db, n), rows = new Map(t.rows.map(r => [r.id, r])), saw = new Set(j.t.rows.map(r => r.id)), target = saved.tables.find(x => x.id === j.f.link)!, there = new Set(target.rows.map(r => r.id)), alive = new Set(to.values());
      for (const [k, id] of from) {
        const row = rows.get(id)!, a = now.get(k) ?? [], v = row.v[j.f.id], list = Array.isArray(v) ? v : [];
        if (!saw.has(id) || a.join() !== (before.get(k) ?? []).join()) row.v[j.f.id] = [...a.map(x => to.get(x)).filter((x): x is string => !!x), ...list.filter(x => !there.has(x))];
        else if (list.some(x => there.has(x) && !alive.has(x))) row.v[j.f.id] = list.filter(x => !there.has(x) || alive.has(x));
      }
    }
    b.tables.push(...foreign(db, [...here.values()].filter(n => n !== '_pdfbrick'), budget, left));
    const fields = new Set(b.tables.flatMap(t => t.fields.map(f => f.id)));
    /* (what a view says about a field taken out goes with it) */
    for (const t of b.tables) for (const v of t.views) { if (v.group && !fields.has(v.group)) delete v.group; if (v.date && !fields.has(v.date)) delete v.date; if (v.hidden) v.hidden = v.hidden.filter(x => fields.has(x)); if (v.filters?.some(x => !fields.has(x.field))) v.filters = v.filters.filter(x => fields.has(x.field)); if (v.sort?.some(x => !fields.has(x.field))) v.sort = v.sort.filter(x => fields.has(x.field)); }
    return b;
  } finally { was.close(); }
}

/** A SQLite file as a database. `left` gets the names of the tables that cannot be read here. */
export async function fromSqlite(bytes: Uint8Array, name: string, locate?: (file: string) => string, left: string[] = []): Promise<Base> {
  const SQL = await sqlite(locate), db = new SQL.Database(bytes);
  try {
    let names: string[], virtual: string[];
    try {
      const list = read(db, "SELECT name, sql FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite\\_%' ESCAPE '\\' ORDER BY name");
      names = list.map(r => String(r[0])); virtual = list.filter(r => /^\s*CREATE\s+VIRTUAL/i.test(String(r[1]))).map(r => String(r[0]));
    } catch { throw new Error(t('it is not a SQLite database')); }
    /* a search index's own working tables hold nothing to read */
    names = names.filter(n => !virtual.some(v => n.startsWith(`${v}_`) && /_(content|data|idx|docsize|config|segments|segdir|stat|node|parent|rowid)$/.test(n)));
    const budget = { left: MAX_BLOBS };
    if (names.includes('_pdfbrick')) {
      let saved: Base | null = null;
      try { const [v] = read(db, "SELECT value FROM _pdfbrick WHERE key = 'database'"); saved = v ? cleanBase(JSON.parse(String(v[0]))) : null; } catch { /* the saved copy is damaged: the tables are read as any others */ }
      if (saved) { const b = changedSince(SQL, db, saved, names, budget, left); if (b.tables.length) return b; }
      names = names.filter(n => n !== '_pdfbrick');
    }
    const tables = foreign(db, names, budget, left), now = Date.now();
    return { id: uid('b'), name: name.replace(/\.(sqlite3?|db3?)$/i, '').slice(0, 120) || 'Database', tables: tables.length ? tables : [{ id: uid('t'), name: 'Table 1', fields: [{ id: uid('f'), name: 'Name', type: 'text' }], rows: [], views: [{ id: uid('v'), name: 'Grid', kind: 'grid' }] }], created: now, updated: now };
  } finally { db.close(); }
}
