// pdfbrick run FLOW.brickflow FOLDER|FILE … [-o FOLDER] [--dry-run] [--json] [--all-or-nothing] [--retry] [--with MODULE.brickmodule]
// A folder runs as a watched folder does: its files are taken into Processing, the results are written to -o (or
// FOLDER\Results), and each original moves to Done or, with its reason, to Review. Files named one by one are only
// read: their results go to -o (or beside the first), all or none. Exit codes: 0 done, 1 something went to Review or
// the run stopped, 2 the command line or the flow file was wrong. With --json, one JSON object is always printed.
import './builders';
import { expand, flowFromText, versionOf } from './flowfile';
import { dryRun, type DryRun } from './dryrun';
import { appProbe } from './probe';
import { isInput, itemsAt, newRun, retryReview, runFolder } from './folder';
import { origin, runFlow } from './run';
import { commit, GRACE_MS, inProcessing, isReason, join, recover, REVIEW, type Committed, type Disk } from './safe';
import { appDisk } from './app-disk';
import { plainWhy } from '../workflow/steps';
import type { BrickStep, Flow, Item } from './types';
import type { BrickCtx } from './registry';

export interface BricksJob { flags: string[]; paths: string[]; withs: string[]; out?: string | null }
type Say = (s: string) => void;
/** A run an AI app asked for: `ask` puts it to the person before anything is read or moved, `name` gives a result the name
 *  it may have (cli.rs for_ai_name). */
export interface ForAi { ask(name: string, steps: BrickStep[]): Promise<'yes' | 'no' | 'silent'>; name(n: string): Promise<string> }
const MARK = { full: '✓', partial: '◐', none: '✕' } as const;
/** The folder a file is in, as typed. */
export const parent = (p: string) => p.replace(/[\\/][^\\/]*$/, '');
const files = (n: number) => `${n} file${n === 1 ? '' : 's'}`;

/** A bar of ten for a share: ▰▰▰▱▱▱▱▱▱▱ */
export const bar = (n: number, of: number) => { const k = of ? Math.round((n / of) * 10) : 0; return '▰'.repeat(k) + '▱'.repeat(10 - k); };

function dryRunText(d: DryRun): string[] {
  const total = d.files.length, lines = [
    `${MARK.full} reads fully  ${bar(d.counts.full, total)} ${d.counts.full}`,
    `${MARK.partial} best effort  ${bar(d.counts.partial, total)} ${d.counts.partial}`,
    `${MARK.none} can't read   ${bar(d.counts.none, total)} ${d.counts.none}`,
    '',
  ];
  for (const f of d.files) lines.push(`${MARK[f.mark]} ${f.name}${f.why.length ? `: ${f.why.join('; ')}` : ''}`);
  lines.push('');
  for (const b of d.bricks) lines.push(`${b.index + 1}. ${b.label}: ${b.nothing ? `nothing to do${b.required ? ' (required: the run will stop)' : ''}` : files(b.takes)}`);
  for (const s of d.suggestions) lines.push(`suggestion: ${s}`);
  for (const n of d.notes) lines.push(`note: ${n}`);
  if (d.willStop) lines.push(`will stop: ${d.willStop}`);
  return lines;
}

/** `env`: what OCR and reading pages need (the app's renderer). */
export async function runBricksCli(job: BricksJob, readWith: (i: number) => Promise<Uint8Array>, say: Say, warn: Say, env: Pick<BrickCtx, 'renderer'> = {}, forAi?: ForAi): Promise<number> {
  const has = (f: string) => job.flags.includes(f), json = has('--json'), dry = has('--dry-run'), allOrNothing = has('--all-or-nothing'), retry = has('--retry');
  const report: Record<string, unknown> = {}, modules = new Map<string, Flow>(), mods = (n: string, v: string) => modules.get(`${n}@${v}`);
  let flow: Flow, code = 0, steps: BrickStep[];
  try {
    flow = flowFromText(new TextDecoder().decode(await readWith(0)));
    if (flow.kind !== 'brickflow') throw new Error('this is a folded brick (.brickmodule): run a .brickflow that uses it');
    for (let i = 1; i < job.withs.length; i++) {
      const text = new TextDecoder().decode(await readWith(i)), m = flowFromText(text);
      if (m.kind !== 'brickmodule') throw new Error(`${job.withs[i]} is not a folded brick (.brickmodule)`);
      modules.set(`${m.name}@${await versionOf(text)}`, m);
    }
    steps = expand(flow, mods).steps;
  } catch (e) { if (json) say(JSON.stringify({ error: plainWhy(e) })); warn(plainWhy(e)); return 2; }

  if (forAi) { const a = await forAi.ask(flow.name, steps); if (a !== 'yes') { say(JSON.stringify({ declined: a })); return 1; } }

  const d = forAi ? { ...appDisk(), resultName: forAi.name } : appDisk();
  let seq = 0;
  const ctx: BrickCtx = { ...env, log: s => { if (!json) say(s); }, stop: { now: false }, id: () => `c${seq++}` };
  /** One folder, or the files: what goes wrong is said (and is in the JSON), and the next one still runs. */
  const part = async (key: string, work: () => Promise<void>) => {
    try { await work(); } catch (e) { code = 1; const why = plainWhy(e); if (json) report[key] = { error: why }; warn(`${key}: ${why}`); }
  };
  const dryReport = async (key: string, list: Item[]) => {
    const r = await dryRun(flow, list, appProbe, mods);
    if (json) report[key] = r; else dryRunText(r).forEach(say);
    if (r.willStop || r.counts.none) code = 1;
  };
  const recovered = (r: Committed[]) => { if (!json) for (const c of r) if (c.made.length) say(`finished from a run that had stopped${c.flow ? ` (${c.flow})` : ''}: ${c.made.join(', ')}`); };
  const { folders, single } = await sorted(d, job.paths);
  /** The signed PDFs among the files a run is given, and, after it, the results that no longer carry their signatures. */
  const signedOf = async (paths: string[]) => { const { looksSigned } = await import('../inspect/looks-signed'), m = new Map<string, Uint8Array>(); for (const p of paths) if (/\.pdf$/i.test(p)) { const b = await d.read(p).catch(() => null); if (b && looksSigned(b)) m.set(p.replace(/^.*[\\/]/, ''), b); } return m; };
  const lost = async (signed: Map<string, Uint8Array>, made: Record<string, string[]>, out: string) => {
    const said: string[] = [];
    if (signed.size) for (const [n, from] of Object.entries(made)) { const was = from.flatMap(f => signed.get(f) ?? []), now = was.length ? await d.read(join(d, out, n)).catch(() => null) : null; const why = now && await (await import('../inspect/doc-tests')).signatureLost(was, now); if (why) said.push(`${n}: ${why}`); }
    if (!json) said.forEach(warn);
    return said;
  };

  for (const dir of folders) await part(dir, async () => {
    const out = job.out ?? join(d, dir, 'Results');
    if (dry) {
      const names = (await d.files(dir)).filter(isInput), paths = names.map(n => join(d, dir, n));
      // --retry: what is in Review would run too
      if (retry) { const rv = join(d, dir, REVIEW); for (const n of (await d.files(rv).catch(() => [] as string[])).filter(isInput)) { const p = join(d, rv, n); if (!(n.endsWith('.reason.txt') && isReason(new TextDecoder().decode(await d.read(p))))) paths.push(p); } }
      if (!json) say(`— ${dir} (dry run: nothing is moved or written)`);
      await dryReport(dir, await itemsAt(d, paths));
      return;
    }
    await d.files(dir).catch(e => { throw new Error(`the folder cannot be read: ${plainWhy(e)}`); });
    if (!job.out && !await d.exists(out)) await d.mkdir(out);
    const back = retry ? await retryReview(d, dir) : [];
    if (back.length && !json) say(`back from Review: ${back.join(', ')}`);
    const go = () => runFolder(d, { inDir: dir, outDir: out, flow, modules: mods, ctx, allOrNothing, probe: appProbe });
    const signed = await signedOf((await d.files(dir)).filter(isInput).map(n => join(d, dir, n)));
    let r = await go(), held = await inProcessing(d, dir);
    /* a run that was ended (the PC turned off, the program closed) left files: once it is sure, they are run now */
    if (!r.taken.length && held.quiet) {
      if (!json) say(`${files(held.files)} in Processing from a run that seems to have stopped: making sure for a minute…`);
      await new Promise(done => setTimeout(done, GRACE_MS + 500));
      r = await go(); held = await inProcessing(d, dir);
    }
    /* (named here by each file, with what it became) */
    const from: Record<string, string[]> = {}; for (const [n, made] of Object.entries(r.made)) for (const x of made) (from[x] ??= []).push(n);
    const warnings = await lost(signed, from, out);
    if (json) report[dir] = { out, warnings, taken: r.taken, processing: held.files, wrote: r.wrote, made: r.made, back: r.back, review: r.review, notes: r.notes, stopped: r.stopped ?? null, recovered: r.recovered, trace: r.trace };
    else {
      const review = new Set(r.review.flatMap(v => v.files)).size, done = r.taken.length - review - r.back.length;
      say(`— ${dir}: ${files(Math.max(0, done))} done${review ? `, ${review} to Review` : ''}`);
      if (held.files) warn(`${files(held.files)} in Processing: another run has ${held.files === 1 ? 'it' : 'them'}. If that run was ended, start this again in three minutes to run ${held.files === 1 ? 'it' : 'them'}.`);
      recovered(r.recovered);
      r.notes.forEach(say);
      r.wrote.forEach(w => say(`wrote ${join(d, out, w)}`));
      r.review.forEach(v => warn(`to Review: ${v.files.join(', ')}: ${v.why}`));
      if (r.stopped) warn(`stopped: ${r.stopped}`);
    }
    if (r.review.length || r.stopped || r.recovered.some(c => c.waiting)) code = 1;
  });

  if (single.length) await part('files', async () => {
    const list = await itemsAt(d, single);
    if (dry) return dryReport('files', list);
    const out = job.out ?? parent(single[0]);
    if (!job.out && !json && new Set(single.map(p => parent(p).toLowerCase())).size > 1) say(`the files are from several folders: all results go to ${out} (-o FOLDER picks another)`);
    const before = await recover(d, out);
    recovered(before);
    const r = await runFlow(flow, list, ctx, mods), failed = r.review.length > 0 || !!r.stopped || !r.outputs.length;
    // all or none: a full disk or an unplugged drive leaves no half of the results
    const c = r.stopped || (allOrNothing && failed) ? null : await commit(d, out, newRun(), r.outputs.map(o => ({ name: o.name, read: o.read, from: origin(o) })), { flow: flow.name });
    const warnings = await lost(await signedOf(single), c?.from ?? {}, out);
    const wrote = c?.made ?? [], idle = r.untouched.map(u => u.name);
    if (json) report.files = { warnings, wrote: wrote.map(w => join(d, out, w)), made: c?.from ?? {}, review: r.review, untouched: idle, notes: [...r.notes, ...c?.problems ?? []], stopped: r.stopped ?? null, recovered: before, trace: r.trace };
    else {
      [...r.notes, ...c?.problems ?? []].forEach(say);
      wrote.forEach(w => say(`wrote ${join(d, out, w)}`));
      r.review.forEach(v => warn(`not done: ${v.files.join(', ')}: ${v.why}`));
      if (idle.length) warn(`no brick in this flow works on ${idle.join(', ')}`);
      if (r.stopped) warn(`stopped: ${r.stopped}; nothing was written`);
      else if (!c) warn('nothing was written: a file failed and --all-or-nothing was given');
    }
    if (failed || idle.length || c?.waiting) code = 1;
  });
  if (json) say(JSON.stringify(report));
  return code;
}

/** The paths typed, as folders and files. (cli.rs has checked that each is there.) */
async function sorted(d: Disk, paths: string[]) {
  const folders: string[] = [], single: string[] = [];
  for (const p of [...new Set(paths)]) {
    const up = p.replace(/[\\/][^\\/]*[\\/]*$/, ''), name = p.split(/[\\/]/).filter(Boolean).pop()!;
    /* a file is in its folder's list of files; a folder whose list cannot be read is still a folder, and says so when run */
    const isFile = await d.files(p).then(() => false, () => d.files(up).then(l => l.includes(name), () => false));
    (isFile ? single : folders).push(p);
  }
  return { folders, single };
}
