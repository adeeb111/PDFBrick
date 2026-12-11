/* A document's own structure drawn as a diagram, with no AI. It reads the writing Visual Notes reads (# title,
   ## headings, - points, 1. steps, plain lines) and finds what is really there:
     steps      a numbered list, or lines that start First / Then / Next / Finally (and the same words in Spanish,
                French, Bengali, Arabic and Chinese)
     decision   steps with "If X, Y; otherwise Z" in them: X becomes a yes / no diamond; an "Otherwise …" line right
                after an "If" step is its no branch
     timeline   three or more lines (or table rows) that start with a year, a date or a quarter, in date order
     links      lines that say "A sends to B", "A depends on B and C", "A -> B" and the like
     outline    the title, its headings (each under the heading above it) and the points under them
   Every box holds words taken from the document (cut only when very long), so each one can be found in it.
   Nothing is made up: writing with none of these gives nothing, and says what would help.
   The result is a Mermaid flowchart, which Draw already lays out as boxes and links to move and edit. */

export type DiagramKind = 'decision' | 'steps' | 'timeline' | 'links' | 'outline';
/** more: how many of the writing's items did not fit (0 when every one is drawn) */
export interface DocDiagram { kind: DiagramKind; mermaid: string; boxes: number; more: number }

/** the most boxes a diagram gets; more would not be readable on one page */
export const MAX_BOXES = 40;
const MAX_LABEL = 80;
/** a line is read this far at most: no box shows more, and the patterns stay quick on a line of any length */
const MAX_LINE = 600;
/** the writing is read this far at most (about a 600-page book) */
const MAX_TEXT = 2_000_000;

interface Line { text: string; indent: number; line: number }

/* digits of other scripts (Arabic, Persian, Devanagari, Bengali, Thai, full-width …) read as 0-9 in list numbers */
const ZEROS = [0x30, 0x660, 0x6f0, 0x966, 0x9e6, 0xa66, 0xae6, 0xb66, 0xbe6, 0xc66, 0xce6, 0xd66, 0xe50, 0xed0, 0xff10];
const digitsOf = (s: string) => Number([...s].map(ch => { const c = ch.codePointAt(0)!, z = ZEROS.find(z0 => c >= z0 && c <= z0 + 9); return z === undefined ? ch : String(c - z); }).join(''));

/** The words as they read: markdown marks, links and tick boxes taken off, spaces made single. */
export const clean = (s: string) => s
  .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
  .replace(/\[([^\]]+)\]\((?:[^()]|\([^()]*\))*\)/g, '$1')
  .replace(/^\s*\[[ xX✓✔]\]\s+/, '')
  .replace(/\*\*/g, '')
  .replace(/(==|~~)(\S(?:.*?\S)?)\1/g, '$2')
  .replace(/`([^`]*)`/g, '$1')
  .replace(/(^|[\s(])__(\S(?:.*?\S)?)__(?=[\s).,;:!?]|$)/g, '$1$2')
  .replace(/(^|[\s(])[*_](\S(?:[^*_]*?\S)?)[*_](?=[\s).,;:!?]|$)/g, '$1$2')
  .replace(/\s+/g, ' ').trim();
const cut = (s: string) => ([...s].length > MAX_LABEL ? `${[...s].slice(0, MAX_LABEL - 1).join('').trimEnd()}…` : s);
/* a label inside ["..."], word for word: every mark Mermaid would read as its own (a quote, brackets, a bar, # and &,
   a run of - or =) is written as its number (#91; is [), which Draw turns back into the mark */
const label = (s: string) => `"${cut(clean(s) || '…').replace(/[&"<>#\\[\]{}|~]|-(?=-)|(?<=-)-|=(?==)|(?<==)=|-(?=\.)|(?<=\.)-/g, c => `#${c.codePointAt(0)};`)}"`;

const HEAD = /^(#{1,6})\s+(.+?)(?:\s+#+)?$/;
const ORDERED = /^(\s*)(\p{Nd}{1,3})(?:[.)।]\s+|、\s*)(.+)$/u;
const BULLET = /^(\s*)[-*+•·▪◦‣]\s+(.+)$/;

function lines(src: string): Line[] {
  const out: Line[] = [];
  let fence = '', prevRow = -2;
  src.slice(0, MAX_TEXT).replace(/\r\n?/g, '\n').split('\n').forEach((row, line) => {
    /* a quoted block (> …) is read as its own lines; a tab counts as four spaces */
    const raw = (row.length > MAX_LINE * 4 ? row.slice(0, MAX_LINE * 4) : row).normalize('NFC').replace(/[\u200b\u200e\u200f\ufeff]/g, '').replace(/\t/g, '    ').replace(/^\s{0,3}(?:>\s?)+/, '').trimEnd();
    const l = raw.trim();
    /* a fence closes on a line of the same mark, at least as long, with nothing after it */
    const f = /^(`{3,}|~{3,})(.*)$/.exec(l);
    if (f && !fence) { fence = f[1]; return; }
    if (f && f[1][0] === fence[0] && f[1].length >= fence.length && !f[2].trim()) { fence = ''; return; }
    if (fence || !l) return;
    /* a line of === or --- right under a plain line makes it a heading (Markdown's other way to write one) */
    const last = out[out.length - 1];
    if (/^(=+|-+)$/.test(l) && last && prevRow === line - 1 && !/^(#|[-*+•]\s|\||\p{Nd})/u.test(last.text.trim())) {
      last.text = `${l[0] === '=' ? '#' : '##'} ${last.text.trim()}`; last.indent = 0; prevRow = line; return;
    }
    if (/^[-*_=]{3,}$/.test(l.replace(/\s/g, '')) || /^\|?\s*:?-{3,}:?\s*(?:\|\s*:?-{3,}:?\s*)*\|?$/.test(l)) return;
    out.push({ text: raw.slice(0, MAX_LINE), indent: raw.length - raw.trimStart().length, line });
    prevRow = line;
  });
  return out;
}
/** The line without its list mark (- , 1. , ১. ) */
const bare = (l: Line) => l.text.trim().replace(/^(?:[-*+•·▪◦‣]|\p{Nd}{1,3}[.)।])\s+/u, '').replace(/^\p{Nd}{1,3}、\s*/u, '');

// ---------------------------------------------------------------- steps and decisions
const CUE_LATIN = "first(?:ly)?|to (?:start|begin)|start by|then|next|after that|afterwards|finally|lastly|step \\d+|primero|luego|despu[eé]s|a continuaci[oó]n|finalmente|por [uú]ltimo|d['’]abord|premi[eè]rement|ensuite|puis|apr[eè]s|enfin|finalement";
const CUE_OTHER = 'প্রথমে|তারপরে|তারপর|এরপর|শেষে|অবশেষে|أولاً|أولًا|أولا|ثم|بعد ذلك|وأخيراً|وأخيرًا|أخيراً|أخيرًا|أخيرا';
const CUE_ZH = '首先|然后|接着|其次|最后';
const CUE = new RegExp(`^(?:(?:${CUE_LATIN})(?=[\\s,:;]|$)|(?:${CUE_OTHER})(?=[\\s,:،，、]|$)|(?:${CUE_ZH}))[\\s,:،，、]*(.+)$`, 'iu');
/* "If X, Y; otherwise Z" in each language the app speaks; X is the question, Y the yes, Z the no */
const IFS = [
  /^(?:if|when|in case)\s+(.+?)(?:,\s*|\s+then\s+)(?:then\s+)?(.+?)(?:[;,.]?\s+(?:otherwise|else|if not)[,:]?\s+(.+?))?[.!]?$/i,
  /^si\s+(.+?),\s*(.+?)(?:[;,.]?\s+(?:si no|de lo contrario|en caso contrario|sinon)[,:]?\s+(.+?))?[.!]?$/i,
  /^(?:si\s+|s['’]|quand\s+|lorsqu(?:e\s+|['’]))(.+?),\s*(.+?)(?:[;,.]?\s+(?:sinon|si no|de lo contrario|en caso contrario)[,:]?\s+(.+?))?[.!]?$/i,
  /^যদি\s+(.+?)[,،]\s*(?:তাহলে\s+|তবে\s+)?(.+?)(?:[;।,]?\s*(?:নাহলে|না হলে|অন্যথায়)[,:]?\s*(.+?))?[।.!]?$/u,
  /^(?:إذا|اذا|إن|لو)\s+(.+?)[,،]\s*(.+?)(?:[;؛,،.]?\s*(?:وإلا|وإلّا|والا|غير ذلك)[,،:]?\s*(.+?))?[.!]?$/u,
  /^(?:如果|若|假如)\s*(.+?)[，,]\s*(?:就|则|那么)?\s*(.+?)(?:[；;，,。]?\s*(?:否则|不然)[，,:]?\s*(.+?))?[。.!！]?$/u,
];
const ifOf = (s: string) => { const c = clean(s).slice(0, 300); for (const re of IFS) { const m = re.exec(c); if (m && clean(m[1]) && clean(m[2]) && !/^(?:no|not|non)$/i.test(clean(m[1]))) return m; } return null; };
const OTHERWISE = /^(?:(?:otherwise|else|if not|si no|de lo contrario|en caso contrario|sinon)(?=[\s,:]|$)|নাহলে|না হলে|অন্যথায়|وإلا|وإلّا|والا|غير ذلك|否则|不然)[\s,:،，]*(.+)$/iu;

/** The longest run of numbered steps (1. 2. 3.), or of lines that start with First / Then / Next / Finally. A numbered
 *  list inside a step (indented) and a short note between two steps do not end the run; a heading does. */
function stepLines(ls: Line[]): string[] {
  let best: string[] = [], run: string[] = [], expect = 0, base = 0, gap = 0, start = 0, lazy = false;
  const end = () => { if (run.length > best.length) best = run; run = []; expect = 0; gap = 0; lazy = false; };
  for (const l of ls) {
    const m = ORDERED.exec(l.text);
    if (m) {
      const k = digitsOf(m[2]);
      if (run.length && l.indent > base + 1) continue;
      if (run.length && k === expect && !lazy) { run.push(m[3]); expect = k + 1; gap = 0; continue; }
      /* "1. 1. 1." (Markdown numbers the list itself): the same number again goes on with the run */
      if (run.length && k === start && (lazy || run.length === 1)) { run.push(m[3]); lazy = true; gap = 0; continue; }
      end();
      run = [m[3]]; expect = k + 1; start = k; base = l.indent; continue;
    }
    if (!run.length) continue;
    if (HEAD.test(l.text.trim())) { end(); continue; }
    /* a point under a step (indented), or a note of a line or two between steps, leaves the run open */
    if (l.indent > base + 1 && BULLET.test(l.text)) continue;
    if (++gap > 2) end();
  }
  end();
  if (best.length >= 2) return best;
  const cued = ls.map(l => bare(l)).filter(s => CUE.test(clean(s)));
  return cued.length >= 3 ? cued : [];
}

function stepsChart(steps: string[]): DocDiagram | null {
  const out = ['flowchart TD'];
  let n = 0, prev: string[] = [], decisions = 0, used = 0;
  const id = () => `n${++n}`;
  /* each step joins on from the ends of the one before (a decision has two ends; "q|no" is a no not yet drawn) */
  const join = (to: string) => { for (const p of prev) out.push(p.includes('|') ? `  ${p.replace('|', ' -->|')}| ${to}` : `  ${p} --> ${to}`); };
  for (const s of steps) {
    const other = OTHERWISE.exec(clean(s)), open = prev.find(p => p.endsWith('|no'));
    /* "Otherwise, wait" right after an If with no otherwise of its own is that If's no */
    if (other && open && !ifOf(s)) {
      if (n + 1 > MAX_BOXES) break;
      const no = id();
      out.push(`  ${no}[${label(s)}]`, `  ${open.replace('|no', '')} -->|no| ${no}`);
      prev = prev.map(p => (p === open ? no : p));
      used++; continue;
    }
    const m = ifOf(s);
    if (m) {
      if (n + (m[3] ? 3 : 2) > MAX_BOXES) break;
      decisions++;
      const q = id(), yes = id();
      out.push(`  ${q}{${label(m[1])}}`, `  ${yes}[${label(m[2])}]`, `  ${q} -->|yes| ${yes}`);
      join(q);
      if (m[3]) { const no = id(); out.push(`  ${no}[${label(m[3])}]`, `  ${q} -->|no| ${no}`); prev = [yes, no]; }
      else prev = [yes, `${q}|no`];
      used++; continue;
    }
    if (n + 1 > MAX_BOXES) break;
    const s1 = id();
    out.push(`  ${s1}[${label(s)}]`);
    join(s1);
    prev = [s1];
    used++;
  }
  return n >= 2 ? { kind: decisions ? 'decision' : 'steps', mermaid: out.join('\n'), boxes: n, more: steps.length - used } : null;
}

// ---------------------------------------------------------------- timeline
const MONTHS = 'jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?';
const ORD = '(?:st|nd|rd|th)?';
const DATE = [
  '\\d{4}[-/.]\\d{1,2}[-/.]\\d{1,2}',
  `\\d{1,2}${ORD}\\s+(?:${MONTHS})\\.?,?\\s+\\d{4}`,
  `(?:${MONTHS})\\.?\\s+\\d{1,2}${ORD},?\\s+\\d{4}`,
  `(?:${MONTHS})\\.?[\\s-]+\\d{4}`,
  'Q[1-4][\\s-]+\\d{4}', 'H[12][\\s-]+\\d{4}', '\\d{4}[\\s-]+Q[1-4]', '\\d{4}[\\s-]+H[12]',
  '\\d{4}-\\d{2}(?![\\d-])',
  '(?:1[5-9]|20)\\d\\d',
].map(d => `(?:${d})`).join('|');
const DATED = new RegExp(`^(?:(in|on|by|since|from|around|circa|c\\.)\\s+)?(${DATE})(?:\\s*(?:[-–—]|to|until|till)\\s*(${DATE}|present|now|today|ongoing))?\\b([\\s,:–—-]*)(.+)$`, 'i');
const MONTH_RE = MONTHS.split('|').map(m => new RegExp(`^(?:${m})$`, 'i'));

function when(s: string): number {
  const y = Number(/\d{4}/.exec(s)?.[0] ?? 0);
  let m = 0, d = 0;
  const num = /(\d{4})[-/.](\d{1,2})(?:[-/.](\d{1,2}))?/.exec(s);
  if (num) { m = Number(num[2]); d = Number(num[3] ?? 0); }
  else {
    const q = /\b([QH])([1-4])\b/i.exec(s);
    if (q) m = q[1].toUpperCase() === 'Q' ? (Number(q[2]) - 1) * 3 + 1 : (Number(q[2]) - 1) * 6 + 1;
    const word = (s.match(/[a-z]+/gi) ?? []).find(w => MONTH_RE.some(r => r.test(w)));
    if (word) m = MONTH_RE.findIndex(r => r.test(word)) + 1;
    d = Number(/\b(\d{1,2})(?:st|nd|rd|th)?\b/i.exec(s.replace(/\d{4}/g, ''))?.[1] ?? 0);
  }
  return y * 10000 + Math.min(12, m) * 100 + Math.min(31, d);
}

function timeline(ls: Line[]): DocDiagram | null {
  const seen = new Set<string>();
  const hits: { at: number; date: string; what: string; i: number }[] = [];
  ls.forEach((l, i) => {
    let s = bare(l).replace(/^#+\s*/, '');
    /* a table row (| 2019 | Moved to Ottawa |) reads as "2019: Moved to Ottawa" */
    if (s.startsWith('|')) { const cells = s.split('|').map(c => c.trim()).filter(Boolean); if (cells.length < 2) return; s = `${cells[0]}: ${cells.slice(1).join(', ')}`; }
    const m = DATED.exec(clean(s));
    if (!m) return;
    const [, pre, date, upto, sep, rest] = m, what = rest.trim();
    if ([...what].length < 2) return;
    /* a bare number like 1500 is a year only when it is written as one: "In 1500", "1500:", "1500 – …", or a
       capital after it ("2019 Moved to Ottawa"); "1500 people came" is not a date */
    if (/^\d{4}$/.test(date) && !pre && !upto && !/[,:–—-]/.test(sep) && !/^[^\p{Ll}]/u.test(what)) return;
    const shown = upto ? `${date}–${upto}` : date, key = `${shown}\u0000${what}`;
    if (seen.has(key)) return;
    seen.add(key);
    hits.push({ at: when(date), date: shown, what, i });
  });
  if (hits.length < 3) return null;
  /* in date order; things on the same date stay in the document's order */
  hits.sort((a, b) => a.at - b.at || a.i - b.i);
  /* a long timeline runs down the page rather than off its side */
  const kept = hits.slice(0, MAX_BOXES), out = [kept.length > 8 ? 'flowchart TD' : 'flowchart LR'];
  kept.forEach((h, k) => { out.push(`  n${k + 1}[${label(`${h.date}: ${h.what}`)}]`); if (k) out.push(`  n${k} --> n${k + 1}`); });
  return { kind: 'timeline', mermaid: out.join('\n'), boxes: kept.length, more: hits.length - kept.length };
}

// ---------------------------------------------------------------- links
const VERBS = ['sends (?:data |it )?to', 'sends', 'feeds(?: into)?', 'calls', 'connects to', 'talks to', 'depends on', 'relies on', 'uses', 'reads from', 'writes to', 'reports to', 'leads to', 'causes', 'triggers', 'flows (?:in)?to', 'passes (?:it )?to', 'is part of', 'belongs to', 'contains', 'owns', 'manages', 'replaces', 'goes to', 'moves to', 'becomes'];
const REL = new RegExp(`^(?:the\\s+)?(.{1,50}?)\\s+(${VERBS.join('|')})\\s+(?:the\\s+)?(.{1,120}?)[.!;]?$`, 'i');
const PRONOUN_A = /^(?:it|this|that|they|he|she|we|you|i|which|who)$/i, PRONOUN_B = /^(?:it|this|that|them|him|her|us|you|me)$/i;
const ARROW = /\s*(?:-->|->|=>|→|⟶|➜|➔|⇒)\s*/;
const words = (s: string) => s.split(/\s+/).filter(Boolean).length;

function links(ls: Line[]): DocDiagram | null {
  const ids = new Map<string, string>(), shown = new Map<string, string>(), edges = new Set<string>();
  let more = 0;
  /* one box per name, whatever its capitals; it shows the name as first written */
  const node = (name: string): string | null => {
    const k = clean(name).toLowerCase();
    if (!ids.has(k)) { if (ids.size >= MAX_BOXES) return null; ids.set(k, `n${ids.size + 1}`); shown.set(ids.get(k)!, clean(name)); }
    return ids.get(k)!;
  };
  const named = (s: string) => /[\p{L}\p{N}]/u.test(s);
  const link = (a: string, b: string, how = '') => {
    if (!named(a) || !named(b)) return;
    /* both boxes or neither: a link cut at the limit leaves no box on its own */
    const ka = clean(a).toLowerCase(), kb = clean(b).toLowerCase();
    const fresh = new Set([ka, kb].filter(k => !ids.has(k))).size;
    if (ids.size + fresh > MAX_BOXES) { more++; return; }
    const x = node(a), y = node(b);
    if (!x || !y) { more++; return; }
    edges.add(how ? `  ${x} -->|${cut(how.toLowerCase())}| ${y}` : `  ${x} --> ${y}`);
  };
  for (const l of ls) {
    const s = clean(bare(l));
    if (HEAD.test(s) || s.startsWith('|')) continue;
    /* a chain "A -> B -> C" is two links; each name a few words, so a sentence with an arrow in it is not read */
    const parts = s.split(ARROW);
    if (parts.length >= 2) {
      if (parts.every(p => p && p.length <= 50 && words(p) <= 8)) for (let k = 1; k < parts.length; k++) link(parts[k - 1], parts[k]);
      continue;
    }
    const m = REL.exec(s);
    if (!m || PRONOUN_A.test(m[1])) continue;
    /* "A sends to B and C" (or "B, C and D") is a link to each */
    const to = m[3].split(/\s*,\s*(?:and\s+)?|\s+and\s+/).map(x => x.replace(/^the\s+/i, ''));
    const each = to.length > 1 && to.every(x => x && words(x) <= 4) ? to : [m[3]];
    for (const b of each) if (b.length <= 50 && !PRONOUN_B.test(b)) link(m[1], b, m[2]);
  }
  if (edges.size < 2) return null;
  const out = ['flowchart LR', ...[...shown].map(([id, name]) => `  ${id}[${label(name)}]`), ...edges];
  return { kind: 'links', mermaid: out.join('\n'), boxes: shown.size, more };
}

// ---------------------------------------------------------------- outline
/** the most points drawn under one heading or point; the rest are counted as left out */
const PER_PARENT = 6;
/** outlines that are only a bulleted list, with no headings: offered after the other kinds */
const plainLists = new WeakSet<DocDiagram>();

function outline(ls: Line[], title: string): DocDiagram | null {
  const out = ['flowchart LR'];
  let n = 0, more = 0, secs = 0, points = 0, bullets = 0;
  const kids = new Map<string, number>();
  const add = (text: string, from: string, cap = true): string | null => {
    if (n >= MAX_BOXES || (cap && from && (kids.get(from) ?? 0) >= PER_PARENT)) { more++; return null; }
    const id = `n${++n}`;
    out.push(`  ${id}${from ? `[${label(text)}]` : `([${label(text)}])`}`);
    if (from) { out.push(`  ${from} --> ${id}`); kids.set(from, (kids.get(from) ?? 0) + 1); }
    return id;
  };
  const heads = ls.map(l => HEAD.exec(l.text.trim())).filter((h): h is RegExpExecArray => !!h);
  /* one # heading, at the top, is the title; with none, or several, the document's name is, and each # a section */
  const titled = heads.length > 0 && heads[0][1].length === 1 && heads.filter(h => h[1].length === 1).length === 1;
  const root = add(titled ? heads[0][2] : title || 'Document', '')!;
  const levels = heads.slice(titled ? 1 : 0).map(h => h[1].length), top = levels.length ? Math.min(...levels) : 1;
  /* the headings in a stack: each heading goes under the nearest heading above it that is a level higher */
  const stack: { depth: number; id: string }[] = [];
  let pts: { indent: number; id: string }[] = [], under: string | null = root, skipTitle = titled;
  for (const l of ls) {
    const h = HEAD.exec(l.text.trim());
    if (h) {
      if (skipTitle && h[1].length === 1) { skipTitle = false; continue; }
      const depth = h[1].length - top + 1;
      while (stack.length && stack[stack.length - 1].depth >= depth) stack.pop();
      /* sections are never cut for being many under one parent: they are what the outline is */
      const id = add(h[2], stack.length ? stack[stack.length - 1].id : root, false);
      secs++;
      pts = [];
      under = id;
      if (id) stack.push({ depth, id });
      continue;
    }
    const b = BULLET.exec(l.text), o = b ? null : ORDERED.exec(l.text);
    const text = b ? b[2] : o ? o[3] : '';
    /* numbered lines count as points under a heading; on their own they are steps, not an outline */
    if (!text || (o && !secs)) continue;
    /* a point indented under another hangs from it (two levels of points at most) */
    while (pts.length && pts[pts.length - 1].indent >= l.indent) pts.pop();
    const parent = pts.length ? pts[pts.length - 1].id : under;
    if (!parent || pts.length >= 2) { more++; continue; }
    const id = add(text, parent);
    if (!id) continue;
    pts.push({ indent: l.indent, id });
    points++;
    if (b) bullets++;
  }
  if (!(secs >= 2 || (secs >= 1 && points >= 2) || (!secs && bullets >= 3))) return null;
  const d: DocDiagram = { kind: 'outline', mermaid: out.join('\n'), boxes: n, more };
  if (!secs) plainLists.add(d);
  return d;
}

/* the best fit first: how much is drawn counts most, then how much a kind says (a decision more than a list) */
const WEIGHT: Record<DiagramKind, number> = { decision: 1.3, steps: 1.2, timeline: 1.2, links: 1.1, outline: 1 };
const score = (d: DocDiagram) => d.boxes * WEIGHT[d.kind] * (plainLists.has(d) ? 0.7 : 1);

/** Every kind of diagram the writing really holds, the best fit first. Empty when it holds none. */
export function diagramsOf(src: string, title = ''): DocDiagram[] {
  const ls = lines(String(src ?? '')), found: DocDiagram[] = [];
  const st = stepLines(ls), s = st.length ? stepsChart(st) : null;
  if (s) found.push(s);
  for (const d of [timeline(ls), links(ls), outline(ls, clean(String(title ?? '')))]) if (d) found.push(d);
  return found.map((d, i) => ({ d, i })).sort((a, b) => score(b.d) - score(a.d) || a.i - b.i).map(x => x.d);
}
