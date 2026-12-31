export interface Prop {
    id: string;
    /** relations of the packages: "-name" when the thing asked about is its second part */ rel?: string[];
    /** fields of education/world */ fields?: string[];
    need: string;
    may?: string;
    /** "{s}" the thing, "{v}" what is kept of it */ say: string;
    no?: string;
    /** asked the other way round: "{v}" what was given, "{s}" the things that have it */ back?: string;
    /** what the things are, or what is given back, when the question names it: "which river flows through London" */ kinds?: string;
    /** the last word of a value stands for it: "yen", "Darwin" */ tail?: true;
    /** goes both ways: France borders Spain, so Spain borders France */ both?: true;
    /** changes now and then: said with the year it was checked */ asOf?: true;
    /** one thing has one, so another is a plain no */ one?: true;
}
export declare const PROPS: Prop[];
/** Words that compare: which way, and what of a thing they go by, the first a kind of thing has. */
export declare const SIZES: Record<string, [1 | -1, string]>;
export declare const ODD_FORMS: Record<string, string>;
/** Another name for a kind of thing. */
export declare const KIND_NAMES: Record<string, string>;
export declare const PLACES: Set<string>;
/** Kinds whose things have names of their own, said with capitals. */
export declare const NAMED_KINDS: Set<string>;
/** Said with "the" before their name. */
export declare const WITH_THE: RegExp;
export declare const ORDER: string[];
/** Kinds that come in an order, and the relation that holds it. */
export declare const IN_ORDER: Record<string, string>;
/** Words of asking that say nothing of what is asked. */
export declare const ASKING: Set<string>;
export declare const LISTING: RegExp;
export declare const IN_A_ROW: RegExp;
export declare const ROMAN: RegExp;
export declare const SAYS_ROMAN: RegExp;
/** Asked outright for a number as a Roman numeral, or for one of its own. */
export declare const TO_ROMAN: RegExp;
/** The words a question about how a number is written may have beside the number: any other word ("aqueducts", "survive") means the Romans are asked about. */
export declare const ROMAN_ASKED: Set<string>;
export declare const MEANS: RegExp;
/** Somebody spoken of, in a message that asks nothing: "I use the euro". */
export declare const SOMEBODY: RegExp;
export declare const ASKS: RegExp;
export declare const NEXT_TO: RegExp;
export declare const MINE: RegExp;
/** Of a relation "centre of": the first is the second's centre (else the second is the first's). */
export declare const IS_THE: Set<string>;
/** Relations of the packages read by a reader of their own, or that say nothing on their own. */
export declare const NOT_BY_NAME: Set<string>;
export declare const YES_NO: RegExp;
/** A name written in capitals only. */
export declare const ALL_CAPS: RegExp;
export declare const MILLION: RegExp;
/** Several things and one verb: "the Danube and the Rhine flows through". */
export declare const VERB_AFTER: RegExp;
export declare const VERB_OF_MANY: Record<string, string>;
