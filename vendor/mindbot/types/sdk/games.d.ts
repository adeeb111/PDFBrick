export type Side = 1 | 2;
export interface Move {
    id: string; /** squares it goes through, first to last; one for a piece put down */
    path: number[]; /** squares whose piece it takes */
    takes?: number[];
}
export interface State {
    game: string; /** row by row from the top left; 0 is empty */
    cells: number[];
    turn: Side; /** moves played */
    n: number;
    last?: Move;
}
export interface View {
    game: string;
    name: string;
    rows: number;
    cols: number; /** each square's piece: whose it is, and whether it was crowned */
    cells: {
        side: 0 | Side;
        king?: true;
    }[];
    turn: Side;
    moves: Move[];
    last?: Move;
    over: boolean;
    winner: 0 | Side; /** the squares that won it */
    line?: number[]; /** said under the board */
    text: string;
}
/** The games there are. */
export declare const games: () => {
    id: string;
    name: string;
}[];
/** A new game. Side 1 starts. */
export declare const newGame: (game: string) => State;
/** Everything to draw. `you`: the person's side, for the words under the board. */
export declare function view(s: State, you?: Side): View;
/** The game after a move; null when that move is not allowed now (a touch on the wrong square): nothing changed. */
export declare function play(s: State, move: string): State | null;
export type Level = 'easy' | 'normal' | 'hard';
/** MindBot's move for the side whose turn it is; null when the game is over. It looks further ahead until its time is up (`ms`). */
export declare function pickMove(s: State, o?: {
    level?: Level;
    ms?: number; /** a number from 0 to 1, for a game that can be played again the same way */
    random?: () => number;
}): Move | null;
