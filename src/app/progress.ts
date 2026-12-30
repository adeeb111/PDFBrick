// Progress for work that can take a while (reading a big file, OCR, packing a project): a small panel above the status
// bar with what is happening, how far it is when that is known, and Cancel when the work can really stop. It appears
// only after half a second, so quick jobs never flash it. Not modal: the rest of the window stays usable.
import { esc } from './dom';
import { t } from '../i18n/i18n';

export interface Progress { set(fraction: number | null, text?: string): void; done(): void; signal: AbortSignal }
const SHOW_AFTER = 500;
/** The panels of work going on now. */
const going = new Set<Progress>();
/** Whether work with a panel of its own is going on, besides `but`. */
export const panelsOpen = (but: Progress | null): boolean => [...going].some(p => p !== but);

export function progress(label: string, cancellable = true): Progress {
  const ctl = new AbortController();
  let el: HTMLElement | null = null, frac: number | null = null, text = '', finished = false, stopping = false;
  const draw = () => {
    if (!el) return;
    /* (written only when it says something else: a screen reader reads each change; after Cancel it stays Stopping…) */
    const line = el.querySelector('.pg-text')!, now = stopping ? t('Stopping…') : text || label;
    if (line.textContent !== now) line.textContent = now;
    const bar = el.querySelector<HTMLElement>('.pg-bar')!;
    bar.classList.toggle('indef', frac === null);
    if (frac === null) bar.removeAttribute('aria-valuenow'); else bar.setAttribute('aria-valuenow', String(Math.round(Math.max(0, Math.min(1, frac)) * 100)));
    if (frac !== null) bar.querySelector<HTMLElement>('i')!.style.transform = `scaleX(${Math.max(0.02, Math.min(1, frac))})`;
  };
  const timer = window.setTimeout(() => {
    if (finished) return;
    el = document.createElement('div');
    el.className = 'pgpanel'; el.setAttribute('role', 'status'); el.setAttribute('aria-atomic', 'false');
    el.innerHTML = `<div class="pg-row"><span class="pg-text">${esc(label)}</span>${cancellable ? `<button class="lnk pg-cancel" data-cancel>${esc(t('Cancel'))}</button>` : ''}</div><div class="pg-bar" role="progressbar" aria-label="${esc(label)}" aria-valuemin="0" aria-valuemax="100"><i></i></div>`;
    el.querySelector('[data-cancel]')?.addEventListener('click', e => { stopping = true; (e.currentTarget as HTMLElement).setAttribute('aria-disabled', 'true'); ctl.abort(); draw(); });
    document.body.append(el);
    draw();
    /* Ask's line at the foot, quiet: your words for a running job if you gave some; past two minutes, "Big one…".
       A new line at most every 30 seconds, swapped at once */
    const ask = () => void import('../agent/talk').then(T => {
      if (!el || finished) return;
      const long = Date.now() - began > 120_000, w = long ? T.momentLine('busy.long') : T.moment('busy.working', label);
      let foot = el.querySelector<HTMLElement>('.pg-ask');
      if (!w) { foot?.remove(); return; }
      if (!foot) { foot = document.createElement('p'); foot.className = 'pg-ask'; el.append(foot); }
      foot.textContent = w;
    });
    ask(); asking = window.setInterval(ask, 30_000);
  }, SHOW_AFTER);
  const began = Date.now();
  let asking = 0;
  const it: Progress = {
    signal: ctl.signal,
    set(f, s) { frac = f; if (s !== undefined) text = s; draw(); },
    done() { finished = true; clearTimeout(timer); clearInterval(asking); el?.remove(); el = null; going.delete(it); },
  };
  going.add(it);
  return it;
}

/** Thrown when the person pressed Cancel; callers say "Stopped" rather than reporting an error. */
export class Cancelled extends Error { constructor() { super('cancelled'); } }
