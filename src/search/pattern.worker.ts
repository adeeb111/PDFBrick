// Runs a person's own pattern off the window's thread (pattern.ts): one that never ends is stopped with this worker.
import { matchesIn } from './pattern';

self.onmessage = (e: MessageEvent<{ id: number; source: string; flags: string; texts: string[]; most: number }>) => {
  const { id, source, flags, texts, most } = e.data;
  postMessage({ id, found: matchesIn(new RegExp(source, flags), texts, most) });
};
