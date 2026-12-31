import type { Doc } from '../find';
/** A part of a file that is a paper of its own: which one, from the first. */
export type Paper = Doc & {
    part?: number; /** the number it calls itself by */
    no?: string;
};
/** The papers a file holds: itself, when it is one. */
export declare function papersOf(d: Doc): Paper[];
/** The files a question is of: where it names papers of a file by their numbers, those papers and not the rest of it. */
export declare function papersAsked(docs: Doc[], text: string): Doc[];
/** The same paper of its file, once the file's text is there. */
export declare const paperIn: (d: Doc, open: Doc) => Doc;
/** What tells one paper from the others: its file, and which one of it. */
export declare const paperId: (d: Doc) => string;
/** The number of the paper a line stands on, for the note a reader hands the judge (Cite.no); none when it stands on several, or the file is one paper. */
export declare function numberAt(d: Doc | undefined, line: string): string | undefined;
