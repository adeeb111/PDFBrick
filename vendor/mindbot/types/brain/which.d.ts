/** The word of the question that says which one is meant, and the one that stands in its place in what was found: ["pottery", "yoga"]; nothing when it may be the same thing. A word that is said anywhere in it, or in another word of the same meaning, is no other thing. */
export declare function anotherOne(text: string, said: string, value?: string, now?: Date): Promise<[string, string] | undefined>;
/** Whether a question names what was found does not, in that word or another: the birthday of the plumber, where only the day of a visit was told, or the blue bicycle where the red one was. What is done with it, and what kind of thing is asked for, are not it: "what did we pay for gas" is met by the gas bill. */
export declare function namesMore(text: string, said: string, now?: Date): Promise<boolean>;
/** Whether a question is about the person who asks it: "what do I drive", "how much is my rent"; not "tell me how much the rent is". */
export declare function ofTeller(text: string, now?: Date): Promise<boolean>;
/** Whether a telling is about somebody the question does not name: "my brother pays $900 rent", asked for the rent. */
export declare function somebodyElses(text: string, said: string, now?: Date): Promise<boolean>;
