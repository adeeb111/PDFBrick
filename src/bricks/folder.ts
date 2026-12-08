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
import { claim, commit, freeName, hash, join, LIMITS, moveInto, recover, ALIVE, DONE, PROCESSING, REVIEW, type Disk, type Move } from './safe';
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

const HEART_MS = 30_000, GRACE_MS = 60_000, SEEN = '.seen', SEALED = '.sealed', TAKEN = '.taken';
/** Empties a run's folder of its own bookkeeping (heartbeat, seen) and removes it when nothing else is left. A file
 *  of the person's that is still there (a move that failed) is never deleted: the folder stays, and the next start
 *  takes the file back into In. */
async function clearRun(d: Disk, dir: string) {
  for (const f of await d.list(dir).catch(() => [] as string[])) if (f === ALIVE || f === SEEN) await d.remove(join(d, dir, f)).catch(() => undefined);
  await d.remove(dir).catch(() => undefined);
}

/** A quick fingerprint of a file's bytes (two FNV-1a sums), to notice that a file changed between two reads of it in
 *  one run. Not a guard against someone who means to fool it: they could change the folder's files anyway. */
function sameFile(b: Uint8Array): string {
  let a = 0x811c9dc5, c = 0x01000193 ^ b.length;
  for (let i = 0; i < b.length; i++) { a = Math.imul(a ^ b[i], 0x01000193); c = Math.imul(c ^ b[b.length - 1 - i], 0x01000193); }
  return `${(a >>> 0).toString(16)}${(c >>> 0).toString(16)}`;
}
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
    /* taken in one step (a rename of the folder): a run that wakes and seals its folder at the same moment cannot also
       have it */
    const mine = `${dir}${TAKEN}`;
    if (!await d.rename(dir, mine).then(() => true, () => false)) continue;
    for (const f of await d.list(mine).catch(() => [] as string[])) {
      if (f === ALIVE || f === SEEN) continue;
      const free = await freeName(d, inDir, f);
      await d.rename(join(d, mine, f), join(d, inDir, free)).then(() => back.push(free)).catch(() => undefined);
    }
    await clearRun(d, mine);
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
    if (!taken.length) { await clearRun(d, proc); await tidy(d, o.inDir); return { run, wrote: [], review, notes, trace: [], taken, recovered }; }

    const items: Item[] = [];
    const tooBig: string[] = [];
    for (const [i, n] of taken.entries()) {
      const path = join(d, proc, n);
      /* a file over the size limit is refused before it is read at all (where the disk can tell its size) */
      const size = d.size ? await d.size(path).catch(() => -1) : -1;
      if (size > LIMITS.fileBytes) { review.push({ files: [n], why: `${n}: larger than ${Math.round(LIMITS.fileBytes / 1048576)} MB, the limit` }); tooBig.push(n); continue; }
      const head = await d.read(path), fingerprint = sameFile(head);
      // read again when a brick needs it, not held: 1,000 photos are not kept in memory at once. Each new read must be
      // the same file as the one taken: a file changed while the flow runs fails, never mixes two versions
      const read = async () => { const b = await d.read(path); if (b.length !== head.length || sameFile(b) !== fingerprint) throw new Error(`${n} changed while the flow was running`); return b; };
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

    // the files are sealed for this run before anything is written: its folder is renamed in one step. A runner taking
    // back a stopped run renames that folder too, so only one of the two can ever have them; a run that was asleep long
    // enough to lose them writes nothing, and what is still its own goes back, to be run once more (never twice)
    /* the outputs are read in whole first: they may still read from the files, which the sealing moves */
    const files = await Promise.all(outputs.map(async x => ({ name: x.name, bytes: await x.read() })));
    clearInterval(timer);
    const sealed = `${proc}${SEALED}`;
    const isSealed = await d.rename(proc, sealed).then(() => true, () => false);
    const here = isSealed ? sealed : proc;
    if (isSealed) await d.write(join(d, sealed, ALIVE), new TextEncoder().encode(String(now()))).catch(() => undefined);
    const lost: string[] = [];
    for (const n of taken) if (!isSealed || !await d.exists(join(d, sealed, n))) lost.push(n);
    if (lost.length) {
      for (const n of taken) if (!lost.includes(n)) await moveInto(d, join(d, here, n), o.inDir).catch(() => undefined);
      await clearRun(d, here).catch(() => undefined);
      return { run, wrote: [], review: [], notes: [...notes, `${lost.join(', ')}: taken back by another runner while this one was paused; nothing written, the files run again`], stopped: 'paused too long', trace: r.trace, taken: [], recovered };
    }
    const moves: Move[] = [];
    const used = new Set(outputs.flatMap(x => x.sources.map(s => s.file)));
    for (const n of taken) {
      if (inReview.has(n)) moves.push({ from: join(d, sealed, n), dir: join(d, o.inDir, REVIEW) });
      // stopped by you: what was not done goes back into In, untouched
      else if (userStop && !used.has(n)) moves.push({ from: join(d, sealed, n), dir: o.inDir });
      else moves.push({ from: join(d, sealed, n), dir: join(d, o.inDir, DONE) });
    }
    wrote = await commit(d, o.outDir, run, files, moves);
    // the reason beside each file in Review (written after: a lost reason file is not a lost file)
    for (const rv of review) for (const f of rv.files) await d.write(join(d, o.inDir, REVIEW, `${f}.reason.txt`), new TextEncoder().encode(`${rv.why}\r\n`)).catch(() => undefined);
    await clearRun(d, sealed);
    await tidy(d, o.inDir);
    return { run, wrote, review, notes, stopped: r.stopped, trace: r.trace, taken, recovered };
  } catch (e) {
    // something unexpected: this run's files go back into In untouched, to be run again (from where they are)
    for (const dir of [proc, `${proc}${SEALED}`]) {
      for (const f of await d.list(dir).catch(() => [] as string[])) if (f !== ALIVE && f !== SEEN) await moveInto(d, join(d, dir, f), o.inDir).catch(() => undefined);
      await clearRun(d, dir).catch(() => undefined);
    }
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
