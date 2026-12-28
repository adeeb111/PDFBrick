/* Visual Notes' writing: plain text read into pages of sections. One line, one kind of thing:
     # Title                    the page's title (each page can have its own)
     > words                    a line under the title
     ## Heading                 a section, in a box of its own
     - item / 1. item           a list (two spaces in for a list inside)
     | a | b |                  a table (the first row is its heading; a |---| row is skipped)
     ```  ```                   code; ```flow for a diagram (A --> B, A -- label --> B)
     !remember !tip !takeaway !warning !definition  words   a callout with its doodle
     ![wide]                    the next section takes the whole width
     ---                        a new page
     ![section]                 a section with no heading
   In the words: **bold** (in the accent colour), ==highlight==, `code`. Anything else is a paragraph.
   Nobody has to see these marks: the editor (editor.ts) shows boxes, and blocks.ts writes the marks. So that words which
   only look like a mark stay words, blocks.ts puts GUARD, a character nobody can type or see, in front of them (and on a
   line of its own between two lists or tables that are not one). */

import { hasMarks, withMarks } from './plain';

/** Put before (and after) a character that would be read as a mark, where it is only a character. */
export const GUARD = '\u2060';
const bare = (s: string) => (s.startsWith(GUARD) ? s.slice(1) : s);

export type Callout = 'remember' | 'tip' | 'takeaway' | 'warning' | 'definition';
/** `at`: which part of the editor it was written in (the page points back at it). */
export type Block = { at?: number } & (
  | { k: 'p'; text: string }
  | { k: 'list'; ordered: boolean; items: { text: string; depth: number }[]; /** how many steps came before (a list that goes on from the page before, or starts at 5) */ from?: number }
  | { k: 'table'; head: string[]; rows: string[][] }
  | { k: 'code'; lang: string; text: string }
  | { k: 'flow'; src: string }
  | { k: 'callout'; kind: Callout; title: string; text: string[] });
export interface Section { title: string; blocks: Block[]; wide?: boolean; line: number }
export interface Page { title: string; sub: string; sections: Section[]; line: number; at?: number }

/** Reads the writing into pages. Each section remembers the line it starts on, so the page can point back at it. */
export function parseNotes(src: string): Page[] {
  if (hasMarks(src)) return parseMarks(src);
  /* ordinary writing (plain.ts): a place on the page points at the line it was written on */
  const { text, from } = withMarks(src), pages = parseMarks(text);
  for (const p of pages) { p.line = from[p.line] ?? 0; for (const s of p.sections) s.line = from[s.line] ?? 0; }
  return pages;
}
function parseMarks(src: string): Page[] {
  const lines = src.replace(/\r\n?/g, '\n').split('\n');
  const pages: Page[] = [];
  let page: Page = { title: '', sub: '', sections: [], line: 0 }, sec: Section | null = null, wideNext = false, titled = false, boxed = false, apart = false;
  const newSec = (title: string, line: number) => { sec = { title, blocks: [], line, ...(wideNext ? { wide: true } : {}) }; wideNext = false; boxed = false; page.sections.push(sec); return sec; };
  const cur = (line: number) => sec ?? newSec('', line);
  /* the section open now (read through a function: it is changed inside the helpers above) */
  const now = (): Section | null => sec;
  const last = () => { const b = cur(0).blocks; if (apart) { apart = false; return undefined; } return b[b.length - 1]; };
  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i], l = raw.trim();
    if (/^-{3,}$/.test(l)) { pages.push(page); page = { title: page.title, sub: '', sections: [], line: i + 1 }; titled = false; sec = null; continue; }
    if (!l) continue;
    if (l === GUARD) { apart = true; continue; }
    if (l === '![section]') { newSec('', i); boxed = true; continue; }
    let m: RegExpExecArray | null;
    if ((m = /^(`{3,})\s*(\w*)/.exec(l))) {
      /* the block ends at a line of at least as many backticks and nothing else (as CommonMark has it), so a code
         line that starts with ``` inside a longer fence stays code */
      const lang = m[2].toLowerCase(), fence = m[1].length, body: string[] = [];
      for (i++; i < lines.length; i++) { const c = /^\s*(`{3,})\s*$/.exec(lines[i]); if (c && c[1].length >= fence) break; body.push(lines[i]); }
      const text = body.join('\n').replace(/\s+$/, '');
      cur(i).blocks.push(lang === 'flow' || lang === 'mermaid' ? { k: 'flow', src: text } : { k: 'code', lang, text });
      continue;
    }
    if ((m = /^#\s+(.+)/.exec(l))) {
      /* (a second title starts a page of its own, as a line of --- does: the first one's page keeps its name) */
      if (titled) { pages.push(page); page = { title: '', sub: '', sections: [], line: i }; }
      titled = true; page.title = bare(m[1].trim()); if (!page.sections.length) page.line = i; sec = null; continue;
    }
    if ((m = /^##+\s+(.+)/.exec(l))) { newSec(m[1].trim(), i); continue; }
    if ((m = /^>\s?(.*)/.exec(l)) && !sec) { page.sub = page.sub ? `${page.sub} ${m[1]}` : m[1]; continue; }
    if (/^!\[?wide\]?$/i.test(l)) { wideNext = true; sec = null; continue; }
    if ((m = /^!(remember|tip|takeaway|warning|definition)\b:?\s*(.*)/i.exec(l))) {
      const kind = m[1].toLowerCase() as Callout, text: string[] = m[2] ? [bare(m[2])] : [], first = i;
      /* the lines right under it (indented, or starting with -) belong to it */
      while (i + 1 < lines.length && /^(\s{2,}\S|\s*-\s)/.test(lines[i + 1])) text.push(bare(lines[++i].trim().replace(/^-\s*/, '• ')));
      /* right under a section's lines it is part of that section; after an empty line (or before any section) it stands
         on its own, across the page */
      const open = now(), inside = !!(open && (open.title || boxed) && lines[first - 1]?.trim());
      const into = inside && open ? open : newSec('', first);
      if (!inside) { into.wide = true; sec = null; }
      into.blocks.push({ k: 'callout', kind, title: '', text });
      continue;
    }
    if (/^\|.*\|$/.test(l)) {
      const cells = l.slice(1, -1).split(/(?<!\u2060)\|/).map(c => c.trim().replace(/\u2060\|/g, '|'));
      if (cells.every(c => /^:?-{2,}:?$/.test(c))) continue;
      const b = last();
      if (b?.k === 'table') b.rows.push(cells.map(bare)); else cur(i).blocks.push({ k: 'table', head: cells.map(bare), rows: [] });
      continue;
    }
    if ((m = /^(\s*)([-*•]|\d+[.)])\s+(.*)/.exec(raw))) {
      const depth = Math.min(2, Math.floor(m[1].replace(/\t/g, '  ').length / 2)), ordered = /\d/.test(m[2]), b = last();
      if (b?.k === 'list' && (depth > 0 || b.ordered === ordered)) b.items.push({ text: m[3], depth }); else cur(i).blocks.push({ k: 'list', ordered, items: [{ text: m[3], depth }], ...(ordered && !depth && parseInt(m[2], 10) > 1 ? { from: Math.min(1e6, parseInt(m[2], 10) - 1) } : {}) });
      continue;
    }
    const b = last();
    if (b?.k === 'p' && lines[i - 1]?.trim()) b.text += ` ${l}`; else cur(i).blocks.push({ k: 'p', text: bare(l) });
  }
  pages.push(page);
  /* an empty page left by a --- is dropped; one with its own line under the title is kept */
  return pages.filter((p, i) => i === 0 || p.sections.length || p.sub || p.title !== pages[i - 1]?.title);
}

/** Words with their marks: **bold**, ==highlight==, `code`. */
export interface Run { t: string; b?: boolean; hl?: boolean; code?: boolean }
export function runs(s: string): Run[] {
  const out: Run[] = [], re = /\*\*(.+?)\*\*|==(.+?)==|(?<!\u2060)`((?:\u2060`\u2060|[^`])+)`/g;
  let at = 0, m: RegExpExecArray | null;
  while ((m = re.exec(s))) {
    if (m.index > at) out.push({ t: s.slice(at, m.index) });
    out.push(m[1] !== undefined ? { t: m[1], b: true } : m[2] !== undefined ? { t: m[2], hl: true } : { t: m[3], code: true });
    at = m.index + m[0].length;
  }
  if (at < s.length) out.push({ t: s.slice(at) });
  return s.includes(GUARD) ? out.map(r => ({ ...r, t: r.t.replaceAll(GUARD, '') })).filter(r => r.t) : out;
}
/** A diagram's boxes (by their name, with the words in them) and arrows. */
export function flowOf(src: string): { labels: Map<string, string>; edges: { a: string; b: string; label: string }[] } {
  const edges: { a: string; b: string; label: string }[] = [], labels = new Map<string, string>(), seen = (s: string) => s.replaceAll(GUARD, '');
  const name = (s: string) => { const m = /^([\w-]+)\s*[[({]+\s*(.*?)\s*[\])}]+$/.exec(s.trim()), id = m ? m[1] : seen(s.trim()); labels.set(id, labels.get(id) && !m ? labels.get(id)! : m ? seen(m[2]) : id); return id; };
  for (const l of src.split('\n')) {
    if (/^\s*(graph|flowchart)\b/i.test(l) || !l.trim()) continue;
    const parts = l.split(/\s*(?:--(?!>)\s*(.+?)\s*-->|-->|->|==>)\s*/);
    if (parts.length < 2) { name(l); continue; }
    for (let i = 0; i + 2 < parts.length + 1; i += 2) { if (parts[i + 2] === undefined) break; edges.push({ a: name(parts[i]), b: name(parts[i + 2]), label: seen(parts[i + 1] ?? '') }); }
  }
  return { labels, edges };
}
/** The writing of a document (Write's HTML): headings, lists, tables, code and quotes as Visual Notes lines. */
export function notesFromHtml(html: string, title = ''): string {
  const tpl = document.createElement('template'); tpl.innerHTML = html;
  const out: string[] = title ? [`# ${title}`] : [];
  const text = (el: Element) => (el.textContent ?? '').replace(/\s+/g, ' ').trim();
  /* (a line of code can be a <br> or a <div> of its own) */
  const codeOf = (el: Element) => { const c = el.cloneNode(true) as Element; c.querySelectorAll('br').forEach(b => b.replaceWith('\n')); c.querySelectorAll('div, p').forEach(b => { if (b.previousSibling) b.before('\n'); }); return (c.textContent ?? '').replace(/\u00a0/g, ' ').replace(/\n$/, ''); };
  const INLINE = /^(a|b|i|u|s|em|strong|span|font|code|mark|small|sub|sup|br|del|ins|kbd|label|time|abbr|q|cite)$/;
  const walk = (el: { childNodes: Iterable<Node> }, depth = 0) => {
    let loose = '';
    const flush = () => { const s = loose.replace(/\s+/g, ' ').trim(); loose = ''; if (s) out.push('', s); };
    for (const c of [...el.childNodes]) {
      /* words that stand in a box with no paragraph of their own */
      if (!(c instanceof Element)) { if (c.nodeType === 3) loose += c.textContent ?? ''; continue; }
      const tag = c.tagName.toLowerCase(), s = text(c);
      if (INLINE.test(tag)) { loose += tag === 'br' ? ' ' : c.textContent ?? ''; continue; }
      flush();
      if (tag === 'h1') out.push(`# ${s}`);
      else if (/^h[2-6]$/.test(tag)) out.push('', `## ${s}`);
      else if (tag === 'ul' || tag === 'ol') { let n = Math.max(1, parseInt(c.getAttribute('start') ?? '', 10) || 1); for (const li of c.children) if (li.tagName === 'LI') { const own = [...li.childNodes].filter(x => !(x instanceof Element && /^(UL|OL)$/.test(x.tagName))).map(x => x.textContent ?? '').join('').replace(/\s+/g, ' ').trim(); out.push(`${'  '.repeat(depth)}${tag === 'ol' ? `${n++}.` : '-'} ${own}`); for (const sub of li.children) if (/^(UL|OL)$/.test(sub.tagName)) walk({ childNodes: [sub] }, depth + 1); } }
      else if (tag === 'table') { const rows = [...c.querySelectorAll('tr')].map(tr => [...tr.children].map(td => text(td).replace(/\|/g, '/'))); rows.forEach((r, i) => { out.push(`| ${r.join(' | ')} |`); if (!i) out.push(`|${r.map(() => '---').join('|')}|`); }); out.push(''); }
      /* a fence longer than any run of backticks in the code, so a line in it that starts with ``` does not end it */
      else if (tag === 'pre' || c.hasAttribute('data-code')) { const code = codeOf(c), fence = '`'.repeat(Math.max(3, ...[...code.matchAll(/`+/g)].map(x => x[0].length + 1))); out.push(fence, code, fence); }
      else if (tag === 'blockquote') out.push(`!remember ${s}`);
      else if (tag === 'div' || tag === 'section' || tag === 'article') walk(c, depth);
      /* a blank line before it: two paragraphs in a row stay two (lines next to each other are one paragraph) */
      else if (s) out.push('', s);
    }
    flush();
  };
  walk(tpl.content as unknown as Element);
  return out.join('\n').replace(/\n{3,}/g, '\n\n').trim();
}
