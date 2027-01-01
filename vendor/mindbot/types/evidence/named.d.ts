import { type Ask } from './ask';
import { Words } from './rank';
/** Loads what weighing the names in these texts needs. */
export declare function readyNames(a: Ask, texts: readonly string[]): Promise<void>;
/** Whether a line gives an amount that can be the one asked for, for a reader that takes a line by the kind of value it holds. */
export declare function amountOf(q: string, now: Date, texts: readonly string[]): Promise<(line: string) => boolean>;
/** What the one amount a reply gives is called on the paper it is from, when that is another thing than was asked for: the rent, where the salary is; or, as `total`, what the whole
 *  paper comes to, where a payment of its own was asked and the paper never speaks of it. A sum of several stands on no line. */
export declare function calledOther(q: string, now: Date, said: string, /** its own line, as handed in with it */ quoted: readonly string[], /** every line of the paper, read only when that line is of another thing or does not have it */ paper: () => Promise<readonly string[]>): Promise<{
    name: string;
    total?: true;
} | undefined>;
/** The name an amount stands under when that is not what the question asks for; undefined when it is, or when it has no name. */
export declare function underOther(a: Ask, text: string, n: number | undefined, W: Words): string | undefined;
