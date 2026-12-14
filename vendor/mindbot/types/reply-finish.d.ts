import type { Reply, Sources } from './chat';
/** Each cited file's opening lines go with its cites: the reply's checks read what the file is about from them
 *  ("INV-2205" on line 2 of the file whose line 6 is "Total: $1,700.00", PDFBrick pilot MB-19). Then a "not found"
 *  asked again says once how to teach the answer (taught.ts, PDFBrick pilot G2-5). */
export declare function finish(x0: Reply, src: Sources, text: string, noIndex: string): Promise<Reply>;
/** A search typed short: no joining word, and a kind of document named ("Initech invoices amount due"). It is about the
 *  files, never something taught (PDFBrick pilot MB-29: "invoices" and "amount" read as verbs made it a lesson). */
export declare function typedSearch(text: string): Promise<boolean>;
