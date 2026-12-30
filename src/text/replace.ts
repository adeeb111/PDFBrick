// Find and replace in text made in PDFBrick: document bodies and text boxes (rich text),
// plain text items, notes, box labels and table cells. Tags and styling are never touched.
import { HF_KEYS, type DPage, type HFSet } from '../draw/model';

/**
 * Replaces text inside rich text so tags and styles stay as they are. The text of each paragraph (or cell, list
 * item, heading) is searched as one, so a word that is part bold and part plain is still found, and counted once;
 * the new words take the style of where the match starts.
 */
const BLOCK = /^(P|LI|H[1-6]|TD|TH|DIV|BLOCKQUOTE|PRE|BODY|DT|DD|CAPTION|FIGCAPTION)$/;
const APART = 'br, img, sup[data-fn], [data-field]';
/** What goes in place of a match: the same words each time, or worked out from what was found. */
export type Rep = string | ((found: string) => string);
export function replaceInHtml(html: string, find: RegExp, rep: Rep): { html: string; n: number } {
  const doc = new DOMParser().parseFromString(`<body>${html}</body>`, 'text/html');
  const groups = new Map<unknown, Text[]>();
  const walk = doc.createTreeWalker(doc.body, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
  /* (a line break, a picture, a note's number or a field ends a stretch of words: no match runs over one, and the number
     itself is not text to change) */
  const cut = new Map<Element, number>(), seen = new Map<Element, number>();
  const owner = (e: Element) => { while (e !== doc.body && !BLOCK.test(e.tagName)) e = e.parentElement!; return e; };
  for (let q = walk.nextNode(); q; q = walk.nextNode()) {
    if (q.nodeType === 1) { if ((q as Element).matches(APART)) { const o = owner((q as Element).parentElement!); cut.set(o, (cut.get(o) ?? 0) + 1); } continue; }
    const t = q as Text; if (t.parentElement!.closest(APART)) continue;
    const own = owner(t.parentElement!), k = cut.get(own);
    if (k) { const key = `${k}:${seen.get(own) ?? (seen.set(own, seen.size), seen.size - 1)}`, g = groups.get(key) ?? []; g.push(t); groups.set(key, g); continue; }
    const g = groups.get(own) ?? []; g.push(t); groups.set(own, g);
  }
  let n = 0;
  for (const nodes of groups.values()) {
    const vals = nodes.map(t => t.nodeValue ?? ''), starts: number[] = [];
    let acc = 0; for (const v of vals) { starts.push(acc); acc += v.length; }
    const joined = vals.join(''), hits: [number, number][] = [];
    const re = new RegExp(find.source, find.flags);
    /* (a match of no text is never replaced: it would put the new words between every letter) */
    if (re.global) { for (const m of joined.matchAll(re)) if (m[0]) hits.push([m.index!, m.index! + m[0].length]); }
    else { const m = re.exec(joined); if (m?.[0]) hits.push([m.index, m.index + m[0].length]); }
    if (!hits.length) continue;
    n += hits.length;
    const at = (pos: number, end: boolean) => { for (let k = vals.length - 1; k >= 0; k--) if (end ? starts[k] < pos || (pos === 0 && k === 0) : starts[k] <= pos) return k; return 0; };
    for (const [s0, e0] of hits.reverse()) {
      const to = typeof rep === 'string' ? rep : rep(joined.slice(s0, e0));
      const ns = at(s0, false), ne = e0 > s0 ? at(e0, true) : ns;
      if (ns === ne) { const v = vals[ns], o = starts[ns]; vals[ns] = v.slice(0, s0 - o) + to + v.slice(e0 - o); continue; }
      vals[ns] = vals[ns].slice(0, s0 - starts[ns]) + to;
      for (let k = ns + 1; k < ne; k++) vals[k] = '';
      vals[ne] = vals[ne].slice(e0 - starts[ne]);
    }
    nodes.forEach((t, k) => { if (t.nodeValue !== vals[k]) t.nodeValue = vals[k]; });
  }
  return { html: doc.body.innerHTML, n };
}

/** Replaces in every text item on a page (in place). Returns how many matches were replaced. */
export function replaceInPage(p: DPage, find: RegExp, rep: Rep): number {
  let n = 0;
  const plain = (s: string) => s.replace(find, m => { if (!m) return m; n++; return typeof rep === 'string' ? rep : rep(m); });
  for (const f of p.frames) { const r = replaceInHtml(f.html, find, rep); if (r.n) { f.html = r.html; n += r.n; } }
  /* a document's headers, footers, notes and comments too */
  const rich = <T extends { html: string }>(x: T, done: (x: T) => void) => { const r = replaceInHtml(x.html, find, rep); if (r.n) { x.html = r.html; n += r.n; done(x); } };
  const set = (h?: HFSet) => { const did = new Set<object>(); for (const k of HF_KEYS) { const part = h?.[k]; if (part && !did.has(part)) { did.add(part); rich(part, q => { if (q.part) { q.from = q.part; delete q.part; } }); } } };
  for (const { flow } of p.frames) if (flow) {
    set(flow.hf); for (const s of Object.values(flow.sects ?? {})) set(s.hf);
    for (const x of flow.notes ?? []) rich(x, q => { delete q.orig; });
    for (const x of flow.comments ?? []) rich(x, () => undefined);
  }
  for (const t of [...p.texts, ...p.boxes, ...p.notes] as { text: string }[]) t.text = plain(t.text);
  for (const t of p.tables) for (const row of t.rows) row.forEach((c, k) => { row[k] = plain(c); });
  return n;
}

/** Plain words to find (no pattern characters), as a find box expects. */
export const literal = (text: string, matchCase: boolean) => new RegExp(text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), matchCase ? 'g' : 'gi');
/** What to find, as Word's Find and Replace reads it: the words as typed, optionally only whole words, and with
 *  wildcards (? any one character, * any run of characters on the line) when asked. */
export function findPattern(text: string, o: { matchCase?: boolean; whole?: boolean; wild?: boolean } = {}): RegExp | null {
  const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  let body: string;
  if (o.wild) {
    /* * at either end adds nothing to what is found; between words, each * reaches only as far as the first place the
       words after it are (taken once, never tried again), so a pattern with many * never takes long */
    const segs = text.split('*').map(x => esc(x).replace(/\\\?/g, '.'));
    while (segs.length && !segs[0]) segs.shift();
    while (segs.length && !segs[segs.length - 1]) segs.pop();
    const parts = segs.filter(Boolean);
    if (!parts.length) return null;
    body = parts[0] + parts.slice(1).map((sg, i) => `(?=([^\\n]*?${sg}))\\${i + 1}`).join('');
  } else body = esc(text);
  if (!body) return null;
  /* (a word's letters include its accents and vowel marks: কম is not found inside কমা) */
  if (o.whole) body = `(?<![\\p{L}\\p{M}\\p{N}_])${body}(?![\\p{L}\\p{M}\\p{N}_])`;
  return new RegExp(body, `g${o.matchCase ? '' : 'i'}u`);
}

/** Words, characters and paragraphs in a piece of writing, as Word counts them (words in any script: Chinese counts
 *  each character, as Word does). */
export function wordCount(root: HTMLElement): { words: number; chars: number; paras: number } {
  const text = root.innerText ?? root.textContent ?? '';
  let words = 0;
  /* Chinese and Japanese kana: each character a word, as Word counts them */
  for (const s of new Intl.Segmenter(undefined, { granularity: 'word' }).segment(text)) if (s.isWordLike) words += /^[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]+$/u.test(s.segment) ? [...s.segment].length : 1;
  /* paragraphs: the innermost blocks with words (a line typed in a <div>, a cell's text, a list item holding a <p>
     counted once) */
  const BLOCKS = 'p, h1, h2, h3, h4, h5, h6, li, div, td, th, blockquote, pre';
  const paras = [...root.querySelectorAll<HTMLElement>(BLOCKS)].filter(e => !e.querySelector(BLOCKS) && (e.textContent ?? '').trim()).length;
  return { words, chars: [...text.replace(/\s/g, '')].length, paras };
}
