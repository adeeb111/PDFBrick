// While a file is being imported, the reader's own "opened" line is held back and joined to the one line that ends
// the import (with See what came in), so an import says what happened once, not twice. Warnings are never held.
// A hold that is never ended (an import that broke off) lets go by itself after a while: nothing stays unsaid.

let held: { lines: string[]; since: number } | null = null;
const LONGEST = 60_000;

export function holdOpenedLines() { held = { lines: [], since: Date.now() }; }

/** Keeps a plain message back while an import is under way; false when it should be shown now. */
export function heldBack(message: string): boolean {
  if (!held) return false;
  if (Date.now() - held.since > LONGEST) return false;
  held.lines.push(message); return true;
}

/** Ends the hold and gives what was kept back. */
export function letGo(): string[] { const lines = held?.lines ?? []; held = null; return lines; }
