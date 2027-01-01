import type { Sources } from './chat';
import type { Place } from './brain/one';
import type { Act, Doer } from './brain/judge';
import { type Order } from './imperative';
/** Whether a message asks what something is. */
export declare const definition: (text: string) => boolean;
/** A command typed as it is ("$ grep -i total *"): run as typed by the app's shell, with its own limits; one that changes something waits for the yes, as any other. An app without a shell says so. */
export declare function typedLine(text: string, src: Sources): Promise<Act | null>;
/** The order a message gives, or null: the one word on that (brain/one.ts). What MindBot does itself (forget, take away, remind) is in `order`; without one it is something to be done, by whoever can. To remember is to tell, and to be shown something is to ask. */
export declare function orderGiven(text: string): Promise<{
    order: Order | null;
} | null>;
/** What the app can do about an order, each found and none of it begun: a command of its own that fits, and what it measures of trouble. What each hands back runs it: a command that looks is run, one that changes something waits for the yes. */
export declare const carriers: (text: string) => Doer[];
/** What the app knows now, for the gate (brain/one.ts): what it measures when trouble is asked about, what it works out from its own records, and what its commands that look read, by their name or by what they mean. Nothing here acts. */
export declare const app: Place;
