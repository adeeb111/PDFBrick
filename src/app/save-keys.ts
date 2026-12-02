// What Ctrl+S and Ctrl+Shift+S do (Cmd on a Mac), kept apart from the page so it can be tested on its own.

export type SaveKey = 'save' | 'saveas-dialog' | 'saveas-menu' | null;

/** Ctrl/Cmd+S saves. Ctrl/Cmd+Shift+S is Save as, as everywhere on Windows (it once saved over the original,
 *  PB-R1-003): the desktop app asks where; in the browser a save is a download, so Save as opens the Save as menu
 *  (PDF, Word, PowerPoint, Excel) when one is on screen, as the button does (round 1, WEBSPACES-6), and otherwise
 *  falls back to Save as itself. Any other key: null. */
export function saveShortcut(e: { key: string; ctrlKey: boolean; metaKey: boolean; shiftKey: boolean }, ctx: { desktop: boolean; menuShown: boolean }): SaveKey {
  if (!(e.ctrlKey || e.metaKey) || e.key.toLowerCase() !== 's') return null;
  if (!e.shiftKey) return 'save';
  return !ctx.desktop && ctx.menuShown ? 'saveas-menu' : 'saveas-dialog';
}
