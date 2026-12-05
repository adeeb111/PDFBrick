// Find and replace in text made in PDFBrick: document bodies and text boxes (rich text),
// plain text items, notes, box labels and table cells. Tags and styling are never touched.
import type { DPage } from '../draw/model';

/**
 * Replaces text inside rich text so tags and styles stay as they are. The text of each paragraph (or cell, list
 * item, heading) is searched as one, so a word that is part bold and part plain is still found, and counted once;
 * the new words take the style of where the match starts.
 */
const BLOCK = /^(P|LI|H[1-6]|TD|TH|DIV|BLOCKQUOTE|PRE|BODY|DT|DD|CAPTION|FIGCAPTION)$/;
export function replaceInHtml(html: string, find: RegExp, rep: string): { html: string; n: number } {
  const doc = new DOMParser().parseFromString(`<body>${html}</body>`, 'text/html');
  const groups = new Map<Element, Text[]>();
  const walk = doc.createTreeWalker(doc.body, NodeFilter.SHOW_TEXT);
  for (let t = walk.nextNode() as Text | null; t; t = walk.nextNode() as Text | null) {
    let blk = t.parentElement!; while (blk !== doc.body && !BLOCK.test(blk.tagName)) blk = blk.parentElement!;
    const g = groups.get(blk) ?? []; g.push(t); groups.set(blk, g);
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
      const ns = at(s0, false), ne = e0 > s0 ? at(e0, true) : ns;
      if (ns === ne) { const v = vals[ns], o = starts[ns]; vals[ns] = v.slice(0, s0 - o) + rep + v.slice(e0 - o); continue; }
      vals[ns] = vals[ns].slice(0, s0 - starts[ns]) + rep;
      for (let k = ns + 1; k < ne; k++) vals[k] = '';
      vals[ne] = vals[ne].slice(e0 - starts[ne]);
    }
    nodes.forEach((t, k) => { if (t.nodeValue !== vals[k]) t.nodeValue = vals[k]; });
  }
  return { html: doc.body.innerHTML, n };
}

/** Replaces in every text item on a page (in place). Returns how many matches were replaced. */
export function replaceInPage(p: DPage, find: RegExp, rep: string): number {
  let n = 0;
  const plain = (s: string) => s.replace(find, m => { if (!m) return m; n++; return rep; });
  for (const f of p.frames) { const r = replaceInHtml(f.html, find, rep); if (r.n) { f.html = r.html; n += r.n; } }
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
