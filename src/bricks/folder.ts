// Running a flow on a folder: the one runner behind watched folders (the tray runner), the command line and Studio's
// "Run on a folder". The files are taken into In/Processing/<run> (a rename: two runners never take one file), the
// flow runs, and the outputs and the moves of the originals are committed together (safe.ts). A run that stops part
// way leaves either everything done or nothing done:
//  - before its commit marker: its files go back into In and are run again next time;
//  - after it: the renames and the moves are finished by the next run.
// An original ends in Done only when a result was made from it, else in Review with the reason (or back in In).
import { origin, runFlow, type Review } from './run';
import { checkAgain, type Probe } from './dryrun';
import { kindOf } from './kinds';
import { expand } from './flowfile';
import { plainWhy } from '../workflow/steps';
import { t, tn } from '../i18n/i18n';
import { claim, closeRun, commit, hash, heart, isReason, join, LIMITS, moveInto, noteOut, recover, takeBack, DONE, PROCESSING, REVIEW, type Committed, type Disk, type Move } from './safe';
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
  /** Why a file must stay where it is for now (it is open here in a tab), or ''. */
  held?(path: string): string;
  /** The clock and how long a run may go without a heartbeat before it counts as stopped (tests shorten these), and
   *  how long to wait to see whether a file that changed a moment ago is still being written. */
  now?: () => number;
  staleMs?: number;
  settleMs?: number;
  run?: string;
}
export interface FolderResult {
  run: string; wrote: string[]; review: Review[]; notes: string[]; stopped?: string; byYou?: boolean;
  trace: Awaited<ReturnType<typeof runFlow>>['trace'];
  /** The files this run dealt with, by what became of them: what went back into the folder is in `back`. */
  taken: string[]; back: string[];
  /** The results made from each file, and how long the bricks worked on it. */
  made: Record<string, string[]>; ms: Record<string, number>;
  /** Earlier runs that had stopped part way and were finished now. */
  recovered: Committed[];
}

export const newRun = () => `run-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
const OWN = [PROCESSING, DONE, REVIEW];
/** A file a run takes: not hidden, not Office's lock file or Windows' own, not a download still coming in. */
export const isInput = (n: string) => !n.startsWith('.') && !n.startsWith('~$') && !/^(thumbs\.db|desktop\.ini)$/i.test(n) && !/\.(pdfbrick-saving|crdownload|part|partial|download|tmp)$/i.test(n) && !OWN.some(x => x.toLowerCase() === n.toLowerCase());

class Lost extends Error {}

/** The folder's files in the order they run. Files that changed in the last seconds are looked at twice: one still
 *  being written is left for the next run, and said. */
async function settled(d: Disk, o: FolderOptions, notes: string[]): Promise<string[]> {
  if (o.names) return o.names.filter(isInput);
  if (!d.entries) return (await d.files(o.inDir)).filter(isInput);
  const first = (await d.entries(o.inDir)).filter(e => isInput(e.name)), young = first.filter(e => e.busy || Math.abs((o.now ?? Date.now)() - e.modified) < 10_000);
  if (!young.length) return first.map(e => e.name);
  await new Promise(r => setTimeout(r, o.settleMs ?? 2000));
  const again = new Map((await d.entries(o.inDir)).map(e => [e.name, e]));
  return first.filter(e => {
    const b = again.get(e.name);
    if (!b) return false;
    const still = b.busy || b.size !== e.size || b.modified !== e.modified;
    if (still) notes.push(t('{name}: still being written, or open in another program: left for the next run', { name: e.name }));
    return !still;
  }).map(e => e.name);
}

/** Why the folders cannot be used, said before any file is touched. */
async function ready(d: Disk, o: FolderOptions) {
  expand(o.flow, o.modules ?? (() => undefined));
  const norm = (p: string) => `${p.replace(/[\\/]+/g, '/').replace(/\/$/, '').toLowerCase()}/`;
  await d.list(o.inDir).catch(e => { throw new Error(t('the folder {folder} cannot be read: {why}', { folder: o.inDir, why: plainWhy(e) })); });
  await d.list(o.outDir).catch(e => { throw new Error(t('the results folder {folder} cannot be used: {why}', { folder: o.outDir, why: plainWhy(e) })); });
  if (norm(o.outDir) === norm(o.inDir)) throw new Error(t('the results folder is the folder itself, so results would be run again'));
  for (const n of OWN) {
    const p = join(d, o.inDir, n);
    if (norm(o.outDir).startsWith(norm(p))) throw new Error(t('the results folder is inside {folder}, which PDFBrick uses for the originals', { folder: n }));
    if (!await d.exists(p)) continue;
    const ok = !await d.isLink(p).catch(() => true) && await d.list(p).then(() => true, () => false);
    if (!ok) throw new Error(t('{path} is not a folder PDFBrick can use (a file or a link of that name): rename it', { path: p }));
  }
}

/** A quick fingerprint (FNV-1a and the length), to notice that a file changed between two reads of one run. */
function print(b: Uint8Array): string {
  let a = 0x811c9dc5;
  for (let i = 0; i < b.length; i++) a = Math.imul(a ^ b[i], 0x01000193);
  return `${b.length}:${a >>> 0}`;
}

export async function runFolder(d: Disk, o: FolderOptions): Promise<FolderResult> {
  const now = o.now ?? Date.now, run = o.run ?? newRun();
  const notes: string[] = [], review: Review[] = [];
  await ready(d, o);
  // first finish what a stopped run committed, then take back what it had not
  const recovered = await recover(d, o.outDir, now(), o.staleMs);
  recovered.forEach(r => notes.push(...r.problems));
  const returned = await takeBack(d, o.inDir, now(), o.staleMs, notes);
  if (returned.length) notes.push(t('back from a run that stopped, to run again: {files}', { files: returned.join(', ') }));
  const result = (x: Partial<FolderResult>): FolderResult => ({ run, wrote: [], review, notes, trace: [], taken: [], back: [], made: {}, ms: {}, recovered, ...x });

  let names = (await settled(d, o, notes)).sort((a, b) => a.localeCompare(b, 'en', { numeric: true, sensitivity: 'base' }) || (a < b ? -1 : 1));
  names = names.filter(n => { const why = o.held?.(join(d, o.inDir, n)); if (why) notes.push(t('{name}: {why}', { name: n, why })); return !why; });
  if (names.length > LIMITS.batchFiles) { notes.push(tn(names.length - LIMITS.batchFiles, 'A run takes at most {max} files: {n} file is left for the next run.', 'A run takes at most {max} files: {n} files are left for the next run.', { max: LIMITS.batchFiles })); names = names.slice(0, LIMITS.batchFiles); }
  if (!names.length) return result({});

  const proc = join(d, o.inDir, PROCESSING, run), taken: string[] = [];
  await d.mkdir(join(d, o.inDir, PROCESSING));
  await d.mkdir(proc);
  let h: Awaited<ReturnType<typeof heart>> | undefined;
  const back: string[] = [];
  const close = async () => { await closeRun(d, proc); await d.remove(join(d, o.inDir, PROCESSING)).catch(() => undefined); };
  /** Everything still in the run's folder goes back into In. What cannot be moved stays, and is taken back later. */
  const putBack = async () => {
    for (const n of taken) { try { const at = await moveInto(d, join(d, proc, n), o.inDir); if (at) back.push(at); } catch (e) { notes.push(t('{name}: still in Processing ({why}); PDFBrick tries again later', { name: n, why: plainWhy(e) })); } }
    await close();
  };
  try {
    h = await heart(d, proc, now);
    await noteOut(d, proc, o.outDir);
    for (const n of names) {
      if (o.ctx.stop.now) break;
      const at = join(d, o.inDir, n);
      if (await d.isLink(at).catch(() => false)) { notes.push(t('{name}: a link to somewhere else, so it is left where it is', { name: n })); continue; }
      if (await claim(d, o.inDir, n, run)) taken.push(n);
      /* gone: another runner has it. Still there: something holds it open */
      else if (await d.exists(at).catch(() => false)) notes.push(t('{name}: open in another program, so it is left for the next run', { name: n }));
    }
    if (!taken.length) { await close(); return result({}); }

    // sizes from the folder's list: a file over the limit is never read
    const items: Item[] = [], sizes = new Map((await d.entries?.(proc) ?? []).map(e => [e.name, e.size]));
    for (const [i, n] of taken.entries()) {
      const path = join(d, proc, n);
      // read again when a brick needs it, not held: 1,000 photos are not kept in memory at once
      // Every read must be of the same bytes: a file changed while the flow runs fails, never mixes two versions
      let first = '';
      const read = async () => {
        const b = await d.read(path), now = print(b);
        if (first && first !== now) throw new Error(t('{name} changed while the flow was running', { name: n }));
        first = now;
        return b;
      };
      try {
        const size = sizes.get(n) ?? -1, want = size <= LIMITS.fileBytes ? o.hashes?.[n] : undefined, all = want || !d.head ? await read() : null, head = all ?? await d.head!(path, 8);
        const it: Item = { id: `${run}:${i}`, name: n, kind: kindOf(n, head.subarray(0, 8)), size: all?.length ?? size, read, sources: [{ file: n }], losses: [] };
        if (want && want !== await hash(all!)) {
          const fresh = await checkAgain(it, o.probe ?? {}, o.flow, o.modules);
          notes.push(t('{name}: changed since the dry run; checked again: {result}', { name: n, result: fresh.mark === 'full' ? t('reads fully') : fresh.why.join('; ') }));
          if (fresh.mark === 'none') { review.push({ files: [n], why: fresh.why.join('; ') }); continue; }
        }
        items.push(it);
      } catch (e) { review.push({ files: [n], why: t('could not be read: {why}', { why: plainWhy(e) }) }); }
    }

    const r = await runFlow(o.flow, items, o.ctx, o.modules);
    notes.push(...r.notes);
    review.push(...r.review);
    const inReview = new Map<string, string>();
    const set = (n: string, why: string) => { if (!inReview.has(n)) inReview.set(n, why); };
    review.forEach(x => x.files.forEach(f => set(f, x.why)));
    const add = (n: string, why: string) => { if (!inReview.has(n)) { review.push({ files: [n], why }); set(n, why); } };

    let outputs = r.outputs;
    if (r.stopped && !r.byYou) {
      // a required brick found nothing, or a must-pass check failed: nothing is written, every file goes to Review
      taken.forEach(n => add(n, r.stopped!));
      outputs = [];
    } else if (o.allOrNothing && (review.length || r.byYou)) {
      if (!r.byYou) taken.forEach(n => add(n, t('not written: another file failed, and this flow is all or nothing')));
      outputs = [];
    }
    const used = new Set(outputs.flatMap(origin)), held = new Set(r.held.flatMap(origin));
    const moves: Move[] = [];
    for (const n of taken) {
      if (inReview.has(n)) moves.push({ name: n, to: REVIEW, why: inReview.get(n) });
      else if (used.has(n)) moves.push({ name: n, to: DONE });
      // stopped by you, or a brick that takes at most so many files: what was not done goes back into In, untouched
      else if (r.byYou || held.has(n)) { moves.push({ name: n, to: 'In' }); back.push(n); }
      else { add(n, t('no brick in this flow works on this kind of file')); moves.push({ name: n, to: REVIEW, why: inReview.get(n) }); }
    }
    const c = await commit(d, o.outDir, run, outputs.map(x => ({ name: x.name, read: x.read, from: origin(x) })), {
      inDir: o.inDir, moves, flow: o.flow.name, now, apart: !o.allOrNothing,
      // a run that was asleep long enough may have had its files taken back by another runner: then it writes nothing
      sure: async () => {
        const here = new Set(await d.files(proc).catch(() => [] as string[]));
        if (taken.some(n => !here.has(n))) throw new Lost();
        await h!.beat().catch(() => { throw new Lost(); });
      },
    });
    notes.push(...c.problems);
    review.push(...c.unread);
    h.stop();
    await close();
    const made: Record<string, string[]> = {};
    for (const [name, from] of Object.entries(c.from)) for (const f of from) (made[f] ??= []).push(name);
    return result({ wrote: c.made, stopped: r.stopped, byYou: r.byYou, trace: r.trace, taken: taken.filter(n => !back.includes(n)), back, made, ms: r.ms });
  } catch (e) {
    h?.stop();
    // nothing was committed: this run's files go back into In untouched, to be run again
    await putBack();
    if (!(e instanceof Lost)) throw e;
    const why = t('paused too long: another runner took its files back. Nothing was written, and they run again');
    return result({ review: [], notes: [...notes, ...review.map(x => `${x.files.join(', ')}: ${x.why}`), why], stopped: why, taken: [], back });
  } finally { h?.stop(); }
}

/** Files on disk as items: their first bytes say what they are where the name does not; the rest is read when needed. */
export async function itemsAt(d: Disk, paths: string[]): Promise<Item[]> {
  const { itemsFrom } = await import('./builders');
  return itemsFrom(await Promise.all(paths.map(async p => ({ name: p.split(/[\\/]/).pop()!, read: () => d.read(p), head: await d.head?.(p, 8).catch(() => undefined) }))));
}
/** The files a run on this folder would take (for the dry run). */
export const filesIn = async (d: Disk, dir: string) => itemsAt(d, (await d.files(dir)).filter(isInput).map(n => join(d, dir, n)));

/** Puts the files in Review back into the folder, to be run again (their reason files go). Returns their names. */
export async function retryReview(d: Disk, inDir: string, held: (path: string) => string = () => ''): Promise<string[]> {
  const rv = join(d, inDir, REVIEW), back: string[] = [];
  const all = await d.files(rv).catch(() => [] as string[]), here = new Set(all);
  for (const f of all) {
    const stem = /^(.+)\.reason\.txt$/i.exec(f)?.[1], path = join(d, rv, f);
    if (stem && isReason(await d.read(path).then(b => new TextDecoder().decode(b), () => ''))) { if (!here.has(stem)) await d.remove(path).catch(() => undefined); continue; }
    if (!isInput(f) || held(path)) continue;
    const at = await moveInto(d, path, inDir).catch(() => null);
    if (!at) continue;
    back.push(at);
    const why = `${f}.reason.txt`;
    if (here.has(why) && isReason(await d.read(join(d, rv, why)).then(b => new TextDecoder().decode(b), () => ''))) await d.remove(join(d, rv, why)).catch(() => undefined);
  }
  await d.remove(rv).catch(() => undefined); /* only when empty */
  return back;
}
