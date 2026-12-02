// Letters no font could draw: the PDF writers report them here, and the person is told once which ones were left
// out, rather than finding them missing in the saved file.
import { t } from '../i18n/i18n';

const told = new Set<string>();
let pending: string[] = [];
let timer: ReturnType<typeof setTimeout> | null = null;
/** Tests read what would have been shown. */
export const shown: string[] = [];

/** Notes letters drawn as nothing. A letter is reported once per session; those found during one save share one message. */
export function noteMissing(chars: Iterable<string>) {
  for (const c of chars) if (c.trim() && !told.has(c)) { told.add(c); pending.push(c); }
  if (!pending.length || timer) return;
  timer = setTimeout(() => {
    const list = pending.slice(0, 8).join(' ') + (pending.length > 8 ? ' …' : '');
    pending = []; timer = null;
    const msg = t('No font here has these characters, so the PDF leaves them out: {list}', { list });
    shown.push(msg);
    if (typeof document !== 'undefined') void import('../app/dom').then(m => m.toast(msg, 'bad')).catch(() => undefined);
  }, 0);
}
