// Opening a button's menu the way a keyboard expects: the first choice is focused, the arrows, Home and End go through
// the choices, and Esc, Tab, a click elsewhere or a choice close it (Esc goes back to the button).

/** Opens the menu of a button (`menu`: its element, hidden until now). */
export function openMenu(btn: HTMLElement, menu: HTMLElement) {
  const items = () => [...menu.querySelectorAll<HTMLElement>('[role="menuitem"]')].filter(x => !x.hidden && !(x as HTMLButtonElement).disabled);
  const close = (back = false) => {
    menu.hidden = true; btn.setAttribute('aria-expanded', 'false');
    document.removeEventListener('pointerdown', away, true); document.removeEventListener('keydown', keys, true); menu.removeEventListener('click', chosen);
    if (back) btn.focus();
  };
  const chosen = () => close();
  /* (a press on the button itself is left to its click, which closes the menu) */
  const away = (e: Event) => { const el = e.target as Node; if (!menu.contains(el) && !btn.contains(el)) close(); };
  const keys = (e: KeyboardEvent) => {
    if (!menu.isConnected || menu.hidden) { close(); return; }
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(true); return; }
    if (e.key === 'Tab') { close(); return; }
    const all = items(), at = all.indexOf(document.activeElement as HTMLElement);
    const to = ({ ArrowDown: at + 1, ArrowUp: at < 0 ? -1 : at - 1, Home: 0, End: -1 } as Record<string, number>)[e.key];
    if (to === undefined || !all.length) return;
    e.preventDefault(); e.stopPropagation(); all[(to + all.length) % all.length].focus();
  };
  menu.hidden = false; btn.setAttribute('aria-expanded', 'true');
  document.addEventListener('pointerdown', away, true); document.addEventListener('keydown', keys, true); menu.addEventListener('click', chosen);
  items()[0]?.focus();
  closers.set(menu, close);
}
const closers = new WeakMap<HTMLElement, () => void>();
/** Opens the menu, or closes it when it is open. */
export function toggleMenu(btn: HTMLElement, menu: HTMLElement) { if (menu.hidden) openMenu(btn, menu); else closers.get(menu)?.(); }
