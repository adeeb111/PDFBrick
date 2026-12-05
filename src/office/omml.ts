// Word's equations (Office Math, OMML) in Write: shown as text with raised and lowered parts (x², a₁, (a)/(b), √x),
// kept exactly as Word wrote them while they are not changed, and written as Word equations from what is shown
// when they are (or when one is typed here).

const MATH_NS = 'http://schemas.openxmlformats.org/officeDocument/2006/math';
const esc = (s: string) => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));
const kidsOf = (e: Element, name: string) => [...e.children].filter(c => c.localName === name);
const kid = (e: Element | undefined, name: string) => (e ? [...e.children].find(c => c.localName === name) : undefined);
const val = (e: Element | undefined) => e?.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/math', 'val') ?? e?.getAttribute('m:val') ?? null;

/** An equation as Write shows it (HTML: text with <sup> and <sub>). */
export function mathHtml(e: Element, depth = 0): string {
  if (depth > 40) return '';
  const all = (x: Element | undefined) => (x ? [...x.children].map(c => mathHtml(c, depth + 1)).join('') : '');
  const group = (x: Element | undefined) => { const h = all(x); return h.replace(/<[^>]+>/g, '').length > 1 ? `(${h})` : h; };
  switch (e.localName) {
    case 'oMathPara': return kidsOf(e, 'oMath').map(m => mathHtml(m, depth + 1)).join(' ');
    case 'oMath': case 'e': case 'num': case 'den': case 'sup': case 'sub': case 'deg': case 'fName': case 'lim': return all(e);
    case 'r': return esc(kidsOf(e, 't').map(t => t.textContent ?? '').join(''));
    case 'f': return `${group(kid(e, 'num'))}/${group(kid(e, 'den'))}`;
    case 'sSup': return `${all(kid(e, 'e'))}<sup>${all(kid(e, 'sup'))}</sup>`;
    case 'sSub': return `${all(kid(e, 'e'))}<sub>${all(kid(e, 'sub'))}</sub>`;
    case 'sSubSup': return `${all(kid(e, 'e'))}<sub>${all(kid(e, 'sub'))}</sub><sup>${all(kid(e, 'sup'))}</sup>`;
    case 'sPre': return `<sub>${all(kid(e, 'sub'))}</sub><sup>${all(kid(e, 'sup'))}</sup>${all(kid(e, 'e'))}`;
    case 'rad': { const d = all(kid(e, 'deg')); return `${d ? `<sup>${d}</sup>` : ''}√${group(kid(e, 'e'))}`; }
    case 'd': {
      const pr = kid(e, 'dPr'), beg = val(kid(pr, 'begChr')) ?? '(', end = val(kid(pr, 'endChr')) ?? ')', sep = val(kid(pr, 'sepChr')) ?? '|';
      return `${esc(beg)}${kidsOf(e, 'e').map(x => all(x)).join(esc(sep))}${esc(end)}`;
    }
    case 'nary': {
      const pr = kid(e, 'naryPr'), ch = val(kid(pr, 'chr')) ?? '∫', sub = all(kid(e, 'sub')), sup = all(kid(e, 'sup'));
      return `${esc(ch)}${sub ? `<sub>${sub}</sub>` : ''}${sup ? `<sup>${sup}</sup>` : ''}${all(kid(e, 'e'))}`;
    }
    case 'func': return `${all(kid(e, 'fName'))} ${all(kid(e, 'e'))}`;
    case 'limLow': return `${all(kid(e, 'e'))}<sub>${all(kid(e, 'lim'))}</sub>`;
    case 'limUpp': return `${all(kid(e, 'e'))}<sup>${all(kid(e, 'lim'))}</sup>`;
    case 'acc': { const ch = val(kid(kid(e, 'accPr'), 'chr')) ?? '̂'; return `${all(kid(e, 'e'))}${esc(ch)}`; }
    case 'm': return `[${kidsOf(e, 'mr').map(r => kidsOf(r, 'e').map(x => all(x)).join(', ')).join('; ')}]`;
    case 'eqArr': return kidsOf(e, 'e').map(x => all(x)).join('; ');
    default: return /Pr$/.test(e.localName) ? '' : all(e);
  }
}

/** Typed equation text (x^2 + y_1 = z^{10}) as Write shows it: ^ raises and _ lowers the next character, number or
 *  {group}. */
export function linearHtml(src: string): string {
  let out = '', i = 0;
  const part = (): string => {
    if (src[i] === '{') { let d = 1, j = i + 1; for (; j < src.length && d; j++) { if (src[j] === '{') d++; else if (src[j] === '}') d--; } const inner = src.slice(i + 1, d ? j : j - 1); i = j; return linearHtml(inner); }
    const m = /^(\d+(?:\.\d+)?|.)/su.exec(src.slice(i)); if (!m) return ''; i += m[0].length; return esc(m[0]);
  };
  while (i < src.length) {
    const ch = src[i];
    if (ch === '^' || ch === '_') { i++; const p = part(); out += ch === '^' ? `<sup>${p}</sup>` : `<sub>${p}</sub>`; continue; }
    out += esc(ch); i++;
  }
  return out;
}

/** What is shown, as a Word equation: its text in runs, a raised part on the character (or number) before it. */
export function ommlOf(el: Element): string {
  const items: string[] = [];
  const run = (s: string) => `<m:r><m:t xml:space="preserve">${esc(s)}</m:t></m:r>`;
  let text = '';
  const flush = () => { if (text) { items.push(run(text)); text = ''; } };
  /* the base a raised or lowered part goes on: the number or letter (or bracketed group) just before it */
  const base = () => { const m = /(\d+(?:\.\d+)?|\([^()]*\)|\S)$/u.exec(text); if (!m) return ''; text = text.slice(0, -m[0].length); return m[0]; };
  for (const n of [...el.childNodes]) {
    if (n.nodeType === 3) { text += n.nodeValue ?? ''; continue; }
    if (n.nodeType !== 1) continue;
    const e = n as Element, inner = ommlOf(e) || run(e.textContent ?? '');
    if (e.tagName === 'SUP' || e.tagName === 'SUB') {
      const b = base(); flush();
      items.push(e.tagName === 'SUP' ? `<m:sSup><m:e>${b ? run(b) : ''}</m:e><m:sup>${inner}</m:sup></m:sSup>` : `<m:sSub><m:e>${b ? run(b) : ''}</m:e><m:sub>${inner}</m:sub></m:sSub>`);
    } else { flush(); items.push(inner); }
  }
  flush();
  return items.join('');
}

/** An equation kept as Word wrote it, when what is shown is still what it showed: its XML (checked), else null. */
export function keptOmml(stored: string, shown: Element): string | null {
  if (!stored || stored.length > 60_000) return null;
  let xml: string;
  try { xml = decodeURIComponent(escape(atob(stored))); } catch { return null; }
  const doc = new DOMParser().parseFromString(`<w xmlns:m="${MATH_NS}">${xml}</w>`, 'application/xml');
  const root = doc.documentElement?.firstElementChild;
  if (doc.getElementsByTagName('parsererror').length || !root || !/^(oMath|oMathPara)$/.test(root.localName) || root.namespaceURI !== MATH_NS) return null;
  /* anything but math in it (a script, another namespace's elements) and it is made again from what is shown */
  /* (Word's run properties are the only non-math part an equation holds: w:rPr and what is in it) */
  const W_NS = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
  const inRpr = (x: Element) => { for (let p: Element | null = x; p && p !== root; p = p.parentElement) if (p.namespaceURI === W_NS && p.localName === 'rPr') return p.parentElement?.namespaceURI === MATH_NS; return false; };
  if ([...root.getElementsByTagName('*')].some(x => x.namespaceURI !== MATH_NS && !(x.namespaceURI === W_NS && inRpr(x)))) return null;
  const strip = (h: string) => h.replace(/<[^>]+>/g, '').replace(/\s+/g, '');
  return strip(mathHtml(root)) === strip(shown.innerHTML) ? new XMLSerializer().serializeToString(root).replace(/\sxmlns:m="[^"]*"/g, '') : null;
}

/** An equation's XML stored with what Write shows (base64, any script's text kept). */
export const storeOmml = (xml: string) => btoa(unescape(encodeURIComponent(xml)));
