// A PDF's text as Markdown: headings, paragraphs, lists and tables from the same reading PDF to Word uses.
import { placeOf, type RDoc, type Span } from './extract';
import { joinTables } from './join';

// (< as &lt;, so text such as <b>x</b> stays text and is never read back as HTML)
const esc = (s: string) => s.replace(/([\\`*_[\]#|])/g, '\\$1').replace(/</g, '&lt;');
/** Text at the start of a line that Markdown would read as a list, a quote or a numbered item is escaped there. */
const lineStart = (t: string) => t.replace(/^(\d+)([.)])(\s|$)/, '$1\\$2$3').replace(/^([>+\-])(\s|$)/, '\\$1$2').replace(/^>/, '\\>');
const LIST_LINE = /^(- |\d+\. )/;
const inline = (spans: Span[]) => spans.map(s => {
  const t = esc(s.text);
  if (!t.trim()) return t;
  const lead = t.match(/^\s*/)![0], tail = t.match(/\s*$/)![0], trimmed = t.trim();
  /* a web or mail link stays a link ((, ) and spaces in its address are written so they do not end it); a link to a
     place in the document has nowhere to go here and is its words */
  const core = s.link && !placeOf(s.link) ? `[${trimmed}](${s.link.replace(/[()\s<>]/g, c => '%' + c.charCodeAt(0).toString(16).toUpperCase().padStart(2, '0'))})` : trimmed;
  return lead + (s.bold && s.italic ? `***${core}***` : s.bold ? `**${core}**` : s.italic ? `*${core}*` : core) + tail;
}).join('').replace(/\*\*\*\*/g, '').replace(/\s+/g, ' ').trim();
/** A list item's own marker (1. or a bullet) found even where bold or italic markers wrap the item: the marker found and
 *  the text after it, the markers kept round what is left. */
const listMark = (text: string, re: RegExp) => {
  const stars = /^\*{1,3}/.exec(text)?.[0] ?? '', m = re.exec(text.slice(stars.length));
  if (!m) return null;
  const rest = text.slice(stars.length + m[0].length);
  return { m, rest: stars && rest.startsWith(stars) ? rest.slice(stars.length).trimStart() : stars + rest };
};

export function toMarkdown(d: RDoc, title = ''): string {
  const out: string[] = title ? [`# ${esc(title)}`, ''] : [];
  let some = false;
  joinTables(d.pages).forEach(p => {
    if (!p.blocks.length) return;
    if (some) out.push('---', '');
    some = true;
    for (const b of p.blocks) {
      // a list ends with a blank line before whatever comes next
      const listing = b.kind === 'para' && !!b.list && !b.heading;
      if (!listing && LIST_LINE.test(out[out.length - 1] ?? '')) out.push('');
      if (b.kind === 'para') {
        const text = inline(b.spans);
        if (!text) continue;
        // headings keep their own level (the title is a heading of its own on top); only bold markers wrapping the
        // whole heading are taken off (*nix and 2 * 3 stay as written)
        if (b.heading) out.push(`${'#'.repeat(Math.min(6, b.heading))} ${text.replace(/^\*\*(.+)\*\*$/, '$1')}`, '');
        // a numbered item keeps its own number (1. 2.); a bullet becomes "- "
        else if (b.list) { const n = listMark(text, /^(\d+)[.)]\s*/), dot = n ? null : listMark(text, /^[•·▪◦‣\-–]\s*/); out.push(n ? `${n.m[1]}. ${lineStart(n.rest)}` : `- ${lineStart(dot ? dot.rest : text)}`); }
        else out.push(lineStart(text), '');
      } else if (b.kind === 'table' && b.rows.length) {
        const w = Math.max(...b.rows.map(r => r.length)), cell = (c = '') => esc(c).replace(/\n/g, ' ').trim() || ' ';
        const row = (r: string[]) => `| ${Array.from({ length: w }, (_, k) => cell(r[k])).join(' | ')} |`;
        out.push(row(b.rows[0]), `|${' --- |'.repeat(w)}`, ...b.rows.slice(1).map(row), '');
      }
    }
    if (LIST_LINE.test(out[out.length - 1] ?? '')) out.push('');
  });
  return out.join('\n').replace(/\n{3,}/g, '\n\n').trim() + '\n';
}
