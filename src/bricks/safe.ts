// Safe runs, the same in Studio, the command line and the tray runner. One rule: an original is never deleted.
//  - Claiming: a file is taken by renaming it into In/Processing/<run>. A rename on one drive is atomic, so when two
//    runners reach the same file only one rename succeeds; the other leaves it.
//  - Committing: every output is written to Out/.pdfbrick-run/<run>/ first. After the last one a COMMIT marker listing
//    them (with their sizes and hashes) is put in place by a rename, then each is renamed into Out (keeping both on a
//    name clash) and each original moved. Before the marker nothing has happened: the run folder is cleared. After it
//    everything will happen: what a crash or a locked file left is finished later, and never run again.
//  - Alive or stopped: a run writes a heartbeat. Another runner touches its folders only after seeing the same old
//    heartbeat twice, a minute apart (a PC waking from sleep beats again within seconds), and takes a folder by
//    renaming it: only one can, and a run that wakes up after all finds its folder gone and writes nothing.
//  - Clearing removes PDFBrick's own files by name, never whatever else is in a folder.
//  - Paths: the app's disk (bricks.rs) allows only folders the person picked, and refuses links, junctions and "..".
import { t } from '../i18n/i18n';

/** What the engine needs from the disk. The desktop app, the command line and tests each supply one. */
export interface Disk {
  sep: '/' | '\\';
  list(dir: string): Promise<string[]>;
  /** Only the plain files in a folder (no folders, no links). */
  files(dir: string): Promise<string[]>;
  /** The plain files with their size and time, and whether another program has them open (to tell one still arriving). */
  entries?(dir: string): Promise<Entry[]>;
  read(path: string): Promise<Uint8Array>;
  /** The first bytes of a file, without reading all of it. */
  head?(path: string, n: number): Promise<Uint8Array>;
  write(path: string, bytes: Uint8Array): Promise<void>;
  /** Fails if `to` exists. */
  rename(from: string, to: string): Promise<void>;
  /** A file, or a folder only when it is empty (never a folder with anything in it: another runner may have just
   *  put a file there). */
  remove(path: string): Promise<void>;
  exists(path: string): Promise<boolean>;
  mkdir(path: string): Promise<void>;
  /** True for a symlink or junction. */
  isLink(path: string): Promise<boolean>;
  /** The name a result may have, when a run is held to some (one an AI app asked for). */
  resultName?(name: string): Promise<string>;
  /** How long to wait before trying a move again when a file is in use (a virus scanner, a preview); none in tests. */
  waits?: number[];
}
export interface Entry { name: string; size: number; modified: number; busy?: boolean; /** this person may not read it */ refused?: boolean }

export const RUNS = '.pdfbrick-run', MARKER = 'COMMIT', PROCESSING = 'Processing', DONE = 'Done', REVIEW = 'Review', ALIVE = '.alive';
const SEEN = '.seen', WHERE = '.out', DRAFT = 'COMMIT.new', PLACED = 'PLACED';
export const HEART_MS = 30_000, STALE_MS = 120_000, GRACE_MS = 60_000;

/** A path from its parts. A network folder's \\server and Windows' own \\?\ (what its folder window gives) stay. */
export function join(d: Pick<Disk, 'sep'>, ...p: string[]): string {
  const s = p.filter(Boolean).join(d.sep);
  if (d.sep === '/') return s.replace(/^[A-Za-z]:/.test(s) ? /[\\/]+/g : /\/+/g, '/');
  const head = /^[\\/]{2}(\?[\\/]+(UNC[\\/]+)?)?/i.exec(s)?.[0] ?? '';
  return head.replace(/[\\/]+/g, (_m, at: number) => (at ? '\\' : '\\\\')) + s.slice(head.length).replace(/[\\/]+/g, '\\');
}
const leaf = (p: string) => p.split(/[\\/]/).pop()!;

export const LIMITS = {
  fileBytes: 500 * 1024 * 1024,
  unpackedBytes: 2 * 1024 * 1024 * 1024,
  pages: 5000,
  pixels: 200_000_000,
  batchFiles: 10_000,
  runMs: 4 * 60 * 60 * 1000,
  /** Everything one Combine into takes, together. */
  combineBytes: 1536 * 1024 * 1024,
  combinePages: 20_000,
};

// control characters, and the signs that turn text round: in a file name they hide the real type (…fdp.exe)
const HIDDEN = /[\x00-\x1f\x7f-\x9f\u200e\u200f\u202a-\u202e\u2066-\u2069]/g;
const DEVICE = /^(con|prn|aux|nul|com[0-9\u00b9\u00b2\u00b3]|lpt[0-9\u00b9\u00b2\u00b3]|conin\$|conout\$)\s*(?=\.|$)/i;
/** A name every system takes and that shows what it is: no folders, control or direction signs, or device names. */
export function safeName(name: string, fallback = 'result'): string {
  let n = String(name).replace(HIDDEN, '').replace(/[\\/:*?"<>|]+/g, ' ').replace(/^\s+/, '').replace(/[\s.]+$/, '');
  if (n.startsWith('.')) n = `_${n.slice(1)}`;
  const ext = /\.[^.\s]{1,15}$/.exec(n)?.[0] ?? '';
  if (n.length > 200) n = `${[...n.slice(0, -ext.length || undefined)].slice(0, 180).join('').slice(0, 185).trimEnd()}${ext}`;
  n = n.replace(DEVICE, '$1_');
  return n || fallback;
}

/** Takes a file for this run by renaming it into In/Processing/<run>, or returns null when another runner took it first
 *  (or it is still open somewhere). */
export async function claim(d: Disk, inDir: string, name: string, run: string): Promise<string | null> {
  const proc = join(d, inDir, PROCESSING, run);
  await d.mkdir(join(d, inDir, PROCESSING)).catch(() => undefined);
  await d.mkdir(proc).catch(() => undefined);
  try { await d.rename(join(d, inDir, name), join(d, proc, name)); return join(d, proc, name); }
  catch { return null; }
}

/** "report.pdf", then "report (2).pdf", "report (3).pdf"… the first free name (A.pdf and a.pdf are one, as on Windows). */
export async function freeName(d: Disk, dir: string, name: string): Promise<string> {
  if (!await d.exists(join(d, dir, name))) return name;
  const taken = new Set((await d.list(dir)).map(n => n.toLowerCase())), m = /^(.*?)(\.[^.]*)?$/.exec(name)!;
  for (let n = 2; ; n++) { const c = `${m[1]} (${n})${m[2] ?? ''}`; if (!taken.has(c.toLowerCase())) return c; }
}

const pause = (ms: number) => new Promise(r => setTimeout(r, ms));
/** Moves a file into a folder under the first free name. Null when it is not there (any more); throws when it is there
 *  and cannot be moved. */
async function place(d: Disk, from: string, dir: string, name: string): Promise<string | null> {
  const waits = [...d.waits ?? []];
  for (let clash = 0; ;) {
    if (!await d.exists(from)) return null;
    const free = await freeName(d, dir, name);
    try { await d.rename(from, join(d, dir, free)); return free; }
    catch (e) {
      if (!await d.exists(from)) return null;
      /* the name was taken a moment ago: the next one. Anything else (the file is in use): again in a moment */
      if (await d.exists(join(d, dir, free)) && ++clash < 50) continue;
      const w = waits.shift();
      if (w === undefined) throw e;
      await pause(w);
    }
  }
}

/** Moves a file into a folder (made if needed), keeping both on a name clash. Nothing to do when it is gone already. */
export async function moveInto(d: Disk, from: string, dir: string): Promise<string | null> {
  if (!await d.exists(from)) return null;
  await d.mkdir(dir).catch(() => undefined);
  return place(d, from, dir, leaf(from));
}

/** The reason beside a file in Review. Its last line tells it from a file of the person's own with such a name. */
const REASON_LINE = 'PDFBrick: why this file is in Review.';
export const reasonText = (why: string) => `${why}\r\n\r\n${REASON_LINE}\r\n`;
export const isReason = (text: string) => text.includes(REASON_LINE);

/** Where an original goes once the outputs are in place. `name`: its name in Processing/<run>. */
export interface Move { name: string; to: typeof DONE | typeof REVIEW | 'In'; why?: string }
export interface Output { name: string; read(): Promise<Uint8Array>; /** the files it was made from */ from?: string[] }
interface Part { name: string; size: number; hash: string; from: string[] }
interface Marker { v: 2; flow: string; inDir: string; outputs: Part[]; moves: Move[] }
export interface Committed { flow: string; made: string[]; /** each result put in place, with the files it was made from */ from: Record<string, string[]>; problems: string[]; /** results and moves still to finish (a file in use) */ waiting: boolean; /** files whose result could not be read, so they went to Review */ unread: { files: string[]; why: string }[] }
export interface CommitOptions { /** a result that cannot be read sends its files to Review; without this it stops the commit */ apart?: boolean; inDir?: string; moves?: Move[]; flow?: string; now?: () => number; /** asked last, just before the marker: throws when the run has lost its files */ sure?: () => Promise<void> }

/** The marker, checked: one cut short, changed by hand or from elsewhere is not followed (null). One that is there but
 *  cannot be read now throws: that says nothing about what was committed. */
async function marker(d: Disk, tmp: string): Promise<Marker | null> {
  const at = join(d, tmp, MARKER);
  if (!await d.exists(at)) return null;
  const raw = new TextDecoder().decode(await d.read(at));
  try {
    const m = JSON.parse(raw) as Marker;
    const name = (n: unknown): n is string => typeof n === 'string' && !!n && n !== '.' && n !== '..' && !/[\\/\x00]/.test(n);
    const ok = m?.v === 2 && typeof m.flow === 'string' && typeof m.inDir === 'string' && Array.isArray(m.outputs) && Array.isArray(m.moves) && (!m.moves.length || !!m.inDir)
      && m.outputs.every(o => name(o?.name) && safeName(o.name) === o.name && Number.isSafeInteger(o.size) && typeof o.hash === 'string' && Array.isArray(o.from))
      && m.moves.every(x => name(x?.name) && [DONE, REVIEW, 'In'].includes(x.to) && (x.why === undefined || typeof x.why === 'string'));
    return ok ? m : null;
  } catch { return null; }
}

const enc = (s: string) => new TextEncoder().encode(s);
/** The heartbeat of one folder: written now and every half minute until stopped. */
export async function heart(d: Disk, dir: string, now: () => number = Date.now) {
  let n = 0;
  /* the count makes every beat a different one, whatever the clock does */
  const beat = () => d.write(join(d, dir, ALIVE), enc(`${now()}|${++n}`));
  await beat();
  const timer = setInterval(() => { void beat().catch(() => undefined); }, HEART_MS);
  return { beat, stop: () => clearInterval(timer) };
}
const text = (d: Disk, p: string) => d.read(p).then(b => new TextDecoder().decode(b), () => '');

/** Whether the run using this folder has stopped: its heartbeat is old (or from a clock set back since), and it was
 *  the same old one at least a minute ago. The first look only notes it. Returns the beat it stopped at. */
async function stopped(d: Disk, dir: string, now: number, staleMs: number): Promise<string | null> {
  const beat = await text(d, join(d, dir, ALIVE));
  if (Math.abs(now - (Number(beat.split('|')[0]) || 0)) < staleMs) return null;
  const seen = /^(.*)@(\d+)$/.exec(await text(d, join(d, dir, SEEN)));
  if (!seen || seen[1] !== beat || Number(seen[2]) > now) { await d.write(join(d, dir, SEEN), enc(`${beat}@${now}`)).catch(() => undefined); return null; }
  return now - Number(seen[2]) < GRACE_MS ? null : beat;
}
/** Takes a stopped run's folder by renaming it; null when another runner did, or the run woke up at the last moment. */
async function take(d: Disk, dir: string, beat: string): Promise<string | null> {
  if (/~/.test(leaf(dir))) return dir;
  const mine = `${dir}~${Math.random().toString(36).slice(2, 8)}`;
  try { await d.rename(dir, mine); } catch { return null; }
  if (await text(d, join(d, mine, ALIVE)) === beat) return mine;
  await d.rename(mine, dir).catch(() => undefined);
  return null;
}
/** A run's folder, by its name (others' files and folders are not touched). */
const isRun = (n: string) => /^run-[\w-]+(~\w+)?$/.test(n);

/** Writes all outputs of one run, or none: temporary files, then the marker, then the renames, then the moves of the
 *  originals. Throws only when nothing was committed; after the marker, what could not be finished is said and left
 *  for `recover`, so a file is never both written out and run again. */
export async function commit(d: Disk, outDir: string, run: string, outputs: Output[], o: CommitOptions = {}): Promise<Committed> {
  const tmp = join(d, outDir, RUNS, run), unread: Committed['unread'] = [];
  let moves = o.moves ?? [];
  if (!outputs.length && !moves.length) return { flow: o.flow ?? '', made: [], from: {}, problems: [], waiting: false, unread: [] };
  await d.mkdir(join(d, outDir, RUNS)).catch(() => undefined);
  if (await d.exists(tmp)) throw new Error(t('a run of this name is already being written'));
  await d.mkdir(tmp);
  let h: Awaited<ReturnType<typeof heart>> | undefined;
  try {
    h = await heart(d, tmp, o.now);
    const parts: Part[] = [];
    for (const x of outputs) {
      let b: Uint8Array;
      try { b = await x.read(); }
      catch (e) {
        if (!o.apart || !x.from?.length) throw e;
        const why = t('could not be read: {why}', { why: String((e as Error)?.message ?? e) });
        unread.push({ files: x.from, why });
        moves = moves.map(m => (x.from!.includes(m.name) ? { name: m.name, to: REVIEW, why } : m));
        continue;
      }
      await d.write(join(d, tmp, `${parts.length}`), b);
      const name = safeName(x.name);
      parts.push({ name: d.resultName ? await d.resultName(name) : name, size: b.length, hash: await hash(b), from: x.from ?? [] });
    }
    const m: Marker = { v: 2, flow: o.flow ?? '', inDir: o.inDir ?? '', outputs: parts, moves };
    await d.write(join(d, tmp, DRAFT), enc(JSON.stringify(m)));
    if (o.sure) await o.sure();
    await h.beat();
    /* (a network drive can do the rename and still answer with an error: what is there decides) */
    try { await d.rename(join(d, tmp, DRAFT), join(d, tmp, MARKER)); } catch (e) { if (!await marker(d, tmp)) throw e; }
    return { ...await finish(d, outDir, tmp, m, false), unread };
  } catch (e) {
    await clear(d, tmp);
    throw e;
  } finally { h?.stop(); }
}

/** Whether a result is in the folder under its name or the next ones ("name (2)"): a file of its size and hash. */
async function isThere(d: Disk, dir: string, o: Part): Promise<boolean> {
  const m = /^(.*?)(\.[^.]*)?$/.exec(o.name)!, head = `${m[1]} (`.toLowerCase(), end = `)${m[2] ?? ''}`.toLowerCase();
  const mine = (n: string) => { const l = n.toLowerCase(); return l === o.name.toLowerCase() || l.startsWith(head) && l.endsWith(end) && /^\d+$/.test(l.slice(head.length, l.length - end.length)); };
  const sizes = new Map((await d.entries?.(dir).catch(() => []) ?? []).map(e => [e.name, e.size]));
  for (const n of (await d.list(dir)).filter(mine)) {
    if (sizes.has(n) && sizes.get(n) !== o.size) continue;
    const b = await d.read(join(d, dir, n)).catch(() => null);
    if (b && b.length === o.size && await hash(b) === o.hash) return true;
  }
  return false;
}

/** Everything after the marker. Never throws: what cannot be done now keeps the marker, and is done later. */
async function finish(d: Disk, outDir: string, tmp: string, m: Marker, later: boolean): Promise<Committed> {
  const r: Committed = { flow: m.flow, made: [], from: {}, problems: [], waiting: false, unread: [] };
  const why = (e: unknown) => String((e as Error)?.message ?? e), lost = new Map<string, string>();
  /* where each result went, written as it goes there: after a crash the result is known by its place, or (stopped just
     before that was written) by its size and hash, never by its name alone, which another file may have (PB-S08) */
  const placed: Record<string, string> = await d.read(join(d, tmp, PLACED)).then(b => { const v: unknown = JSON.parse(new TextDecoder().decode(b)); return v && typeof v === 'object' ? v as Record<string, string> : {}; }).catch(() => ({}));
  for (const [i, o] of m.outputs.entries()) {
    const part = join(d, tmp, `${i}`);
    try {
      /* after a crash a part is checked before it is used; one not there was put in place already */
      if (later && await d.exists(part)) {
        const b = await d.read(part);
        if (b.length !== o.size || await hash(b) !== o.hash) { o.from.forEach(f => lost.set(f, t('its result {name} was damaged when PDFBrick stopped: run it again', { name: o.name }))); continue; }
      }
      const at = await place(d, part, outDir, o.name);
      if (at) { r.made.push(at); r.from[at] = o.from; placed[i] = at; await d.write(join(d, tmp, PLACED), enc(JSON.stringify(placed))).catch(() => undefined); }
      /* (known by its place only while a file is there: taken away since, its originals are not done) */
      else if (!(typeof placed[i] === 'string' && await d.exists(join(d, outDir, placed[i]))) && !await isThere(d, outDir, o)) { o.from.forEach(f => lost.set(f, t('its result {name} is not in the results folder: run it again', { name: o.name }))); r.problems.push(t('{name}: not found in the results folder', { name: o.name })); }
    } catch (e) { r.waiting = true; r.problems.push(t('{name}: not in the results folder yet ({why}); PDFBrick tries again later', { name: o.name, why: why(e) })); }
  }
  /* the originals move only once every result is in place */
  if (!r.waiting) for (const mv of m.moves) {
    const run = leaf(tmp).split('~')[0], procs = join(d, m.inDir, PROCESSING);
    const gone = lost.get(mv.name), to = gone ? REVIEW : mv.to, because = gone ?? mv.why, dir = to === 'In' ? m.inDir : join(d, m.inDir, to);
    try {
      if (to !== 'In') await d.mkdir(dir).catch(() => undefined);
      let at = await place(d, join(d, procs, run, mv.name), dir, mv.name);
      /* a runner that stopped while looking at the folder may have left it under the name it gave it */
      if (!at && later) for (const n of (await d.list(procs).catch(() => [] as string[])).filter(x => x.startsWith(`${run}~`))) at ??= await place(d, join(d, procs, n, mv.name), dir, mv.name);
      if (!at) {
        /* not there in a run that is still going: another runner is looking at the folder; later, it was moved already */
        if (!later) throw new Error(t('the file is not where it was'));
        continue;
      }
      if (because && to === REVIEW) await d.write(join(d, dir, `${at}.reason.txt`), enc(reasonText(because))).catch(e => r.problems.push(t('{name}: the reason could not be written beside it ({why}): {reason}', { name: at, why: why(e), reason: because })));
    } catch (e) { r.waiting = true; r.problems.push(t('{name}: still in Processing ({why}); PDFBrick tries again later', { name: mv.name, why: why(e) })); }
  }
  if (r.waiting) return r;
  await clear(d, tmp);
  /* the runs folder goes when no other run is using it (a folder with anything in it is never removed) */
  await d.remove(join(d, outDir, RUNS)).catch(() => undefined);
  return r;
}

/** Removes PDFBrick's own files from a run's folder in Out, then the folder if nothing else is in it. */
export async function clear(d: Disk, dir: string) {
  const own = (f: string) => /^\d+$/.test(f) || [ALIVE, SEEN, DRAFT, MARKER, PLACED].includes(f) || f.endsWith('.pdfbrick-saving');
  /* the marker last: until everything else is gone the run is still a finished one */
  for (const f of (await d.list(dir).catch(() => [] as string[])).filter(own).sort((a, b) => Number(a === MARKER) - Number(b === MARKER))) await d.remove(join(d, dir, f)).catch(() => undefined);
  await d.remove(dir).catch(() => undefined);
}
/** Closes Processing/<run>: the heartbeat and notes go; an original still there keeps the folder. */
export async function closeRun(d: Disk, proc: string) {
  const left = (await d.list(proc).catch(() => [] as string[])).filter(f => ![ALIVE, SEEN, WHERE].includes(f) && !f.endsWith('.pdfbrick-saving'));
  if (left.length) return;
  for (const f of await d.list(proc).catch(() => [] as string[])) await d.remove(join(d, proc, f)).catch(() => undefined);
  await d.remove(proc).catch(() => undefined);
}

/** Runs that stopped part way through writing to this folder: one with its marker is finished, one without is thrown
 *  away (its files go back: takeBack). A run still going is left alone. One bad run never stops the others. */
export async function recover(d: Disk, outDir: string, now = Date.now(), staleMs = STALE_MS): Promise<Committed[]> {
  const root = join(d, outDir, RUNS), done: Committed[] = [];
  for (const run of (await d.list(root).catch(() => [] as string[])).filter(isRun)) {
    try {
      const dir = join(d, root, run), beat = await stopped(d, dir, now, staleMs);
      if (beat === null) continue;
      const tmp = await take(d, dir, beat);
      if (!tmp) continue;
      const m = await marker(d, tmp);
      if (m) done.push(await finish(d, outDir, tmp, m, true));
      else await clear(d, tmp);
    } catch { /* tried again next time */ }
  }
  await d.remove(root).catch(() => undefined);
  return done;
}

/** Notes in Processing/<run> where its results go, so its files are never taken back once those are committed. */
export const noteOut = (d: Disk, proc: string, outDir: string) => d.write(join(d, proc, WHERE), enc(outDir));
/** Whether a run's results were committed: yes, no, or not known (their folder cannot be reached). */
async function committed(d: Disk, proc: string): Promise<boolean | null> {
  const out = await text(d, join(d, proc, WHERE)), run = leaf(proc).split('~')[0];
  if (!out) return false;
  try {
    if (!await d.exists(out)) return await d.exists(out.replace(/[\\/][^\\/]+[\\/]*$/, '')) ? false : null; /* deleted, or its drive is not there */
    const root = join(d, out, RUNS);
    if (!await d.exists(root)) return false;
    for (const n of await d.list(root)) if (n.split('~')[0] === run && await marker(d, join(d, root, n))) return true;
    return false;
  } catch { return null; }
}

/** Files left by runs that stopped without finishing go back into In, to be run again. A file that cannot be moved
 *  stays in its run's folder for the next look. `notes` gets what the person should know. */
export async function takeBack(d: Disk, inDir: string, now = Date.now(), staleMs = STALE_MS, notes: string[] = []): Promise<string[]> {
  const root = join(d, inDir, PROCESSING), back: string[] = [];
  for (const run of (await d.list(root).catch(() => [] as string[])).filter(isRun)) {
    try {
      const dir = join(d, root, run), beat = await stopped(d, dir, now, staleMs);
      if (beat === null) continue;
      const was = await committed(d, dir);
      if (was === null) notes.push(t('{folder}: files of a run that stopped wait here, because its results folder cannot be reached', { folder: dir }));
      if (was !== false) continue;
      const mine = await take(d, dir, beat);
      if (!mine) continue;
      for (const f of await d.files(mine)) {
        if ([ALIVE, SEEN, WHERE].includes(f) || f.endsWith('.pdfbrick-saving')) continue;
        try { const at = await place(d, join(d, mine, f), inDir, f); if (at) back.push(at); }
        catch (e) { notes.push(t('{name}: still in Processing ({why}); PDFBrick tries again later', { name: f, why: String((e as Error)?.message ?? e) })); }
      }
      await closeRun(d, mine);
    } catch { /* tried again next time */ }
  }
  await d.remove(root).catch(() => undefined); /* only when empty */
  return back;
}

/** The files in Processing that runs have now, and whether one of those runs has given no sign of life for a while (the
 *  next look, a minute on, takes its files back). */
export async function inProcessing(d: Disk, inDir: string, now = Date.now(), staleMs = STALE_MS): Promise<{ files: number; quiet: boolean }> {
  const root = join(d, inDir, PROCESSING), out = { files: 0, quiet: false };
  for (const run of (await d.list(root).catch(() => [] as string[])).filter(isRun)) {
    const dir = join(d, root, run), n = (await d.files(dir).catch(() => [] as string[])).filter(f => ![ALIVE, SEEN, WHERE].includes(f)).length;
    if (!n) continue;
    out.files += n;
    if (Math.abs(now - (Number((await text(d, join(d, dir, ALIVE))).split('|')[0]) || 0)) >= staleMs) out.quiet = true;
  }
  return out;
}

/** sha-256 of a file's bytes: compared between the dry run and the run, so a file changed in between is checked again. */
export async function hash(b: Uint8Array): Promise<string> {
  const { sha256 } = await import('./sha256');
  return sha256(b);
}
