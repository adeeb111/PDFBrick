// The ribbon's font list (Edit, and Slides and Write, which use Edit's ribbon). A PC can have hundreds of fonts, and
// showing each name in its own font made the browser load and lay out every one of them before the list appeared
// (1 to 2.5 s). The list is built once for a given set of fonts, and a name is drawn in its font only when it scrolls
// into view.
import { esc } from '../core/esc';
import { cssStack, type FontFamily } from '../text/fonts';
import { t, currentLang } from '../i18n/i18n';

let built: { key: string; html: string } | null = null;

/** The list's HTML: recently used, PDFBrick's own fonts, then those on this PC. Kept for the next opening. */
export function fontListHtml(fam: FontFamily[], recentNames: string[]): string {
  /* every font in the key: a font that comes or goes mid-list changes it (joining names is far cheaper than the HTML) */
  const key = `${currentLang()}|${fam.map(f => `${f.family}\u0001${f.source}\u0001${f.note ?? ''}`).join('\u0002')}|${recentNames.join('|')}`;
  if (built?.key === key) return built.html;
  /* the font is named in data-font and applied once the item is seen (showFontsWhenSeen) */
  const item = (f: FontFamily) => `<button class="pitem font" data-v="${esc(f.family)}"><span data-font="${esc(cssStack(f.family))}">${esc(f.family)}</span>${f.note ? `<small>${esc(f.note)}</small>` : ''}</button>`;
  const recent = recentNames.map(r => fam.find(f => f.family === r)).filter(Boolean) as FontFamily[];
  const html = `<input class="psearch" placeholder="${t('Find a font')}" aria-label="${t('Find a font')}"><div class="plist">
        ${recent.length ? `<h4>${t('Recently used')}</h4>${recent.map(item).join('')}` : ''}
        <h4>${t('PDFBrick fonts · look the same on every PC')}</h4>${fam.filter(f => f.source === 'bundled').map(item).join('')}
        <h4>${t('On this PC')}</h4>${fam.filter(f => f.source === 'system').map(item).join('') || `<p class="hint">${t('Installed fonts appear here in the desktop app.')}</p>`}</div>`;
  built = { key, html };
  return html;
}

/** Draws each font name in its own font once it is in view (or near it) in the scrolling list. Returns a function
 *  that stops watching. Without IntersectionObserver every name gets its font at once, as before. */
export function showFontsWhenSeen(scroller: HTMLElement): () => void {
  const spans = [...scroller.querySelectorAll<HTMLElement>('span[data-font]')];
  const show = (s: HTMLElement) => { if (s.dataset.font) { s.style.fontFamily = s.dataset.font; delete s.dataset.font; } };
  if (typeof IntersectionObserver === 'undefined') { spans.forEach(show); return () => {}; }
  const io = new IntersectionObserver(es => es.forEach(e => {
    if (!e.isIntersecting) return;
    show(e.target as HTMLElement);
    io.unobserve(e.target);
  }), { root: scroller, rootMargin: '200px 0px' });
  spans.forEach(s => io.observe(s));
  return () => io.disconnect();
}
