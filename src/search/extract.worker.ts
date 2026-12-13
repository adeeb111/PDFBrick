// The words of a Word, PowerPoint, Excel or text file for the search index, read off the window's thread: a large file
// (up to 25 MB, unzipped and read with regular expressions) held the window for seconds on a slow PC, and a time limit
// cannot stop work that runs on the window's thread. See folders.ts `unitsOf`.
import { textUnits } from './extract';

self.onmessage = (e: MessageEvent<{ id: number; name: string; bytes: Uint8Array }>) => {
  const { id, name, bytes } = e.data;
  try { postMessage({ id, units: textUnits(name, bytes) }); }
  catch (err) { postMessage({ id, error: String((err as Error)?.message ?? err) }); }
};
