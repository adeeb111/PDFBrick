// Web Studio's design check: what makes a page harder to read, to use with a finger, or tiring to watch, read from the
// page as it is drawn in the editing view (real colours, sizes and widths for the screen shown) and from its CSS. Each
// finding names the element; where the cure is plain (a darker text colour, a bigger target, a shorter line) it comes
// with a fix, applied only when the person asks, as that element's own style, so only that change is saved.
import { rgbOf, contrast, readable } from './sections';

export type Level = 'fix' | 'look';
export interface Finding {
  id: 'contrast' | 'small' | 'body' | 'target' | 'measure' | 'fonts' | 'colours' | 'motion-all' | 'motion-long' | 'motion-in' | 'motion-zero' | 'motion-reduce' | 'alt' | 'wide' | 'h1' | 'levels' | 'focus' | 'name';
  level: Level;
  el?: Element;
  /** words the message needs (a ratio, a size, a name) */
  v?: Record<string, string | number>;
  /** the element's own style that cures it */
  style?: Record<string, string>;
}

const TEXTY = 'p, li, h1, h2, h3, h4, h5, h6, a, span, label, td, th, blockquote, figcaption, button, summary, dt, dd, small, strong, em';
const visible = (e: Element, w: Window) => { const r = e.getBoundingClientRect(), s = w.getComputedStyle(e); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none' && Number(s.opacity) > 0.05; };
const ownText = (e: Element) => [...e.childNodes].some(n => n.nodeType === 3 && (n.textContent ?? '').trim().length > 1);

/** The colour behind an element: the first background that is painted, going out; null when a picture or gradient is
 *  behind it (its contrast cannot be read from colours). */
function behind(e: Element | null, w: Window): [number, number, number] | null {
  for (let x = e; x; x = x.parentElement) {
    const s = w.getComputedStyle(x);
    if (s.backgroundImage && s.backgroundImage !== 'none') return null;
    const c = rgbOf(s.backgroundColor), a = /rgba\([^)]*,\s*([\d.]+)\)/.exec(s.backgroundColor);
    if (c && !(a && Number(a[1]) < 0.5) && s.backgroundColor !== 'transparent') return c;
  }
  return [255, 255, 255];
}
const hex = (c: [number, number, number]) => `#${c.map(v => Math.round(v).toString(16).padStart(2, '0')).join('')}`;

/** Every finding for the page drawn in `doc`. `phone`: the phone screen is shown (targets are judged then). */
export function designCheck(doc: Document, phone: boolean): Finding[] {
  const w = doc.defaultView!, out: Finding[] = [];
  const els = [...doc.body.querySelectorAll('*')].filter(e => !/^(script|style|template|pb-keep|svg|path|g|circle|rect|line|polyline|polygon|ellipse|use|defs|br)$/i.test(e.tagName));
  const fonts = new Set<string>(), colours = new Set<string>();
  const once = new Set<string>();
  const add = (f: Finding) => { const k = `${f.id}|${f.el ? els.indexOf(f.el) : ''}`; if (!once.has(k)) { once.add(k); out.push(f); } };
  for (const e of els) {
    if (!visible(e, w)) continue;
    const s = w.getComputedStyle(e), size = parseFloat(s.fontSize), bold = Number(s.fontWeight) >= 700;
    if (e.matches(TEXTY) && ownText(e)) {
      fonts.add(s.fontFamily.split(',')[0].trim().replace(/["']/g, '').toLowerCase());
      colours.add(s.color);
      const fg = rgbOf(s.color), bg = behind(e, w);
      if (fg && bg) {
        const need = size >= 24 || (size >= 18.66 && bold) ? 3 : 4.5, have = contrast(fg, bg);
        if (have < need) add({ id: 'contrast', level: 'fix', el: e, v: { have: have.toFixed(1), need }, style: { color: readable(hex(fg), hex(bg), need + 0.1) } });
      }
      if (size < 12) add({ id: 'small', level: 'fix', el: e, v: { px: Math.round(size) }, style: { 'font-size': '12px' } });
      else if (/^(P|LI|DD|BLOCKQUOTE)$/.test(e.tagName) && size < 15.5) add({ id: 'body', level: 'fix', el: e, v: { px: Math.round(size) }, style: { 'font-size': '16px' } });
      /* a line much longer than the eye follows easily (about 75 letters) */
      if (/^(P|LI|BLOCKQUOTE)$/.test(e.tagName) && (e.textContent ?? '').length > 160 && e.getBoundingClientRect().width / (size * 0.5) > 90) add({ id: 'measure', level: 'fix', el: e, style: { 'max-width': '68ch' } });
    }
    /* something to press: big enough for a finger on a phone (a link inside a sentence is pressed where it is) */
    if (phone && e.matches('a[href], button, input:not([type=hidden]), select, textarea, summary, [role=button]') && !(e.tagName === 'A' && e.parentElement?.matches('p, li, td, span, label, figcaption'))) {
      const r = e.getBoundingClientRect();
      if (r.height < 43.5 || (r.width < 43.5 && e.tagName !== 'INPUT')) add({ id: 'target', level: 'fix', el: e, v: { w: Math.round(r.width), h: Math.round(r.height) }, style: { 'min-height': '44px', 'min-width': '44px', ...(s.display === 'inline' ? { display: 'inline-flex', 'align-items': 'center' } : {}) } });
    }
    if (e.tagName === 'IMG' && !e.hasAttribute('alt')) add({ id: 'alt', level: 'look', el: e });
    if (e.matches('a[href], button') && !(e.textContent ?? '').trim() && !e.getAttribute('aria-label') && !e.querySelector('img[alt]:not([alt=""]), [aria-label]')) add({ id: 'name', level: 'look', el: e });
  }
  if (fonts.size > 2) add({ id: 'fonts', level: 'look', v: { n: fonts.size } });
  if (colours.size > 6) add({ id: 'colours', level: 'look', v: { n: colours.size } });
  /* the page wider than the screen (sideways scrolling), and what sticks out */
  if (doc.documentElement.scrollWidth > w.innerWidth + 1) {
    const wide = els.find(e => visible(e, w) && e.getBoundingClientRect().right > w.innerWidth + 1 && !els.some(c => c !== e && e.contains(c) && c.getBoundingClientRect().right > w.innerWidth + 1));
    add({ id: 'wide', level: 'look', el: wide, v: { px: doc.documentElement.scrollWidth - w.innerWidth } });
  }
  const h = [...doc.body.querySelectorAll('h1, h2, h3, h4, h5, h6')].filter(e => visible(e, w));
  const h1 = h.filter(e => e.tagName === 'H1').length;
  if (h.length && h1 !== 1) add({ id: 'h1', level: 'look', v: { n: h1 } });
  for (let i = 1; i < h.length; i++) if (Number(h[i].tagName[1]) > Number(h[i - 1].tagName[1]) + 1) { add({ id: 'levels', level: 'look', el: h[i], v: { from: h[i - 1].tagName.toLowerCase(), to: h[i].tagName.toLowerCase() } }); break; }
  out.push(...motion(doc));
  return out;
}

/** Movement in the page's CSS: what moves should be quick, start fast, move only position and fading, never appear
 *  from nothing, and stop for people who ask their PC for less motion. */
function motion(doc: Document): Finding[] {
  const out: Finding[] = [];
  let moves = false, reduce = false;
  const seen = new Set<string>();
  const add = (id: Finding['id'], sel: string, v: Record<string, string | number> = {}) => { if (seen.has(id)) return; seen.add(id); out.push({ id, level: 'look', v: { sel: sel.slice(0, 60), ...v } }); };
  const walk = (rules: CSSRuleList) => {
    for (const r of [...rules]) {
      if (r instanceof (doc.defaultView as unknown as typeof globalThis).CSSMediaRule) { if (/prefers-reduced-motion/.test((r as CSSMediaRule).conditionText)) reduce = true; walk((r as CSSMediaRule).cssRules); continue; }
      const st = (r as CSSStyleRule).style; if (!st) continue;
      const sel = (r as CSSStyleRule).selectorText ?? '';
      const tp = st.getPropertyValue('transition-property'), td = st.getPropertyValue('transition-duration'), tf = st.getPropertyValue('transition-timing-function') + st.getPropertyValue('animation-timing-function');
      const an = st.getPropertyValue('animation-name'), ad = st.getPropertyValue('animation-duration');
      if ((tp && tp !== 'none') || (an && an !== 'none')) moves = true;
      if (/(^|,\s*)all(\s|,|$)/.test(tp) && td && !/^0s?$/.test(td)) add('motion-all', sel);
      const ms = Math.max(0, ...[td, ad].join(',').split(',').map(x => (/ms$/.test(x.trim()) ? parseFloat(x) : parseFloat(x) * 1000)).filter(Number.isFinite));
      if (ms > 400 && !(an && /infinite/.test(st.getPropertyValue('animation-iteration-count')))) add('motion-long', sel, { ms: Math.round(ms) });
      if (/(^|,|\s)ease-in(\s|,|$)/.test(tf)) add('motion-in', sel);
      if (/scale\(\s*0(\.0+)?\s*\)/.test(st.getPropertyValue('transform'))) add('motion-zero', sel);
      if (r instanceof (doc.defaultView as unknown as typeof globalThis).CSSKeyframesRule) moves = true;
    }
  };
  for (const ss of [...doc.styleSheets]) { try { walk(ss.cssRules); } catch { /* a sheet from elsewhere: not read */ } }
  /* (keyframes: a step that grows from nothing) */
  for (const ss of [...doc.styleSheets]) { try { for (const r of [...ss.cssRules]) if ((r as CSSKeyframesRule).cssRules && /scale\(\s*0(\.0+)?\s*\)/.test(r.cssText)) { moves = true; add('motion-zero', `@keyframes ${(r as CSSKeyframesRule).name}`); } } catch { /* not read */ } }
  if (moves && !reduce) out.push({ id: 'motion-reduce', level: 'look' });
  /* focus taken away with nothing in its place */
  for (const ss of [...doc.styleSheets]) { try { for (const r of [...ss.cssRules]) { const sel = (r as CSSStyleRule).selectorText ?? ''; if (/:focus(?!-visible|-within)/.test(sel) && /outline:\s*(none|0)/.test(r.cssText)) { out.push({ id: 'focus', level: 'look', v: { sel: sel.slice(0, 60) } }); throw 0; } } } catch { /* done */ } }
  return out;
}
