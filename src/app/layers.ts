// Full-window views (Sheets, Notes, Story, Scan, Workflow Studio, Redact, Present) and dialogs sit on top of the window, as
// children of the page body. While one is open it is the only thing the keyboard, the mouse and a screen reader can
// reach: the window under it is made inert, and so is every layer under the top one. The app's own shortcuts check
// topLayer() and leave the keys to the layer.
// Focus goes into a layer when it opens (unless its own code already put it there), and back to the control that
// opened it when it closes, so a keyboard user carries on where they were instead of at the top of the window.

/** The layers, newest last in the page. */
export const LAYERS = '.sheetapp, .noteapp, .storyapp, .scanapp, .studio, .webview, .webstudio, .redact, .present, .dialog-wrap';

const open = () => [...document.body.children].filter((c): c is HTMLElement => c instanceof HTMLElement && c.matches(LAYERS) && !c.hidden);

/** The layer on top, or null when the window itself has the keyboard. */
export const topLayer = (): HTMLElement | null => { const ls = open(); return ls[ls.length - 1] ?? null; };

const FOCUSABLE = 'input:not([type="hidden"]):not(:disabled), select:not(:disabled), textarea:not(:disabled), button:not(:disabled), [href], [tabindex]:not([tabindex="-1"])';

/** The elements this file made inert, so only those are given back. */
const ours = new Set<HTMLElement>();
/** Each open layer and the element that had the focus before it opened. */
const openers = new Map<HTMLElement, HTMLElement | null>();
/** The last two elements that took the focus: a layer that focuses its own field as it opens has already moved it. */
let cur: HTMLElement | null = null, prev: HTMLElement | null = null;

const shown = (el: HTMLElement) => !el.closest('[hidden]') && el.getAttribute('aria-hidden') !== 'true';

/** Where the focus goes in a layer that has not placed it: a field, else the main button, else the first control. */
function focusInto(layer: HTMLElement) {
  const fields = [...layer.querySelectorAll<HTMLElement>('[autofocus], input:not([type="hidden"]):not(:disabled), select:not(:disabled), textarea:not(:disabled)')].filter(shown);
  const main = [...layer.querySelectorAll<HTMLElement>('.primary:not(:disabled)')].filter(shown);
  const any = [...layer.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(shown);
  const to = fields[0] ?? main[main.length - 1] ?? any[0];
  if (to) { to.focus(); return; }
  if (!layer.hasAttribute('tabindex')) layer.tabIndex = -1;
  layer.focus();
}

function sync(app: HTMLElement) {
  const ls = open(), on = ls[ls.length - 1];
  /* (a sheet in a tab leaves the title bar and its tabs in use: only what it covers is out of reach) */
  const under = on?.matches('.tabbed') && app.querySelector('.titlebar') ? [...app.querySelector('.titlebar')!.parentElement!.children].filter((c): c is HTMLElement => c instanceof HTMLElement && !c.matches('.titlebar')) : [app];
  const want = new Set<HTMLElement>(ls.length ? [...under, ...ls.slice(0, -1)] : []);
  for (const l of ls) for (const d of [l, ...l.querySelectorAll<HTMLElement>('[role="dialog"]')]) if (d.getAttribute('role') === 'dialog' && !d.hasAttribute('aria-modal')) d.setAttribute('aria-modal', 'true');
  for (const el of ours) if (!want.has(el)) { el.removeAttribute('inert'); ours.delete(el); }
  for (const el of want) if (!el.hasAttribute('inert')) { el.setAttribute('inert', ''); ours.add(el); }
  // closed layers: the focus goes back to their opener when it fell to the page
  let left: HTMLElement | null = null;
  for (const [l, opener] of openers) {
    if (l.isConnected && !l.hidden) continue;
    openers.delete(l);
    left = opener ?? left;
    const lost = !document.activeElement || document.activeElement === document.body || !document.activeElement.isConnected;
    if (lost && opener?.isConnected && !opener.closest('[inert]')) opener.focus();
  }
  // new layers: remember the opener (one that took the place of a layer just closed has that one's), and move the focus in when the layer's own code did not
  for (const l of ls) {
    if (openers.has(l)) continue;
    const before = [cur, prev].find(x => x && x.isConnected && !l.contains(x) && x !== document.body) ?? (left?.isConnected ? left : null);
    openers.set(l, before);
    if (l === ls[ls.length - 1] && !l.contains(document.activeElement)) focusInto(l);
  }
}

/** The second press of a double click on a dialog's button: the first one closed the dialog, so the second landed on
 *  whatever was under it (a line of the page became an editable copy). It is taken as meant for the dialog, and dropped. */
export function dropStrayPress(win: Window = window) {
  /* (a click made by a key or by the app itself has no count, and is never one) */
  let on: Element | null = null, at = 0, x = 0, y = 0, stray = false;
  const stop = (e: Event) => { e.preventDefault(); e.stopImmediatePropagation(); };
  win.addEventListener('pointerdown', e => {
    stray = !!on && !on.isConnected && e.timeStamp - at < 500 && Math.hypot(e.clientX - x, e.clientY - y) < 8;
    if (stray) { stop(e); return; }
    on = (e.target as Element | null)?.closest?.(LAYERS) ?? null; at = e.timeStamp; x = e.clientX; y = e.clientY;
  }, true);
  for (const k of ['mousedown', 'pointerup', 'mouseup', 'click', 'dblclick'] as const) win.addEventListener(k, e => { if (stray && (k === 'pointerup' || (e as MouseEvent).detail)) stop(e); }, true);
}

/** Escape closes a dialog (and Scan, where dragging a corner does it) also after a click on its title or an empty part of it, which takes the focus out of it: the
 *  key is given to the dialog, once, when nothing else has used it. */
function escapeToDialog(win: Window = window) {
  let on: HTMLElement | null = null;
  win.addEventListener('keydown', e => { on = e.key === 'Escape' && e.isTrusted ? topLayer() : null; }, true);
  win.addEventListener('keydown', e => {
    if (!on || e.key !== 'Escape' || e.defaultPrevented || !on.matches('.dialog-wrap, .scanapp') || on.contains(e.target as Node) || topLayer() !== on) return;
    const to = on; on = null;
    to.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', cancelable: true }));
  });
}

/** Starts watching the page body for layers opening and closing. `app` is the window's own root. */
export function wireLayers(app: HTMLElement) {
  dropStrayPress(); escapeToDialog();
  document.addEventListener('focusin', e => { const t = e.target as HTMLElement; if (t !== cur) { prev = cur; cur = t; } }, true);
  /* (a focused element of a window that has closed is let go: kept, it would keep that whole window in memory) */
  new MutationObserver(() => { if (cur && !cur.isConnected) cur = null; if (prev && !prev.isConnected) prev = null; sync(app); }).observe(document.body, { childList: true });
  addEventListener('pb-layers', () => sync(app));
  sync(app);
}
