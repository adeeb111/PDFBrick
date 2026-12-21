// Folders you grant the Terminal (mount pick): chosen in Windows' own folder window, so the Terminal only ever sees
// those, as /mnt/NAME. Read-only unless picked with --write; a result written there never replaces a file (a name
// already there gets " (2)"). The grant itself is kept by the desktop app (src-tauri/src/watch.rs, shared with
// Workflow Studio's watched folders), which reads and writes plain files directly in the folder and refuses links,
// subfolders and "..". Forgetting a folder (umount) takes the grant away unless a watched workflow still uses it.
export interface Mount { name: string; path: string; write: boolean }
const KEY = 'pdfbrick.terminal.mounts';

export const mounts = (): Mount[] => { try { const v = JSON.parse(localStorage.getItem(KEY) || '[]'); return Array.isArray(v) ? v.filter(m => m && typeof m.name === 'string' && typeof m.path === 'string') : []; } catch { return []; } };
const store = (list: Mount[]) => { try { localStorage.setItem(KEY, JSON.stringify(list)); } catch { /* kept for this session only */ } };
const norm = (p: string) => p.replace(/[\\/]+$/, '').replace(/\\/g, '/').toLowerCase();
/** A folder the Terminal still uses (Workflow Studio asks before it forgets a grant). */
export const mountedPath = (p: string) => mounts().some(m => norm(m.path) === norm(p));

const invoke = async <T>(cmd: string, args?: Record<string, unknown>, body?: Uint8Array, headers?: Record<string, string>) => {
  const { invoke } = await import('@tauri-apps/api/core');
  return body ? invoke<T>(cmd, body, { headers: headers ?? {} }) : invoke<T>(cmd, args);
};

/** Windows' folder window; the folder becomes /mnt/NAME (its own name, made unique). Null when cancelled. */
export async function pickMount(write: boolean): Promise<Mount | null> {
  const { isTauri } = await import('../app/native');
  if (!isTauri()) throw new Error('folders can be mounted in the desktop app only');
  const path = await invoke<string | null>('pick_watch_folder'); if (!path) return null;
  const list = mounts(), had = list.find(m => norm(m.path) === norm(path));
  if (had) { had.write = had.write || write; store(list); return had; }
  const base = (path.split(/[\\/]/).filter(Boolean).pop() || 'folder').replace(/[^\w.-]+/g, '_').slice(0, 40) || 'folder';
  let name = base; for (let n = 2; list.some(m => m.name.toLowerCase() === name.toLowerCase()); n++) name = `${base}_${n}`;
  const m = { name, path, write };
  store([...list, m]); return m;
}

export async function unmount(name: string): Promise<boolean> {
  const list = mounts(), m = list.find(x => x.name === name); if (!m) return false;
  store(list.filter(x => x !== m));
  const { watches } = await import('../workflow/watch');
  const inUse = watches().some(w => norm(w.inDir) === norm(m.path) || norm(w.outDir) === norm(m.path));
  if (!inUse && !mountedPath(m.path)) await invoke('forget_watch_folder', { path: m.path }).catch(() => undefined);
  return true;
}

/** Files a line from Ask names by their full path on the PC (its planner fills a file from the folders Ask reads):
 *  lent to the Terminal for that line only, as a read-only folder /mnt/NAME (the file's own folder behind it, so open
 *  and verify see the real path), held in memory and never opened as tabs. Not kept, not a grant, gone after the line. */
type Lent = Mount & { files: Map<string, Uint8Array> };
const lent: Lent[] = [];
export const lentMounts = (): Mount[] => lent.map(({ name, path, write }) => ({ name, path, write }));
/** Lends a file read from the PC; its path in the Terminal (/mnt/NAME/file) and a function that takes it back. */
export function lend(folder: string, file: string, bytes: Uint8Array): { at: string; back: () => void } {
  let m = lent.find(x => norm(x.path) === norm(folder));
  if (!m) {
    const taken = new Set([...mounts(), ...lent].map(x => x.name.toLowerCase()));
    let name = 'ask'; for (let n = 2; taken.has(name); n++) name = `ask_${n}`;
    m = { name, path: folder, write: false, files: new Map() }; lent.push(m);
  }
  const l = m; l.files.set(file, bytes);
  return { at: `/mnt/${l.name}/${file}`, back: () => { l.files.delete(file); if (!l.files.size && lent.includes(l)) lent.splice(lent.indexOf(l), 1); } };
}
const lentOf = (m: Mount) => lent.find(x => x.name === m.name && x.path === m.path) ?? null;

export const mountNamed = (name: string): Mount | null => mounts().find(m => m.name === name) ?? lent.find(m => m.name === name) ?? null;
/** /mnt/NAME/file → the mount and the file name ('' for the folder itself); null for other paths. */
export function splitMount(p: string): { m: Mount; file: string } | null {
  const x = /^\/mnt\/([^/]+)(?:\/([^/]*))?$/.exec(p); if (!x) return null;
  const m = mountNamed(x[1]); return m ? { m, file: x[2] ?? '' } : null;
}

export async function listMount(m: Mount): Promise<{ name: string; size: number; modified: number }[]> {
  const l = lentOf(m); if (l) return [...l.files].map(([name, b]) => ({ name, size: b.length, modified: 0 }));
  return invoke('list_watch_folder', { path: m.path });
}
export async function readMount(m: Mount, file: string): Promise<Uint8Array> {
  const l = lentOf(m); if (l) { const b = l.files.get(file); if (!b) throw new Error(`${file}: no such file in /mnt/${m.name}`); return b; }
  return new Uint8Array(await invoke<ArrayBuffer>('read_watch_file', { path: m.path, name: file }));
}
/** Writes a file into a folder mounted with --write; returns the name used (" (2)" when the name was taken). */
export async function writeMount(m: Mount, file: string, bytes: Uint8Array): Promise<string> {
  if (!m.write) throw new Error(`/mnt/${m.name} is read-only; to write results there, mount it again with: mount pick --write`);
  const used = await invoke<string>('write_watch_file', undefined, bytes, { 'x-folder': encodeURIComponent(m.path), 'x-name': encodeURIComponent(file) });
  if (typeof used !== 'string' || !used) throw new Error(`${file} was not written to /mnt/${m.name}`);
  return used;
}
