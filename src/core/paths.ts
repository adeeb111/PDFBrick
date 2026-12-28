// Windows paths: as people write them, and as they are compared. The app's own lists hold a path as the disk gives it, with
// Windows' long-path start (\\?\C:\Docs, \\?\UNC\server\share); a dialog, Explorer and people write it without.

import { onLinux } from './system';
const LONG = /\\\\\?\\(UNC\\)?/gi;
/** A path, or words with paths in them, as people write it: without Windows' long-path start. */
export const plainPath = (s: string) => s.replace(LONG, (_m, unc?: string) => (unc ? '\\\\' : ''));
/** Two spellings of one path are the same here: the long-path start, the way of the slashes and the case aside. (On Linux a path has one
 *  spelling: a \ is a letter there.) */
export const pathKey = (p: string) => onLinux() ? p : plainPath(p.replace(/\//g, '\\')).replace(/\\/g, '/').toLowerCase();
/** A path's letters as they are compared: Report.pdf and report.pdf are one file on Windows and two on Linux. */
export const pathCase = (p: string) => (onLinux() ? p : p.toLowerCase());
