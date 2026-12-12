// A Disk on the real file system for the release-gate tests. A rename never replaces a file (as on Windows): it links
// the new name first, which fails if the name is taken. `failAfter` makes the n-th change fail, as a crash, a full disk
// or an unplugged drive would.
import { promises as fs } from 'node:fs';
import { resolve } from 'node:path';
import type { Disk } from '../../src/bricks/safe';

// Only one mover gets a file, as with the app's disk (bricks.rs). Node's rename on Windows is MoveFileEx, which two
// runners moving one file at once can both get through (the second moves it on out of the first one's folder), so
// renames of one path are taken in turn here, across every Disk of the test.
const moving = new Map<string, Promise<unknown>>();
async function inTurn<T>(path: string, f: () => Promise<T>): Promise<T> {
  const key = process.platform === 'win32' ? resolve(path).toLowerCase() : resolve(path);
  const before = moving.get(key) ?? Promise.resolve(), mine = before.then(f, f);
  const done = mine.catch(() => undefined);
  moving.set(key, done);
  try { return await mine; } finally { if (moving.get(key) === done) moving.delete(key); }
}

export function nodeDisk(o: { failAfter?: number; failOn?: (op: string, path: string) => boolean } = {}) {
  let changes = 0;
  const step = (op: string, p: string) => { changes++; if ((o.failAfter !== undefined && changes > o.failAfter) || o.failOn?.(op, p)) throw new Error(`stopped at ${op} ${p}`); };
  const d: Disk & { changes: () => number } = {
    sep: '/',
    changes: () => changes,
    list: async dir => (await fs.readdir(dir)).sort(),
    files: async dir => (await fs.readdir(dir, { withFileTypes: true })).filter(e => e.isFile()).map(e => e.name).sort(),
    /* (written a while ago: a file of the last seconds is waited for; one another runner took meanwhile is left out) */
    entries: async dir => (await Promise.all((await d.files(dir)).map(async name => { const s = await fs.stat(`${dir}/${name}`).catch(() => null); return s ? [{ name, size: s.size, modified: s.mtimeMs - 60_000 }] : []; }))).flat(),
    read: async p => new Uint8Array(await fs.readFile(p)),
    head: async (p, n) => new Uint8Array(await fs.readFile(p)).slice(0, n),
    write: async (p, b) => { step('write', p); await fs.writeFile(p, b); },
    rename: async (a, b) => {
      step('rename', a);
      await inTurn(a, async () => {
        const st = await fs.lstat(a);
        if (st.isDirectory()) { await fs.rename(a, b); return; }
        // as Windows' MoveFile: the source is taken whole (only one mover gets it), and the name is never replaced
        const mid = `${a}.${process.pid}.${Math.random().toString(36).slice(2)}.moving`;
        await fs.rename(a, mid);
        try { await fs.link(mid, b); } catch (e) { await fs.rename(mid, a); throw e; }
        await fs.unlink(mid);
      });
    },
    remove: async p => { step('remove', p); const st = await fs.lstat(p).catch(() => null); if (!st) return; if (st.isDirectory()) await fs.rmdir(p); else await fs.unlink(p); },
    exists: async p => fs.lstat(p).then(() => true, () => false),
    mkdir: async p => { await fs.mkdir(p, { recursive: true }); },
    isLink: async p => (await fs.lstat(p)).isSymbolicLink(),
  };
  return d;
}
