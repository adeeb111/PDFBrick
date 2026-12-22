// Web Studio: a web page's own source, kept as written. The page is read with every element's place in the file
// (parse5); the visual editor works on a copy where each element carries its number (data-pb). On save, an element
// that is the same as before is written back exactly as it was in the file (spacing, comments, attribute order and
// quotes); only an element that changed is written again, and only as far as it changed (its own tag kept when its
// attributes did not change). Scripts, frames and other active parts never reach the editor: they stand there as a
// placeholder and are put back from the file untouched. CSS the person changed goes into one block of its own.
import { t } from '../i18n/i18n';
import { parse, type DefaultTreeAdapterMap } from 'parse5';

type P5Node = DefaultTreeAdapterMap['node'];
type P5Element = DefaultTreeAdapterMap['element'];
type P5Parent = DefaultTreeAdapterMap['parentNode'];

/* parts that are never put into the editor (they could run there, or load something): kept as they are in the file */
const KEEP = new Set(['script', 'noscript', 'xmp', 'noembed', 'noframes', 'plaintext', 'iframe', 'frame', 'frameset', 'object', 'embed', 'applet', 'template', 'style', 'link', 'meta', 'base', 'portal', 'math', 'canvas', 'video', 'audio']);
/* a drawing (svg) goes into the editor when nothing in it can run or fetch: no script, no foreign HTML, no handlers, no
   link out (an icon); any other is kept as it is */
const svgSafe = (n: P5Element): boolean => !/^(script|foreignobject|iframe|animate|set|handler)$/i.test(n.tagName)
  && !n.attrs.some(a => a.name.toLowerCase().startsWith('on') || (/href$/i.test(a.name) && !/^#/.test(a.value.trim())))
  && n.childNodes.every(c => !isElement(c) || svgSafe(c));
const kept = (n: P5Element) => KEEP.has(n.tagName) || (n.tagName === 'svg' && !svgSafe(n));
const VOID = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'source', 'track', 'wbr']);
const MANAGED = 'data-pdfbrick-studio';

/** An attribute that could run something in the editor (onclick, javascript: links, srcdoc): left out of the editor's
 *  copy, and put back on save from the file. */
export function unsafe(name: string, value: string): boolean {
  const n = name.toLowerCase();
  /* (data-gjs-* would be read by the editor as its own settings, content included) */
  if (n.startsWith('on') || n.startsWith('data-gjs-') || n === 'srcdoc' || n === 'formaction' && /^\s*javascript:/i.test(value)) return true;
  if (/^(href|src|action|formaction|xlink:href|data|poster|background|ping|srcset)$/.test(n) && /^\s*(javascript|vbscript|data:text\/html|data:image\/svg)/i.test(value.replace(/[\u0000- ]/g, ''))) return true;
  return false;
}

export interface Original {
  src: string;
  /** where the page's body content is in the file */
  region: [number, number];
  body: P5Parent;
  /** elements by their number in the editor's copy */
  els: P5Element[];
  /** kept parts (scripts…) by their number */
  keeps: P5Element[];
  /** the page's style blocks (not the Studio's own), and the Studio's own block if it has one */
  styles: P5Element[];
  managed: P5Element | null;
  /** where </head> is, for the Studio's own style block */
  headEnd: number | null;
}
export interface Prepared { original: Original; html: string; css: string; managedCss: string }

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/\u00a0/g, '&nbsp;');
const escAttr = (s: string) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;');
const isElement = (n: P5Node): n is P5Element => 'tagName' in n;
const textOf = (n: P5Element): string => n.childNodes.map(c => ('value' in c && c.nodeName === '#text' ? c.value : isElement(c) ? textOf(c) : '')).join('');
const inside = (o: Original, n: P5Node) => { const l = n.sourceCodeLocation; return !l || (l.startOffset >= o.region[0] && l.startOffset < o.region[1]); };
/* a part as it is in the file (spacing that runs on past </body> is cut there) */
const slice = (o: Original, n: P5Node) => { const l = n.sourceCodeLocation; return l ? o.src.slice(l.startOffset, l.startOffset < o.region[1] ? Math.min(l.endOffset, o.region[1]) : l.endOffset) : ''; };

/** The screens (or paper) a style block is for; '' for all. */
const mediaOf = (s: P5Element) => { const m = ws(s.attrs.find(a => a.name === 'media')?.value ?? ''); return /^all$/i.test(m) ? '' : m; };
/* a block for some screens that imports others cannot be put inside @media: it is left as it is, and not shown */
const apart = (s: P5Element) => !!mediaOf(s) && /@(?:import|charset|namespace)\b/i.test(textOf(s));
/** The page's style blocks as one sheet: each that is for some screens or for paper inside its own @media. */
const oneSheet = (styles: P5Element[]) => styles.filter(s => !apart(s)).map(s => (mediaOf(s) ? `@media ${mediaOf(s)} {${textOf(s)}}` : textOf(s))).join('\n');
/** One sheet, typed over, as the page's blocks again: what is inside a block's @media goes back into that block, and the
 *  rest into the first block that is for everything (`rest`: there is none, and this has to go into a new one). */
function sheetsOf(css: string, styles: P5Element[]): { texts: (string | null)[]; rest: string } {
  const found: { media: string; from: number; to: number; inner: string }[] = [];
  let depth = 0, open: { media: string; from: number; body: number } | null = null, head = 0;
  for (const m of css.matchAll(/\/\*[\s\S]*?\*\/|"(?:\\[\s\S]|[^"\\])*"|'(?:\\[\s\S]|[^'\\])*'|[{};]/g)) {
    if (m[0] === '{') { if (!depth++) { const p = css.slice(head, m.index).replace(/\/\*[\s\S]*?\*\//g, c => ' '.repeat(c.length)), at = /@media\b([\s\S]*)$/i.exec(p); open = at && !p.slice(0, at.index).trim() ? { media: ws(at[1]).toLowerCase(), from: head + at.index, body: m.index + 1 } : null; } }
    else if (m[0] === '}') { if (depth && !--depth) { if (open) found.push({ media: open.media, from: open.from, to: m.index + 1, inner: css.slice(open.body, m.index) }); open = null; head = m.index + 1; } }
    else if (m[0] === ';' && !depth) head = m.index + 1;
  }
  const taken: typeof found = [];
  const texts = styles.map(s => {
    if (apart(s)) return null;
    const media = mediaOf(s).toLowerCase(); if (!media) return '';
    const hit = found.find(x => x.media === media && !taken.includes(x)); if (hit) taken.push(hit);
    return hit?.inner ?? '';
  });
  let left = css; for (const x of [...taken].sort((a, b) => b.from - a.from)) left = left.slice(0, x.from) + left.slice(x.to);
  const first = styles.findIndex(s => !apart(s) && !mediaOf(s)), rest = left.trim();
  if (first >= 0) texts[first] = rest ? `\n${rest}\n` : '';
  return { texts, rest: first >= 0 ? '' : rest };
}

const inExact = (n: P5Node): boolean => { for (let p = (n as { parentNode?: P5Node | null }).parentNode; p; p = (p as { parentNode?: P5Node | null }).parentNode) if (isElement(p) && EXACT.has(p.tagName)) return true; return false; };
/** Reads a page: the editor's copy (numbered, without active parts) and the page's CSS. */
export function prepare(src: string): Prepared {
  const doc = parse(src, { sourceCodeLocationInfo: true });
  const html = doc.childNodes.find(isElement)!;
  const head = html.childNodes.find(n => isElement(n) && n.tagName === 'head') as P5Element | undefined;
  const body = html.childNodes.find(n => isElement(n) && n.tagName === 'body') as P5Element | undefined;
  if (!body) throw new Error(t('This page has frames instead of a body, so it cannot be edited here.'));
  const original: Original = { src, region: [0, 0], body, els: [], keeps: [], styles: [], managed: null, headEnd: head?.sourceCodeLocation?.endTag?.startOffset ?? null };
  /* every style block of the page, in the head or the body */
  const walkStyles = (n: P5Parent) => { for (const c of n.childNodes) if (isElement(c)) { if (c.tagName === 'style') { if (c.attrs.some(a => a.name === MANAGED)) original.managed = c; else original.styles.push(c); } else walkStyles(c); } };
  walkStyles(html);
  const loc = body.sourceCodeLocation;
  if (loc?.startTag) original.region = [loc.startTag.endOffset, loc.endTag?.startOffset ?? src.length];
  else {
    const kids = body.childNodes.filter(c => c.sourceCodeLocation);
    original.region = kids.length ? [kids[0].sourceCodeLocation!.startOffset, kids[kids.length - 1].sourceCodeLocation!.endOffset] : [src.length, src.length];
  }
  const ser = (n: P5Node): string => {
    /* (a line's end between two parts of a line shows as a space; the editor would drop it) */
    if (!isElement(n)) return n.nodeName === '#text' && 'value' in n ? (!n.value.trim() && !inExact(n) && shownP5(n) === ' ' ? ' ' : esc(n.value)) : '';
    if (kept(n)) {
      original.keeps.push(n);
      /* (inside a table or a list of options only a template may stand, or the page's reader moves it out) */
      const tag = /^(table|thead|tbody|tfoot|tr|colgroup|select|optgroup|datalist)$/.test((n.parentNode as P5Element | undefined)?.tagName ?? '') ? 'template' : 'pb-keep';
      return `<${tag} data-pb-keep="${original.keeps.length - 1}" data-kind="${n.tagName}"></${tag}>`;
    }
    original.els.push(n);
    const attrs = n.attrs.filter(a => !unsafe(a.name, a.value) && a.name !== 'data-pb' && a.name !== 'data-pb-keep').map(a => ` ${a.name}="${escAttr(a.value)}"`).join('');
    const open = `<${n.tagName}${attrs} data-pb="${original.els.length - 1}">`;
    return VOID.has(n.tagName) ? open : `${open}${afterTag(n.tagName, n.childNodes.map(ser).join(''))}</${n.tagName}>`;
  };
  const out = body.childNodes.filter(c => inside(original, c)).map(ser).join('');
  return { original, html: out, css: oneSheet(original.styles), managedCss: original.managed ? textOf(original.managed) : '' };
}

// ---------------------------------------------------------------- comparing
/* spacing as a browser shows it (a no-break space is not a space) */
const ws = (s: string) => s.replace(/[ \t\n\r\f]+/g, ' ').trim();
const EXACT = new Set(['pre', 'textarea', 'listing']);
/* parts that stand in a line of words: a space beside one of them shows */
const INLINE = new Set('a abbr acronym b bdi bdo big button cite code data del dfn em font i img input ins kbd label mark meter output picture progress q ruby s samp select small span strike strong sub sup svg time tt u var'.split(' '));
/** What goes after a tag: a line's end right behind <pre> is not read, so one that is content is written twice. */
const afterTag = (tag: string, x: string) => (EXACT.has(tag) && x.startsWith('\n') ? `\n${x}` : x);
/** A text as it shows: spaces run together, and those at an end kept only where the line goes on past it. */
const shown = (s: string, before: boolean, after: boolean) => { let x = s.replace(/[ \t\n\r\f]+/g, ' '); if (!before) x = x.replace(/^ /, ''); if (!after) x = x.replace(/ $/, ''); return x; };
const lineP5 = (k: P5Node | undefined, parent: P5Node | null): boolean => (k ? k.nodeName === '#text' || (isElement(k) && INLINE.has(k.tagName) && !kept(k)) : !!parent && isElement(parent) && INLINE.has(parent.tagName));
const shownP5 = (n: P5Node & { value: string }, kids: P5Node[] = (n as unknown as { parentNode: P5Parent }).parentNode.childNodes) => {
  const at = kids.indexOf(n), parent = (n as unknown as { parentNode: P5Parent }).parentNode; let a = at - 1, b = at + 1;
  while (kids[a]?.nodeName === '#comment') a--; while (kids[b]?.nodeName === '#comment') b++;
  return shown(n.value, lineP5(kids[a], parent), lineP5(kids[b], parent));
};
const lineDom = (n: Node | null, parent: Node | null): boolean => (n ? n.nodeType === 3 || (n.nodeType === 1 && INLINE.has(n.nodeName.toLowerCase())) : !!parent && INLINE.has(parent.nodeName.toLowerCase()));
const shownDom = (n: Node) => { let a = n.previousSibling, b = n.nextSibling; while (a?.nodeType === 8) a = a.previousSibling; while (b?.nodeType === 8) b = b.nextSibling; return shown(n.textContent ?? '', lineDom(a, n.parentNode), lineDom(b, n.parentNode)); };
/** A style attribute as declarations, so "color:red; margin: 0" and "margin:0;color:red" are the same. */
const canonStyle = (s: string) => s.split(';').map(d => { const i = d.indexOf(':'); return i < 0 ? '' : `${d.slice(0, i).trim().toLowerCase()}:${ws(d.slice(i + 1))}`; }).filter(Boolean).sort().join(';');
const canonAttrs = (list: [string, string][]) => list
  .filter(([n, v]) => n !== 'data-pb' && n !== 'data-pb-keep' && !unsafe(n, v) && !(n === 'style' && !canonStyle(v)) && !(n === 'class' && !v.trim()))
  .map(([n, v]) => `${n.toLowerCase()}=${n === 'style' ? canonStyle(v) : n === 'class' ? v.split(/\s+/).filter(Boolean).sort().join(' ') : v}`).sort().join('\u0001');

function canonP5(n: P5Node, o: Original, exact = false): string {
  if (!isElement(n)) return n.nodeName === '#text' && 'value' in n ? (exact ? n.value : shownP5(n)) : '';
  if (kept(n)) return `<keep ${o.keeps.indexOf(n)}>`;
  return `<${n.tagName} ${canonAttrs(n.attrs.map(a => [a.name, a.value]))}>${n.childNodes.map(c => canonP5(c, o, exact || EXACT.has(n.tagName))).filter(Boolean).join('')}</>`;
}
const keepOf = (e: Element) => (e.hasAttribute('data-pb-keep') && /^(pb-keep|template)$/i.test(e.tagName) ? Number(e.getAttribute('data-pb-keep')) : -1);
export function canonDom(n: Node, exact = false): string {
  if (n.nodeType === 3) return exact ? n.textContent ?? '' : shownDom(n);
  if (n.nodeType !== 1) return '';
  const e = n as Element, tag = e.tagName.toLowerCase();
  if (keepOf(e) >= 0) return `<keep ${keepOf(e)}>`;
  return `<${tag} ${canonAttrs([...e.attributes].map(a => [a.name, a.value]))}>${[...e.childNodes].map(c => canonDom(c, exact || EXACT.has(tag))).filter(Boolean).join('')}</>`;
}

// ---------------------------------------------------------------- writing back
/**
 * The page again with the editor's body: what did not change is copied from the file as it was. `css`: the Studio's
 * own block (the rules the person changed or added), or null to leave the page's styles as they are; `allCss`: the
 * page's styles written again whole (only when a rule of the page itself was taken away).
 */
export function rebuild(o: Original, body: Element, css: { managed: string | null; all?: string }): string {
  /* a page style block inside the body, when the page's CSS is written again: its new content, put in as the body is */
  const restyled = new Map<P5Element, string>(), sheets = css.all !== undefined ? sheetsOf(css.all, o.styles) : null;
  if (sheets) o.styles.forEach((st, i) => { if (sheets.texts[i] === null) return; const l = st.sourceCodeLocation; if (l?.startTag && l.endTag && l.startOffset >= o.region[0] && l.startOffset < o.region[1]) restyled.set(st, `${o.src.slice(l.startTag.startOffset, l.startTag.endOffset)}${sheets.texts[i]}${o.src.slice(l.endTag.startOffset, l.endTag.endOffset)}`); });
  const canon = new Map<P5Element, string>();
  const cOf = (e: P5Element) => { let c = canon.get(e); if (c === undefined) { c = canonP5(e, o); canon.set(e, c); } return c; };
  const used = new Set<P5Element>();
  /* elements by what they are, for a part that lost its number (the code was edited by hand) */
  let byCanon: Map<string, P5Element[]> | null = null;
  const lookup = (c: string) => {
    if (!byCanon) { byCanon = new Map(); for (const e of o.els) { const k = cOf(e); (byCanon.get(k) ?? byCanon.set(k, []).get(k)!).push(e); } }
    return byCanon.get(c)?.find(e => !used.has(e)) ?? null;
  };
  const mark = (e: P5Element) => { used.add(e); for (const c of e.childNodes) if (isElement(c)) mark(c); };

  const startTag = (e: P5Element) => { const l = e.sourceCodeLocation?.startTag; return l ? o.src.slice(l.startOffset, l.endOffset) : null; };
  /** The bytes of the file between the nodes on either side of an element that has no place of its own. */
  const madeUp = (e: P5Element) => {
    const sib = (e.parentNode as P5Parent | null)?.childNodes ?? [], i = sib.indexOf(e as unknown as (typeof sib)[number]);
    const a = sib[i - 1]?.sourceCodeLocation?.endOffset, b = sib[i + 1]?.sourceCodeLocation?.startOffset;
    return a !== undefined && b !== undefined && a <= b ? o.src.slice(a, b) : '';
  };
  const endTag = (e: P5Element) => { const l = e.sourceCodeLocation?.endTag; return l ? o.src.slice(l.startOffset, l.endOffset) : null; };

  /** Which element of the file a part of the page is: by its number, else by what it is, else (its code edited by
   *  hand) the one its numbered children still stand in. Worked out once. */
  const found = new Map<Element, P5Element | null>();
  function resolve(n: Element): P5Element | null {
    if (found.has(n)) return found.get(n)!;
    const tag = n.tagName.toLowerCase(), id = n.getAttribute('data-pb');
    let O: P5Element | null = id !== null && /^\d+$/.test(id) ? o.els[Number(id)] ?? null : null;
    if (O && used.has(O)) O = null;
    if (!O) O = lookup(canonDom(n));
    if (!O) {
      const parents = new Set([...n.children].map(k => o.els[Number(k.getAttribute('data-pb') ?? -1)]?.parentNode).filter(Boolean));
      const [only] = parents;
      if (parents.size === 1 && isElement(only as P5Node) && (only as P5Element).tagName === tag && !used.has(only as P5Element)) O = only as P5Element;
    }
    if (O) used.add(O);
    found.set(n, O);
    return O;
  }
  /** The line's end right behind a <pre>, which is no part of its words. */
  const leadOf = (e: P5Parent | null) => { const at = e && isElement(e) && EXACT.has(e.tagName) ? e.sourceCodeLocation?.startTag?.endOffset : undefined; return at !== undefined ? /^\r?\n/.exec(o.src.slice(at, at + 2))?.[0] ?? '' : ''; };
  function element(n: Element): string {
    const tag = n.tagName.toLowerCase();
    if (keepOf(n) >= 0) { const k = o.keeps[keepOf(n)]; return k ? restyled.get(k) ?? slice(o, k) : ''; }
    const O = resolve(n), c = canonDom(n);
    /* the same as in the file: copied as it was */
    if (O && cOf(O) === c && O.sourceCodeLocation) { mark(O); return slice(o, O); }
    /* one the browser made up where the file has no tag for it (a stray </p>): the file's own bytes between its
       neighbours, which are that stray tag */
    if (O && cOf(O) === c && !O.sourceCodeLocation) { mark(O); return madeUp(O); }
    const attrs: [string, string][] = [...n.attributes].filter(a => a.name !== 'data-pb' && a.name !== 'data-pb-keep').map(a => [a.name, a.value]);
    /* an element the page never opened (an implied tbody; a stray </p> the browser opens a paragraph for): its
       content, and its closing tag only when the file has one */
    if (O && O.tagName === tag && !O.sourceCodeLocation?.startTag && !attrs.length) return `${children(O, n)}${endTag(O) ?? ''}`;
    const same = O && O.tagName === tag && canonAttrs(O.attrs.map(a => [a.name, a.value])) === canonAttrs(attrs);
    /* the tag as it was, or written again with the file's own active attributes (onclick…) put back */
    const open = same && startTag(O!) ? startTag(O!)! : `<${tag}${[...attrs, ...(O && O.tagName === tag ? O.attrs.filter(a => unsafe(a.name, a.value) && !attrs.some(([k]) => k === a.name)).map(a => [a.name, a.value] as [string, string]) : [])].map(([k, v]) => ` ${k}="${escAttr(v)}"`).join('')}>`;
    if (VOID.has(tag)) return open;
    const close = O && O.tagName === tag && endTag(O) ? endTag(O)! : `</${tag}>`;
    const inner = children(O && O.tagName === tag ? O : null, n);
    /* (the line's end the file has right behind <pre> stays) */
    const lead = O && O.tagName === tag ? leadOf(O) : '';
    return `${open}${lead ? lead + inner : afterTag(tag, inner)}${close}`;
  }

  /** An element's content: each part from the file where it is the same, with the spacing and comments that stood
   *  before it in the file (a moved element takes its own spacing with it). */
  function children(O: P5Parent | null, n: Element): string {
    /* (text after </body> is put into the body when the page is read: it is not the body's) */
    const kids = O ? O.childNodes.filter(k => O !== o.body || inRegion(k)) : [];
    const done = new Set<number>();
    let out = '', pos = 0;
    const blank = (k: P5Node) => k.nodeName === '#comment' || (k.nodeName === '#text' && 'value' in k && !k.value.trim());
    /* (the spacing before the last element kept: a new element after it is spaced the same) */
    let gap = '';
    /* a space of the page as it is now, between two parts of a line, still to be written */
    let space = false;
    const spacingBefore = (j: number, c: Node) => {
      let i = j; while (i > 0 && blank(kids[i - 1]) && !done.has(i - 1)) i--;
      const from = i; let g = ''; for (; i < j; i++) { g += slice(o, kids[i]); done.add(i); }
      /* (one taken away between two parts of a line goes, one put there comes; all other spacing is the file's) */
      const had = kids.slice(from, j).some(k => 'value' in k && k.nodeName === '#text' && shownP5(k) === ' ');
      if (had && !space && c.previousSibling && lineDom(c.previousSibling, n) && lineDom(c, n) && !/\s$/.test(c.previousSibling.nodeType === 3 ? c.previousSibling.textContent! : '')) g = kids.slice(from, j).filter(k => k.nodeName === '#comment').map(k => slice(o, k)).join('');
      else if (space && !/\s/.test(g.replace(/<!--[\s\S]*?-->/g, ''))) g += ' ';
      out += g; space = false; if (g) gap = g.replace(/<!--[\s\S]*?-->/g, '');
    };
    for (const c of n.childNodes) {
      if (c.nodeType === 1) {
        const e = c as Element;
        const want = keepOf(e) >= 0 ? o.keeps[keepOf(e)] : resolve(e);
        const j = want ? kids.indexOf(want as unknown as (typeof kids)[number]) : -1;
        if (j >= 0 && !done.has(j)) { spacingBefore(j, c); done.add(j); pos = Math.max(pos, j + 1); }
        /* a new element takes the spacing that stood where it goes */
        else if (O) { out += j < 0 && gap ? gap : space ? ' ' : ''; space = false; }
        out += element(e);
      } else if (c.nodeType === 3) {
        const text = c.textContent ?? '';
        let j = pos;
        while (j < kids.length && (blank(kids[j]) || done.has(j))) j++;
        const k = kids[j];
        const same = (x: P5Node & { value: string }) => (EXACT.has(n.tagName.toLowerCase()) ? x.value === text : shownP5(x) === shownDom(c));
        if (k && k.nodeName === '#text' && 'value' in k && same(k) && ws(text)) {
          spacingBefore(j, c); done.add(j); pos = j + 1;
          /* (its place in the file can take in that line's end) */
          const lead = j ? '' : leadOf(O), all = slice(o, k); out += lead && k.sourceCodeLocation!.startOffset === (O as P5Element).sourceCodeLocation!.startTag!.endOffset ? all.slice(lead.length) : all;
        }
        /* spacing between tags comes from the file (above), but for a space that shows; a new element's own is written */
        else if (text.trim() || !O) { out += esc(text); space = false; }
        else if (!EXACT.has(n.tagName.toLowerCase()) && shownDom(c) === ' ') space = true;
      }
    }
    if (space && !kids.some((k, i) => !done.has(i) && blank(k))) out += ' ';
    /* the spacing before the closing tag */
    let last = kids.length;
    while (last > 0 && blank(kids[last - 1])) last--;
    for (let i = last; i < kids.length; i++) if (!done.has(i)) out += slice(o, kids[i]);
    return out;
  }

  function inRegion(k: P5Node) { return inside(o, k); }
  const edits: [number, number, string][] = [];
  const now = children(o.body, body);
  if (now !== o.src.slice(o.region[0], o.region[1])) edits.push([o.region[0], o.region[1], now]);
  const inner = (e: P5Element): [number, number] | null => { const l = e.sourceCodeLocation; return l?.startTag && l.endTag ? [l.startTag.endOffset, l.endTag.startOffset] : null; };
  if (sheets && o.styles.length) {
    o.styles.forEach((s, i) => { const r = inner(s), now = sheets.texts[i]; if (r && now !== null && !restyled.has(s)) edits.push([r[0], r[1], now]); });
    if (sheets.rest) { const at = o.headEnd ?? o.region[0]; edits.push([at, at, `<style>\n${sheets.rest}\n</style>\n`]); }
  }
  if (css.managed !== null) {
    const r = o.managed ? inner(o.managed) : null;
    if (r) edits.push([r[0], r[1], css.managed ? `\n${css.managed}\n` : '']);
    else if (css.managed) {
      const at = o.headEnd ?? o.region[0];
      edits.push([at, at, `<style ${MANAGED}>\n${css.managed}\n</style>\n`]);
    }
  }
  /* from the end, so the places found when the page was read stay right */
  let out = o.src;
  for (const [a, b, text] of edits.sort((x, y) => y[0] - x[0])) out = out.slice(0, a) + text + out.slice(b);
  return out;
}

/** The editor's copy without the numbers, for reading in the code view. */
export const withoutNumbers = (html: string) => html.replace(/\s+data-pb="\d+"/g, '');
