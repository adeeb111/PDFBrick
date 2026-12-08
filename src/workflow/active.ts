// The workflow runs going on now (Studio's and the watched folders'): closing PDFBrick asks first, and stops them cleanly.
const now = new Map<{ now: boolean }, { name: string; done: Promise<unknown> }>();

/** Runs `work`, known by the workflow's name and stopped by `stop`. */
export async function during<T>(name: string, stop: { now: boolean }, work: () => Promise<T>): Promise<T> {
  const done = work();
  now.set(stop, { name, done: done.catch(() => undefined) });
  try { return await done; } finally { now.delete(stop); }
}

export const running = () => [...now.values()].map(r => r.name);

/** Asks every run to stop after the file it is on, and waits until they have (at most `ms`: a run cut off there is
 *  finished or taken back at the next start). */
export async function stopAll(ms = 20_000) {
  const all = [...now].map(([stop, r]) => { stop.now = true; return r.done; });
  if (all.length) await Promise.race([Promise.all(all), new Promise(r => setTimeout(r, ms))]);
}
