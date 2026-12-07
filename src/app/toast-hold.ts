// While a file is being imported, the reader's own "opened" line is held back and joined to the one line that ends
// the import (with See what came in), so an import says what happened once, not twice. Warnings are never held.
// Each import has its own hold: one started while another runs takes the plain lines from then on, and each gives
// back only its own. A hold that is never ended (an import that broke off) shows what it kept by itself after a while.

export interface Hold { lines: string[]; timer: number; done: boolean }
const open: Hold[] = [];
const LONGEST = 60_000;

/** Starts holding back the plain lines of one import. `show` puts lines on screen if the hold is never ended. */
export function holdOpenedLines(show: (lines: string[]) => void): Hold {
  const h: Hold = { lines: [], timer: 0, done: false };
  h.timer = setTimeout(() => { const lines = letGo(h); if (lines.length) show(lines); }, LONGEST) as unknown as number;
  open.push(h);
  return h;
}

/** Keeps a plain message back for the newest import under way; false when none is (it is shown now). */
export function heldBack(message: string): boolean {
  const h = open[open.length - 1]; if (!h) return false;
  h.lines.push(message); return true;
}

/** Ends one import's hold and gives back what it kept (once; a hold already ended gives nothing). */
export function letGo(h: Hold | undefined): string[] {
  if (!h || h.done) return [];
  h.done = true; clearTimeout(h.timer);
  const i = open.indexOf(h); if (i >= 0) open.splice(i, 1);
  return h.lines;
}
