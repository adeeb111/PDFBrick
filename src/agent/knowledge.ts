// What Ask knows from everything on this computer, learned while the app is open and connected across files: the rows
// of your spreadsheets as facts ("Sam Lee · Phone · 613-555-0101"), what words mean where a file says so ("Quietus
// means..."), who is whose ("Polonius, father of Ophelia"), the names that come up across your files and which go
// together, and, from your books, lines worth keeping, by theme. No model: patterns a document plainly states, counted
// and linked. Every answer points to the file and the place it came from. Nothing leaves this computer.
import type { Doc } from './find';
import { kvGet, kvSet, kvDel } from './askdb';

export interface Src { path: string; name: string; where: string }
export interface Fact3 extends Src { s: string; p: string; o: string }
export interface Def extends Src { term: string; text: string }
export interface Quote extends Src { text: string; tags: string[] }
export interface Know {
  at: number;
  facts: Fact3[];
  defs: Record<string, Def>;
  /** names that recur (people, places, companies, characters): how often, in which files */
  names: Record<string, { n: number; files: string[] }>;
  /** names that go together, strongest first */
  near: Record<string, string[]>;
  quotes: Quote[];
  /** the files read as books (long prose), kept apart from your paperwork */
  books: string[];
}

const key = (s: string) => s.toLowerCase().replace(/[’']/g, "'").replace(/[^\p{L}\p{N}' ]+/gu, ' ').replace(/\s+/g, ' ').trim();
const STOP = new Set('the a an this that these those it its he she they we you i there here what which who when where why how all some any each every no not and or but if then so as at by for from in into of on to with is was are were be been being has have had do does did will would can could should may might must our your their his her my me us them him one two three new first last next other such than very also just only more most much many'.split(' '));

/* ---- spreadsheets: a header row, a column that names each row, and every other cell a fact about it */
function sheetFacts(d: Doc): Fact3[] {
  const grids = new Map<string, Map<number, Map<number, string>>>();
  for (const u of d.units) {
    const m = /^(.+) · ([A-Z]{1,3})(\d+)$/.exec(u.where);
    if (!m) continue;
    const col = [...m[2]].reduce((a, c) => a * 26 + c.charCodeAt(0) - 64, 0), row = +m[3];
    const g = grids.get(m[1]) ?? new Map(); grids.set(m[1], g);
    (g.get(row) ?? g.set(row, new Map()).get(row)!).set(col, u.text.trim());
  }
  const out: Fact3[] = [];
  for (const [sheet, g] of grids) {
    /* (a blank row starts another table, with a heading row of its own) */
    const rows = [...g.entries()].sort((a, b) => a[0] - b[0]).map(([r, cells]) => ({ r, cells }));
    let start = 0;
    for (let i = 1; i <= rows.length; i++) if (i === rows.length || rows[i].r - rows[i - 1].r > 1) { out.push(...gridFacts(d, sheet, rows.slice(start, i))); start = i; }
  }
  return out;
}
function csvFacts(d: Doc): Fact3[] {
  if (!/\.(csv|tsv)$/i.test(d.name)) return [];
  const units = d.units.map(u => ({ where: u.where, text: u.text })).slice(0, 5001);
  const sep = [',', ';', '\t', '|'].map(c => ({ c, n: units.slice(0, 5).filter(l => l.text.split(c).length >= 2).length })).sort((a, b) => b.n - a.n)[0].c;
  const lines = csvRecords(units, sep);
  const rows = lines.map((l, i) => ({ r: i + 1, cells: new Map(csvCells(l.text, sep).map((x, j) => [j + 1, x.trim()] as [number, string])) }));
  return gridFacts(d, 'Rows', rows, (r: number) => lines[r - 1]?.where ?? `Line ${r}`);
}
/** The file's lines put back into records: a quoted cell that runs over several lines is one record, at the place of
 *  its first line (a quote never closed stops joining after 50 lines). */
export function csvRecords(lines: { where: string; text: string }[], sep: string): { where: string; text: string }[] {
  const out: { where: string; text: string }[] = [];
  let open: { where: string; text: string; n: number } | null = null;
  for (const l of lines) {
    if (open) { open.text += `\n${l.text}`; open.n++; }
    else open = { where: l.where, text: l.text, n: 1 };
    if (!csvSplit(open.text, sep).open || open.n >= 50) { out.push({ where: open.where, text: open.text }); open = null; }
  }
  if (open) out.push({ where: open.where, text: open.text });
  return out;
}
/** One CSV line's cells: a quoted cell keeps its separators and line's quotes ("Acme, Inc." is one cell; "" is "). */
export function csvCells(line: string, sep: string): string[] {
  return csvSplit(line, sep).cells;
}
function csvSplit(line: string, sep: string): { cells: string[]; open: boolean } {
  const out: string[] = [];
  let cell = '', quoted = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (quoted) { if (c === '"' && line[i + 1] === '"') { cell += '"'; i++; } else if (c === '"') quoted = false; else cell += c; }
    else if (c === '"' && !cell.trim()) quoted = true;
    else if (c === sep) { out.push(cell); cell = ''; }
    else cell += c;
  }
  out.push(cell);
  return { cells: out, open: quoted };
}
function gridFacts(d: Doc, sheet: string, rows: { r: number; cells: Map<number, string> }[], whereOf?: (r: number) => string): Fact3[] {
  const isText = (v: string) => /\p{L}/u.test(v) && !/^[\d\s.,$€£%:/-]+$/.test(v);
  const head = rows.find(x => [...x.cells.values()].filter(isText).length >= 2);
  if (!head) return [];
  const body = rows.filter(x => x.r > head.r).slice(0, 5000);
  if (body.length < 1) return [];
  /* the column that names each row: mostly words, mostly different from row to row, the leftmost that fits */
  const cols = [...head.cells.keys()].sort((a, b) => a - b);
  const keyCol = cols.find(c => { const vs = body.map(x => x.cells.get(c) ?? '').filter(Boolean); return vs.length >= body.length * 0.6 && vs.filter(isText).length >= vs.length * 0.8 && new Set(vs).size >= vs.length * 0.7; });
  if (keyCol === undefined) return [];
  const out: Fact3[] = [];
  for (const x of body) {
    const s = x.cells.get(keyCol);
    if (!s) continue;
    for (const c of cols) {
      const p = head.cells.get(c), o = x.cells.get(c);
      if (c === keyCol || !p || !o) continue;
      out.push({ s, p, o, path: d.path, name: d.name, where: whereOf ? whereOf(x.r) : `${sheet} · row ${x.r}` });
    }
  }
  return out;
}

/* ---- prose: what a word means, who is whose, where someone was born or something is */
const REL = 'father|mother|son|daughter|wife|husband|brother|sister|uncle|aunt|cousin|nephew|niece|friend|servant|king|queen|prince|princess|duke|lord|lady|ceo|founder|owner|president|manager|director|head|leader|capital|author|creator|inventor|wife|widow|lover|enemy|teacher|student';
const DEF1 = /(?:^|[.!?]\s+)([A-Z][\p{L}'-]+(?:\s+[\p{L}'-]+){0,3})\s+(?:means|refers to|is defined as|stands for|is short for)\s+(.{6,220}?)(?:[.;](?:\s|$)|$)/u;
const DEF2 = /^\s*([A-Za-z][\p{L}'-]+(?:\s+[\p{L}'-]+){0,3})\s*(?::|—|–|\s-\s)\s+([^:]{12,220})$/u;
const DEF3 = /(?:^|[.!?]\s+)([A-Z][\p{L}'-]+(?:\s+[A-Z][\p{L}'-]+){0,3})\s+(?:is|was)\s+(an?\s+(?!few\b|lot\b|bit\b)[^.;]{4,160}?)(?:[.;](?:\s|$)|$)/u;
const REL1 = new RegExp(`\\b([A-Z][\\p{L}'-]+(?:\\s+[A-Z][\\p{L}'-]+)?),\\s+(?:the\\s+|a\\s+|an\\s+)?(${REL})\\s+(?:of|to)\\s+([A-Z][\\p{L}'-]+(?:\\s+[A-Z][\\p{L}'-]+)?)`, 'giu');
const REL2 = new RegExp(`\\b([A-Z][\\p{L}'-]+(?:\\s+[A-Z][\\p{L}'-]+)?)\\s+(?:is|was)\\s+(?:the\\s+)?(${REL})\\s+of\\s+([A-Z][\\p{L}'-]+(?:\\s+[A-Z][\\p{L}'-]+)?)`, 'giu');
const REL3 = new RegExp(`\\b([A-Z][\\p{L}'-]+(?:\\s+[A-Z][\\p{L}'-]+)?)'s\\s+(${REL}),?\\s+([A-Z][\\p{L}'-]+(?:\\s+[A-Z][\\p{L}'-]+)?)`, 'gu');
const REL4 = new RegExp(`\\b([A-Z][\\p{L}'-]+(?:\\s+[A-Z][\\p{L}'-]+)?)\\s+(?:is|was)\\s+([A-Z][\\p{L}'-]+(?:\\s+[A-Z][\\p{L}'-]+)?)'s\\s+(${REL})\\b`, 'gu');
const PLACE = /\b([A-Z][\p{L}'-]+(?:\s+[A-Z][\p{L}'-]+)?)\s+(?:was born|lives|lived|is located|is based|was founded|grew up)\s+in\s+([A-Z][\p{L}'-]+(?:,?\s+[A-Z][\p{L}'-]+)?)/gu;
const PRONOUN = /^(this|that|it|he|she|they|there|here|which|who|what|these|those|we|you|i|one|each|all|some|our|your|his|her|their|total|note|page|date)$/i;

function proseFacts(d: Doc, text: string, where: string, defs: Def[], facts: Fact3[]) {
  const src = { path: d.path, name: d.name, where };
  for (const re of [DEF1, DEF2, DEF3]) {
    const m = re.exec(text);
    if (!m) continue;
    const term = m[1].trim(), body = m[2].trim();
    if (PRONOUN.test(term.split(/\s+/)[0]) || body.split(/\s+/).length < 3 || /\d{3,}/.test(body) || term.split(/\s+/).length > 4) continue;
    defs.push({ term, text: re === DEF3 ? `${term} is ${body}` : body, ...src });
    break;
  }
  for (const m of text.matchAll(REL1)) facts.push({ s: m[1], p: m[2].toLowerCase(), o: m[3], ...src });
  for (const m of text.matchAll(REL2)) facts.push({ s: m[1], p: m[2].toLowerCase(), o: m[3], ...src });
  for (const m of text.matchAll(REL3)) facts.push({ s: m[3], p: m[2].toLowerCase(), o: m[1], ...src });
  for (const m of text.matchAll(REL4)) facts.push({ s: m[1], p: m[3].toLowerCase(), o: m[2], ...src });
  for (const m of text.matchAll(PLACE)) facts.push({ s: m[1], p: /born/.test(m[0]) ? 'born in' : /lives|lived|grew/.test(m[0]) ? 'lives in' : /founded/.test(m[0]) ? 'founded in' : 'located in', o: m[2], ...src });
}

/* ---- names that recur, and which go together */
const NAME = /\b([A-Z][\p{Ll}'-]+(?:\s+(?:of\s+|de\s+|van\s+)?[A-Z][\p{Ll}'-]+){0,3})\b/gu;

/* ---- books: long prose, and the lines in them worth keeping */
const THEMES: Record<string, RegExp> = {
  love: /\b(love|loved|loves|lover|heart|beloved)\b/i, time: /\b(time|hours?|years?|days?|morrow|yesterday|age)\b/i, death: /\b(death|die|dies|dead|grave|mortal)\b/i,
  hope: /\b(hope|hopes|hoped|dream|dreams)\b/i, fear: /\b(fear|afraid|dread|terror)\b/i, grief: /\b(grief|sorrow|tears|weep|mourn)\b/i, joy: /\b(joy|glad|merry|delight|happiness|happy)\b/i,
  friendship: /\b(friend|friends|friendship)\b/i, courage: /\b(courage|brave|bold|valiant)\b/i, change: /\b(change|changes|new|begin|beginning|end)\b/i,
  truth: /\b(truth|true|honest|lie|lies|false)\b/i, power: /\b(power|king|crown|rule|throne)\b/i, work: /\b(work|labour|labor|toil)\b/i, home: /\b(home|house|homeland)\b/i,
};
const isBook = (d: Doc) => { const text = d.units.slice(0, 400).map(u => u.text).join(' '); const len = d.units.reduce((a, u) => a + u.text.length, 0); return len >= 60_000 && (text.match(/\d/g)?.length ?? 0) / Math.max(1, text.length) < 0.02 && !/\.(csv|tsv|xlsx|xlsm)$/i.test(d.name); };

/** Everything learned from these files. `pause` yields to the app between files (the reading stays gentle). */
export async function learnKnowledge(docs: Doc[], pause: () => Promise<unknown> = async () => undefined, now = Date.now()): Promise<Know> {
  const facts: Fact3[] = [], defs: Def[] = [], quotes: Quote[] = [], books: string[] = [];
  const count = new Map<string, { name: string; n: number; files: Set<string> }>(), pairs = new Map<string, number>();
  /* (it gives the app back its turn by the amount read, not by the file: one book can be thousands of passages) */
  let work = 0;
  for (const d of docs) {
    if (!d.path || /^(pack|pin|open):/.test(d.path)) continue;
    if (++work >= 1500) { work = 0; await pause(); }
    facts.push(...sheetFacts(d), ...csvFacts(d));
    const book = isBook(d);
    if (book) books.push(d.path);
    let kept = 0;
    for (const u of d.units.slice(0, book ? 4000 : 600)) {
      if (++work >= 1500) { work = 0; await pause(); }
      const text = u.text.slice(0, 1200);
      if (!/\p{L}{3}/u.test(text) || /^(.+) · [A-Z]{1,3}\d+$/.test(u.where)) continue;
      proseFacts(d, text, u.where, defs, facts);
      const seen = new Set<string>();
      for (const m of text.matchAll(NAME)) {
        const n = m[1].trim(), k = key(n);
        /* (one capitalised word opening a sentence is just a sentence's first word; two are a name) */
        if (!n.includes(' ') && (m.index === 0 || /[.!?]\s+$/.test(text.slice(0, m.index)))) continue;
        if (k.length < 3 || STOP.has(k) || PRONOUN.test(k)) continue;
        const c = count.get(k) ?? { name: n, n: 0, files: new Set<string>() }; c.n++; c.files.add(d.path); count.set(k, c); seen.add(k);
      }
      const ks = [...seen].slice(0, 12);
      for (let a = 0; a < ks.length; a++) for (let b = a + 1; b < ks.length; b++) { const p = ks[a] < ks[b] ? `${ks[a]}|${ks[b]}` : `${ks[b]}|${ks[a]}`; pairs.set(p, (pairs.get(p) ?? 0) + 1); }
      /* a book's lines worth keeping: whole, short, and about something people feel */
      if (book && kept < 40) for (const s of text.split(/(?<=[.!?])\s+/)) {
        const w = s.split(/\s+/).length, tags = Object.entries(THEMES).filter(([, r]) => r.test(s)).map(([t]) => t);
        if (w >= 6 && w <= 26 && tags.length && /^[\p{Lu}"“']/u.test(s) && /[.!?]["”']?$/.test(s) && !/\d/.test(s)) { quotes.push({ text: s, tags, path: d.path, name: d.name, where: u.where }); if (++kept >= 40) break; }
      }
    }
  }
  /* a name counts when it comes up at least 3 times */
  const names: Know['names'] = {};
  for (const [k, c] of [...count.entries()].filter(([, c]) => c.n >= 3).sort((a, b) => b[1].n - a[1].n).slice(0, 8000)) names[k] = { n: c.n, files: [...c.files].slice(0, 40) };
  const total = [...count.values()].reduce((a, c) => a + c.n, 0) || 1, near: Know['near'] = {};
  const scored: [string, string, number][] = [];
  for (const [p, n] of pairs) { if (n < 2) continue; const [a, b] = p.split('|'); if (!names[a] || !names[b]) continue; scored.push([a, b, Math.log((n * total) / (names[a].n * names[b].n))]); }
  for (const [a, b, s] of scored.sort((x, y) => y[2] - x[2])) { if (s <= 0) continue; (near[a] ??= []).length < 8 && near[a].push(b); (near[b] ??= []).length < 8 && near[b].push(a); }
  const defMap: Know['defs'] = {};
  for (const d of defs) { const k = key(d.term); if (!defMap[k]) defMap[k] = d; }
  /* (a PC with little memory keeps less of it: navigator.deviceMemory is in GB, where the browser gives it) */
  const small = (typeof navigator !== 'undefined' ? (navigator as { deviceMemory?: number }).deviceMemory ?? 8 : 8) <= 4;
  return { at: now, facts: facts.slice(0, small ? 15_000 : 40_000), defs: defMap, names, near, quotes: quotes.slice(0, small ? 1500 : 4000), books };
}

// ---- kept between sessions

const KEY = 'pdfbrick.ask.know';
let kept: Know | null | undefined;
/* (kept in IndexedDB, askdb.ts; in memory once read) */
export function saveKnow(k: Know) { kept = k; void kvSet(KEY, k, 500_000); }
/** Reads what was learned into memory (once a session; Ask calls it before answering). */
export async function loadKnow(): Promise<Know | null> { if (kept === undefined) kept = await kvGet<Know>(KEY); return kept; }
export function know(): Know | null { return kept ?? null; }
export function forgetKnow() { kept = null; void kvDel(KEY); }
/** What was learned, without what came from the files `isIt` picks. */
export function withoutFiles(k: Know, isIt: (path: string) => boolean): Know {
  const names: Know['names'] = {};
  for (const [n, v] of Object.entries(k.names)) { const files = v.files.filter(f => !isIt(f)); if (files.length) names[n] = { ...v, files }; }
  return { ...k, facts: k.facts.filter(f => !isIt(f.path)), quotes: k.quotes.filter(q => !isIt(q.path)), defs: Object.fromEntries(Object.entries(k.defs).filter(([, d]) => !isIt(d.path))), names, near: Object.fromEntries(Object.entries(k.near).filter(([n]) => names[n]).map(([n, l]) => [n, l.filter(x => names[x])])), books: k.books.filter(b => !isIt(b)) };
}
/** Forgets what was learned from one file (after it is redacted): learned again from it as it is next time. Throws when
 *  the notes on this computer could not be written (forgotten for this session only), so that is said. */
export async function forgetFileKnow(path: string) {
  const k = await loadKnow(), isIt = (p: string) => p.replace(/\\/g, '/').toLowerCase() === path.replace(/\\/g, '/').toLowerCase();
  if (!k) return;
  kept = withoutFiles(k, isIt);
  if (!(await kvSet(KEY, kept, 500_000))) throw new Error('not kept');
}

// ---- asking it

export interface Found { text: string; cites: Src[] }
const same = (a: string, b: string) => { const x = key(a), y = key(b); return x === y || x.replace(/s$/, '') === y.replace(/s$/, ''); };
const lead = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** An answer from what Ask has learned, or null. Reads only questions of a few shapes: who or what someone or something
 *  is, what a word means, a fact about someone ("Sam Lee's phone", "the father of Ophelia"), everything about a name,
 *  where else a name comes up, and what your books say about something. */
export function askKnow(q: string, k: Know | null = know()): Found | null {
  if (!k) return null;
  const s = q.trim().replace(/[?.!]+$/, '');
  /* "what do my books say about love", "a quote about time", "a line about hope" */
  const theme = /^(?:what do (?:my|the) books say about|(?:give me |find me |share )?(?:a |some )?(?:quotes?|lines?|passages?) (?:about|on)|what does (?:shakespeare|my library) say about)\s+(.{2,30})$/i.exec(s);
  if (theme) {
    const t = key(theme[1]), hits = k.quotes.filter(x => x.tags.includes(t) || key(x.text).includes(t)).slice(0, 60);
    if (!hits.length) return { text: `Nothing in your books about ${theme[1]} that I've kept.`, cites: [] };
    const pick = hits.sort((a, b) => a.text.length - b.text.length).filter((x, i, a) => a.findIndex(y => y.path === x.path) === i).slice(0, 3);
    return { text: pick.map(x => `“${x.text}” (${x.name.replace(/\.[^.]+$/, '')})`).join('\n'), cites: pick };
  }
  /* "the father of Ophelia", "Ophelia's father", "Sam Lee's phone", "what is the phone of Sam Lee" */
  const ofX = /^(?:who|what)(?:'s| is| was| are)\s+(?:the\s+)?([\p{L} ]{2,30}?)\s+of\s+(.{2,40})$/iu.exec(s);
  const xs = /^(?:who|what)(?:'s| is| was| are)\s+(.{2,40}?)'s\s+([\p{L} ]{2,30})$/iu.exec(s);
  const pair = xs ? { p: xs[2], x: xs[1] } : ofX ? { p: ofX[1], x: ofX[2] } : null;
  if (pair) {
    const { p, x } = pair;
    const direct = k.facts.find(f => same(f.s, x) && same(f.p, p));
    if (direct) return { text: `${lead(direct.s)}'s ${direct.p.toLowerCase()}: ${direct.o}.`, cites: [direct] };
    const back = k.facts.find(f => same(f.o, x) && same(f.p, p));
    if (back) return { text: `${back.s}, ${back.p} of ${back.o}.`, cites: [back] };
  }
  /* "what does quietus mean", "define tenancy", "what is a quietus" */
  const mean = /^(?:what does\s+(.{2,40}?)\s+mean|define\s+(.{2,40})|what(?:'s| is)\s+(?:an?\s+)(.{2,40})|meaning of\s+(.{2,40}))$/i.exec(s);
  if (mean) { const t = mean[1] ?? mean[2] ?? mean[3] ?? mean[4], d = k.defs[key(t)] ?? k.defs[key(t).replace(/s$/, '')]; if (d) return { text: `${lead(d.term)}: ${d.text.replace(/[.;]+$/, '')}.`, cites: [d] }; }
  /* "who is Ophelia", "tell me about Ottawa Hydro", "what do you know about Polonius" */
  /* ("what is X" only for a name, written with a capital: "what is the rent" is a question for the files) */
  const about = /^(?:who (?:is|was)|tell me about|what do you know about|what do my files say about)\s+(.{2,40})$/i.exec(s) ?? (/^what (?:is|was)\s+(\p{Lu}.{1,40})$/u.exec(s.replace(/^what/i, 'what')));
  if (about) return card(about[1], k);
  /* "where else does Rome come up", "which files mention Polonius" */
  const where = /^(?:where (?:else )?does\s+(.{2,40}?)\s+(?:come up|appear|show up)|which (?:files|books|documents) (?:mention|name|talk about)\s+(.{2,40}))$/i.exec(s);
  if (where) {
    const n = k.names[key(where[1] ?? where[2])];
    if (!n) return null;
    return { text: `${lead(where[1] ?? where[2])} comes up ${n.n} times in ${n.files.length} file${n.files.length > 1 ? 's' : ''}.`, cites: n.files.slice(0, 6).map(p => ({ path: p, name: p.split(/[\\/]/).pop() ?? p, where: 'File name' })) };
  }
  return null;
}

/** Everything learned about one name: what it is, the facts about it, the names it goes with, where it comes up. */
function card(name: string, k: Know): Found | null {
  const n = key(name), d = k.defs[n], fs = k.facts.filter(f => same(f.s, name)).slice(0, 6), rel = k.facts.filter(f => same(f.o, name) && !fs.includes(f)).slice(0, 4), seen = k.names[n];
  if (!d && !fs.length && !rel.length && !seen) return null;
  const lines: string[] = [], cites: Src[] = [];
  if (d) { lines.push(`${lead(d.term)}: ${d.text.replace(/[.;]+$/, '')}.`); cites.push(d); }
  for (const f of fs) { lines.push(`${lead(f.p)}: ${f.o}.`); cites.push(f); }
  for (const f of rel) { lines.push(`${f.s} is the ${f.p} of ${f.o}.`); cites.push(f); }
  const with_ = (k.near[n] ?? []).slice(0, 4).map(x => k.names[x] ? x.replace(/\b\p{L}/gu, c => c.toUpperCase()) : x);
  if (seen) lines.push(`Comes up ${seen.n} times in ${seen.files.length} file${seen.files.length > 1 ? 's' : ''}${with_.length ? `, most with ${with_.join(', ')}` : ''}.`);
  if (seen && !cites.length) cites.push(...seen.files.slice(0, 3).map(p => ({ path: p, name: p.split(/[\\/]/).pop() ?? p, where: 'File name' })));
  return { text: lines.join('\n'), cites };
}
