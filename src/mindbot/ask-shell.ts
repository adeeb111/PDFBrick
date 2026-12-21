// PDFBrick's Terminal as MindBot's shell hook for Ask (Host.run and Host.catalog, and the screen's shell): the one
// engine Ask's Do, Auto and the planner run the app's features with, the person's own Terminal (runLine). A line
// that changes something is run only after the person's yes for that exact line (MindBot's `run:` offer); one asked
// for from MindBot's worker (the bridge, which answers reads only) may only look.
import { BUILTINS } from '../terminal/sh';

import type { ShellRun } from 'mindbot/agents';

/** The command words of a line (the first word of each part of a pipe or a list). */
const commandsOf = (line: string) => line.split(/\|\||&&|[|;&\n]/).map(p => p.trim().replace(/^(?:\w+=\S*\s+)*/, '').split(/\s+/)[0]).filter(Boolean);
/** JSON lines in what a command printed, as its data: one object, or several as a list. */
function dataOf(out: string): ShellRun['data'] {
  const rows = out.split('\n').filter(l => /^\s*[[{]/.test(l)).map(l => { try { return JSON.parse(l) as unknown; } catch { return undefined; } }).filter(x => x !== undefined);
  if (!rows.length) return undefined;
  return rows.length === 1 && rows[0] && typeof rows[0] === 'object' && !Array.isArray(rows[0]) ? rows[0] as Record<string, unknown> : rows;
}

/** What a whole line needs, as the Terminal reads it (Shell.needsOf): act when any of its commands changes something
 *  (by the catalog), when it writes into a folder of files (> /mnt/…, tee /mnt/…, a path on the PC), or when a command
 *  is not one the shell knows; else look. A line that writes only in ~ only looks. */
export function needsOfLine(command: string, cat: { name: string; needs: string }[]): 'look' | 'act' {
  const needs = new Map(cat.map(c => [c.name, c.needs]));
  if (commandsOf(command).some(w => needs.get(w) === 'act' || (!needs.has(w) && !BUILTINS[w]))) return 'act';
  if (/(?:>>?|\btee(?:\s+-a)?)\s*["']?(?:\/mnt\/|\/files\/|[A-Za-z]:[\\/]|\\\\)/.test(command)) return 'act';
  return 'look';
}

/** The catalog (the Terminal's, with its window commands), kept by the Terminal (shellCatalog). Its error is not
 *  hidden: a planner with no catalog says so. */
export const askCatalog = () => import('../terminal/terminal').then(m => m.shellCatalog({ window: true }));

/** What a whole line needs, by the Terminal's catalog (needsOfLine): for the screen's and the door's shell. */
export const askNeedsOf = async (command: string) => needsOfLine(command, await askCatalog());

/** A full path on the PC in a line (as Ask's planner fills a file from the folders Ask reads, `\\?\` and all), as
 *  the person's Terminal reaches it: the file is read and lent to the Terminal for this line only, as a read-only
 *  /mnt folder (mounts.ts lend), and the line names it there. It is not opened as a tab: a check or a look on a file
 *  leaves the person's tabs as they were (open names it to open it). The Terminal reads backslashes as escapes and
 *  sees only open files and mounted folders, so such a line could not run before. A path that can't be read stays as
 *  it is, and the command says why. `back` takes the lent files back once the line has run. */
export async function reachable(line: string): Promise<{ line: string; back: () => void }> {
  const re = /(["'])((?:\\\\\?\\)?[A-Za-z]:\\[^"'\n]+?)\1|((?:\\\\\?\\)?[A-Za-z]:\\[^\s"'|;&<>()]+)/g;
  const found = [...line.matchAll(re)];
  if (!found.length) return { line, back: () => undefined };
  const [{ readPaths }, { lend }, { shellEscape }] = await Promise.all([import('../app/native'), import('../terminal/mounts'), import('../terminal/sh')]);
  const named = new Map<string, string>(), backs: (() => void)[] = [];
  for (const m of found) {
    const path = (m[2] ?? m[3]).replace(/^\\\\\?\\/, '');
    if (named.has(path)) continue;
    const [f] = await readPaths([path], true);
    if (!f) continue;
    const cut = path.lastIndexOf('\\'), l = lend(path.slice(0, cut), path.slice(cut + 1), f.bytes);
    backs.push(l.back); named.set(path, l.at);
  }
  return {
    line: line.replace(re, (all, _q: string, quoted?: string, bare?: string) => { const n = named.get((quoted ?? bare ?? '').replace(/^\\\\\?\\/, '')); return n ? shellEscape(n) : all; }),
    back: () => backs.forEach(b => b()),
  };
}

/** Runs a line in the person's Terminal. `looks`: only a line whose every command only reads (the worker's calls). */
export async function askRun(command: string, o: { signal?: AbortSignal; looks?: boolean; id?: string } = {}): Promise<ShellRun> {
  if (o.signal?.aborted) return { exit: 130, out: 'stopped' };
  if (o.looks && needsOfLine(command, await askCatalog()) === 'act') return { exit: 1, out: 'this line changes something: it runs only when the person presses it and says yes' };
  const at = await reachable(command);
  const r = await (await import('../terminal/terminal')).runLine(at.line).finally(at.back);
  const out = `${r.out}${r.err && r.out && !r.out.endsWith('\n') ? '\n' : ''}${r.err}`;
  const data = dataOf(r.out);
  return { exit: r.code, out, ...(data ? { data } : {}) };
}
