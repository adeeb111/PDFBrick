// Progress for work that can take a while (reading a big file, OCR, packing a project): a small panel above the status
// bar with what is happening, how far it is when that is known, and Cancel when the work can really stop. It appears
// only after half a second, so quick jobs never flash it. Not modal: the rest of the window stays usable.
import { esc } from './dom';

export interface Progress { set(fraction: number | null, text?: string): void; done(): void; signal: AbortSignal }
const SHOW_AFTER = 500;

export function progress(label: string, cancellable = true): Progress {
  const ctl = new AbortController();
  let el: HTMLElement | null = null, frac: number | null = null, text = '', finished = false;
  const draw = () => {
    if (!el) return;
    el.querySelector('.pg-text')!.textContent = text || label;
    const bar = el.querySelector<HTMLElement>('.pg-bar')!;
    bar.classList.toggle('indef', frac === null);
    if (frac !== null) bar.querySelector<HTMLElement>('i')!.style.transform = `scaleX(${Math.max(0.02, Math.min(1, frac))})`;
  };
  const timer = window.setTimeout(() => {
    if (finished) return;
    el = document.createElement('div');
    el.className = 'pgpanel'; el.setAttribute('role', 'status');
    el.innerHTML = `<div class="pg-row"><span class="pg-text">${esc(label)}</span>${cancellable ? '<button class="lnk pg-cancel" data-cancel>Cancel</button>' : ''}</div><div class="pg-bar"><i></i></div>`;
    el.querySelector('[data-cancel]')?.addEventListener('click', () => { ctl.abort(); if (el) el.querySelector('.pg-text')!.textContent = 'Stopping…'; });
    document.body.append(el);
    draw();
  }, SHOW_AFTER);
  return {
    signal: ctl.signal,
    set(f, t) { frac = f; if (t !== undefined) text = t; draw(); },
    done() { finished = true; clearTimeout(timer); el?.remove(); el = null; },
  };
}

/** Thrown when the person pressed Cancel; callers say "Stopped" rather than reporting an error. */
export class Cancelled extends Error { constructor() { super('cancelled'); } }
export const stopIf = (s?: AbortSignal) => { if (s?.aborted) throw new Cancelled(); };
