/** What a question is wrapped in: "can you tell me", "do you know". */
export declare const POLITE: RegExp;
/** The question itself, out of what it is wrapped in: "tell me the capital of France" speaks of the one writing no more than "what is the capital of France" does. "Remind me to call Ben" is no question, nor is "I don't know Anna". */
export declare const unwrapped: (text: string) => string;
/** The sorter: whether a message speaks of the one writing. "World War I" and "Elizabeth I" are names; where "I" after a name can be either it is `unsure`, and
 *  everybody is asked (brain/plan.ts), never only the one or the other. Read here once, for every part that has to know. */
export declare function sorted(asTyped: string): 'mine' | 'not' | 'unsure';
/** Whose money a question is about, read off who does what in it (the grammar, mind/pieces.ts) and what the words are (WordNet): somebody else's when a person, or
 *  people together, spend, earn or owe it and the one writing has no part in it. What somebody asks to be paid ("what did the plumber charge") is the writer's own. */
export declare function whoseOf(text: string): Promise<'you' | 'other'>;
