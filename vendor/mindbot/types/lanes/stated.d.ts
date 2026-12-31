import type { Clause } from '../mind/event';
/** Whether a message states something (and asks and orders nothing). One read as an order by its form states only what somebody
 *  named does ("Mark drives a van"): in "extract pages 2-5" the doing word looks like a thing that pages. */
export declare function states(text: string): Promise<boolean>;
/** Whether a message only orders something: nobody is told of in it, so nothing of it is kept as told. */
export declare function ordered(text: string): Promise<boolean>;
/** Whether every part of a sentence is an order: nobody is named before what is to be done. `cs`: its parts, already read. */
export declare const orders: (cs: Clause[], text: string) => boolean;
