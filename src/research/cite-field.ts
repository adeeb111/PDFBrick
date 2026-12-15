/* A citation in Write is a Word citation field, so it stays a real citation when the document goes to Word and back:
   CITATION Smi22 \p 3 \m 3GP23 \l 1033 names the works (the first, then each \m), the page of each (\p after it)
   and the language. The words shown are made by the document's citation style. Evidence links (which collected
   passage a citation rests on) ride beside it in data-ev and are PDFBrick's own; Word ignores them. */
import type { CiteItem } from './styles';

/** The field's instruction for one or more works, each with its place. */
export function citeField(items: CiteItem[], lcid = 1033): string {
  const at = (a?: string) => (a ? ` \\p ${a.replace(/["\\]/g, '').replace(/\s+/g, '\u00a0')}` : '');
  const [first, ...more] = items;
  return `CITATION ${first.tag}${at(first.at)}${more.map(m => ` \\m ${m.tag}${at(m.at)}`).join('')} \\l ${lcid}`;
}
/** The works and places a field names (also reads fields written by Word, which put \l before \m). */
export function readCiteField(field: string): CiteItem[] {
  const f = field.replace(/&quot;/g, '"').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&');
  const m = /^\s*CITATION\s+(\S+)(.*)$/s.exec(f); if (!m) return [];
  const items: CiteItem[] = [{ tag: m[1] }];
  /* a place's spaces were written as no-break spaces (\u00a0), which \S would stop at: "p. 3" is one value */
  for (const sw of m[2].matchAll(/\\([a-z])\s+("[^"]*"|(?:[^\s]|\u00a0)+)/gi)) {
    const v = sw[2].replace(/^"|"$/g, '').replace(/\u00a0/g, ' ');
    if (sw[1].toLowerCase() === 'm') items.push({ tag: v });
    else if (sw[1].toLowerCase() === 'p') items[items.length - 1].at = v;
  }
  return items.filter(i => /^[^\s"\\]{1,40}$/.test(i.tag));
}
