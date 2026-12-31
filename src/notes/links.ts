// Links between the pages of a notebook. [[ while typing lists the pages; the one picked becomes a link that stays right
// when its page is renamed, and a name no page has makes that page. Under a page stands what links to it.
import { esc } from '../core/esc';
import { t } from '../i18n/i18n';
import type { Notebook, NPage } from './store';

export const hrefTo = (id: string) => `#note-${id}`;
export const idIn = (href: string | null | undefined) => /^#note-([\w-]{1,34})$/.exec(href ?? '')?.[1];
export const pagesOf = (nb: Notebook) => nb.sections.flatMap(s => s.pages);
/** The pages that link to this one. */
export const linksTo = (nb: Notebook, id: string): NPage[] => pagesOf(nb).filter(p => p.id !== id && p.html.includes(`href="${hrefTo(id)}"`));
/** The pages a name typed after [[ could mean: those that start with it, then those that hold it. */
export function pagesLike(nb: Notebook, name: string, not: string, max = 8): NPage[] { const q = name.trim().toLowerCase(), l = pagesOf(nb).filter(p => p.id !== not && p.title.trim()); const at = (p: NPage) => p.title.toLowerCase().indexOf(q); return l.filter(p => at(p) >= 0).sort((a, b) => Math.min(1, at(a)) - Math.min(1, at(b)) || b.at - a.at).slice(0, max); }

interface Host { nb(): Notebook; page(): NPage; /** a new page of that name, in the section shown; null when the notebook is full */ add(title: string): NPage | null; go(id: string): void; changed(): void }
/** What stands between [[ and the caret, when the caret is in one. */
function typed(ed: HTMLElement): { node: Text; from: number; to: number; name: string } | null {
  const s = getSelection(), n = s?.anchorNode; if (!s?.isCollapsed || n?.nodeType !== 3 || !ed.contains(n)) return null; const node = n as Text, before = node.data.slice(0, s.anchorOffset), from = before.lastIndexOf('[['); if (from < 0 || node.parentElement?.closest('a,pre,code')) return null;
  const name = before.slice(from + 2); return /[\][\n]/.test(name.replace(/\]\]$/, '')) || name.length > 120 ? null : { node, from, to: s.anchorOffset, name };
}

export function wireLinks(ed: HTMLElement, h: Host) {
  let box: HTMLElement | null = null, at = 0; const close = () => { box?.remove(); box = null; ed.removeAttribute('aria-activedescendant'); ed.removeAttribute('aria-controls'); };
  /* (the caret stays in the text: a screen reader is told which row is chosen) */
  const mark = () => { [...box!.children].forEach((c, i) => c.setAttribute('aria-selected', String(i === at))); ed.setAttribute('aria-controls', box!.id); ed.setAttribute('aria-activedescendant', `nb-link-${at}`); box!.children[at]?.scrollIntoView?.({ block: 'nearest' }); };
  const put = (w: NonNullable<ReturnType<typeof typed>>, p: NPage | null) => {
    if (!p) return close();
    const r = document.createRange(); r.setStart(w.node, w.from); r.setEnd(w.node, w.to); const s = getSelection()!; s.removeAllRanges(); s.addRange(r);
    /* (as the editor's own step, so Undo takes it back; a space after it, so typing goes on outside the link) */
    document.execCommand('insertHTML', false, `<a href="${hrefTo(p.id)}">${esc(p.title.trim() || t('Untitled page'))}</a>&nbsp;`); close(); h.changed();
  };
  const show = () => {
    const w = typed(ed); if (!w) return close();
    if (/\]\]$/.test(w.name)) { const name = w.name.slice(0, -2).trim(); if (!name) return close(); const nb = h.nb(), p = pagesOf(nb).find(q => q.title.trim().toLowerCase() === name.toLowerCase()) ?? h.add(name); put(w, p); return; }
    const l = pagesLike(h.nb(), w.name, h.page().id), name = w.name.trim(), fresh = name && !l.some(p => p.title.trim().toLowerCase() === name.toLowerCase()); if (!l.length && !fresh) return close();
    at = 0; if (!box) { box = document.createElement('div'); box.className = 'menu nb-linkmenu'; box.id = 'nb-linkmenu'; box.setAttribute('role', 'listbox'); box.setAttribute('aria-label', t('Link to a page')); document.body.append(box); box.addEventListener('mousedown', e => { e.preventDefault(); const b = (e.target as HTMLElement).closest<HTMLElement>('[data-i]'); if (b) pick(Number(b.dataset.i)); }); }
    box.innerHTML = `${l.map((p, i) => `<button role="option" id="nb-link-${i}" data-i="${i}" data-id="${esc(p.id)}" dir="auto">${esc(p.title)}</button>`).join('')}${fresh ? `<button role="option" id="nb-link-${l.length}" data-i="${l.length}" dir="auto">${esc(t('New page “{name}”', { name }))}</button>` : ''}`;
    const r = document.createRange(); r.setStart(w.node, w.from); r.setEnd(w.node, w.to); const q = r.getBoundingClientRect?.() ?? { left: 0, top: 0, bottom: 0 }; mark(); const b = box.getBoundingClientRect(); Object.assign(box.style, { position: 'fixed', left: `${Math.max(8, Math.min(q.left, innerWidth - b.width - 8))}px`, top: `${Math.max(8, Math.min(innerHeight - b.height - 8, q.bottom + 4 + b.height > innerHeight ? q.top - b.height - 4 : q.bottom + 4))}px` });
  };
  const pick = (i: number) => { const w = typed(ed), b = box?.querySelector<HTMLElement>(`[data-i="${i}"]`); if (!w || !b) return close(); const p = pagesOf(h.nb()).find(q => q.id === b.dataset.id) ?? h.add(w.name.trim()); put(w, p); };
  ed.addEventListener('input', show); ed.addEventListener('blur', close);
  ed.addEventListener('keydown', e => {
    if (!box) return; const n = box.children.length;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); at = (at + (e.key === 'ArrowDown' ? 1 : n - 1)) % n; mark(); }
    else if (e.key === 'Enter' || e.key === 'Tab') { e.preventDefault(); e.stopPropagation(); pick(at); } else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); }
  }, true);
  ed.addEventListener('click', e => { const id = idIn((e.target as HTMLElement).closest('a')?.getAttribute('href')); if (!id) return; e.preventDefault(); h.go(id); });
}

/** A renamed page's links: those that carried its old name carry the new one (a page without a name is "Untitled page").
 *  How many pages changed. */
export function renamed(nb: Notebook, id: string, was: string, now: string): number {
  const name = (s: string) => s.replace(/\s+/g, ' ').trim() || t('Untitled page'), old = name(was), to = name(now); if (old === to) return 0; let n = 0;
  /* (the words as the page's HTML writes them, which leaves quotes as they are) */
  const says = (s: string) => name(s.replace(/&nbsp;/g, ' ').replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&')), start = `<a href="${hrefTo(id)}">`;
  for (const p of pagesOf(nb)) { if (!p.html.includes(start)) continue; const html = p.html.split(start).map((x, i) => { const e = x.indexOf('</a>'); return i && e >= 0 && says(x.slice(0, e)) === old ? esc(to).replace(/&quot;/g, '"') + x.slice(e) : x; }).join(start); if (html !== p.html) { p.html = html; n++; } } return n;
}
/** The HTML with its links to other pages as plain words, for where those pages are not. */
export const unlinked = (html: string) => html.replace(/<a href="#note-[\w-]+">([\s\S]*?)<\/a>/g, '$1');
/** What links to the page, as buttons; '' when nothing does. */
export const linkedHtml = (nb: Notebook, id: string) => { const l = linksTo(nb, id); return l.length ? `<h4>${esc(t('What links here'))}</h4>${l.map(p => `<button class="lnk" data-goto="${esc(p.id)}">${esc(p.title.trim() || t('Untitled page'))}</button>`).join('')}` : ''; };
