// Opening a button's menu the way a keyboard expects: the first choice is focused, the arrows, Home and End go through
// the choices, and Esc, Tab, a click elsewhere or a choice close it (Esc goes back to the button).
// `keyMenu` is the same for a menu, pop-up or small toolbar that is made when it opens: every pop-up the app makes uses
// it, so all of them answer the keys the same way.

export interface KeyMenuOptions {
  /** The button it opened from: Esc goes back to it, and a press on it is left to its own click. */
  anchor?: HTMLElement | null;
  /** Takes the menu away (removes or hides it). Called once. */
  close: () => void;
  /** The choices the keys go through; by default its menu items and buttons that are on and showing, not those of a
   *  smaller menu opened inside it. */
  items?: () => HTMLElement[];
  /** A toolbar: Left and Right go through it too. */
  across?: boolean;
  /** Focus its first choice now (the default). A pop-up that should not take the focus from the text being selected
   *  leaves it where it is; `focus()` moves it in later. */
  focus?: boolean;
}
export interface KeyMenu {
  /** Closes it; `back` puts the focus back on its button (or where it was before it came in). */
  close: (back?: boolean) => void;
  /** Moves the focus to its checked choice, or else its first. */
  focus: () => void;
}

/* the menus open now, innermost last: only the innermost answers the keys, and closing one closes those inside it */
const open: { menu: HTMLElement; close: (back?: boolean) => void }[] = [];
const byMenu = new WeakMap<HTMLElement, KeyMenu>();

/** Whether a menu made with keyMenu or openMenu is open now. */
export const menuOpen = () => open.some(x => x.menu.isConnected && !x.menu.hidden);

/** The keys and outside click of a pop-up menu that is on the page now. */
export function keyMenu(menu: HTMLElement, o: KeyMenuOptions): KeyMenu {
  byMenu.get(menu)?.close();
  const items = o.items ?? (() => [...menu.querySelectorAll<HTMLElement>('button, [role^="menuitem"], [role="radio"]')]
    .filter(x => !x.hidden && !(x as HTMLButtonElement).disabled && !x.closest('[hidden]') && x.closest('[role="menu"], [role="toolbar"], .menu') === menu));
  let before: HTMLElement | null = null, done = false;
  const close = (back = false) => {
    if (done) return;
    done = true;
    /* the menus opened inside this one go with it */
    const at = open.findIndex(x => x.menu === menu);
    if (at >= 0) { for (const x of open.splice(at).slice(1).reverse()) x.close(); }
    document.removeEventListener('pointerdown', away, true); document.removeEventListener('keydown', keys, true);
    byMenu.delete(menu);
    o.close();
    if (back) { const to = o.anchor?.isConnected ? o.anchor : before?.isConnected ? before : null; to?.focus({ preventScroll: true }); }
  };
  const away = (e: Event) => {
    if (!menu.isConnected) { close(); return; }
    const el = e.target as Node;
    if (!menu.contains(el) && !o.anchor?.contains(el)) close();
  };
  const keys = (e: KeyboardEvent) => {
    if (!menu.isConnected || menu.hidden) { close(); return; }
    if ([...open].reverse().find(x => x.menu.isConnected && !x.menu.hidden)?.menu !== menu) return;
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(true); return; }
    const inside = menu.contains(document.activeElement);
    /* (the keys are the page's while the focus is outside it: Shift and the arrows still make a selection bigger) */
    if (!inside && document.activeElement !== o.anchor) return;
    if (e.key === 'Tab') { if (inside) close(); return; }
    const all = items(), at = all.indexOf(document.activeElement as HTMLElement);
    const back = at < 0 ? -1 : at - 1, on = at + 1;
    const to = ({ ArrowDown: on, ArrowUp: back, Home: 0, End: -1, ...(o.across ? { ArrowRight: on, ArrowLeft: back } : {}) } as Record<string, number>)[e.key];
    if (to === undefined || !all.length || e.ctrlKey || e.metaKey || e.altKey) return;
    e.preventDefault(); e.stopPropagation(); all[(to + all.length) % all.length].focus();
  };
  const focus = () => {
    if (done) return;
    if (!menu.contains(document.activeElement)) before = document.activeElement as HTMLElement | null;
    const all = items();
    (all.find(x => x.getAttribute('aria-checked') === 'true') ?? all[0])?.focus({ preventScroll: true });
  };
  open.push({ menu, close });
  document.addEventListener('pointerdown', away, true); document.addEventListener('keydown', keys, true);
  const km = { close, focus };
  byMenu.set(menu, km);
  if (o.focus !== false) focus();
  return km;
}

/** Closes a menu made with keyMenu or openMenu; false when it is not one that is open. */
export function closeMenu(menu: Element | null | undefined): boolean {
  const km = menu && byMenu.get(menu as HTMLElement);
  km?.close();
  return !!km;
}

/** Opens the menu of a button (`menu`: its element, hidden until now). */
export function openMenu(btn: HTMLElement, menu: HTMLElement) {
  const chosen = () => km.close();
  menu.hidden = false; btn.setAttribute('aria-expanded', 'true');
  const km = keyMenu(menu, {
    anchor: btn,
    items: () => [...menu.querySelectorAll<HTMLElement>('[role="menuitem"]')].filter(x => !x.hidden && !(x as HTMLButtonElement).disabled),
    close: () => { menu.hidden = true; btn.setAttribute('aria-expanded', 'false'); menu.removeEventListener('click', chosen); },
  });
  /* (a press on the button itself is left to its click, which closes the menu) */
  menu.addEventListener('click', chosen);
}
/** Opens the menu, or closes it when it is open. */
export function toggleMenu(btn: HTMLElement, menu: HTMLElement) { if (menu.hidden) openMenu(btn, menu); else if (!closeMenu(menu)) menu.hidden = true; }
