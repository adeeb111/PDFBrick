// Where a .brickweb file is read from and saved to: through the desktop app, a piece at a time both ways, or in the
// browser from the file chosen and into a download.
import { fromBlob, fromBytes, type Sink, type Source } from './zip';

export const desktop = () => typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
const invoke = async <T,>(cmd: string, args?: Record<string, unknown> | Uint8Array, headers?: Record<string, string>) => (await import('@tauri-apps/api/core')).invoke<T>(cmd, args, headers ? { headers } : undefined);

/** The file opened: where its bytes are, and on the desktop the file itself as it was then (Save writes back to it). */
export interface Held { src: Source; path?: string; stamp?: string; blob?: Blob }
export async function hold(f: { bytes?: Uint8Array; path?: string; blob?: Blob }): Promise<Held> {
  if (f.path && desktop()) {
    const path = f.path, { size, stamp } = await invoke<{ size: number; stamp: string }>('archive_open', { path });
    return { path, stamp, src: { size, read: async (at, len) => new Uint8Array(await invoke<ArrayBuffer>('archive_read', { path, at, len, stamp })) } };
  }
  const blob = f.blob ?? new Blob([f.bytes as Uint8Array<ArrayBuffer>]);
  return { blob, src: f.blob ? fromBlob(blob) : fromBytes(f.bytes!) };
}

export type Where = { over: true } | { name: string; zip?: boolean };
/** A new file: written to as it is made, then put in its place. `from`: the file parts of it are carried over from. */
export async function make(from: Held | null, fill: (s: Sink) => Promise<void>, where: Where): Promise<Held | null> {
  if (!desktop()) {
    /* (the parts carried over stay the browser's own references into the file chosen: nothing is copied into memory) */
    const parts: BlobPart[] = [];
    await fill({ write: async b => { parts.push(b.slice() as Uint8Array<ArrayBuffer>); }, copy: async (at, len) => { parts.push(from!.blob!.slice(at, at + len)); } });
    const blob = new Blob(parts, { type: 'zip' in where && where.zip ? 'application/zip' : 'application/vnd.brickweb+zip' });
    /* (clicked without being put in the page: a click on a link in the page is the app's, not the browser's) */
    const a = document.createElement('a'), url = URL.createObjectURL(blob);
    a.href = url; a.download = 'name' in where ? where.name : 'website.brickweb'; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
    return { blob, src: fromBlob(blob) };
  }
  const token = await invoke<string>('archive_new');
  let wait: Uint8Array[] = [], held = 0;
  const flush = async () => { if (!held) return; const b = new Uint8Array(held); let i = 0; for (const p of wait) { b.set(p, i); i += p.length; } wait = []; held = 0; await invoke('archive_add', b, { 'x-token': token }); };
  const write = async (b: Uint8Array) => {
    for (let i = 0; i < b.length; i += 8 << 20) { const p = b.slice(i, i + (8 << 20)); wait.push(p); held += p.length; if (held >= 1 << 20) await flush(); }
  };
  try {
    await fill({ write, copy: async (at, len) => {
      /* (small parts are gathered; a large one goes from file to file without coming here) */
      if (len <= 256 * 1024) { await write(await from!.src.read(at, len)); return; }
      if (!from!.path) { for (let i = 0; i < len; i += 4 << 20) await write(await from!.src.read(at + i, Math.min(4 << 20, len - i))); return; }
      await flush(); await invoke('archive_copy', { token, path: from!.path, at, len, stamp: from!.stamp });
    } });
    await flush();
  } catch (e) { await invoke('archive_drop', { token }).catch(() => undefined); throw e; }
  const over = 'over' in where, done = await invoke<{ path: string; stamp: string } | null>('archive_done', { token, over: over ? from!.path : null, stamp: over ? from!.stamp : null, name: over ? '' : where.name, zip: !over && !!where.zip });
  if (!done) return null;
  return 'zip' in where && where.zip ? { ...done, src: fromBytes(new Uint8Array()) } : hold({ path: done.path });
}
/** A new file made in memory, not saved anywhere yet. */
export async function memory(fill: (s: Sink) => Promise<void>): Promise<Held> {
  const parts: BlobPart[] = []; await fill({ write: async b => { parts.push(b.slice() as Uint8Array<ArrayBuffer>); }, copy: async () => { throw new Error('nothing to copy'); } });
  const blob = new Blob(parts); return { blob, src: fromBlob(blob) };
}
