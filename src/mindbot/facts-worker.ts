// Makes MindBot's facts of a file, off the page: one long file of code takes seconds, and the window and Ask's own
// reads would wait for it (40,947 files, 2026-12-30). A worker of its own, so an answer never waits for it either.
import { savedFacts } from 'mindbot/folder';

type Given = Parameters<typeof savedFacts>[0];
self.onmessage = (e: MessageEvent<{ id: number; doc: Given }>) => {
  const { id, doc } = e.data;
  try { self.postMessage({ id, x: savedFacts(doc) }); } catch (err) { self.postMessage({ id, error: String((err as Error)?.message ?? err) }); }
};
