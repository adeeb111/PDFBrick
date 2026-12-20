export declare const CODE_ASKED: RegExp;
/** The words of a question about a novel */
export declare const NOVEL_ASKED: RegExp;
/** A question a studied subject works out (subject/ask.ts): a dependency, a layer, amounts compared, two things side by side */
export declare const SUBJECT_ASKED: RegExp;
/** A question about what is in your own files or records, or what you paid (lanes/search.ts): with no file anywhere,
 *  nothing else can answer it. Never how to do something, why, or an error pasted in: those have answers of their own. */
export declare const ABOUT_FILES: (t: string) => boolean;
/** A question about commands: it says so, or names an everyday command. */
export declare const EVERYDAY_WORDS: string[];
/** A question for the built-in Linux command guide (lanes/search.ts command()). */
export declare const linuxy: (q: string) => boolean;
/** A question about the Stoics: only that one reads the Stoic texts (lanes/search.ts). */
export declare const STOICAL: RegExp;
