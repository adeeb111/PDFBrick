// Running a flow on a folder: the one runner behind watched folders (the tray runner), the command line and Studio's
// "Run on a folder". The files are taken into In/Processing/<run> (a rename: two runners never take one file), the
// flow runs, and the outputs and the moves of the originals are committed together (safe.ts). A run that stops part
// way leaves either everything done or nothing done:
//  - before its commit marker: its files go back into In and are run again next time;
//  - after it: the next start finishes the renames and the moves.
// A run is known to be alive by its heartbeat file; one that stopped beating (PDFBrick was killed) is taken back.
import { runFlow, type Review } from './run';
import { checkFile, type Probe } from './dryrun';
import { kindOf } from './kinds';
import { claim, clear, commit, freeName, hash, join, LIMITS, moveInto, recover, ALIVE, DONE, PROCESSING, REVIEW, type Disk, type Move } from './safe';
import type { BrickCtx } from './registry';
import type { Flow, Item, ModuleSource } from './types';

export interface FolderOptions {
  inDir: string;
  outDir: string;
  flow: Flow;
  modules?: ModuleSource;
  ctx: BrickCtx;
  /** Only these files (a watched folder's files that stopped changing); default every file there. */
  names?: string[];
  /** Hashes from the dry run: a file changed since then gets a fresh check, named in the notes. */
  hashes?: Record<string, string>;
  /** If any file fails, nothing is written and every file goes to Review. */
  allOrNothing?: boolean;
  probe?: Probe;
  /** The clock and how long a run may go without a heartbeat before it counts as stopped (tests shorten these). */
  now?: () => number;
  staleMs?: number;
  run?: string;
}
export interface FolderResult { run: string; wrote: string[]; review: Review[]; notes: string[]; stopped?: string; trace: Awaited<ReturnType<typeof runFlow>>['trace']; taken: string[]; recovered: string[] }

const HEART_MS = 30_000, GRACE_MS = 60_000, SEEN = '.seen';
export const newRun = () => `run-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
const plain = (n: string) => !n.startsWith('.') && !n.startsWith('~$') && !/\.reason\.txt$/i.test(n) && ![PROCESSING, DONE, REVIEW, 'Problems'].includes(n);

/** Files left by runs that stopped without finishing go back into In, to be run again. A run counts as stopped only
 *  when it is seen without a new heartbeat twice, at least a minute apart: a PC waking from sleep beats again within
 *  seconds, so a run that was only asleep is never taken from. */
export async function takeBack(d: Disk, inDir: string, now: number, staleMs: number): Promise<string[]> {
  const root = join(d, inDir, PROCESSING), back: string[] = [];
  const text = (p: string) => d.read(p).then(b => new TextDecoder().decode(b), () => '');
  for (const run of await d.list(root).catch(() => [] as string[])) {
    const dir = join(d, root, run);
    const beat = Number(await text(join(d, dir, ALIVE))) || 0;
    if (now - beat < staleMs) continue; /* another runner is working on these */
    const [seenBeat, seenAt] = (await text(join(d, dir, SEEN))).split('|').map(Number);
    if (seenBeat !== beat || !seenAt) { await d.write(join(d, dir, SEEN), new TextEncoder().encode(`${beat}|${now}`)).catch(() => undefined); continue; }
    if (now - seenAt < GRACE_MS) continue;
    for (const f of await d.list(dir).catch(() => [] as string[])) {
      if (f === ALIVE || f === SEEN) continue;
      const free = await freeName(d, inDir, f);
      await d.rename(join(d, dir, f), join(d, inDir, free)).then(() => back.push(free)).catch(() => undefined);
    }
    await clear(d, dir);
  }
  return back;
}

export async function runFolder(d: Disk, o: FolderOptions): Promise<FolderResult> {
  const now = o.now ?? Date.now, staleMs = o.staleMs ?? HEART_MS * 4, run = o.run ?? newRun();
  const notes: string[] = [], review: Review[] = [];
  // first finish what a stopped run committed, then take back what it had not
  const recovered = await recover(d, o.outDir);
  await takeBack(d, o.inDir, now(), staleMs);

  const proc = join(d, o.inDir, PROCESSING, run);
  await d.mkdir(join(d, o.inDir, PROCESSING)).catch(() => undefined);
  await d.mkdir(proc);
  const beat = () => d.write(join(d, proc, ALIVE), new TextEncoder().encode(String(now()))).catch(() => undefined);
  await beat();
  const timer = setInterval(() => { void beat(); }, HEART_MS);
  try {
    let names = (o.names ?? (d.files ? await d.files(o.inDir) : await d.list(o.inDir))).filter(plain);
    names = names.sort((a, b) => a.localeCompare(b, 'en', { numeric: true, sensitivity: 'base' })).slice(0, LIMITS.batchFiles);
    const taken: string[] = [];
    for (const n of names) {
      if (await d.isLink(join(d, o.inDir, n)).catch(() => true)) { notes.push(`${n}: a link to somewhere else, so it is left where it is`); continue; }
      if (await claim(d, o.inDir, n, run)) taken.push(n);
    }
    if (!taken.length) { await clear(d, proc); await tidy(d, o.inDir); return { run, wrote: [], review, notes, trace: [], taken, recovered }; }

    const items: Item[] = [];
    for (const [i, n] of taken.entries()) {
      const path = join(d, proc, n);
      // read again when a brick needs it, not held: 1,000 photos are not kept in memory at once
      const read = () => d.read(path);
      const head = await read();
      const it: Item = { id: `${run}:${i}`, name: n, kind: kindOf(n, head.subarray(0, 8)), size: head.length, read, sources: [{ file: n }], losses: [] };
      if (o.hashes?.[n] && o.hashes[n] !== await hash(head)) {
        const fresh = await checkFile(it, o.probe ?? {});
        notes.push(`${n}: changed since the dry run; checked again: ${fresh.mark === 'full' ? 'reads fully' : fresh.why.join('; ')}`);
      }
      items.push(it);
    }

    const r = await runFlow(o.flow, items, o.ctx, o.modules);
    notes.push(...r.notes);
    review.push(...r.review);
    const inReview = new Set(review.flatMap(x => x.files));
    const userStop = r.stopped === 'stopped by you';

    let outputs = r.outputs, wrote: string[] = [];
    if (r.stopped && !userStop) {
      // a required brick found nothing, or a must-pass check failed: nothing is written, every file goes to Review
      for (const n of taken) if (!inReview.has(n)) { review.push({ files: [n], why: r.stopped }); inReview.add(n); }
      outputs = [];
    } else if (o.allOrNothing && review.length) {
      for (const n of taken) if (!inReview.has(n)) { review.push({ files: [n], why: 'not written: another file failed, and this flow is all or nothing' }); inReview.add(n); }
      outputs = [];
    }

    const moves: Move[] = [];
    const used = new Set(outputs.flatMap(x => x.sources.map(s => s.file)));
    for (const n of taken) {
      if (inReview.has(n)) moves.push({ from: join(d, proc, n), dir: join(d, o.inDir, REVIEW) });
      // stopped by you: what was not done goes back into In, untouched
      else if (userStop && !used.has(n)) moves.push({ from: join(d, proc, n), dir: o.inDir });
      else moves.push({ from: join(d, proc, n), dir: join(d, o.inDir, DONE) });
    }
    // a run that was asleep long enough may have had its files taken back by another runner: then it writes nothing,
    // and what is still its own goes back too, to be run once more (never written twice)
    const lost: string[] = [];
    for (const n of taken) if (!await d.exists(join(d, proc, n))) lost.push(n);
    if (lost.length) {
      for (const n of taken) if (!lost.includes(n)) await moveInto(d, join(d, proc, n), o.inDir).catch(() => undefined);
      await clear(d, proc);
      return { run, wrote: [], review: [], notes: [...notes, `${lost.join(', ')}: taken back by another runner while this one was paused; nothing written, the files run again`], stopped: 'paused too long', trace: r.trace, taken: [], recovered };
    }
    const files = await Promise.all(outputs.map(async x => ({ name: x.name, bytes: await x.read() })));
    wrote = await commit(d, o.outDir, run, files, moves);
    // the reason beside each file in Review (written after: a lost reason file is not a lost file)
    for (const rv of review) for (const f of rv.files) await d.write(join(d, o.inDir, REVIEW, `${f}.reason.txt`), new TextEncoder().encode(`${rv.why}\r\n`)).catch(() => undefined);
    await clear(d, proc);
    await tidy(d, o.inDir);
    return { run, wrote, review, notes, stopped: r.stopped, trace: r.trace, taken, recovered };
  } catch (e) {
    // something unexpected: this run's files go back into In untouched, to be run again
    for (const f of await d.list(proc).catch(() => [] as string[])) if (f !== ALIVE && f !== SEEN) await moveInto(d, join(d, proc, f), o.inDir).catch(() => undefined);
    await clear(d, proc).catch(() => undefined);
    throw e;
  } finally {
    clearInterval(timer);
  }
}

/** Processing is taken away when no run is using it. */
async function tidy(d: Disk, inDir: string) {
  const p = join(d, inDir, PROCESSING);
  if (!(await d.list(p).catch(() => ['?'])).length) await d.remove(p).catch(() => undefined);
}

/** Puts the files in Review back into the folder, to be run again (their reason files go). Returns their names. */
export async function retryReview(d: Disk, inDir: string): Promise<string[]> {
  const rv = join(d, inDir, REVIEW), back: string[] = [];
  const all = d.files ? await d.files(rv).catch(() => [] as string[]) : await d.list(rv).catch(() => [] as string[]);
  for (const f of all) {
    if (/\.reason\.txt$/i.test(f)) continue;
    const at = await moveInto(d, join(d, rv, f), inDir).catch(() => null);
    if (at) { back.push(at); await d.remove(join(d, rv, `${f}.reason.txt`)).catch(() => undefined); }
  }
  await d.remove(rv).catch(() => undefined); /* only when empty */
  return back;
}

/** Moves a file into Review with its reason (used by runners for files they refuse before a run). */
export async function toReview(d: Disk, inDir: string, name: string, why: string) {
  const at = await moveInto(d, join(d, inDir, name), join(d, inDir, REVIEW));
  if (at) await d.write(join(d, inDir, REVIEW, `${at}.reason.txt`), new TextEncoder().encode(`${why}\r\n`)).catch(() => undefined);
}
