// The differences of two versions of a Word document as tracked changes in the older one: open it in Word or PDFBrick and
// accept or reject each. Paragraphs, items and cells are paired first, then the words inside them; what cannot be marked
// (a picture that changed, say) is counted and said.
import { changeOffice, wordBlocks, type Block, type Change } from './changes';
import { same } from './pairs';

type File = { name: string; bytes: Uint8Array };
const say = (b: Block) => `${b.kind}|${b.text ?? b.items?.join('\n') ?? b.rows?.map(r => r.join('\t')).join('\n') ?? ''}`;
const wordsOf = (s: string) => s.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
/* a text's words, each with how often it stands there: counted once for each block, as two documents that have little in
   common are compared block by block */
type Count = { all: number; of: Map<string, number> };
const count = (b: Block): Count => { const of = new Map<string, number>(), l = wordsOf(say(b).replace(/^[^|]*\|/, '')); for (const w of l) of.set(w, (of.get(w) ?? 0) + 1); return { all: l.length, of }; };
/** How alike two texts are, 0 to 1, by the words they share. */
function alike(a: Count, b: Count): number { if (!a.all && !b.all) return 1; if (2 * Math.min(a.all, b.all) < 0.4 * (a.all + b.all)) return 0; let n = 0; for (const [w, k] of a.of) n += Math.min(k, b.of.get(w) ?? 0); return (2 * n) / (a.all + b.all); }

const INSERT = /^(paragraph|title|subtitle|quote|bullets|numbers|table|heading [1-3])$/, flat = (s: string) => s.replace(/\s*[\r\n]+\s*/g, ' ');
/** The changes that make the old document say what the new one says, and how many could not be written as one. */
export function changesBetween(old: Block[], now: Block[]): { list: Change[]; left: number } {
  const list: Change[] = []; let left = 0;
  const insert = (after: number, b: Block) => { const kind = /^heading [4-9]$/.test(b.kind) ? 'heading 3' : b.kind; if (!INSERT.test(kind)) { if (b.text !== '' || !/paragraph/.test(kind)) left++; return; } if (kind === 'bullets' || kind === 'numbers') { if (b.items!.length) list.push({ do: 'insert', after, kind, items: b.items!.map(flat) }); } else if (kind === 'table') { const n = Math.max(...b.rows!.map(r => r.length)); list.push({ do: 'insert', after, kind, rows: b.rows!.map(r => [...r.map(flat), ...Array<string>(n - r.length).fill('')]) }); } else if (b.text?.trim()) list.push({ do: 'insert', after, kind, text: flat(b.text) }); };
  const change = (a: Block, b: Block) => {
    if (a.items && b.items && a.items.length === b.items.length) { a.items.forEach((s, i) => { if (flat(s) !== flat(b.items![i])) list.push({ do: 'set_text', block: a.block, item: i + 1, text: flat(b.items![i]) }); }); return; }
    if (a.rows && b.rows && a.rows.length === b.rows.length && a.rows.every((r, i) => r.length === b.rows![i].length)) { a.rows.forEach((r, i) => r.forEach((s, j) => { if (flat(s) !== flat(b.rows![i][j])) list.push({ do: 'set_text', block: a.block, row: i + 1, column: j + 1, text: s.split('\n').length === b.rows![i][j].split('\n').length ? b.rows![i][j] : flat(b.rows![i][j]) }); })); return; }
    if (a.text !== undefined && b.text !== undefined) { if (a.kind !== b.kind) left++; if (flat(a.text) !== flat(b.text)) list.push({ do: 'set_text', block: a.block, text: flat(b.text) }); return; }
    gone(a); insert(a.block, b);
  };
  const gone = (a: Block) => { if (a.text === undefined && !a.items && !a.rows) { left++; return; } if (a.text === '') return; list.push({ do: 'delete', block: a.block }); };
  const pairs = [...same(old.map(say), now.map(say)), [old.length, now.length] as [number, number]]; let i = 0, j = 0;
  for (const [p, q] of pairs) {
    /* between two that are the same: each old one goes with the first new one of its kind that is much like it */
    const N = now.slice(j, q), counts = N.map(count); let k = 0;
    /* (thousands against thousands with nothing in common: looked for near by only, or it would take minutes) */
    const reach = Math.max(60, Math.floor(400_000 / Math.max(1, p - i)));
    for (const a of old.slice(i, p)) {
      const mine = count(a);
      const m = N.findIndex((b, x) => x >= k && x < k + reach && (a.items ? !!b.items : a.rows ? !!b.rows : a.text !== undefined && b.text !== undefined) && (a.kind === b.kind || a.text !== undefined) && alike(mine, counts[x]) >= 0.4);
      if (m < 0) { gone(a); continue; } for (; k < m; k++) insert(a.block - 1, N[k]); change(a, N[m]); k = m + 1;
    }
    const after = p > 0 ? old[p - 1].block : 0; for (; k < N.length; k++) insert(after, N[k]); i = p + 1; j = q + 1;
  }
  return { list, left };
}

/** The older document with the differences marked; `bytes` is null when there are none. */
export async function redline(old: File, now: File): Promise<{ bytes: Uint8Array | null; marked: number; left: number }> {
  const { list, left } = changesBetween(await wordBlocks(old), await wordBlocks(now)); if (!list.length) return { bytes: null, marked: 0, left };
  /* (one that cannot be marked, a paragraph that is a field say, is left as it was: the others still are) */
  let not = 0; const r = await changeOffice(old, list, { track: true, author: 'PDFBrick', leave: () => { not++; } }), marked = list.length - not;
  return { bytes: marked ? r.bytes! : null, marked, left: left + not };
}
