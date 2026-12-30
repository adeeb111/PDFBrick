// Copies of an Excel file brought together, cell by cell: what was typed in a cell (its formula, not what it gives).
// A copy where rows or columns were put in moves everything below, so it shows as many clashes; with too many the files
// are taken whole (merge.ts).
import { t } from '../i18n/i18n';
import { readXlsx, type Sheet } from '../office/sheet-io';
import { addr } from '../office/formula';
import { changeOffice, type Change } from '../office/changes';
import { sameOnes, type Clash, type Copy, type Merge } from './merge';

const cells = (s?: Sheet) => s?.cells ?? new Map<string, string>();
/** What a sheet has beside its cells, by the name it is told under: the copy written into keeps its own, and what another
 *  copy changed there is said. */
const BESIDE: [() => string, (keyof Sheet)[]][] = [
  [() => t('formatting'), ['base', 'styles', 'colW', 'rowH', 'cf']], [() => t('merged cells'), ['merges']], [() => t('frozen rows and columns'), ['freeze', 'split']],
  [() => t('hidden rows, columns or sheets'), ['hidden', 'deep', 'hiddenRows', 'hiddenCols']], [() => t('filters'), ['filter']], [() => t('charts and pictures'), ['charts', 'art']],
  [() => t('tables'), ['tables', 'pivots']], [() => t('data validation'), ['valid']], [() => t('named cells'), ['names']], [() => t('page setup'), ['print']], [() => t('other details'), ['sparks', 'protect', 'lost']],
];
/* (an id is made anew at each reading; nothing there is told the same as an empty list) */
const plain = (v: unknown): string => JSON.stringify(v instanceof Map ? [...v as Map<string | number, unknown>].sort((x, y) => (x[0] < y[0] ? -1 : 1)) : v ?? null, (k, x: unknown) => (k === 'id' ? undefined : x)).replace(/^(\[\]|\{\}|false)$/, 'null');
const looks = (b: Sheet[]) => BESIDE.map(([, keys]) => b.map(s => keys.map(k => plain(s[k])).join('\n')).join('\f'));

export async function mergeCells(base: Copy, copies: Copy[]): Promise<Merge | null> {
  const B = readXlsx(base.bytes), all = copies.map(c => readXlsx(c.bytes)), names = B.map(s => s.name);
  /* (sheets put in, taken out or renamed: no cell to compare them by) */
  if (all.some(b => b.length !== names.length || b.some((s, i) => s.name !== names[i]))) return null;
  const sure: Change[] = [], clashes: Clash[] = [];
  B.forEach((s, n) => {
    const keys = new Set([...s.cells.keys(), ...all.flatMap(b => [...cells(b[n]).keys()])]);
    for (const k of keys) {
      const was = s.cells.get(k) ?? '', l = sameOnes(all.flatMap((b, by) => { const v = cells(b[n]).get(k) ?? ''; return v === was ? [] : [{ by, v }]; })); if (!l.length) continue;
      const [r, c] = k.split(',').map(Number), cell = addr(r, c), put = (value: string): Change => (value ? { do: 'set', sheet: s.name, cell, value } : { do: 'clear', sheet: s.name, range: cell });
      if (l.length === 1) sure.push(put(l[0].v));
      else clashes.push({ id: `${n}/${k}`, where: `${s.name}, ${cell}`, was, both: false, options: l.map(o => ({ by: o.by, text: o.v, gone: !o.v, change: put(o.v) })) });
    }
  });
  const own = looks(B), seen = all.map(looks), beside = seen.map(l => l.flatMap((x, k) => (x !== own[k] ? [k] : []))), main = beside.reduce((m, l, i) => (l.length > beside[m].length ? i : m), 0);
  return {
    kind: 'cells', joined: sure.length ? { cells: sure.length } : {}, clashes,
    left: copies.flatMap((c, i) => { const l = beside[i].filter(k => seen[i][k] !== seen[main][k]); return l.length ? [t('Not carried over from {name}: {what}', { name: c.who, what: l.map(k => BESIDE[k][0]()).join(', ') })] : []; }),
    async finish(picks) {
      const want = new Map<string, Change>(); for (const c of sure) want.set(`${c.sheet}!${c.cell ?? c.range}`, c);
      for (const c of clashes) { const p = picks[c.id], o = typeof p === 'number' ? c.options[p] : undefined; if (o) { const x = o.change as Change; want.set(`${x.sheet}!${x.cell ?? x.range}`, x); } }
      /* the cells the copy written into has otherwise */
      const list: Change[] = []; B.forEach((s, n) => { const have = cells(all[main][n]); for (const k of new Set([...s.cells.keys(), ...have.keys(), ...all.flatMap(b => [...cells(b[n]).keys()])])) {
        const [r, c] = k.split(',').map(Number), cell = addr(r, c), w = want.get(`${s.name}!${cell}`), v = w ? (w.do === 'set' ? w.value as string : '') : s.cells.get(k) ?? '';
        if (v !== (have.get(k) ?? '')) list.push(v ? { do: 'set', sheet: s.name, cell, value: v } : { do: 'clear', sheet: s.name, range: cell });
      } });
      return list.length ? (await changeOffice({ name: base.name, bytes: copies[main].bytes }, list)).bytes! : copies[main].bytes;
    },
  };
}
