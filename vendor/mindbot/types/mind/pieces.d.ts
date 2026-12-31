import type { Clause, Kind, Now, Piece } from './event';
/** Loads what reading these texts needs. */
export declare function ready(...texts: string[]): Promise<void>;
/** Whether two words are of one kind ("red", "blue"), so that one can take the other's place. */
export declare const oneKind: (a: string, b: string) => boolean;
/** Whether a noun is an animal. */
export declare const isLiving: (w: string) => boolean;
/** What kind of thing a noun is, as far as the tables tell. */
export declare const kindOfWord: (w: string) => Kind | '';
export type Sort = 'day' | 'clock' | 'date' | 'part';
/** The words that only say that what follows is the name. */
export declare const NAMES_IT: ReadonlySet<string>;
type NP = {
    a: number;
    b: number;
    piece: Piece;
    det?: string;
    owner?: string; /** "Ben's" with nothing after it */
    bare?: boolean;
    join?: boolean;
    label?: boolean;
    names?: boolean;
};
export declare function baseAdj(w: string): {
    head: string;
    mods: string[];
};
type Group = {
    goesOn?: boolean;
    a: number;
    b: number;
    verb: string;
    aux: string[];
    past: boolean;
    modal?: string;
    neg: boolean;
    passive: boolean;
    ing: boolean;
    perfect: boolean;
    order: boolean; /** the subject between the helping verb and the verb */
    subj?: NP; /** where or whose that subject is: "my aunt in Rome" */
    inner?: {
        prep: string;
        np: NP;
    };
};
type Part = {
    rel?: number;
    told?: NP;
    from: number;
    to: number;
    g?: Group;
    link?: 'if' | 'because' | 'when' | 'but' | 'and' | 'said' | 'so';
    shared: boolean;
};
export declare const LINK: Record<string, Part['link']>;
export declare const addsNothing: (w: string) => boolean;
export declare function clauses(text: string, now: Now): Clause[];
/** Which sort of time a time piece tells: two of the same sort can take each other's place. */
export declare function timeSort(p: Piece): Sort | '';
export {};
