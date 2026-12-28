// Windows paths: as people write them, and as they are compared. The app's own lists hold a path as the disk gives it, with
// Windows' long-path start (\\?\C:\Docs, \\?\UNC\server\share); a dialog, Explorer and people write it without.

import { onLinux } from './system';
const LONG = /\\\\\?\\(UNC\\)?/gi;
/** A path, or words with paths in them, as people write it: without Windows' long-path start. */
export const plainPath = (s: string) => s.replace(LONG, (_m, unc?: string) => (unc ? '\\\\' : ''));
const real = new Map<string, string>();
/** The real path of one written another way, as the disk gave it (native.ts fileKey, asked when a file is opened or saved). */
export function realPath(p: string, is: string) { if (p === is) real.delete(p); else real.set(p, is); }
/** Two spellings of one path are the same here: the long-path start, the way of the slashes and the case aside. (On Linux a \ is a
 *  letter, and a link, .. or // makes another spelling: the real path, once the disk has told it.) */
export const pathKey = (p: string) => onLinux() ? real.get(p) ?? p : plainPath(p.replace(/\//g, '\\')).replace(/\\/g, '/').toLowerCase();
/** A path's letters as they are compared: Report.pdf and report.pdf are one file on Windows and two on Linux. */
export const pathCase = (p: string) => (onLinux() ? p : p.toLowerCase());
