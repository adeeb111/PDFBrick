// What the readers of Office 97 to 2003 files give back, and how they say a password: on its own, so that the readers can
// run where there is no window (old-office.ts makes today's files of what is written as something else, with the page's help).
export class Locked extends Error { constructor() { super('it is protected with a password: open it in Office and save it without one'); } }
/** The new file, and what the old one had that is not in it. */
export interface Old { bytes: Uint8Array; left: string[] }
