// The kit (kit/) in the app: the same code that runs in Node on a server, in a worker of the app's own.
import { makeKit, type Thread } from '../../kit/src/client';
import type { FontAsk } from './kit-fonts';

const thread = (): Thread => {
  const w = new Worker(new URL('./kit.worker.ts', import.meta.url), { type: 'module' });
  w.addEventListener('message', (e: MessageEvent<Partial<FontAsk>>) => { const { font, kind, name } = e.data; if (font === undefined) return; void import('../text/app-fonts').then(F => { const read = kind === 'own' ? F.ownFetch : F.installed; return read(name!); }).catch(() => null).then(bytes => w.postMessage({ font, bytes })); });
  return { post: m => w.postMessage(m), onMessage: f => { w.onmessage = e => f(e.data as { id: number; r: unknown }); }, onError: f => { w.onerror = e => { e.preventDefault(); f(e); }; }, end: () => w.terminate() };
};
/* (without workers, as in the tests, the work is done here) */
export const kit = makeKit({ thread: typeof Worker === 'undefined' ? undefined : thread, version: __APP_VERSION__, alone: why => console.warn('The kit works without its worker:', why) });
