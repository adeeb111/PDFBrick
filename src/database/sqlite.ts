/* SQLite files for Database Studio (sql.js: SQLite as WebAssembly, loaded only when a .sqlite or .db file is opened or
   saved). Saving writes real tables (numbers as REAL, ticks as INTEGER, the rest TEXT), a join table for each link
   field (with foreign keys), and the whole database as PDFBrick keeps it in _pdfbrick, so it opens again exactly.
   Opening any other SQLite file reads its tables; a column that is a foreign key becomes a link to that table. */
import type { SqlJsStatic, Database } from 'sql.js';
import { uid, guessType, cleanBase, fromText, type Base, type Table, type Field, type FieldType, type Value } from './model';

let engine: Promise<SqlJsStatic> | null = null;
/** The SQLite engine (from the app's own files; in the tests, from node_modules). */
export function sqlite(locate?: (file: string) => string): Promise<SqlJsStatic> {
  engine ??= (async () => {
    const init = (await import('sql.js')).default;
    if (locate) return init({ locateFile: locate });
    const url = (await import('sql.js/dist/sql-wasm.wasm?url')).default;
    return init({ locateFile: () => url });
  })();
  return engine;
}

const q = (s: string) => `"${s.replace(/"/g, '""')}"`;
const sqlType = (t: FieldType) => (t === 'number' || t === 'money' ? 'REAL' : t === 'check' ? 'INTEGER' : 'TEXT');

/** A database as a SQLite file. */
export async function toSqlite(base: Base, locate?: (file: string) => string): Promise<Uint8Array> {
  const SQL = await sqlite(locate), db = new SQL.Database();
  try {
    db.run('PRAGMA foreign_keys = ON');
    db.run('CREATE TABLE _pdfbrick (key TEXT PRIMARY KEY, value TEXT)');
    db.run('INSERT INTO _pdfbrick VALUES (?, ?)', ['database', JSON.stringify(base)]);
    const names = new Map<string, string>(), used = new Set<string>(['_pdfbrick']);
    const unique = (s: string) => { let n = s.replace(/[\u0000-\u001f]/g, '').slice(0, 60) || 'table', k = 2; while (used.has(n.toLowerCase())) n = `${s.slice(0, 56)} ${k++}`; used.add(n.toLowerCase()); return n; };
    for (const t of base.tables) names.set(t.id, unique(t.name));
    const rowNo = new Map<string, number>();
    for (const t of base.tables) {
      const cols = t.fields.filter(f => f.type !== 'link'), colNames = new Set<string>(['id']);
      const col = (f: Field) => { let n = f.name.replace(/[\u0000-\u001f]/g, '').slice(0, 60) || 'field', k = 2; while (colNames.has(n.toLowerCase())) n = `${f.name.slice(0, 56)} ${k++}`; colNames.add(n.toLowerCase()); return n; };
      const cn = cols.map(col);
      db.run(`CREATE TABLE ${q(names.get(t.id)!)} (id INTEGER PRIMARY KEY${cols.map((f, i) => `, ${q(cn[i])} ${sqlType(f.type)}`).join('')})`);
      const ins = db.prepare(`INSERT INTO ${q(names.get(t.id)!)} VALUES (?${cols.map(() => ', ?').join('')})`);
      t.rows.forEach((r, i) => {
        rowNo.set(r.id, i + 1);
        ins.run([i + 1, ...cols.map(f => { const v = r.v[f.id]; return v === null || v === undefined ? null : Array.isArray(v) ? v.join(', ') : typeof v === 'boolean' ? (v ? 1 : 0) : v; })]);
      });
      ins.free();
    }
    for (const t of base.tables) for (const f of t.fields) {
      if (f.type !== 'link' || !f.link || !names.has(f.link)) continue;
      const join = unique(`${names.get(t.id)} ${f.name}`);
      db.run(`CREATE TABLE ${q(join)} (from_id INTEGER REFERENCES ${q(names.get(t.id)!)}(id), to_id INTEGER REFERENCES ${q(names.get(f.link)!)}(id))`);
      const ins = db.prepare(`INSERT INTO ${q(join)} VALUES (?, ?)`);
      for (const r of t.rows) for (const to of (Array.isArray(r.v[f.id]) ? r.v[f.id] as string[] : [])) if (rowNo.has(to)) ins.run([rowNo.get(r.id)!, rowNo.get(to)!]);
      ins.free();
    }
    return db.export();
  } finally { db.close(); }
}

/** A SQLite file as a database: as it was saved (when saved here), else read table by table. */
export async function fromSqlite(bytes: Uint8Array, name: string, locate?: (file: string) => string): Promise<Base> {
  const SQL = await sqlite(locate);
  let db: Database;
  try { db = new SQL.Database(bytes); } catch { throw new Error('it is not a SQLite database'); }
  try {
    const rows = <T = unknown[]>(sql: string, args: (string | number)[] = []): T[] => { const st = db.prepare(sql); st.bind(args); const out: T[] = []; while (st.step()) out.push(st.get() as T); st.free(); return out; };
    const names = rows<[string]>("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name").map(r => r[0]);
    if (names.includes('_pdfbrick')) {
      const [saved] = rows<[string]>("SELECT value FROM _pdfbrick WHERE key = 'database'");
      const b = saved ? cleanBase(JSON.parse(saved[0])) : null;
      if (b) return b;
    }
    const tables = new Map<string, Table>(), pkOf = new Map<string, string>(), byKey = new Map<string, Map<string, string>>();
    const fks: { table: string; col: string; to: string; toCol: string }[] = [];
    for (const n of names.slice(0, 200)) {
      const info = rows<[number, string, string, number, unknown, number]>(`PRAGMA table_info(${q(n)})`);
      const pk = info.find(c => c[5] === 1)?.[1];
      if (pk) pkOf.set(n, pk);
      for (const fk of rows<[number, number, string, string, string]>(`PRAGMA foreign_key_list(${q(n)})`)) fks.push({ table: n, col: fk[3], to: fk[2], toCol: fk[4] ?? '' });
      const st = db.prepare(`SELECT rowid AS __rowid, * FROM ${q(n)} LIMIT 200000`), data: Record<string, unknown>[] = [];
      while (st.step()) data.push(st.getAsObject());
      st.free();
      const declared = new Map(info.map(c => [c[1], c[2].toUpperCase()]));
      const fields: Field[] = info.map(c => {
        const decl = declared.get(c[1]) ?? '';
        const type: FieldType = /INT|REAL|FLOA|DOUB|NUM|DEC/.test(decl) && !/DATE|TIME/.test(decl) ? (/BOOL/.test(decl) ? 'check' : 'number') : /BOOL/.test(decl) ? 'check' : /DATE|TIME/.test(decl) ? 'date' : guessType(data.map(r => (r[c[1]] === null || r[c[1]] === undefined ? '' : String(r[c[1]]))));
        return { id: uid('f'), name: c[1], type };
      });
      /* the first text column names the records (an id goes last) */
      const named = fields.findIndex((f, i) => f.type === 'text' && info[i][1] !== pk);
      if (named > 0) fields.unshift(...fields.splice(named, 1));
      const keys = new Map<string, string>();
      const t: Table = { id: uid('t'), name: n, fields, rows: data.map(r => {
        const id = uid('r'), key = String(pk ? r[pk] : r.__rowid);
        keys.set(key, id);
        return { id, v: Object.fromEntries(fields.map(f => { const raw = r[f.name]; const v: Value = raw === null || raw === undefined ? null : f.type === 'check' ? !!raw : typeof raw === 'number' ? raw : raw instanceof Uint8Array ? `(${raw.length} bytes)` : fromText(f, String(raw)); return [f.id, v]; })) };
      }), views: [{ id: uid('v'), name: 'Grid', kind: 'grid' }] };
      tables.set(n, t); byKey.set(n, keys);
    }
    /* a foreign key: that column becomes a link to the records it points at */
    for (const fk of fks) {
      const t = tables.get(fk.table), to = tables.get(fk.to), keys = byKey.get(fk.to); if (!t || !to || !keys) continue;
      const f = t.fields.find(x => x.name === fk.col); if (!f || (fk.toCol && fk.toCol !== pkOf.get(fk.to))) continue;
      const orig = new Map(t.rows.map(r => [r.id, r.v[f.id]]));
      f.type = 'link'; f.link = to.id;
      for (const r of t.rows) { const v = orig.get(r.id); r.v[f.id] = v === null || v === undefined ? [] : [keys.get(String(v))].filter((x): x is string => !!x); }
    }
    const now = Date.now();
    return { id: uid('b'), name: name.replace(/\.(sqlite3?|db3?)$/i, '').slice(0, 120) || 'Database', tables: [...tables.values()].length ? [...tables.values()] : [{ id: uid('t'), name: 'Table 1', fields: [{ id: uid('f'), name: 'Name', type: 'text' }], rows: [], views: [{ id: uid('v'), name: 'Grid', kind: 'grid' }] }], created: now, updated: now };
  } finally { db.close(); }
}
