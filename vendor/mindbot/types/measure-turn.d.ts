import type { Reply, Sources } from "./chat";
/** True when a message complains of what the app measures: in words of trouble, or surely one of the app's own problems. It is then about how that is now,
 *  whatever a file says with the same words ("Press it when the PC is slow"). */
export declare function complains(text: string): Promise<boolean>;
export declare function measuredTurn(text: string, src: Sources, note: (s: string) => void, last?: boolean): Promise<Reply | null>;
