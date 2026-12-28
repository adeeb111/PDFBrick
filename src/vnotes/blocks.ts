/* Visual Notes as the boxes a person fills in: pages of sections, each with its parts. The marks parse.ts reads are how
   they are kept and drawn, and this is the only place that writes them; the person never sees one. Whatever is typed is
   words: a line that begins with "- " or "#", or a "|" in a table, is guarded (GUARD in parse.ts) so that it stays so. */
import { GUARD as G, flowOf, runs, type Block, type Callout, type Page, type Run, type Section } from './parse';

export interface Item { text: string; depth: number }
/** A diagram: boxes in a row with a label on each arrow between them, or (when it branches) its arrows one by one. */
export type Flow = { boxes: string[]; labels: string[] } | { arrows: { a: string; label: string; b: string }[] };
export type Part =
  | { k: 'text'; text: string }
  | { k: 'list'; ordered: boolean; items: Item[]; /** steps that came before its first (it starts at 5) */ from?: number }
  | { k: 'table'; rows: string[][] }
  | { k: 'code'; lang: string; text: string }
  /** `src`: a diagram as it was kept, until it is changed */
  | { k: 'flow'; flow: Flow; src?: string }
  | { k: 'callout'; kind: Callout; text: string };
export interface Sect { title: string; wide: boolean; parts: Part[] }
export interface Sheet { title: string; sub: string; sections: Sect[] }

/** A callout that stands on its own, across the page. */
export const alone = (s: Sect) => !s.title && s.parts.length === 1 && s.parts[0].k === 'callout';

/* ---------------------------------------------------------------- words with bold, highlight and code */
const look = (r: Run) => (r.b ? 'b' : r.hl ? 'h' : r.code ? 'c' : '');
/** Runs beside each other that look the same, as one. */
export function joined(rs: Run[]): Run[] {
  const out: Run[] = [];
  for (const r of rs) { const last = out[out.length - 1]; if (!r.t) continue; if (last && look(last) === look(r)) last.t += r.t; else out.push({ ...r }); }
  return out;
}
/** One line's runs with their marks. */
const lineMarks = (rs: Run[]) => joined(rs).map(r => {
  const t = r.t.replaceAll(G, '').replace(/`|\*(?=\*)|(?<=\*)\*|=(?==)|(?<==)=|^[*=]|[*=]$/g, c => G + c + G);
  return !t ? '' : r.b ? `**${t}**` : r.hl ? `==${t}==` : r.code ? `\`${t}\`` : t;
}).join('');
/** Runs cut in two at a character. */
export function cutRuns(rs: Run[], at: number): [Run[], Run[]] {
  const a: Run[] = [], b: Run[] = []; let n = at;
  for (const r of rs) { if (n > 0) a.push({ ...r, t: r.t.slice(0, n) }); if (n < r.t.length) b.push({ ...r, t: r.t.slice(Math.max(0, n)) }); n -= r.t.length; }
  return [joined(a), joined(b)];
}
/** Kept text (one line or more) as runs, and back. */
export const readText = (s: string): Run[] => joined(s.split('\n').flatMap((l, i) => [...(i ? [{ t: '\n' }] : []), ...runs(l)]));
export function writeText(rs: Run[]): string {
  const lines: Run[][] = [[]];
  for (const r of rs) r.t.split('\n').forEach((t, i) => { if (i) lines.push([]); lines[lines.length - 1].push({ ...r, t }); });
  return lines.map(lineMarks).join('\n');
}
/** The words alone. */
export const plainText = (s: string) => readText(s).map(r => r.t).join('');

/* ---------------------------------------------------------------- diagrams */
export function readFlow(src: string): Flow {
  const { labels, edges } = flowOf(src), names = [...labels.keys()];
  if (!names.length) return { boxes: ['', ''], labels: [''] };
  const out = new Map(edges.map(e => [e.a, e])), into = new Set(edges.map(e => e.b)), start = names.find(n => !into.has(n));
  if (edges.length === names.length - 1 && out.size === edges.length && into.size === edges.length && start !== undefined) {
    const walk = [start], said: string[] = [];
    for (let e = out.get(start); e; e = out.get(e.b)) { walk.push(e.b); said.push(e.label); }
    if (walk.length === names.length) return { boxes: walk.map(n => labels.get(n)!), labels: said };
  }
  const met = new Set(edges.flatMap(e => [e.a, e.b]));
  return { arrows: [...edges.map(e => ({ a: labels.get(e.a)!, label: e.label, b: labels.get(e.b)! })), ...names.filter(n => !met.has(n)).map(n => ({ a: labels.get(n)!, label: '', b: '' }))] };
}
export function writeFlow(f: Flow): string {
  const safe = (s: string) => { const t = s.replaceAll(G, '').replace(/\s+/g, ' ').trim().replace(/[-=](?=[-=>])/g, c => c + G); return /[\])}]$/.test(t) || /^(graph|flowchart)\b/i.test(t) ? `${G}${t}${G}` : t; };
  const arrow = (a: string, label: string, b: string) => (label ? `${a} -- ${label} --> ${b}` : `${a} --> ${b}`);
  if ('arrows' in f) return f.arrows.map(e => { const a = safe(e.a), b = safe(e.b); return a && b ? arrow(a, safe(e.label), b) : a || b; }).filter(Boolean).join('\n');
  const boxes: string[] = [], said: string[] = []; let label = '';
  f.boxes.forEach((b, i) => { const t = safe(b); if (i && !label) label = safe(f.labels[i - 1] ?? ''); if (t) { if (boxes.length) said.push(label); boxes.push(t); label = ''; } });
  /* (two boxes with the same words are two boxes: each gets a name of its own) */
  const named = new Set(boxes).size < boxes.length ? boxes.map((b, i) => `b${i + 1}[${G}${b}${G}]`) : boxes;
  return named.length < 2 ? named.join('') : named.slice(1).map((b, i) => arrow(named[i], said[i], b)).join('\n');
}

/* ---------------------------------------------------------------- from the marks */
export function sheetsOf(pages: Page[]): Sheet[] {
  return pages.map(p => ({ title: p.title, sub: p.sub, sections: p.sections.map(s => {
    const parts: Part[] = []; let para = false;
    for (const b of s.blocks) {
      const last = parts[parts.length - 1];
      /* paragraphs one after the other are lines of one box */
      if (b.k === 'p' && para && last?.k === 'text') last.text += `\n${b.text}`;
      else parts.push(b.k === 'p' ? { k: 'text', text: b.text } : b.k === 'list' ? { k: 'list', ordered: b.ordered, items: b.items.map(i => ({ ...i })), ...(b.from ? { from: b.from } : {}) }
        : b.k === 'table' ? { k: 'table', rows: [b.head, ...b.rows].map(r => [...r]) } : b.k === 'code' ? { k: 'code', lang: b.lang, text: b.text }
        : b.k === 'flow' ? { k: 'flow', flow: readFlow(b.src), src: b.src } : { k: 'callout', kind: b.kind, text: b.text.join('\n') });
      para = b.k === 'p';
    }
    return { title: s.title, wide: !!s.wide, parts };
  }) }));
}

/* ---------------------------------------------------------------- to the marks, and to what is drawn */
const lines = (s: string) => s.split('\n').map(l => l.trim()).filter(Boolean);
const one = (s: string) => s.replace(/\s+/g, ' ').trim();
/** Words at the start of a line that would be read as a mark. */
const lead = (s: string, mark: RegExp) => (s.startsWith(G) || mark.test(s) ? G + s : s);
const MARK = /^([#>!|]|`{3}|-{3,}$|[-*•]\s|\d+[.)]\s)/;
const flowSrc = (p: Part & { k: 'flow' }) => p.src ?? writeFlow(p.flow);

function partMarks(p: Part): string[] {
  switch (p.k) {
    case 'text': return lines(p.text).flatMap((l, i) => [...(i ? [''] : []), lead(l, MARK)]);
    case 'list': { let n = p.from ?? 0; return p.items.map(i => `${'  '.repeat(i.depth)}${p.ordered ? `${i.depth ? n || 1 : ++n}.` : '-'} ${i.text.replace(/\n/g, ' ')}`); }
    case 'table': return p.rows.map(r => `| ${r.map(c => lead(c.replace(/\n/g, ' ').trim(), /^:?-{2,}:?$/).replaceAll('|', `${G}|`)).join(' | ')} |`);
    case 'code': case 'flow': {
      /* (a fence longer than any run of backticks inside) */
      const text = p.k === 'code' ? p.text : flowSrc(p), f = '`'.repeat(Math.max(3, ...[...text.matchAll(/`+/g)].map(x => x[0].length + 1)));
      return [f + (p.k === 'code' ? p.lang : 'flow'), ...text.split('\n'), f];
    }
    case 'callout': { const [first = '', ...more] = lines(p.text); return [`!${p.kind} ${lead(first, /^:/)}`.trimEnd(), ...more.map(l => `  ${lead(l, /^-/)}`)]; }
  }
}
/** The boxes as marks: what is kept. The first line is always a title (an empty one is only guarded), which is what
 *  tells marks from ordinary writing. */
export function marksFrom(sheets: Sheet[]): string {
  const out: string[] = [];
  sheets.forEach((p, i) => {
    if (i) out.push('', '---');
    const title = one(p.title), sub = one(p.sub);
    if (!i || title !== one(sheets[i - 1].title)) out.push(`# ${title || G}`);
    if (sub) out.push(`> ${sub}`);
    for (const s of p.sections) {
      out.push('');
      if (alone(s)) { out.push(...partMarks(s.parts[0])); continue; }
      if (s.wide) out.push('![wide]');
      out.push(one(s.title) ? `## ${one(s.title)}` : '![section]');
      let last: Part | undefined;
      for (const b of s.parts) {
        const m = partMarks(b); if (!m.length) continue;
        /* a callout right under the lines before it is in the section; anything else after an empty line */
        if (b.k !== 'callout') out.push('');
        if ((last?.k === 'table' && b.k === 'table') || (last?.k === 'list' && b.k === 'list' && (b.items[0]?.depth || b.ordered === last.ordered))) out.push(G);
        out.push(...m); last = b;
      }
    }
  });
  return out.join('\n');
}
/** The boxes as pages to draw, without the empty ones. Each part of a page carries a number: `places[number]` is where it
 *  was written ("page", "page.section" or "page.section.part"). */
export function pagesFrom(sheets: Sheet[]): { pages: Page[]; places: string[] } {
  const places: string[] = [], at = (s: string) => places.push(s) - 1, said = (s: string) => !!plainText(s).trim();
  const block = (b: Part): Block[] => {
    switch (b.k) {
      case 'text': return lines(b.text).map(text => ({ k: 'p', text }));
      case 'list': { const items = b.items.filter(i => said(i.text)); return items.length ? [{ k: 'list', ordered: b.ordered, items, ...(b.from ? { from: b.from } : {}) }] : []; }
      case 'table': return b.rows.some(r => r.some(said)) ? [{ k: 'table', head: b.rows[0], rows: b.rows.slice(1) }] : [];
      case 'code': return b.text.trim() ? [{ k: 'code', lang: b.lang, text: b.text.trimEnd() }] : [];
      case 'flow': { const src = flowSrc(b); return src.trim() ? [{ k: 'flow', src }] : []; }
      case 'callout': return [{ k: 'callout', kind: b.kind, title: '', text: lines(b.text) }];
    }
  };
  const pages = sheets.map((p, i): Page => ({ at: at(`${i}`), line: 0, title: one(p.title), sub: one(p.sub), sections: p.sections.flatMap((s, j): Section[] => {
    const line = at(`${i}.${j}`), blocks = s.parts.flatMap((b, k) => { const n = at(`${i}.${j}.${k}`); return block(b).map(x => ({ ...x, at: n })); });
    return blocks.length || s.title.trim() ? [{ title: one(s.title), blocks, line, ...(s.wide || alone(s) ? { wide: true } : {}) }] : [];
  }) }));
  return { pages, places };
}
