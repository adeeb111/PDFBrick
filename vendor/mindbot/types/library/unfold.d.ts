export interface Unfolded {
    inner: string; /** the question itself, once that is known */
    then(answer: string): string;
}
/** What a question has to know first, or null when it asks about what it names. */
export declare function unfold(q: string, /** the names in it, small letters */ names?: readonly string[]): Unfolded | null;
