// Ask PDFBrick: one place to ask about your files or say what to do with them. A question is answered from the folder
// index, each answer with the file and page it came from; when the files do not hold the answer, it says so. A
// request to do something becomes a flow card (the agent's bricks), on the files you attached or the files the request
// names. Nothing runs until Run is pressed, and nothing leaves this computer.
import { understand, labelOf } from './understand';
import { propose } from './agent';
import { BRICK_PHRASES, TARGET_WORDS, KIND_WORDS, STAMPS, tokens } from './words';
import { retrieve, answer, quoteAnswer, headingsApart, intent, filesAbout, subjectOf, terms, type Doc, type Passage } from './find';
import { aimedAtAI, hiddenPages } from './hidden';
import { nearestIntent, type Meaning } from './meaning';
import { whenSaid, fromThen } from './when';
import { formulaOf, calculate } from './calc';
import { aboutCode, DEV_SYSTEM } from './packs';
import { KEYS, store, clearPart, teaching, teach, spelledOut, usedFor } from './memory';
import { askOf, filterBy, totals, KIND_LABEL, showMoney, type Facts } from './ontology';
import { isPack } from './packs';
import { docAsk, partOf, summarize, inOwnWords, type Here } from './here';
import type { WorkStep } from '../workflow/steps';
import type { Kind } from '../bricks/types';

export interface Cite { path: string; name: string; where: string; page?: number; /** what the file is and holds ("Invoice · Acme Ltd · $3,100.00 · 4 Mar 2026") */ facts?: string; /** the line the answer came from, to mark when the file opens */ quote?: string; /** text a reader may not see on that page */ hidden?: 'invisible' | 'white' | 'aimed' }
export type Reply =
  | { kind: 'answer'; text: string; cites: Cite[]; from: 'model' | 'files'; fixed: [string, string][]; note?: string }
  | { kind: 'none'; text: string; addFolders?: boolean }
  | { kind: 'files'; text: string; files: Cite[] }
  | { kind: 'plan'; name: string; asked: string; steps: WorkStep[]; labels: string[]; files: Cite[]; attached: boolean; questions: string[]; notes: string[]; fixed: [string, string][] }
  | { kind: 'calc'; formula: string; result: string }
  | { kind: 'sum'; totals: [string, number][]; rows: (Cite & { amount: string })[]; without: Cite[] }
  | { kind: 'taught'; term: string; means: string; ok: boolean }
  | { kind: 'went'; title: string; page: number }
  | { kind: 'summary'; title: string; lines: { text: string; page: number }[]; from: 'model' | 'files'; file: string }
  | { kind: 'about'; model: boolean; meaning: boolean }
  | { kind: 'hits'; query: string; hits: { k: number; page: number; before: string; match: string; after: string }[]; total: number; file: string }
  | { kind: 'tools'; tools: { id: string; label: string; about: string }[] }
  | { kind: 'say'; text: string };
export interface Msg { id: string; who: 'me' | 'pb'; at: number; text?: string; reply?: Reply; files?: string[] }

export interface Sources {
  /** The indexed files (Your files ▸ Folders). */
  docs(): Promise<Doc[]>;
  /** Files given with this message, if any. */
  attached: { name: string; bytes: Uint8Array }[];
  kinds?: Partial<Record<Kind, number>>;
  /** A model on this PC may write answers and flows (both are checked). */
  model: boolean;
  ask?: (system: string, user: string, schema: object) => Promise<string | null>;
  /** The steps of the last plan in this chat, for "also add page numbers". */
  last?: WorkStep[];
  /** The meaning model shipped with the app (null in the browser, or a build without it). */
  meaning?: Meaning | null;
  /** What PDFBrick knows besides your files: its own tools, how files work, Linux commands (packs.ts). */
  packs?: () => Promise<Doc[]>;
  /** A file's bytes, to look for text a reader cannot see before passages go to a model. */
  read?: (path: string) => Promise<Uint8Array>;
  /** The file open now, and the page being read (from 0): for "go to chapter 2", "summarize this chapter". */
  here?: Here & { current: number };
  /** Find in the open file (the reading bar's search): its hits, marked on the pages. */
  findHere?: (q: string) => Promise<{ k: number; page: number; before: string; match: string; after: string }[]>;
  /** The tools whose names fit (the search box's tool list). */
  tools?: (q: string) => { id: string; label: string; about: string }[];
  now?: Date;
}

/** The words that name bricks and what they make: left out when looking for which files a request is about. */
const DOING = new Set(terms([...BRICK_PHRASES.flatMap(([, ps]) => ps), ...TARGET_WORDS.flatMap(([, ps]) => ps), ...Object.keys(KIND_WORDS), ...STAMPS].join(' ')));

const HELLO = 'Hi. Ask me about your files, or tell me what to do with them.';
const HELP = 'Ask about your files and I answer with the file and page. I also know PDFBrick\'s tools, PDF and Office files, and Linux commands, and I do sums ("15% of 4,820"). Say what to do ("combine the March invoices into one sheet") and I make a flow to check and run. If I don\'t know, I say so.';
export const NO_INDEX = 'No folders are indexed yet. Add the folders with your files, then ask again.';
export const NOT_FOUND = 'I couldn\'t find that in your files.';

const cite = (p: { path: string; name: string; where: string; page?: number }): Cite => ({ path: p.path, name: p.name, where: p.where, page: p.page });

export async function respond(text: string, src: Sources): Promise<Reply> {
  /* "how do you work?", "are you online?": said plainly, with what is on now */
  if (aboutMe(text)) return { kind: 'about', model: src.model, meaning: !!src.meaning };
  /* a sum is worked out, never searched for */
  const f = formulaOf(text);
  if (f) { const v = calculate(f); if (v !== null) return { kind: 'calc', formula: f, result: v }; }
  /* "PO means purchase order": your words, kept in the glossary and used when searching */
  const g = teaching(text);
  if (g) return { kind: 'taught', ...g, ok: teach(g.term, g.means) };
  text = spelledOut(text);
  /* what the search box does: tools by name, and words in the open file (then in your folders) */
  if (src.tools && /\btools?\b/i.test(text) && /^(find|show|open|where|which|search|look|get|use|i need|is there)/i.test(text.trim())) {
    const q = text.replace(/\b(find|show|me|open|where|which|search|for|look|get|use|i need|is there|a|an|the|tools?|is|to|that|can|in|pdfbrick)\b/gi, ' ').replace(/[?!.]/g, ' ').trim();
    const list = q ? src.tools(q).slice(0, 6) : [];
    if (list.length) return { kind: 'tools', tools: list };
  }
  const look = /^(?:find|search(?: for)?|look for|locate|where (?:is|are|does it (?:say|mention)|do(?:es)? it talk about)|show me where(?: it says)?)\s+["“']?(.+?)["”']?(?:\s+(?:in|on) (?:this|the) (?:file|book|document|pdf|page|text))?\s*\??$/i.exec(text.trim());
  if (look && src.here && src.findHere) {
    const hits = await src.findHere(look[1].trim()).catch(() => []);
    if (hits.length) return { kind: 'hits', query: look[1].trim(), hits: hits.slice(0, 12), total: hits.length, file: src.here.name };
  }
  /* the open file: go to a part of it, or sum up a part or all of it */
  const d = src.here ? docAsk(text) : null;
  if (d && src.here) {
    const h = src.here, part = await partOf(text, h, h.current);
    const named = /\b(chapter|part|section|page|pages)\b/i.test(text);
    if (d.kind === 'go') {
      if (!part || part === 'whole') return { kind: 'none', text: 'I couldn\'t find that part of this file.' };
      h.go(part.from);
      return { kind: 'went', title: part.title, page: part.from + 1 };
    }
    const span = part ?? (named ? null : 'whole');
    if (!span) return { kind: 'none', text: 'I couldn\'t find that part of this file.' };
    const lines = await summarize(h, span);
    if (!lines.length) return { kind: 'none', text: 'There is no text to sum up there. If the pages are scans, make them searchable (OCR) first.' };
    const own = src.model && src.ask ? await inOwnWords(lines, src.ask) : null;
    return { kind: 'summary', title: span === 'whole' ? h.name : span.title, lines: (own ?? lines).map(l => ({ text: l.text, page: l.page + 1 })), from: own ? 'model' : 'files', file: h.name };
  }
  const own = await understand(text, { kinds: src.kinds, last: src.last });
  const hasSteps = own.steps.length > 0 || (own.followUp && !!src.last);
  let what = intent(text, hasSteps);
  /* the nearest example in meaning decides when it is clearly near; doing still needs bricks to do */
  if (src.meaning) { const n = nearestIntent(src.meaning, text); if (n.score >= 0.7 && (n.intent !== 'act' || hasSteps)) what = n.intent; }
  if (what === 'hello') return { kind: 'say', text: HELLO };
  if (what === 'help') return { kind: 'say', text: HELP };
  /* "last month", "in March", "since Monday": only files from then */
  const span = whenSaid(text, src.now);
  /* a relative time ("last month") is not in the files' words, so it is left out of the search; a month's name is */
  const named = !!span && /january|february|march|april|may|june|july|august|september|october|november|december|\b(jan|feb|apr|jun|jul|aug|sep|sept|oct|nov|dec)\b/.test(span.said);
  const unsaid = span && !named ? text.slice(0, text.toLowerCase().indexOf(span.said)) + text.slice(text.toLowerCase().indexOf(span.said) + span.said.length) : text;
  const narrow = (ds: Doc[]) => (span ? ds.filter(d => fromThen(span, d)) : ds);

  if (what === 'act') {
    const p = await propose(text, { kinds: src.kinds, last: src.last }, { model: src.model });
    let files: Cite[] = [], questions = [...p.questions];
    if (!src.attached.length) {
      /* misspelled doing words read as what they are ("spredsheet" is not a file's name) */
      const subject = subjectOf(tokens(unsaid).map(x => (x.fixed ? x.word : x.said)).join(' '), DOING);
      const all = await src.docs();
      /* "all invoices from Acme over $500": by kind, name and amount first; else by the words that name them */
      const a = askOf(text, all, src.now);
      const docs = a ? filterBy({ ...a, sum: false }, all).map(x => x.d) : subject ? narrow(filesAbout(all, subject)) : span ? narrow(all) : [];
      files = docs.slice(0, 500).map(d => ({ path: d.path, name: d.name, where: 'File name' }));
      if (!files.length) questions = [subject || span ? 'No file in your indexed folders fits that. Attach the files with +.' : 'Which files? Attach them with +, or name them (for example "the March invoices").', ...questions];
    }
    return { kind: 'plan', name: p.name, asked: text, steps: p.steps, labels: p.steps.map(s => labelOf(s.step)), files, attached: !!src.attached.length, questions, notes: p.notes, fixed: p.fixed.map(f => [f.said, f.word]) };
  }

  let docs = await src.docs();
  /* files given with a question are searched too (their words, not their pictures) */
  if (src.attached.length) {
    const { textUnits } = await import('../search/extract');
    for (const f of src.attached) if (!/\.pdf$/i.test(f.name)) docs.push({ path: '', name: f.name, units: textUnits(f.name, f.bytes) });
  }
  if (span) { const then = narrow(docs); if (then.length) docs = then; }
  /* the open file is searched too, page by page (its pages cite as "page n" of it) */
  if (src.here && what === 'ask') docs = [...docs, await openDoc(src.here)];
  const packs = what === 'ask' && src.packs ? await src.packs() : [];
  if (!docs.length && !packs.length) return { kind: 'none', text: NO_INDEX, addFolders: true };

  /* kinds, names and amounts: the files that fit, or the sum of their totals, worked out by code */
  const mine = docs.filter(d => !isPack(d.path));
  const facts = askOf(text, mine, src.now);
  if (facts) {
    const rows = filterBy(facts, mine);
    if (!rows.length) return { kind: 'none', text: 'No file in your indexed folders fits that.', addFolders: true };
    if (facts.sum) {
      const t = totals(rows);
      if (t.counted.length) return { kind: 'sum', totals: t.byCurrency, rows: t.counted.map(({ d, a: am }) => ({ path: d.path, name: d.name, where: am.where, page: am.page, amount: showMoney(am), facts: factLine({ ...factsFor(rows, d), total: undefined }) })), without: t.without.map(d => ({ path: d.path, name: d.name, where: 'File name' })) };
    }
    return { kind: 'files', text: '', files: rows.slice(0, 20).map(({ d, f }) => ({ path: d.path, name: d.name, where: f.total?.where ?? 'File name', page: f.total?.page, facts: factLine(f) })) };
  }

  if (what === 'find') {
    const ps = retrieve(docs, unsaid.replace(/^(find|show me|open|where is|where are|look for|search for|locate|which files?)\s+/i, ''), 12, src.meaning);
    const seen = new Set<string>(), files: Cite[] = [];
    for (const p of ps) if ((p.covered >= 0.5 || (p.near ?? 0) >= 0.6) && !seen.has(p.path)) { seen.add(p.path); files.push(cite(p)); }
    return files.length ? { kind: 'files', text: files.length === 1 ? 'Found 1 file.' : `Found ${files.length} files.`, files: files.slice(0, 8) } : { kind: 'none', text: 'No file in your indexed folders fits that.', addFolders: true };
  }

  /* files you opened before for questions like this one come first (learning, memory.ts) */
  const prefer = usedFor(unsaid);
  if (prefer.size) docs = docs.map(x => (prefer.has(x.path) ? { ...x, boost: (x.boost ?? 1) * prefer.get(x.path)! } : x));
  const ps = retrieve([...docs, ...packs], unsaid, 6, src.meaning);
  /* text a reader cannot see, or words aimed at AI tools, never reach a model; the answer says where it was */
  const flags = src.model ? await hiddenIn(ps, src.read) : new Map<Passage, Cite['hidden']>();
  const safe = ps.filter(p => { const h = flags.get(p); return !h || h === 'white'; });
  let a = await answer(unsaid, Object.assign(safe, { fixed: ps.fixed }), src.model ? src.ask : undefined, src.meaning, aboutCode(text) ? DEV_SYSTEM : undefined);
  if (!a.found && safe.length < ps.length) a = quoteAnswer(unsaid, ps, src.meaning);
  if (!a.found) return docs.length ? { kind: 'none', text: NOT_FOUND, addFolders: true } : { kind: 'none', text: NO_INDEX, addFolders: true };
  const lines = a.text.split('\n');
  const cites = a.cites.map((p, i) => ({ ...cite(p), quote: a.from === 'files' ? lines[i] : lineOf(p.text, a.text), hidden: flags.get(p) }));
  const note = a.note ?? (safe.length < ps.length ? 'Some of the matching text is hidden on its page or written for AI tools, so it was kept from the model.' : undefined);
  return { kind: 'answer', text: a.text, cites, from: a.from === 'model' ? 'model' : 'files', fixed: a.fixed, note };
}

/** The sentence of a passage that an answer rests on most (to mark it when the file opens). */
function lineOf(passage: string, answerText: string): string {
  const want = new Set(terms(answerText));
  return passage.split(/(?<=[.!?])\s+/).map(x => ({ x, n: terms(x).filter(w => want.has(w)).length })).sort((p, q) => q.n - p.n)[0]?.x ?? passage;
}
/** Which passages come from text a reader may not see, or hold words aimed at AI tools. */
async function hiddenIn(ps: Passage[], read?: (path: string) => Promise<Uint8Array>): Promise<Map<Passage, Cite['hidden']>> {
  const out = new Map<Passage, Cite['hidden']>();
  for (const p of ps) if (aimedAtAI(p.text)) out.set(p, 'aimed');
  if (!read) return out;
  const byFile = new Map<string, Passage[]>();
  for (const p of ps) if (!out.has(p) && p.page && /\.pdf$/i.test(p.path) && !isPack(p.path)) byFile.set(p.path, [...(byFile.get(p.path) ?? []), p]);
  for (const [path, list] of byFile) {
    try {
      const hid = await hiddenPages(await read(path), list.map(p => p.page!));
      for (const p of list) { const h = hid.get(p.page!); if (h) out.set(p, h); }
    } catch { /* a file that cannot be read again is not checked */ }
  }
  return out;
}

const factsFor = (rows: { d: Doc; f: Facts }[], d: Doc) => rows.find(r => r.d === d)!.f;
/** "Invoice · Acme Supplies Ltd · $3,100.00 · 4 Mar 2026" */
export function factLine(f: Facts): string {
  const date = f.dates[0] !== undefined ? new Date(f.dates[0]).toLocaleDateString('en-CA', { day: 'numeric', month: 'short', year: 'numeric' }) : '';
  return [KIND_LABEL[f.kind], f.parties[0] ?? '', f.total ? showMoney(f.total) : '', date].filter(Boolean).join(' · ');
}

/** The open file as a document to search: its pages, to the first 600. */
async function openDoc(h: Here): Promise<Doc> {
  const units: Doc['units'] = [];
  for (let p = 0; p < Math.min(h.pages, 600); p++) { const text = headingsApart(await h.text(p).catch(() => '')); if (text) units.push({ where: `Page ${p + 1}`, page: p + 1, text }); }
  return { path: `open:${h.name}`, name: h.name, units };
}

/** A question about Ask PDFBrick itself: how it works, whether it is online or an AI. */
export const aboutMe = (q: string) => /\b(how (do|does|did|can|could) (you|it|this|ask pdfbrick) (work|talk|speak|understand|know|answer|think|learn|chat|reply)|are you (online|offline|an? ai|ai|a bot|a robot|chatgpt|gpt|claude|connected|on the internet|using the internet|real|human)|is (this|it) (an? )?(ai|online|chatgpt|connected)|who (made|built|are|is) (you|this)|what are you|do you (use|need|send|go to) (the )?(internet|cloud|web)|where do (your|the) answers come from|how are you (made|built|designed))\b/i.test(q);

// ---- the thread, kept on this computer (what files were attached is kept by name only)
export function thread(): Msg[] { try { const l = JSON.parse(localStorage.getItem(KEYS.thread) ?? '[]'); return Array.isArray(l) ? l : []; } catch { return []; } }
/** Kept under its budget (memory.ts): the oldest messages go first. */
export function keep(l: Msg[]) { store('thread', l.slice(-100)); }
export function clearThread() { clearPart('thread'); }
