// Check workbook: what in a workbook is easy to miss before it is shared or saved: hidden sheets, rows and columns,
// formulas that end in an error (a blocked spill, a circular formula), names that point nowhere, text too long for
// Excel, and what the file holds that Sheets does not edit.
import { locale, t, tn } from '../i18n/i18n';
import { Err, addr, sheetRef, type Calc } from './formula';
import { unkey, type Sheet } from './sheet-io';

export interface Finding {
  /** errors first, then what is hidden, then the rest */
  kind: 'error' | 'hidden' | 'name' | 'text' | 'file';
  text: string;
  /** the cell it is about, to go to */
  at?: { sheet: string; r: number; c: number };
  /** a hidden sheet, to show it */
  sheet?: string;
}

/** The most formula cells looked at, and errors listed one by one per sheet (the rest are counted). */
const MAX_CELLS = 200_000, LIST = 10;

export function inspectBook(book: Sheet[], calc: Calc, fileParts: string[] = []): Finding[] {
  const out: Finding[] = [];
  let looked = 0;
  for (const s of book) {
    const errs: { r: number; c: number; code: string }[] = [];
    for (const [k, raw] of s.cells) {
      if (raw.length > 32_767) { const [r, c] = unkey(k); out.push({ kind: 'text', text: t('{cell} has more than 32,767 characters: Excel keeps only that many.', { cell: `${sheetRef(s.name)}!${addr(r, c)}` }), at: { sheet: s.name, r, c } }); }
      if (!raw.startsWith('=') || s.styles.get(k)?.fmt === 'text') continue;
      if (++looked > MAX_CELLS) break;
      const [r, c] = unkey(k), v = calc.value(s.name, r, c);
      if (v instanceof Err) errs.push({ r, c, code: v.code });
    }
    errs.sort((a, b) => a.r - b.r || a.c - b.c);
    for (const e of errs.slice(0, LIST)) out.push({ kind: 'error', text: t('{cell} shows {error}', { cell: `${sheetRef(s.name)}!${addr(e.r, e.c)}`, error: e.code }) + (e.code === '#SPILL!' ? ` · ${t('cells in the way of its answer')}` : e.code === '#CIRC!' ? ` · ${t('it reads its own result')}` : ''), at: { sheet: s.name, r: e.r, c: e.c } });
    if (errs.length > LIST) out.push({ kind: 'error', text: tn(errs.length - LIST, '{sheet}: {n} more formula shows an error', '{sheet}: {n} more formulas show an error', { sheet: s.name }), at: { sheet: s.name, r: errs[LIST].r, c: errs[LIST].c } });
    if (s.hidden) out.push({ kind: 'hidden', text: t('The sheet {sheet} is hidden', { sheet: s.name }), sheet: s.name });
    const hr = new Set(s.hiddenRows ?? []).size, hc = new Set(s.hiddenCols ?? []).size;
    if (hr) out.push({ kind: 'hidden', text: tn(hr, '{sheet}: {n} row is hidden', '{sheet}: {n} rows are hidden', { sheet: s.name }), at: { sheet: s.name, r: (s.hiddenRows ?? [0]).reduce((a, b) => (b < a ? b : a), Infinity), c: 0 } });
    if (hc) out.push({ kind: 'hidden', text: tn(hc, '{sheet}: {n} column is hidden', '{sheet}: {n} columns are hidden', { sheet: s.name }), at: { sheet: s.name, r: 0, c: Math.min(...(s.hiddenCols ?? [0])) } });
  }
  // defined names that point nowhere (#REF!), once each
  const broken = new Set<string>();
  for (const s of book) for (const [n, v] of Object.entries(s.names ?? {})) if (/#REF!/i.test(v)) broken.add(n);
  for (const n of broken) out.push({ kind: 'name', text: t('The name {name} points at cells that are gone (#REF!)', { name: n }) });
  if (looked > MAX_CELLS) out.push({ kind: 'error', text: t('Only the first {n} formulas were checked.', { n: MAX_CELLS.toLocaleString(locale()) }) });
  for (const p of fileParts) out.push({ kind: 'file', text: t('The file has {what}: kept as it is, not edited here', { what: p }) });
  const order = { error: 0, hidden: 1, name: 2, text: 3, file: 4 };
  return out.sort((a, b) => order[a.kind] - order[b.kind]);
}
