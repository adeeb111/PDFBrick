import type { Doc } from './find';
import type { Here } from './here';
import type { Reply, Sources } from './chat-types';
/** The open file as every other file is handed over, with its lines. */
export declare function openFile(h: Here): Promise<Doc>;
/** Nothing found in a file that was pointed at, by whichever reader says so: said of that file. */
export declare const notInIt: (r: Reply, src: Sources) => Reply;
/** The question and the files it is asked of. */
export declare function inView(text: string, src: Sources): Promise<{
    text: string;
    src: Sources;
}>;
