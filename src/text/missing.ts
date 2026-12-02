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
    /* offline in the browser, the Chinese, Korean and symbol fonts may simply not be fetched yet (final review P3-3) */
    const offline = typeof navigator !== 'undefined' && navigator.onLine === false && !('__TAURI_INTERNALS__' in globalThis);
    const msg = offline ? t('These characters need a font that is fetched once while online, so the PDF leaves them out for now: {list}', { list })
      : t('No font here has these characters, so the PDF leaves them out: {list}', { list });
    shown.push(msg);
    if (typeof document !== 'undefined') void import('../app/dom').then(m => m.toast(msg, 'bad')).catch(() => undefined);
  }, 0);
}
