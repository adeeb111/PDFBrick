import { noun } from './ask';
/** Whether one thing is more of something than another ("bigger"), with the lines that say so; null when no chain of them leads from one to the other. */
export declare function stands(x: string, word: string, y: string): Promise<{
    holds: boolean;
    said: string;
    from: string;
} | null>;
export declare function than(q: string): Promise<{
    text: string;
    from: string;
} | null>;
type Noun = NonNullable<Awaited<ReturnType<typeof noun>>>;
/** Whether being the one rules out being the other: two kinds of one near thing do, in every meaning. What a person is never rules out what else they are. */
export declare const outRules: (a: Pick<Noun, 'w' | 'is' | 'kinds'>, b: Pick<Noun, 'w' | 'is' | 'kinds'>) => string | null;
export declare function shared(ks: readonly (string[] | undefined)[], near?: number): string | null;
export {};
