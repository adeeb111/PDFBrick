import type { Want } from '../evidence/ask';
/** What "big" can mean of each sort of thing. `name`: a name nothing is known of. */
export declare const BIG: Record<'place' | 'name' | 'paper' | 'thing', [string, Want][]>;
/** The property a measure of src/domains/amount-words.ts is looked up by, where its own name is not the everyday one. */
export declare const CALLED: Record<string, [string, Want]>;
/** Nouns that are a value themselves: "is my rent higher" compares the rent, not how high a thing stands. */
export declare const VALUE: RegExp;
/** Words of taste: no source has a fact for them. */
export declare const TASTE: RegExp;
/** Verbs whose amounts of one person add up over time ("how much did I spend"). */
export declare const ADDS_UP: RegExp;
/** What a verb of a life or a paper asks for, as the thing it is called by: "where does she live" asks her home. By what is wanted: a place, a day, a person. */
export declare const NOUN_OF: Record<string, Partial<Record<Want, string>>>;
/** Places too wide to be the one somebody lives in: that place is found first, then what it lies in. */
export declare const WIDE_PLACE: RegExp;
