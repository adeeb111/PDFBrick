// pdfbrick run FLOW.brickflow FOLDER|FILE … [-o FOLDER] [--dry-run] [--json] [--all-or-nothing] [--retry] [--with MODULE.brickmodule]
// A folder runs as a watched folder does: its files are taken into Processing, the results are written to -o (or
// FOLDER\Results), and each original moves to Done or, with its reason, to Review. Files named one by one are only
// read: their results go to -o (or beside them), all or none. Exit codes: 0 done, 1 something went to Review or the
// run stopped, 2 the command line or the flow file was wrong.
import './builders';
import { flowFromText, versionOf } from './flowfile';
import { dryRun, type DryRun } from './dryrun';
import { appProbe } from './probe';
import { retryReview, runFolder } from './folder';
import { runFlow } from './run';
import { commit, hash, join } from './safe';
import { appDisk } from './app-disk';
import { kindOf } from './kinds';
import type { Flow, Item } from './types';
import type { BrickCtx } from './registry';

export interface BricksJob { flags: string[]; paths: string[]; withs: string[]; out?: string | null }
type Say = (s: string) => void;
const MARK = { full: '✓', partial: '◐', none: '✕' } as const;

/** A bar of ten for a share: ▰▰▰▱▱▱▱▱▱▱ */
export const bar = (n: number, of: number) => { const k = of ? Math.round((n / of) * 10) : 0; return '▰'.repeat(k) + '▱'.repeat(10 - k); };

export function dryRunText(d: DryRun): string[] {
  const total = d.files.length, lines = [
    `${MARK.full} reads fully  ${bar(d.counts.full, total)} ${d.counts.full}`,
    `${MARK.partial} best effort  ${bar(d.counts.partial, total)} ${d.counts.partial}`,
    `${MARK.none} can't read   ${bar(d.counts.none, total)} ${d.counts.none}`,
    '',
  ];
  for (const f of d.files) lines.push(`${MARK[f.mark]} ${f.name}${f.why.length ? `: ${f.why.join('; ')}` : ''}`);
  lines.push('');
  for (const b of d.bricks) lines.push(`${b.index + 1}. ${b.label}: ${b.nothing ? `nothing to do${b.required ? ' (required: the run will stop)' : ''}` : `${b.takes} file${b.takes === 1 ? '' : 's'}`}`);
  for (const s of d.suggestions) lines.push(`suggestion: ${s}`);
  for (const n of d.notes) lines.push(`note: ${n}`);
  if (d.willStop) lines.push(`will stop: ${d.willStop}`);
  return lines;
}

export async function runBricksCli(job: BricksJob, readWith: (i: number) => Promise<Uint8Array>, say: Say, warn: Say): Promise<number> {
  const json = job.flags.includes('--json'), dry = job.flags.includes('--dry-run'), allOrNothing = job.flags.includes('--all-or-nothing'), retry = job.flags.includes('--retry');
  const report: Record<string, unknown> = {};
  let flow: Flow;
  const modules = new Map<string, Flow>();
  try {
    flow = flowFromText(new TextDecoder().decode(await readWith(0)));
    if (flow.kind !== 'brickflow') throw new Error('this is a folded brick (.brickmodule): run a .brickflow that uses it');
    for (let i = 1; i < job.withs.length; i++) {
      const text = new TextDecoder().decode(await readWith(i)), m = flowFromText(text);
      modules.set(`${m.name}@${await versionOf(text)}`, m);
    }
  } catch (e) { warn(`${(e as Error).message}`); return 2; }
  const mods = (n: string, v: string) => modules.get(`${n}@${v}`);

  const d = appDisk();
  let seq = 0;
  const ctx: BrickCtx = { log: s => { if (!json) say(s); }, stop: { now: false }, id: () => `c${seq++}` };
  const folders: string[] = [], files: string[] = [];
  for (const p of job.paths) { try { await d.files(p); folders.push(p); } catch { files.push(p); } }
  let code = 0;

  for (const dir of folders) {
    const out = job.out ?? join(d, dir, 'Results');
    await d.mkdir(out).catch(() => undefined);
    // --retry: what is in Review goes back into the folder first, to be run again
    if (retry && !dry) { const back = await retryReview(d, dir); if (back.length && !json) say(`back from Review: ${back.join(', ')}`); }
    if (dry) {
      const names = (await d.files(dir)).filter(n => !n.startsWith('.') && !n.startsWith('~$'));
      const items = names.map((n, i): Item => ({ id: `d${i}`, name: n, kind: kindOf(n), size: 0, read: () => d.read(join(d, dir, n)), sources: [{ file: n }], losses: [] }));
      const r = await dryRun(flow, items, appProbe, mods);
      if (json) report[dir] = r; else { say(`— ${dir} (dry run: nothing is moved or written)`); dryRunText(r).forEach(say); }
      if (r.willStop || r.counts.none) code = Math.max(code, 1);
      continue;
    }
    const r = await runFolder(d, { inDir: dir, outDir: out, flow, modules: mods, ctx, allOrNothing, probe: appProbe });
    if (json) report[dir] = { wrote: r.wrote, review: r.review, notes: r.notes, stopped: r.stopped ?? null, trace: r.trace };
    else {
      say(`— ${dir}: ${r.taken.length} file${r.taken.length === 1 ? '' : 's'} taken`);
      r.notes.forEach(say);
      r.wrote.forEach(w => say(`wrote ${join(d, out, w)}`));
      r.review.forEach(v => warn(`to Review: ${v.files.join(', ')}: ${v.why}`));
      if (r.stopped) warn(`stopped: ${r.stopped}`);
    }
    if (r.review.length || r.stopped) code = Math.max(code, 1);
  }

  if (files.length) {
    const items: Item[] = [];
    for (const [i, p] of files.entries()) {
      const b = await d.read(p), name = p.split(/[\\/]/).pop()!;
      items.push({ id: `f${i}`, name, kind: kindOf(name, b.subarray(0, 8)), size: b.length, read: async () => b, sources: [{ file: name }], losses: [] });
    }
    if (dry) {
      const r = await dryRun(flow, items, appProbe, mods);
      if (json) report.files = r; else dryRunText(r).forEach(say);
      if (r.willStop || r.counts.none) code = Math.max(code, 1);
    } else {
      const r = await runFlow(flow, items, ctx, mods);
      const out = job.out ?? files[0].replace(/[\\/][^\\/]*$/, '');
      let wrote: string[] = [];
      const failed = r.review.length || r.stopped;
      if (!(allOrNothing && failed) && !(r.stopped && r.stopped !== 'stopped by you')) {
        // all or none: a full disk or an unplugged drive leaves no half of the results
        wrote = await commit(d, out, `run-${Date.now().toString(36)}-${await hash(new TextEncoder().encode(files.join('|'))).then(h => h.slice(0, 6))}`,
          await Promise.all(r.outputs.map(async o => ({ name: o.name, bytes: await o.read() }))));
      }
      if (json) report.files = { wrote, review: r.review, notes: r.notes, stopped: r.stopped ?? null, trace: r.trace };
      else {
        r.notes.forEach(say);
        wrote.forEach(w => say(`wrote ${join(d, out, w)}`));
        r.review.forEach(v => warn(`not done: ${v.files.join(', ')}: ${v.why}`));
        if (r.stopped) warn(`stopped: ${r.stopped}`);
        if (allOrNothing && failed) warn('nothing was written: a file failed and --all-or-nothing was given');
      }
      if (failed) code = Math.max(code, 1);
    }
  }
  if (json) say(JSON.stringify(report));
  return code;
}
