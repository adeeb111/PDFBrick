/** `note` notes who was named, for a later "he" or "she"; `keep` keeps what it says, null when it can't be kept after all. Nothing is noted or kept yet. */
export declare function learnedStep(text: string, onlyRule?: boolean): Promise<{
    note(): void;
    keep?(): Promise<{
        text: string;
        why: string;
    } | null>;
} | null>;
