import type { MindBot } from '../index';
import type { Reply, Sources } from '../chat-types';
import type { Library } from '../library/open';
import * as Games from './games';
import * as Guides from './guides';
import { type Card, type Learned } from './encyclopedia';
export * from './games';
export { guideFrom, type Guide, type Step } from './guides';
export { libraryFolder, openLibrary, type Card, type Given, type Learned, type Related } from './encyclopedia';
/** What to draw. */
export type Screen = {
    show: 'guide';
    guide: Guides.Shown;
} | {
    show: 'game';
    game: Games.View;
} | {
    show: 'card';
    card: Card;
} | {
    show: 'reply';
    reply: Reply;
};
/** What Buddy keeps between starts; plain JSON, given to `keep` each time it changes. */
export interface Kept {
    guide?: Guides.Place; /** the open guide itself, when the chat made it */
    made?: Guides.Guide;
    game?: Games.State; /** the side MindBot plays */
    mine?: Games.Side; /** looked up on `day` */
    looked?: {
        day: string;
        topics: string[];
    }; /** facts said on days before, newest last */
    said?: string[];
    today?: {
        day: string;
        learned: Learned;
    };
}
export interface Options {
    bot: Pick<MindBot, 'respond'>;
    library?: () => Promise<Library | null>; /** the app's guides */
    guides?: () => Promise<Guides.Guide[]>;
    kept?: Kept;
    keep?: (k: Kept) => void | Promise<void>;
    level?: Games.Level; /** how long MindBot may think over a move, ms */
    thinks?: number;
    now?: () => Date;
}
export declare class Buddy {
    private readonly k;
    private readonly o;
    private open;
    constructor(o: Options);
    private get day();
    private kept;
    private save;
    /** A message, typed or heard. With a guide open, "next", "back", "resume" and "step 4" move in it; all else is answered by the chat. */
    say(text: string, src: Sources): Promise<Screen>;
    /** The guides there are to choose from. */
    guides(): Promise<{
        id: string;
        title: string;
        steps: number;
    }[]>;
    /** Opens a guide at its first step; the one that was left open goes on where it was. Null when there is no such guide. */
    openGuide(id: string): Promise<Guides.Shown | null>;
    /** "next", "back", "resume" for the open guide; null when none is open or the words are about something else. */
    guide(said: string): Promise<Guides.Shown | null>;
    closeGuide(): Promise<void>;
    /** A new game. The person is side 1 and starts, unless `first` is false. */
    newGame(game: string, first?: boolean): Promise<Games.View>;
    /** The board as it stands; null when no game was begun. */
    game(): Games.View | null;
    /** The move that was touched, by its id, and MindBot's answer to it. `ok` is false when it is not allowed: the board is as it was. */
    touch(move: string): Promise<{
        ok: boolean;
        game: Games.View; /** MindBot's own move, to show it moving */
        mine?: Games.Move;
    } | null>;
    private answer;
    /** What was learned today: one fact, where it is from and why it matters; the same all day, and never one said before. */
    today(): Promise<Learned | null>;
}
