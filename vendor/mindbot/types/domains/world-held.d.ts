/** Fields that hold for a thing itself and are never passed down to its kinds: a place, a use, a part, what it is called. */
export declare const ITS_OWN: RegExp;
/** Fields that say something of other things than the one the line is of. */
export declare const OF_OTHERS: RegExp;
/** Fields that say what a thing has. */
export declare const HAS: RegExp;
/** Fields that say where a thing is. */
export declare const WHERE: RegExp;
/** Fields that say what a thing is for, or does. */
export declare const USED: RegExp;
/** Fields that say how a thing is, the ones "is it cold" asks. */
export declare const BEING: RegExp;
/** Fields that say what a thing does or can do, the ones "can it bark" asks. */
export declare const DOING: RegExp;
/** What the words of a definition after its noun say of the thing: "a tool for cutting", "an animal with wings", "made of glass". */
export declare const AFTER_NOUN: readonly [string, RegExp][];
/** Words that ask where a thing is. */
export declare const ASKS_WHERE: RegExp;
/** The kind of amount a property is, beside those of amount-words.ts. */
export declare const MEASURED_IN: Record<string, string>;
/** Other words a sentence says a count by; "a+b" needs both near the figure. */
export declare const COUNTED_BY: Record<string, string>;
/** The verb a sentence says an event by, where the event has a noun of its own. */
export declare const DONE: Record<string, string>;
/** A figure beside these is of more or less than the thing itself, unless they are asked for. */
export declare const OTHER_SCOPE: RegExp;
/** The words of degree a height, a length is told by in a sentence. */
export declare const DEGREE: readonly ['', 'er', 'est'];
