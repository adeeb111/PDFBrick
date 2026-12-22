// Windows paths: as people write them, and as they are compared. The app's own lists hold a path as the disk gives it, with
// Windows' long-path start (\\?\C:\Docs, \\?\UNC\server\share); a dialog, Explorer and people write it without.

const LONG = /\\\\\?\\(UNC\\)?/gi;
/** A path, or words with paths in them, as people write it: without Windows' long-path start. */
export const plainPath = (s: string) => s.replace(LONG, (_m, unc?: string) => (unc ? '\\\\' : ''));
/** Two spellings of one path are the same here: the long-path start, the way of the slashes and the case aside. */
export const pathKey = (p: string) => plainPath(p.replace(/\//g, '\\')).replace(/\\/g, '/').toLowerCase();
