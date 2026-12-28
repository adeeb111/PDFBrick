// The kit in one folder, for Node 22 and for a page: `import { kit } from './kit.js'`. Its worker is the file beside it.
import { makeKit, type Thread } from './client';

declare const __KIT_VERSION__: string;
const node = typeof process === 'object' && !!process.versions?.node && typeof window === 'undefined';
const at = new URL(/* @vite-ignore */ './worker.js', import.meta.url);
const threads = node ? await import(/* @vite-ignore */ 'node:worker_threads') : null;
function thread(): Thread {
  if (threads) {
    const w = new threads.Worker(at, { resourceLimits: { maxOldGenerationSizeMb: 1024 } }); w.unref(); let hear: (m: { id: number; r: unknown }) => void = () => {}, err: (e: unknown) => void = () => {};
    w.on('message', m => { w.unref(); hear(m); }); w.on('error', e => err(e)); w.on('exit', () => err(new Error('ended')));
    return { post: m => { w.ref(); w.postMessage(m); }, onMessage: f => { hear = f; }, onError: f => { err = f; }, end: () => { err = () => {}; void w.terminate(); } };
  }
  const w = new Worker(at, { type: 'module' });
  return { post: m => w.postMessage(m), onMessage: f => { w.onmessage = e => f(e.data); }, onError: f => { w.onerror = e => { e.preventDefault(); f(e); }; }, end: () => w.terminate() };
}
export const kit = makeKit({ thread, version: __KIT_VERSION__ });
export * from './types';
