// PDFBrick's side of the bridge: MindBot's reads answered with PDFBrick's own code, from the same sources the old
// engine is given for the question (chat.ts Sources). Reads only, within what Ask may read: a file MindBot asks for is
// read only when it is one of the files Ask reads (the folders Ask reads, not held after a redaction: ask-docs.ts and
// redact-hold.ts) or the file open now.
import type { Sources } from '../agent/chat';
import type { Doc } from '../agent/find';
import type { Remote } from './bridge';

/** The indexed files a question may be about: the word list on disk names the files that fit it (ask-docs.ts
 *  withWords: only theirs are read), PDFBrick's own retrieval (find.ts) ranks their passages, and only the files of its
 *  best passages are handed over (at most `files`, 8 unless said). */
export async function around(given: Doc[], question: string, files = 8): Promise<Doc[]> {
  if (!given.length) return [];
  const [{ retrieve }, { withWords }] = await Promise.all([import('../agent/find'), import('../agent/ask-docs')]);
  const docs = (await withWords(given, question, Math.max(files * 8, 60))).filter(d => !d.lazy);
  const ps = retrieve(docs, question, Math.max(files * 3, 12));
  const want: string[] = [];
  for (const p of ps) if (!want.includes(p.path)) { want.push(p.path); if (want.length >= files) break; }
  const by = new Map(docs.map(d => [d.path, d]));
  return want.map(p => by.get(p)).filter((d): d is Doc => !!d);
}

/** The index's figures for MindBot to weigh a question's words by (its Corpus): how many files Ask reads and how many
 *  have each word. MindBot looks words up in its own forms (`terms` from mindbot/folder, MB-16, fixed in MindBot
 *  4647c93), PDFBrick's word list on disk keeps its own. The table is also the files' words for MindBot: it fixes a
 *  spelling ("vacaton") and finds a word's other forms ("expire", "expires") among its keys, so every word of the files
 *  handed over is in it, counted among them; each word of the question is counted on disk in PDFBrick's forms and keyed
 *  in MindBot's, never below the files handed over that have it (a word list not yet written, or a word the two split
 *  apart, never reads as in no file). Without an index (the files came with their words) every file is counted here. MindBot counts pieces of files; this counts files, so the figures are per file,
 *  with the pieces' length taken from the files handed over. (Never null: since MindBot 4a9a4a1 no figures means
 *  figures with no word in any file, and nothing is found: MINDBOT-BUGS.md MB-32.) */
export async function corpusOf(all: Doc[], handed: Doc[], question: string) {
  const [{ terms: mbTerms }, { terms: pbTerms }] = await Promise.all([import('mindbot/folder'), import('../search/terms')]);
  const lazy = all.some(d => d.lazy);
  /* MindBot's form of each word of the question, with PDFBrick's forms of the same word */
  const forms = new Map<string, Set<string>>();
  for (const w of question.split(/\s+/)) for (const m of mbTerms(w)) { const s = forms.get(m) ?? new Set<string>(); for (const p of pbTerms(w)) s.add(p); forms.set(m, s); }
  const onDisk = lazy && forms.size ? await (await import('../search/folders')).wordCounts([...new Set([...forms.values()].flatMap(s => [...s]))]) : new Map<string, number>();
  /* (the files whose words are here: those handed over, or every file when there is no index) */
  const counted = lazy ? handed : all.filter(d => !d.lazy);
  const df = new Map<string, number>();
  for (const d of counted) for (const w of new Set(mbTerms(d.units.map(u => u.text).join('\n')))) df.set(w, (df.get(w) ?? 0) + 1);
  for (const [m, ps] of forms) {
    const n = Math.max(df.get(m) ?? 0, ...[...ps].map(p => onDisk.get(p) ?? 0));
    if (n) df.set(m, n);
  }
  const units = (handed.length ? handed : counted).flatMap(d => d.units), avg = units.reduce((n, u) => n + u.text.split(/\s+/).length, 0) / Math.max(1, units.length);
  const N = Math.max(all.length, 1);
  return { N, len: Math.max(1, Math.round(N * avg)), df, paths: new Set(all.map(d => d.path)) };
}
/** How many letters of words a question about every file may hand MindBot (about 48 MB in the worker as text). */
export const ALL_BUDGET = 24_000_000;
/** The reads MindBot may make for one question, from the old engine's sources for it. `hits`: what Find in the open
 *  file already found for each query this turn (Find is not run again: it marks the pages). */
export function remoteFrom(src: Sources, o: { hits?: Map<string, { k: number; page: number; before: string; match: string; after: string }[]> } = {}): Remote {
  let docs: Promise<Doc[]> | undefined;
  const files = () => (docs ??= src.docs().catch(() => [] as Doc[]));
  return {
    /* (with the index's word counts in MindBot's own word forms: corpusOf) */
    around: async (q, n) => { const all = await files(), docs = await around(all, q, n); return { docs, corpus: await corpusOf(all, docs, q) }; },
    /* every file, for a question about all of them: the newest up to a fixed budget of words (MINDBOT-BUGS.md MB-15:
       MindBot cannot take what PDFBrick worked out of each file when it was read, so the rest are not handed over) */
    all: async () => { const ds = await files(); return ds.some(d => d.lazy) ? (await (await import('../agent/ask-docs')).newestWords(ds, undefined, ALL_BUDGET)).filter(d => !d.lazy) : ds; },
    size: async () => (await files()).length,
    facts: async () => { const ds = await files(); return ds.some(d => d.lazy) ? (await import('./facts')).factsOf(ds) : ds; },
    docs: async paths => (await import('./facts')).docsOf(await files(), paths),
    tools: async q => (await src.tools?.(q)) ?? [],
    packs: async () => (await src.packs?.()) ?? [],
    askApp: async q => {
      if (!src.app) return null;
      const [{ askApp }, k, extra] = await Promise.all([import('../agent/app-knows'), src.app(), src.packs?.() ?? []]);
      return askApp(q, k, extra.filter(d => !d.path.startsWith('pack:linux:') && !d.path.startsWith('pack:stoic:')), null);
    },
    understand: async (text, ctx) => (await import('../agent/understand')).understand(text, ctx),
    propose: async (text, ctx) => (await import('../agent/agent')).propose(text, ctx, { model: false }),
    books: async text => (await src.books?.(text)) ?? [],
    askBooks: async (q, books, b) => (await import('../agent/book-ask')).askBooks(q, books, { now: b.now === undefined ? undefined : new Date(b.now) }),
    read: async path => {
      if (!src.read) throw new Error('Files cannot be read here.');
      if (!path.startsWith('open:') && !(await files()).some(d => d.path === path)) throw new Error('That file is not one Ask reads.');
      return src.read(path);
    },
    pdfText: async bytes => { if (!src.pdfText) return []; return src.pdfText(bytes); },
    hiddenPages: async (bytes, pages) => [...(await (await import('../agent/hidden')).hiddenPages(bytes, pages))],
    hereText: async p => { if (!src.here) throw new Error('No file is open.'); return src.here.text(p); },
    hereOutline: async () => { if (!src.here) return []; return src.here.outline(); },
    findHere: async q => o.hits?.get(q) ?? (o.hits ? [] : (await src.findHere?.(q)) ?? []),
  };
}

/** The question as MindBot gets it: the old engine's sources without their functions. */
export function askFrom(text: string, src: Sources): import('./bridge').Ask {
  const h = src.here;
  return {
    text, attached: src.attached, kinds: src.kinds as Record<string, number> | undefined, before: src.before, prev: src.prev, lastKind: src.lastKind,
    passages: src.passages, length: src.length, last: src.last as import('./bridge').Ask['last'],
    preparing: src.preparing?.() ?? null,
    here: h ? { name: h.name, rev: h.rev ?? '', pages: h.pages, current: h.current } : undefined,
    now: src.now ? +src.now : undefined,
  };
}
