// (PDFBrick's types and MindBot's describe the same data with different names for their parts: `as never` marks where
// one is handed to the other, here and nowhere else.)
// What PDFBrick gives MindBot (its Host, vendor/mindbot): only what PDFBrick has and MindBot must not have of its own.
// MindBot understands and plans; PDFBrick reads, calculates and checks. The hooks MindBot calls without waiting
// (aboutApp, labelOf, isBook, calculate, textUnits) are PDFBrick's own code run where MindBot runs (they read no files
// and keep nothing). The rest go to PDFBrick through `remote`: in the app that is the bridge from MindBot's worker to
// the page (client.ts), which answers only reads within what Ask may read.
import type { Host } from 'mindbot';
import { aboutApp } from '../agent/app-knows';
import { aboutCode, DEV_SYSTEM } from '../agent/packs';
import { labelOf } from '../agent/understand';
import { isBook, readBook } from '../agent/book-ask';
import { calculate } from '../agent/calc';
import { textUnits } from '../search/extract';
import { SELF } from '../agent/taught';
import type { Remote } from './bridge';

/** What Ask says it is and can do (the old engine's words, chat.ts). */
export const ABOUT = 'I am Ask PDFBrick. I answer from your files on this PC, with the file and page, and I say so when they don\'t have it.';
export const HELP = 'Ask about your files and I answer with the file and page. Ask about a workbook ("total amount by region") and I work it out with Sheets\' own formulas. I also know PDFBrick inside out (its features, how it works and its code), PDF and Office files, and Linux commands, and I do sums ("15% of 4,820"). Say what to do ("combine the March invoices into one sheet") and I make a flow to check and run. If I don\'t know, I say so.';

/** PDFBrick as MindBot's host. `busy`: true while PDFBrick is busy (indexing and study wait). */
export function pdfbrickHost(remote: Remote, busy: () => boolean = () => false): Host {
  return {
    /* (what it is, for "what is this" and "what's it doing": the old Ask's own line, taught.ts) */
    about: SELF,
    /* (where what you told it is listed and taken back: Ask's Memory tab) */
    memory: 'Memory',
    /* (a tool named in words, "open the redact tool": the page's own tool list, asked through the bridge) */
    findTools: async q => remote.tools(q),
    /* (the Terminal, the one engine for PDFBrick's features: looks run from here, a change only on the person's
       press of its run: offer, in the page: ask-shell.ts) */
    run: async command => remote.look(command),
    catalog: async () => remote.catalog() as never,
    needsOf: async command => remote.needsOf(command),
    /* (MindBot names no app since 1bd8187: PDFBrick gives its name and its own wording, docs/SDK.md) */
    name: 'PDFBrick',
    words: { hello: 'Hi. Ask me about your files, or tell me what to do with them.', nothingTold: 'Nothing yet. Tell me your name, something to remember, a date, or the words to use when a file is done.' },
    help: HELP,
    aboutApp: q => aboutApp(q),
    /* (the app's knowledge is PDFBrick's: it is read there, not handed to MindBot) */
    askApp: async q => remote.askApp(q),
    aboutCode: q => aboutCode(q),
    devSystem: DEV_SYSTEM,
    understand: async (text, ctx) => remote.understand(text, ctx as never) as never,
    /* flows are planned with what PDFBrick learned from your runs (agent.ts), never with a model here (model: false) */
    propose: async (text, ctx) => remote.propose(text, ctx as never) as never,
    labelOf: id => labelOf(id),
    textUnits: (name, bytes) => textUnits(name, bytes),
    books: {
      isBook: name => isBook(name),
      readBook: (name, bytes) => readBook(name, bytes),
      askBooks: async (q, books, o) => remote.askBooks(q, books as never, { now: o.now === undefined ? undefined : +o.now }) as never,
    },
    calculate: f => calculate(f),
    /* (a named PDF's facts, "how many pages is the handbook?", "is it signed?": PDFBrick reads them, MindBot answers) */
    fileFacts: async f => remote.fileFacts(f.path),
    hiddenPages: async (bytes, pages) => new Map(await remote.hiddenPages(bytes, pages)),
    busy: () => { try { return busy(); } catch { return true; } },
    backgroundIndexing: false,
  };
}
