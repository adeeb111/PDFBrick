// A file of the kit that is not code (a decoder's program): read from the disk in Node, fetched in a page or a worker.
// `url` comes from an import ending in ?url.
import { Refused } from './types';

export const place = (url: string) => new URL(/* @vite-ignore */ url, import.meta.url);
/** (unbuilt, in the tests: the address is one of the project's folder) */
export const onDisk = (url: string) => (import.meta.env.DEV ? `${process.cwd()}${url}` : place(url));
export async function asset(url: string): Promise<Uint8Array> {
  const at = place(url);
  if (at.protocol === 'file:') { const b = await (await import(/* @vite-ignore */ 'node:fs/promises')).readFile(onDisk(url)); return new Uint8Array(b.buffer as ArrayBuffer, b.byteOffset, b.length); }
  const r = await fetch(at.href); if (!r.ok) throw new Refused('failed', 'A part of the kit could not be loaded.');
  return new Uint8Array(await r.arrayBuffer());
}
