type Heard = [string, (forget: boolean) => void][];
export declare function listen(name: string, heard: Heard): BroadcastChannel | null;
/** How many times telling or hearing the other tabs failed. */
export declare const tabTrouble: () => number;
export declare function tell(name: string, heard: Heard, key: string, forget: boolean): void;
export {};
