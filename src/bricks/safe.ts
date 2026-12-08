// Safe runs, the same in Studio, the command line and the tray runner.
//  - Claiming: a file is taken by renaming it into In/Processing. A rename on one drive is atomic, so when two runners
//    reach the same file only one rename succeeds; the other skips it.
//  - Committing: every output is written to Out/.pdfbrick-run/<run>/ first. After the last one a COMMIT marker listing
//    them is written, then each is renamed into Out (keeping both on a name clash). A crash before the marker leaves
//    nothing in Out and the folder is cleared on the next start; a crash after it is finished on the next start.
//  - Paths: symlinks, junctions, network paths and ".." are refused unless the person picked that exact folder.
//  - Limits: size, pages, pixels and run time are checked before and during a run.

/** What the engine needs from the disk. The desktop app, the command line and tests each supply one. */
export interface Disk {
  sep: '/' | '\\';
  list(dir: string): Promise<string[]>;
  /** Only the plain files in a folder (no folders, no links). */
  files?(dir: string): Promise<string[]>;
  read(path: string): Promise<Uint8Array>;
  write(path: string, bytes: Uint8Array): Promise<void>;
  /** Fails if `to` exists. */
  rename(from: string, to: string): Promise<void>;
  /** A file, or a folder only when it is empty (never a folder with anything in it: another runner may have just
   *  put a file there). */
  remove(path: string): Promise<void>;
  exists(path: string): Promise<boolean>;
  mkdir(path: string): Promise<void>;
  /** True for a symlink or junction. Fails when the file cannot be looked at (then it is not used). */
  isLink(path: string): Promise<boolean>;
  /** A file's size without reading it, where the disk can tell. */
  size?(path: string): Promise<number>;
}

export const RUNS = '.pdfbrick-run', MARKER = 'COMMIT', PROCESSING = 'Processing', DONE = 'Done', REVIEW = 'Review', ALIVE = '.alive';
export const join = (d: Disk, ...p: string[]) => p.filter(Boolean).join(d.sep).replace(/[\\/]+/g, d.sep);

export const LIMITS = {
  fileBytes: 500 * 1024 * 1024,
  unpackedBytes: 2 * 1024 * 1024 * 1024,
  pages: 5000,
  pixels: 200_000_000,
  batchFiles: 10_000,
  runMs: 4 * 60 * 60 * 1000,
};

/** Why a path cannot be used, or ''. `picked`: folders the person chose for this flow. */
export async function pathProblem(d: Disk, path: string, picked: string[]): Promise<string> {
  const norm = (p: string) => p.replace(/[\\/]+/g, '/').replace(/\/$/, '').toLowerCase();
  if (/(^|[\\/])\.\.([\\/]|$)/.test(path)) return 'the path goes up with ".."';
  const exact = picked.some(p => norm(p) === norm(path));
  const under = picked.some(p => norm(path).startsWith(norm(p) + '/'));
  if (!exact && !under) return 'the path is outside the folders picked for this flow';
  if (/^(\\\\|\/\/)/.test(path) && !picked.some(p => /^(\\\\|\/\/)/.test(p) && (norm(path) === norm(p) || norm(path).startsWith(norm(p) + '/')))) return 'network paths need to be picked as the folder itself';
  if (!exact && await d.isLink(path).catch(() => true)) return 'the path is a link to somewhere else (symlink or junction)';
  return '';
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

/** "report.pdf", then "report (2).pdf", "report (3).pdf"… the first free name. */
export async function freeName(d: Disk, dir: string, name: string): Promise<string> {
  if (!await d.exists(join(d, dir, name))) return name;
  const m = /^(.*?)(\.[^.]*)?$/.exec(name)!;
  for (let n = 2; n < 10_000; n++) {
    const c = `${m[1]} (${n})${m[2] ?? ''}`;
    if (!await d.exists(join(d, dir, c))) return c;
  }
  throw new Error(`no free name for ${name}`);
}

/** A file to move once the outputs are in place: an original into Done or Review. */
export interface Move { from: string; dir: string }
interface Marker { outputs: string[]; moves: Move[] }

/** Writes all outputs of one run, or none: temporary files, then the marker, then the renames, then the moves of the
 *  originals. Everything after the marker is finished by `recover` if PDFBrick stops part way, so a file is never both
 *  written out and run again. */
export async function commit(d: Disk, outDir: string, run: string, outputs: { name: string; bytes: Uint8Array }[], moves: Move[] = []): Promise<string[]> {
  const tmp = join(d, outDir, RUNS, run);
  await d.mkdir(join(d, outDir, RUNS)).catch(() => undefined);
  await d.mkdir(tmp);
  try {
    for (const [i, o] of outputs.entries()) await d.write(join(d, tmp, `${i}`), o.bytes);
    const m: Marker = { outputs: outputs.map(o => o.name), moves };
    await d.write(join(d, tmp, MARKER), new TextEncoder().encode(JSON.stringify(m)));
  } catch (e) {
    await clear(d, tmp);
    throw e;
  }
  return finish(d, outDir, tmp);
}

async function finish(d: Disk, outDir: string, tmp: string): Promise<string[]> {
  const raw = JSON.parse(new TextDecoder().decode(await d.read(join(d, tmp, MARKER))));
  const m: Marker = Array.isArray(raw) ? { outputs: raw, moves: [] } : raw;
  const made: string[] = [];
  for (const [i, name] of m.outputs.entries()) {
    const part = join(d, tmp, `${i}`);
    if (!await d.exists(part)) continue; /* already moved before a crash */
    const free = await freeName(d, outDir, name);
    await d.rename(part, join(d, outDir, free));
    made.push(free);
  }
  for (const mv of m.moves) await moveInto(d, mv.from, mv.dir).catch(() => undefined);
  await clear(d, tmp);
  /* the runs folder goes when no other run is using it (a folder with anything in it is never removed) */
  await d.remove(join(d, outDir, RUNS)).catch(() => undefined);
  return made;
}

/** Moves a file into a folder (made if needed), keeping both on a name clash. Nothing to do when it is gone already. */
export async function moveInto(d: Disk, from: string, dir: string): Promise<string | null> {
  if (!await d.exists(from)) return null;
  await d.mkdir(dir).catch(() => undefined);
  const name = from.split(/[\\/]/).pop()!, free = await freeName(d, dir, name);
  await d.rename(from, join(d, dir, free));
  return free;
}

export async function clear(d: Disk, dir: string) {
  for (const f of await d.list(dir).catch(() => [] as string[])) await d.remove(join(d, dir, f)).catch(() => undefined);
  await d.remove(dir).catch(() => undefined);
}

/** On start: runs with a marker are finished, runs without one are thrown away. Returns the files it finished. */
export async function recover(d: Disk, outDir: string): Promise<string[]> {
  const root = join(d, outDir, RUNS), made: string[] = [];
  for (const run of await d.list(root).catch(() => [] as string[])) {
    const tmp = join(d, root, run);
    if (await d.exists(join(d, tmp, MARKER))) made.push(...await finish(d, outDir, tmp));
    else await clear(d, tmp);
  }
  await d.remove(root).catch(() => undefined);
  return made;
}

/** sha-256 of a file's bytes: compared between the dry run and the run, so a file changed in between is checked again. */
export async function hash(b: Uint8Array): Promise<string> {
  const h = await crypto.subtle.digest('SHA-256', b as Uint8Array<ArrayBuffer>);
  return [...new Uint8Array(h)].map(x => x.toString(16).padStart(2, '0')).join('');
}
