// The editions of PDFBrick (Windows, Linux, PDFBrick Web, the Raspberry Pi) are one program. What an edition does
// differently is said here by its start file (src/main.ts, pi/main.ts) and read where it matters, so shared code never
// asks which edition it is in, and a change to it reaches them all.
export interface Edition {
  /** A small touch screen: a page is shown whole across, and a new drawing is the size of the screen. */
  small: boolean;
  /** Tools this edition does not have, never listed: a ribbon's by name, a part as `part:make`, Draw's as `draw:chart`,
   *  a way to share as `share:pc`. */
  leftOut: Set<string>;
}
export const edition: Edition = { small: false, leftOut: new Set() };
