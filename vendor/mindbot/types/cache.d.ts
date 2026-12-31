export interface Cache {
    name: string;
    bytes(): number;
    shed(): void;
    cap?(hi: number, lo: number): void;
}
export declare function registerCache(c: Cache): void;
/** bytes one cache holds (0 when its module was never loaded), or all of them */
export declare function cacheBytes(name?: string): number;
/** lets one cache go, or all of them together */
export declare function shedCache(name?: string): void;
/** caps a cache, now or when it loads */
export declare function capCache(name: string, hi: number, lo: number): void;
export declare function onTurnEnd(f: () => void): void;
/** What the app's commands that only look gave while one message is answered, by the app's own `run`: asked once, however many readers
    want it. Null: still under way. Let go when the next message starts (chat.ts). */
export declare let looksNow: WeakMap<object, Map<string, import("./host").ShellRun | null>>;
export declare const newLooks: () => void;
export declare function turnEnded(): void;
