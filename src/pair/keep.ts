// Where a file from the phone goes on the PC. The Windows app writes it to Downloads ▸ From my phone while it arrives
// (src-tauri/src/incoming.rs); in a browser it is held in memory and handed to the browser's own downloads.
import { isTauri } from '../app/native';
import type { Sink } from './link';

/** The Windows app takes files up to this size; a browser up to link.ts MAX_FILE. */
export const TO_DISK = 100 * 1024 ** 3;
const PIECE = 2 * 1024 * 1024;

export async function toDisk(name: string, size: number): Promise<Sink> {
  const { invoke } = await import('@tauri-apps/api/core'), id = await invoke<number>('incoming_new', { name: encodeURIComponent(name), size });
  /* (small parts are put together first: each trip to the disk costs the same) */
  let wait: Uint8Array[] = [], held = 0;
  const write = async () => { if (!held) return; const b = new Uint8Array(held); let at = 0; for (const p of wait) { b.set(p, at); at += p.length; } wait = []; held = 0; await invoke('incoming_write', b, { headers: { 'x-id': String(id) } }); };
  return {
    async part(b) { wait.push(b); held += b.length; if (held >= PIECE) await write(); },
    async end() { await write(); return { path: await invoke<string>('incoming_done', { id }) }; },
    drop() { wait = []; held = 0; void invoke('incoming_drop', { id }).catch(() => {}); },
  };
}
export const keeps = () => (isTauri() ? { max: TO_DISK, sink: toDisk } : {});
export function downloadBlob(name: string, blob: Blob) {
  const url = URL.createObjectURL(blob), a = document.createElement('a'); a.href = url; a.download = name; a.click();
  /* (a large file takes the browser a while to copy) */
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
