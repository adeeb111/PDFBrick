// Web Studio's design check: what makes a page harder to read, to use with a finger, or tiring to watch, read from the
// page as it is drawn in the editing view (real colours, sizes and widths for the screen shown) and from its CSS. Each
// finding names the element; where the cure is plain (a darker text colour, a bigger target, a shorter line) it comes
// with a fix, applied only when the person asks, as that element's own style, so only that change is saved.
import { rgbOf, contrast, readable } from './sections';

export type Level = 'fix' | 'look';
export interface Finding {
  id: 'contrast' | 'small' | 'body' | 'target' | 'measure' | 'fonts' | 'colours' | 'motion-all' | 'motion-long' | 'motion-in' | 'motion-zero' | 'motion-reduce' | 'alt' | 'wide' | 'off' | 'h1' | 'levels' | 'focus' | 'name' | 'nowhere' | 'form';
  level: Level;
  el?: Element;
  /** words the message needs (a ratio, a size, a name) */
  v?: Record<string, string | number>;
  /** the element's own style that cures it */
  style?: Record<string, string>;
}

const TEXTY = 'p, li, h1, h2, h3, h4, h5, h6, a, span, label, td, th, blockquote, figcaption, button, summary, dt, dd, small, strong, em';
const ownText = (e: Element) => [...e.childNodes].some(n => n.nodeType === 3 && !!(n.textContent ?? '').trim());

type RGB = [number, number, number];
/** A computed colour's opacity (rgba(…, 0.5), rgb(… / 50%)). */
function alphaOf(c: string): number {
  if (c === 'transparent') return 0;
  const m = /^rgba?\([^)]*?(?:,\s*[\d.]+\s*,\s*[\d.]+\s*,|\/)\s*([\d.]+)(%?)\s*\)$/i.exec(c.trim());
  return m ? Number(m[1]) / (m[2] ? 100 : 1) : 1;
}
const over = (top: RGB, a: number, under: RGB): RGB => top.map((v, i) => v * a + under[i] * (1 - a)) as RGB;

/** Each element's style, place and how much of it shows (its own opacity and that of everything around it), read once. */
function reader(w: Window) {
  const styles = new Map<Element, CSSStyleDeclaration>(), rects = new Map<Element, DOMRect>(), seen = new Map<Element, number>(), backs = new Map<Element, RGB | null>();
  const style = (e: Element) => { let s = styles.get(e); if (!s) { s = w.getComputedStyle(e); styles.set(e, s); } return s; };
  const rect = (e: Element) => { let r = rects.get(e); if (!r) { r = e.getBoundingClientRect(); rects.set(e, r); } return r; };
  const opacity = (e: Element | null): number => {
    if (!e) return 1;
    let o = seen.get(e);
    if (o === undefined) { const own = Number(style(e).opacity); o = (Number.isFinite(own) && style(e).opacity !== '' ? own : 1) * opacity(e.parentElement); seen.set(e, o); }
    return o;
  };
  const visible = (e: Element) => { const r = rect(e), s = style(e); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.visibility !== 'collapse' && s.display !== 'none' && opacity(e) > 0.05; };
  /** The colour behind an element's text: its background laid over those around it; null when a picture or gradient is
   *  among them (its contrast cannot be read from colours). */
  const behind = (e: Element | null): RGB | null => {
    if (!e) return [255, 255, 255];
    let out = backs.get(e);
    if (out === undefined) {
      const s = style(e), c = rgbOf(s.backgroundColor), a = c ? alphaOf(s.backgroundColor) : 0;
      if (s.backgroundImage && s.backgroundImage !== 'none') out = null;
      else if (c && a >= 1) out = c;
      else { const under = behind(e.parentElement); out = under && c && a > 0 ? over(c, a, under) : under; }
      backs.set(e, out);
    }
    return out;
  };
  return { style, rect, opacity, visible, behind };
}
/** What a link or button is called by a screen reader: its text, its pictures' alt, aria-label, aria-labelledby, title. */
function named(e: Element): boolean {
  const ids = (e.getAttribute('aria-labelledby') ?? '').split(/\s+/).filter(Boolean);
  return !!(e.textContent ?? '').trim() || !!e.getAttribute('aria-label')?.trim() || !!e.getAttribute('title')?.trim()
    || ids.some(id => { const x = e.ownerDocument.getElementById(id); return !!x && !!((x.textContent ?? '').trim() || x.getAttribute('aria-label')?.trim()); })
    || !!e.querySelector('img[alt]:not([alt=""]), [aria-label]:not([aria-label=""])');
}
const hex = (c: RGB) => `#${c.map(v => Math.round(v).toString(16).padStart(2, '0')).join('')}`;

/** Every finding for the page drawn in `doc`. `phone`: the phone screen is shown (targets are judged then). */
export function designCheck(doc: Document, phone: boolean): Finding[] {
  const w = doc.defaultView!, out: Finding[] = [], { style, rect, opacity, visible, behind } = reader(w);
  const els = [...doc.body.querySelectorAll('*')].filter(e => !/^(script|style|template|pb-keep|svg|path|g|circle|rect|line|polyline|polygon|ellipse|use|defs|br)$/i.test(e.tagName));
  const fonts = new Set<string>(), colours = new Set<string>();
  /* (each element is looked at once, so it has each finding once) */
  const add = (f: Finding) => { out.push(f); };
  for (const e of els) {
    if (!visible(e)) continue;
    const s = style(e), size = parseFloat(s.fontSize), bold = Number(s.fontWeight) >= 700;
    if (e.matches(TEXTY) && ownText(e)) {
      fonts.add(s.fontFamily.split(',')[0].trim().replace(/["']/g, '').toLowerCase());
      colours.add(s.color);
      /* (the text as it is seen: a see-through or faded colour is paler than it says) */
      const said = rgbOf(s.color), bg = behind(e), fg = said && bg && over(said, alphaOf(s.color) * opacity(e), bg);
      if (fg && bg) {
        const need = size >= 24 || (size >= 18.66 && bold) ? 3 : 4.5, have = contrast(fg, bg);
        /* (a colour cannot cure text faded by its opacity: that one is only shown) */
        if (have < need) add({ id: 'contrast', level: opacity(e) < 0.95 ? 'look' : 'fix', el: e, v: { have: have.toFixed(1), need }, ...(opacity(e) < 0.95 ? {} : { style: { color: readable(hex(fg), hex(bg), need + 0.1) } }) });
      }
      if (size < 12) add({ id: 'small', level: 'fix', el: e, v: { px: Math.round(size) }, style: { 'font-size': '12px' } });
      else if (/^(P|LI|DD|BLOCKQUOTE)$/.test(e.tagName) && size < 15.5) add({ id: 'body', level: 'fix', el: e, v: { px: Math.round(size) }, style: { 'font-size': '16px' } });
      /* a line much longer than the eye follows easily (about 75 letters) */
      if (/^(P|LI|BLOCKQUOTE)$/.test(e.tagName) && (e.textContent ?? '').length > 160 && rect(e).width / (size * 0.5) > 90) add({ id: 'measure', level: 'fix', el: e, style: { 'max-width': '68ch' } });
    }
    /* something to press: big enough for a finger on a phone (a link inside a sentence is pressed where it is) */
    if (phone && e.matches('a[href], button, input:not([type=hidden]), select, textarea, summary, [role=button]') && !(e.tagName === 'A' && e.parentElement?.matches('p, li, td, span, label, figcaption'))) {
      const r = rect(e);
      if (r.height < 43.5 || (r.width < 43.5 && e.tagName !== 'INPUT')) add({ id: 'target', level: 'fix', el: e, v: { w: Math.round(r.width), h: Math.round(r.height) }, style: { 'min-height': '44px', 'min-width': '44px', ...(s.display === 'inline' ? { display: 'inline-flex', 'align-items': 'center' } : {}) } });
    }
    if (e.tagName === 'IMG' && !e.hasAttribute('alt')) add({ id: 'alt', level: 'look', el: e });
    if (e.matches('a[href], button') && !named(e)) add({ id: 'name', level: 'look', el: e });
  }
  if (fonts.size > 2) add({ id: 'fonts', level: 'look', v: { n: fonts.size } });
  if (colours.size > 6) add({ id: 'colours', level: 'look', v: { n: colours.size } });
  /* the page wider than the screen (sideways scrolling), and what sticks out */
  /* (of those that stick out, the innermost of the first) */
  const inmost = (list: Element[]) => list.reduce<Element | undefined>((x, e) => (!x || x.contains(e) ? e : x), undefined);
  if (doc.documentElement.scrollWidth > w.innerWidth + 1) {
    const rtl = style(doc.documentElement).direction === 'rtl' || style(doc.body).direction === 'rtl';
    add({ id: 'wide', level: 'look', el: inmost(els.filter(e => visible(e) && (rtl ? rect(e).left < -1 : rect(e).right > w.innerWidth + 1))), v: { px: doc.documentElement.scrollWidth - w.innerWidth } });
  } else {
    /* what starts before the left edge cannot be scrolled to (something put wholly outside, for screen readers, is meant;
       so is what a box cuts on purpose) */
    const cut = (e: Element | null): boolean => !!e && e !== doc.body && (!/^(visible|)$/.test(style(e).overflowX) || cut(e.parentElement));
    const off = inmost(els.filter(e => { const r = rect(e); return r.left + w.scrollX < -1 && r.right + w.scrollX > 1 && e.matches(`${TEXTY}, img, video, input`) && visible(e) && !cut(e.parentElement); }));
    if (off) add({ id: 'off', level: 'look', el: off, v: { px: Math.round(-(rect(off).left + w.scrollX)) } });
  }
  const h = [...doc.body.querySelectorAll('h1, h2, h3, h4, h5, h6')].filter(visible);
  const h1 = h.filter(e => e.tagName === 'H1').length;
  if ((h.length || (doc.body.textContent ?? '').trim()) && h1 !== 1) add({ id: 'h1', level: 'look', v: { n: h1 } });
  for (let i = 1; i < h.length; i++) if (Number(h[i].tagName[1]) > Number(h[i - 1].tagName[1]) + 1) { add({ id: 'levels', level: 'look', el: h[i], v: { from: h[i - 1].tagName.toLowerCase(), to: h[i].tagName.toLowerCase() } }); break; }
  /* what a template leaves to fill in: links to "#" and forms with no address */
  const none = (v: string | null) => (v ?? '').trim() === '#', loose = [...doc.body.querySelectorAll('a[href]')].filter(e => none(e.getAttribute('href')) && visible(e));
  if (loose.length) add({ id: 'nowhere', level: 'look', el: loose[0], v: { n: loose.length } });
  const form = [...doc.body.querySelectorAll('form[action]')].find(e => none(e.getAttribute('action')) && visible(e));
  if (form) add({ id: 'form', level: 'look', el: form });
  out.push(...motion(doc));
  return out;
}

/** Movement in the page's CSS: what moves should be quick, start fast, move only position and fading, never appear
 *  from nothing, and stop for people who ask their PC for less motion. */
function motion(doc: Document): Finding[] {
  const out: Finding[] = [];
  let moves = false, reduce = false;
  const M = (doc.defaultView as unknown as typeof globalThis).CSSMediaRule, K = (doc.defaultView as unknown as typeof globalThis).CSSKeyframesRule;
  const seen = new Set<string>();
  const add = (id: Finding['id'], sel: string, v: Record<string, string | number> = {}) => { if (seen.has(id)) return; seen.add(id); out.push({ id, level: 'look', v: { sel: sel.slice(0, 60), ...v } }); };
  /* `calm`: inside "no-preference", where nothing reaches a person who asked for less */
  const walk = (rules: CSSRuleList, calm = false) => {
    for (const r of [...rules]) {
      if (r instanceof M) {
        const on = (r as CSSMediaRule).conditionText, less = /prefers-reduced-motion/i.test(on), free = /prefers-reduced-motion\s*:\s*no-preference/i.test(on);
        /* asked and answered: a rule in it that stops or shortens what moves */
        if (less && !free) { if (/(?:transition|animation|scroll-behavior|transform)[\w-]*\s*:/i.test([...(r as CSSMediaRule).cssRules].map(x => x.cssText).join(' '))) reduce = true; continue; }
        walk((r as CSSMediaRule).cssRules, calm || free); continue;
      }
      if (K && r instanceof K) continue;
      /* (@supports, @layer, @container, and rules inside a rule) */
      const inside = (r as unknown as { cssRules?: CSSRuleList }).cssRules; if (inside?.length) walk(inside, calm);
      const st = (r as CSSStyleRule).style; if (!st) continue;
      const sel = (r as CSSStyleRule).selectorText ?? '';
      const tp = st.getPropertyValue('transition-property'), td = st.getPropertyValue('transition-duration'), tf = st.getPropertyValue('transition-timing-function') + st.getPropertyValue('animation-timing-function');
      const an = st.getPropertyValue('animation-name'), ad = st.getPropertyValue('animation-duration');
      if (!calm && ((tp && tp !== 'none' && /[1-9]/.test(td)) || (an && an !== 'none'))) moves = true;
      if (/(^|,\s*)all(\s|,|$)/.test(tp) && td && !/^0s?$/.test(td)) add('motion-all', sel);
      const ms = Math.max(0, ...[td, ad].join(',').split(',').map(x => (/ms$/.test(x.trim()) ? parseFloat(x) : parseFloat(x) * 1000)).filter(Number.isFinite));
      if (ms > 400 && !(an && /infinite/.test(st.getPropertyValue('animation-iteration-count')))) add('motion-long', sel, { ms: Math.round(ms) });
      if (/(^|,|\s)ease-in(\s|,|$)/.test(tf)) add('motion-in', sel);
      if (/scale\(\s*0(\.0+)?\s*\)/.test(st.getPropertyValue('transform'))) add('motion-zero', sel);
    }
  };
  for (const ss of [...doc.styleSheets]) { try { walk(ss.cssRules); } catch { /* a sheet from elsewhere: not read */ } }
  /* every rule, those inside @media, @layer and @supports too */
  const every = (rules: CSSRuleList): CSSRule[] => [...rules].flatMap(r => [r, ...(!(K && r instanceof K) && (r as CSSGroupingRule).cssRules ? every((r as CSSGroupingRule).cssRules) : [])]);
  const all = [...doc.styleSheets].flatMap(ss => { try { return every(ss.cssRules); } catch { /* a sheet from elsewhere: not read */ return []; } });
  /* (keyframes: a step that grows from nothing) */
  for (const r of all) if (K && r instanceof K && /scale\(\s*0(\.0+)?\s*\)/.test(r.cssText)) add('motion-zero', `@keyframes ${(r as CSSKeyframesRule).name}`);
  if (moves && !reduce) out.push({ id: 'motion-reduce', level: 'look' });
  /* focus taken away with nothing in its place */
  const lost = all.map(r => r as CSSStyleRule).find(r => /:focus(?!-visible|-within)/.test(r.selectorText ?? '') && /^(none|0(px)?)$/.test(r.style.getPropertyValue('outline-style') || r.style.getPropertyValue('outline-width')) || /:focus(?!-visible|-within)/.test(r.selectorText ?? '') && /outline:\s*(none|0)/.test(r.style.cssText));
  if (lost) out.push({ id: 'focus', level: 'look', v: { sel: lost.selectorText.slice(0, 60) } });
  return out;
}
