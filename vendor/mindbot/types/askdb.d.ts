/** A value kept under a name, or null. */
export declare function kvGet<T>(key: string): Promise<T | null>;
/** Keeps a value under a name; `cap` is how much of localStorage it may use when IndexedDB cannot be opened. */
export declare function kvSet(key: string, value: unknown, cap?: number): Promise<void>;
export declare function kvDel(key: string): Promise<void>;
