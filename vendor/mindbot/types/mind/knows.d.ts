import { type ReadModel } from './read-model';
/** The sentences nearest to a question, thing by thing, the nearest thing last. */
export declare function nearest(question: string, m: ReadModel): string[];
/** The answer from what MindBot knows, where it is sure of it. */
export declare function known(question: string, m: ReadModel): Promise<{
    text: string;
    from: string;
} | null>;
