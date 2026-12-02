// A tool's own page on the website (solo.ts) has no Undo, no tabs and, on a phone, no Ctrl key: its result is offered
// with a Download button instead. The tools' messages are written for the app, so on that page the parts about Undo,
// Ctrl+Z and new tabs are left out (or said the page's way) rather than promising something the page does not have.

/** True while a tool's own page is on screen. */
export const onToolPage = () => typeof document !== 'undefined' && !!document.body?.classList.contains('solo');

/** A message as the tool page says it (empty when all of it was about Undo or tabs). */
export function forToolPage(msg: string): string {
  if (!msg) return msg;
  const out = msg
    // "(Ctrl+Z undoes it until you close the file)", "(also open as a new tab)"
    .replace(/\s*\([^)]*(?:Ctrl\+Z|\b[Uu]ndo|new tab)[^)]*\)/g, '')
    // "Fill in the form fills them; undo takes them away."
    .replace(/;\s*undo\b[^.]*/gi, '')
    .split(/(?<=[.?!])\s+/)
    .filter(s => !/Ctrl\+Z|\b[Uu]ndo\b|^It opened as a new tab|Save (each|the) file to keep it/.test(s))
    .map(s => s.replace(/\bopened as a new tab\b/g, 'is ready'))
    .join(' ')
    .trim();
  return out;
}
