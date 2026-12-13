// PDFBrick's side of the bridge: MindBot's reads answered with PDFBrick's own code, from the same sources the old
// engine is given for the question (chat.ts Sources). Reads only, within what Ask may read: a file MindBot asks for is
// read only when it is one of the files Ask reads (the folders Ask reads, not held after a redaction: ask-docs.ts and
// redact-hold.ts) or the file open now.
import type { Sources } from '../agent/chat';
import type { Doc } from '../agent/find';
import type { Remote } from './bridge';

/** The indexed files a question may be about: PDFBrick's own retrieval (find.ts) over the files Ask reads, and only
 *  the files of its best passages are handed over (at most `files`, 8 unless said). */
export async function around(docs: Doc[], question: string, files = 8): Promise<Doc[]> {
  if (!docs.length) return [];
  const { retrieve } = await import('../agent/find');
  const ps = retrieve(docs, question, Math.max(files * 3, 12));
  const want: string[] = [];
  for (const p of ps) if (!want.includes(p.path)) { want.push(p.path); if (want.length >= files) break; }
  const by = new Map(docs.map(d => [d.path, d]));
  return want.map(p => by.get(p)).filter((d): d is Doc => !!d);
}

/** The reads MindBot may make for one question, from the old engine's sources for it. `hits`: what Find in the open
 *  file already found for each query this turn (Find is not run again: it marks the pages). */
export function remoteFrom(src: Sources, o: { hits?: Map<string, { k: number; page: number; before: string; match: string; after: string }[]> } = {}): Remote {
  let docs: Promise<Doc[]> | undefined;
  const files = () => (docs ??= src.docs().catch(() => [] as Doc[]));
  return {
    around: async (q, n) => ({ docs: await around(await files(), q, n), corpus: null }),
    all: () => files(),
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
    tools: src.tools?.(text), now: src.now ? +src.now : undefined,
  };
}
