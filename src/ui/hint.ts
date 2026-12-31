// The ? on tiles and tools: one small tip that says a little more about what the item does. It opens on hover after a
// short wait (straight away once one tip has been open), on keyboard focus, and on tap; Escape or a tap elsewhere
// closes it. One tip element serves the whole app.
import { esc } from '../core/esc';
import { toolIcon } from './tool-icons';
import { t } from '../i18n/i18n';

/** The ? button. Put it beside (never inside) the button it explains, in the same wrapper. It is not a Tab stop of
 *  its own: focusing the button it explains with the keyboard shows the same tip, so Tab does not double. */
export const hintBtn = (text: string, label: string) =>
  `<button type="button" class="hint-q" tabindex="-1" data-hint="${esc(text)}" aria-label="${esc(t('About {name}', { name: label }))}">${toolIcon('help', 'ico')}</button>`;

/** The ? that belongs to a focused button, if it has one. */
const partner = (el: HTMLElement) => el.parentElement?.querySelector<HTMLElement>(':scope > .hint-q') ?? null;

let tip: HTMLDivElement | null = null, owner: HTMLElement | null = null, said: HTMLElement | null = null, timer = 0, warmUntil = 0;

function show(b: HTMLElement, by: HTMLElement = b) {
  clearTimeout(timer);
  if (!tip) { tip = document.createElement('div'); tip.className = 'hint-tip'; tip.setAttribute('role', 'tooltip'); tip.id = 'hint-tip'; document.body.append(tip); }
  if (!tip.isConnected) document.body.append(tip);
  said?.removeAttribute('aria-describedby');
  owner?.classList.remove('open');
  owner = b; said = by;
  b.classList.add('open');
  tip.textContent = b.dataset.hint ?? '';
  by.setAttribute('aria-describedby', 'hint-tip');
  // instant when another tip was open a moment ago, so moving along a row feels quick
  tip.classList.toggle('instant', Date.now() < warmUntil);
  tip.classList.remove('on');
  tip.style.left = '0px'; tip.style.top = '0px';
  const r = b.getBoundingClientRect(), w = tip.offsetWidth, h = tip.offsetHeight, pad = 8;
  const below = r.top - h - 8 < pad;
  const left = Math.min(innerWidth - w - pad, Math.max(pad, r.left + r.width / 2 - w / 2));
  tip.style.left = `${left}px`;
  tip.style.top = `${below ? r.bottom + 8 : r.top - h - 8}px`;
  // grows from the ? it belongs to
  tip.style.transformOrigin = `${r.left + r.width / 2 - left}px ${below ? '0' : '100%'}`;
  /* (not when it was closed again before the next frame: a quick pass over a ? would leave it shown for good) */
  requestAnimationFrame(() => { if (owner === b) tip?.classList.add('on'); });
}

function hide() {
  clearTimeout(timer);
  if (!tip) return;
  if (tip.classList.contains('on')) warmUntil = Date.now() + 500;
  tip.classList.remove('on');
  if (!owner) return;
  said?.removeAttribute('aria-describedby');
  owner.classList.remove('open');
  owner = said = null;
}

let wired = false;
/** Wires every ? in the document, now and later. Safe to call more than once. */
export function wireHints() {
  if (wired) return;
  wired = true;
  const q = (e: Event) => (e.target as HTMLElement).closest?.<HTMLElement>('[data-hint]') ?? null;
  document.addEventListener('pointerover', e => {
    const b = q(e); if (!b || (e as PointerEvent).pointerType !== 'mouse' || b === owner) return;
    clearTimeout(timer);
    timer = window.setTimeout(() => show(b), Date.now() < warmUntil ? 0 : 280);
  });
  document.addEventListener('pointerout', e => { const b = q(e); if (b && !b.contains((e as PointerEvent).relatedTarget as Node)) hide(); });
  document.addEventListener('focusin', e => {
    const t = e.target as HTMLElement, b = q(e) ?? (t.matches?.(':focus-visible') ? partner(t) : null);
    if (!b || b === owner) return;
    clearTimeout(timer);
    timer = window.setTimeout(() => show(b, t), 400);
  });
  document.addEventListener('focusout', e => { if (owner && (q(e) || partner(e.target as HTMLElement) === owner)) hide(); });
  // a tap (or click) opens and closes it, and never runs the tile underneath
  document.addEventListener('click', e => {
    const b = q(e);
    if (!b) { hide(); return; }
    e.preventDefault(); e.stopPropagation();
    if (owner === b) hide(); else show(b);
  }, true);
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && owner) { e.preventDefault(); hide(); } });
  document.addEventListener('scroll', hide, true);
}
