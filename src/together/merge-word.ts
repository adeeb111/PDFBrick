// Copies of a Word file brought together, block by block (a paragraph, a list item, a table cell). The changes come from
// the same comparison that writes tracked changes (office/redline.ts) and are made by the same writer as every other
// change to a Word file (office/changes.ts), which reads the new file again before giving it.
import { t } from '../i18n/i18n';
import { changeOffice, wordBlocks, type Block, type Change } from '../office/changes';
import { besideWords, changesBetween, type Place } from '../office/redline';
import { same } from '../office/pairs';
import { joinTexts, sameOnes, type Clash, type Copy, type Merge, type Option } from './merge';

const PLACE: Partial<Record<Place, () => string>> = {
  notes: () => t('notes'), 'headers and footers': () => t('headers and footers'), pictures: () => t('pictures'), links: () => t('links'),
  formatting: () => t('formatting'), comments: () => t('comments'), 'page setup': () => t('page setup'),
};
type Touch = { sets: Map<string, string>; gone: boolean; after: Change[] };
const cellOf = (c: Change) => `${c.item ?? ''}|${c.row ?? ''}|${c.column ?? ''}`;
const textAt = (b: Block, cell: string) => { const [i, r, c] = cell.split('|').map(Number); return i ? b.items![i - 1] : r ? b.rows![r - 1][c - 1] : b.text ?? ''; };
const says = (c: Change) => String(c.text ?? (c.items as string[] | undefined)?.join('\n') ?? (c.rows as string[][] | undefined)?.map(r => r.join(' | ')).join('\n') ?? '');
const read = (b: Block) => b.text ?? b.items?.join('\n') ?? b.rows?.map(r => r.join(' | ')).join('\n') ?? b.kind;

export async function mergeWord(base: Copy, copies: Copy[]): Promise<Merge> {
  const B = await wordBlocks(base), all = await Promise.all(copies.map(wordBlocks));
  /* what each copy did to each block of the base, and what it put between them */
  const touched = all.map(blocks => {
    const { list, left } = changesBetween(B, blocks), at = new Map<number, Touch>(), between = new Map<number, Change[]>(), gone = new Set(list.filter(c => c.do === 'delete').map(c => c.block as number));
    const of = (n: number) => at.get(n) ?? at.set(n, { sets: new Map(), gone: false, after: [] }).get(n)!;
    for (const c of list) {
      if (c.do === 'set_text') of(c.block as number).sets.set(cellOf(c), c.text as string);
      else if (c.do === 'delete') of(c.block as number).gone = true;
      /* (put in where a block was taken out: that block written anew) */
      else if (gone.has(c.after as number)) of(c.after as number).after.push(c);
      else between.set(c.after as number, [...(between.get(c.after as number) ?? []), c]);
    }
    return { at, between, left };
  });
  const sure: Change[] = [], clashes: Clash[] = []; let joined = 0;
  const insertAt = (n: number) => {
    const l = sameOnes(touched.flatMap((x, by) => (x.between.has(n) ? [{ by, v: x.between.get(n)! }] : [])));
    /* (paragraphs that are already in what another copy put here are not put in again; one copy's own two alike are two) */
    const seen = new Map<string, number>(); for (const g of l) { const mine = new Map<string, number>(); for (const c of g.v) { const k = JSON.stringify(c), n = (mine.get(k) ?? 0) + 1; mine.set(k, n); if (n > (seen.get(k) ?? 0)) { seen.set(k, n); sure.push(c); joined++; } } }
  };
  insertAt(0);
  for (const b of B) {
    const who = touched.flatMap((x, by) => (x.at.has(b.block) ? [{ by, v: x.at.get(b.block)! }] : []));
    if (who.some(w => w.v.gone)) {
      const list = who.map(w => ({ by: w.by, v: w.v.gone ? [{ do: 'delete', block: b.block }, ...w.v.after] as Change[] : [...w.v.sets].map(([k, text]) => set(b, k, text)) })), l = sameOnes(list);
      if (l.length === 1) { sure.push(...l[0].v); joined++; }
      else clashes.push({ id: `b${b.block}`, where: whereOf(B, b), was: read(b), both: false, options: l.map((o): Option => { const out = o.v[0].do === 'delete', rest = o.v.slice(1); return { by: o.by, gone: out && !rest.length, text: out ? rest.map(says).join('\n') : o.v.map(says).join('\n'), change: o.v }; }) });
    } else for (const cell of new Set(who.flatMap(w => [...w.v.sets.keys()]))) {
      const l = sameOnes(who.filter(w => w.v.sets.has(cell)).map(w => ({ by: w.by, v: w.v.sets.get(cell)! }))), was = textAt(b, cell);
      const one = l.length === 1 ? l[0].v : joinTexts(was, l.map(x => x.v), same);
      if (one !== null) { sure.push(set(b, cell, one)); joined++; }
      else clashes.push({ id: `b${b.block}/${cell}`, where: whereOf(B, b), was, both: true, options: l.map(o => ({ by: o.by, text: o.v, change: [set(b, cell, o.v)] })) });
    }
    insertAt(b.block);
  }
  /* what is not words stays as the copy with the most of it has it: the others' words are put into that one */
  const beside = copies.map(c => besideWords(base.bytes, c.bytes)), weight = beside.map(w => Object.values(w).reduce((n, v) => n + v, 0)), main = weight.indexOf(Math.max(...weight));
  const left = copies.flatMap((c, i) => {
    if (i === main) return []; const l = (Object.keys(beside[i]) as Place[]).map(k => PLACE[k]?.() ?? t('other details'));
    return l.length || touched[i].left ? [t('Not carried over from {name}: {what}', { name: c.who, what: [...new Set(l.length ? l : [t('other details')])].join(', ') })] : [];
  });
  return {
    kind: 'words', joined: joined ? { text: joined } : {}, clashes, left,
    async finish(picks) {
      const list = [...sure];
      for (const c of clashes) {
        const p = picks[c.id];
        if (p === 'both') { const [first, ...rest] = c.options.map(o => (o.change as Change[])[0]); list.push({ ...first, text: [first, ...rest].map(x => x.text).join(first.item || first.row ? ' / ' : ' ') }); }
        else if (typeof p === 'number' && c.options[p]) list.push(...(c.options[p].change as Change[]));
      }
      const want = apply(B, list), start = copies[main];
      const put = async (from: Copy, blocks: Block[]) => {
        const { list: todo } = changesBetween(blocks, want), f = { name: base.name, bytes: from.bytes };
        const out = todo.length ? (await changeOffice(f, todo)).bytes! : from.bytes, back = (await wordBlocks({ name: base.name, bytes: out })).map(read).filter(s => s.trim()), told = want.map(read).filter(s => s.trim());
        const flat = (s: string) => s.replace(/\s+/g, ' ').trim(), i = told.findIndex((s, k) => flat(s) !== flat(back[k] ?? ''));
        if (i >= 0 || back.length !== told.length) throw new Error(t('Read again, the finished file did not say what was chosen, so it was not used.'));
        return out;
      };
      try { return await put(start, all[main]); } catch { return put(base, B); }
    },
  };
}

function set(b: Block, cell: string, text: string): Change { const [i, r, c] = cell.split('|').map(Number); return { do: 'set_text', block: b.block, ...(i ? { item: i } : {}), ...(r ? { row: r, column: c } : {}), text }; }
/** The nearest heading above a block, else its number. */
function whereOf(all: Block[], b: Block): string { for (let i = b.block - 1; i >= 0; i--) if (/^(heading|title)/.test(all[i].kind) && all[i].text?.trim() && all[i] !== b) return all[i].text!.slice(0, 80); return t('Paragraph {n}', { n: b.block }); }

/** The base's blocks with the changes made: what the finished file must say. */
export function apply(blocks: Block[], list: Change[]): Block[] {
  const after = new Map<number, Block[]>(), out = new Map(blocks.map(b => [b.block, structuredClone(b)])), gone = new Set<number>();
  for (const c of list) {
    if (c.do === 'delete') gone.add(c.block as number);
    else if (c.do === 'insert') { const b = { block: 0, kind: c.kind as string, ...(c.items ? { items: c.items as string[] } : c.rows ? { rows: c.rows as string[][] } : { text: c.text as string }) }; after.set(c.after as number, [...(after.get(c.after as number) ?? []), b]); }
    else { const b = out.get(c.block as number)!; if (c.item) b.items![(c.item as number) - 1] = c.text as string; else if (c.row) b.rows![(c.row as number) - 1][(c.column as number) - 1] = c.text as string; else b.text = c.text as string; }
  }
  return [...(after.get(0) ?? []), ...blocks.flatMap(b => [...(gone.has(b.block) ? [] : [out.get(b.block)!]), ...(after.get(b.block) ?? [])])].map((b, i) => ({ ...b, block: i + 1 }));
}
