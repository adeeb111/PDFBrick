// The kit's work, off the caller's thread: a file that takes too long, or takes the memory, is stopped by ending the
// worker, and the program that asked goes on.
import type { Op, Ops } from './types';
import { work } from './work';

export interface Job { id: number; op: Op; args: Ops[Op]['in'] }
interface Port { postMessage(m: unknown, move: ArrayBuffer[]): void }
/** (told first: a worker that fails before this never started) */
const READY = { id: 0 };
/** Large results are handed over, not copied. */
const moves = (r: object) => Object.values(r).flatMap(v => (ArrayBuffer.isView(v) && v.buffer instanceof ArrayBuffer && v.byteLength === v.buffer.byteLength ? [v.buffer] : []));
const answer = (port: Port) => async (j: Job) => { const r = await work(j.op, j.args as never); port.postMessage({ id: j.id, r }, moves(r)); };

if (typeof process === 'object' && process.versions?.node && !('WorkerGlobalScope' in globalThis)) {
  const { parentPort } = await import(/* @vite-ignore */ 'node:worker_threads'); if (parentPort) { parentPort.on('message', answer(parentPort as unknown as Port)); parentPort.postMessage(READY); }
} else { const me = globalThis as unknown as Port & { onmessage: (e: { data: Job }) => void }, go = answer(me); me.onmessage = e => void go(e.data); me.postMessage(READY, []); }
export {};
