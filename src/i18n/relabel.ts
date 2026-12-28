// A window that is open while the language is changed gets its words again without being built again: what is in it (a
// sheet's cells, its undo history, what is typed) stays. The window's fixed words come from a function that makes its
// HTML; made once more in the new language, each word is put where the old one still stands. A word the window has changed
// itself since (a state, a name) is left alone: it is that code's to say again.

const SAID = ['title', 'aria-label', 'placeholder'];
type Word = { get(): string; set(s: string): void; was: string };

function words(root: ParentNode): Word[] {
  const out: Word[] = [], add = (get: () => string, set: (s: string) => void) => out.push({ get, set, was: get() });
  for (const e of root.querySelectorAll('*')) {
    for (const a of SAID) if (e.hasAttribute(a)) add(() => e.getAttribute(a) ?? '', s => e.setAttribute(a, s));
    for (const n of e.childNodes) if (n.nodeType === 3 && n.nodeValue?.trim()) add(() => n.nodeValue ?? '', s => { n.nodeValue = s; });
  }
  return out;
}

/** Fills `el` with the HTML and keeps its words in the chosen language while it is in the page; `then` draws again what
 *  the window makes itself and gives what the keyboard goes back to: the language was picked outside it. */
export function speaking(el: HTMLElement, html: () => string, then: () => HTMLElement | null) {
  el.innerHTML = html();
  const here = words(el);
  const again = () => {
    if (!el.isConnected) { document.removeEventListener('pdfbrick-lang', again); return; }
    const t = document.createElement('template'); t.innerHTML = html();
    const now = words(t.content);
    /* (not made of the same parts any more: old words rather than wrong ones) */
    if (now.length === here.length) here.forEach((w, i) => { if (w.get() === w.was) w.set(now[i].was); w.was = now[i].was; });
    const at = then();
    if (!el.hidden && el.checkVisibility?.() !== false) at?.focus({ preventScroll: true });
  };
  document.addEventListener('pdfbrick-lang', again);
}
