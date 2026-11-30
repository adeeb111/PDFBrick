// The text side of Read aloud (aloud.ts), kept apart so it can be tested without a window.

/** Sentences of a page, joined into pieces of a sensible length for one utterance. */
export function pieces(text: string): string[] {
  const flat = text.replace(/-\n(?=\w)/g, '').replace(/\s+/g, ' ').trim();
  if (!flat) return [];
  const out: string[] = [];
  for (const s of flat.match(/[^.!?]+[.!?]+["')\]]*\s*|[^.!?]+$/g) ?? [flat]) {
    const t = s.trim(); if (!t) continue;
    if (out.length && out[out.length - 1].length + t.length < 220) out[out.length - 1] += ` ${t}`;
    else if (t.length <= 400) out.push(t);
    else for (let k = 0; k < t.length; k += 300) out.push(t.slice(k, k + 300));
  }
  return out;
}

const norm = (l: string) => l.trim().toLowerCase().replace(/\d+/g, '#').replace(/\s+/g, ' ');
/** A line that is only a page number: "12", "Page 12", "12 of 300", "- 12 -". */
export const isPageNumber = (l: string) => /^[\s\-–—]*(page\s*)?\d{1,5}(\s*(of|\/)\s*\d{1,5})?[\s\-–—]*$/i.test(l);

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
