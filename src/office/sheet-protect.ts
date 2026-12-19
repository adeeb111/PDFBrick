// Excel's sheet protection, as Sheets keeps to it: on a protected sheet only unlocked cells take typing, and the other
// changes (formats, rows and columns, sorting, filters, charts) are refused unless the protection allows them. It is
// taken off from the Data menu, with its password when it has one, and can be put back as it was. The protection goes
// back into the file as it came; taken off, the saved file has none.
import type { El } from '../formats/xmlite';
import { kids } from '../formats/xmlite';
import { lineMoves, type Sheet } from './sheet-io';

export interface Protect {
  /** the file's own settings: what stays allowed, and the password's check value */
  a: Record<string, string>;
  /** whole columns and rows whose cells are unlocked (first and last, 0-based) */
  cols?: [number, number][]; rows?: number[];
  /** taken off here (the settings are kept, to put it back) */
  off?: true;
}
const ATTRS = ['password', 'algorithmName', 'hashValue', 'saltValue', 'spinCount', 'sheet', 'objects', 'scenarios', 'formatCells', 'formatColumns', 'formatRows', 'insertColumns', 'insertRows', 'insertHyperlinks', 'deleteColumns', 'deleteRows', 'selectLockedCells', 'sort', 'autoFilter', 'pivotTables', 'selectUnlockedCells'];
const yes = (v: string | undefined) => v === '1' || v === 'true';

/** The protection of a worksheet (none, or one that is not on: undefined). `open`: whether a style of the workbook
 *  unlocks its cells. */
export function readProtect(ws: El, open: (style: string | undefined) => boolean): Protect | undefined {
  const e = kids(ws, 'sheetProtection')[0]; if (!e || !yes(e.attrs.sheet)) return undefined;
  const cols = (kids(ws, 'cols')[0] ? kids(kids(ws, 'cols')[0], 'col') : []).filter(c => open(c.attrs.style)).map(c => [Number(c.attrs.min) - 1, Number(c.attrs.max) - 1] as [number, number]);
  const data = kids(ws, 'sheetData')[0], rows = (data ? kids(data, 'row') : []).filter(r => yes(r.attrs.customFormat) && open(r.attrs.s)).map(r => Number(r.attrs.r) - 1);
  return cleanProtect({ a: e.attrs, cols, rows });
}
/** One kept in a project, checked. */
export function cleanProtect(raw: unknown): Protect | undefined {
  const x = raw as Partial<Protect> | undefined; if (!x || typeof x !== 'object' || !x.a || typeof x.a !== 'object') return undefined;
  const a = Object.fromEntries(ATTRS.map(k => [k, (x.a as Record<string, unknown>)[k]]).filter((p): p is [string, string] => typeof p[1] === 'string' && /^[\w+/=.-]{1,200}$/.test(p[1] as string)));
  if (!yes(a.sheet)) return undefined;
  const n = (v: unknown, max: number): v is number => Number.isInteger(v) && (v as number) >= 0 && (v as number) <= max;
  const cols = (Array.isArray(x.cols) ? x.cols : []).filter(c => Array.isArray(c) && n(c[0], 16_383) && n(c[1], 16_383)).slice(0, 1000), rows = (Array.isArray(x.rows) ? x.rows : []).filter(r => n(r, 1_048_575)).slice(0, 100_000);
  return { a, ...(cols.length ? { cols } : {}), ...(rows.length ? { rows } : {}), ...(x.off === true ? { off: true as const } : {}) };
}
export const protectXml = (p?: Protect) => (p && !p.off ? `<sheetProtection${ATTRS.filter(k => p.a[k] !== undefined).map(k => ` ${k}="${p.a[k]}"`).join('')}/>` : '');

export const isOn = (s: Sheet) => !!s.protect && !s.protect.off;
/** Whether the protection forbids one of its kinds of change (in the file, most are forbidden unless it says 0; charts
 *  and pictures only when it says 1). */
export const forbids = (s: Sheet, what: string) => isOn(s) && (what === 'objects' ? yes(s.protect!.a.objects) : !/^(0|false)$/.test(s.protect!.a[what] ?? '1'));
/** Whether a cell may be typed in though the sheet is protected: by its own style, else its row's, else its column's. */
const openCell = (s: Sheet, r: number, c: number) => {
  const st = s.styles.get(`${r},${c}`);
  return st ? !!st.open : !s.cells.has(`${r},${c}`) && (!!s.protect!.rows?.includes(r) || !!s.protect!.cols?.some(([a, b]) => c >= a && c <= b));
};
export const locked = (s: Sheet, r: number, c: number) => isOn(s) && !openCell(s, r, c);

const text = (v: unknown) => (v === undefined || v === null || (Array.isArray(v) && !v.length) ? '' : JSON.stringify(v)), same = (a: unknown, b: unknown) => text(a) === text(b);
/** Whether a change made to a sheet is one its protection forbids. A cell typed in through its column's or row's style
 *  is marked unlocked itself, so it stays open in the saved file. */
export function broken(was: Sheet, now: Sheet): boolean {
  if (!isOn(was) || !isOn(now)) return false;
  /* rows or columns put in or taken out: allowed or not as one change (the cells after them move) */
  const a = lineMoves(was.moves), b = lineMoves(now.moves);
  if (b.length !== a.length) return b.slice(a.length).some(m => forbids(was, m.row ? (m.d > 0 ? 'insertRows' : 'deleteRows') : m.d > 0 ? 'insertColumns' : 'deleteColumns'));
  const typed = new Set<string>();
  for (const k of new Set([...was.cells.keys(), ...now.cells.keys()])) if (was.cells.get(k) !== now.cells.get(k)) {
    const [r, c] = k.split(',').map(Number); if (!openCell(was, r, c)) return true;
    typed.add(k);
  }
  /* (typing a date or an amount sets that cell's number format) */
  if (forbids(was, 'formatCells')) for (const k of new Set([...was.styles.keys(), ...now.styles.keys()])) if (!typed.has(k) && !same(was.styles.get(k), now.styles.get(k))) return true;
  for (const k of typed) if (now.cells.has(k) && !now.styles.get(k)?.open) now.styles.set(k, { ...now.styles.get(k), open: true });
  if (forbids(was, 'formatColumns') && (!same([...was.colW], [...now.colW]) || !same(was.hiddenCols, now.hiddenCols))) return true;
  if (!same(was.filter, now.filter)) return forbids(was, 'autoFilter') || !was.filter !== !now.filter;
  if (forbids(was, 'formatRows') && !same(was.hiddenRows, now.hiddenRows)) return true;
  if (forbids(was, 'objects') && !same(was.charts, now.charts)) return true;
  /* merged cells, highlight rules, allowed values, tables and sparklines change how cells look: Format cells allows them */
  if (forbids(was, 'formatCells') && (!same(was.merges, now.merges) || !same(was.cf, now.cf) || !same(was.valid, now.valid) || !same(was.tables, now.tables) || !same(was.sparks, now.sparks))) return true;
  return forbids(was, 'pivotTables') && !same(was.pivots, now.pivots);
}

export const hasPassword = (p: Protect) => !!(p.a.hashValue || p.a.password);
/** Whether this is the password: by the check value the file keeps (the newer salted one, or Excel 97's short one). */
export async function passwordOk(p: Protect, word: string): Promise<boolean> {
  const { hashValue, saltValue, algorithmName = 'SHA-512', spinCount = '0', password } = p.a;
  if (hashValue) {
    /* (a hundred thousand turns: worked out in one go, not as that many waits) */
    const forge = (await import('node-forge')).default, name = algorithmName.toLowerCase().replace('-', ''), make = name === 'sha1' ? forge.md.sha1 : name === 'sha256' ? forge.md.sha256 : name === 'sha384' ? forge.md.sha384 : name === 'sha512' ? forge.md.sha512 : null;
    if (!make) return false;
    const digest = (s: string) => make.create().update(s, 'raw').digest().getBytes(), le = (n: number) => String.fromCharCode(n & 255, (n >> 8) & 255, (n >> 16) & 255, (n >>> 24) & 255);
    let h = digest(atob(saltValue ?? '') + [...Array(word.length).keys()].map(i => le(word.charCodeAt(i)).slice(0, 2)).join(''));
    for (let i = 0, n = Math.min(10_000_000, Number(spinCount) || 0); i < n; i++) { h = digest(h + le(i)); if (i % 20_000 === 19_999) await new Promise(r => setTimeout(r)); }
    return h === atob(hashValue);
  }
  let h = 0; const turn = (v: number) => ((v >> 14) & 1) | ((v << 1) & 0x7fff);
  for (let i = word.length - 1; i >= 0; i--) h = turn(h) ^ (word.charCodeAt(i) & 255);
  if (word) h = turn(h) ^ word.length ^ 0xce4b;
  return h === parseInt(password || '0', 16);
}
