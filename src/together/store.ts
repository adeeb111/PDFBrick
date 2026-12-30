// Where workspaces are kept. In the Windows app a workspace is a folder the person picked (together.rs), so a cloud folder
// or a shared drive makes it a shared one. In a browser it is kept in the browser's own storage on this device.
// Files are only added: nothing here writes over a version or removes one.
import { baseName, isTauri } from '../app/native';
import { plainPath } from '../core/paths';
import { t } from '../i18n/i18n';

export interface Space { id: string; name: string; /** the folder, in the Windows app */ path?: string }
export interface Lying { name: string; size: number; modified: number }
export interface Store {
  /** the workspace is a folder that can be shared */
  folders: boolean;
  list(): Promise<Space[]>;
  /** makes one; in the Windows app the folder is asked for. Null when that was cancelled. */
  make(name: string): Promise<Space | null>;
  forget(s: Space): Promise<void>;
  /** every record's text, and its name there */
  records(s: Space): Promise<{ name: string; text: string }[]>;
  /** the files that lie in the folder, kept here or not, without reading any (the Windows app only) */
  files?(s: Space): Promise<Lying[]>;
  read(s: Space, file: string): Promise<Uint8Array>;
  /** Gives the name used. A record that cannot be kept takes its file, added just before it, away again, so no file
   *  is left without one. */
  add(s: Space, file: string, bytes: Uint8Array, record?: boolean): Promise<string>;
}

const call = async <T>(c: string, a?: unknown, o?: { headers: Record<string, string> }) => (await import('@tauri-apps/api/core')).invoke<T>(c, a as Record<string, unknown>, o);
const spaceAt = (path: string): Space => ({ id: path, path, name: baseName(plainPath(path)) || plainPath(path) });
const onDisk: Store = {
  folders: true,
  list: async () => (await call<string[]>('together_folders')).map(spaceAt),
  make: async () => { const p = await call<string | null>('together_pick'); return p ? spaceAt(p) : null; },
  forget: s => call('together_forget', { path: s.path }),
  records: s => call('together_records', { path: s.path }),
  files: s => call('together_files', { path: s.path }),
  read: async (s, name) => new Uint8Array(await call<ArrayBuffer>('together_read', { path: s.path, name })),
  add: (s, file, bytes, record) => call<string>('together_write', bytes, { headers: { 'x-folder': encodeURIComponent(s.path!), 'x-name': encodeURIComponent(file), ...(record ? { 'x-record': '1' } : {}) } }),
};

const DB = 'pdfbrick-workspaces', wait = <T>(r: IDBRequest<T>) => new Promise<T>((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error ?? new Error('storage')); });
let db: Promise<IDBDatabase> | null = null;
const opened = () => (db ??= new Promise<IDBDatabase>((ok, no) => {
  const r = indexedDB.open(DB, 1); r.onupgradeneeded = () => { r.result.createObjectStore('spaces', { keyPath: 'id' }); r.result.createObjectStore('files'); };
  r.onsuccess = () => ok(r.result); r.onerror = () => { db = null; no(new Error(t('This browser does not let PDFBrick keep files.'))); };
}));
const table = async (n: 'spaces' | 'files', mode: IDBTransactionMode = 'readonly') => (await opened()).transaction(n, mode).objectStore(n);
const under = (s: Space, kind: string) => IDBKeyRange.bound([s.id, kind, ''], [s.id, kind, '\uffff']);
/** the files put in whose record has not come yet (two can be on their way at once), by workspace and name */
const added = new Set<string>(), slot = (s: Space, file: string) => `${s.id}\n${file}`;
const fileIn = (record: Uint8Array): string => { try { return String((JSON.parse(new TextDecoder().decode(record)) as { file?: unknown }).file ?? ''); } catch { return ''; } };
const inBrowser: Store = {
  folders: false,
  list: async () => await wait((await table('spaces')).getAll()) as Space[],
  make: async name => { const s: Space = { id: crypto.randomUUID(), name }; await wait((await table('spaces', 'readwrite')).add(s)); void navigator.storage?.persist?.(); return s; },
  /* (no folder is left behind here, so its files go with it) */
  forget: async s => { const f = await table('files', 'readwrite'); await Promise.all([wait(f.delete(under(s, 'file'))), wait(f.delete(under(s, 'record')))]); await wait((await table('spaces', 'readwrite')).delete(s.id)); },
  records: async s => { const f = await table('files'), [names, all] = await Promise.all([wait(f.getAllKeys(under(s, 'record'))), wait(f.getAll(under(s, 'record')))]) as [string[][], Uint8Array[]]; return all.map((b, i) => ({ name: names[i][2], text: new TextDecoder().decode(b) })); },
  read: async (s, file) => { const b = await wait((await table('files')).get([s.id, 'file', file])) as Uint8Array | undefined; if (!b) throw new Error(t('This version is not here yet.')); return b; },
  add: async (s, file, bytes, record) => {
    const of = record ? fileIn(bytes) : '', mine = record && added.delete(slot(s, of)) ? [s.id, 'file', of] : null;
    try { await wait((await table('files', 'readwrite')).add(bytes, [s.id, record ? 'record' : 'file', file])); }
    catch (e) { if (mine) await wait((await table('files', 'readwrite')).delete(mine)).catch(() => {}); throw e; }
    if (!record) added.add(slot(s, file));
    return file;
  },
};
export const store = (): Store => (isTauri() ? onDisk : inBrowser);
