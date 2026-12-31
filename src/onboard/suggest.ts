/* Suggestions: one quiet button (beside Read) that opens a short list of what makes sense now, worked out when it is
   opened: what is waiting for you (a sentence that needs a source, a test that fails), what fits the selection, and
   the usual next steps for this kind of file. Nothing shows by itself; a dot on the button says something is waiting.
   Any feature adds its own items with registerSuggestions: a function from the moment (workspace, file, selection)
   to items. It is asked each time, so the list follows what you are doing. Ctrl+. opens it from anywhere. */
import { esc } from '../core/esc';
import { state } from '../app/state';
import { t } from '../i18n/i18n';

export type Group = 'waiting' | 'selected' | 'file';
export interface Suggestion {
  id: string; group: Group; label: string; hint: string;
  /** inner SVG paths (24×24, stroked) */ icon?: string;
  /** a key that does the same, shown at the end */ key?: string;
  run: (anchor: HTMLElement) => unknown;
}
/** Where things are when the list is asked for. */
export interface Moment { workspace: string; docId: string | null; selection: Selection | null; /** only the dot is asked for: what is waiting, nothing for the file or the selection */ dot?: boolean }
export type Provider = (m: Moment) => Suggestion[] | Promise<Suggestion[]>;

const providers: Provider[] = [];
/** A feature's own suggestions. Keep the function quick: it runs each time the list opens and when the dot is checked. */
export function registerSuggestions(p: Provider) { providers.push(p); }

const moment = (): Moment => ({ workspace: state.workspace, docId: state.activeDoc ?? null, selection: typeof getSelection === 'function' ? getSelection() : null });
/** Every provider's items, in group order; a provider that fails is left out, never the whole list. */
export async function collect(m: Moment = moment()): Promise<Suggestion[]> {
  const all = (await Promise.all(providers.map(p => Promise.resolve().then(() => p(m)).catch(() => [] as Suggestion[])))).flat();
  const seen = new Set<string>();
  const order: Group[] = ['waiting', 'selected', 'file'];
  return all.filter(s => !seen.has(s.id) && seen.add(s.id)).sort((a, b) => order.indexOf(a.group) - order.indexOf(b.group));
}

const GROUP = (g: Group) => (g === 'waiting' ? t('Waiting for you') : g === 'selected' ? t("For what's selected") : t('For this file'));
const WARN = '<path d="M12 3 2 21h20z"/><path d="M12 10v4M12 17h.01"/>';
const DOT = '<circle cx="12" cy="12" r="2"/>';

let open: HTMLElement | null = null, closeOpen: ((back: boolean) => void) | null = null;
/** The list under a button, with the given items (or every provider's, when none are given). */
export async function openSuggestions(anchor: HTMLElement, given?: Suggestion[], byKey = false) {
  if (open) { closeOpen?.(false); return; }
  const items = given ?? await collect();
  /* a second open while the first was still collecting: one list only */
  if (open) return;
  const m = document.createElement('div');
  m.className = 'menu suggestmenu'; m.setAttribute('role', 'menu'); m.setAttribute('aria-label', t('Suggestions'));
  let last: Group | null = null;
  m.innerHTML = (items.length ? items.map((s, i) => {
    const head = s.group !== last ? `<h4 role="presentation">${esc(GROUP(s.group))}</h4>` : ''; last = s.group;
    return `${head}<button role="menuitem" class="sg${s.group === 'waiting' ? ' warn' : ''}" data-i="${i}"><span class="sgic"><svg class="ico sm" viewBox="0 0 24 24" aria-hidden="true">${s.icon ?? (s.group === 'waiting' ? WARN : DOT)}</svg></span><b>${esc(s.label)}</b>${s.key ? `<kbd>${esc(s.key)}</kbd>` : '<span></span>'}<small>${esc(s.hint)}</small></button>`;
  }).join('') : `<p class="hint sgnone">${esc(t('Nothing to suggest here yet. Open a file or select something.'))}</p>`)
    + `<div class="sgfoot"><span>${esc(t("Changes with what you're doing"))}</span><kbd>Ctrl+.</kbd></div>`;
  /* a click grows it from the button; a key press shows it at once (a shortcut used often never waits on motion) */
  if (!byKey) m.classList.add('enter');
  document.body.append(m);
  if (!byKey) requestAnimationFrame(() => m.classList.remove('enter'));
  const r = anchor.getBoundingClientRect(), w = Math.min(400, innerWidth - 16);
  m.style.cssText = `position:fixed;top:${r.bottom + 6}px;left:${Math.max(8, Math.min(r.right - w, innerWidth - w - 8))}px;width:${w}px`;
  anchor.setAttribute('aria-expanded', 'true');
  open = m;
  const done = (back: boolean) => { m.remove(); open = null; closeOpen = null; anchor.setAttribute('aria-expanded', 'false'); document.removeEventListener('pointerdown', away, true); if (back) anchor.focus(); };
  closeOpen = done;
  const away = (e: Event) => { if (!m.contains(e.target as Node) && !anchor.contains(e.target as Node)) done(false); };
  document.addEventListener('pointerdown', away, true);
  m.addEventListener('keydown', e => {
    const bs = [...m.querySelectorAll<HTMLButtonElement>('button')], k = bs.indexOf(document.activeElement as HTMLButtonElement);
    if (e.key === 'Escape' || e.key === 'Tab') { e.preventDefault(); done(true); }
    if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && bs.length) { e.preventDefault(); bs[(k + (e.key === 'ArrowDown' ? 1 : -1) + bs.length) % bs.length].focus(); }
    if (e.key === 'Home' || e.key === 'End') { e.preventDefault(); bs[e.key === 'Home' ? 0 : bs.length - 1]?.focus(); }
  });
  m.addEventListener('click', e => { const b = (e.target as HTMLElement).closest<HTMLElement>('[data-i]'); if (!b) return; const s = items[Number(b.dataset.i)]; done(false); void s.run(anchor); });
  m.querySelector<HTMLButtonElement>('button')?.focus();
}

/** The dot on the button: something is waiting. Checked after each change of file or workspace (the providers are
 *  quick); nothing is drawn while the list is off. */
let checking = 0;
export async function updateDot(btn: HTMLElement) {
  /* the Ask button (Ask PDFBrick) is on every screen, whatever the suggestions setting; that setting only turns off the
     dot that says something is waiting */
  btn.hidden = false;
  /* turning it off also outdates a check still running, so that check cannot draw the dot again */
  if (state.prefs.suggestions === 'off') { checking++; btn.classList.remove('has'); btn.setAttribute('aria-label', t('Ask PDFBrick')); return; }
  const n = ++checking, waiting = (await collect({ ...moment(), selection: null, dot: true })).filter(s => s.group === 'waiting').length;
  if (n !== checking) return;
  btn.classList.toggle('has', waiting > 0);
  btn.setAttribute('aria-label', waiting ? t('Ask PDFBrick: something is waiting for you') : t('Ask PDFBrick'));
}

/* Ctrl+. (Cmd+. on a Mac) opens Ask PDFBrick from anywhere, with these suggestions in it: whatever the suggestions
   setting, as the Ask button is (that setting only turns off the dot) */
if (typeof document !== 'undefined') document.addEventListener('keydown', e => {
  if (e.key !== '.' || !(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey) return;
  e.preventDefault(); void import('../agent/chat-ui').then(m => m.toggleChat({ keyboard: true }));
});
