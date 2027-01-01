import type { Holds } from '../developmental/known';
export type Role = 'who' | 'what' | 'to' | 'with' | 'from' | 'place' | 'time' | 'long' | 'amount' | 'how' | 'why' | 'be' | 'about';
export type Kind = 'person' | 'thing' | 'place' | 'time' | 'length' | 'amount' | 'number' | 'quality' | 'clause';
/** `text`: as said, seen from the person ("my son"); `head`: its main word in plain form; `mods`: the other words that tell it
    from its like ("tomato" plants); `num` and `unit` for amounts and counts ("12 apples": 12, apple); `of`: whose it is;
    `is`: the plain name it stands for, once known ("he" -> "Carlos", "it" -> "the spare key"). */
export type Piece = {
    role: Role;
    kind: Kind;
    text: string;
    head: string;
    mods: string[];
    prep?: string;
    num?: number;
    unit?: string;
    of?: string;
    is?: string; /** guessed, not certain */
    guess?: boolean; /** known as this only with one of these words: Milan, of the Novaks */
    via?: string[];
};
/** `verb`: plain form with its particle ("pick up"), "be" for how something is, "have" for what one has. `span`: when it is so. */
export type Event = {
    id: number;
    turn: number;
    verb: string;
    span: 'was' | 'now' | 'next' | 'always';
    holds: Holds;
    pieces: Piece[]; /** the clause as said */
    said: string; /** whose word, when not the person's own */
    by?: string; /** the event this one took the place of, wholly or in one piece */
    instead?: number; /** with `instead`: how its own words said it, whatever the one it took the place of was */
    told?: 'might' | 'planned' | 'so'; /** no longer so: the id of what ended it */
    over?: number; /** clauses it hangs on: "if", "because", "when" */
    link?: {
        how: 'if' | 'because' | 'when' | 'but';
        to: number;
    }[];
};
export type Kept = {
    v: 1;
    turn: number;
    next: number;
    events: Event[];
};
export declare const nothingKept: () => Kept;
/** A clause as read, before it is kept. A question has exactly one of: `open` (which piece is asked for, with what is known of
    it: "which gate" is a place with head gate) or `yesNo`. */
export type Clause = Omit<Event, 'id' | 'turn' | 'instead' | 'told' | 'over' | 'link'> & {
    link?: {
        how: 'if' | 'because' | 'when' | 'but';
        to: number;
    }[];
    open?: Partial<Piece> & {
        role: Role;
        many?: boolean; /** of what: bottles of white */
        sort?: string;
        total?: boolean;
        most?: 1 | -1;
    };
    yesNo?: boolean; /** asks for it as it was before */
    before?: boolean;
    sure: number;
};
/** What came of a statement. `ask`: a short question back when it can't tell what is meant. */
export type Heard = {
    kept: Kept;
    took: Event[];
    changed: Event[];
    ask?: string;
};
/** An answer: short, the words to say, the events it rests on; `guess` when a step was only likely. null: nothing told bears on it.
    `unknown`: it is about something told, but this was never said. */
export type Told = {
    answer: string;
    text: string;
    because: number[];
    guess?: boolean;
    unknown?: boolean; /** worked out whole from what was told: no reading of the words stands against it */
    sum?: boolean;
    sure: number;
} | null;
export type Now = {
    now: Date;
    name?: string; /** the events the last answer rested on: what a correction right after it means */
    on?: readonly number[]; /** messages have come between what was told last and this one */
    quiet?: boolean; /** the last telling before this talk began */
    from?: number; /** it is read, not said to it: nobody speaks of himself there */
    read?: boolean;
};
/** How many numbers the finder turns a text, or a part of a long one, into. */
export declare const WIDE = 384;
