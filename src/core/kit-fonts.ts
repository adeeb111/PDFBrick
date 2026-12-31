// The kit's worker in the app asks the page for the whole fonts it names a PDF's letters with (a worker cannot ask
// Windows for the installed ones, and knows no address for PDFBrick's own). core/kit.ts answers.
import { fontFiles } from '../text/font-files';

export interface FontAsk { font: number; kind: 'own' | 'installed'; name: string }
export interface FontAnswer { font: number; bytes: Uint8Array | null }
const me = globalThis as unknown as { postMessage(m: FontAsk): void; addEventListener(t: 'message', f: (e: MessageEvent) => void): void };
const waiting = new Map<number, (b: Uint8Array | null) => void>(); let seq = 0;
/* (heard before the kit's own listener, which is for its calls) */
me.addEventListener('message', e => { const a = e.data as Partial<FontAnswer>; if (a.font === undefined) return; e.stopImmediatePropagation(); waiting.get(a.font)?.(a.bytes ?? null); waiting.delete(a.font); });
const fromPage = (kind: FontAsk['kind']) => (name: string) => new Promise<Uint8Array | null>(done => { waiting.set(++seq, done); me.postMessage({ font: seq, kind, name }); });
fontFiles.own = fromPage('own'); fontFiles.installed = fromPage('installed');
