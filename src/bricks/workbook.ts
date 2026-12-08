// Workbooks put together into one (bricks/builders.ts): what may not go along, and names that must stay apart.
import type { Sheet } from '../office/sheet-io';

/** Formulas that fetch something, or reach another program. */
export const FETCHES = /\b(WEBSERVICE|IMPORTDATA|IMPORTXML|IMPORTHTML|IMPORTFEED|IMPORTRANGE|RTD|DDE|STOCKHISTORY|IMAGE|CUBE[A-Z]+)\s*\(/i;
/** The formula without its texts in quotes. */
const bare = (f: string) => f.replace(/"(?:[^"]|"")*"/g, '""');
/** Another workbook ([Book.xlsx]Sheet!A1, '[1]Other sheet'!A1, \\server\…), or a program's data (Excel|Sheet!A1). */
export const ELSEWHERE = /\[[^\]]+\][^!'"+*/(),;]*'?!|\\\\|[A-Za-z0-9_.]+\|'?[^'!]*'?!/;
const quoted = (n: string) => n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** The sheets that show, with every formula that needs a hidden sheet, another workbook or the web written as its
 *  value. Returns how many were, and how many names for such places were left out. */
export async function outside(all: Sheet[]): Promise<{ own: Sheet[]; asValues: number; names: number }> {
  const [{ Calc, show, mapRefs }, { used, formulaCells }, { structured }] = await Promise.all([import('../office/formula'), import('../office/sheet-io'), import('../office/sheet-table')]);
  const own = all.filter(s => !s.hidden), gone = new Set(all.filter(s => s.hidden).map(s => s.name.toLowerCase()));
  const goneTables = all.filter(s => s.hidden).flatMap(s => (s.tables ?? []).map(x => new RegExp(`(^|[^\\w.])${quoted(x.name)}\\[`, 'i')));
  const away = (f: string) => {
    const b = bare(f);
    if (FETCHES.test(b) || ELSEWHERE.test(b) || goneTables.some(re => re.test(b))) return true;
    let hit = false;
    if (gone.size) mapRefs(f, x => { if ([x.sheet, x.sheet2].some(n => n !== undefined && gone.has(n.toLowerCase()))) hit = true; return undefined; });
    return hit;
  };
  const at = (n: string) => all.find(s => s.name === n);
  const calc = new Calc({
    raw: (sn, r, c) => at(sn)?.cells.get(`${r},${c}`) ?? '', sheets: () => all.map(s => s.name), formulas: sn => formulaCells(at(sn)), names: sn => at(sn)?.names,
    extent: sn => { const s = at(sn); return s ? used(s) : { rows: 0, cols: 0 }; },
    plain: (f, sn, r, c) => structured(f, all.flatMap(s => (s.tables ?? []).map(t => ({ sheet: s.name, t }))), { sheet: sn, r, c }, (s2, r2, c2) => at(s2)?.cells.get(`${r2},${c2}`) ?? ''),
    text: (sn, r, c) => at(sn)?.styles.get(`${r},${c}`)?.fmt === 'text', fmt: (sn, r, c) => at(sn)?.styles.get(`${r},${c}`)?.fmt,
  });
  const set: { s: Sheet; k: string; v: string }[] = [], drop: { s: Sheet; n: string }[] = [];
  for (const s of own) {
    const bad = Object.entries(s.names ?? {}).filter(([, v]) => away(v.startsWith('=') ? v : `=${v}`)).map(([n]) => n);
    bad.forEach(n => drop.push({ s, n }));
    const uses = bad.length ? new RegExp(`(^|[^\\w.\\\\])(${bad.map(quoted).join('|')})(?![\\w.(])`, 'i') : null;
    for (const [k, f] of s.cells) {
      if (!f.startsWith('=') || (!away(f) && !uses?.test(bare(f)))) continue;
      const [r, c] = k.split(',').map(Number), v = calc.value(s.name, r, c);
      set.push({ s, k, v: typeof v === 'number' || typeof v === 'boolean' ? String(v).toUpperCase() : show(v, calc.fmtAt(s.name, r, c)) });
    }
  }
  for (const { s, k, v } of set) s.cells.set(k, v.startsWith('=') ? `'${v}` : v);
  for (const { s, n } of drop) delete s.names![n];
  return { own, asValues: set.length, names: new Set(drop.map(x => x.n.toLowerCase())).size };
}

/** Excel's tables must each have their own name in a workbook: one already used gets a number, and so do the formulas
 *  that use it. */
export function renameTables(own: Sheet[], book: Sheet[]): void {
  const taken = new Set([...book, ...own].flatMap(s => Object.keys(s.names ?? {}).map(n => n.toLowerCase())));
  for (const s of book) for (const x of s.tables ?? []) taken.add(x.name.toLowerCase());
  for (const x of own.flatMap(s => s.tables ?? [])) {
    const was = x.name;
    if (taken.has(was.toLowerCase())) {
      let k = 2;
      while (taken.has(`${was}_${k}`.toLowerCase())) k++;
      x.name = `${was}_${k}`;
      const re = new RegExp(`("(?:[^"]|"")*")|(^|[^\\w.\\\\])${quoted(was)}(?=\\[)`, 'gi');
      const to = (f: string) => f.replace(re, (whole: string, text: string | undefined, before: string) => (text ? whole : `${before}${x.name}`));
      for (const s of own) {
        for (const [at, f] of s.cells) if (f.startsWith('=')) s.cells.set(at, to(f));
        if (s.names) for (const [n, v] of Object.entries(s.names)) s.names[n] = to(v);
        for (const pv of s.pivots ?? []) if (pv.source?.name?.toLowerCase() === was.toLowerCase()) pv.source.name = x.name;
      }
    }
    taken.add(x.name.toLowerCase());
  }
}
