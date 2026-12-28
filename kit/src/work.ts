// Does one call, in the worker (worker.ts) or where the caller is. Each part is loaded when it is first asked for: a
// program that only draws never loads a PDF reader. What a reader throws is turned into an answer, never passed on.
import { FORMAT, Refused, type KitError, type Op, type Ops, type Result } from './types';

const PARTS: { [K in Op]: () => Promise<(a: Ops[K]['in']) => Promise<Ops[K]['out']> | Ops[K]['out']> } = {
  identify: async () => (await import('./identify')).identify,
  readText: async () => (await import('./read')).readText,
  pdfLines: async () => (await import('./read')).pdfLines,
  renderPage: async () => (await import('./render')).renderPage,
  draw: async () => (await import('./draw')).draw,
  photoInfo: async () => (await import('./photo')).photoInfo,
  openPhoto: async () => (await import('./photo')).openPhoto,
};
export const OPS = Object.keys(PARTS) as Op[];

export const no = (code: KitError['code'], message: string): { v: 1; ok: false; error: KitError } => ({ v: FORMAT, ok: false, error: { code, message } });
const failed = (e: unknown) => {
  if (e instanceof Refused) return no(e.code, e.message);
  const m = String((e as Error)?.message ?? e);
  if (/password|encrypted/i.test(m)) return no('locked', 'It is locked with a password.');
  if (/out of memory|Array buffer allocation|memory access|unreachable/i.test(m)) return no('failed', 'It needs more memory than there is.');
  return no('damaged', 'The file looks damaged or cut short.');
};
export async function work<K extends Op>(op: K, a: Ops[K]['in']): Promise<Result<Ops[K]['out']>> {
  try { return { v: FORMAT, ok: true, ...(await (await PARTS[op]())(a)) } as Result<Ops[K]['out']>; } catch (e) { return failed(e); }
}
