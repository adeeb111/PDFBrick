import * as I from './ip';
type Out = {
    text: string;
    note: string;
} | null;
/** An answer, or null when the question isn't one of these. */
export declare function askNet(raw: string, routes?: I.Route[]): Out;
/** What the readers above leave: a value that cannot be right, an IPv6 address written long or short, a speed or an amount asked for, one unit in another. */
export declare function netRest(raw: string): Out;
export {};
