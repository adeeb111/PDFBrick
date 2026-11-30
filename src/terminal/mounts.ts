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

export const mountNamed = (name: string) => mounts().find(m => m.name === name) ?? null;
/** /mnt/NAME/file → the mount and the file name ('' for the folder itself); null for other paths. */
export function splitMount(p: string): { m: Mount; file: string } | null {
  const x = /^\/mnt\/([^/]+)(?:\/([^/]*))?$/.exec(p); if (!x) return null;
  const m = mountNamed(x[1]); return m ? { m, file: x[2] ?? '' } : null;
}

export async function listMount(m: Mount): Promise<{ name: string; size: number; modified: number }[]> {
  return invoke('list_watch_folder', { path: m.path });
}
export async function readMount(m: Mount, file: string): Promise<Uint8Array> {
  return new Uint8Array(await invoke<ArrayBuffer>('read_watch_file', { path: m.path, name: file }));
}
/** Writes a file into a folder mounted with --write; returns the name used (" (2)" when the name was taken). */
export async function writeMount(m: Mount, file: string, bytes: Uint8Array): Promise<string> {
  if (!m.write) throw new Error(`/mnt/${m.name} is read-only; to write results there, mount it again with: mount pick --write`);
  const used = await invoke<string>('write_watch_file', undefined, bytes, { 'x-folder': encodeURIComponent(m.path), 'x-name': encodeURIComponent(file) });
  if (typeof used !== 'string' || !used) throw new Error(`${file} was not written to /mnt/${m.name}`);
  return used;
}
