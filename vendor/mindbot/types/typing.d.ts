import type { Plain } from './plain';
import type { Sources } from './chat-types';
/** A text put right by the word tables alone, no word English has taken for a slip: for a reader that has no turn to read by. */
export declare function putRight(text: string): Promise<Plain>;
export interface Meant extends Plain {
    typed: string;
}
/** The words this turn's message is decided by (the turn's own record, `Sources.meant`); any other text as it is. */
export declare const meantOf: (text: string, src: Pick<Sources, 'meant'>) => string;
/** A message of at most 2000 letters (what is longer is read by its start), and what of it was put right. */
export declare function asMeant(text: string, src: Pick<Sources, 'docs' | 'index' | 'tools' | 'meant'>): Promise<Meant>;
/** A word no table has, read as the nearest one, is a guess about what was asked, whoever answers: kept for this message, and an answer to a question with that word in it says it and is never shown as known (assemble.ts). A slip in a word that only joins others changes nothing asked. */
export declare function guessedWords(m: Meant): Promise<void>;
