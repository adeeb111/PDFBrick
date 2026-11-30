// Runs one reader on one file, away from the page (see readers.ts). Errors go back as their message only.
import { READERS, type ReaderId } from './readers';

self.onmessage = async (e: MessageEvent<{ id: ReaderId; bytes: Uint8Array; name: string }>) => {
  const { id, bytes, name } = e.data;
  try {
    if (typeof READERS[id] !== 'function') throw new Error(`no reader called ${String(id)}`);
    const out = await (READERS[id] as (b: Uint8Array, n: string) => unknown)(bytes, name);
    (self as unknown as Worker).postMessage({ ok: true, out });
  } catch (err) {
    const plain = err instanceof RangeError || err instanceof TypeError;
    (self as unknown as Worker).postMessage({ ok: false, message: err instanceof Error ? err.message : String(err), plain });
  }
};
