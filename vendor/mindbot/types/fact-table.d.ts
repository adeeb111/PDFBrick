import type { Item } from './contracts';
import { PageTable, type Engine, type Part } from './page-table';
import type { Pair, Shown } from './names';
import type { ProseClaim } from './developmental/paragraphs';
export { TOLD_KINDS, stood, type Part, type Engine } from './page-table';
/** One fact as kept: an Item, the source it came from (`src`, the key a forget uses). */
export interface FactRow extends Item {
    engine: Engine;
    src: string;
    /** v1: the line the fact was read from, and the file's name */
    evidence?: string;
    file?: string;
    /** v1: which reader wrote it, when not store.ts ('knowledge': knowledge.ts, rows of spreadsheets, who is whose,
     *  places). Each reader replaces only its own rows of a source; a forget of the source takes them all. */
    via?: 'knowledge';
}
/** Pages per engine. */
export declare const BUCKETS = 256;
export declare const pageOf: (engine: Engine | 'study', src: string) => string;
export declare const STUDY_HEADS = "facts.study.heads";
/** What study read in one file (stages/scholar-learned.ts), as rows of the table: one for the file itself (`head`: the
 *  revision read, and whether it teaches nothing at it) and one for each claim, kept whole. In the page of its source,
 *  so a forget of the file takes them with its other rows. */
export interface StudyRow extends Item {
    src: string;
    study: {
        head?: true;
        refused?: true;
        blocked?: true;
        claim?: ProseClaim;
        line?: {
            where: string;
            text: string;
            n?: number;
        };
        name?: string;
        modified?: number;
        read?: number;
        total?: number;
        field?: Pair;
        fields?: number;
        ties?: Shown['ties'];
        title?: string;
    };
}
/** The fact table in one namespace, on the table's pages (page-table.ts): the engines' rows by source, and what study
 *  read in files. Holds only its index in memory; every read goes to the store. Throws when there is no store to read
 *  (plain Node without one): callers keep what they have for the session. */
export declare class FactTable extends PageTable<FactRow> {
    /** Every row of an engine that holds now, one page at a time; `fn` returning false stops. Nothing read stays in
     *  memory. `replaced`: the rows of the version before too (what it was before, what changed). */
    scan(engine: Engine, fn: (r: FactRow) => boolean | void, o?: {
        replaced?: boolean;
    }): void;
    rows(engine: Engine): FactRow[];
    /** The rows of one source that hold now (one page read for each engine asked). */
    ofSource(src: string, engine?: Engine): FactRow[];
    /** The rows of one source from its version before the one read now: what it said before. */
    before(src: string, engine?: Engine): FactRow[];
    /** Every source with rows . */
    sources(engine?: Engine): string[];
    /** Puts in place the rows of these sources, for one engine: what each source had before goes in the same change
     *  (a source with no rows given loses all it had). The new generation. */
    replaceSources(engine: Engine, bySource: Map<string, FactRow[]>, via?: FactRow['via']): number;
    /** A source changed: what it says now becomes what it said before (marked replaced, kept one version back), ready
     *  for the rows of its new version. Rows of an older version still kept go. How many rows were marked. */
    retire(src: string, engine?: Engine): number;
    /** Every row of one source, from what study read in it too. How many went. */
    forget(src: string): number;
    /** What study kept of one file: its head row and its claims (one page read). */
    studyOf(src: string): StudyRow[];
    /** Puts in place what study kept of these files, as one change: the rows given (none: the file's go). The heads
     *  are worked out again when next read (study-table.ts keeps them as it writes). */
    setStudy(bySrc: Map<string, StudyRow[]>): number;
    /** Every row of one engine (or all). */
    clear(engine?: Part): number;
    /** Rows whose relation holds every word of `label` ("rent" finds "monthly rent"), and, given `about`, whose subject
     *  is it. Read a page at a time. */
    find(engine: Engine, label: string, about?: string): FactRow[];
}
/** A label read into words: lower case, punctuation and the joins of an engine's names ("monthly-rent") as spaces. */
export declare const words: (s: string) => string[];
