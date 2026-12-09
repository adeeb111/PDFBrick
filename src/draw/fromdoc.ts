/* A document's own structure drawn as a diagram, with no AI. It reads the writing Visual Notes reads (# title,
   ## headings, - points, 1. steps, plain lines) and finds what is really there:
     steps      a numbered list, or lines that start First / Then / Next / Finally
     decision   steps with "If X, Y; otherwise Z" in them: X becomes a yes / no diamond
     timeline   three or more lines that start with a year or a date, in date order
     links      lines that say "A sends to B", "A depends on B", "A -> B" and the like
     outline    the title, its headings and the points under them
   Every box holds words taken from the document (cut only when very long), so each one can be found in it.
   Nothing is made up: writing with none of these gives nothing, and says what would help.
   The result is a Mermaid flowchart, which Draw already lays out as boxes and links to move and edit. */

export type DiagramKind = 'decision' | 'steps' | 'timeline' | 'links' | 'outline';
export interface DocDiagram { kind: DiagramKind; mermaid: string; boxes: number }

/** the most boxes a diagram gets; more would not be readable on one page */
export const MAX_BOXES = 40;
const MAX_LABEL = 80;

interface Line { text: string; line: number }

const clean = (s: string) => s.replace(/\*\*|==|`/g, '').replace(/\s+/g, ' ').trim();
const cut = (s: string) => (s.length > MAX_LABEL ? `${s.slice(0, MAX_LABEL - 1).trimEnd()}…` : s);
/* a label inside ["..."]: a quote is written as Mermaid writes it, and a closing bracket would end the label early */
const label = (s: string) => `"${cut(clean(s)).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/[[{]/g, '(').replace(/[\]}]/g, ')').replace(/\|/g, '/')}"`;

function lines(src: string): Line[] {
  const out: Line[] = [];
  let fence = false;
  src.replace(/\r\n?/g, '\n').split('\n').forEach((raw, line) => {
    const l = raw.trim();
    if (/^```/.test(l)) { fence = !fence; return; }
    if (!fence && l && !/^-{3,}$/.test(l) && !/^\|?\s*:?-{3,}/.test(l)) out.push({ text: raw.replace(/\s+$/, ''), line });
  });
  return out;
}

// ---------------------------------------------------------------- steps and decisions
const ORDERED = /^\s*(\d{1,3})[.)]\s+(.+)$/;
const CUE = /^(?:first(?:ly)?|to start|then|next|after that|afterwards|finally|lastly|step \d+)\b[,:]?\s*(.+)$/i;
const IF = /^(?:if|when|in case)\s+(.+?)(?:,\s*|\s+then\s+)(?:then\s+)?(.+?)(?:[;,.]?\s+(?:otherwise|else|if not)[,:]?\s+(.+?))?[.!]?$/i;

/** The longest run of numbered steps (1. 2. 3.), or of lines that start with First / Then / Next / Finally. */
function stepLines(ls: Line[]): string[] {
  let best: string[] = [], run: string[] = [], expect = 0;
  for (const l of ls) {
    const m = ORDERED.exec(l.text);
    const k = m ? Number(m[1]) : 0;
    if (m && (k === 1 || (run.length && k === expect))) {
      /* a 1. starts a new list */
      if (k === 1) { if (run.length > best.length) best = run; run = []; }
      run.push(m[2]); expect = k + 1; continue;
    }
    /* a point under a step (indented) does not end the run */
    if (run.length && /^\s{2,}[-*]\s/.test(l.text)) continue;
    if (run.length > best.length) best = run;
    run = []; expect = 0;
  }
  if (run.length > best.length) best = run;
  if (best.length >= 2) return best;
  const cued = ls.map(l => CUE.exec(clean(l.text.replace(/^\s*[-*]\s+/, '')))).filter((m): m is RegExpExecArray => !!m).map(m => m[0]);
  return cued.length >= 3 ? cued : [];
}

function stepsChart(steps: string[]): DocDiagram | null {
  const out = ['flowchart TD'];
  let n = 0, prev: string[] = [], decisions = 0;
  const id = () => `n${++n}`;
  /* each step joins on from the ends of the one before (a decision has two ends) */
  const join = (to: string) => { for (const p of prev) out.push(p.includes('|') ? `  ${p.replace('|', ` -->|`)}| ${to}` : `  ${p} --> ${to}`); };
  for (const s of steps.slice(0, MAX_BOXES)) {
    if (n >= MAX_BOXES) break;
    const m = IF.exec(clean(s));
    if (m) {
      decisions++;
      const q = id(), yes = id();
      out.push(`  ${q}{${label(m[1].replace(/^(?:if|when)\s+/i, ''))}}`, `  ${yes}[${label(m[2])}]`, `  ${q} -->|yes| ${yes}`);
      join(q);
      if (m[3]) { const no = id(); out.push(`  ${no}[${label(m[3])}]`, `  ${q} -->|no| ${no}`); prev = [yes, no]; }
      else prev = [yes, `${q}|no`];
      continue;
    }
    const s1 = id();
    out.push(`  ${s1}[${label(s)}]`);
    join(s1);
    prev = [s1];
  }
  return n >= 2 ? { kind: decisions ? 'decision' : 'steps', mermaid: out.join('\n'), boxes: n } : null;
}

// ---------------------------------------------------------------- timeline
const MONTHS = 'jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?';
const DATED = new RegExp(`^(?:in\\s+|on\\s+|by\\s+)?((?:\\d{4}-\\d{2}-\\d{2})|(?:\\d{1,2}\\s+(?:${MONTHS})\\.?\\s+\\d{4})|(?:(?:${MONTHS})\\.?\\s+(?:\\d{1,2},?\\s+)?\\d{4})|(?:1[5-9]\\d\\d|20\\d\\d))\\b[\\s,:–—-]*(.+)$`, 'i');

function when(s: string): number {
  const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (iso) return Number(iso[1]) * 10000 + Number(iso[2]) * 100 + Number(iso[3]);
  const y = Number(/(\d{4})/.exec(s)?.[1] ?? 0);
  const mi = MONTHS.split('|').findIndex(m => new RegExp(`^(?:${m})$`, 'i').test(/[a-z]+/i.exec(s)?.[0] ?? ''));
  const d = Number(/\b(\d{1,2})\b(?!\d)/.exec(s.replace(/\d{4}/, ''))?.[1] ?? 0);
  return y * 10000 + (mi >= 0 ? mi + 1 : 0) * 100 + d;
}

function timeline(ls: Line[]): DocDiagram | null {
  const hits = ls.map((l, i) => { const m = DATED.exec(clean(l.text.replace(/^\s*(?:[-*]|\d{1,3}[.)])\s+/, '').replace(/^#+\s*/, ''))); return m && m[2].length > 1 ? { at: when(m[1]), date: m[1], what: m[2], i } : null; })
    .filter((x): x is { at: number; date: string; what: string; i: number } => !!x);
  if (hits.length < 3) return null;
  /* in date order; things on the same date stay in the document's order */
  hits.sort((a, b) => a.at - b.at || a.i - b.i);
  const kept = hits.slice(0, MAX_BOXES), out = ['flowchart LR'];
  kept.forEach((h, k) => { out.push(`  n${k + 1}[${label(`${h.date}: ${h.what}`)}]`); if (k) out.push(`  n${k} --> n${k + 1}`); });
  return { kind: 'timeline', mermaid: out.join('\n'), boxes: kept.length };
}

// ---------------------------------------------------------------- links
const VERBS = ['sends (?:data |it )?to', 'sends', 'feeds(?: into)?', 'calls', 'connects to', 'talks to', 'depends on', 'relies on', 'uses', 'reads from', 'writes to', 'reports to', 'leads to', 'causes', 'triggers', 'flows (?:in)?to', 'passes (?:it )?to', 'is part of', 'belongs to', 'contains', 'owns', 'manages', 'replaces', 'goes to', 'moves to', 'becomes'];
const REL = new RegExp(`^(?:the\\s+)?(.{1,50}?)\\s+(${VERBS.join('|')})\\s+(?:the\\s+)?(.{1,50}?)[.!;]?$`, 'i');

function links(ls: Line[]): DocDiagram | null {
  const nodes = new Map<string, string>(), edges: string[] = [];
  const node = (name: string) => {
    const k = clean(name).toLowerCase();
    if (!nodes.has(k)) nodes.set(k, `n${nodes.size + 1}`);
    return nodes.get(k)!;
  };
  const shown = new Map<string, string>();
  for (const l of ls) {
    const s = clean(l.text.replace(/^\s*(?:[-*]|\d{1,3}[.)])\s+/, ''));
    if (s.startsWith('#') || /^\|/.test(s)) continue;
    /* a chain "A -> B -> C" is two links */
    const parts = s.split(/\s*(?:->|-->|→|=>)\s*/);
    if (parts.length >= 2 && parts.every(p => p && p.length <= 50)) {
      for (let k = 1; k < parts.length; k++) {
        const a = node(parts[k - 1]), b = node(parts[k]);
        shown.set(a, parts[k - 1]); shown.set(b, parts[k]); edges.push(`  ${a} --> ${b}`);
      }
      continue;
    }
    const m = REL.exec(s) ?? null;
    if (m && !/^(?:it|this|that|they|he|she|we|you|i)$/i.test(m[1]) && !/^(?:it|this|that|them|him|her|us|you|me)$/i.test(m[3])) {
      const a = node(m[1]), b = node(m[3]);
      shown.set(a, m[1]); shown.set(b, m[3]); edges.push(`  ${a} -->|${cut(m[2].toLowerCase()).replace(/\|/g, '/')}| ${b}`);
    }
    if (nodes.size >= MAX_BOXES) break;
  }
  if (edges.length < 2) return null;
  const out = ['flowchart LR', ...[...shown].map(([id, name]) => `  ${id}[${label(name)}]`), ...[...new Set(edges)]];
  return { kind: 'links', mermaid: out.join('\n'), boxes: shown.size };
}

// ---------------------------------------------------------------- outline
function outline(ls: Line[], title: string): DocDiagram | null {
  const out = ['flowchart LR'];
  let n = 0, top = '', sec = '', under = 0, secs = 0, points = 0;
  const add = (text: string, from: string, shape: 'box' | 'round' = 'box') => {
    const id = `n${++n}`;
    out.push(`  ${id}${shape === 'round' ? `([${label(text)}])` : `[${label(text)}]`}`);
    if (from) out.push(`  ${from} --> ${id}`);
    return id;
  };
  const head = ls.find(l => /^#\s/.test(l.text.trim()));
  top = add(head ? head.text.trim().replace(/^#\s+/, '') : title || 'Document', '', 'round');
  for (const l of ls) {
    if (n >= MAX_BOXES) break;
    const s = l.text.trim();
    if (/^#\s/.test(s)) continue;
    const h = /^#{2,6}\s+(.+)$/.exec(s);
    if (h) { sec = add(h[1], top); secs++; under = 0; continue; }
    const p = /^[-*]\s+(.+)$/.exec(s) ?? ORDERED.exec(s);
    /* the first few points of each heading; points inside points stay out, to keep it to one level */
    if (p && sec && !/^\s{2,}/.test(l.text) && under < 6) { add(p[2] ?? p[1], sec); under++; points++; }
  }
  return secs >= 2 || (secs >= 1 && points >= 2) ? { kind: 'outline', mermaid: out.join('\n'), boxes: n } : null;
}

/** Every kind of diagram the writing really holds, the best fit first. Empty when it holds none. */
export function diagramsOf(src: string, title = ''): DocDiagram[] {
  const ls = lines(src), found: DocDiagram[] = [];
  const st = stepLines(ls), s = st.length ? stepsChart(st) : null;
  if (s) found.push(s);
  for (const d of [timeline(ls), links(ls), outline(ls, title)]) if (d) found.push(d);
  return found;
}
