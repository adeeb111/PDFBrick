// Word's equations (Office Math, OMML) in Write: shown as text with raised and lowered parts (x², a₁, (a)/(b), √x),
// kept exactly as Word wrote them while they are not changed, and written as Word equations from what is shown
// when they are (or when one is typed here).

const MATH_NS = 'http://schemas.openxmlformats.org/officeDocument/2006/math';
const esc = (s: string) => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));
const kidsOf = (e: Element, name: string) => [...e.children].filter(c => c.localName === name);
const kid = (e: Element | undefined, name: string) => (e ? [...e.children].find(c => c.localName === name) : undefined);
const val = (e: Element | undefined) => e?.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/math', 'val') ?? e?.getAttribute('m:val') ?? null;

/** An equation as Write shows it (HTML: text with <sup> and <sub>). */
export function mathHtml(e: Element, depth = 0, mark?: (t: Element) => string): string {
  if (depth > 40) return '';
  const all = (x: Element | undefined) => (x ? [...x.children].map(c => mathHtml(c, depth + 1, mark)).join('') : '');
  const group = (x: Element | undefined) => { const h = all(x); return h.replace(/<[^>]+>/g, '').length > 1 ? `(${h})` : h; };
  switch (e.localName) {
    case 'oMathPara': return kidsOf(e, 'oMath').map(m => mathHtml(m, depth + 1, mark)).join(' ');
    case 'oMath': case 'e': case 'num': case 'den': case 'sup': case 'sub': case 'deg': case 'fName': case 'lim': return all(e);
    case 'r': return mark ? kidsOf(e, 't').map(mark).join('') : esc(kidsOf(e, 't').map(t => t.textContent ?? '').join(''));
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
  const tail = (s: string) => /(\d+(?:\.\d+)?|\([^()]*\)|\S)$/u.exec(s)?.[0] ?? '';
  const base = () => { const b = tail(text); text = text.slice(0, text.length - b.length); return b ? run(b) : ''; };
  /* the base in what went just before, when that was an element of its own (<i>x</i><sup>2</sup>): the end of its last
     run, else the whole of it (a raised part on a raised part) */
  const before = () => {
    const last = items.pop(); if (last === undefined) return '';
    const m = /<m:r><m:t xml:space="preserve">([^<]*)<\/m:t><\/m:r>$/.exec(last);
    if (!m) return last;
    const words = m[1].replace(/&(amp|lt|gt|quot);/g, (_, k: string) => ({ amp: '&', lt: '<', gt: '>', quot: '"' }[k]!)), b = tail(words);
    if (!b) { items.push(last); return ''; }
    const rest = last.slice(0, m.index) + (words.length > b.length ? run(words.slice(0, words.length - b.length)) : '');
    if (rest) items.push(rest);
    return run(b);
  };
  for (const n of [...el.childNodes]) {
    if (n.nodeType === 3) { text += n.nodeValue ?? ''; continue; }
    if (n.nodeType !== 1) continue;
    const e = n as Element, inner = ommlOf(e) || run(e.textContent ?? '');
    if (e.tagName === 'SUP' || e.tagName === 'SUB') {
      const lone = !text; let b = base(); flush(); if (lone) b = before();
      items.push(e.tagName === 'SUP' ? `<m:sSup><m:e>${b}</m:e><m:sup>${inner}</m:sup></m:sSup>` : `<m:sSub><m:e>${b}</m:e><m:sub>${inner}</m:sub></m:sSub>`);
    } else { flush(); items.push(inner); }
  }
  flush();
  return items.join('');
}

/** An equation as Word reads it: as Word wrote it while it shows the same; changed in its letters, the same fractions,
 *  roots and matrices with those letters; else made from what is shown. One on a line of its own stays so. */
export function equationXml(shown: HTMLElement): string {
  const root = storedOmml(shown.dataset.eq ?? ''), kept = root && keptFrom(root, shown);
  if (kept) return kept;
  const made = `<m:oMath>${ommlOf(shown)}</m:oMath>`;
  return root?.localName === 'oMathPara' ? `<m:oMathPara>${made}</m:oMathPara>` : made;
}

/** An equation kept as Word wrote it, when what is shown is still what it showed: its XML (checked), else null. */
export function keptOmml(stored: string, shown: Element): string | null { const root = storedOmml(stored); return root && keptFrom(root, shown); }

/* what is shown, each letter with how it is raised or lowered: x² is not x2 */
const drawn = (el: Element) => lettersOf(el).map(q => q.c + q.at).join(' ');
const sameShown = (root: Element, shown: Element) => drawn(new DOMParser().parseFromString(`<body>${mathHtml(root)}</body>`, 'text/html').body) === drawn(shown);
const bare = (h: string) => h.replace(/<[^>]+>/g, '').replace(/\s+/g, '');
const written = (root: Element) => new XMLSerializer().serializeToString(root).replace(/\sxmlns:m="[^"]*"/g, '');
function keptFrom(root: Element, shown: Element): string | null {
  if (sameShown(root, shown)) return written(root);
  return withLetters(root, shown) ? written(root) : null;
}

/* each letter shown, with how it is raised or lowered; `t`: the piece of the equation's text it is (none: a bracket or a
   sign the equation itself draws) */
type Letter = { c: string; /** the space after it */ w: string; at: string; t: number };
function lettersOf(el: Element, at = '', t = -1): Letter[] {
  return [...el.childNodes].flatMap(n => {
    if (n.nodeType === 3) return [...(n.nodeValue ?? '').matchAll(/(\S)(\s*)/gu)].map(m => ({ c: m[1], w: m[2], at, t }));
    if (n.nodeType !== 1) return [];
    const e = n as Element, own = e.getAttribute('data-t');
    return lettersOf(e, e.tagName === 'SUP' ? `${at}^` : e.tagName === 'SUB' ? `${at}_` : at, own === null ? t : Number(own));
  });
}
/** The letters typed or taken out here put into the equation's own pieces of text. False (and nothing to use) when a
 *  bracket, a fraction bar or another sign the equation draws was changed, or new letters belong to none of its pieces. */
function withLetters(root: Element, shown: Element): boolean {
  const pieces: Element[] = [], html = mathHtml(root, 0, p => `<i data-t="${pieces.push(p) - 1}">${esc(p.textContent ?? '')}</i>`);
  const a = lettersOf(new DOMParser().parseFromString(`<body>${html}</body>`, 'text/html').body), b = lettersOf(shown), n = a.length, m = b.length;
  if (!n || !m || n * m > 4_000_000) return false;
  const eq = (i: number, j: number) => a[i].c === b[j].c && a[i].at === b[j].at;
  const L = new Uint32Array((n + 1) * (m + 1)), k = (i: number, j: number) => i * (m + 1) + j;
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) L[k(i, j)] = eq(i, j) ? L[k(i + 1, j + 1)] + 1 : Math.max(L[k(i + 1, j)], L[k(i, j + 1)]);
  const text = new Map<number, string>();
  const put = (t: number, c: string) => text.set(t, (text.get(t) ?? '') + c);
  let i = 0, j = 0, last: Letter | undefined;
  while (i < n || j < m) {
    if (i < n && j < m && eq(i, j)) { if (a[i].t >= 0) put(a[i].t, a[i].c + a[i].w); last = a[i]; i++; j++; continue; }
    /* a stretch changed: the letters taken out, then those put in, before the next letter that stayed */
    const i0 = i, j0 = j;
    while ((i < n || j < m) && !(i < n && j < m && eq(i, j))) { if (j >= m || (i < n && L[k(i + 1, j)] >= L[k(i, j + 1)])) i++; else j++; }
    const gone = a.slice(i0, i), next = a[i];
    if (gone.some(q => q.t < 0)) return false;
    for (const q of b.slice(j0, j)) {
      const home = [...gone, ...(last ? [last] : []), ...(next ? [next] : [])].find(h => h.t >= 0 && h.at === q.at);
      if (!home) return false;
      put(home.t, q.c + q.w);
    }
  }
  /* (spaces are not compared: a piece whose letters did not change keeps its own) */
  pieces.forEach((p, q) => { const now = text.get(q) ?? ''; if (bare(p.textContent ?? '') === bare(now)) return; p.textContent = now; if (now !== now.trim()) p.setAttribute('xml:space', 'preserve'); });
  /* (a power or an index left with nothing in it is gone: Word would show an empty box for it) */
  if ([...root.getElementsByTagName('*')].some(e => /^(sup|sub)$/.test(e.localName) && /^(sSup|sSub|sSubSup|sPre)$/.test(e.parentElement?.localName ?? '') && e.children.length && !(e.textContent ?? '').trim())) return false;
  return sameShown(root, shown);
}

/** A stored equation's XML, checked: nothing but maths and Word's run properties in it. */
function storedOmml(stored: string): Element | null {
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
  return root;
}

/** An equation's XML stored with what Write shows (base64, any script's text kept). */
export const storeOmml = (xml: string) => btoa(unescape(encodeURIComponent(xml)));
