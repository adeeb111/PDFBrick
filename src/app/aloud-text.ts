// The text side of Read aloud (aloud.ts), kept apart so it can be tested without a window.
import { joinSplitWords } from '../search/split-words';

/** Where a sentence ends: . ! ? (and the Arabic, Urdu and Devanagari or Bengali ones) followed by a space or the end,
 *  so 3.14, 1.5 m and web addresses are not cut; the Chinese and Japanese ones need no space after them. Closing
 *  quotes and brackets stay with their sentence. */
const SENTENCE_END = /[.!?؟۔।॥]+["'’”»)\]]*(?=\s|$)\s*|[。！？]+["'’”」』)\]]*\s*/gu;
const MAX_PIECE = 300;

/** Sentences of a page, joined into pieces of a sensible length for one utterance. */
export function pieces(text: string): string[] {
  const flat = joinSplitWords(text).replace(/-\n(?=\w)/g, '').replace(/\s+/g, ' ').trim();
  if (!flat) return [];
  const sentences: string[] = [];
  let from = 0;
  for (const m of flat.matchAll(SENTENCE_END)) { const end = (m.index ?? 0) + m[0].length; sentences.push(flat.slice(from, end)); from = end; }
  if (from < flat.length) sentences.push(flat.slice(from));
  const out: string[] = [];
  for (const s of sentences) {
    const t = s.trim(); if (!t) continue;
    // Chinese and Japanese sentences follow each other with no space between them
    if (out.length && out[out.length - 1].length + t.length < 220) out[out.length - 1] += /[。！？]\S*$/.test(out[out.length - 1]) ? t : ` ${t}`;
    else if (t.length <= 400) out.push(t);
    else out.push(...cut(t));
  }
  return out;
}

/** A sentence too long for one utterance, cut at spaces (never inside a word) into pieces of at most MAX_PIECE. */
function cut(t: string): string[] {
  const out: string[] = [];
  while (t.length > MAX_PIECE) {
    const space = t.lastIndexOf(' ', MAX_PIECE);
    // no space in reach (Chinese, Japanese, a very long address): cut at the limit, but not inside a surrogate pair
    let at = space > MAX_PIECE / 2 ? space : MAX_PIECE;
    if (at === MAX_PIECE && /[\uDC00-\uDFFF]/.test(t[at])) at--;
    out.push(t.slice(0, at).trim());
    t = t.slice(at).trim();
  }
  if (t) out.push(t);
  return out;
}

const norm = (l: string) => l.trim().toLowerCase().replace(/\d+/g, '#').replace(/\s+/g, ' ');
/** A line that is only a page number: "12", "Page 12", "12 of 300", "- 12 -", and the roman numbers of front matter
 *  and prefaces ("xii", "Page iv"). */
export const isPageNumber = (l: string) => /^[\s\-–—]*(page\s*)?(\d{1,5}(\s*(of|\/)\s*\d{1,5})?|(?=[ivxlc])c{0,3}(?:xc|xl|l?x{0,3})(?:ix|iv|v?i{0,3}))[\s\-–—]*$/i.test(l);

/** Running headers and footers: lines at the top or bottom of a page that come back on several pages (numbers in
 *  them may change). Found from a sample of pages; read aloud leaves them out. */
export function repeatedLines(pages: string[]): Set<string> {
  const seen = new Map<string, number>();
  for (const t of pages) {
    const lines = t.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
    const ends = new Set([...lines.slice(0, 2), ...lines.slice(-2)].map(norm).filter(l => l.length > 1 && l.length < 120));
    for (const l of ends) seen.set(l, (seen.get(l) ?? 0) + 1);
  }
  const need = Math.max(3, Math.ceil(pages.length * 0.4));
  return new Set([...seen].filter(([, n]) => n >= need).map(([l]) => l));
}

/** A page's text without its page number and running header and footer lines. */
export function withoutFurniture(text: string, repeated: Set<string>): string {
  const lines = text.split(/\r?\n/);
  const edge = (i: number) => i < 2 || i >= lines.length - 2;
  return lines.filter((l, i) => !(edge(i) && (isPageNumber(l) || repeated.has(norm(l))))).join('\n');
}
