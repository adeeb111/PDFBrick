/** Said for one another. The first of a row is no better than the rest. */
export declare const ALIKE: string[][];
/** Giver's side, then getter's: "gave it to Ana" is "Ana got it". */
export declare const TURNED: string[][];
/** After these a holder has less of it, and after those more. */
export declare const LESS: Set<string>;
export declare const MORE: Set<string>;
/** Says what there is of it to begin with. */
export declare const STOCK: Set<string>;
/** Putting a thing somewhere: it is there after. */
export declare const PUTS: Set<string>;
/** Going somewhere: one is there after. */
export declare const GOES: Set<string>;
/** Of these one has one at a time, so a new one ends the old and another one means no. */
export declare const ONE_PLACE: Set<string>;
/** Leaving a job, a group or a place for good. */
export declare const ENDS: Set<string>;
/** What an event that comes to nothing is asked with. */
export declare const HELD: Set<string>;
/** An occasion or a plan has its time in any of these. */
export declare const TIMED: Set<string>;
/** Words for how much one is paid or pays. */
export declare const PAYS: Set<string>;
export declare const EARNS: Set<string>;
export declare const MONEY: Set<string>;
/** Lengths of time, in minutes. */
export declare const MINUTES: Map<string, number>;
/** What is short, early or small on the thing measured: "faster" is the least time. */
export declare const LEAST: Set<string>;
export declare const MOST: Set<string>;
/** Asked by a kind, what the answer is measured in: "how old". */
export declare const MEASURE_UNITS: Record<string, string[]>;
/** Not working any more, in one word: for "what is broken?". */
export declare const BROKEN: Set<string>;
/** After these a thing doesn't work. */
export declare const DOWN: Set<string>;
/** Units written the same for one and for many. */
export declare const SAME_FORM: Set<string>;
/** Verbs that say something is over or there, not that it begins. */
export declare const OVER: Set<string>;
/** How something is when it is over. */
export declare const OVER_NOW: Set<string>;
/** Verbs that tell how long something is. */
export declare const LASTS: Set<string>;
/** Verbs that share one amount out evenly. */
export declare const SPLITS: Set<string>;
/** Going somewhere without staying: a trip changes nothing about where one lives or works. */
export declare const TRIPS: Set<string>;
/** Verbs that put one thing in another's place. */
export declare const TRADES: Set<string>;
/** Verbs after which the thing itself is there no more. */
export declare const GONE: Set<string>;
/** Verbs after which one no longer has the thing. */
export declare const LOSES: Set<string>;
/** Verbs for how things stand with somebody, not for what they do ("what does she do?"). */
export declare const STATE_VERBS: ReadonlySet<string>;
