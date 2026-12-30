// Keyboard-only use. F6 (Shift+F6 back) jumps between the window's areas: title bar, workspace
// tabs, the workspace itself, the Terminal and the status bar. Pressing and releasing Alt shows a
// letter on every button in view, like Office; pressing that letter clicks it. With more buttons than letters, the last
// ones get two, pressed one after the other. Nothing animates.

import { topLayer } from './layers';

const AREAS = ['.titlebar', '.ribbon', '.ws', '.terminal', '.status'];
// the tab that holds the document is labelled File, so it takes F, as in Office; search takes Q (Office's "Tell me")
const FIXED: Record<string, string> = {
  '[data-ws="home"]': 'F', '[data-ws="edit"]': 'E', '[data-ws="draw"]': 'D', '[data-ws="tools"]': 'T', '[data-ws="inspect"]': 'I',
  '[data-act="newmenu"]': 'N', '#q': 'Q', '[data-act="terminal"]': 'M', '[data-act="folders"]': 'O', '[data-act="daynight"]': 'L', '[data-act="settings"]': 'G',
};
const POOL = '123456789ABCHJKPRSUVWXYZ0'.split(''), SECOND = '123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ0'.split('');

const visible = (el: Element) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && r.bottom > 0 && r.top < innerHeight && !(el as HTMLButtonElement).disabled; };

function focusArea(step: 1 | -1) {
  // an open dialog or full-window view keeps the focus: F6 does not lead out of it to the window behind
  if (topLayer()) return;
  const areas = AREAS.map(q => document.querySelector<HTMLElement>(q)).filter((a): a is HTMLElement => !!a && visible(a));
  if (!areas.length) return;
  const now = areas.findIndex(a => a.contains(document.activeElement));
  /* (from outside them all: the first, or backwards the last) */
  const next = now < 0 ? areas[step > 0 ? 0 : areas.length - 1] : areas[(now + step + areas.length) % areas.length];
  /* (one that shows: a tool hidden while reading took the focus nowhere, and F6 stayed there) */
  const target = [...next.querySelectorAll<HTMLElement>('[aria-selected="true"], input:not([type="hidden"]), [tabindex="0"], button:not(:disabled), a[href]')].find(visible);
  // an area with nothing to focus (the status bar) takes the focus itself, so the stop is seen and read out
  if (!target && next.tabIndex < 0 && !next.hasAttribute('tabindex')) next.tabIndex = -1;
  (target ?? next).focus();
}

let tips: HTMLElement | null = null, map = new Map<string, HTMLElement>(), typed = '';
function hideTips() { tips?.remove(); tips = null; map = new Map(); typed = ''; }
function showTips() {
  hideTips();
  // inside a dialog or full-window view (Sheets, Story, Scan, Workflow Studio, Redact) the letters go on its own buttons
  const scope = topLayer() ?? document.querySelector('.app');
  if (!scope) return;
  tips = document.createElement('div'); tips.className = 'keytips'; tips.setAttribute('aria-hidden', 'true');
  const used = new Set<string>();
  if (scope.matches('.app')) for (const [q, k] of Object.entries(FIXED)) { const el = scope.querySelector<HTMLElement>(q); if (el && visible(el)) { map.set(k, el); used.add(k); } }
  const pool = POOL.filter(k => !used.has(k));
  /* (the workspace's own first: they keep the single letters) */
  const all = [...scope.querySelectorAll<HTMLElement>('button, [role="tab"]')], own = all.filter(b => b.closest('.ws')), taken = new Set(map.values());
  const buttons = [...own, ...all.filter(b => !b.closest('.ws'))].filter(b => visible(b) && !taken.has(b) && !b.closest('[inert]') && b.checkVisibility?.({ visibilityProperty: true }) !== false);
  const pairs = Math.min(pool.length, Math.max(0, Math.ceil((buttons.length - pool.length) / (SECOND.length - 1)))), one = pool.length - pairs;
  const codes = [...pool.slice(0, one), ...pool.slice(one).flatMap(a => SECOND.map(b => a + b))];
  buttons.slice(0, codes.length).forEach((b, i) => map.set(codes[i], b));
  for (const [k, el] of map) {
    const r = el.getBoundingClientRect(), t = document.createElement('span');
    t.textContent = k; t.style.left = `${Math.round(r.left + r.width / 2)}px`; t.style.top = `${Math.round(r.bottom - 6)}px`;
    tips.append(t);
  }
  document.body.append(tips);
}

export function wireKeys() {
  let altAlone = false;
  addEventListener('keydown', e => {
    if (e.key === 'F6') { e.preventDefault(); hideTips(); focusArea(e.shiftKey ? -1 : 1); return; }
    if (e.key === 'Alt') { altAlone = !e.repeat; e.preventDefault(); return; }
    altAlone = false;
    if (!tips) return;
    const said = typed + e.key.toUpperCase(), el = map.get(said);
    /* the first of two: the tips that begin with it stay */
    if (!el && e.key.length === 1 && [...map.keys()].some(k => k.startsWith(said))) {
      e.preventDefault(); e.stopPropagation(); typed = said;
      for (const s of tips.children) (s as HTMLElement).hidden = !s.textContent!.startsWith(said);
      return;
    }
    hideTips();
    // a key that is not a key tip goes on to wherever it was meant for (Escape just closes the tips)
    if (!el && e.key !== 'Escape') return;
    e.preventDefault(); e.stopPropagation();
    if (el) { if (el.matches('input')) el.focus(); else el.click(); }
  }, true);
  addEventListener('keyup', e => {
    if (e.key !== 'Alt') return;
    if (altAlone) { e.preventDefault(); tips ? hideTips() : showTips(); }
    altAlone = false;
  }, true);
  addEventListener('pointerdown', () => hideTips(), true);
  addEventListener('resize', hideTips);
  addEventListener('blur', hideTips);
}
