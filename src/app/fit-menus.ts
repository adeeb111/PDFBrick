// A menu that would run off the bottom of the window is kept in it and scrolls: Draw's Templates on a laptop reached
// below the edge, and its last choice could not be clicked. Looked at once after a click or a key, for every menu.

const GAP = 8, LEAST = 160;
export function fitMenus(root: ParentNode = document) {
  for (const m of root.querySelectorAll<HTMLElement>('.menu:not([hidden])')) {
    if (m.dataset.fit) { m.style.maxHeight = ''; m.style.overflowY = ''; delete m.dataset.fit; }
    const r = m.getBoundingClientRect();
    if (!r.height || r.bottom <= innerHeight - GAP + 1) continue;
    /* opened very low: up first, so that a few choices show */
    if (innerHeight - r.top - GAP < LEAST && getComputedStyle(m).position === 'fixed') m.style.top = `${Math.max(GAP, innerHeight - GAP - Math.min(r.height, innerHeight - 2 * GAP))}px`;
    const top = m.getBoundingClientRect().top;
    m.style.maxHeight = `${Math.max(80, Math.floor(innerHeight - top - GAP))}px`; m.style.overflowY = 'auto'; m.dataset.fit = '1';
  }
}
export function watchMenus() {
  const soon = () => requestAnimationFrame(() => fitMenus());
  addEventListener('click', soon, true);
  addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ' || e.key === 'ArrowDown') soon(); }, true);
}
