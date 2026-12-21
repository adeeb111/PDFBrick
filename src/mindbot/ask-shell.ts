// PDFBrick's Terminal as MindBot's shell hook for Ask (Host.run and Host.catalog, and the screen's shell): the one
// engine Ask's Do, Auto and the planner run the app's features with, the person's own Terminal (runLine). A line
// that changes something is run only after the person's yes for that exact line (MindBot's `run:` offer); one asked
// for from MindBot's worker (the bridge, which answers reads only) may only look.
import { BUILTINS } from '../terminal/sh';

import type { ShellRun } from 'mindbot';

/** The command words of a line (the first word of each part of a pipe or a list). */
const commandsOf = (line: string) => line.split(/\|\||&&|[|;&\n]/).map(p => p.trim().replace(/^(?:\w+=\S*\s+)*/, '').split(/\s+/)[0]).filter(Boolean);
/** JSON lines in what a command printed, as its data: one object, or several as a list. */
function dataOf(out: string): ShellRun['data'] {
  const rows = out.split('\n').filter(l => /^\s*[[{]/.test(l)).map(l => { try { return JSON.parse(l) as unknown; } catch { return undefined; } }).filter(x => x !== undefined);
  if (!rows.length) return undefined;
  return rows.length === 1 && rows[0] && typeof rows[0] === 'object' && !Array.isArray(rows[0]) ? rows[0] as Record<string, unknown> : rows;
}

/** The catalog (the Terminal's, with its window commands). */
export async function askCatalog() { return (await import('../terminal/terminal')).shellCatalog({ window: true }); }

/** What a whole line needs, by the Terminal's own catalog: it acts when any of its commands acts, or is not one the
 *  Terminal knows (a pipe or a script can act though its first command only looks). */
export async function askNeedsOf(command: string): Promise<'look' | 'act'> {
  const cat = new Map((await askCatalog()).map(c => [c.name, c.needs]));
  return commandsOf(command).some(w => cat.get(w) === 'act' || (!cat.has(w) && !BUILTINS[w])) ? 'act' : 'look';
}

/** Runs a line in the person's Terminal. `looks`: only a line whose every command only reads (the worker's calls). */
export async function askRun(command: string, o: { signal?: AbortSignal; looks?: boolean } = {}): Promise<ShellRun> {
  if (o.signal?.aborted) return { exit: 130, out: 'stopped' };
  if (o.looks && await askNeedsOf(command) === 'act') return { exit: 1, out: 'This changes something: it runs only when the person presses it and says yes' };
  const r = await (await import('../terminal/terminal')).runLine(command);
  const out = `${r.out}${r.err && r.out && !r.out.endsWith('\n') ? '\n' : ''}${r.err}`;
  const data = dataOf(r.out);
  return { exit: r.code, out, ...(data ? { data } : {}) };
}
