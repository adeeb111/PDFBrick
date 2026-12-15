/* Time limits for waits on something PDFBrick does not control (an engine worker, a backend call on a network folder,
   OCR): nothing may wait for ever. A wait that runs out rejects with `TimeLimit`, and `onLate` is called so the caller
   can stop what it left running (terminate a worker, restart an engine). The work itself is not cancelled here. */
import { t } from '../i18n/i18n';

/** A wait that ran out of time. */
export class TimeLimit extends Error {
  constructor(what: string, readonly ms: number) { super(t('{what} took longer than {n} s.', { what, n: Math.round(ms / 1000) })); this.name = 'TimeLimit'; }
}

/** `p`, or a `TimeLimit` rejection after `ms`. The wait ends then, the work does not by itself, so every caller says what
 *  becomes of it (PB-A14): `onLate` stops it, run once when the time runs out, or 'dropped' where an answer that comes
 *  late is harmless and read by nobody. */
export function within<T>(p: Promise<T>, ms: number, what: string, onLate: (() => void) | 'dropped'): Promise<T> {
  if (!(ms > 0) || !Number.isFinite(ms)) return p;
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      try { if (onLate !== 'dropped') onLate(); } catch { /* (stopping it is best effort) */ }
      reject(new TimeLimit(what, ms));
    }, ms);
    p.then(v => { clearTimeout(timer); resolve(v); }, e => { clearTimeout(timer); reject(e); });
  });
}

/** `p`, or `fallback` after `ms` (for a look whose answer may be skipped: a file's stamp, an owner file). */
export function orElse<T, F>(p: Promise<T>, ms: number, fallback: F): Promise<T | F> {
  return within(p, ms, 'a wait', 'dropped').catch(e => { if (e instanceof TimeLimit) return fallback; throw e; });
}
