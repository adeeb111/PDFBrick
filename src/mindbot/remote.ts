// PDFBrick's side of the bridge: MindBot's reads answered with PDFBrick's own code, from the same sources Ask is
// given for the question (chat.ts Sources). Reads only, within what Ask may read: a file MindBot asks for is
// read only when it is one of the files Ask reads (the folders Ask reads, not held after a redaction: ask-docs.ts and
// redact-hold.ts), a file open in another tab (open-tabs.ts) or the file open now.
import type { Sources } from '../agent/chat';
import type { Doc } from '../agent/find';
import type { TabDoc } from '../agent/open-tabs';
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

/** Whether a question is about the file on screen alone ("the total of this invoice"): not one that sets it beside others. */
export const aboutFront = (text: string) => /\b(this|the (open|current)) (pdf|file|document|doc|page|invoice|bill|receipt|statement|quote|estimate|contract|lease|agreement|letter|report|form)\b/i.test(text)
  && !/\b(and|plus|also|besides|along|alongside|together|including|another|with|than|others?|same|compared?|all|every|each|versus|vs|like|between|differ\w*|files|invoices|bills|receipts|statements)\b/i.test(text);

/** How many letters of words a question about every file may hand MindBot (about 48 MB in the worker as text). */
const ALL_BUDGET = 24_000_000;
/** The reads MindBot may make for one question, from Ask's sources for it. `hits`: what Find in the open
 *  file already found for each query this turn (Find is not run again: it marks the pages). */
export function remoteFrom(src: Sources, o: { /** the question */ text?: string; hits?: Map<string, { k: number; page: number; before: string; match: string; after: string }[]> } = {}): Remote {
  let docs: Promise<Doc[]> | undefined;
  const files = () => (docs ??= src.docs().catch(() => [] as Doc[]));
  /* the file in front is MindBot's "here" already: it is one of the files only where all of them are counted */
  const others = async () => (await files()).filter(d => !(d as TabDoc).front);
  /* a question about the file on screen alone ("this lease", or its own name) is worked out from that file, never from
     another one like it: the word search hands over none, since MindBot has the file in front already */
  const front = src.here?.name, asked = front && o.text ? o.text.replaceAll(front, 'this file') : o.text;
  const here = asked && aboutFront(asked) ? src.here : undefined;
  let shown: Promise<Doc> | undefined;
  const onScreen = (h: NonNullable<Sources['here']>) => (shown ??= (async () => (await files()).find(d => (d as TabDoc).front && d.units.length) ?? (await import('../agent/chat')).openDoc(h))());
  return {
    /* (MindBot counts the words of the files handed over itself since d77814d: MindBot pilot MB-32) */
    around: async (q, n) => ({ docs: here ? [] : await around(await others(), q, n) }),
    /* every file, for a question about all of them: the newest up to a fixed budget of words (MindBot pilot MB-15:
       MindBot cannot take what PDFBrick worked out of each file when it was read, so the rest are not handed over) */
    all: async () => { if (here) return [await onScreen(here)]; const ds = await files(); return ds.some(d => d.lazy) ? (await (await import('../agent/ask-docs')).newestWords(ds, undefined, ALL_BUDGET)).filter(d => !d.lazy) : ds; },
    size: async () => (here ? 1 : (await files()).length),
    facts: async () => { if (here) return [await onScreen(here)]; const ds = await files(); return ds.some(d => d.lazy) ? (await import('./facts')).factsOf(ds) : ds; },
    docs: async paths => { const f = here && await onScreen(here); return f && paths.includes(f.path) ? [f] : (await import('./facts')).docsOf(await files(), paths); },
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
    languages: async () => {
      let got: { dir: string; files: [string, string][] } = { dir: '', files: [] };
      if (src.languages) await (await import('../agent/lang')).loadPacks(async own => (got = await src.languages!(own)));
      return got;
    },
    findHere: async q => o.hits?.get(q) ?? (o.hits ? [] : (await src.findHere?.(q)) ?? []),
  };
}

/** The question as MindBot gets it: Ask's sources without their functions. */
export function askFrom(text: string, src: Sources): import('./bridge').Ask {
  const h = src.here;
  return {
    text, attached: src.attached, kinds: src.kinds as Record<string, number> | undefined, before: src.before, prev: src.prev, lastKind: src.lastKind,
    passages: src.passages, length: src.length, last: src.last as import('./bridge').Ask['last'],
    preparing: src.preparing?.() ?? null,
    here: h ? { name: h.name, rev: h.rev ?? '', pages: h.pages, current: h.current } : undefined,
    now: src.now ? +src.now : undefined,
    languages: !!src.languages,
  };
}
