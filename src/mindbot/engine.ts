// MindBot with PDFBrick as its host: one question in, one reply out. Run in MindBot's worker in the app (worker.ts),
// and in the same thread by the tests that put both engines through Ask's questions.
// Settings for the trial (owner's brief): space "pdfbrick", no study on its own, a forgotten file never learned again
// because it changed, no model, and the research engine's conversation off (it is not given one: nothing it could reach
// the network with is set up).
import { createMindBot, type KeptStore, type MindBot, type Reply, type Sources, type Doc } from 'mindbot';
import { pdfbrickHost } from './host';
import type { Ask, Remote } from './bridge';

export interface Engine {
  bot: MindBot;
  /** `direct`: in the same thread only (the tests that compare the engines), the old engine's own functions that the
   *  worker never gets: tools found as you type, going to a page, the Terminal, "check my files", "forget my files"
   *  and the languages folder. */
  respond(ask: Ask, direct?: Partial<Sources>): Promise<{ reply: Reply; why: string[] }>;
}

/** Makes MindBot for PDFBrick. `store`: where it keeps what it keeps (the worker's own store; none: localStorage). */
export function createEngine(remote: Remote, o: { store?: KeptStore; busy?: () => boolean } = {}): Engine {
  const bot = createMindBot({
    host: pdfbrickHost(remote, o.busy),
    space: 'pdfbrick',
    store: o.store,
    autoStudy: false,
    lifecycle: { relearnChanged: false },
    /* (research is left out: its conversation stays off until it is shown to make no network calls) */
    frugal: true,
  });
  /* what PDFBrick knows besides your files does not change while it runs: read once */
  let packs: Promise<Doc[]> | undefined;
  const packsOnce = () => (packs ??= remote.packs().catch(e => { packs = undefined; throw e; }));
  return {
    bot,
    async respond(ask, direct) {
      const why: string[] = [];
      /* "how do I redact something?", "redact the names": PDFBrick's own tool by its name. Found by the words, Crop was
         offered for it, and a cropped page still holds what was cut off */
      if (!ask.attached.length || !/\?/.test(ask.text)) {
        const { ownTools } = await import('../agent/own-tools'), named = ownTools(ask.text).filter(([id]) => !(id === 'unlock' && ask.last?.some(s => (s as { step: string }).step === 'protect')));
        if (named.length) {
          const tools: Awaited<ReturnType<Remote['tools']>> = [];
          for (const [id, words] of named) { const t = (await remote.tools(words)).find(x => x.id === id); if (t) tools.push(t); }
          if (tools.length) { why.push('Asked for a tool of PDFBrick by its name.'); return { reply: { kind: 'tools', tools } as Reply, why }; }
        }
      }
      /* "protect it with password ••••" (the password was covered before it came here), "allow printing but no copying":
         a plan, not a question about passwords. "rename it to Budget": no step renames, and no file is looked up for it */
      const allows = !/\?/.test(ask.text) && /^\W*(?:please\s+)?(?:only\s+)?(?:allow|let|nobody|no\s?one|prevent|forbid|disallow|block|don['’]?t\s+(?:let|allow)|do\s+not\s+(?:let|allow)|no\s+(?:print|copy)ing)\b/i.test(ask.text) && !!(await import('../agent/coverage')).permissionsSaid(ask.text);
      if (allows || /••••|^\W*(?:please\s+)?(?:rename|call\s+it)\b/i.test(ask.text)) {
        const p = await remote.propose(ask.text, { last: ask.last, kinds: ask.kinds } as never);
        if (p.steps.length && (ask.text.includes('••••') || (allows && p.steps.some(s => s.step === 'protect')))) { why.push('Read as a file to protect: a plan, not a question about passwords.'); return { reply: { kind: 'plan', name: p.name, asked: ask.text, steps: p.steps, labels: p.steps.map(s => s.step), files: [], attached: !!ask.attached.length, questions: p.questions, notes: p.notes, fixed: p.fixed.map(f => [f.said, f.word]) } as unknown as Reply, why }; }
        if (!p.steps.length && p.questions.some(q => q.startsWith('Not part of this plan: the name'))) { why.push('Asked for a new name, which no flow gives.'); return { reply: { kind: 'say', text: 'Ask cannot rename a file. Save it under the new name instead.' } as Reply, why }; }
      }
      /* "rotate page 2": understood, and no flow does it. Said here: without a flow MindBot would look for it in the files */
      if (/\bpages?\b/i.test(ask.text)) {
        const u = await remote.understand(ask.text, { last: ask.last } as never);
        if (u.somePages === 'change' && !u.steps.length && (await import('../agent/find')).intent(ask.text, true) === 'act') {
          why.push('Read as a change to some pages only, which no flow does.');
          return { reply: { kind: 'say', text: u.questions[0] } as Reply, why };
        }
        /* "remove page 3": no flow takes one page out, and a tool does */
        if (u.somePages === 'unknown' && !u.steps.length && /^\W*(?:please\s+|can you\s+)?(?:remove|delete|drop|take out|get rid of|kill|throw away|cut|cut out|erase|strip|omit|exclude|skip|leave out)\b|\bpages?\s+[\d\s,and-]+(?:(?:can|should|must|has to|have to|needs? to)\s+go|out)\b/i.test(ask.text)) {
          const tools = (await remote.tools('remove pages')).slice(0, 1);
          if (tools.length) { why.push('Read as pages to take out, which no flow does: the tool for it.'); return { reply: { kind: 'tools', tools } as Reply, why }; }
        }
      }
      const src = sources(ask, remote, why, packsOnce);
      if (direct) {
        const d = direct as Sources & { here?: { go(p: number): void } };
        Object.assign(src, { tools: d.tools, shell: d.shell, check: d.check, forgetFiles: d.forgetFiles, languages: d.languages, preparing: d.preparing ?? src.preparing });
        if (src.here && d.here) src.here.go = (p: number) => d.here!.go(p);
        /* (diagnosis only: every file handed over at once, as the old engine is, instead of the folder index) */
        if ((direct as { wholeFiles?: boolean }).wholeFiles) Object.assign(src, { docs: d.docs, index: undefined });
      }
      const reply = await bot.respond(ask.text, src);
      return { reply, why };
    },
  };
}

/** A question's sources for MindBot: the folder index through PDFBrick's search (never every file at once, unless the
 *  question is about all of them), and no way to change anything. */
export function sources(a: Ask, remote: Remote, why: string[], packs: () => Promise<Doc[]>): Sources {
  return {
    docs: async () => [],
    /* (corpus null: MindBot counts the words of the files handed over itself, MindBot pilot MB-32) */
    index: { around: async (q: string, o?: { files?: number }) => ({ docs: (await remote.around(q, o?.files)).docs, corpus: null }), all: () => remote.all(), size: () => remote.size(), facts: () => remote.facts(), docs: (paths: string[]) => remote.docs(paths) },
    attached: a.attached,
    kinds: a.kinds,
    model: false,
    before: a.before,
    prev: a.prev,
    lastKind: a.lastKind,
    passages: a.passages,
    length: a.length,
    last: a.last,
    preparing: () => a.preparing ?? null,
    packs,
    /* (MindBot hands this to askApp, which PDFBrick answers with its own knowledge: none of it crosses over) */
    app: async () => ({ docs: [], code: [], commands: [], packages: [] }),
    books: (t: string) => remote.books(t),
    read: (p: string) => remote.read(p),
    pdfText: (b: Uint8Array) => remote.pdfText(b),
    /* (go: MindBot does not move your view; the reply says where) */
    here: a.here ? { ...a.here, text: (p: number) => remote.hereText(p), outline: () => remote.hereOutline() as never, go: () => undefined } : undefined,
    why,
    findHere: (q: string) => remote.findHere(q),
    /* (asked of the page, with MindBot's own words: MB-2, fixed in MindBot 31472da) */
    tools: (q: string) => remote.tools(q),
    now: a.now === undefined ? undefined : new Date(a.now),
  } as Sources;
}
