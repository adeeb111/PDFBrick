// Bringing copies of one file together. Every copy is compared with the version they all started from (the base); what
// only one copy changed, or all changed alike, is taken by itself, and where two copies changed the same thing in
// different ways it is a clash, which a person decides. Nothing is guessed: a difference that cannot be carried over is
// told (Merge.left), and the finished file is read again before it is given (changeOffice, readBack).
import { t } from '../i18n/i18n';

export interface Copy { name: string; bytes: Uint8Array; who: string }
/** One thing the copies say in different ways. `by`: which copies say it (their places in the list); `change`: what it
 *  is made of, for the part that writes the file. */
export interface Option { by: number[]; text: string; gone?: boolean; change: unknown }
export interface Clash { id: string; where: string; was: string; options: Option[]; /** both can be kept */ both: boolean }
/** For each clash: the place of the option chosen, or 'both'. */
export type Picks = Record<string, number | 'both'>;
export interface Merge {
  kind: 'words' | 'cells' | 'pdf' | 'whole';
  /** what came together by itself, by kind */
  joined: Partial<Record<'text' | 'cells' | 'answers' | 'comments' | 'pages', number>>;
  clashes: Clash[];
  /** what the finished file will not have, said to the person */
  left: string[];
  finish(picks: Picks): Promise<Uint8Array>;
}
/** With more clashes than this nobody decides them one by one: the files are taken whole. */
const MOST = 300;
const extOf = (n: string) => /\.([a-z0-9]+)$/i.exec(n)?.[1].toLowerCase() ?? '';

/** The same values together, in the order they came. */
export function sameOnes<T>(l: { by: number; v: T }[]): { by: number[]; v: T }[] {
  const m = new Map<string, { by: number[]; v: T }>();
  for (const x of l) { const k = JSON.stringify(x.v), h = m.get(k); if (h) h.by.push(x.by); else m.set(k, { by: [x.by], v: x.v }); }
  return [...m.values()];
}

/** A text cut into sentences, each with the space after it. */
export const sentences = (s: string): string[] => s.match(/[^.!?。।؟\n]+(?:[.!?。।؟]+(?=\s|$)|\n|$|[.!?。।؟]+)\s*/gu) ?? (s ? [s] : []);
/** Several rewrites of one text put together when no two of them touch the same sentence or two beside each other;
 *  null when they do. (Not word by word: "500 a month" and "600 a week" must never become "600 a week" unasked.) */
export function joinTexts(was: string, now: string[], same: (a: string[], b: string[]) => [number, number][]): string | null {
  const B = sentences(was), swaps: { from: number; to: number; put: string[] }[] = [];
  if (B.join('') !== was) return null;
  for (const x of now) {
    const N = sentences(x); if (N.join('') !== x) return null;
    let i = 0, j = 0;
    for (const [p, q] of [...same(B.map(s => s.trim()), N.map(s => s.trim())), [B.length, N.length] as [number, number]]) {
      if (p > i || q > j) { const s = { from: i, to: p, put: N.slice(j, q) }; if (!swaps.some(o => JSON.stringify(o) === JSON.stringify(s))) swaps.push(s); }
      i = p + 1; j = q + 1;
    }
  }
  swaps.sort((a, b) => a.from - b.from || a.to - b.to);
  for (let k = 1; k < swaps.length; k++) if (swaps[k].from <= swaps[k - 1].to) return null;
  const out: string[] = []; let at = 0;
  const add = (l: string[]) => { for (const s of l) { if (out.length && !/\s$/.test(out[out.length - 1])) out.push(' '); out.push(s); } };
  for (const s of swaps) { add(B.slice(at, s.from)); add(s.put); at = s.to; }
  add(B.slice(at)); return out.join('').trimEnd() + (/\s$/.test(was) ? ' ' : '');
}

export async function mergeCopies(base: Copy, copies: Copy[]): Promise<Merge> {
  const ext = extOf(base.name);
  if (copies.every(c => extOf(c.name) === ext)) {
    const m = ext === 'docx' ? await (await import('./merge-word')).mergeWord(base, copies)
      : ext === 'xlsx' ? await (await import('./merge-cells')).mergeCells(base, copies)
      : ext === 'pdf' ? await (await import('./merge-pdf')).mergePdf(base, copies) : null;
    if (m && m.clashes.length <= MOST) return m;
  }
  return whole(base, copies);
}

/** A file of a kind that has no parts to compare here: one of the copies is taken as it is. */
export function whole(base: Copy, copies: Copy[]): Merge {
  return {
    kind: 'whole', joined: {}, left: [t('This kind of file cannot be put together part by part, so one copy is taken whole.')],
    clashes: [{ id: 'file', where: t('The whole file'), was: base.name, both: false, options: copies.map((c, i) => ({ by: [i], text: c.name, change: i })) }],
    finish: async p => copies[typeof p.file === 'number' ? p.file : 0].bytes,
  };
}
