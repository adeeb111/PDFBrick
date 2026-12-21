// PDFBrick's Terminal as MindBot's shell hook for Ask (Host.run and Host.catalog, and the screen's shell): the one
// engine Ask's Do, Auto and the planner run the app's features with, the person's own Terminal (runLine). A line
// that changes something is run only after the person's yes for that exact line (MindBot's `run:` offer); one asked
// for from MindBot's worker (the bridge, which answers reads only) may only look.
import { BUILTINS } from '../terminal/sh';

import type { ShellRun } from 'mindbot/door';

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

/** The catalog (the Terminal's, with its window commands), made once and kept for 10 minutes: each tool's settings are
 *  read by starting it, too slow for every question. None where the Terminal cannot load (no window). */
let kept: { at: number; list: Promise<import('../terminal/terminal').CatalogEntry[]> } | null = null;
export function askCatalog(): Promise<import('../terminal/terminal').CatalogEntry[]> {
  if (!kept || Date.now() - kept.at > 10 * 60_000) kept = { at: Date.now(), list: import('../terminal/terminal').then(m => m.shellCatalog({ window: true })).catch(() => [] as import('../terminal/terminal').CatalogEntry[]) };
  return kept.list;
}

/** What a whole line needs, by the Terminal's catalog (needsOfLine): for the screen's and the door's shell. */
export const askNeedsOf = async (command: string) => needsOfLine(command, await askCatalog());

/** Runs a line in the person's Terminal. `looks`: only a line whose every command only reads (the worker's calls). */
export async function askRun(command: string, o: { signal?: AbortSignal; looks?: boolean; id?: string } = {}): Promise<ShellRun> {
  if (o.signal?.aborted) return { exit: 130, out: 'stopped' };
  if (o.looks && needsOfLine(command, await askCatalog()) === 'act') return { exit: 1, out: 'this line changes something: it runs only when the person presses it and says yes' };
  const r = await (await import('../terminal/terminal')).runLine(command);
  const out = `${r.out}${r.err && r.out && !r.out.endsWith('\n') ? '\n' : ''}${r.err}`;
  const data = dataOf(r.out);
  return { exit: r.code, out, ...(data ? { data } : {}) };
}
